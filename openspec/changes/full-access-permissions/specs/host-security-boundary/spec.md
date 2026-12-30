# Spec Delta

## MODIFIED Requirements

### Requirement: Host requests expose normalized risk

Nexum SHALL derive a stable action, normalized resource, risk classification, and resource-space classification for every built-in Host request before permission evaluation. Requests classified as `external` SHALL require explicit consent in normal permission modes; the explicit full-access marker may bypass Permission Broker consent, while operating-system and Host/Sandbox execution boundaries remain enforced.

#### Scenario: Normalize a file request

- **WHEN** a read or write request contains surrounding whitespace or Windows separators
- **THEN** the permission-facing resource uses the normalized representation
- **AND** the Host receives the original value needed for execution

#### Scenario: Classify network and credential-bearing Shell input

- **WHEN** a Shell command contains a network client, redirect, nested shell, or credential-bearing argument
- **THEN** the request is classified as high risk
- **AND** a normal-mode broad allow rule cannot silently bypass the normal approval boundary

#### Scenario: Classify a Shell external path

- **WHEN** a Shell command reads, writes, searches, changes directory to, or redirects to a path outside the workspace and Session file-space
- **THEN** the request is classified as `external` before execution
- **AND** normal permission modes require explicit consent
- **AND** the full-access marker may allow Permission Broker evaluation to continue without a user prompt
