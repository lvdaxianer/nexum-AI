# Spec Delta

## Purpose

为持续 reasoning 的模型步骤提供有界、可观察且可恢复的执行策略，使长任务不会因为模型一直思考而无限占用父 Session，并能在恢复后继续完成任务。

## ADDED Requirements

### Requirement: Long reasoning SHALL have a bounded recovery budget

Runtime SHALL distinguish continuous reasoning activity from progress toward a visible answer or tool call, and SHALL apply a configurable recovery budget to a model step that remains in reasoning without reaching a safe execution boundary.

#### Scenario: Reasoning exceeds the recovery budget

- **WHEN** a model continuously emits reasoning but does not emit visible text, a tool call, or a terminal event before the configured recovery budget expires
- **THEN** Runtime SHALL cancel the current upstream model stream
- **AND** SHALL attempt the existing context-compaction recovery path at most once for that step
- **AND** SHALL publish a stable recovery status instead of leaving the Session indefinitely in thinking state

#### Scenario: Reasoning completes within the budget

- **WHEN** a model emits reasoning and then produces text or a tool call before the recovery budget expires
- **THEN** Runtime SHALL preserve the current step and SHALL NOT trigger recovery solely because reasoning was long
