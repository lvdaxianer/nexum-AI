# Spec Delta

## ADDED Requirements

### Requirement: Session Skill Tools SHALL take precedence over global Tools

When a Session Skill Tool and a global Tool expose the same model-visible name, the resolved catalog SHALL keep the Session Skill Tool definition and execution binding, while preserving global Tools with non-conflicting names.

#### Scenario: Session Tool shadows a global Tool
- **WHEN** Session A has a Skill Tool named `review` and the global catalog also has `review`
- **THEN** Session A's model catalog contains the Session Skill definition for `review`
- **AND** execution dispatches to the Session Skill binding

#### Scenario: Other Sessions remain isolated
- **WHEN** Session A shadows a global Tool with a private Skill Tool
- **THEN** Session B continues to receive the global Tool definition
- **AND** Session B cannot execute Session A's binding

### Requirement: Tool declarations SHALL be resolved from metadata before lazy loading

The Session Tool Runtime SHALL use persisted Skill metadata or activation declarations to determine requested Provider IDs and Tool names, and SHALL invoke a Provider loader only when the current Session catalog needs the corresponding Tool definition.

#### Scenario: Unselected global Skill
- **WHEN** a global Skill is only present in the metadata catalog and has not been selected or enabled
- **THEN** its Provider is not loaded
- **AND** its Tool definitions are absent from the Session Tool catalog

#### Scenario: Selected private Skill
- **WHEN** Session A activates a private Skill with Tool declarations
- **THEN** the Runtime resolves the declarations for Session A
- **AND** loads only the declared Providers needed for A's catalog

### Requirement: Forked Session Tools SHALL be rebuilt from safe metadata

Fork SHALL copy Session Tool binding metadata but SHALL rebuild executable bindings and Provider connections for the target Session when its catalog is next resolved.

#### Scenario: Fork does not share executable binding
- **WHEN** Session A has an active Provider binding and is forked to Session B
- **THEN** Session B receives declaration metadata for the copied Skill
- **AND** Provider execution objects and connections are not shared between A and B

#### Scenario: Provider failure after Fork
- **WHEN** a Provider cannot load for Session B
- **THEN** only B's Tool is unavailable
- **AND** Session A's active binding remains unchanged

