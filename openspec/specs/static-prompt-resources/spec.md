# static-prompt-resources Specification

## Purpose
为 Nexum 的模型上下文提供可独立审阅、可按需读取且可随发布包验证的静态提示词资源，确保不同运行场景使用明确、稳定的指令文本。

## Requirements

### Requirement: Static model prompts are independent resources

Nexum SHALL store each built-in static model instruction as its own text resource, including role, product, locale, attachment, session-title, agent-mode, step-limit, and continuation instructions.

#### Scenario: Inspect prompt resources

- **WHEN** a maintainer lists the prompt resource directories
- **THEN** each supported static model instruction has a distinct `.txt` file
- **AND** locale-specific instructions are stored separately for each supported locale

### Requirement: Runtime reads prompts on demand

Nexum SHALL read a static prompt resource when its corresponding model operation is used, trim surrounding whitespace, and preserve the loaded text without translation or rewriting.

#### Scenario: Load a locale policy

- **WHEN** a Session uses a supported locale
- **THEN** the model receives the exact text from that locale's prompt resource
- **AND** the language policy remains in the existing system-message position

#### Scenario: Load an operation prompt

- **WHEN** Nexum generates a Session title, interprets an attachment, enters Plan mode, reaches the step limit, or continues truncated output
- **THEN** the corresponding operation reads its own prompt resource at that point
- **AND** the existing model request shape and message ordering remain unchanged

### Requirement: Prompt resource failures have safe behavior

Nexum SHALL use a non-empty safe fallback when a required static prompt resource is missing, unreadable, or empty, and SHALL preserve dynamic values supplied by the operation.

#### Scenario: Missing resource

- **GIVEN** a static prompt resource cannot be read
- **WHEN** the corresponding model operation runs
- **THEN** Nexum uses its documented non-empty fallback
- **AND** the operation remains executable

#### Scenario: Dynamic operation prompt

- **GIVEN** Plan mode supplies a Session ID to its prompt template
- **WHEN** the prompt is loaded
- **THEN** the resulting model instruction contains the current Session ID
- **AND** no unrelated placeholder remains unresolved

### Requirement: Published resources match source resources

The Nexum release build SHALL copy every static prompt resource into the published `dist` tree and SHALL fail verification when a resource is missing or differs from its source.

#### Scenario: Build release resources

- **WHEN** the release build completes
- **THEN** every source prompt `.txt` has a corresponding published resource
- **AND** the published content is byte-for-byte equal to the source content

#### Scenario: Detect resource drift

- **WHEN** a published prompt resource is missing or differs from its source
- **THEN** the release verifier exits non-zero and identifies the affected resource
