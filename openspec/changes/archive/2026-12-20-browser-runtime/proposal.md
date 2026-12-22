# Proposal

## Why

Nexum 当前已经具备多 Agent 调度、厂商适配器、事件流和 Artifact 回传，但缺少浏览器作为 Runtime 资源的统一抽象。Agent 只能通过终端或供应商自带能力间接调试页面，无法可靠地获取页面状态、执行语义化动作、捕获 Console/Network 诊断并把结果展示给用户。

现在补充浏览器 Runtime，可以让 Codex、Claude、DeepSeek 和外部 Agent 复用同一套浏览器协议，而不把 Playwright、Chromium 或 CDP 细节泄漏到 Core。

## What Changes

- 新增厂商无关的 Browser Session、Page、Observation、Action、Diagnostic Event 和 Artifact Protocol。
- 新增 Core BrowserPort 与 BrowserController，负责页面生命周期、Workspace/Session 归属、Observation revision、stale element 拒绝、权限和事件发布。
- 新增 headed-local 与 headless-local 浏览器 Backend，并保持统一执行契约。
- 新增 Playwright Browser Adapter，实现导航、snapshot、语义化交互、截图、DOM、Accessibility Tree、Console 和基础 Network 诊断。
- 将 Browser 工具接入 Agent Tool Runtime，使不同 Agent Adapter 通过统一工具调用浏览器。
- 将浏览器动作、诊断结果和截图 Artifact 投影到 Runtime EventSink 与 ChatSurface。
- 为后续 CDP attach、headless remote、screencast 和 Design Mode 保留扩展边界。
- 不默认开放任意 JavaScript evaluation，不跨 Workspace 共享 Cookie、Storage 或 Browser Profile。

## Capabilities

### New Capabilities

- `browser-runtime`: 提供隔离的浏览器 Session/Page、snapshot-action-snapshot 交互、诊断事件、Artifact 和多 Backend 执行能力。

### Modified Capabilities

<!-- No existing requirement is changed in this first capability contract. Browser-to-ChatSurface projection is part of the new browser-runtime capability. -->

## Impact

- Protocol：新增 Browser Runtime 类型、能力和稳定错误码。
- Core：新增 BrowserPort、状态机、权限、Artifact 和事件投影模块。
- Integrations：新增 Playwright headed/headless Browser Adapter。
- Application/CLI：组合 BrowserPort，并为 Agent 暴露统一 Browser Tools。
- Server/Client：后续以 experimental API 暴露 Browser Session、Observation、Action 和 Artifact 引用。
- 运行时依赖：Playwright/Chromium 只进入 Integration 层，Core 和 Protocol 不依赖供应商浏览器实现。
