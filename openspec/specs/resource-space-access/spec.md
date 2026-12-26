# resource-space-access Specification

## Purpose
为工具执行提供统一的双空间隔离模型，使工作文件和会话附件都只能通过受控资源标识访问，并让所有工作空间外访问在执行前进入可审计的用户授权流程。

## Requirements

### Requirement: Resource requests SHALL be classified into controlled spaces

Runtime SHALL classify every filesystem-capable request as `workspace`, `file-space`, or `external` before execution, and SHALL fail closed when the request cannot be classified.

#### Scenario: Access a workspace-relative file
- **WHEN** a tool requests `src/index.ts` under the Session workspace
- **THEN** the request is classified as `workspace`
- **AND** execution receives the canonical path inside that workspace

#### Scenario: Access a session attachment
- **WHEN** an attachment tool requests a ready resource by the current Session's `attachmentID`
- **THEN** the request is classified as `file-space`
- **AND** the tool cannot select a path belonging to another Session

#### Scenario: Reject an unclassifiable resource
- **WHEN** a tool request has neither a valid workspace path nor a Session-bound attachment reference
- **THEN** Runtime returns a stable access-denied result
- **AND** the underlying filesystem operation is not invoked

### Requirement: File-space resources SHALL be addressable without host paths

Runtime SHALL expose file-space resources through Session-scoped opaque identifiers and SHALL NOT require or return host filesystem paths as the resource contract.

#### Scenario: Read an uploaded file
- **WHEN** the model reads a ready attachment using `attachmentID` and a bounded range
- **THEN** Runtime returns content with attachment source metadata
- **AND** the result does not expose the server's absolute storage path

#### Scenario: Cross-Session attachment access
- **WHEN** a request uses an attachment identifier owned by another Session
- **THEN** Runtime returns not-found or access-denied with a stable error code
- **AND** no bytes from the other Session are returned

### Requirement: External resource access SHALL require explicit user consent

Runtime SHALL route every `external` request through the permission interaction and SHALL NOT allow Goal mode or a broad wildcard rule to silently approve it.

#### Scenario: Ask before reading an external path
- **WHEN** a tool attempts to read a path outside both controlled spaces
- **THEN** Runtime creates a pending permission request identifying external access
- **AND** the operation waits without reading the path

#### Scenario: Allow an external request once
- **WHEN** the user replies with an allow-once decision for a pending external request
- **THEN** Runtime executes only that request
- **AND** a later external request must pass through a new consent decision

#### Scenario: Deny an external request
- **WHEN** the user denies the pending external request
- **THEN** Runtime returns a stable permission-denied result
- **AND** no external process, read, write, or search operation is started

### Requirement: Space boundaries SHALL be enforced at the execution boundary

Runtime SHALL re-check the classified space immediately before invoking a Host or data-source adapter, so a tool cannot bypass the boundary by constructing a raw command or absolute path after permission evaluation.

#### Scenario: Shell command names an external path
- **WHEN** a Shell request's command or redirection targets a path outside both controlled spaces
- **THEN** the request is classified as `external` before process creation
- **AND** Goal mode does not bypass the external consent request

#### Scenario: Symlink escapes the workspace
- **WHEN** a workspace-relative path resolves through a symlink to an external target
- **THEN** Runtime rejects or reclassifies it as `external`
- **AND** the operation cannot read or modify the target without consent
