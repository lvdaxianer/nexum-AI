# Tasks

## 1. Protocol and event contract

- [x] 1.1 Add the stable run-phase enum, event data, and Session activity snapshot types; advertise `run.phase` in the public event list.
- [x] 1.2 Add protocol contract tests for phase values, event advertisement, and optional state activity compatibility.

## 2. Core and Server runtime observability

- [x] 2.1 Add a Core phase publisher and emit phases around model requests, streamed reasoning/text, tool execution, interaction waits, retries, compaction, and settlement.
- [x] 2.2 Add Core tests asserting phase ordering and safe event data.
- [ ] 2.3 Derive the latest active phase in Server Session state and add Server tests for running, idle, and terminal Sessions.

## 3. ChatSurface recovery feedback

- [ ] 3.1 Add localized phase labels and project activity snapshots/events into visible ChatSurface status.
- [ ] 3.2 Show immediate recovery/reconnect feedback on Session switch and preserve activity through snapshot recovery.
- [ ] 3.3 Add focused ChatSurface tests for state/event projection, unknown phases, and immediate recovery feedback.

## 4. Documentation and verification

- [ ] 4.1 Update the events capability documentation in all seven supported locales with the phase contract and recovery behavior.
- [ ] 4.2 Update related session/runtime module docs and run generated client code generation after public Protocol changes.
- [ ] 4.3 Run focused package tests, `bun run check`, OpenSpec validation, implementation verification, and final task audit.
