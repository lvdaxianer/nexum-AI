# Proposal

## Why

当前右侧 Subagent 点击后只展示压缩的实时消息尾巴，用户看不到子代理真实的交互上下文，也无法区分任务输入、模型输出和工具过程。需要让 Subagent 回到与主聊天一致的只读会话视图，同时保持右侧列表只承担选择入口。

## What Changes

- 右侧 Subagent 列表继续展示多个子代理的名称、摘要和状态。
- 点击单个 Subagent 后打开只读会话弹框，而不是展开摘要尾巴或分析面板。
- 弹框加载并持续消费 child Session 的完整历史和事件流，按真实顺序展示用户任务、Subagent 输出、推理、工具调用、工具结果和权限事件。
- 子代理会话内容沿用主聊天的左右对齐关系：用户任务靠右，Subagent 内容靠左。
- 子代理交互过程使用无背景、无装饰卡片的平面排版；弹框不显示输入框、发送按钮或额外概要区。
- 弹框支持关闭按钮和 Escape 显式关闭（点击遮罩或重复选中保持打开，避免误关进行中的任务），并保留实时滚动及新内容提示。

## Capabilities

### New Capabilities

### Modified Capabilities

- `chat-surface`: 修改 Subagent 选择后的展示契约，改为只读完整 child Session transcript modal。

## Impact

- 影响 `packages/nexum-chat-surface/src/chat-surface.tsx`、`styles.css`、相关测试和 README 行为说明。
- 复用现有 ChatProtocolAdapter 的 `loadHistory`、`loadState` 和 `subscribeEvents`，不新增 Protocol 或 Server API。
- 不改变父 Session 消息流；child transcript 仅在弹框内展示。
