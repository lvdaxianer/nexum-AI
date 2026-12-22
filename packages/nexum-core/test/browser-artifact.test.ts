import { expect, test } from "bun:test"
import { createNexumBrowserArtifactStore } from "../src/browser-artifact.ts"

test("Artifact Store 保存内容引用并按 Session 查询", async () => {
  const store = createNexumBrowserArtifactStore({ now: () => "2026-12-20T00:00:00.000Z" })
  const artifact = await store.save({
    browserSessionID: "browser-session-001",
    pageID: "browser-page-001",
    kind: "screenshot",
    mediaType: "image/png",
    content: new Uint8Array([1, 2, 3]),
    summary: "登录页截图",
  })

  expect(artifact.contentRef).toBe(`browser://${artifact.id}`)
  expect(artifact.byteLength).toBe(3)
  expect(artifact.digest).toBe("039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81")
  expect((artifact as unknown as { content?: unknown }).content).toBeUndefined()
  expect(await store.list("browser-session-001")).toEqual([artifact])
  expect(await store.list("browser-session-002")).toEqual([])
  expect(await store.get(artifact.id)).toMatchObject({ ...artifact, content: new Uint8Array([1, 2, 3]) })
})

test("Artifact Store 拒绝超出上限的内容且不留下记录", async () => {
  const store = createNexumBrowserArtifactStore({ maxBytes: 4 })
  await expect(store.save({
    browserSessionID: "browser-session-001",
    kind: "dom",
    mediaType: "text/html",
    content: "12345",
  })).rejects.toMatchObject({ code: "browser_artifact_limit_exceeded" })
  expect(await store.list("browser-session-001")).toEqual([])
})
