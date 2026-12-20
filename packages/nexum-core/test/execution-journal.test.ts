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
