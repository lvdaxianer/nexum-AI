# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL restore pending interactions after browser refresh

ChatSurface SHALL combine the Session state and interaction snapshot during initial load and interaction refresh, and SHALL render every interaction whose authoritative status is `pending` as an actionable Permission or Question.

#### Scenario: Refresh while a permission is pending

- **WHEN** the browser reloads while the service is still waiting for a Permission decision
- **THEN** ChatSurface restores the same request ID, action, resource and reason, and keeps all supported decision controls actionable

#### Scenario: Refresh while a question is pending

- **WHEN** the browser reloads while the service is still waiting for a Question answer
- **THEN** ChatSurface restores the same request ID and question options, and keeps the answer and cancel actions available

#### Scenario: Recovery-required interaction is returned

- **WHEN** the interaction snapshot marks a request as `recovery_required`, `orphaned` or `expired`
- **THEN** ChatSurface does not present that record as an actionable pending reply and shows the existing recoverable recovery state instead

### Requirement: ChatSurface SHALL keep waiting status consistent with pending interactions

After applying a state or interaction snapshot, ChatSurface SHALL derive the Permission/Question waiting state from the current pending interaction lists and SHALL clear a stale waiting state when both lists are empty.

#### Scenario: Historical request event has no pending request

- **WHEN** event replay contains an old `permission.requested` or `question.request` event but the authoritative snapshot contains no pending request
- **THEN** ChatSurface does not remain blocked in “awaiting permission” or “awaiting question” and does not show an empty request area as a live approval task

#### Scenario: Pending request is present in the authoritative snapshot

- **WHEN** the snapshot contains at least one pending Permission or Question
- **THEN** ChatSurface displays the corresponding request area and keeps the Session input blocked according to the active interaction state

### Requirement: ChatSurface SHALL ignore stale interaction refresh responses

ChatSurface SHALL associate asynchronous interaction refreshes with their request generation and SHALL ignore a response that was started before a newer event or snapshot was applied.

#### Scenario: Empty response arrives after a pending request

- **WHEN** an older refresh returns an empty interaction list after a newer event or refresh has restored a pending request
- **THEN** ChatSurface keeps the newer pending request visible and actionable

#### Scenario: Failed refresh does not erase an existing request

- **WHEN** an interaction refresh fails after a pending request is already visible
- **THEN** ChatSurface keeps the request and decision controls visible, and exposes a retryable diagnostic without claiming that the request was resolved
