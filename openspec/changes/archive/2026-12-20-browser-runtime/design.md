# Design

## Context

当前 Runtime 已有 `EventSink`、Session/Task/Dispatch、Agent Registry、Agent Executor、Tool Runtime 和 Artifact 引用能力。Agent Adapter 负责把 Codex/Claude/DeepSeek 的上游事件归一化，但 Core 尚无浏览器资源、页面观察版本、语义元素引用或浏览器诊断边界。

本设计遵循现有依赖方向：Protocol 定义稳定数据契约，Core 只依赖 Protocol 和抽象 Port，Integration 承担 Playwright/CDP/Chromium 具体实现，Application 负责组合权限、事件和 Artifact，Server 只暴露实验性 HTTP 边界。

## Goals / Non-Goals

**Goals:**

- 使用同一套 Browser Protocol 支持 headed-local、headless-local，并为 CDP/remote 留出可实现边界。
- 通过 observation revision 和 element reference 实现 `snapshot → action → snapshot`，拒绝 stale action。
- 将 Console、Network、DOM、Accessibility Tree、Screenshot 和 Trace 作为受控诊断与 Artifact 输出。
- 将 Browser Session 按 Workspace/Session 隔离，并复用现有 Permission、EventSink、Artifact 和 Agent Tool Runtime。
- 让所有 Agent Adapter 通过通用 Tool/CLI/MCP 边界使用浏览器。

**Non-Goals:**

- Core 不实现浏览器引擎，不引入 Playwright 或 Chromium 依赖。
- 第一阶段不默认开放任意 JavaScript evaluation、跨域 Cookie 复制或下载到任意路径。
- 第一阶段不实现完整桌面 Computer Use；外部原生应用属于独立能力。
- 不把截图、DOM 或 Network body 直接塞进 Durable Event 和普通模型消息。

## Decisions

### 1. Browser 是 Runtime Resource，而不是 Agent Adapter 内部能力

Browser Session 由 Application/Core 创建并绑定 Workspace/Session。Codex、Claude 和 DeepSeek Adapter 只看到通用 Tool 定义或 CLI/MCP 边界。

选择原因：如果把浏览器写进 Codex Adapter，其他 Agent 需要重复实现；如果 Browser 属于 Runtime，则 Agent 选择和浏览器 Backend 可以独立演进。

备选方案：在每个 Provider Adapter 内部直接创建 Playwright。放弃原因是无法共享权限、Profile、事件、Artifact 和 ChatSurface 投影。

### 2. Observation 采用 revision + element reference

每次 observe 产生不可变 observation ID 和单调 revision。元素引用只在该 observation 上有效，action 必须携带 observation ID 和 element ref。页面导航、交互或重新渲染后，旧引用统一返回 `browser_observation_stale`。

选择原因：坐标点击无法审计且容易在页面变化后误操作；语义引用可以和 Accessibility Tree、可见文本及后续截图关联。

### 3. Headed/headless 共享 Core contract

Core 只调用 `BrowserPort`。Playwright Integration 根据 Backend 配置启动可见或无头 Chromium；两者都返回相同的 Observation、ActionResult、Diagnostic Event 和 Artifact shape。

选择原因：本地开发需要可见页面和 DevTools，CI/并行 Agent 需要 headless；不同模式不应产生两套业务语义。

### 4. 大内容使用 Artifact 引用

截图、HTML、Accessibility Tree、Console/Network dump 和 Trace 写入 Artifact Store；事件只携带 `artifactID`、`contentRef`、`mediaType`、digest 和有限摘要。

选择原因：避免 SSE/EventHub 和模型上下文被高频截图或响应体撑爆，同时保留 ChatSurface 的展开查看能力。

### 5. Browser action 默认走权限策略

Navigation、外部域名、下载、Cookie/Storage、Profile、Trace 和未来 evaluate 都经过 BrowserPermissionPolicy。默认策略拒绝未声明的高风险操作，且不扫描环境变量寻找凭证。

选择原因：浏览器天然携带登录态和外部副作用，必须与现有 Host/Permission 边界保持一致。

### 6. 第一阶段先提供 Playwright Adapter，再扩展 CDP/Remote

第一阶段实现本地 Playwright headed/headless，使用真实页面测试交互和诊断。CDP attach 与 headless remote 复用同一 `BrowserPort`，在后续任务中实现 transport/ownership 细节。

选择原因：Playwright 可以在本地建立确定性的测试闭环；直接先做远程 Browser 会同时引入连接、Profile、screencast 和断线恢复多个变量。

### 7. Browser Tool 复用 Session Tool Runtime

Browser 工具作为 Session-scoped Tool Provider 注入现有 Tool catalog；调用时由 BrowserController 校验 caller Session、Browser Session ownership 和当前 observation。外部 CLI/MCP 只作为同一个 Tool boundary 的 transport，不新增供应商专用协议。

## Risks / Trade-offs

- [Risk] headed Chromium 在 CI 没有显示环境 → [Mitigation] CI 默认 headless，headed 仅用于本地或显式启用的桌面测试。
- [Risk] 高频 Console/Network 事件造成事件风暴 → [Mitigation] 按 Session 限流、聚合和 Artifact 化，只发布有意义的摘要。
- [Risk] Browser Profile 含有用户 Cookie → [Mitigation] Profile 归属 Workspace，禁止跨 Workspace 复用，并在日志/事件中禁止凭证值。
- [Risk] 页面重渲染导致 Agent 使用旧引用 → [Mitigation] observation revision 强校验，所有 stale action 明确失败并要求重新 observe。
- [Risk] Playwright/Chromium 生命周期泄漏 → [Mitigation] Browser Session close、超时和 Runtime close 统一回收 Context/Page/Process，并增加泄漏测试。
- [Risk] 远程 Browser 与 Workspace 归属不一致 → [Mitigation] 远程 Backend 必须由拥有 Workspace 的 Runtime 创建，能力声明与实际 Backend 一致。

## Migration Plan

1. 先新增 Protocol/Core 契约，不改变现有 Agent Adapter 和默认 Tool catalog。
2. 在 Application 中以显式 Browser binding 启用 Playwright Browser；未配置 Browser 时保持现有行为。
3. 接入 Browser Tool Runtime 和 EventSink 后，逐步启用 ChatSurface Browser diagnostics 展示。
4. 验证 headed/headless 本地测试后，再加入 CDP attach 与远程 Browser capability。
5. 若 Browser Adapter 出现问题，移除 Browser binding 即可回退到无浏览器 Runtime；不影响已有 Session/Agent 执行。

## Open Questions

- Remote screencast 的帧编码与带宽策略不影响第一阶段 Protocol，可在 remote Backend 任务中确定。
- Design Mode 的 source map 解析可以在基础 Browser Runtime 稳定后加入，不阻塞语义交互和诊断闭环。
