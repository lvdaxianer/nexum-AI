# Spec Delta

## MODIFIED Requirements

### Requirement: ChatSurface SHALL provide complete chat runtime interactions

ChatSurface SHALL expose the existing Protocol operations needed to load paginated history, send Prompt, continue or cancel a run, subscribe to ordered events, recover after reconnect, and surface stable errors. A submitted user Prompt SHALL remain rendered while asynchronous state, history, or event responses are applied, including when a recovery page does not contain that Prompt. During streaming, ChatSurface SHALL preserve event order and SHALL coalesce multiple visual updates that occur within one browser frame without dropping or duplicating events. Realtime projections and canonical history SHALL reconcile to one stable visible item per logical message, tool call, and run status. The host SHALL be able to configure the main Session history page size; when omitted, ChatSurface SHALL request 30 messages per page, and configured values SHALL be used consistently for initial loading, refresh, recovery, and loading earlier history. Historical messages SHALL be projected in ascending canonical `index` order regardless of the order in which a history page supplies them, and logical sequence SHALL take precedence over unrelated wall-clock timestamps. When a canonical history user message matches an already-rendered optimistic Prompt, the visible Prompt SHALL retain its presentation data while inheriting the canonical position of that history message, so subsequent assistant and tool items cannot render before it.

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

- **WHEN** the user reaches the top of the conversation or activates the visible history control and an earlier page exists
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

- **WHEN** a run reaches a terminal state and canonical history is refreshed after live events have already rendered the final output
- **THEN** ChatSurface keeps one visible item for each logical message and status, preserves the final content and order, and does not duplicate the terminal result

#### Scenario: Keep an optimistic Prompt before terminal history

- **WHEN** a submitted user Prompt is rendered optimistically and terminal history arrives before the Prompt's canonical message has been projected
- **THEN** ChatSurface keeps the optimistic Prompt visible before its assistant/tool results and reconciles it to the canonical message without a duplicate

#### Scenario: Repeat history refresh idempotently

- **WHEN** the same history page is applied more than once after reconnect or terminal completion
- **THEN** ChatSurface preserves one stable visible projection per logical item and does not append duplicate messages or statuses

#### Scenario: Order mixed live and historical items logically

- **WHEN** canonical history and live process items overlap while their event timestamps are not strictly ordered
- **THEN** ChatSurface orders the visible items by canonical message and tool sequence, with logical sequence taking precedence over wall-clock timestamps

#### Scenario: Keep uncovered live process items in turn position

- **WHEN** a live process item has not yet appeared in a canonical history page
- **THEN** ChatSurface keeps that item in its logical turn position until history covers it, then reconciles it without reordering unrelated items

#### Scenario: Invalidate queued updates after Session change

- **WHEN** the host changes the Session ID while visual updates for the previous Session are queued
- **THEN** ChatSurface cancels or ignores those queued updates and renders only the new Session state

#### Scenario: Use the default history page size

- **WHEN** the host mounts ChatSurface without a history page size
- **THEN** the initial history request, history refresh, recovery request, and earlier-history requests each use a page size of 30

#### Scenario: Use a configured history page size

- **WHEN** the host mounts ChatSurface with a valid history page size from 1 through 100
- **THEN** the initial history request, history refresh, recovery request, and earlier-history requests use that configured value

#### Scenario: Project a reversed history page

- **WHEN** a history page returns canonical messages in reverse order
- **THEN** ChatSurface projects them in ascending canonical `index` order

## ADDED Requirements

### Requirement: ChatSurface SHALL provide an explicit control for earlier history

When older canonical messages exist, ChatSurface SHALL render an accessible “加载更多” control at the top of the main conversation. The control SHALL use the same bounded cursor and snapshot as automatic top loading, prevent duplicate requests while loading, and offer retry after a failed request without removing displayed messages.

#### Scenario: Show the load-more control

- **WHEN** the loaded history reports `hasMore: true`
- **THEN** ChatSurface renders a visible button at the conversation top with an accessible name indicating that earlier messages can be loaded

#### Scenario: Load earlier messages by click

- **WHEN** the user activates the load-more button
- **THEN** ChatSurface requests the page before the current cursor, prepends the returned messages, updates the cursor, and keeps the previously visible message anchored in place

#### Scenario: Prevent repeated loading

- **WHEN** an earlier-history request is pending
- **THEN** the load-more control is disabled, exposes a loading status, and does not issue another request from repeated clicks or scroll events

#### Scenario: Retry a failed load

- **WHEN** an earlier-history request fails
- **THEN** ChatSurface keeps existing messages, reports an actionable error, and leaves a retryable load-more control available
