# Design

## Decision

把当前 Subagent 实时尾巴改为 child Session transcript modal。右侧 rail 只负责选择 child；modal 内部复用 ChatItem 投影和 ChatItemView 的内容渲染，因此历史消息与实时事件拥有同一套用户/助手/工具层级，不再维护一套摘要专用视觉模型。

## Data flow

1. 选择 child 时调用 `adapter.loadHistory({ sessionID: childSessionID, limit })` 与 `adapter.loadState(childSessionID)`，初始化 modal 的 `ChatItem[]`。
2. 复用现有 child SSE 连接；每个事件同时更新右侧列表状态、权限状态和 modal transcript。
3. modal 关闭只停止视觉展示，不取消 child 观察流；父 Session 生命周期结束时统一清理已有连接。
4. modal 使用内部滚动容器和独立的 follow-tail 状态，避免影响父聊天滚动。

## UI contract

- modal 是 `role="dialog"`，提供标题、执行状态、关闭按钮和可滚动 transcript。
- child 用户任务靠右；child assistant、reasoning、execution 靠左。
- child transcript 不渲染 composer；权限事件在 transcript 中以只读事件行显示，真正的权限操作继续由既有 child permission 区域处理。
- 关闭按钮和 Escape 提供明确退出路径，点击遮罩或重复选中不关闭进行中的弹框，关闭后焦点回到触发 Subagent 行。
- 过程行保持透明背景，不复用旧的摘要卡片填充样式；长工具 detail 仍可通过现有 `details` 展开。

## Scope boundaries

- 不增加 Protocol、Server 或 Client API。
- 不把 child transcript 写入 parent Session history。
- 不允许在 modal 内发送新的 child prompt；后续交互仍由既有宿主路径负责。
