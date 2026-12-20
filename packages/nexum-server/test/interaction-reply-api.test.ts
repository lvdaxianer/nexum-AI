import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createNexumQuestionPort } from "@nexum/application"
import { createNexumPermissionBroker, createNexumSessionService } from "./test-ports.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const directories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("replays duplicate Permission replies without settling twice", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-permission-reply-idempotency-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const permissionBroker = createNexumPermissionBroker()
  const evaluation = permissionBroker.evaluate({
    sessionID: session.sessionID,
    toolName: "shell",
    action: "shell",
    resource: "pwd",
    input: { command: "pwd" },
  })
  await Bun.sleep(0)
  const pending = (await permissionBroker.list(session.sessionID))[0]!
  const server = await startNexumServer({ port: 0, sessionService, permissionBroker })
  servers.push(server)
  const url = new URL(`/api/nexum/session/${session.sessionID}/permission/${pending.id}/reply`, server.url)
  const request = { method: "POST", headers: { "content-type": "application/json", "Idempotency-Key": "permission-reply-001" }, body: JSON.stringify({ decision: "deny" }) }

  const first = await fetch(url, request)
  const replay = await fetch(url, { ...request, body: JSON.stringify({ decision: "deny" }) })

  expect(first.status).toBe(200)
  expect(replay.status).toBe(200)
  expect(await replay.json()).toMatchObject({ data: { status: "denied", idempotent: true } })
  await expect(evaluation).resolves.toBe("deny")
})

test("replays duplicate Question replies without resolving twice", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-question-reply-idempotency-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const questionPort = createNexumQuestionPort()
  const question = questionPort.ask({
    id: "question-reply-001",
    sessionID: session.sessionID,
    toolCallID: "tool-question-001",
    questions: [{ header: "确认", question: "继续吗？", options: [{ label: "是", description: "继续" }] }],
  })
  await Bun.sleep(0)
  const server = await startNexumServer({ port: 0, sessionService, questionPort })
  servers.push(server)
  const url = new URL(`/api/nexum/session/${session.sessionID}/question/question-reply-001/reply`, server.url)
  const request = { method: "POST", headers: { "content-type": "application/json", "Idempotency-Key": "question-reply-001-key" }, body: JSON.stringify({ answers: [["是"]] }) }

  const first = await fetch(url, request)
  const replay = await fetch(url, { ...request, body: JSON.stringify({ answers: [["是"]] }) })

  expect(first.status).toBe(200)
  expect(replay.status).toBe(200)
  expect(await replay.json()).toMatchObject({ data: { status: "answered", idempotent: true } })
  await expect(question).resolves.toMatchObject({ ok: true })
})
