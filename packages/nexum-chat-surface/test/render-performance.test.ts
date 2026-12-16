import { expect, test } from "bun:test"
import {
  LIVE_ELAPSED_INTERVAL_MS,
  createMarkdownBlockCache,
  createVisibilityInterval,
  isNearScrollBottom,
  reuseStringSet,
  splitMarkdownBlocks,
} from "../src/chat-surface.tsx"

const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()

test("Markdown 按空行拆块，但代码围栏内的空行保持为同一块", () => {
  const content = [
    "第一段介绍。",
    "",
    "```ts",
    "const a = 1",
    "",
    "const b = 2",
    "```",
    "",
    "收尾说明。",
  ].join("\n")

  const blocks = splitMarkdownBlocks(content)

  expect(blocks).toHaveLength(3)
  expect(blocks[1]).toContain("const a = 1\n\nconst b = 2")
})

test("未闭合的代码围栏吞并后续内容，避免提前把代码拆成正文块", () => {
  const blocks = splitMarkdownBlocks("前文\n\n```python\ndef foo():\n\n    return 1\n\n后续说明")
  expect(blocks).toHaveLength(2)
  expect(blocks[1]).toContain("后续说明")
})

test("Markdown 块级缓存对未变化的分块只解析一次", () => {
  const parsed: string[] = []
  const render = createMarkdownBlockCache((block) => {
    parsed.push(block)
    return `<p>${block}</p>`
  })

  expect(render("稳定块")).toBe("<p>稳定块</p>")
  expect(render("稳定块")).toBe("<p>稳定块</p>")
  expect(render("新尾块")).toBe("<p>新尾块</p>")
  expect(parsed).toEqual(["稳定块", "新尾块"])
})

test("只有滚动位置接近底部时才跟随推理输出，用户上翻阅读时不强制拉回", () => {
  expect(isNearScrollBottom(1000, 952, 0, 48)).toBe(true)
  expect(isNearScrollBottom(1000, 800, 0, 48)).toBe(false)
  expect(isNearScrollBottom(1000, 800, 152, 48)).toBe(true)
})

test("推理块滚动写入按帧批处理，且离屏推理卡片使用更贴近真实高度的估算", () => {
  const reasoningView = source.slice(source.indexOf("function ReasoningView"), source.indexOf("export function historyItemsFromMessages"))
  expect(reasoningView).not.toContain("element.scrollTop = element.scrollHeight")
  expect(styles).toMatch(/\.nexum-chat-item\.chat-message\.reasoning\s*\{[^}]*contain-intrinsic-size:\s*auto 180px;/s)
})

test("状态计时器降频到 200ms，并在页面隐藏时暂停、恢复可见时重启", () => {
  expect(LIVE_ELAPSED_INTERVAL_MS).toBeGreaterThanOrEqual(200)

  let hidden = false
  let listener: (() => void) | undefined
  let nextHandle = 0
  const active = new Map<number, () => void>()
  const cleared: number[] = []
  const stop = createVisibilityInterval(() => undefined, LIVE_ELAPSED_INTERVAL_MS, {
    isHidden: () => hidden,
    onVisibilityChange: (callback) => {
      listener = callback
      return () => { listener = undefined }
    },
    setInterval: (callback) => {
      const id = ++nextHandle
      active.set(id, callback)
      return id
    },
    clearInterval: (handle) => {
      const id = handle as number
      active.delete(id)
      cleared.push(id)
    },
  })

  expect(active.size).toBe(1)
  hidden = true
  listener?.()
  expect(active.size).toBe(0)
  hidden = false
  listener?.()
  expect(active.size).toBe(1)

  stop()
  expect(active.size).toBe(0)
  expect(listener).toBeUndefined()
  expect(cleared).toHaveLength(2)
})

test("字符串集合内容不变时复用原引用，避免抽屉每帧重建回合索引", () => {
  const previous = new Set(["a", "b"])
  expect(reuseStringSet(previous, new Set(["b", "a"]))).toBe(previous)
  const changed = reuseStringSet(previous, new Set(["a", "c"]))
  expect(changed).not.toBe(previous)
  expect([...changed]).toEqual(["a", "c"])
})

test("块级缓存跨实例共享，重复出现的相同分块不再重复解析", () => {
  const firstParsed: string[] = []
  const first = createMarkdownBlockCache((block) => {
    firstParsed.push(block)
    return `<p>${block}</p>`
  })
  const secondParsed: string[] = []
  const second = createMarkdownBlockCache((block) => {
    secondParsed.push(block)
    return `<p>${block}</p>`
  })

  expect(first("跨实例块")).toBe("<p>跨实例块</p>")
  expect(second("跨实例块")).toBe("<p>跨实例块</p>")
  expect(secondParsed).toEqual([])
  expect(firstParsed).toEqual(["跨实例块"])
})

test("块级缓存满容时按最久未使用淘汰，不整块清空", () => {
  const parsed: string[] = []
  const render = createMarkdownBlockCache((block) => {
    parsed.push(block)
    return block
  })
  for (let index = 0; index < 256; index++) render(`填充-${index}`)
  parsed.length = 0

  // 容量已满时再插入新块，只淘汰最久未使用的旧块，不整块清空。
  render("额外块")
  expect(parsed).toEqual(["额外块"])
  // 较新的块仍命中；若退化为整块清空，这里会重新解析。
  render("填充-255")
  expect(parsed).toEqual(["额外块"])
  // 最旧的块被淘汰，再次访问需要重新解析。
  render("填充-0")
  expect(parsed).toEqual(["额外块", "填充-0"])
})

test("拆块包装使用 display:contents，块间标题外边距仍按折叠计算", () => {
  expect(styles).toMatch(/\.nexum-chat-markdown-block\s*\{[^}]*display:\s*contents;/s)
})

test("流式期间边输出边排版：稳定块走缓存 HTML，尾块纯文本渲染", () => {
  const body = source.slice(source.indexOf("function AgentItemBody"), source.indexOf("function ExecutionRow"))
  expect(body).toContain('<LiveMarkdownView class="nexum-chat-copy"')
  expect(body).not.toContain('nexum-chat-copy is-plain')
  expect(source.slice(source.indexOf("function LiveMarkdownView"), source.indexOf("/** 完整的、以 Session 为边界的可嵌入聊天组件。")))
    .toContain("parts.slice(0, -1).map(renderBlock)")
  expect(styles).toMatch(/\.nexum-chat-copy \.nexum-chat-markdown-live-tail\s*\{[^}]*white-space:\s*pre-wrap;/s)
  expect(styles).not.toContain(".nexum-chat-copy.is-plain")
})

test("子代理抽屉遮罩带淡入过渡，并沿用动效降级", () => {
  expect(styles).toMatch(/\.nexum-chat-subagent-transcript-modal\s*\{[^}]*animation:[^;]*backdrop-in/s)
  expect(styles).toContain("@keyframes nexum-chat-backdrop-in")
})
