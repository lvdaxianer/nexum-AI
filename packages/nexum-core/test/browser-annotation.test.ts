import { expect, test } from "bun:test"
import { createNexumBrowserAnnotation, toNexumBrowserAnnotationAttachment } from "../src/browser-annotation.ts"

test("Browser Annotation 结构化保存 HTML/CSS/source，并过滤凭证", () => {
  const annotation = createNexumBrowserAnnotation({
    browserSessionID: "browser-session-001",
    pageID: "browser-page-001",
    elementRef: "@e1",
    html: `<input value="secret-value" data-token="abc">`,
    computedStyle: { color: "red", password: "hunter2" },
    source: { path: "src/App.tsx", line: 42 },
    note: "修复 token: abc 的样式",
  })
  const attachment = toNexumBrowserAnnotationAttachment(annotation)
  expect(annotation.html).toContain("[REDACTED]")
  expect(annotation.computedStyle).toMatchObject({ password: "[REDACTED]" })
  expect(annotation.note).toContain("token=[REDACTED]")
  expect(attachment).not.toHaveProperty("content")
})
