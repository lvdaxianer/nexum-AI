# chat-surface Specification

## Purpose
提供一个遵守 Nexum Protocol、可由宿主传入 Session ID 直接使用的完整聊天 Surface，使同一套聊天能力能够独立运行或嵌入页面、弹框和 Drawer。

## Requirements

### Requirement: ChatSurface SHALL be controlled by a host-owned Session

ChatSurface SHALL require a Session ID and SHALL not create, select, rename or delete Sessions. The host SHALL be able to place the component in any container without changing chat behavior.

#### Scenario: Mount with an existing Session

- **WHEN** the host mounts ChatSurface with a valid Session ID
- **THEN** ChatSurface loads that Session state and message history, connects its event stream, and renders the chat composer

#### Scenario: Host changes the Session

- **WHEN** the host changes the Session ID
- **THEN** ChatSurface aborts the previous stream, clears transient chat state, loads the new Session, and does not issue a Session creation request

### Requirement: ChatSurface SHALL provide complete chat runtime interactions

ChatSurface SHALL expose the existing Protocol operations needed to load paginated history, send Prompt, continue or cancel a run, subscribe to ordered events, recover after reconnect, and surface stable errors. A submitted user Prompt SHALL remain rendered while asynchronous state, history, or event responses are applied, including when a recovery page does not contain that Prompt. During streaming, ChatSurface SHALL preserve event order and SHALL coalesce multiple visual updates that occur within one browser frame without dropping or duplicating events. Realtime projections and canonical history SHALL reconcile to one stable visible item per logical message, tool call, and run status. The host SHALL be able to configure the main Session history page size; when omitted, ChatSurface SHALL request 20 messages per page, and configured values SHALL be used consistently for initial loading, refresh, recovery, and loading earlier history. Historical messages SHALL be projected in ascending canonical `index` order regardless of the order in which a history page supplies them, and logical sequence SHALL take precedence over unrelated wall-clock timestamps. When a canonical history user message matches an already-rendered optimistic Prompt, the visible Prompt SHALL retain its presentation data while inheriting the canonical position of that history message, so subsequent assistant and tool items cannot render before it.

#### Scenario: Coalesce same-frame streamed events

- **WHEN** multiple valid ordered streaming events arrive before the next browser frame is rendered
- **THEN** ChatSurface applies them in sequence order and performs at most one visual chat-list update for that frame

#### Scenario: Submit a prompt

- **WHEN** the user submits non-empty text while the Session can accept a prompt
- **THEN** ChatSurface prevents duplicate submission, immediately renders the submitted user question, shows the running state, and renders subsequent streamed events in order

#### Scenario: Reconnect after an event-stream failure

- **WHEN** the event stream disconnects
- **THEN** ChatSurface preserves rendered messages, shows a reconnectable offline state, and resumes from the latest known event sequence without duplicating events

#### Scenario: Load earlier history

- **WHEN** the user reaches the top of the conversation and an earlier page exists
- **THEN** ChatSurface requests an earlier page bounded by the configured history page size, prepends it without clearing current content, and preserves the visible scroll position

#### Scenario: Apply asynchronous state after a prompt

- **WHEN** Session state or history completes after a user Prompt was rendered
- **THEN** ChatSurface keeps the user Prompt visible and does not replace it with only pending interaction items or runtime status items

#### Scenario: Recover with the Prompt outside the history page

- **WHEN** event-gap recovery returns a bounded history page containing the current assistant/tool output but not the already-rendered user Prompt
- **THEN** ChatSurface retains that user Prompt, places it in the conversation without a duplicate, and continues to show the recovered assistant/tool output

#### Scenario: Preserve a streamed message

- **WHEN** a streamed assistant message is updated repeatedly
- **THEN** the current message content remains visible in order, unchanged message items remain mounted, and no event is duplicated or lost

#### Scenario: Reconcile terminal history with live projection

- **WHEN** a terminal event is followed by a history refresh containing the same assistant response or tool result that was already projected from live events
- **THEN** ChatSurface replaces or updates the live projection with the canonical history item and renders only one visible copy

#### Scenario: Keep an optimistic Prompt before terminal history

- **WHEN** canonical history contains a matching user message and a later assistant or tool item after the Prompt was already rendered optimistically
- **THEN** ChatSurface keeps one visible user Prompt with its current attachment and presentation data, assigns it the canonical user-message position, and renders it before the later assistant and tool items

#### Scenario: Repeat history refresh idempotently

- **WHEN** the same history page is applied multiple times during terminal handling or reconnect
- **THEN** the visible transcript, item identities, and order remain unchanged after the first successful application

#### Scenario: Order mixed live and historical items logically

- **WHEN** live events and historical messages have different wall-clock timestamps but represent one ordered run
- **THEN** ChatSurface orders them by event sequence, canonical message index, and run-local order before using a timestamp fallback

#### Scenario: Keep uncovered live process items in turn position

- **WHEN** canonical history covers the run's assistant and tool items while live-only items (model attempts, plugin reasoning, resolved permission cards) remain uncovered, including on repeated history refreshes
- **THEN** ChatSurface places those uncovered live items in chronological order between their surrounding canonical user and history items rather than after the final assistant reply, and groups them with the adjacent turn instead of splitting turn headers

#### Scenario: Invalidate queued updates after Session change

- **WHEN** the host changes the Session ID while visual updates for the previous Session are queued
- **THEN** ChatSurface cancels or ignores those queued updates and renders only the new Session state

#### Scenario: Use the default history page size

- **WHEN** the host mounts ChatSurface without a history page size
- **THEN** the initial history request, history refresh, and recovery request each use a page size of 20

#### Scenario: Use a configured history page size

- **WHEN** the host mounts ChatSurface with a valid history page size from 1 through 100
- **THEN** the initial history request, history refresh, recovery request, and earlier-history requests use that configured value

#### Scenario: Project a reversed history page

- **WHEN** a history page contains messages with indexes 3, 2, and 1 in that array order
- **THEN** ChatSurface renders the messages in index order 1, 2, and 3, including the correct assistant/tool grouping

### Requirement: ChatSurface SHALL gate run cancellation by the Protocol capability

ChatSurface SHALL render and invoke the run cancellation control only when the Protocol Session State declares `canCancel` true.

#### Scenario: Hide cancel when the protocol denies cancellation

- **WHEN** the loaded Session State has `canCancel` false
- **THEN** ChatSurface does not render an actionable “取消运行” control

#### Scenario: Keep cancel when the protocol allows cancellation

- **WHEN** the loaded Session State has `canCancel` true
- **THEN** ChatSurface renders the existing confirmation-based cancel control and keeps it protected against repeated submission

#### Scenario: Reflect a terminal event

- **WHEN** an ordered terminal event changes a previously cancellable Session to completed, failed, or cancelled
- **THEN** ChatSurface removes the cancel control after applying the event state

### Requirement: Session cancellation SHALL respect the Core lifecycle capability

The Core SHALL define whether a Session is cancellable, the Protocol State SHALL expose that capability, and the Server SHALL reject cancellation requests that target a Session for which the Core reports `canCancel` false.

#### Scenario: Reject cancellation for a completed Session

- **WHEN** a client sends a cancel request for a completed Session
- **THEN** the Server returns the stable cancellation-conflict error and does not claim a successful cancellation

#### Scenario: Allow cancellation for a running Session

- **WHEN** a client sends a cancel request for a running Session
- **THEN** Core cancels the active run and the Server returns the existing cancelled result after the cancellation is accepted

### Requirement: ChatSurface SHALL support local Markdown and text file context

ChatSurface MUST let the user select one local `.md`, `.txt`, `.csv` or `.xlsx` file, read it in the browser, normalize it to text, and attach that content to the next non-empty Prompt without changing the existing Prompt API. Existing PDF and DOCX text extraction behavior remains supported, and image attachments remain separate multimodal inputs.

#### Scenario: Select a supported file

- **WHEN** the user selects a `.md`, `.txt`, `.csv` or `.xlsx` file within the supported size limit
- **THEN** the composer shows the file name and a readable loading/success state, while the normalized file content remains local until the user sends the Prompt

#### Scenario: Reject an unsupported or oversized file

- **WHEN** the user selects a file whose extension is unsupported, or whose size exceeds its type-specific limit
- **THEN** ChatSurface rejects the file before sending, keeps the current Prompt text, and shows an actionable error explaining the accepted types or size limit

#### Scenario: Send a Prompt with file context

- **WHEN** the user sends non-empty text with a successfully read text or table file attached
- **THEN** ChatSurface sends the original question followed by a clearly delimited file name and full normalized file content, clears the Prompt and attachment only after the request is accepted, and renders the user-visible submission

#### Scenario: Remove a selected file

- **WHEN** the user removes the selected file before sending
- **THEN** ChatSurface removes the file context without changing the remaining Prompt text, and the next Prompt contains no removed file content

#### Scenario: Recover from reading or sending failure

- **WHEN** file reading or Prompt submission fails
- **THEN** ChatSurface stops the pending state, preserves the relevant Prompt text and selected file when available, and exposes a retry or correction path without creating a duplicate submission

#### Scenario: Select a supported table file

- **WHEN** the user selects a `.csv` or `.xlsx` file within the 10 MiB table input limit
- **THEN** the composer parses it locally, shows the file name and a readable loading/success state, and keeps the normalized table text local until the user sends the Prompt

#### Scenario: Normalize a CSV file

- **WHEN** a CSV contains quoted commas, escaped quotes, or embedded newlines
- **THEN** ChatSurface preserves the cell boundaries and sends a readable tabular text representation inside the existing file-context delimiters

#### Scenario: Normalize an XLSX workbook

- **WHEN** an XLSX workbook contains multiple non-empty worksheets
- **THEN** ChatSurface sends every non-empty worksheet with its worksheet name and displayed cell values, separated by stable worksheet boundaries

#### Scenario: Reject an invalid table file

- **WHEN** a CSV/XLSX file is empty, malformed, exceeds the input limit, or produces more than the normalized text limit
- **THEN** ChatSurface rejects it before sending, preserves the current Prompt and selected file when possible, and shows an actionable Chinese error

#### Scenario: Send a Prompt with table context

- **WHEN** the user sends non-empty text with a successfully parsed CSV/XLSX attachment
- **THEN** ChatSurface sends the original question followed by the file name and normalized table content through the existing Prompt API, clears the Prompt and attachment only after the request is accepted, and routes the resulting text to the default ordinary LLM

#### Scenario: Keep image routing separate

- **WHEN** the user selects an image attachment while a multimodal model is configured
- **THEN** ChatSurface keeps the image as the existing media attachment and does not convert it into CSV/XLSX-style text context

### Requirement: ChatSurface SHALL accept pasted clipboard images as attachments

ChatSurface SHALL add a supported image found in the composer clipboard to the next Prompt as one image attachment. Text-only paste SHALL remain ordinary composer text input, and pasted image data SHALL not be inserted into the text value.

#### Scenario: Paste a supported image

- **WHEN** the composer is focused and the clipboard contains a supported PNG, JPEG, GIF, or WebP image
- **THEN** ChatSurface shows the image in the existing attachment status area and sends it through the existing image attachment path on the next non-empty Prompt

#### Scenario: Paste text without an image

- **WHEN** the composer is focused and the clipboard contains text but no supported image
- **THEN** ChatSurface inserts the text at the browser-provided caret position and does not create an attachment

#### Scenario: Paste an image alongside text

- **WHEN** the clipboard contains both text and a supported image
- **THEN** ChatSurface keeps the pasted text in the composer and adds the image as the attachment without duplicating or replacing the text

### Requirement: Pasted image handling SHALL preserve existing attachment reliability

Pasted images SHALL use the existing supported-type and size constraints, expose the same pending, success, failure, remove, retry, and send-preservation behavior as file-selected images, and SHALL not create a duplicate Prompt while the image is being prepared.

#### Scenario: Reject an unsupported or oversized pasted image

- **WHEN** a pasted image is not supported or exceeds the image size limit
- **THEN** ChatSurface keeps the composer text, shows an actionable attachment error, and leaves the composer available for correction or retry

#### Scenario: Retry a failed pasted image

- **WHEN** preparation of a pasted image fails after the image is accepted
- **THEN** ChatSurface keeps the image available for retry, restores the actionable composer state, and does not send a Prompt automatically

#### Scenario: Send after a pasted image is ready

- **WHEN** the user submits non-empty text with a successfully prepared pasted image
- **THEN** ChatSurface sends one Prompt containing the text and image attachment, then clears the text and attachment only after the request is accepted

### Requirement: ChatSurface SHALL preserve and clearly replay uploaded text context

ChatSurface MUST preserve full uploaded text for model context while rendering the user's question and attachment summary on send and history replay. State initialization, history refresh, and event replay MUST NOT remove already-rendered user messages or create duplicate visible copies of the same submitted Prompt.

#### Scenario: Model receives uploaded content as authoritative context

- **WHEN** the user submits a question with a selected `.md` or `.txt` file
- **THEN** the Prompt contains the complete file text, a filename, explicit start/end boundaries, and an instruction to use the provided text directly instead of reading the filename from the workspace

#### Scenario: User question remains visible with a long file

- **WHEN** a user message containing file context is rendered immediately or restored from history
- **THEN** the user question is shown as the main bubble content and the file is shown as a compact attachment summary

#### Scenario: Initialization does not erase a submitted question

- **WHEN** a session state or history response completes after a user Prompt was optimistically rendered
- **THEN** the existing user message remains in the conversation, equivalent history is reconciled without a duplicate, and pending interaction items are merged without replacing the list

#### Scenario: Existing file-context messages remain readable

- **WHEN** history contains a Prompt created by the previous file-context format
- **THEN** ChatSurface extracts the question and filename for display while preserving the stored full Prompt for model context

#### Scenario: User question remains available after refresh

- **WHEN** the user reloads or re-enters a Session after a file-context Prompt has been accepted
- **THEN** the history view shows the original question and attachment filename without showing the full file body in the user bubble

#### Scenario: Attachment response is not duplicated after terminal replay

- **WHEN** an uploaded attachment Prompt is followed by a live assistant response and then canonical history replay
- **THEN** the user attachment summary and assistant response each appear once in the visible transcript

### Requirement: ChatSurface SHALL support ordered mixed attachment batches

ChatSurface SHALL let the user select or paste multiple files, preserve their order, accept arbitrary file types, and prepare text, image, and generic binary attachments locally. A batch SHALL contain at most 15 files and at most 20 MiB of original bytes. Prompt text and the prepared batch SHALL be preserved on failure and cleared only after request acceptance.

#### Scenario: Select multiple mixed files

- **WHEN** the user selects files within the batch limits
- **THEN** the composer shows every file, keeps selection order, and sends normalized text plus image or generic binary attachments in that order

#### Scenario: Reject an oversized batch

- **WHEN** a selection would exceed 15 files or 20 MiB of original bytes
- **THEN** ChatSurface rejects only the new selection, preserves the current prompt and accepted files, and shows the actionable count or size error

#### Scenario: Prepare arbitrary file types

- **WHEN** the user selects an unknown extension or MIME type
- **THEN** ChatSurface keeps the file as a generic attachment instead of rejecting it for its type

#### Scenario: Remove or retry one attachment

- **WHEN** the user removes or retries one pending attachment
- **THEN** only that attachment changes, while the remaining order and prompt text stay intact

#### Scenario: Preserve a failed submission

- **WHEN** attachment preparation or Prompt submission fails
- **THEN** the affected error is visible, the prompt and attachment batch remain available, and the user can retry or remove without creating a duplicate submission

#### Scenario: Paste multiple images

- **WHEN** the composer clipboard contains multiple image items
- **THEN** ChatSurface appends every image in clipboard order without inserting image data into the text value

### Requirement: ChatSurface SHALL handle Permission and Question interactions

ChatSurface SHALL render pending Permission and Question requests from the Session state or ordered events and SHALL submit their decisions through the Protocol. A pending interaction SHALL remain actionable until it reaches a terminal result or the run is cancelled. When a visible child Session is waiting for a pending permission request in a wide ChatSurface layout, the live drawer SHALL also render the request action, resource, optional reason, and allow-once, allow-always, and deny controls. The pending child-permission list SHALL be reconciled from the initial child-permission query and ordered parent/child permission events. The controls SHALL remain actionable until the reply succeeds or the child is no longer pending. A failed child reply SHALL preserve the request and expose an actionable error.

#### Scenario: Show a pending permission in the wide drawer

- **WHEN** the selected child has a pending permission request
- **THEN** the drawer shows the request details and all three permission decisions

#### Scenario: Reply from the wide drawer

- **WHEN** the user selects a permission decision
- **THEN** the drawer invokes the parent-scoped child permission reply with the request ID and prevents duplicate submissions until the response settles

#### Scenario: Permission loading fails

- **WHEN** loading the selected child's pending permissions fails
- **THEN** the drawer displays a retryable error or a clear failure message near the affected permission area and does not present an unexplained blank state

#### Scenario: Approve a Permission request

- **WHEN** a Permission request appears and the user chooses an allowed decision
- **THEN** ChatSurface disables repeated decisions until the response settles, sends the decision, and updates the request with its terminal result

#### Scenario: Answer a Question

- **WHEN** a Question request appears and the user submits valid answers
- **THEN** ChatSurface validates the answer shape locally, sends the answers once, and keeps the entered answers visible while the request is pending or failed

#### Scenario: Cancel a pending interaction

- **WHEN** the user cancels the active run while Permission or Question is pending
- **THEN** ChatSurface stops accepting new decisions for that request and renders the cancelled terminal state after the Protocol confirms it

#### Scenario: Show a permission loaded while opening the drawer

- **WHEN** the selected child already has a pending permission before the drawer opens
- **THEN** the drawer shows its action, resource, optional reason, and all three decision controls after the permission query completes

#### Scenario: Show a permission received in real time

- **WHEN** a child permission request arrives through the parent or child event stream while the drawer is open
- **THEN** the drawer adds the request without requiring a reload and keeps all three decision controls reachable

#### Scenario: Submit a child permission decision

- **WHEN** the user selects allow-once, allow-always, or deny
- **THEN** ChatSurface calls the parent-scoped child reply with the exact request ID and decision, disables duplicate activation until the call settles, and removes the request only after success

#### Scenario: Recover from a failed child permission reply

- **WHEN** the child permission reply fails
- **THEN** the drawer keeps the pending request visible, restores the decision controls, and displays an actionable error without falsely marking the request resolved

#### Scenario: Refresh while a permission is pending

- **WHEN** the browser reloads while the service is still waiting for a Permission decision
- **THEN** ChatSurface restores the same request ID, action, resource and reason, and keeps all supported decision controls actionable

#### Scenario: Refresh while a question is pending

- **WHEN** the browser reloads while the service is still waiting for a Question answer
- **THEN** ChatSurface restores the same request ID and question options, and keeps the answer and cancel actions available

#### Scenario: Recovery-required interaction is returned

- **WHEN** the interaction snapshot marks a request as `recovery_required`, `orphaned` or `expired`
- **THEN** ChatSurface does not present that record as an actionable pending reply and shows the existing recoverable recovery state instead

#### Scenario: Historical request event has no pending request

- **WHEN** event replay contains an old `permission.requested` or `question.request` event but the authoritative snapshot contains no pending request
- **THEN** ChatSurface does not remain blocked in “awaiting permission” or “awaiting question” and does not show an empty request area as a live approval task

#### Scenario: Pending request is present in the authoritative snapshot

- **WHEN** the snapshot contains at least one pending Permission or Question
- **THEN** ChatSurface displays the corresponding request area and keeps the Session input blocked according to the active interaction state

#### Scenario: Empty response arrives after a pending request

- **WHEN** an older refresh returns an empty interaction list after a newer event or refresh has restored a pending request
- **THEN** ChatSurface keeps the newer pending request visible and actionable

#### Scenario: Failed refresh does not erase an existing request

- **WHEN** an interaction refresh fails after a pending request is already visible
- **THEN** ChatSurface keeps the request and decision controls visible, and exposes a retryable diagnostic without claiming that the request was resolved

### Requirement: ChatSurface SHALL support Skill discovery and use

ChatSurface SHALL load safe Skill summaries for composer autocomplete and SHALL mark a Skill as selected only after the user chooses it from the autocomplete results. ChatSurface SHALL preserve selected `@<skill-id>` mentions and their metadata in submitted requests. Skill registration, refresh, validation and removal SHALL remain outside ChatSurface.

#### Scenario: Complete a Skill mention

- **WHEN** the user types `@` in the composer
- **THEN** ChatSurface shows available Skill IDs and descriptions without exposing Skill source paths or instruction text

#### Scenario: Select and submit a Skill mention

- **WHEN** the user selects a Skill from autocomplete and submits the resulting text
- **THEN** ChatSurface sends the original mention together with one structured Skill record containing its ID, display name and text range
- **AND** the runtime can activate that selected Skill and display ordered Permission and activation feedback

#### Scenario: Activate a mentioned Skill

- **WHEN** the user submits text containing a selected `@<skill-id>` mention
- **THEN** ChatSurface sends the original mention with its structured Skill record, renders any `skill.use` Permission request, and displays ordered Skill activated or failed feedback from the event stream

#### Scenario: Plain `@skill` text

- **WHEN** the user types or pastes `@example-skill` without selecting it from autocomplete
- **THEN** ChatSurface sends the text as ordinary Prompt content with no structured Skill record
- **AND** the runtime does not activate or display that Skill

#### Scenario: Edited selected mention

- **WHEN** the user deletes or changes the text of a previously selected Skill mention before submission
- **THEN** ChatSurface removes that stale structured Skill record and does not activate the removed Skill

#### Scenario: Unknown selected Skill

- **WHEN** a submitted structured Skill record is unavailable in the registry
- **THEN** ChatSurface shows the stable failure diagnostic, does not claim activation, and keeps the composer usable for correction or retry

#### Scenario: Unknown Skill mention

- **WHEN** the submitted structured Skill record names an unavailable Skill ID
- **THEN** ChatSurface shows the stable failure diagnostic, does not claim activation, and keeps the composer usable for correction or retry

### Requirement: ChatSurface SHALL expose a stable embeddable UI contract

ChatSurface SHALL provide a complete default visual UI through both the Solid component API and a Web Component wrapper. The wrapper SHALL use light DOM and CSS variables or equivalent host styling hooks so the host can control size, placement and theme without replacing chat behavior. ChatSurface SHALL expose an optional typed status callback for the host; when a run reaches completed, failed or cancelled, the callback SHALL report the controlled Session ID and terminal status while retaining the result in the conversation view. The default message stream SHALL render model-attempt, model-retry and tool execution records as single-row status cards with a status glyph, tool name, monospace truncated summary and detail expansion, while preserving their status, title, content, click entry and terminal-state text; subagent receipts SHALL render inside a bordered card shell. When a child permission request includes a long action or resource value, the visible preview SHALL remain on one line with an ellipsis and expose the full value through a native title hint so the decision controls remain visible. On desktop-sized containers, the default visual UI SHALL use a compact 13px chat-copy scale, 12px execution-row scale and a slightly tighter body line-height; title, metadata and composer controls SHALL retain their existing hierarchy, and narrow containers (below 720px) SHALL scale body copy down to a 12px-13px range with execution rows at 11px so small viewports stay readable without heavy wrapping. The reasoning content SHALL use the same available horizontal content track as the message body in both the main transcript and Subagent transcript, without an additional reasoning-specific horizontal max-width.

#### Scenario: Render a transparent subagent receipt

- **WHEN** the message stream contains a subagent receipt
- **THEN** the receipt spans the available message content width inside a bordered card shell, and keeps its status and summary readable

#### Scenario: Keep the subagent receipt stable on hover

- **WHEN** the pointer moves over a subagent receipt
- **THEN** its visual styling remains unchanged and its click entry remains available

#### Scenario: Keep long permission previews from hiding decisions

- **WHEN** a selected child permission contains a long command or resource value
- **THEN** the visible preview is limited to one line with an ellipsis, the full value remains available through a title hint, and the allow/deny controls remain visible

#### Scenario: Render a full-width execution row

- **WHEN** the message stream contains a tool execution result or model process record
- **THEN** the record spans the available message content width as a status card with a readable glyph, status, content and detail entry

#### Scenario: Keep execution row styling stable on hover

- **WHEN** the pointer moves over a tool execution result or model process record
- **THEN** its card styling remains stable and the row does not switch to an accent-colored hover fill

#### Scenario: Embed in a modal

- **WHEN** the host places `<nexum-chat>` inside a modal and provides a Session ID
- **THEN** the component renders the same history, composer, Permission, Question, Skill and run interactions within the modal bounds

#### Scenario: Host observes terminal state

- **WHEN** a run completes, fails or is cancelled
- **THEN** the component emits the terminal status callback and retains the result in the conversation view

#### Scenario: Render a model process row

- **WHEN** the message stream contains a model attempt or retry record
- **THEN** the record spans the available message content width as a status card and keeps its status information readable

#### Scenario: Keep process row styling stable on hover

- **WHEN** the pointer moves over a model attempt or retry record
- **THEN** its card styling remains stable and the row does not switch to an accent-colored hover fill

#### Scenario: Render a compact desktop transcript

- **WHEN** ChatSurface is rendered in a desktop-sized container
- **THEN** assistant/user body copy uses the compact 13px scale, execution rows use the compact 12px scale, and body line spacing is reduced without changing message content

#### Scenario: Preserve mobile readability

- **WHEN** ChatSurface is rendered in a container no wider than 480px
- **THEN** body copy scales down to 12.5px (12px transcript scale below 720px), and composer controls retain their existing readable and touch-usable sizes

#### Scenario: Render reasoning on the message content track

- **WHEN** the message stream contains expanded reasoning content in the main transcript or a Subagent transcript
- **THEN** the reasoning content spans the available message body width without an additional horizontal max-width
- **AND** the existing folding, live-tail scrolling, typography, reference rule and vertical overflow protection remain unchanged

### Requirement: ChatSurface SHALL reconcile terminal run items

When a terminal event for a run is projected, ChatSurface SHALL reconcile transient thinking, streaming assistant/reasoning and running model-attempt items belonging to that run into the same completed, failed, cancelled or waiting status. A `recovery_waiting` result SHALL mean that this run has stopped and is waiting for supervisor recovery or child work; it SHALL NOT leave any run-owned item in a running or streaming status. It SHALL NOT change already terminal tool, permission or question results, and repeated terminal events SHALL be idempotent.

#### Scenario: Complete a streamed response

- **WHEN** `run.settled` reports `completed` after assistant text has streamed
- **THEN** the Agent item and model-attempt item for that run no longer render `输出中` or `执行中`, and one completed run result remains discoverable

#### Scenario: Fail or cancel a run

- **WHEN** `run.settled` reports `failed` or `cancelled`
- **THEN** the run-owned transient items render the matching terminal status and the existing failure or cancellation result remains visible

#### Scenario: Wait for supervisor recovery

- **WHEN** `run.settled` reports `recovery_waiting` after the current model step has stopped
- **THEN** the run-owned model attempt, retry, reasoning and assistant items render a waiting status, no run-owned item remains running or streaming, and the separate recovery notice remains visible

### Requirement: ChatSurface SHALL reconcile recovery snapshots

When ChatSurface is locally in `recovering`, it SHALL accept the latest Session snapshot even when the backend Session status is `idle` or `running`, then derive the visible status and controls from that snapshot. Ordinary non-recovering states SHALL retain the existing terminal-state protection.

#### Scenario: Recovery settles to idle

- **WHEN** a recovery notice has put ChatSurface into `recovering` and the next Session snapshot is `idle`
- **THEN** ChatSurface leaves the recovery state and reflects the idle Session instead of remaining in `recovering`

#### Scenario: Recovery resumes a run

- **WHEN** a recovery notice has put ChatSurface into `recovering` and the next Session snapshot is `running`
- **THEN** ChatSurface adopts the running snapshot and renders the active runtime state

#### Scenario: Ordinary running state is protected

- **WHEN** ChatSurface is `running` and a reconciliation snapshot reports `idle`
- **THEN** the reconciliation does not overwrite the active local state unless an explicit terminal event or normal state application handles it

### Requirement: ChatSurface SHALL render bounded tool execution state

ChatSurface SHALL 根据有序运行事件渲染工具执行、工具超时、工具失败和工具取消状态；assistant.thinking 心跳 SHALL 不能覆盖已知的工具活动状态。

#### Scenario: Tool activity replaces thinking heartbeat

- **WHEN** ChatSurface 已收到工具请求或工具执行事件，之后继续收到 assistant.thinking 心跳
- **THEN** 页面 SHALL 保持工具活动状态，并不得把该项重新渲染为模型思考

#### Scenario: Tool timeout is recoverable

- **WHEN** ChatSurface 收到工具超时和 failed 的 run.settled
- **THEN** 页面 SHALL 展示超时诊断、保留前序消息，并提供 continue 或 retry 操作

#### Scenario: Reconnect after tool settlement

- **WHEN** 页面在工具超时或取消后断线并从事件游标重连
- **THEN** ChatSurface SHALL 恢复同一工具终态和运行终态，不得重新创建或重复执行工具

### Requirement: 宿主聊天页面 SHALL 显示当前 Agent 模式

承载 ChatSurface 的宿主页面 SHALL 在当前 Session 标题或紧邻 Composer 的控制区显示当前 Agent 模式，并使用与权限策略不同的语义标签。

#### Scenario: 当前 Session 为 Plan

- **WHEN** 宿主页面加载 `mode: "plan"` 的 Session
- **THEN** 页面在 Session 标题区域或 Composer 控制区显示 Plan 标签

#### Scenario: 当前 Session 为 Build

- **WHEN** 宿主页面加载 `mode: "build"` 的 Session
- **THEN** 页面显示 Build 标签，且不把权限策略标签当作模式提示

### Requirement: 模式切换 SHALL 提供可靠反馈

模式切换控件 SHALL 在请求期间阻止重复操作，在成功前不改变本地模式，在失败后恢复原模式并提供可读错误提示；运行中的 Session SHALL 禁用切换控件。

#### Scenario: 切换成功

- **WHEN** 用户对 idle Session 选择另一个模式且 Protocol 返回成功
- **THEN** 页面更新模式标签并显示切换成功状态

#### Scenario: 切换失败

- **WHEN** Protocol 返回冲突、网络或服务错误
- **THEN** 页面保留旧模式，解除控件忙碌状态并提示用户重试

#### Scenario: Session 正在运行

- **WHEN** 当前 Session 状态为 running
- **THEN** Plan/Build 切换控件不可操作，并向用户说明需要等待本轮运行结束

### Requirement: ChatSurface SHALL support explicit theme override

ChatSurface MUST accept an optional `theme` value of `light` or `dark`; when provided, the component MUST apply that theme to its own visual surface regardless of the host document or system color-scheme preference. When omitted, it MUST keep the component's default light theme.

#### Scenario: Force the light theme inside a dark host

- **WHEN** 宿主文档或系统偏好为深色，且 ChatSurface 接收 `theme="light"`
- **THEN** 聊天背景、文字、边框和控件使用浅色主题，不被宿主暗色选择器覆盖

#### Scenario: Force the dark theme inside a light host

- **WHEN** 宿主文档或系统偏好为浅色，且 ChatSurface 接收 `theme="dark"`
- **THEN** 聊天表面使用深色主题，不修改宿主页面的全局主题状态

#### Scenario: Use the default theme

- **WHEN** 宿主不传 `theme`
- **THEN** ChatSurface 使用默认浅色主题，并保持既有聊天交互行为

### Requirement: 宿主工作台 SHALL 固定使用浅色主题

承载 ChatSurface 的 Nexum 工作台 SHALL 使用浅色页面主题，不得因操作系统的深色偏好自动切换为深色。

#### Scenario: 系统偏好为深色

- **WHEN** 用户的操作系统启用深色模式并打开工作台
- **THEN** 工作台页面和 ChatSurface 仍使用浅色主题

#### Scenario: 系统主题发生变化

- **WHEN** 用户在工作台打开后切换操作系统的浅色或深色模式
- **THEN** 工作台主题保持浅色，不重新绑定系统主题变化

### Requirement: ChatSurface protocol requests SHALL use the configured fetcher

ChatSurface SHALL route every HTTP request, including permission policy reads, deletes, and creates, through the fetcher configured by the consumer. When no fetcher is configured, it SHALL preserve the existing global fetch fallback.

#### Scenario: Authenticated fetcher is used for permission policy loading

- **WHEN** a consumer creates the adapter with a custom fetcher and loads the permission mode
- **THEN** the permission policy GET request is sent through that fetcher and retains headers it supplies

#### Scenario: Authenticated fetcher is used for permission policy updates

- **WHEN** a consumer applies any supported permission mode
- **THEN** every policy GET, DELETE, and POST request is sent through the configured fetcher

#### Scenario: Default fetch remains compatible

- **WHEN** a consumer does not provide a custom fetcher
- **THEN** permission policy requests continue to use the global fetch implementation and preserve the existing JSON/error behavior

### Requirement: ChatSurface SHALL recover from event sequence gaps

When an event sequence cannot be consumed continuously, the client SHALL allow ChatSurface to load the latest Session state and messages, rebuild the visible and interactive state, refresh pending interactions and the child catalog, and resume the event stream from the snapshot high-water mark. A failure of this synchronization SHALL remain distinct from the controlled Session status and SHALL expose an explicit retry path.

#### Scenario: Recover an expired event cursor

- **WHEN** the local cursor is 0 and the event stream delivers sequence=111 with a gap recovery callback
- **THEN** ChatSurface loads state and messages once, does not re-apply sequence=111 from the triggering stream, and resumes SSE after the recovered sequence

#### Scenario: Preserve events after the recovered snapshot

- **WHEN** the snapshot covers sequence=111 and the resumed stream delivers sequence=112 and sequence=113
- **THEN** both events are delivered exactly once and no event is skipped

#### Scenario: Ignore transport connection sequence zero

- **WHEN** the SSE transport sends `transport.connected` with sequence=0
- **THEN** the control event does not advance the business cursor or trigger gap recovery

#### Scenario: Recover a terminal Session

- **WHEN** state/messages recovery returns a completed, failed, or cancelled Session
- **THEN** ChatSurface removes loading/thinking state, restores input availability when applicable, and does not schedule another SSE reconnect

#### Scenario: Preserve business status when synchronization fails

- **WHEN** state/messages or child catalog recovery fails after an event gap
- **THEN** ChatSurface keeps the last known business status, displays a clear retryable synchronization error, and does not report `failed`, `cancelled`, or `completed` solely because the transport recovery failed

#### Scenario: Retry synchronization without replaying work

- **WHEN** the user activates the synchronization retry action
- **THEN** ChatSurface reloads the authoritative state and history, resets the recovery guard for the new lifecycle, and reconnects from the recovered high-water mark without sending a new Prompt or repeating a completed tool call

#### Scenario: Bound recovery and retain old subscribers

- **WHEN** a recovery request fails or an older subscriber omits `onGap`
- **THEN** ChatSurface shows a clear retryable error without an automatic gap loop, while the old subscriber still receives the stable `NEXUM_EVENT_GAP` error

### Requirement: ChatSurface SHALL present a main-agent-style live child workbench

ChatSurface SHALL render a selected child Session as a bounded live workbench using the main Agent message hierarchy. The workbench SHALL use a structured drawer layout with an identity header, a prioritized permission block, a readable live activity timeline, and a persistent footer for stop and full-session actions. It SHALL distinguish model, thinking, tool, permission and assistant-output activity, preserve child status, keep the existing SSE cursor/reconnect behavior, and retain an action to open the complete child Session.

#### Scenario: Render child activity with main Agent hierarchy

- **WHEN** the selected child emits model, thinking, tool, permission or assistant output events
- **THEN** the live workbench renders each supported event as a labeled timeline entry with a semantic status treatment, timestamp and optional compact body, without changing the parent ChatSurface transcript

#### Scenario: Keep the workbench live without replacing the transport

- **WHEN** the child SSE stream delivers ordered events or reconnects from its last sequence
- **THEN** the workbench appends or merges the bounded activity projection in order and keeps the current child status and permission state visible

#### Scenario: Preserve the complete child Session path

- **WHEN** the user selects “Open full session” from the workbench
- **THEN** ChatSurface invokes the existing host callback for the child detail and does not pretend that the bounded activity projection is the complete transcript

#### Scenario: Pause automatic following while reading older activity

- **WHEN** the user scrolls the live activity body away from its bottom and new child events arrive
- **THEN** the workbench preserves the user’s scroll position and shows an actionable new-activity affordance

#### Scenario: Resume following after new activity is requested

- **WHEN** the user activates the new-activity affordance or returns the activity body to its bottom
- **THEN** the workbench scrolls to the latest bounded entry, clears the unread activity count, and continues following subsequent events

#### Scenario: Render compact and narrow layouts

- **WHEN** the ChatSurface container changes between desktop and narrow widths
- **THEN** the child workbench keeps the header, timeline, permission actions and full-session action usable without horizontal overflow, while the narrow layout continues to use the existing inline panel behavior

#### Scenario: Present the drawer as a structured task workbench

- **WHEN** a child live drawer is open
- **THEN** the drawer presents identity/status, permission, timeline and footer action regions with clear visual hierarchy and without hiding the primary actions behind activity content

#### Scenario: Keep drawer actions persistent

- **WHEN** the child is running or has a complete-session action available
- **THEN** stop and open-full-session actions remain reachable in the drawer footer while the activity body scrolls independently

### Requirement: Child transcript uses a right-side drawer

When a user selects a Subagent, ChatSurface SHALL render the child transcript in a right-side drawer contained by the ChatSurface and keep the drawer content fully visible.

#### Scenario: Wide ChatSurface

- **WHEN** a Subagent is selected in a wide container
- **THEN** the drawer is aligned to the right edge, fills the available height, and does not clip its header or transcript rows

#### Scenario: Narrow ChatSurface

- **WHEN** a Subagent is selected in a narrow container
- **THEN** the drawer fits the available width without horizontal overflow and still exposes a close action

### Requirement: Drawer close behavior

The child transcript drawer SHALL close only from its close button or Escape, and SHALL restore focus to the Subagent trigger. Clicking the overlay outside the drawer or re-selecting the active Subagent SHALL keep the drawer open so an in-progress child run is not accidentally dismissed.

#### Scenario: Close the drawer

- **WHEN** the user clicks the close button or presses Escape
- **THEN** the drawer closes and focus returns to the previously selected Subagent row

#### Scenario: Keep the drawer open on overlay click or re-selection

- **WHEN** the user clicks the overlay outside the drawer or clicks the already selected Subagent row
- **THEN** the drawer remains open and keeps consuming the live child event stream

### Requirement: Drawer content remains the real child process

The drawer SHALL continue showing the child Session history and ordered SSE events without a composer, summary-only tail, or synthetic milestone list.

#### Scenario: Follow the child SSE process

- **WHEN** the selected child receives a new reasoning, tool, result, or assistant event
- **THEN** the drawer appends the event to the child transcript without replacing it with a summary or opening an input composer

### Requirement: ChatSurface SHALL group the transcript into agent turns with a labeled header and live stats

Items sharing a run SHALL render inside one turn container. The turn header SHALL show a compact summary of the prompting user message and live stats for the turn (tool count, failed count, waiting permission count); the stats pill SHALL highlight failures and waiting permissions.

#### Scenario: Turn header stats

- **WHEN** a turn contains tool calls and permission requests
- **THEN** the turn header shows live counts including failed and waiting-permission tallies

### Requirement: ChatSurface SHALL render tool executions as single-row status cards

Each tool call or execution record SHALL render as a single-row grid card with a status glyph (✓ success / ✗ failure / ◐ running), tool name, monospace single-line truncated summary, meta, and an expand chevron revealing full output on click. Failed cards SHALL use a tinted danger background, and running cards SHALL show a spinning glyph.

#### Scenario: Render a completed tool call

- **WHEN** a tool result item with ok status is rendered
- **THEN** it shows ✓ with the tool name, a single-line truncated output summary, and expands to reveal full output on click

#### Scenario: Render a failed tool call

- **WHEN** a tool result item with failed status is rendered
- **THEN** the card uses danger tinting, shows ✗, and remains expandable

### Requirement: ChatSurface SHALL align composite glyph-and-text rows without grid stretch

All rows combining a status glyph with text SHALL use center alignment so glyphs and text stay vertically centered. Timelines inside fixed-height scroll containers SHALL set `align-content: start` so leftover space is not distributed into rows.

#### Scenario: Fixed-height drawer timeline

- **WHEN** a transcript renders inside a fixed-height scroll container with spare vertical space
- **THEN** rows keep their content height and the spare space stays below the last row instead of stretching individual rows

### Requirement: ChatSurface SHALL render reasoning with an animated thinking line

While a run is reasoning, ChatSurface SHALL render a thinking line with a rotating ✻, an elapsed-seconds counter, breathing trailing dots, and streaming reasoning teasers fading in. When reasoning completes, the animation classes SHALL be removed, the final elapsed time SHALL be displayed, and the raw reasoning SHALL remain collapsed behind an expander.

#### Scenario: Thinking completes

- **WHEN** the reasoning-close event arrives
- **THEN** the ✻ stops rotating, the elapsed time freezes at the final value, and no animation classes remain on the element

### Requirement: ChatSurface SHALL render subagents as inline cards with live status

Each subagent SHALL render as one inline card in the parent transcript (one card per subagent); child events SHALL update the card only and never interleave into the parent timeline. The card header SHALL show status, name, task preview, and live stats, and while running SHALL show the latest activity line.

#### Scenario: Two subagents run concurrently

- **WHEN** two child sessions emit interleaved events
- **THEN** each renders as its own card and events never reorder the parent timeline

#### Scenario: Expand a subagent card

- **WHEN** the user expands a card
- **THEN** a nested transcript renders at one indent level reusing the main item rendering, with deeper descendants flattened

#### Scenario: Subagent reaches a terminal state

- **WHEN** a subagent completes or fails
- **THEN** the card shows a receipt summary or failure reason, and no manual stop action is offered

#### Scenario: Open the full child session

- **WHEN** the user activates "open full session"
- **THEN** a right-side drawer shows the child session timeline without navigating, destroying its DOM and SSE subscription on close, replaying only the last 5 transcript items on open, and appending subsequent events incrementally

### Requirement: ChatSurface SHALL keep a live activity indicator at the transcript tail

While a run is active, ChatSurface SHALL render one live line at the transcript tail reflecting the current activity. The line SHALL disappear when the run settles and SHALL NOT duplicate an active item already visible at the tail.

#### Scenario: Reasoning shows the Thinking form

- **WHEN** the latest activity is model reasoning
- **THEN** the tail line shows a rotating ✻ with the Thinking label and an elapsed-seconds counter

#### Scenario: Activity moves from reasoning to a tool call

- **WHEN** the latest activity event changes from reasoning to a tool request
- **THEN** the tail line switches from the ✻ Thinking form to a spinning tool glyph with the tool summary without leaving a stale line behind

### Requirement: ChatSurface SHALL surface subagent permissions inside the collapsed card

Pending subagent permissions SHALL render at the bottom of the inline card with allow/deny actions, visible and actionable without expanding the card. The permission area SHALL reuse the allow-once, allow-always, and deny decisions of the existing subagent permission flow.

#### Scenario: Approve a subagent permission without expanding

- **WHEN** a running subagent card has a pending permission
- **THEN** the permission bar is visible on the collapsed card and allow/deny actions are clickable

### Requirement: ChatSurface SHALL show the current task duration near the composer

ChatSurface SHALL 在输入框上方的任务状态区域显示当前 Prompt 的端到端耗时，并区分运行、等待、完成、失败和取消状态；该信息不得替代或混入 Token 用量展示。

#### Scenario: Show a live duration

- **WHEN** 当前 Prompt 已被服务端受理且任务仍在运行
- **THEN** ChatSurface 在任务状态区域显示持续递增的耗时
- **AND** 显示状态不会阻塞输入框之外的可用操作

#### Scenario: Show waiting without pausing

- **WHEN** 当前任务等待权限、用户问题、工具或子代理结果
- **THEN** ChatSurface 显示可识别的等待状态和当前累计耗时
- **AND** 累计耗时继续增长

### Requirement: ChatSurface SHALL freeze and preserve terminal task duration

ChatSurface SHALL 在任务完成、失败或取消后停止计时并保留最终耗时，直到下一次 Prompt 被服务端受理；刷新和事件重放不得让已结算耗时重新增长。取消请求确认成功后，ChatSurface SHALL 在等待终态事件期间立即进入取消终态展示。

#### Scenario: Freeze a completed task

- **WHEN** ChatSurface 收到当前任务的完成终态
- **THEN** 任务状态区域显示最终耗时并停止定时更新

#### Scenario: Freeze immediately after cancel confirmation

- **WHEN** 用户取消运行且取消请求返回成功，但终态事件尚未到达
- **THEN** ChatSurface 立即停止任务计时并显示已取消状态
- **AND** 后续重复的终态事件不得重新启动计时

#### Scenario: Start a new task after completion

- **WHEN** 用户发送新的 Prompt 且服务端受理
- **THEN** ChatSurface 清理上一任务的运行态并显示新任务的耗时
- **AND** 上一任务的终态消息仍保留在聊天历史中

### Requirement: ChatSurface SHALL recover task duration across lifecycle interruptions

ChatSurface SHALL 在刷新、事件流断开和重新连接后从服务端状态或重放事件恢复当前任务计时，并忽略过期 Session 或重复终态事件。

#### Scenario: Reconnect during an active task

- **WHEN** 事件流在任务运行期间断开后恢复
- **THEN** ChatSurface 使用服务端任务开始时间恢复计时
- **AND** 不创建第二个并行计时器

#### Scenario: Receive a terminal event after reconnect

- **WHEN** 重连后收到当前任务的终态事件
- **THEN** ChatSurface 显示服务端最终耗时并停止本地计时
- **AND** 不重复渲染终态状态项

### Requirement: Skill suggestions SHALL keep same-ID scopes distinguishable

ChatSurface SHALL preserve Global and current Session Skill scope when presenting and submitting same-ID suggestions.

#### Scenario: Same-ID Global and Session Skills are both selectable

- **GIVEN** Global 和当前 Session 都提供 ID 为 `code-review-spec` 的 ready Skill
- **WHEN** 用户在输入框打开 Skill 建议
- **THEN** 建议列表同时显示两个条目
- **AND** 两个条目的作用域标签分别为 Global 和当前 Session

#### Scenario: Selected scope is preserved in the request

- **GIVEN** 用户选择了同名 Skill 建议中的 Global 条目
- **WHEN** 用户发送 Prompt
- **THEN** `skills` 引用包含 `namespace=global`
- **AND** Core 可以据此选择 Global Skill

### Requirement: ChatSurface SHALL render Prompt queue state and controls

ChatSurface SHALL 展示当前 Session 的 queued、steered、cancelled、delivered 和 terminal Prompt 状态，并 SHALL 为可取消或可转向的 Prompt 提供可达操作。

#### Scenario: User steers a running Session
- **WHEN** 用户在 Session 运行期间提交 steer
- **THEN** ChatSurface 显示 pending/steered 状态
- **AND** 不伪造当前工具已经完成

### Requirement: ChatSurface SHALL render Goal lifecycle state

ChatSurface SHALL 显示 Goal objective、状态、进度、阻塞摘要和 pause/resume/cancel 操作；Goal 控件不得被误显示为单纯权限开关。

#### Scenario: Goal is blocked by verification
- **WHEN** Goal 验证失败
- **THEN** 页面显示 blocked 或失败摘要和可重试路径
- **AND** 不显示为 completed

### Requirement: ChatSurface SHALL recover remote interaction state

ChatSurface 断线重连后 SHALL 恢复 Prompt、Goal、Permission 和 Question 的权威状态，并 SHALL 保持 transport failure 与 Session terminal 状态分离。

#### Scenario: Reconnect with a pending permission
- **WHEN** 事件流断开后恢复且 Session 仍有 pending Permission
- **THEN** 页面显示可操作的 Permission 状态
- **AND** 不重复发送工具调用或 Prompt

### Requirement: ChatSurface SHALL freeze terminal status against late activity

当 Session 状态为 `completed`、`failed` 或 `cancelled` 时，ChatSurface MUST 忽略会改变活动状态的迟到 thinking、reasoning、text 和 tool 事件；run-level terminal 事件 MUST 能将对应状态设置为终态。

#### Scenario: Thinking arrives after run completion
- **WHEN** ChatSurface 先收到完成终态，再收到 `assistant.thinking`
- **THEN** 会话状态仍为 `completed`
- **AND** 页面不重新显示正在思考或可取消的 running 状态

#### Scenario: Activity arrives after failure or cancellation
- **WHEN** 终态为 `failed` 或 `cancelled` 后收到 reasoning、text 或 tool 活动事件
- **THEN** 会话状态保持原终态
- **AND** 终态提示和继续/取消能力不被迟到事件覆盖

### Requirement: ChatSurface SHALL upload large attachments outside Prompt submission

ChatSurface SHALL upload files that exceed the inline context budget through a resumable attachment resource flow before submitting the Prompt；the composer SHALL display upload and parsing progress without blocking ordinary draft editing。

#### Scenario: Upload a large archive

- **WHEN** 用户选择超过内联预算的 TAR.GZ 文件
- **THEN** ChatSurface 显示分块上传和解析状态，并在资源 ready 后提交 attachmentID 而不是文件 Base64

#### Scenario: Cancel a large upload

- **WHEN** 用户取消仍在上传的附件
- **THEN** ChatSurface 停止该上传并保留其他附件与 Prompt 文本，不产生可用的部分资源

### Requirement: ChatSurface SHALL preserve resource attachments across reconnect

ChatSurface SHALL restore pending resource state from the Session resource status or accepted Prompt response after reconnect；already accepted resources SHALL NOT be re-uploaded or duplicated。

#### Scenario: Reconnect after upload completion

- **WHEN** 网络在资源完成后、Prompt 响应前断开并恢复
- **THEN** ChatSurface 查询并复用原 attachmentID，避免重复上传和重复 Prompt

### Requirement: ChatSurface SHALL present resource source summaries

ChatSurface SHALL render the attachment filename, resource status, parsed entry count or source summary，and SHALL NOT render raw Base64、server filesystem paths、or the complete extracted body in the user bubble。

#### Scenario: Render a parsed archive summary

- **WHEN** ZIP/TAR 资源完成解析并包含多个内部文件
- **THEN** 用户消息显示压缩包名称和安全摘要，完整内容保持通过资源读取能力访问

### Requirement: ChatSurface SHALL render typed failure feedback

ChatSurface SHALL 显示错误类型、稳定错误码或可读错误名称、阶段、是否可重试和 Trace ID；当错误具备安全诊断时，用户 SHALL 能查看诊断摘要，而不是只看到“运行失败”。

#### Scenario: Model network failure is rendered
- **WHEN** Session 收到 `NEXUM_MODEL_NETWORK_ERROR`
- **THEN** 页面显示模型网络错误和重试动作，并保留 Trace ID

#### Scenario: MCP authentication failure is rendered
- **WHEN** MCP 工具返回认证失败
- **THEN** 页面显示 MCP 认证错误和授权或更新凭据动作，不显示模型网络错误

### Requirement: Failure actions SHALL match error recoverability

ChatSurface SHALL 只为当前错误类型展示有效操作；不可自动恢复的错误不得显示自动续跑按钮，恢复失败 SHALL 提供重新提交指令或复制诊断信息的操作。

#### Scenario: Internal error after recovery
- **WHEN** 目标模式恢复失败并返回内部错误
- **THEN** 页面显示恢复失败状态、原始错误摘要和 Trace ID，并允许用户提交新指令

### Requirement: ChatSurface SHALL render a collapsed task progress entry

当 Session 状态提供任务进度时，ChatSurface SHALL 在不遮挡主要聊天内容的位置渲染一个默认收起的任务 Icon，并显示完成数与任务总数；没有任务进度时不得渲染空入口。

#### Scenario: Running Session shows the entry

- **WHEN** Session 存在至少一个未完成的编排任务
- **THEN** ChatSurface 显示任务进度 Icon
- **AND** Icon 显示当前完成数量与任务总数
- **AND** 初次加载时面板保持收起

#### Scenario: Completed plan keeps progress accessible

- **WHEN** 编排计划已经完成且用户仍在查看该 Session
- **THEN** ChatSurface 保留任务 Icon
- **AND** Icon 显示完整完成计数，用户可以展开查看历史任务

### Requirement: ChatSurface SHALL update the task panel from snapshots and ordered events

ChatSurface SHALL 先使用 Session 状态快照建立任务面板，再按事件序号应用任务进度更新；事件流断开、Session 切换或游标恢复时 SHALL 忽略旧 Session 的更新。

#### Scenario: Apply a live task update

- **WHEN** 当前 Session 收到一个更新任务状态或活动的有效事件
- **THEN** ChatSurface 更新对应任务和聚合计数
- **AND** 不清空或重排聊天历史

#### Scenario: Switch Sessions while updates are queued

- **WHEN** 宿主切换到另一个 Session，同时旧 Session 的任务更新尚未应用
- **THEN** ChatSurface 丢弃旧 Session 的排队更新
- **AND** 只显示新 Session 的快照与后续事件

### Requirement: ChatSurface SHALL protect terminal task state

ChatSurface SHALL 将任务终态视为权威状态；完成、失败、阻塞或取消之后到达的普通活动事件不得把任务重新显示为运行中，重复事件不得产生重复计数或重复列表项。

#### Scenario: Ignore late activity

- **WHEN** 任务已显示 completed 或 failed 后收到该任务的 running 活动事件
- **THEN** 任务仍显示原终态
- **AND** 面板不显示过期活动作为当前活动

#### Scenario: Reconnect during execution

- **WHEN** 页面在任务执行中断线并根据快照恢复
- **THEN** 面板恢复服务端快照中的任务状态和当前活动
- **AND** 不创建第二份任务或重复完成标记

### Requirement: Task progress controls SHALL be informational only

任务面板 SHALL 只提供展开、收起和查看详情的交互；不得提供手动勾选、编辑、删除、暂停或恢复单个编排任务的操作。

#### Scenario: User inspects a task

- **WHEN** 用户点击任务 Icon 或任务行
- **THEN** 页面展示对应的状态、依赖和活动信息
- **AND** 用户不能通过面板直接改变 Runtime 任务状态
