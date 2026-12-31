# Spec Delta

## Purpose

为独立浏览器页面巡检提供由 Runtime 控制边界的批处理执行能力，使多页面任务在不同 Browser Adapter 上都能保持可控耗时、部分成功可见和失败可恢复。

## ADDED Requirements

### Requirement: Batch execution SHALL remain within configured work budgets

Runtime SHALL execute independent browser inspection items in ordered batches bounded by maximum items, actions, and elapsed time. It SHALL start with the smallest batch and SHALL NOT start another item after the current batch has exhausted its admission budget.

For admission purposes, an item's `actionCount` is charged once when that logical item is admitted. Retries are limited to that item and do not replay completed items or multiply the item's admission cost.

#### Scenario: Fast items can expand a batch
- **WHEN** the first inspection item completes well within the configured time budget and the item and action limits allow another item
- **THEN** Runtime SHALL admit the next item into the same batch up to the configured maximum

#### Scenario: Slow item closes the batch
- **WHEN** one item consumes the remaining time budget
- **THEN** Runtime SHALL finish that item, close the current batch, and defer remaining items to a later batch

### Requirement: Batch execution SHALL preserve per-item outcomes

Runtime SHALL return an outcome for every submitted item, including status, elapsed time, attempt count, and a bounded error description when the item fails. A failed item SHALL NOT discard successful items or silently remove pending items.

#### Scenario: One item fails while others succeed
- **WHEN** an item fails after its allowed attempts and other items complete
- **THEN** the result SHALL report a partial outcome with the failed item and successful items separately

#### Scenario: Retry is limited to the failed item
- **WHEN** an item fails and retry budget remains
- **THEN** Runtime SHALL retry that item only and SHALL NOT replay already completed items

### Requirement: Browser inspection batching SHALL be capability-gated

The Application Browser Tool Runtime SHALL expose the independent inspection batch tool only when the selected Browser Adapter supports navigation and observation. Stateful actions SHALL remain available through the existing single-step tools and SHALL NOT be silently combined into a batch.

#### Scenario: Browser capability is not configured
- **WHEN** a Runtime is created without a Browser backend or without navigation and observation capabilities
- **THEN** the batch tool SHALL not appear in the model tool definitions

#### Scenario: Stateful action remains single-step
- **WHEN** a task requires clicking, filling, pressing, logging in, or using a page element reference
- **THEN** the model SHALL continue to use the existing single-step Browser Tool contract
