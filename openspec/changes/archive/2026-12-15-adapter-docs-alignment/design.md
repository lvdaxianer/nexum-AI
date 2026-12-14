# Design

## Context

当前实现把两类 token 限制分开：模型 preset 的 `contextWindow` 表示总上下文容量，`maxOutputTokens` 表示已核实的模型最大输出容量；Messages 协议 profile 的 `maxTokens` 是请求体中的固定 `max_tokens` 默认值。Runtime 会将模型容量传入 Session 快照和输出预算计算，适配器文档需要反映这一边界，而不能把协议字段和模型元数据混为一谈。

## Goals / Non-Goals

**Goals:**

- 以 `packages/nexum-integrations/src/model-adapters/provider-profiles.ts`、`messages.ts` 和 Core 容量契约为事实源，形成七语言一致的参数说明。
- 让每个官方 preset 的 `contextWindow` 与可选 `maxOutputTokens` 状态可在详细文档中核对。
- 让根 README 和 Integrations README 提供正确的语言导航和参数入口。
- 用脚本化检查验证字段覆盖、preset 数量、数值一致性和相对链接。

**Non-Goals:**

- 不改变 `maxTokens`、`maxOutputTokens` 或任何 Provider 请求行为。
- 不把缺少官方核实值的 preset 补上猜测的最大输出值。
- 不新增翻译语言，不重构现有文档体系，不修改生成客户端。

## Decisions

1. **以英文适配器文档为结构基线，七种语言保持相同章节和数据表。**
   这样可以避免只更新中文文档造成结构漂移；语言版本只翻译说明文字，参数名、模型 ID、协议名和数字保持不变。
2. **容量参数采用单独章节与表格。**
   表格列出 provider、model/preset、`contextWindow` 和 `maxOutputTokens`；缺失值写为“未核实/未提供”，不写成零或默认值。
3. **明确三种 token 概念。**
   `contextWindow` 是总容量，`maxOutputTokens` 是模型元数据上限，Messages `maxTokens` 是该协议的请求体默认上限（`8192`）。这样可以避免读者误以为 `maxTokens` 会自动覆盖所有协议的 `maxOutputTokens`。
4. **根 README 只保留入口说明。**
   详细模型表和运行时语义留在 capability 文档；非中文 README 的链接改为对应语言文件。Integrations README 提供参数摘要，避免重复完整模型表。

## Risks / Trade-offs

- [文档中的模型容量可能随 Provider 官方资料变化] → 明确标注容量是已核实的本地 preset 元数据，并在验证脚本中从源码生成/比对表格来源。
- [七种语言人工同步容易遗漏] → 使用相同字段与模型 ID 的自动化检查，并比较每个语言文件的章节、参数名和表格行数。
- [`maxTokens` 与 `maxOutputTokens` 命名相近] → 在每种语言的参数表中同时列出协议层、模型层和 Runtime 用途，使用同一段对比说明。

## Migration Plan

这是文档-only 变更。提交后运行文档验证；回滚时只需回滚本次 Markdown/OpenSpec 提交，不需要数据迁移或运行时兼容处理。
