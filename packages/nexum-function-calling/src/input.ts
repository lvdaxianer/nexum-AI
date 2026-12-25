import {
  createNexumToolFailure,
  type NexumJsonObject,
  type NexumJsonValue,
  type NexumToolInvocation,
  type NexumToolResult,
} from "@nexum/protocol"

export type NexumInputParser<T> = (input: NexumJsonObject) => T

export function executeNexumToolInput<T>(
  invocation: NexumToolInvocation,
  parse: NexumInputParser<T>,
  execute: (input: T) => Promise<NexumToolResult> | NexumToolResult,
): Promise<NexumToolResult> {
  try {
    return Promise.resolve(execute(parse(invocation.input)))
  } catch (error) {
    return Promise.resolve(createNexumToolFailure("tool_invalid_input", error instanceof Error ? error.message : "tool input is invalid"))
  }
}

export function requireSessionID(invocation: NexumToolInvocation): string {
  if (!invocation.sessionID) throw new Error("sessionID is required")
  return invocation.sessionID
}

export function requireString(input: NexumJsonObject, key: string): string {
  const value = input[key]
  if (typeof value !== "string" || value.length === 0) throw new Error(`${key} must be a non-empty string`)
  return value
}

export function rejectUnknownKeys(input: NexumJsonObject, allowed: readonly string[]): void {
  const known = new Set(allowed)
  const unknown = Object.keys(input).find((key) => !known.has(key))
  if (unknown) throw new Error(`unknown input field: ${unknown}`)
}

export function optionalString(input: NexumJsonObject, key: string): string | undefined {
  const value = input[key]
  if (value === undefined) return undefined
  if (typeof value !== "string") throw new Error(`${key} must be a string`)
  return value
}

export function optionalInteger(input: NexumJsonObject, key: string, fallback: number, minimum: number, maximum: number): number {
  const value = input[key]
  if (value === undefined) return fallback
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${key} must be an integer between ${minimum} and ${maximum}`)
  }
  return value
}

export function optionalStringArray(input: NexumJsonObject, key: string): readonly string[] | undefined {
  const value = input[key]
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.length === 0)) throw new Error(`${key} must be an array of non-empty strings`)
  return value
}

export function requireArray(input: NexumJsonObject, key: string): readonly NexumJsonValue[] {
  const value = input[key]
  if (!Array.isArray(value)) throw new Error(`${key} must be an array`)
  return value
}

export function requireObject(value: NexumJsonValue | undefined, label: string): NexumJsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${label} must be an object`)
  return value as NexumJsonObject
}

export function unavailableExecutor(message: string) {
  return (_invocation: NexumToolInvocation) => createNexumToolFailure("tool_configuration", message)
}

export function attachmentCitation(attachmentID: string, label?: string) {
  return [{ source: { kind: "attachment" as const, id: attachmentID }, ...(label === undefined ? {} : { label }) }]
}

export function sourceCitation(kind: "workspace" | "external", id: string, label?: string) {
  return [{ source: { kind, id }, ...(label === undefined ? {} : { label }) }]
}
