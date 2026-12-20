# orchestration-runtime Specification

## Purpose
TBD - created by archiving change orchestration-runtime-bridge. Update Purpose after archive.

## Requirements

### Requirement: Plugin MUST hand off a typed orchestration plan

The Loop Hook protocol MUST allow a trusted Plugin to return a validated `OrchestrationPlan` in addition to explanatory runtime messages. Runtime execution MUST NOT parse delegation instructions back out of natural-language messages.

#### Scenario: Complex request produces an executable plan

- **WHEN** a trusted requirement-orchestration Plugin analyzes a request with independent domains
- **THEN** its hook result contains a plan with a stable plan ID, strategy, tasks, delegations, deliverables and acceptance criteria
- **AND** the runtime message MAY explain the same plan to the main model without being the execution source

#### Scenario: Simple request does not create a plan

- **WHEN** the Plugin returns `shouldDecompose=false`
- **THEN** the hook result contains no executable delegation plan
- **AND** the main Session remains eligible for direct execution

### Requirement: Runtime MUST validate the plan before execution

The Runtime MUST reject plans with duplicate IDs, missing task references, missing delegation dependencies, cycles, unsupported strategies, empty delegations or invalid parent execution identity before creating a child Session.

#### Scenario: Invalid dependency graph

- **WHEN** a plan contains a delegation dependency that does not exist or creates a cycle
- **THEN** Runtime returns a stable validation failure
- **AND** no child Session or workspace is created

### Requirement: SubAgent execution MUST be independent of model tool choice

Once a valid plan is accepted by the configured orchestration policy, Runtime MUST dispatch eligible delegations through the existing SubAgent Coordinator even if the main model does not call `subagent` or `subagent_fork`.

#### Scenario: Automatic dispatch from a valid plan

- **WHEN** a plan is accepted and a root delegation has no unfinished dependency
- **THEN** Runtime creates the child through the coordinator with an idempotency key
- **AND** the child receives its mission, scope, deliverables and acceptance criteria

### Requirement: Plan execution MUST be recoverable and observable

Runtime MUST persist plan and delegation lifecycle transitions and MUST resume unfinished delegations after restart without creating duplicates for an already accepted idempotency key.

#### Scenario: Restart after child creation

- **WHEN** Runtime restarts after a delegation is accepted but before its terminal result is recorded
- **THEN** recovery restores the plan and observes the existing child
- **AND** recovery does not create a second child for the same delegation

### Requirement: Workspaces MUST remain isolated and integration MUST be explicit

Git projects MUST create a dedicated worktree for each child delegation; non-Git projects MUST use an isolated directory. Child completion MUST enter a reviewable integration state and MUST NOT silently merge into the parent branch.

#### Scenario: Git child completes with code changes

- **WHEN** a child delegation completes in a Git project
- **THEN** its worktree and branch identity remain available for review
- **AND** integration is represented by an explicit lifecycle action or policy decision
