import { Description, Content, Overlay, Portal, Root, Title, Trigger } from "@kobalte/core/dialog"
import { createEffect, createSignal, type JSXElement, Show } from "solid-js"

type DrawerProps = {
  title: string
  description?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Trigger 按钮的类名，复用侧栏导航项等现有样式。 */
  triggerClass?: string
  /** Trigger 按钮的 hover 提示。 */
  triggerTitle?: string
  /** 追加到抽屉面板根节点的类名，用于需要更宽工作区的表单。 */
  contentClass?: string
  trigger: JSXElement
  children: JSXElement
}

/**
 * 右侧抽屉：基于 Kobalte Dialog 的右侧面板，遮罩、焦点约束、ESC 关闭由组件库处理。
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
export function Drawer(props: DrawerProps) {
  const [open, setOpen] = createSignal(props.open)
  createEffect(() => setOpen(props.open))
  const changeOpen = (next: boolean) => {
    setOpen(next)
    props.onOpenChange(next)
  }
  return (
    <Root open={open()} onOpenChange={changeOpen}>
      <Trigger class={props.triggerClass ?? "drawer-trigger"} title={props.triggerTitle}>
        {props.trigger}
      </Trigger>
      <Portal>
        <Overlay class="drawer-overlay" />
        <Content class={`drawer-content ${props.contentClass ?? ""}`}>
          <div class="drawer-header">
            <div>
              <Title class="drawer-title">{props.title}</Title>
              <Show when={props.description}>
                <Description class="drawer-description">{props.description}</Description>
              </Show>
            </div>
            <button class="drawer-close" type="button" aria-label="关闭抽屉" onClick={() => changeOpen(false)}>
              ✕
            </button>
          </div>
          <div class="drawer-body">{props.children}</div>
        </Content>
      </Portal>
    </Root>
  )
}
