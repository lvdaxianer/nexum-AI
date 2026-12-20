# Spec Delta

## ADDED Requirements

### Requirement: Session history SHALL preserve ordered attachment summaries

canonical user messages and their public history representation MUST preserve every submitted attachment's order, filename, MIME, kind and parse status without exposing raw content.

#### Scenario: Replay a mixed attachment message

- **WHEN** a client loads history containing text, image and generic file attachments
- **THEN** the user message contains all summaries in their original order and does not contain Base64 or server filesystem paths

#### Scenario: Replay a legacy single-image message

- **WHEN** a client loads a message written with the legacy single-image shape
- **THEN** history exposes one equivalent image summary and the message remains renderable by existing clients

### Requirement: Session history SHALL expose indexed attachment content safely

服务 SHALL provide按消息索引和附件索引读取可展示的附件内容；不存在的消息、越界索引或不包含可展示内容的附件 MUST 返回稳定的资源错误。

#### Scenario: Load a historical image by index

- **WHEN** a client requests an existing image attachment by message and attachment index
- **THEN** the service returns only that attachment's name, MIME and content, without returning other attachments in the message

#### Scenario: Reject an invalid attachment index

- **WHEN** a client requests a missing message, negative index, or non-image attachment content through the media endpoint
- **THEN** the service returns a stable not-found or invalid-index error and does not expose unrelated message data
