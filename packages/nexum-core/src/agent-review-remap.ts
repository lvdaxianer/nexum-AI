/** 基于旧/新文件文本的安全 Review 行号重映射。 */

import type { AgentReviewFeedback, AgentReviewFeedbackLocation, AgentReviewFeedbackRemap } from "@nexum/protocol"

export type NexumAgentReviewRemapInput = {
  readonly feedback: AgentReviewFeedback
  readonly oldText: string
  readonly newText: string
  readonly newRevision: string
}

export function remapNexumAgentReviewFeedback(input: NexumAgentReviewRemapInput): AgentReviewFeedbackRemap {
  const original: AgentReviewFeedbackLocation = {
    filePath: input.feedback.filePath,
    revision: input.feedback.side === "base" ? input.feedback.baseRevision : input.feedback.headRevision,
    startLine: input.feedback.startLine,
    endLine: input.feedback.endLine,
    side: input.feedback.side,
  }
  const oldLines = splitLines(input.oldText)
  const newLines = splitLines(input.newText)
  const block = oldLines.slice(input.feedback.startLine - 1, input.feedback.endLine).map(normalizeLine)
  const candidates = findCandidates(block, newLines).map((startLine) => ({
    filePath: input.feedback.filePath,
    revision: input.newRevision,
    startLine,
    endLine: startLine + block.length - 1,
    side: input.feedback.side,
  } satisfies AgentReviewFeedbackLocation))
  const contextualCandidates = filterByContext(candidates, input.feedback.context, newLines)
  const matched = contextualCandidates.length > 0 ? contextualCandidates : candidates
  if (matched.length === 1) return { feedbackID: input.feedback.feedbackID, status: "active", original, mapped: matched[0], candidates: matched }
  if (matched.length > 1) return { feedbackID: input.feedback.feedbackID, status: "ambiguous", original, candidates: matched }
  return { feedbackID: input.feedback.feedbackID, status: "stale", original, candidates: [] }
}

function findCandidates(block: readonly string[], lines: readonly string[]): readonly number[] {
  if (block.length === 0 || block.some((line) => line.length === 0)) return []
  return lines.flatMap((_, index) => {
    const candidate = lines.slice(index, index + block.length)
    return candidate.length === block.length && candidate.every((line, offset) => normalizeLine(line) === block[offset]) ? [index + 1] : []
  })
}

function filterByContext(
  candidates: readonly AgentReviewFeedbackLocation[],
  context: string | undefined,
  lines: readonly string[],
): readonly AgentReviewFeedbackLocation[] {
  if (!context?.includes("\n")) return candidates
  const contextLines = context.split("\n").map(normalizeLine).filter((line) => line.length > 0)
  if (contextLines.length === 0) return candidates
  return candidates.filter((candidate) => {
    const window = lines.slice(Math.max(0, candidate.startLine - 4), candidate.endLine + 3).map(normalizeLine)
    return contextLines.every((line) => window.includes(line))
  })
}

function splitLines(text: string): readonly string[] {
  return text.replace(/\r\n/g, "\n").split("\n").map((line, index, lines) => index === lines.length - 1 && line === "" ? undefined : line).filter((line): line is string => line !== undefined)
}

function normalizeLine(line: string): string {
  return line.trimEnd()
}
