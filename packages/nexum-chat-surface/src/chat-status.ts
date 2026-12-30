export function shouldApplyChatStatusEvent(currentStatus: string, eventType: string): boolean {
  if (!isTerminalSessionStatus(currentStatus)) return true
  return isTerminalEventForSurface(eventType)
}

export function isTerminalSessionStatus(value: string): boolean {
  return value === "completed" || value === "failed" || value === "cancelled"
}

export function shouldReconcileTerminalState(localStatus: string, sessionStatus: string): boolean {
  return isTerminalSessionStatus(sessionStatus) || localStatus === "recovering"
}

export function isTerminalEventForSurface(type: string): boolean {
  return type === "run.completed" || type === "run.failed" || type === "run.cancelled" || type === "run.timeout" || type === "run.settled" || type === "session.completed" || type === "session.failed" || type === "session.cancelled"
}

export function terminalStatusFromEvent(type: string): "completed" | "failed" | "cancelled" | undefined {
  if (type === "run.completed" || type === "session.completed") return "completed"
  if (type === "run.cancelled" || type === "session.cancelled") return "cancelled"
  if (type === "run.failed" || type === "run.timeout" || type === "session.failed") return "failed"
  return undefined
}
