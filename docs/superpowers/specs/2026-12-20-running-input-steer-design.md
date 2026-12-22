# 运行中输入与 Prompt 转向设计

## 背景

当前 `ChatSurface` 在 Session 运行期间将输入框、附件入口和发送按钮全部禁用，导致用户无法在模型持续回答时补充约束、纠正方向或提交下一步要求。后端和 Core 已经提供 Prompt Queue 的 `steer` 能力，但 UI 与 Surface Adapter 没有暴露这条路径，因此该能力无法从工作台使用。

## 目标

- Session 运行期间输入框保持可编辑。
- 运行期间发送的新消息默认作为 steer，进入当前执行的 Prompt Queue。
- 空闲 Session 继续使用普通 prompt admission。
- 本地请求尚未返回时阻止重复提交，但不把整个模型运行过程视为输入锁定期。
- 发送失败时恢复用户草稿、附件和 Skill 引用。
- 权限等待和问题等待继续保持现有受控交互，避免新文本与待处理决策竞争。

## 非目标

- 不修改 Prompt Queue 的排序、投递边界或 Core 执行语义。
- 不改变普通 prompt 在 Session 运行期间的后端排队行为。
- 不在本次变更中新增独立的队列管理面板。
- 不改变取消运行、继续运行、权限回复和问题回复的语义。

## 交互语义

### 状态分流

| Session 状态 | 输入框 | 发送操作 |
| --- | --- | --- |
| `idle` / `completed` / `failed` / `cancelled` | 可用（终态按现有 Session 规则） | 普通 `prompt` |
| `running` | 可用 | `steer` 当前运行 |
| `retrying` | 可用 | `steer` 当前运行或恢复任务 |
| `awaiting permission` | 禁用 | 等待权限决策 |
| `awaiting question` | 禁用 | 等待问题回答 |

`busy` 只表示当前输入提交请求仍在 admission 中。它会阻止重复发送，但不会因为后台模型仍在运行而持续锁定输入框。

### API 边界

`ChatProtocolAdapter` 新增可选的 `steerMessage` 操作，输入结构复用 `ChatMessageInput`，默认实现调用已存在的 Session steer API。ChatSurface 根据当前 Session 状态选择 `sendMessage` 或 `steerMessage`；当宿主注入的 adapter 不支持 steer 时，运行期间发送应展示明确失败，而不能静默降级为普通 prompt。

### 草稿与反馈

- 提交前保留原始文本、附件和 Skill 引用快照。
- steer 请求成功后清空本轮草稿，并显示已加入当前任务的反馈。
- 请求失败后恢复完整草稿和附件，保持可重试状态。
- 发送按钮在运行期间仍可用；请求提交中的短暂 busy 状态显示加载反馈并禁止重复点击。
- 输入提示根据状态区分“发送”和“调整当前任务”，避免用户误解消息何时生效。

## 错误与恢复

- steer API 返回错误时，不改变已有消息流，不清除用户输入，并展示可读错误。
- 运行期间 SSE 断线或 Session 恢复时，输入框仍保持可编辑；提交结果以服务端 admission 响应和后续事件为准。
- 权限/问题等待期间不允许普通 composer 提交，用户应先处理当前待决策项或取消运行。
- 发送成功后的队列状态由既有事件和 state snapshot 恢复，不新增仅存在于前端的队列事实。

## 验证方案

1. Adapter 单测确认 steer 请求使用正确的 Session API、请求体和错误传播。
2. ChatSurface 源码/行为测试确认运行期间 composer 可编辑，发送路径选择 steer，空闲路径仍选择普通 prompt。
3. 失败测试确认 steer 失败时恢复文本、附件和 Skill 引用。
4. 运行相关包的 focused tests 与类型检查。
5. 浏览器回归：启动一个持续运行的复杂任务，在“正在思考”期间输入第二条消息并发送，确认请求被接受、输入不被卡死、当前任务继续推进并在安全边界处理转向。

## 设计结论

采用“运行中发送即 steer”的单一路由设计。这样既复用已经实现的 Prompt Queue 协议，又保留用户对当前任务的即时纠偏能力；普通 prompt admission 只负责空闲 Session 的新一轮任务，避免 UI 语义与后端队列状态混淆。
