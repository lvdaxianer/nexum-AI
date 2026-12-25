# csv-dataset-query Specification

## Purpose

为 CSV 附件提供流式、有界、Session 隔离的结构化查询能力，避免将大型 CSV 完整放入模型上下文。

## Requirements

### Requirement: CSV SHALL expose bounded structured operations

CSV readers SHALL support schema inspection, sample rows, column projection, structured filters, cursor pagination and COUNT/SUM/AVG/MIN/MAX aggregation with row, byte, group and timeout limits.

#### Scenario: Bounded CSV inspection and query

- **WHEN** a Session invokes schema inspection, sampling, projection, filtering, pagination or aggregation for an attached CSV
- **THEN** the reader returns only the requested bounded result within configured row, byte, group and timeout limits
- **AND** it does not place the complete CSV in the model context

### Requirement: CSV cursors SHALL be scoped

Pagination cursors SHALL bind Session, attachment and query shape, and SHALL reject tampering, cross-resource reuse and cross-Session reuse.

#### Scenario: Cursor scope is enforced

- **WHEN** a caller changes a cursor, uses it with another attachment or presents it from another Session
- **THEN** the reader rejects the cursor with a stable invalid-input error

### Requirement: CSV results SHALL retain source metadata

Rows and aggregate results SHALL retain attachment source metadata without exposing server absolute paths or unbounded file content.

#### Scenario: Results cite the attachment safely

- **WHEN** a bounded CSV operation returns rows or aggregate values
- **THEN** each result retains attachment source metadata
- **AND** the result does not expose an absolute server path or unbounded file content

### Requirement: CSV tools SHALL reject arbitrary SQL

The prebuilt CSV Tool Group SHALL accept only structured columns, filters, limits, cursors and measures; unrecognized SQL input SHALL return a stable invalid-input error without execution.

#### Scenario: Arbitrary SQL is rejected

- **WHEN** a CSV Tool receives SQL text or an unrecognized query field
- **THEN** it returns the stable invalid-input error
- **AND** it does not execute the input
