import { expect, test } from "bun:test"

const styles = await Bun.file(new URL("../src/styles.css", import.meta.url)).text()

test("ChatSurface keeps desktop chat typography compact while protecting mobile copy", () => {
    expect(styles).toMatch(/--nexum-chat-fs-copy:\s*14px;/)
    expect(styles).toMatch(/--nexum-chat-fs-transcript:\s*12\.5px;/)
  expect(styles).toMatch(/\.nexum-chat-turn-main\s*\{[^}]*line-height:\s*1\.62;/s)
    expect(styles).toMatch(/\.nexum-chat-copy\s*\{[^}]*line-height:\s*1\.62;/s)
  expect(styles).toMatch(/\.nexum-chat-execution\s*\{[^}]*font-size:\s*12px;/s)
  expect(styles).toMatch(/@container\s*\(max-width:\s*480px\)[\s\S]*?\.nexum-chat-copy,\s*\.nexum-chat-turn-main,\s*\.nexum-chat-user-bubble\s*\{[^}]*font-size:\s*12\.5px;/s)
  expect(styles).toMatch(/@container\s*\(max-width:\s*719\.98px\)[\s\S]*?--nexum-chat-fs-copy:\s*13px;/s)
  expect(styles).toMatch(/@container\s*\(max-width:\s*719\.98px\)[\s\S]*?\.nexum-chat-execution\s*\{[^}]*font-size:\s*11px;/s)
})
