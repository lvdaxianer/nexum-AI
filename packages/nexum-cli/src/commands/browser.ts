import { NEXUM_BROWSER_TOOL_NAMES, type BrowserToolName } from "@nexum/protocol"

export type NexumBrowserJsonCommand = {
  readonly sessionID: string
  readonly toolName: BrowserToolName
  readonly input: Record<string, unknown>
}

export type NexumBrowserJsonResult = {
  readonly ok: boolean
  readonly output: string
  readonly errorCode?: string
  readonly status?: string
}

export type NexumBrowserToolExecutor = {
  readonly execute: (request: {
    readonly sessionID: string
    readonly toolName: string
    readonly action: string
    readonly resource: string
    readonly input: Record<string, unknown>
  }) => Promise<NexumBrowserJsonResult>
}

export function createNexumBrowserJsonCommandBridge(executor: NexumBrowserToolExecutor): {
  readonly execute: (command: NexumBrowserJsonCommand) => Promise<NexumBrowserJsonResult>
  readonly executeLine: (line: string) => Promise<string>
} {
  return {
    execute: async (command) => {
      if (!command.sessionID.trim() || !NEXUM_BROWSER_TOOL_NAMES.includes(command.toolName)) return invalid("Browser command 参数无效")
      return executor.execute({
        sessionID: command.sessionID,
        toolName: command.toolName,
        action: command.toolName,
        resource: command.toolName,
        input: command.input,
      })
    },
    executeLine: async (line) => {
      const command = parseCommand(line)
      return JSON.stringify(await (command ? execute(command) : invalid("Browser command JSON 无效")))
    },
  }

  function execute(command: NexumBrowserJsonCommand): Promise<NexumBrowserJsonResult> {
    return executor.execute({
      sessionID: command.sessionID,
      toolName: command.toolName,
      action: command.toolName,
      resource: command.toolName,
      input: command.input,
    })
  }
}

function parseCommand(line: string): NexumBrowserJsonCommand | undefined {
  try {
    const value = JSON.parse(line) as Record<string, unknown>
    if (typeof value.sessionID !== "string" || typeof value.toolName !== "string" || !NEXUM_BROWSER_TOOL_NAMES.includes(value.toolName as BrowserToolName) || typeof value.input !== "object" || value.input === null || Array.isArray(value.input)) return undefined
    return { sessionID: value.sessionID, toolName: value.toolName as BrowserToolName, input: value.input as Record<string, unknown> }
  } catch {
    return undefined
  }
}

function invalid(output: string): NexumBrowserJsonResult {
  return { ok: false, output, errorCode: "invalid_input", status: "failed" }
}
