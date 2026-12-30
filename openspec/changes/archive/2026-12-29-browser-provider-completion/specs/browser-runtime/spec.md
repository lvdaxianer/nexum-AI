# Spec Delta

## ADDED Requirements

### Requirement: Browser diagnostics SHALL be bounded and sanitized

Runtime SHALL expose supported Console and Network diagnostics as bounded metadata, and SHALL keep credentials, cookies, authorization headers and arbitrary response bodies out of model output, events and ordinary tool results.

#### Scenario: Console diagnostics are bounded
- **WHEN** an authorized Session requests Console messages with a limit
- **THEN** Runtime returns at most the configured maximum number of sanitized messages
- **AND** each message has a bounded text field and stable level/timestamp

#### Scenario: Network diagnostics hide sensitive data
- **WHEN** an authorized Session requests Network requests
- **THEN** Runtime returns URL, method, status, duration and failure metadata
- **AND** it does not return Cookie, Authorization, Set-Cookie or arbitrary request/response bodies

### Requirement: Browser requests SHALL use explicit security policy

Runtime SHALL authorize Browser-context requests before execution and SHALL enforce URL, method, timeout, body-size and response-size limits.

#### Scenario: Request permission is denied
- **WHEN** the Browser Permission Policy denies a request
- **THEN** Runtime returns `browser_request_denied`
- **AND** the selected Backend receives no request

#### Scenario: Response exceeds the configured limit
- **WHEN** a permitted request produces a response body over the configured limit
- **THEN** Runtime returns `browser_response_limit_exceeded`
- **AND** any retained body is available only through a bounded Artifact reference

### Requirement: Browser login SHALL use credential references

Runtime SHALL accept a credential reference for login and SHALL inject the secret only inside the configured Integration boundary; raw passwords, tokens and cookies SHALL NOT be accepted as Browser Tool input.

#### Scenario: Login uses a credential reference
- **WHEN** an authorized Session calls Browser login with `credentialRef`
- **THEN** the selected Adapter receives the reference through the credential boundary
- **AND** the model-visible input and result contain no secret value

#### Scenario: Profile state remains isolated
- **WHEN** two Workspaces use different Browser Profiles
- **THEN** cookies and storage from one Workspace are unavailable to the other
- **AND** profile cleanup only affects the requesting Workspace/Profile
