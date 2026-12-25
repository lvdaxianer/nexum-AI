# function-calling-tools Specification

## Purpose

提供与 Agent 实现、模型供应商、UI 和传输解耦的协议化 Function Calling Tool、Tool Group、Registry 与抽象 capability Port。

## Requirements

### Requirement: Tool contracts SHALL be protocol serializable

Tool definitions, Groups, Invocations, Results, stable errors and source citations SHALL contain only protocol-serializable values.

### Requirement: Registry SHALL be explicit and composable

Registry SHALL start empty, accept one Tool or one Tool Group in explicit registration order, reject duplicate identifiers, enforce Session scope and expose only registered definitions.

### Requirement: Built-in groups SHALL declare safety

Read-only groups SHALL contain only readonly Tools. Write and execute groups SHALL declare required capabilities and SHALL return a stable configuration error when their Port or authorization is unavailable.

### Requirement: Tools SHALL use abstract capability Ports

Prebuilt attachment, dataset, document, workspace, Git, Browser, Web, Shell and Orchestration Tools SHALL not directly access concrete storage, network, UI or Agent implementations.

### Requirement: Package imports SHALL not inject tools

Importing or installing a Function Calling module SHALL not mutate any Runtime catalog; only explicit host registration may expose a Tool to a Session.
