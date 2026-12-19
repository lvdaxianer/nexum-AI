# Spec Delta

## MODIFIED Requirements

### Requirement: 页面可以管理 Session 生命周期

Headless Service SHALL 提供创建、列出、查询、Fork 和取消 Session 的稳定接口，页面 SHALL 能基于这些接口选择当前任务并显示其目录、生命周期状态、`sessionPrompt` 和最后成功的双模型选择；Session 提示词和模型选择 SHALL 支持独立更新。Fork SHALL 返回一个新的稳定 Session ID，并 SHALL 明确继承或初始化模型选择。

#### Scenario: 创建并选中 Session
- **WHEN** 用户在页面提交一个可读写的工作目录、可选的 `sessionPrompt` 和可选的模型选择
- **THEN** 页面创建 Session、将其设为当前 Session，并显示 `idle` 状态、已保存的提示词和当前 LLM/多模态选择

#### Scenario: 列出并切换历史 Session
- **WHEN** 页面请求 Session 列表并选择其中一个 Session
- **THEN** 页面显示该 Session 的目录、状态、`sessionPrompt` 和已持久化的双模型选择，并重新连接该 Session 的事件流

#### Scenario: 更新当前 Session 提示词
- **WHEN** 用户为已存在的 Session 保存新的 `sessionPrompt`
- **THEN** 服务只更新该 Session 的提示词，不改变其他 Session、模型选择或全局角色提示词

#### Scenario: 更新当前 Session 模型选择
- **WHEN** 用户对 idle 或终态 Session 更新 LLM 或多模态模型
- **THEN** 服务原子保存合并后的双模型选择，页面在成功响应后更新当前 Session 的两个模型 chip，并显示下次运行使用新选择

#### Scenario: Fork 并选中新 Session
- **WHEN** 用户在左侧某个 Session 卡片的操作菜单中点击“Fork 会话”
- **THEN** 页面调用该 Session 的 Fork 能力，不要求用户重新输入名称
- **AND** 服务创建拥有不同 ID、默认名称为 `原会话名 (Fork)` 且状态为 `idle` 的新 Session
- **AND** 新 Session 保留源 Session 的 `sessionPrompt` 和双模型选择
- **AND** 页面只在请求成功后将新 Session 增量加入列表并自动选中它

#### Scenario: Fork 请求进行中阻止重复操作
- **WHEN** 用户已经对某个 Session 发起 Fork 且请求尚未结束
- **THEN** 该 Session 的 Fork 操作显示进行中状态并被禁用
- **AND** 页面不得发送第二个等价的 Fork 请求

#### Scenario: Fork 失败保留当前工作区
- **WHEN** Fork 请求失败
- **THEN** 页面保留原 Session 列表、当前选中的 Session 和原有输入状态
- **AND** 页面展示 caller-safe 的失败消息，并允许用户再次发起 Fork

#### Scenario: 拒绝无效工作目录
- **WHEN** 用户提交不存在、非绝对路径或不可读写的目录
- **THEN** 服务返回稳定的 caller-safe 错误，页面保留用户输入并提示可恢复原因
