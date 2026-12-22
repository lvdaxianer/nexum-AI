import { expect, test } from "bun:test"
import type { ModelPort } from "../src/index.ts"
import { createNexumCodingLoop, createNexumSessionService } from "../src/index.ts"
import { createInMemoryExecutionJournalStore } from "../../nexum-persistence/src/execution-journal-store.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"

test("records an ordered execution journal that can be replayed", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-execution-journal" })
  const journal = createInMemoryExecutionJournalStore()
  const model: ModelPort = {
    async *prompt() {
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
    executionJournal: journal,
  })

  await loop.run({ sessionID: session.sessionID, executionID: "execution-1", text: "hello" })

  const entries = await journal.list({ sessionID: session.sessionID, executionID: "execution-1" })
  expect(entries.map((entry) => entry.type)).toEqual([
    "execution.claimed",
    "execution.started",
    "execution.step.started",
    "execution.step.completed",
    "execution.completed",
  ])
  expect(entries.map((entry) => entry.sequence)).toEqual([1, 2, 3, 4, 5])
})

test("records permission and tool outcomes without persisting tool output", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-execution-journal-tool" })
  const journal = createInMemoryExecutionJournalStore()
  let calls = 0
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        calls += 1
        if (calls === 1) {
          yield { type: "tool-call", toolCallID: "call-1", toolName: "read", toolInput: { path: "README.md" } }
          return
        }
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "sensitive tool output" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
    executionJournal: journal,
  })

  await loop.run({ sessionID: session.sessionID, executionID: "execution-tool", text: "read" })

  const entries = await journal.list({ executionID: "execution-tool" })
  expect(entries.map((entry) => entry.type)).toContain("execution.permission.resolved")
  expect(entries.map((entry) => entry.type)).toContain("execution.tool.completed")
  expect(entries.find((entry) => entry.type === "execution.tool.completed")?.data).not.toHaveProperty("output")
})

test("records compaction lifecycle facts", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-execution-journal-compaction" })
  const journal = createInMemoryExecutionJournalStore()
  const loop = createNexumCodingLoop({
    model: {
      estimateContextTokens() {
        return {
          inputTokens: 100,
          source: "heuristic" as const,
          confidence: "conservative" as const,
          breakdown: { messages: 100, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
        }
      },
      async *prompt() { yield { type: "completed" } },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
    executionJournal: journal,
    contextCompaction: { async compact(input) { return { summary: "summary", recentMessages: input.messages.slice(-1), context: [] } } },
    compactionThreshold: 1,
  })

  await loop.run({ sessionID: session.sessionID, executionID: "execution-compaction", text: "compact" })

  expect((await journal.list({ executionID: "execution-compaction" })).map((entry) => entry.type)).toEqual(expect.arrayContaining([
    "execution.compaction.started",
    "execution.compaction.completed",
  ]))
})
