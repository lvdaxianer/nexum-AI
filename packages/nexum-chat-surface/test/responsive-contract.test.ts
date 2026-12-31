import { expect, test } from "bun:test"

test("ChatSurface composer publishes semantic top control and action rows", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  expect(source).toContain('class="nexum-chat-composer-top"')
  expect(source).toContain('class="nexum-chat-composer-bar prompt-bar"')
  expect(source).toContain('class="nexum-chat-goal-toggle"')
  expect(source).toContain('type="checkbox"')
  expect(source).toContain("handleGoalModeChange")
  expect(source).toContain('class="nexum-chat-goal-panel"')
  expect(source).toContain("handleGoalAction")
  expect(source).toContain("confirmCancelGoal")
})

test("ChatSurface composer keeps actions usable in narrow containers", async () => {
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()
  expect(styles).toContain("@container (max-width: 480px)")
  expect(styles).toContain(".nexum-chat-composer-top")
  expect(styles).toContain("flex-wrap: wrap")
  expect(styles).toContain("min-height: var(--nexum-chat-tap-min)")
  expect(styles).not.toContain(".nexum-chat-composer-top { display: none")
  expect(styles).toContain(".nexum-chat-goal-toggle")
  expect(styles).not.toContain(":has(")
})

test("ChatSurface exposes a collapsed read-only task progress panel", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()
  expect(source).toContain('data-testid="task-progress-panel"')
  expect(source).toContain('aria-expanded={taskProgressOpen()}')
  expect(source).toContain("readTaskProgressEvent")
  expect(source).toContain("mergeTaskProgressState")
  expect(styles).toContain(".nexum-chat-task-progress")
  expect(styles).toContain("@container (max-width: 480px)")
})

test("ChatSurface declares subagent signals before task progress memo", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const subagentsSignal = source.indexOf("const [subagents, setSubagents]")
  const activitySignal = source.indexOf("const [subagentActivity, setSubagentActivity]")
  const taskProgressMemo = source.indexOf("const currentTaskProgress = createMemo")
  expect(subagentsSignal).toBeGreaterThanOrEqual(0)
  expect(activitySignal).toBeGreaterThanOrEqual(0)
  expect(taskProgressMemo).toBeGreaterThanOrEqual(0)
  expect(subagentsSignal).toBeLessThan(taskProgressMemo)
  expect(activitySignal).toBeLessThan(taskProgressMemo)
})

test("ChatSurface bubble theme exposes user/agent bubble and motion tokens", async () => {
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()
  expect(styles).toContain("--nexum-chat-bubble-user-from")
  expect(styles).toContain("--nexum-chat-bubble-agent-bg")
  expect(styles).toContain('data-theme="dark"')
  expect(styles).toContain(".nexum-chat-cursor")
  expect(styles).toContain("prefers-reduced-motion")
})
