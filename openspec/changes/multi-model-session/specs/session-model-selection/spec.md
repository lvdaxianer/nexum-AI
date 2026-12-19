# Spec Delta

## Purpose

让同一 Session 能从 Runtime 全局模型池中选择必选的 LLM 和可选的多模态模型，并在切换、恢复、附件处理和页面回显中保持选择一致且可审计。

## ADDED Requirements

### Requirement: Runtime SHALL expose two selectable model pools
Runtime SHALL expose a non-empty `llm` model pool and an optional `multimodal` model pool. Each model SHALL have a stable model ID and safe capability metadata, and a model MAY appear in both pools when it satisfies both roles.

#### Scenario: Runtime starts with valid pools
- **WHEN** Runtime is instantiated with at least one LLM model and zero or more multimodal models
- **THEN** the model catalog exposes both role-specific pools without credentials

#### Scenario: Runtime rejects an empty LLM pool
- **WHEN** Runtime is instantiated without an LLM model
- **THEN** startup or readiness fails with a stable model-configuration error

### Requirement: Session SHALL persist a required LLM and optional multimodal selection
Session SHALL persist the last successful model selection as a required `llm` binding and an optional `multimodal` binding. Reading or reopening the Session SHALL return that selection and SHALL NOT replace it with the Runtime default.

#### Scenario: Session selection is restored
- **WHEN** a Session is reopened after the process restarts
- **THEN** the Session returns the last persisted LLM and multimodal selections

#### Scenario: A removed model remains visible as unavailable
- **WHEN** a persisted model is absent or unavailable in the current Runtime pool
- **THEN** the Session keeps the selected model identity, reports it as unavailable, and does not silently select another model

### Requirement: Model selection updates SHALL be atomic and idle-bound
The service SHALL accept a partial update for `llm` and/or `multimodal`, merge it with the current selection, validate the complete result, and persist it atomically. A running Session SHALL reject the update without changing either binding.

#### Scenario: Only one role is changed
- **WHEN** an idle Session updates only `multimodal`
- **THEN** the LLM binding remains unchanged and the new multimodal binding is persisted

#### Scenario: A running Session rejects a change
- **WHEN** a running Session requests a model update
- **THEN** the service returns a stable conflict and preserves the complete previous selection

### Requirement: Each Run SHALL freeze the selected model bindings
At the execution boundary, Runtime SHALL create a complete Run model snapshot from the Session selection. The Run and its Recovery SHALL use that snapshot even if the Session selection changes after the Run starts.

#### Scenario: The Session changes after Run admission
- **WHEN** a Run has started and the Session later selects another LLM
- **THEN** the active Run continues with its original LLM and multimodal snapshots

#### Scenario: Recovery resumes after restart
- **WHEN** a claimed Run is recovered after Runtime restart
- **THEN** Recovery resolves the persisted Run snapshot and does not choose the current Runtime default

### Requirement: Attachment routing SHALL use the selected model roles
For a request with attachments, Runtime SHALL use the selected multimodal model for attachment interpretation when available. If it is absent, Runtime SHALL pass attachments to the LLM only when the LLM supports the required input modality; otherwise it SHALL return `NEXUM_MULTIMODAL_UNSUPPORTED`.

#### Scenario: Selected multimodal model interprets an image
- **WHEN** the request contains an image and the Session has a capable multimodal binding
- **THEN** the multimodal model produces the attachment interpretation and the LLM produces the final response

#### Scenario: LLM handles an image directly
- **WHEN** the request contains an image, no multimodal binding exists, and the LLM supports image input
- **THEN** Runtime sends the image to the selected LLM without choosing another model

#### Scenario: No model supports the attachment
- **WHEN** the request contains an image and neither selected binding supports image input
- **THEN** Runtime rejects the request with `NEXUM_MULTIMODAL_UNSUPPORTED` and preserves Session history
