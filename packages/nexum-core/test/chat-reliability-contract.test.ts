import { expect, test } from "bun:test"
import type {
  NexumInteractionRecoveryPort,
  NexumModelSnapshot,
  NexumModelSnapshotPort,
} from "../src/index.ts"

test("exposes model snapshot and interaction recovery ports", () => {
  const snapshot: NexumModelSnapshot = {
    modelID: "coding",
    protocol: "chat-completions",
    kind: "llm",
    capabilities: ["text", "tool_calling"],
    configDigest: "sha256:config",
  }
  const modelPort: NexumModelSnapshotPort = {
    capture: async () => snapshot,
    resolve: async () => ({ available: true }),
  }
  const recoveryPort: NexumInteractionRecoveryPort = {
    list: async () => [],
    get: async () => undefined,
    mark: async () => {
      throw new Error("fixture")
    },
  }

  expect(modelPort).toBeDefined()
  expect(recoveryPort).toBeDefined()
})
