import { expect, test } from "bun:test"

test("子代理 transcript 弹框暴露待审批权限和决定按钮", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const modal = source.slice(source.indexOf("function SubagentTranscriptModal"), source.indexOf("function subagentStatusLabel"))

  expect(modal).toContain("readonly permissions: readonly ChatSubagentPermission[]")
  expect(modal).toContain("readonly onPermission")
  expect(modal).toContain("nexum-chat-subagent-transcript-permission")
  expect(modal).toContain("props.onPermission(item().childSessionID, permission.id")
  expect(modal).toContain('"subagentAllowOnce"')
  expect(modal).toContain('"subagentAllowAlways"')
  expect(modal).toContain('"subagentDeny"')
  expect(modal).toContain('role="alert"')
})

test("transcript 弹框接收当前 child 的权限状态", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const modalUsage = source.slice(source.indexOf("<SubagentTranscriptModal"), source.indexOf("</div>\n    </section>", source.indexOf("<SubagentTranscriptModal")))

  expect(modalUsage).toContain("permissions={subagentPermissions()[subagentLiveTarget()] ?? []}")
  expect(modalUsage).toContain("onPermission={(childSessionID, requestID, decision) => void replySubagentPermission")
})

test("打开子代理详情时刷新当前 child 的待审批权限", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const toggle = source.slice(source.indexOf("function toggleSubagentLive"), source.indexOf("function closeSubagentTranscript"))

  expect(toggle).toContain("loadSubagentPermissions(childSessionID, lifecycleTokens.current())")
})

test("加载 child 状态时把 pending 权限同步到抽屉决定区", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const load = source.slice(source.indexOf("async function loadSubagentTranscript"), source.indexOf("/** 右侧列表与窄屏顶部面板共用的 transcript 开关。 */"))

  expect(load).toContain("state.pendingPermissions")
  expect(load).toContain("setSubagentPermissions")
  expect(load).toContain("parentSessionID: props.sessionID")
  expect(load).toContain("childSessionID")
})

test("child 权限事件能够清理已解决请求并保留失败重试提示", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const parentStream = source.slice(source.indexOf('if (event.type === "subagent.permission.requested"'), source.indexOf("if (isSubagentResultReadyEvent"))
  const reply = source.slice(source.indexOf("async function replySubagentPermission"), source.indexOf("function applyEventState"))

  expect(parentStream).toContain('event.type === "subagent.permission.resolved"')
  expect(parentStream).toContain("clearSubagentPermission(childSessionID")
  expect(reply).toContain("setSubagentPermissionError")
  expect(reply).toContain("setSubagentPermissionError(\"\")")
})

test("父事件流先处理子代理权限事件再进入通用子代理分支", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const permissionBranch = source.indexOf('if (event.type === "subagent.permission.requested"')
  const genericBranch = source.indexOf("if (isSubagentEvent(event))")

  expect(permissionBranch).toBeGreaterThanOrEqual(0)
  expect(genericBranch).toBeGreaterThanOrEqual(0)
  expect(permissionBranch).toBeLessThan(genericBranch)
})

test("打开子代理详情时只加载最近 5 条历史并继续订阅实时事件", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const load = source.slice(source.indexOf("async function loadSubagentTranscript"), source.indexOf("/** 右侧列表与窄屏顶部面板共用的 transcript 开关。 */"))

  expect(source).toContain("const subagentTranscriptPageSize = 5")
  expect(load).toContain("adapter.loadHistory({ sessionID: childSessionID, limit: subagentTranscriptPageSize })")

  const toggle = source.slice(source.indexOf("function toggleSubagentLive"), source.indexOf("function closeSubagentTranscript"))
  expect(toggle).toContain("connectSubagentEvents(childSessionID, lifecycleTokens.current(), replayActive)")
})
