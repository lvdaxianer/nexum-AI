# Spec Delta

## MODIFIED Requirements

### Requirement: ChatSurface SHALL provide complete chat runtime interactions

ChatSurface SHALL expose the existing Protocol operations needed to load paginated history, send Prompt, continue or cancel a run, subscribe to ordered events, recover after reconnect, and surface stable errors. A submitted user Prompt SHALL remain rendered while asynchronous state, history, or event responses are applied, including when a recovery page does not contain that Prompt. During streaming, ChatSurface SHALL preserve event order and SHALL coalesce multiple visual updates that occur within one browser frame without dropping or duplicating events. Realtime projections and canonical history SHALL reconcile to one stable visible item per logical message, tool call, and run status. For one `runID`, the run-level and Session-level terminal events SHALL update one shared terminal status item regardless of event arrival order or replay, while terminal items for different `runID` values SHALL remain distinct. The host SHALL be able to configure the main Session history page size; when omitted, ChatSurface SHALL request 20 messages per page, and configured values SHALL be used consistently for initial loading, refresh, recovery, and loading earlier history. Historical messages SHALL be projected in ascending canonical `index` order regardless of the order in which a history page supplies them, and logical sequence SHALL take precedence over unrelated wall-clock timestamps. When a canonical history user message matches an already-rendered optimistic Prompt, the visible Prompt SHALL retain its presentation data while inheriting the canonical position of that history message, so subsequent assistant and tool items cannot render before it.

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

#### Scenario: Deduplicate run and Session terminal events

- **WHEN** ChatSurface receives `run.settled` and then `session.completed` for the same `runID`
- **THEN** the transcript contains exactly one terminal status item for that `runID`
- **AND** the later Session-level event updates the existing item instead of appending another item

#### Scenario: Deduplicate reversed terminal events

- **WHEN** ChatSurface receives `session.completed` and then `run.settled` for the same `runID`
- **THEN** the transcript contains exactly one terminal status item for that `runID`

#### Scenario: Preserve terminal results

- **WHEN** the terminal result is `failed` or `cancelled`
- **THEN** the single terminal status item keeps the corresponding status and user-facing message

#### Scenario: Keep different runs distinct

- **WHEN** ChatSurface receives terminal events for two different `runID` values
- **THEN** the transcript contains one terminal status item for each run
