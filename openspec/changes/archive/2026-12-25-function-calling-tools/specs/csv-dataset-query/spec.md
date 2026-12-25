# Spec Delta

## Purpose

为 Session 附件中的 CSV 数据集提供不依赖完整上下文的 Schema、抽样、过滤、分页和聚合能力，使 Agent 能够分析 100 MiB 以内的 CSV 而无需读取完整文件。

## ADDED Requirements

### Requirement: CSV data sources SHALL expose bounded inspection

CSV data sources SHALL expose column names, inferred types, samples and bounded metadata without returning the complete dataset.

#### Scenario: Inspect a UTF-8 CSV
- **WHEN** the Agent calls `csv_inspect` for a ready CSV resource
- **THEN** the result contains columns, inferred types, bounded samples and source metadata

#### Scenario: Inspect an invalid CSV
- **WHEN** the CSV cannot be decoded or has inconsistent structure beyond the parser policy
- **THEN** the Tool returns a stable parse error and no partial dataset is treated as ready

### Requirement: CSV sampling SHALL be bounded

CSV sampling SHALL accept a row limit and maximum result size, and SHALL reject or clamp values beyond the configured bounds.

#### Scenario: Sample the first rows
- **WHEN** the Agent requests the first 20 rows of a ready CSV
- **THEN** the result contains at most 20 rows and source row metadata

#### Scenario: Sample exceeds the result limit
- **WHEN** the requested sample would exceed the Tool result byte limit
- **THEN** the result is truncated at a safe row boundary and reports the bounded result status

### Requirement: CSV queries SHALL support structured filters and column projection

CSV queries SHALL accept selected columns and validated structured predicates without allowing arbitrary filesystem paths or unbounded raw query execution.

#### Scenario: Filter and project rows
- **WHEN** the Agent queries selected columns with equality and numeric comparison predicates
- **THEN** the result contains only matching projected rows and source row metadata

#### Scenario: Reject an invalid column
- **WHEN** a query references a column that is not in the CSV schema
- **THEN** the Tool returns a stable validation error without scanning or mutating the resource

### Requirement: CSV pagination SHALL use bounded cursors

CSV page reads SHALL return at most the requested bounded row count and a cursor that can retrieve the next page without placing previous pages into the model context.

#### Scenario: Read the next page
- **WHEN** the Agent calls `csv_page` with a valid cursor and page size
- **THEN** the result contains only that page and a next cursor when more rows remain

#### Scenario: Use a foreign cursor
- **WHEN** a cursor belongs to another Session or CSV resource
- **THEN** the Tool rejects it with a stable validation error

### Requirement: CSV aggregation SHALL be bounded and deterministic

CSV aggregation SHALL support validated grouping and common numeric/count measures while bounding group count, execution time and result size.

#### Scenario: Aggregate by a column
- **WHEN** the Agent requests count and sum grouped by a valid column
- **THEN** the result contains deterministic groups, measures and source metadata within configured limits

#### Scenario: Aggregation exceeds a bound
- **WHEN** a scan exceeds the time, group-count or result-size limit
- **THEN** the Tool stops safely and returns a bounded failure or partial-result status defined by the protocol

### Requirement: CSV operations SHALL preserve Session and attachment isolation

CSV Tools SHALL access only the referenced ready resource owned by the current Session and SHALL never expose the server absolute path.

#### Scenario: Access the current Session CSV
- **WHEN** a Session calls a CSV Tool for its own ready attachment
- **THEN** the operation succeeds subject to query bounds and returns an attachment reference rather than a server path

#### Scenario: Access another Session CSV
- **WHEN** a Session calls a CSV Tool with an attachment owned by another Session
- **THEN** the operation is rejected without reading the foreign resource

### Requirement: CSV resources SHALL enforce the attachment size boundary

CSV resource creation SHALL accept files up to 100 MiB by default and SHALL reject larger files before allocating parser state or exposing the resource as ready.

#### Scenario: Accept a 100 MiB CSV
- **WHEN** a client uploads a CSV whose size is at or below 100 MiB and completes all chunks
- **THEN** the resource can become ready for CSV inspection and query

#### Scenario: Reject a larger CSV
- **WHEN** a client creates a CSV resource larger than 100 MiB under the default configuration
- **THEN** Runtime returns a stable size error and does not create a usable resource
