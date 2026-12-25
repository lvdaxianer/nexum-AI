# csv-dataset-query Specification

## Purpose

为 CSV 附件提供流式、有界、Session 隔离的结构化查询能力，避免将大型 CSV 完整放入模型上下文。

## Requirements

### Requirement: CSV SHALL expose bounded structured operations

CSV readers SHALL support schema inspection, sample rows, column projection, structured filters, cursor pagination and COUNT/SUM/AVG/MIN/MAX aggregation with row, byte, group and timeout limits.

### Requirement: CSV cursors SHALL be scoped

Pagination cursors SHALL bind Session, attachment and query shape, and SHALL reject tampering, cross-resource reuse and cross-Session reuse.

### Requirement: CSV results SHALL retain source metadata

Rows and aggregate results SHALL retain attachment source metadata without exposing server absolute paths or unbounded file content.

### Requirement: CSV tools SHALL reject arbitrary SQL

The prebuilt CSV Tool Group SHALL accept only structured columns, filters, limits, cursors and measures; unrecognized SQL input SHALL return a stable invalid-input error without execution.
