import { expect, test } from "bun:test"

test("子代理点击后打开只读完整会话抽屉", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()

  expect(source).toContain("function SubagentTranscriptModal")
  expect(source).toContain("loadSubagentTranscript")
  expect(source).toContain('role="dialog"')
  expect(source).toContain("nexum-chat-subagent-transcript-modal")
  expect(source).toContain("nexum-chat-subagent-transcript-readonly")
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-modal\s*\{[^}]*position:\s*absolute;/s)
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-drawer\s*\{[^}]*right:\s*0;/s)
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-drawer\s*\{[^}]*height:\s*100%;/s)
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-entry\.is-agent\s*\{[^}]*background:\s*transparent;/s)
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-entry\.is-user\s*\{[^}]*justify-content:\s*flex-end;/s)
})

test("子代理会话抽屉仅通过关闭按钮或 Escape 显式关闭，避免误触遮罩或重复选中丢失进度", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const modal = source.slice(source.indexOf("function SubagentTranscriptModal"), source.indexOf("function subagentStatusLabel"))
  const toggle = source.slice(source.indexOf("function toggleSubagentLive"), source.indexOf("function closeSubagentTranscript"))

  expect(modal).not.toContain("closeOnBackdrop")
  expect(toggle).not.toContain("closeSubagentTranscript()")
})

test("子代理会话抽屉不包含输入框和发送入口", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const modal = source.slice(source.indexOf("function SubagentTranscriptModal"), source.indexOf("function subagentStatusLabel"))

  expect(modal).toContain("nexum-chat-subagent-transcript-readonly")
  expect(modal).not.toContain("textarea")
  expect(modal).not.toContain("nexum-chat-composer")
  expect(modal).not.toContain("sendMessage")
})

test("子代理结算回执按 Markdown 排版渲染，长文限制高度内部滚动", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()
  const modal = source.slice(source.indexOf("function SubagentTranscriptModal"), source.indexOf("function subagentStatusLabel"))

  expect(modal).toContain('<MarkdownView class="nexum-chat-copy" content={receiptItem().summary} />')
  expect(modal).not.toMatch(/transcript-receipt[^>]*>\{receiptItem\(\)\.summary\}/)
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-receipt\s*\{[^}]*max-height:\s*38vh;/s)
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-receipt\s*\{[^}]*overflow-y:\s*auto;/s)
})

test("主消息流的子代理结算项按 Markdown 排版渲染，不用分隔条形态", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()

  expect(source).toContain('<MarkdownView class="nexum-chat-settlement nexum-chat-copy"')
  expect(styles).toMatch(/\.nexum-chat-settlement\s*\{[^}]*border-left:\s*2px solid var\(--nexum-chat-accent\);/s)
  expect(styles).toMatch(/\.nexum-chat-settlement\s*\{[^}]*max-height:\s*30vh;/s)
  expect(styles).not.toMatch(/\.nexum-chat-settlement\s*\{[^}]*background:/s)
})
