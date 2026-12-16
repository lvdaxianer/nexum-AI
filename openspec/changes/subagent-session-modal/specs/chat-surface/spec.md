## ADDED Requirements

### Requirement: ChatSurface SHALL show a read-only child transcript modal

When a user selects a visible Subagent from the child list or a child receipt, ChatSurface SHALL open a read-only modal scoped to that child Session. The modal SHALL render the child's ordered transcript using the main chat's alignment semantics and SHALL NOT render a prompt input.

#### Scenario: Open a child transcript from the Subagent rail

- **WHEN** the user clicks one Subagent in the right-side child list
- **THEN** ChatSurface opens a modal for that child Session and keeps the parent conversation and child list unchanged behind the modal

#### Scenario: Render the child Session's actual process

- **WHEN** the child transcript modal is open
- **THEN** it renders the child history loaded from the child Session and appends later child events in order, including user/task content, assistant text, reasoning, tool calls, tool results and permission state without replacing them with a summary

#### Scenario: Keep the child transcript read-only

- **WHEN** the child transcript modal is open
- **THEN** it does not render a text input, composer, send button or follow-up prompt control

#### Scenario: Close the child transcript modal safely

- **WHEN** the user clicks the close control or presses Escape
- **THEN** ChatSurface closes the modal, restores focus to the selected Subagent trigger when possible, and leaves the parent transcript and child execution state intact; clicking the modal backdrop or re-selecting the active Subagent keeps the modal open

#### Scenario: Keep live child events visible

- **WHEN** new child events arrive while the modal is open
- **THEN** the modal appends them in order, follows the tail when the user is at the bottom, and shows a new-activity affordance instead of forcing scroll when the user is reading older content

#### Scenario: Render a flat child transcript

- **WHEN** the child transcript contains assistant output, reasoning or tool activity
- **THEN** those entries use the same flat surface as Codex-like assistant content without decorative background fills or oversized cards, while user/task content retains its right-aligned distinction
