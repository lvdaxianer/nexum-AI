# Design

## Context

模型服务面板位于 `packages/nexum-test/src/main.tsx`，通用抽屉位于 `src/drawer.tsx`。项目已经依赖 `@kobalte/core`，确认弹窗和下拉菜单使用了 Kobalte，但 Drawer、Select 和 TextField 仍由页面自行实现。改造必须保持现有模型适配器状态、校验、保存和错误反馈不变。

## Goals / Non-Goals

**Goals:**

- 让 Drawer 使用 Kobalte Dialog 的焦点约束、ESC 和遮罩关闭能力。
- 让模型服务面板的选择器和文本字段使用 Kobalte 原语，并保留现有 aria 名称、表单状态和 CSS 视觉主题。
- 让 preset 模式的只读地址/模型字段、custom 模式的可编辑字段、保存中的禁用状态继续稳定工作。
- 使用真实浏览器 smoke 覆盖鼠标、键盘选择和保存请求。

**Non-Goals:**

- 不修改模型适配器协议、模型 preset 数据、服务器 API 或存储结构。
- 不把没有对应 Kobalte 原语的业务按钮强行包装成自定义组件。
- 不在本次任务中重构其它页面的原生表单控件。

## Decisions

### 1. 使用 Kobalte Dialog 替换自定义 Drawer

将 `Drawer` 组合 `Dialog.Root`、`Dialog.Portal`、`Dialog.Overlay`、`Dialog.Content`、`Dialog.Title` 和 `Dialog.Description`。由 Kobalte 管理焦点和临时层生命周期，保留 `drawer-content`、`drawer-overlay` 等 class，避免现有主题和布局回归。使用 `Dialog.Trigger` 不适合当前 trigger 是任意 JSX，因此继续由 Drawer 统一渲染触发按钮并通过 `open/onOpenChange` 控制 Root。

### 2. 用 Kobalte Select 替换模型面板的原生选择器

模型来源、Provider/Adapter、preset、协议和模型类型统一使用 `@kobalte/core/select`。每个选择器通过 `Select.Value` 显示当前值，通过 `Select.Content`、`Select.Listbox` 和 `Select.Item` 生成可访问弹层；选择回调继续调用现有状态函数，不把业务状态复制到控件内部。

### 3. 用 Kobalte TextField 替换模型面板的文本字段

地址、模型名称和凭据字段使用 `@kobalte/core/text-field`。错误文本仍由现有 `modelErrors` 驱动，凭据字段继续使用 password 类型，preset 模式继续设置 readonly。Kobalte TextField 的 label/input/error 结构承接现有 `aria-label` 和错误关联。

### 4. 业务按钮保留原生语义按钮

Kobalte 没有必要引入的通用 Button 原语。保存、探测和关闭按钮继续使用 `<button>`，沿用现有 class、disabled 和 pending 状态，避免为简单按钮增加无收益的包装层。

## Risks / Trade-offs

- [Risk] Kobalte Select 的弹层 class 改变可能影响现有样式。→ 保留现有 form-field 结构，并为 Select trigger/content 增加局部主题样式和键盘焦点样式。
- [Risk] Dialog 的焦点恢复与当前手动恢复逻辑重复。→ 移除 Drawer 自己的 keydown/focus 监听，只保留 Kobalte Dialog 的生命周期；验证打开、ESC、遮罩和关闭后的焦点恢复。
- [Risk] TextField 组合后现有 smoke 的 label 查询失效。→ 保持现有 aria-label 文案，并增加组件级 locator 验证。

## Migration Plan

1. 先增加 Kobalte 控件交互 smoke，形成失败基线。
2. 改造 Drawer，再迁移模型服务面板的 Select/TextField。
3. 运行页面构建、lint、typecheck 和隔离端口 smoke。
4. 若出现视觉或交互回归，回滚本任务提交即可，不涉及数据迁移或 API 回滚。
