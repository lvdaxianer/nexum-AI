import type {
  AgentEvent,
  NexumSubagentMode,
} from "@nexum/protocol"
import type { RuntimeEventInput } from "./index.js"

export interface NexumAgentEventProjectionContext {
  readonly sessionID: string
  readonly runID?: string
  readonly parentSessionID?: string
  readonly childSessionID?: string
  readonly name?: string
  readonly label?: string
  readonly mode?: NexumSubagentMode
  readonly depth?: number
  readonly executionID?: string
  readonly resultID?: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
}

export function projectNexumAgentEvent(
  event: AgentEvent,
  context: NexumAgentEventProjectionContext,
): readonly RuntimeEventInput[] {
  const childEvent = projectChildEvent(event, context)
  const parentEvents = projectParentEvents(event, context)
  return childEvent ? [childEvent, ...parentEvents] : parentEvents
}

function projectChildEvent(
  event: AgentEvent,
  context: NexumAgentEventProjectionContext,
): RuntimeEventInput | undefined {
  if (event.type === "agent.started") {
    return createRuntimeEvent(event, context, "run.started", {
      attempt: event.data.attempt,
      taskID: event.taskID,
      dispatchID: event.dispatchID,
      agentID: event.agentID,
    })
  }
  if (event.type === "agent.message.delta") {
    return createRuntimeEvent(event, context, "assistant.text", {
      content: event.data.delta,
      messageID: event.data.messageID,
      format: event.data.format,
    })
  }
  if (event.type === "agent.message.completed") {
    return createRuntimeEvent(event, context, "assistant.message.completed", {
      messageID: event.data.messageID,
      ...(event.data.contentRef ? { contentRef: event.data.contentRef } : {}),
    })
  }
  if (event.type === "agent.reasoning.delta") {
    return createRuntimeEvent(event, context, "assistant.reasoning", {
      content: event.data.delta,
      messageID: event.data.messageID,
    })
  }
  if (event.type === "agent.tool.started") {
    return createRuntimeEvent(event, context, "tool.request", {
      toolCallID: event.data.toolCallID,
      toolName: event.data.name,
      ...(event.data.inputSummary ? { inputSummary: event.data.inputSummary } : {}),
    })
  }
  if (event.type === "agent.tool.updated") {
    return createRuntimeEvent(event, context, "tool.progress", {
      toolCallID: event.data.toolCallID,
      status: event.data.status,
      ...(event.data.outputDelta ? { outputDelta: event.data.outputDelta } : {}),
    })
  }
  if (event.type === "agent.tool.completed") {
    return createRuntimeEvent(event, context, "tool.result", {
      toolCallID: event.data.toolCallID,
      ok: event.data.status === "completed",
      status: event.data.status,
      ...(event.data.outputRef ? { outputRef: event.data.outputRef } : {}),
    })
  }
  if (event.type === "agent.plan.updated") {
    return createRuntimeEvent(event, context, "plan.updated", {
      revision: event.data.revision,
      summary: event.data.summary,
      steps: event.data.steps,
    })
  }
  if (event.type === "agent.permission.requested") {
    return createRuntimeEvent(event, context, "permission.requested", {
      requestID: event.data.requestID,
      action: event.data.scope,
      resource: event.data.scope,
      reason: event.data.description,
    })
  }
  if (event.type === "agent.permission.resolved") {
    return createRuntimeEvent(event, context, "permission.resolved", {
      requestID: event.data.requestID,
      decision: event.data.decision,
    })
  }
  if (event.type === "agent.question.requested") {
    return createRuntimeEvent(event, context, "question.request", {
      requestID: event.data.questionID,
      prompt: event.data.prompt,
      ...(event.data.options ? { options: event.data.options } : {}),
    })
  }
  if (event.type === "agent.question.resolved") {
    return createRuntimeEvent(event, context, "question.result", {
      requestID: event.data.questionID,
      answer: event.data.answer,
    })
  }
  if (event.type === "agent.artifact.created") {
    return createRuntimeEvent(event, context, "artifact.created", {
      artifactID: event.data.artifact.id,
      kind: event.data.artifact.kind,
      mediaType: event.data.artifact.mediaType,
      summary: event.data.artifact.summary,
    })
  }
  if (event.type === "agent.heartbeat") {
    return createRuntimeEvent(event, context, "run.heartbeat", { activity: event.data.activity })
  }
  if (event.type === "agent.completed") {
    return createRuntimeEvent(event, context, "run.settled", {
      result: "completed",
      ...(context.executionID ? { executionID: context.executionID } : {}),
      ...(event.data.summary ? { summary: event.data.summary } : {}),
    })
  }
  if (event.type === "agent.failed") {
    return createRuntimeEvent(event, context, "run.settled", {
      result: "failed",
      failureCode: event.data.error.code,
      ...(context.executionID ? { executionID: context.executionID } : {}),
    })
  }
  return createRuntimeEvent(event, context, "run.settled", {
    result: "cancelled",
    ...(context.executionID ? { executionID: context.executionID } : {}),
  })
}

function projectParentEvents(
  event: AgentEvent,
  context: NexumAgentEventProjectionContext,
): readonly RuntimeEventInput[] {
  if (!hasParentSummaryContext(context)) return []
  if (event.type === "agent.started") {
    return [createParentLifecycleEvent(event, context, "subagent.started", "running")]
  }
  if (event.type === "agent.permission.requested") {
    return [createParentProgressEvent(event, context, "waiting_permission")]
  }
  if (event.type === "agent.question.requested") {
    return [createParentProgressEvent(event, context, "waiting_response")]
  }
  if (event.type === "agent.heartbeat") {
    return [createParentProgressEvent(
      event,
      context,
      event.data.activity === "waiting" ? "waiting_response" : "active",
    )]
  }
  if (event.type === "agent.completed" || event.type === "agent.failed" || event.type === "agent.cancelled") {
    const status = event.type === "agent.completed"
      ? "completed"
      : event.type === "agent.failed"
        ? "failed"
        : "cancelled"
    const lifecycle = createParentLifecycleEvent(
      event,
      context,
      `subagent.${status}`,
      status,
      event.type === "agent.failed" ? event.data.error.code : undefined,
    )
    const resultID = context.resultID ?? `${event.taskID}:${event.dispatchID}`
    const ready = createRuntimeEvent(event, context, "subagent.result.ready", {
      parentSessionID: context.parentSessionID,
      childSessionID: context.childSessionID,
      executionID: context.executionID ?? event.dispatchID,
      resultID,
      status,
    }, context.parentSessionID, "result-ready")
    return [lifecycle, ready]
  }
  return []
}

function createParentLifecycleEvent(
  event: AgentEvent,
  context: NexumAgentEventProjectionContext,
  type: string,
  status: "running" | "completed" | "failed" | "cancelled",
  failureCode?: string,
): RuntimeEventInput {
  return createRuntimeEvent(event, context, type, {
    parentSessionID: context.parentSessionID,
    childSessionID: context.childSessionID,
    name: context.name,
    ...(context.label ? { label: context.label } : {}),
    mode: context.mode,
    status,
    depth: context.depth ?? 1,
    ...(context.executionID ? { executionID: context.executionID } : {}),
    ...(context.runID ? { runID: context.runID } : {}),
    ...(failureCode ? { failureCode } : {}),
  }, context.parentSessionID, "lifecycle")
}

function createParentProgressEvent(
  event: AgentEvent,
  context: NexumAgentEventProjectionContext,
  activityState: "active" | "waiting_permission" | "waiting_response",
): RuntimeEventInput {
  return createRuntimeEvent(event, context, "subagent.progress", {
    parentSessionID: context.parentSessionID,
    childSessionID: context.childSessionID,
    name: context.name,
    ...(context.label ? { label: context.label } : {}),
    mode: context.mode,
    status: "running",
    depth: context.depth ?? 1,
    activityState,
    ...(context.executionID ? { executionID: context.executionID } : {}),
  }, context.parentSessionID, "progress")
}

function createRuntimeEvent(
  event: AgentEvent,
  context: NexumAgentEventProjectionContext,
  type: string,
  data: Record<string, unknown>,
  sessionID = context.sessionID,
  suffix = "child",
): RuntimeEventInput {
  return {
    eventID: `agent:${event.eventID}:${suffix}`,
    runID: context.runID ?? event.dispatchID,
    type,
    sessionID,
    occurredAt: event.occurredAt,
    ...(context.requestId ? { requestId: context.requestId } : {}),
    ...(context.traceId ? { traceId: context.traceId } : {}),
    ...(context.workflowId ? { workflowId: context.workflowId } : {}),
    data,
  }
}

function hasParentSummaryContext(
  context: NexumAgentEventProjectionContext,
): context is NexumAgentEventProjectionContext & {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly name: string
  readonly mode: NexumSubagentMode
} {
  return Boolean(context.parentSessionID && context.childSessionID && context.name && context.mode)
}
