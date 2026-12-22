import type {
  AgentEvent,
  AgentMessageDeltaEvent,
} from "@nexum/protocol"

export interface NexumAgentEventBufferOptions {
  /** 单个合并事件的最大文本长度；超出后在下一个事件边界 flush。 */
  readonly maxDeltaLength?: number
  /** 事件去重窗口的最大大小，避免长会话无限增长。 */
  readonly maxSeenEventIDs?: number
}

export interface NexumAgentEventBuffer {
  /** 接收一个规范事件，返回需要立即持久化的事件批次。 */
  readonly push: (event: AgentEvent) => readonly AgentEvent[]
  /** 显式结束当前批次并返回待持久化事件。 */
  readonly flush: () => readonly AgentEvent[]
  readonly pendingCount: number
}

export function createNexumAgentEventBuffer(options: NexumAgentEventBufferOptions = {}): NexumAgentEventBuffer {
  const maxDeltaLength = normalizeLimit(options.maxDeltaLength, 4_096)
  const maxSeenEventIDs = normalizeLimit(options.maxSeenEventIDs, 4_096)
  const seenEventIDs = new Set<string>()
  const seenOrder: string[] = []
  let pendingDelta: AgentMessageDeltaEvent | undefined
  let terminalSeen = false

  const rememberEvent = (eventID: string): boolean => {
    if (seenEventIDs.has(eventID)) return false
    seenEventIDs.add(eventID)
    seenOrder.push(eventID)
    if (seenOrder.length > maxSeenEventIDs) {
      const expired = seenOrder.shift()
      if (expired) seenEventIDs.delete(expired)
    }
    return true
  }

  return {
    get pendingCount() {
      return pendingDelta ? 1 : 0
    },
    push(event) {
      if (!rememberEvent(event.eventID) || terminalSeen) return []
      if (event.type === "agent.message.delta") return pushDelta(event)

      const emitted = pendingDelta ? [pendingDelta] : []
      pendingDelta = undefined
      if (isTerminalEvent(event)) terminalSeen = true
      return [...emitted, event]
    },
    flush() {
      if (!pendingDelta) return []
      const emitted = [pendingDelta]
      pendingDelta = undefined
      return emitted
    },
  }

  function pushDelta(event: AgentMessageDeltaEvent): readonly AgentEvent[] {
    if (!pendingDelta) {
      if (event.data.delta.length >= maxDeltaLength) return [event]
      pendingDelta = event
      return []
    }
    if (
      pendingDelta.data.messageID === event.data.messageID &&
      pendingDelta.data.format === event.data.format &&
      pendingDelta.data.delta.length + event.data.delta.length <= maxDeltaLength
    ) {
      pendingDelta = {
        ...event,
        data: {
          ...event.data,
          delta: `${pendingDelta.data.delta}${event.data.delta}`,
        },
      }
      return []
    }
    const emitted = [pendingDelta]
    if (event.data.delta.length >= maxDeltaLength) {
      pendingDelta = undefined
      return [...emitted, event]
    }
    pendingDelta = event
    return emitted
  }
}

function isTerminalEvent(event: AgentEvent): boolean {
  return event.type === "agent.completed" || event.type === "agent.failed" || event.type === "agent.cancelled"
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  return Number.isSafeInteger(value) && value !== undefined && value > 0 ? value : fallback
}
