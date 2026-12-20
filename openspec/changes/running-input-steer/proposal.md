# Proposal

## Why

ChatSurface 当前在 Session 运行期间禁用输入框和发送按钮，用户无法在模型持续回答时补充约束或纠正方向。Core 和 Server 已经具备 Prompt Queue 的 steer 能力，但工作台没有把它暴露出来，导致运行中转向这一核心交互不可用。

## What Changes

- 运行中的 ChatSurface 保持输入框可编辑。
- 运行中提交的新消息通过 `steer` 进入当前 Session 的 Prompt Queue。
- 空闲或终态 Session 继续通过普通 `prompt` 提交新任务。
- Surface Adapter 暴露 steer 操作，并复用现有消息、Skill 和附件输入结构。
- `busy` 仅阻止当前 admission 请求的重复提交，不再代表整个运行期间锁定 composer。
- steer 成功后清空草稿并展示入队反馈，失败时恢复文本、附件和 Skill 引用。
- 权限等待和问题等待继续保持受控，不允许 composer 与待处理决策竞争。

## Capabilities

### New Capabilities

<!-- 本次变更只扩展已有能力，不新增独立 capability。 -->

### Modified Capabilities

- `chat-surface`: 增加运行中可编辑 composer 和 steer 提交语义。
- `headless-session-control`: 页面可在运行中提交转向 Prompt，并继续遵守 admission、失败恢复和重复提交保护。

## Impact

- 修改 `packages/nexum-chat-surface` 的 composer 状态分流和发送路径。
- 修改 `packages/nexum-surface-adapter` 的稳定 UI 协议边界及默认客户端映射。
- 增加 ChatSurface 与 Surface Adapter 的 focused tests。
- 不修改 Core Prompt Queue 的排序、交付边界或 Server 的既有 steer API。
- 不引入新的运行时依赖或持久化结构。
