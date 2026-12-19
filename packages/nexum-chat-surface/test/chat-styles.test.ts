import { describe, expect, test } from "bun:test"

const chatSurfaceSource = await Bun.file(new URL("../src/chat-surface.tsx", import.meta.url)).text()
const chatSurfaceStyles = await Bun.file(new URL("../src/styles.css", import.meta.url)).text()

describe("ChatSurface execution-row presentation", () => {
  test("renders one model trigger with required task and optional image model choices", () => {
    expect(chatSurfaceSource).toContain('class="nexum-chat-model-trigger"')
    expect(chatSurfaceSource).toContain('aria-haspopup="dialog"')
    expect(chatSurfaceSource).toContain('class="nexum-chat-model-popover"')
    expect(chatSurfaceSource).toContain('role="radiogroup" aria-label={copy("taskModel")}')
    expect(chatSurfaceSource).toContain('role="radiogroup" aria-label={copy("imageParser")}')
    expect(chatSurfaceSource).toContain('onClick={() => void handleModelChange("multimodal", "")}')
    expect(chatSurfaceSource).not.toContain("nexum-chat-model-vision")
    expect(chatSurfaceStyles).not.toContain(".nexum-chat-model-vision")
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-model-trigger\s*\{[^}]*border-radius:\s*999px;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-model-popover\s*\{[^}]*position:\s*absolute;/s)
  })

  test("keeps the model popover opaque, height-bounded, and dismissible", () => {
    expect(chatSurfaceSource).toContain('class="nexum-chat-model-popover-body"')
    expect(chatSurfaceSource).toContain("data-model-picker")
    expect(chatSurfaceSource).toContain('target.closest("[data-model-picker]")')
    expect(chatSurfaceSource).toContain("if (modelPickerOpen())")
    const popoverRule = chatSurfaceStyles.match(/\.nexum-chat-model-popover\s*\{([^}]*)\}/s)?.[1] ?? ""
    expect(popoverRule).toContain("background: var(--nexum-chat-bubble-agent-bg);")
    expect(popoverRule).toContain("max-height: var(--nexum-chat-model-popover-max-height, min(400px, calc(100dvh - 140px)));")
    expect(popoverRule).toContain("overflow: hidden;")
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-model-popover-body\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;/s)
    expect(chatSurfaceStyles).toContain(".nexum-chat-model-popover-body::-webkit-scrollbar-track")
    expect(chatSurfaceSource).toContain('class="nexum-chat-model-trigger-chevron"')
    expect(chatSurfaceSource).toContain('<svg viewBox="0 0 12 12"')
    expect(chatSurfaceSource).not.toContain('aria-hidden="true">⌄</span>')
  })

  test("offers model search and filtered lists when the catalog grows", () => {
    expect(chatSurfaceSource).toContain('class="nexum-chat-model-search-input"')
    expect(chatSurfaceSource).toContain('placeholder={copy("searchModels")}')
    expect(chatSurfaceSource).toContain("<For each={filteredLLMModels()}>")
    expect(chatSurfaceSource).toContain("<For each={filteredMultimodalModels()}>")
    expect(chatSurfaceSource).toContain('copy("noMatchingModels")')
    expect(chatSurfaceSource).toContain('class="nexum-chat-model-scroll-fade"')
    expect(chatSurfaceStyles).toContain(".nexum-chat-model-search-input:focus")
    expect(chatSurfaceStyles).toContain(".nexum-chat-model-scroll-fade")
  })

  test("shows a persistent copy action below completed assistant answers", () => {
    expect(chatSurfaceSource).toContain('class="nexum-chat-item-footer"')
    expect(chatSurfaceSource).toContain('props.item.status !== "streaming"')
    expect(chatSurfaceSource).toContain('"is-copied": copied()')
    expect(chatSurfaceStyles).toContain(".nexum-chat-item-footer .nexum-chat-copy-button")
    expect(chatSurfaceStyles).not.toContain("article.nexum-chat-item > .nexum-chat-copy-button")
  })

  test("exposes host footer extras in the bottom-right status row", () => {
    expect(chatSurfaceSource).toContain("readonly footerExtras?: JSX.Element")
    expect(chatSurfaceSource).toContain("props.footerExtras")
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-footer-extras\s*\{[^}]*display:\s*inline-flex;/s)
  })

  test("renders subagent receipts as full-width status cards", () => {
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-card\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-card\s*\{[^}]*background:\s*var\(--nexum-chat-panel\);/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-item\.subagent\.status-failed \.nexum-chat-subagent-card\s*\{[^}]*background:\s*var\(--nexum-chat-danger-soft\);/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-inline-perm\s*\{[^}]*align-items:\s*center;/s)
  })

  test("renders turn headers with live stats pills", () => {
    expect(chatSurfaceSource).toContain('class="nexum-chat-turn-head"')
    expect(chatSurfaceSource).toContain('class="nexum-chat-turn-stats"')
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-turn-stats\s*\{[^}]*border-radius:\s*999px;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-turn-stats\.has-failed\s*\{[^}]*color:\s*var\(--nexum-chat-danger\);/s)
  })

  test("renders the subagent rail as status cards with a running-count pill", () => {
    expect(chatSurfaceSource).toContain('class="nexum-chat-subagent-rail-glyph"')
    expect(chatSurfaceSource).toContain('class="nexum-chat-subagent-rail-perm"')
    expect(chatSurfaceSource).toContain('function railGlyph(')
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-rail\s*\{[^}]*flex:\s*0 0 280px;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-rail-item\s*\{[^}]*grid-template-columns:\s*1\.1rem minmax\(0, 1fr\) auto;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-rail-item\.status-running \.nexum-chat-subagent-rail-glyph[^{]*\{[^}]*animation:\s*nexum-chat-spin/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-rail-list\s*\{[^}]*align-content:\s*start;/s)
  })

  test("renders the drawer with live stats, run separators, and a terminal receipt", () => {
    expect(chatSurfaceSource).toContain("const drawerStats = createMemo(")
    expect(chatSurfaceSource).toContain('class="nexum-chat-subagent-run-sep"')
    expect(chatSurfaceSource).toContain('class="nexum-chat-subagent-transcript-receipt"')
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-transcript-receipt\s*\{[^}]*border-left:\s*2px solid var\(--nexum-chat-accent\);/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-transcript-receipt\.is-failed\s*\{[^}]*border-left-color:\s*var\(--nexum-chat-danger\);/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-run-sep-label\s*\{[^}]*font-family:\s*ui-monospace/s)
  })

  test("forces execution rows onto a single line with explicit glyph placement", () => {
    expect(chatSurfaceStyles).toMatch(/@container\s*\(max-width:\s*480px\)[\s\S]*?\.nexum-chat-execution\s*\{[^}]*grid-template-columns:\s*1\.1rem auto minmax\(0, 1fr\) auto 0\.8rem;/s)
    expect(chatSurfaceStyles).toMatch(/@container\s*\(max-width:\s*480px\)[\s\S]*?\.nexum-chat-execution > \.nexum-chat-exec-glyph\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*1;/s)
    expect(chatSurfaceStyles).not.toMatch(/span:not\(\.nexum-chat-status-dot\)/)
  })

  test("renders a live tail indicator that follows the current activity", () => {
    expect(chatSurfaceSource).toContain("function LiveTailIndicator(")
    expect(chatSurfaceSource).toContain('class="nexum-chat-live-tail"')
    expect(chatSurfaceSource).toContain("const liveTailItem = createMemo(")
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-live-tail\s*\{[^}]*align-items:\s*center;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-live-tail \.tail-stars\s*\{[^}]*animation:\s*nexum-chat-spin/s)
  })

  test("renders the thinking line without a card and without a teaser", () => {
    expect(chatSurfaceSource).toContain('class="thinking-elapsed"')
    expect(chatSurfaceSource).toContain('class="thinking-card"')
    expect(chatSurfaceSource).not.toContain('class="reasoning-teaser"')
    expect(chatSurfaceStyles).toMatch(/\.thinking-card\s*\{[^}]*margin:\s*0 0 6px;/s)
    expect(chatSurfaceStyles).not.toContain(".reasoning-teaser")
  })

  test("keeps long permission resources on one line with an ellipsis", () => {
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-permission-request\s*\{[^}]*min-width:\s*0;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-subagent-permission-request span\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s)
  })

  test("renders every execution row as a full-width grid status card", () => {
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-execution\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-execution\s*\{[^}]*grid-template-columns:\s*1\.1rem auto minmax\(0, 1fr\) auto auto;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-execution\s*\{[^}]*align-items:\s*center;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-execution\s*\{[^}]*background:\s*var\(--nexum-chat-panel\);/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-item\.status-failed \.nexum-chat-execution\s*\{[^}]*background:\s*var\(--nexum-chat-danger-soft\);/s)
  })

  test("keeps model process rows as full-width status cards", () => {
    expect(chatSurfaceSource).toContain('"is-model-process": props.item.eventType === "model.attempt" || props.item.eventType === "model.retry"')
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-execution\.is-model-process\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-execution\.is-model-process\s*\{[^}]*background:\s*var\(--nexum-chat-panel\);/s)
  })

  test("maps run state to status glyphs with a spinning running state", () => {
    expect(chatSurfaceSource).toContain("function executionGlyph(")
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-exec-glyph\s*\{[^}]*width:\s*1\.1rem;/s)
    expect(chatSurfaceStyles).toMatch(/\.nexum-chat-item\.status-running \.nexum-chat-exec-glyph[^{]*\{[^}]*animation:\s*nexum-chat-spin/s)
    expect(chatSurfaceStyles).toContain("@keyframes nexum-chat-spin")
  })

  test("renders the thinking line with stars and breathing dots", () => {
    expect(chatSurfaceSource).toContain('class="thinking-stars"')
    expect(chatSurfaceSource).toContain('class="thinking-dots"')
    expect(chatSurfaceStyles).toMatch(/\.thinking-stars\s*\{[^}]*color:\s*var\(--nexum-chat-accent\);/s)
    expect(chatSurfaceStyles).toMatch(/\.thinking-dots i\s*\{[^}]*animation:\s*nexum-chat-blink/s)
    expect(chatSurfaceStyles).toContain("@keyframes nexum-chat-blink")
  })
})
