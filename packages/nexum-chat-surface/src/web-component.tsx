import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { ChatSurface } from "./chat-surface"
import type { ChatProtocolAdapter, ChatSurfaceProps, ChatSurfaceTheme } from "./index"

export type ChatSurfaceLocaleChangeDetail = {
  readonly locale?: string
}

/**
 * Web Component 向宿主转发的 Session 名称更新详情。
 */
export type ChatSurfaceSessionNameChangeDetail = {
  readonly sessionID: string
  readonly name: string
  readonly updatedAt: string
}

/** 注册 ChatSurface 的 light-DOM Web Component。 */
export function defineChatSurfaceElement(registry: CustomElementRegistry = globalThis.customElements) {
  if (registry.get("nexum-chat")) return

  class NexumChatElement extends HTMLElement {
    static observedAttributes = ["session-id", "api-base-url", "title", "theme", "show-header", "mode", "locale"]
    private adapterValue: ChatProtocolAdapter | undefined
    private dispose: (() => void) | undefined
    private disconnectToken = 0
    private setSessionID: ((value: string) => void) | undefined
    private setTitle: ((value: string) => void) | undefined
    private setTheme: ((value: ChatSurfaceTheme | undefined) => void) | undefined
    private setShowHeader: ((value: boolean) => void) | undefined
    private setMode: ((value: "plan" | "build" | undefined) => void) | undefined
    private setLocale: ((value: string | undefined) => void) | undefined

    get adapter() {
      return this.adapterValue
    }

    set adapter(value: ChatProtocolAdapter | undefined) {
      if (value === this.adapterValue) return
      this.adapterValue = value
      // 仅已连接文档时立即重建；未连接时由后续 connectedCallback 统一挂载一次
      if (this.isConnected) this.mount()
    }

    connectedCallback() {
      // 同一任务内重新连接属于 DOM/Teleport 搬移：旧实例尚未销毁，直接保留复用
      this.disconnectToken += 1
      if (this.dispose) return
      this.mount()
    }

    disconnectedCallback() {
      // 延迟到微任务再判定真实卸载，避免 insertBefore 移动节点时销毁并重拉历史/SSE
      const token = ++this.disconnectToken
      queueMicrotask(() => {
        if (this.disconnectToken !== token || this.isConnected) return
        this.teardown()
      })
    }

    attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
      if (oldValue === newValue) return
      if (name === "session-id") this.setSessionID?.(newValue ?? "")
      if (name === "title") this.setTitle?.(newValue ?? "")
      if (name === "theme") this.setTheme?.(normalizeTheme(newValue))
      if (name === "show-header") this.setShowHeader?.(newValue !== "false")
      if (name === "mode") this.setMode?.(newValue === "plan" || newValue === "build" ? newValue : undefined)
      if (name === "locale") {
        const locale = newValue ?? undefined
        this.setLocale?.(locale)
        this.dispatchEvent(new CustomEvent<ChatSurfaceLocaleChangeDetail>("nexum-chat-locale-change", { detail: { locale }, bubbles: true, composed: true }))
      }
      if (name === "api-base-url" && this.isConnected) this.mount()
    }

    private teardown() {
      this.dispose?.()
      this.dispose = undefined
      this.setSessionID = undefined
      this.setTitle = undefined
      this.setTheme = undefined
      this.setShowHeader = undefined
      this.setMode = undefined
      this.setLocale = undefined
      this.replaceChildren()
    }

    private mount() {
      this.disconnectToken += 1
      this.dispose?.()
      this.dispose = undefined
      // 收集宿主通过 [slot="composer-extras"] 注入的 light-DOM 节点，移入组件插槽位置。
      const slotted = [...this.querySelectorAll<HTMLElement>('[slot="composer-extras"]')]
      const extrasHolder = document.createElement("span")
      extrasHolder.className = "nexum-chat-composer-extras-host"
      for (const node of slotted) extrasHolder.appendChild(node)
      const composerExtras = slotted.length > 0 ? extrasHolder : undefined
      this.replaceChildren()
      const [sessionID, setSessionID] = createSignal(this.getAttribute("session-id") ?? "")
      const [title, setTitle] = createSignal(this.getAttribute("title") ?? undefined)
      const [theme, setTheme] = createSignal<ChatSurfaceTheme | undefined>(normalizeTheme(this.getAttribute("theme")))
      const [showHeader, setShowHeader] = createSignal(this.getAttribute("show-header") !== "false")
      const [mode, setMode] = createSignal<"plan" | "build" | undefined>(normalizeMode(this.getAttribute("mode")))
      const [locale, setLocale] = createSignal<string | undefined>(this.getAttribute("locale") ?? undefined)
      const [adapter] = createSignal<ChatProtocolAdapter | undefined>(this.adapterValue)
      this.setSessionID = setSessionID
      this.setTitle = setTitle
      this.setTheme = setTheme
      this.setShowHeader = setShowHeader
      this.setMode = setMode
      this.setLocale = setLocale
      const client = this.getAttribute("api-base-url") ? { baseUrl: this.getAttribute("api-base-url")! } satisfies NonNullable<ChatSurfaceProps["client"]> : undefined
      this.dispose = render(
        () => (
          <ChatSurface
            sessionID={sessionID()}
            adapter={adapter()}
            client={client}
            title={title()}
            showHeader={showHeader()}
            theme={theme()}
            locale={locale()}
            composerExtras={composerExtras}
            mode={mode()}
            onOpenPermissionSettings={() => this.dispatchEvent(new CustomEvent("permission-settings", { bubbles: true, composed: true }))}
            onSessionNameChange={(sessionID, name, updatedAt) => this.dispatchEvent(new CustomEvent<ChatSurfaceSessionNameChangeDetail>("nexum-chat-session-name-change", { detail: { sessionID, name, updatedAt }, bubbles: true, composed: true }))}
          />
        ),
        this,
      )
      this.dispatchEvent(new CustomEvent("nexum-chat-ready", { detail: { sessionID: sessionID() } }))
    }
  }

  registry.define("nexum-chat", NexumChatElement)
}

function normalizeTheme(value: string | null): ChatSurfaceTheme | undefined {
  return value === "light" || value === "dark" ? value : undefined
}

function normalizeMode(value: string | null): "plan" | "build" | undefined {
  return value === "plan" || value === "build" ? value : undefined
}

if (typeof globalThis.customElements !== "undefined") defineChatSurfaceElement()
