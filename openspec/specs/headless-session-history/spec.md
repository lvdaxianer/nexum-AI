# headless-session-history Specification

## Purpose
让 Nexum 页面从持久化的 Session canonical 消息历史恢复完整对话，并通过有界分页和向上滚动查看较早消息，同时保持实时事件流与模型上下文的边界清晰。

## Requirements

### Requirement: 服务可以分页返回 Session canonical 消息历史

服务 SHALL 为已存在的 Session 提供只读的分页消息历史查询，并返回消息顺序、分页游标、快照标识和是否还有更早消息。历史页中的消息 SHALL 按 canonical `index` 升序返回；分页游标仍 SHALL 表示向更早历史移动，而不改变页内的升序表达。Fork 创建的 Session SHALL 暴露源 Session 的 canonical 消息历史副本，并使用自己的历史快照。

#### Scenario: 查询最新一页消息
- **WHEN** 客户端以合法 Session ID 查询消息历史且未提供向前游标
- **THEN** 服务返回该 Session 最新的一页 canonical 消息、快照标识、下一页游标和 `hasMore` 状态
- **AND** 该页中的消息按 `index` 升序排列

#### Scenario: 查询更早一页消息
- **WHEN** 客户端携带服务返回的向前游标和快照标识再次查询
- **THEN** 服务返回紧邻当前页之前的消息，且不会重复当前页中的消息
- **AND** 该页中的消息仍按 `index` 升序排列

#### Scenario: Fork 后读取历史副本
- **WHEN** 客户端查询刚刚 Fork 的 Session 历史
- **THEN** 服务返回与源 Session 等价的 canonical 消息顺序
- **AND** 返回的历史快照、Session ID 和后续写入均属于新 Session

#### Scenario: 历史快照过期
- **WHEN** 上下文压缩或其他写入使客户端持有的历史快照失效
- **THEN** 服务返回稳定的快照过期错误，客户端丢弃旧游标并从最新页重新加载

#### Scenario: 查询不存在的 Session
- **WHEN** 客户端使用不存在的 Session ID 查询消息历史
- **THEN** 服务返回稳定的资源不存在错误，不泄露文件路径或内部异常

### Requirement: 消息历史保留模型可恢复的消息类型

消息历史 SHALL 返回用户消息、Assistant 文本与 reasoning、Assistant 工具调用、工具结果以及上下文压缩摘要，并保持它们在 canonical 历史中的顺序。

#### Scenario: 历史包含工具调用
- **WHEN** Session 已完成一次包含工具调用的运行
- **THEN** 消息历史同时返回对应的 Assistant 工具调用消息和 tool 结果消息

#### Scenario: 历史包含上下文压缩
- **WHEN** Session 发生上下文压缩并成功持久化
- **THEN** 消息历史返回压缩摘要消息和压缩后保留的最近消息

### Requirement: 消息历史避免暴露临时注入内容和凭据

普通消息历史 SHALL 不返回默认角色提示词、Session 提示词、Skill 原文、项目上下文原文、Session Skill binding 内容、Session Tool 定义或模型凭据；这些内容仍可在模型请求时由 Core 根据当前全局提示词、Session 配置、Skill 注册表、Session Skill binding store、Session Tool binding store 和 Tool Provider 临时重建。Session Skill 和 Session Tool 的当前状态 SHALL 通过独立的 Session 状态查询恢复，不得从消息文本或 Tool call 历史推断。

#### Scenario: 查询包含临时上下文的 Session

- **WHEN** Core 曾为模型请求注入全局角色提示词、Session 提示词、全局 Skill、Session Skill 或项目上下文
- **THEN** 消息历史不包含这些临时内容的原文，也不包含任何模型凭据

#### Scenario: 查询包含 Session Skills 的 Session

- **WHEN** Session A 已持久化启用 Skill `review`
- **THEN** canonical 消息历史不包含 `review` 的指令文件内容
- **AND** Session Skill 状态由独立的持久化 Port 提供

#### Scenario: 查询包含 Session Tools 的 Session

- **WHEN** Core 曾为 Session A 注入全局 Tool 与 Session Tool 的合并目录
- **THEN** canonical 消息历史不包含完整 Tool 定义、Provider 连接信息或凭据
- **AND** Session Tool 状态由独立的持久化 Port 提供

### Requirement: Session Tool catalog SHALL be recoverable without rewriting message history

After a Session is selected or refreshed, the Runtime SHALL restore the Session's current Skill and Tool binding metadata, reconcile enabled Skills with the current Registry, and build the next model context from global Skills, enabled Session Skills, global Tools, and active Session Tools. The Runtime SHALL apply changed Skill instructions and newly declared Tools to the next model request.

#### Scenario: Refresh restores global and Session Tools

- **GIVEN** Session A previously activated a Skill with `dx_create_dip` and enabled Skill `review`
- **WHEN** the client reloads Session A
- **THEN** the next model request contains the current global Tool catalog, `dx_create_dip`, and `review` instructions
- **AND** no Skill or Tool definition is duplicated in canonical message history

#### Scenario: Refresh applies a changed Skill

- **GIVEN** Session A has a persisted enabled binding for `review`
- **AND** the current Registry digest for `review` has changed
- **WHEN** Session A is refreshed before its next model request
- **THEN** the binding is reconciled to the current digest
- **AND** the next request uses the current Skill instructions without rewriting prior messages

#### Scenario: Historical Tool calls remain readable

- **GIVEN** a previous model request called a Tool that is removed from the current Skill declaration
- **WHEN** the client loads canonical history
- **THEN** the historical Assistant Tool call and Tool result remain in order
- **AND** the removed Tool is not offered to a new model request

#### Scenario: Historical Skill metadata remains readable

- **GIVEN** a previous user message was submitted with an explicit Skill record
- **WHEN** the client loads canonical history
- **THEN** the selected Skill ID and mention metadata remain attached to that user message
- **AND** the current Session Skill binding does not overwrite or duplicate the historical metadata

### Requirement: Session history SHALL preserve selected Skill metadata without Skill source text

Canonical user messages and their public history representation SHALL preserve the selected Skill ID, display name and mention range when one was explicitly submitted. History reconstruction SHALL not infer Skill metadata by scanning the user message text and SHALL not expose Skill instruction content.

#### Scenario: Restore a selected Skill

- **GIVEN** a canonical user message was submitted with a structured `@review` Skill record
- **WHEN** a client loads the Session history
- **THEN** the user message contains the selected Skill metadata and its mention range
- **AND** the history does not contain the Skill instruction file contents

#### Scenario: Restore plain `@skill` text

- **GIVEN** a canonical user message contains explanatory text with `@review` but was submitted with no Skill record
- **WHEN** a client loads the Session history
- **THEN** the message contains no Skill metadata for `review`
- **AND** the client renders the text as ordinary user content

#### Scenario: Preserve metadata through pagination

- **GIVEN** a selected Skill message is returned on an earlier history page
- **WHEN** the client loads that page using the existing cursor and snapshot
- **THEN** the selected Skill metadata remains attached to the same user message without duplication

### Requirement: 页面恢复并滚动浏览消息历史

页面选择或刷新 Session 时 SHALL 加载最新消息；用户滚动到对话顶部时 SHALL 加载更早消息，并在加载期间保留当前已展示内容。

#### Scenario: 刷新页面恢复对话
- **WHEN** 页面恢复一个已有消息历史的 Session
- **THEN** 对话视图显示最新历史消息，并继续订阅该 Session 的实时事件流

#### Scenario: 向上滚动加载早期消息
- **WHEN** 用户滚动到对话顶部且服务返回 `hasMore: true`
- **THEN** 页面在顶部插入更早消息，保持当前可见内容位置，不重复或清空已展示消息

#### Scenario: 历史加载失败
- **WHEN** 消息历史请求失败或事件流暂时断开
- **THEN** 页面保留已展示的消息，显示可理解的恢复提示，并允许重新加载或重连

### Requirement: Session history SHALL preserve ordered attachment summaries

Canonical user messages and their public history representation SHALL preserve every submitted attachment's order, filename, MIME, kind and parse status without exposing raw content. Image content SHALL be readable by message index and attachment index.

#### Scenario: Replay a mixed attachment message

- **WHEN** a client loads history containing text, image and generic file attachments
- **THEN** the user message contains all summaries in their original order and does not contain Base64 or server filesystem paths

#### Scenario: Load a historical image by index

- **WHEN** a client requests an existing image attachment by message and attachment index
- **THEN** the service returns only that attachment's name, MIME and content

#### Scenario: Reject an invalid attachment index

- **WHEN** a client requests a missing message, negative index, or non-image attachment through the media endpoint
- **THEN** the service returns a stable not-found or invalid-index error and does not expose unrelated message data
