import { expect, test } from "bun:test"
import type { ChatProtocolAdapter } from "../src/index.ts"
import { defineChatSurfaceElement } from "../src/web-component.tsx"

class FakeHTMLElement {
  connectedFlag = true
  replaceChildrenCalls = 0

  get isConnected() {
    return this.connectedFlag
  }

  replaceChildren() {
    this.replaceChildrenCalls += 1
  }

  querySelectorAll() {
    return []
  }

  getAttribute() {
    return null
  }

  dispatchEvent() {
    return true
  }
}

interface CapturedLifecycleElement extends FakeHTMLElement {
  connectedCallback(): void
  disconnectedCallback(): void
  adapter: ChatProtocolAdapter | undefined
}

function createLifecycleElement() {
  const originalHTMLElement = globalThis.HTMLElement
  globalThis.HTMLElement = FakeHTMLElement as unknown as typeof HTMLElement
  let captured: (new () => CapturedLifecycleElement) | undefined
  const registry = {
    get: () => undefined,
    define: (_name: string, ctor: new () => CapturedLifecycleElement) => { captured = ctor },
  } as unknown as CustomElementRegistry
  try {
    defineChatSurfaceElement(registry)
  } finally {
    globalThis.HTMLElement = originalHTMLElement
  }
  if (!captured) throw new Error("NexumChatElement class was not registered")
  const element = new captured()
  let mountCalls = 0
  let disposeCalls = 0
  Object.defineProperty(element, "mount", {
    value: () => {
      mountCalls += 1
      ;(element as unknown as { dispose?: () => void }).dispose = () => { disposeCalls += 1 }
    },
  })
  return { element, counts: () => ({ mountCalls, disposeCalls }) }
}

const fakeAdapter = {} as ChatProtocolAdapter

test("keeps the mounted surface across a same-task DOM/Teleport move", async () => {
  const { element, counts } = createLifecycleElement()
  element.connectedCallback()
  expect(counts()).toEqual({ mountCalls: 1, disposeCalls: 0 })

  element.connectedFlag = false
  element.disconnectedCallback()
  element.connectedFlag = true
  element.connectedCallback()
  await Promise.resolve()
  await Promise.resolve()

  expect(counts()).toEqual({ mountCalls: 1, disposeCalls: 0 })
  expect(element.replaceChildrenCalls).toBe(0)
})

test("defers teardown on real removal and mounts fresh after later reconnect", async () => {
  const { element, counts } = createLifecycleElement()
  element.connectedCallback()

  element.connectedFlag = false
  element.disconnectedCallback()
  expect(counts().disposeCalls).toBe(0)

  await Promise.resolve()
  await Promise.resolve()
  expect(counts()).toEqual({ mountCalls: 1, disposeCalls: 1 })
  expect((element as unknown as { dispose?: () => void }).dispose).toBeUndefined()

  element.connectedFlag = true
  element.connectedCallback()
  expect(counts()).toEqual({ mountCalls: 2, disposeCalls: 1 })
})

test("does not remount when the same adapter reference is assigned again", () => {
  const { element, counts } = createLifecycleElement()
  element.adapter = fakeAdapter
  element.connectedCallback()
  expect(counts().mountCalls).toBe(1)

  element.adapter = fakeAdapter
  expect(counts().mountCalls).toBe(1)
})
