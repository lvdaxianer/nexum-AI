import { expect, test } from "bun:test"
import { createInMemoryCapabilityManifestStore } from "../src/capability-manifest-store.ts"

test("pins manifest digest without turning trust into permission", async () => {
  const store = createInMemoryCapabilityManifestStore()
  await store.upsert({
    capabilityID: "skill:local",
    kind: "skill",
    name: "local",
    version: "1.0.0",
    source: "/tmp/skill",
    digest: "sha256:one",
    capabilities: ["tools"],
    declaredPermissions: ["shell"],
    trust: "unknown",
    status: "ready",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  })
  const pin = await store.pin({ sessionID: "session-1", capabilityID: "skill:local", manifestDigest: "sha256:one", status: "review_required", updatedAt: "2026-12-20T00:00:00.000Z" })
  expect(pin).toMatchObject({ manifestDigest: "sha256:one", status: "review_required" })
  expect(await store.listPins("session-1")).toEqual([pin])
})
