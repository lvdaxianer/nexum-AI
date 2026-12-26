# attachment-resource Specification

## Purpose

为大文件和压缩包提供独立于 Prompt Base64 的可恢复附件资源，使 Runtime 能够安全保存、解析、分块并按需向模型提供文件上下文。

## Requirements

### Requirement: Attachment resources SHALL default to a 100 MiB per-file limit

Runtime SHALL reject a resource larger than the effective `maxFileBytes` limit, which defaults to 100 MiB and may be configured by the host. Batch admission SHALL enforce the separate effective `maxAttachments` and `maxBatchBytes` limits, defaulting to 10 files and 256 MiB, before resource creation.

#### Scenario: Reject a resource over the effective limit

- **WHEN** a caller creates a resource larger than the configured `maxFileBytes` limit
- **THEN** Runtime rejects it before allocating attachment storage

#### Scenario: Resource file uses the configured single-file limit

- **WHEN** a resource file is at or above the configured boundary
- **THEN** resource validation accepts exactly the boundary and rejects the first byte above it with a stable size error

#### Scenario: Reject a resource over the default limit

- **WHEN** a caller creates a resource larger than 100 MiB without a higher explicit policy
- **THEN** Runtime rejects it before allocating attachment storage

#### Scenario: Resource references use the configured batch limit

- **WHEN** ready resource references exceed the configured total
- **THEN** Prompt admission rejects the batch before execution and returns the configured limit in a stable error response

#### Scenario: Keep batch and resource limits separate

- **WHEN** a batch contains files whose combined size is over the configured `maxBatchBytes`
- **THEN** Runtime rejects the batch even when each individual file is below `maxFileBytes`

### Requirement: Attachment resources SHALL support resumable chunked upload

Runtime SHALL provide a Session-bound upload lifecycle that accepts ordered chunks, supports retrying failed chunks, verifies the completed content, and returns a stable attachment resource identifier.

#### Scenario: Upload a large file in chunks

- **WHEN** the client creates an upload and submits all chunks in order
- **THEN** Runtime stores the completed file outside the Prompt JSON body and returns a ready-to-parse attachment resource identifier

#### Scenario: Retry a failed chunk

- **WHEN** one chunk upload fails and the client retries that chunk
- **THEN** Runtime preserves already accepted chunks and completes the upload without requiring the client to resend the whole file

### Requirement: Attachment upload idempotency keys SHALL be bounded and ASCII-safe

附件资源上传 MUST 为每个文件生成确定性的 ASCII 幂等键，且键值长度 MUST 不超过 Runtime 接受的请求头上限；文件名包含中文或其他非 ASCII 字符时也不得导致上传在资源创建前失败。

#### Scenario: Upload an attachment with a long Chinese filename

- **WHEN** 用户上传文件名为 `西南油气孪生工具平台验证测试问题同步.xlsx` 的附件
- **THEN** 客户端发送的 `Idempotency-Key` 只包含 ASCII 字符、长度不超过 128 个字符，并且 Runtime 接受资源创建请求

#### Scenario: Retry the same attachment creation

- **WHEN** 同一会话使用相同文件名、大小和修改时间再次创建同一附件
- **THEN** 客户端生成相同的幂等键，使 Runtime 能够复用既有创建结果而不产生重复资源

### Requirement: Attachment resources SHALL be isolated from Project Workspace

Runtime SHALL store uploaded originals, extracted entries, parsed text, and indexes in a Session-scoped file-space unless the caller explicitly requests materialization into the Project Workspace. Attachment tools SHALL address these resources by `attachmentID`, not by a host filesystem path.

#### Scenario: Store an uploaded archive

- **WHEN** a client uploads an archive without requesting project import
- **THEN** Runtime stores it under the Session attachment workspace and does not create or overwrite a file in the Project Workspace

#### Scenario: Materialize an attachment explicitly

- **WHEN** an authorized caller requests import into the Project Workspace
- **THEN** Runtime validates the destination and copies only the selected safe content after the required permission boundary

#### Scenario: Prevent host-path fallback

- **WHEN** a model requests an attachment that is ready in file-space
- **THEN** the attachment resolver reads it by Session and `attachmentID`
- **AND** it does not search the host filesystem for a same-named file or return a host path

### Requirement: Attachment resources SHALL expose parse lifecycle states

Each resource SHALL expose stable states for uploading, parsing, ready, failed, cancelled, and expired; failures SHALL include caller-safe error information and SHALL not leave a resource falsely marked ready.

#### Scenario: Observe asynchronous parsing

- **WHEN** an uploaded archive is being extracted and indexed
- **THEN** the resource reports parsing progress or parsing state and the Prompt cannot use it as ready content

#### Scenario: Parse failure

- **WHEN** a parser rejects an encrypted archive or malformed document
- **THEN** the resource reports failed with a stable error and the original user Prompt remains retryable

### Requirement: Attachment resources SHALL provide bounded content retrieval

Runtime SHALL allow a Session to search and read only its own ready attachment resources; retrieval SHALL return bounded snippets with source metadata rather than unbounded full-file content. The retrieval contract SHALL not expose the physical file-space path.

#### Scenario: Search an indexed archive

- **WHEN** the model searches a ready archive for a configuration key
- **THEN** Runtime returns matching snippets with the inner path, line range, and attachment identifier

#### Scenario: Read an exact range

- **WHEN** the model requests a valid file and line range from a ready resource
- **THEN** Runtime returns only that bounded range with its source path and range metadata
- **AND** the source metadata identifies the attachment rather than the server's absolute path

#### Scenario: Reject a foreign attachment

- **WHEN** a Session requests a ready attachment belonging to another Session
- **THEN** Runtime returns a stable not-found or access-denied result
- **AND** no attachment content is returned

### Requirement: Attachment parsing SHALL protect resource and decompression boundaries

Runtime MUST reject path traversal, absolute paths, unsafe links, encrypted archives, excessive entry counts, oversized entries, excessive expanded totals, and nested archive recursion that exceeds the configured limits.

#### Scenario: Reject an archive bomb

- **WHEN** an archive expands beyond the configured decompressed byte limit
- **THEN** Runtime stops extraction, marks the resource failed, and does not expose partial content as ready

#### Scenario: Reject a traversal entry

- **WHEN** an archive contains `../` or an absolute entry path
- **THEN** Runtime rejects that entry or the archive according to the configured safety policy and never writes outside the attachment workspace

### Requirement: Full-file analysis SHALL use bounded batch processing

When the caller requests complete analysis of a resource, Runtime SHALL process its chunks in bounded batches and aggregate intermediate summaries instead of placing the complete resource in one model request.

#### Scenario: Analyze a large project archive

- **WHEN** the caller requests a complete analysis of a ready archive
- **THEN** Runtime produces batch summaries and a final aggregate result without exceeding the model context budget in any single request

### Requirement: CSV resources SHALL support bounded on-demand structured reads

Ready CSV resources SHALL expose schema inspection, bounded samples, structured column projection/filtering, cursor pagination and bounded COUNT/SUM/AVG/MIN/MAX aggregation through an abstract data source. The Runtime SHALL NOT require the full CSV to be placed in one model context.

#### Scenario: Query a large CSV on demand

- **WHEN** a caller queries a ready CSV with columns, filters and a page limit
- **THEN** Runtime streams bounded chunks, returns rows with source metadata, and returns a cursor only when another bounded page exists

#### Scenario: Reject arbitrary SQL

- **WHEN** a CSV Tool receives an unrecognized `sql` field
- **THEN** Runtime rejects the input with a stable invalid-input result and does not execute a database query
