# headless-skill-registry Specification

## Purpose
定义 Nexum Skill 来源的发现、注册、持久化、校验、冲突处理和安全取消注册边界，确保运行时只读取经过授权且可安全验证的本地 Skill 目录。

## Requirements

### Requirement: Discover complete directory skills

The registry SHALL discover a directory Skill only when it contains a valid `SKILL.md`, parse its declared metadata and normalized Session Tool declarations, retain the complete relative file manifest, and expose a stable content digest without exposing the host absolute path. The digest SHALL change when the Skill's Tool Provider or Tool name declarations change. Public summaries returned by `list()` and `get()` SHALL retain those normalized declarations.

#### Scenario: Register declared Session Tools

- **GIVEN** `SKILL.md` frontmatter declares two Provider groups with multiple Tool names
- **WHEN** the registry refreshes and a caller invokes `list()` or `get()`
- **THEN** the safe Skill summary exposes the same normalized Provider IDs and Tool names
- **AND** the declaration is available to Session Tool reconciliation

#### Scenario: Register metric-view lifecycle

- **GIVEN** a configured Skill root contains `metric-view-lifecycle/SKILL.md`, `references/`, `scripts/`, and `evals/`
- **WHEN** the registry refreshes
- **THEN** the result contains the Skill ID, name, description, version, digest, and all accepted relative files
- **AND** the Skill is available to the Session resolver

#### Scenario: Tool declaration changes the digest

- **GIVEN** a ready Skill declares `dx_create_dip`
- **WHEN** its frontmatter changes to declare `dx_validate_dip`
- **THEN** the refreshed Skill has a different digest
- **AND** a restored Session can detect that its persisted Tool binding is stale

#### Scenario: Reject incomplete package

- **GIVEN** a candidate directory has no `SKILL.md`, invalid frontmatter, or an unsafe relative file
- **WHEN** the registry refreshes
- **THEN** the candidate is excluded with a stable validation code
- **AND** no partial Skill is activatable

#### Scenario: Reject invalid Tool declaration

- **GIVEN** `SKILL.md` declares an empty Provider ID, duplicate names, or a non-array name list
- **WHEN** the registry refreshes
- **THEN** the candidate is excluded with a stable Tool declaration validation code
- **AND** no partial Tool binding is activated

### Requirement: Enforce configured roots and duplicate policy

The registry SHALL accept Skill sources discovered from configured local Skill roots or explicitly registered local Skill directories, reject path traversal and symlink escape, and report duplicate Skill IDs as conflicts instead of silently choosing one.

#### Scenario: Unregistered address is not read

- **GIVEN** a local Skill directory is outside configured roots and has not been registered
- **WHEN** a refresh or activation request references its address or ID
- **THEN** the registry does not read the directory as an available Skill
- **AND** the caller receives a stable not-found or not-registered diagnostic

#### Scenario: Registered address is validated safely

- **GIVEN** a registration request points to a local directory
- **WHEN** the address is validated
- **THEN** the registry reads only ordinary files under that directory
- **AND** path traversal and symlink escape are rejected before activation

#### Scenario: Path escape is rejected

- **GIVEN** a registration request contains path traversal or resolves through a symlink outside the registered Skill directory
- **WHEN** the request is validated
- **THEN** the server returns a caller-safe path error with a trace ID
- **AND** no file outside the registered directory is read

#### Scenario: Duplicate ID is visible

- **GIVEN** two configured or registered addresses expose the same Skill ID
- **WHEN** the registry refreshes
- **THEN** the Skill status is `conflict`
- **AND** the Session resolver refuses activation until one registration is removed or explicitly resolved

### Requirement: Discover configured Skill roots during service startup

The registry SHALL discover every valid direct-child Skill directory under each configured local Skill root during initial service startup, expose those Skills as built-in sources, and persist only enough source metadata to restore their origin without converting them into externally registered sources.

#### Scenario: Start with multiple built-in Skills

- **GIVEN** a configured Skill root contains ten valid direct-child Skill directories
- **WHEN** the service starts with no persisted Skill registrations
- **THEN** all ten Skills appear in the registry with safe summaries and validation status marked as built-in
- **AND** restarting the service restores their configured-root origin

#### Scenario: Start after a prior discovery

- **GIVEN** the registry has discovered built-in Skills during an earlier startup
- **WHEN** the service starts again with the same configured root
- **THEN** the root is scanned again and unchanged valid Skills remain available
- **AND** a built-in Skill is not treated as an externally registered address

#### Scenario: Add a directory after startup

- **GIVEN** a new Skill directory is added under a configured root after the service has started
- **WHEN** no explicit registration request is sent for the new address
- **THEN** the new Skill is not required to appear in the current registry
- **AND** the owning product can make it available by calling the existing address-based register operation

### Requirement: Provide safe validation metadata

The registry SHALL report validation status, version, digest, file count, and diagnostics without returning credentials, environment values, absolute paths, or raw command output.

#### Scenario: Secret-shaped diagnostics are redacted

- **GIVEN** a local validation emits a credential-shaped value
- **WHEN** validation results are returned
- **THEN** the result contains only redacted diagnostics and status fields
- **AND** the credential-shaped value is absent from HTTP response, event stream, and page state

### Requirement: Persist registered Skill sources

The registry SHALL persist each registered source address and its safe validation metadata in the Nexum data directory, restore those registrations on startup, and refresh them without requiring the original registration request again.

#### Scenario: Registration survives restart

- **GIVEN** a valid local Skill directory is registered
- **WHEN** Nexum stops and starts with the same data directory
- **THEN** the registration source is restored
- **AND** the registry refreshes it into the same ready Skill when the source is unchanged

#### Scenario: One broken source does not block others

- **GIVEN** persisted registrations contain one valid source and one moved or invalid source
- **WHEN** Nexum restores and refreshes the registry
- **THEN** the valid source remains available
- **AND** the broken source is reported as invalid with a safe diagnostic

### Requirement: Unregister without deleting the Skill source

The registry SHALL remove an externally registered source from Nexum registration and derived registry state without deleting, modifying, or moving any file in the source directory, and SHALL reject unregister requests for built-in sources.

#### Scenario: User unregisters a Skill

- **GIVEN** a Skill was explicitly registered from a local directory outside configured roots
- **WHEN** the registration is removed
- **THEN** the Skill no longer appears in the available registry
- **AND** the source directory and its files remain unchanged and readable

#### Scenario: User attempts to unregister a built-in Skill

- **GIVEN** a Skill was discovered under a configured Skill root
- **WHEN** the caller requests unregister by Skill ID
- **THEN** the registry rejects the operation with a stable built-in-source conflict
- **AND** the root directory and its files remain unchanged

#### Scenario: Re-register after unregister

- **GIVEN** an external Skill source was unregistered but still exists
- **WHEN** the same address is registered again
- **THEN** the registry validates it as a new registration
- **AND** the resulting Skill can be activated when ready

### Requirement: Identify Skill source ownership in safe summaries

The registry SHALL expose whether a Skill is built-in or externally registered in its safe summary without exposing host absolute paths or secrets.

#### Scenario: List mixed Skill sources

- **GIVEN** the registry contains one configured-root Skill and one explicitly registered Skill
- **WHEN** a caller lists Skills
- **THEN** each summary identifies its source ownership
- **AND** no summary exposes the source directory path

### Requirement: Delete built-in Skill sources safely

The registry SHALL provide a separate destructive operation for deleting a built-in Skill directory, restricted to a configured root's direct child and never applicable to an external source. If the target controlled directory is already absent, the operation SHALL treat the source as already deleted, remove the stale registration, and complete successfully. Filesystem errors for an existing target SHALL remain failures and SHALL preserve the registration.

#### Scenario: Delete a built-in Skill

- **GIVEN** a Skill was discovered under a configured root and the target is a real direct-child directory
- **WHEN** the caller requests source deletion
- **THEN** the Skill directory and its files are deleted
- **AND** the Skill no longer appears in the available registry

#### Scenario: Clean up an already-missing built-in Skill

- **GIVEN** a built-in Skill registration exists but its controlled direct-child directory has already been removed
- **WHEN** the caller requests source deletion
- **THEN** the operation succeeds idempotently
- **AND** the stale registration and derived metadata are removed
- **AND** the Skill no longer appears in the available registry

#### Scenario: Preserve registration after a real deletion failure

- **GIVEN** a built-in Skill target exists as a real direct-child directory but recursive deletion fails
- **WHEN** the caller requests source deletion
- **THEN** the operation returns a stable source-remove-failed error
- **AND** the registration remains available for retry

#### Scenario: Reject deletion outside a configured root

- **GIVEN** a Skill was explicitly registered outside configured roots
- **WHEN** the caller requests source deletion
- **THEN** the registry returns a stable source-not-removable error
- **AND** the external directory remains unchanged

#### Scenario: Reject deletion of a root or symlink

- **GIVEN** the target is a configured root itself or a symbolic-link Skill path
- **WHEN** the caller requests source deletion
- **THEN** the registry rejects the operation with a safe path error
- **AND** no file or directory is deleted

### Requirement: Registry SHALL hide invalid owned Skill packages

Owned Session Skill queries SHALL return only ready, readable packages. A missing or invalid managed source SHALL be excluded from package lookup without exposing a raw filesystem exception.

#### Scenario: Removed Session Skill directory is not readable

- **GIVEN** Session A 的注册 Skill 元数据仍存在，但受控目录已被删除
- **WHEN** Registry 查询该 Session Skill
- **THEN** 查询结果不包含可读取的 Skill 包
- **AND** 查询不会抛出原始文件系统异常

#### Scenario: Invalid refreshed source remains isolated

- **GIVEN** Session A 有一个失效 Skill，Global 仍有其他 ready Skill
- **WHEN** Registry 刷新 Session A 的来源
- **THEN** 失效 Skill 被排除或标记为不可用
- **AND** 其他 Global Skill 继续可查询和激活

### Requirement: Skill SHALL expose a verifiable capability manifest

每个可注册 Skill SHALL 暴露稳定 ID、版本、来源、digest、能力类型和声明权限；缺失关键 manifest 字段的 Skill SHALL 不能进入 ready 状态。

#### Scenario: Register a valid Skill manifest
- **WHEN** 调用方注册包含完整来源和 digest 的 Skill
- **THEN** Registry 返回 manifest 摘要并保留声明权限
- **AND** Session 可以按该 digest 绑定 Skill

### Requirement: Skill trust SHALL be distinct from permission

Registry SHALL 为 Skill 暴露 builtin、verified、local、unknown 或 blocked 等 trust 状态；trust 判断不得替代 Permission Broker 的工具授权。

#### Scenario: Unknown Skill requires explicit activation
- **WHEN** unknown Skill 请求被 Session 激活
- **THEN** Runtime 展示来源、digest 和声明权限
- **AND** 未通过激活策略前不得向模型提供该 Skill

### Requirement: Session SHALL pin the activated Skill version

Session Skill binding SHALL 固定 skill ID 和 digest；检测到来源内容变化时 SHALL 标记 binding 需要重新审核。

#### Scenario: Skill digest changes
- **WHEN** 已绑定 Skill 的 digest 与当前来源不一致
- **THEN** Session 将该 Skill 标记为 unavailable 或 review-required
- **AND** 不静默继续使用新内容
