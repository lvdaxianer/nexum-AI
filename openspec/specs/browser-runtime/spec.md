# browser-runtime Specification

## Purpose
为 Nexum 提供按 Workspace 和 Session 隔离的浏览器运行时，使 Agent 能够以统一协议观察页面、执行语义化交互、收集调试诊断并把截图和日志安全回传到 Runtime 与 ChatSurface。

## Requirements

### Requirement: Browser sessions SHALL be isolated and capability-aware

每个 Browser Session MUST 绑定 Workspace，并可选绑定 owner Session；Runtime MUST 只暴露当前选中 Backend 或 Adapter 实际支持的 Browser 能力。

#### Scenario: Session ownership is enforced
- **WHEN** Session B tries to observe or act on a Browser Session owned by Session A
- **THEN** the request fails with a stable ownership error
- **AND** the browser backend receives no action

#### Scenario: Backend capabilities are advertised
- **WHEN** a Runtime starts with a headless backend
- **THEN** its capability advertisement includes only supported browser operations
- **AND** the Runtime does not advertise headed-only controls

#### Scenario: Selected Adapter capabilities are advertised
- **WHEN** a Runtime starts with a configured Browser Adapter
- **THEN** its Browser Session capability advertisement is derived from that selected Adapter
- **AND** a capability unsupported by the selected Adapter is not presented as available

#### Scenario: Browser is optional
- **WHEN** a Runtime starts without an enabled Browser Adapter
- **THEN** no Browser Session is created and no Browser Tool is advertised
- **AND** existing non-Browser Agent behavior remains unchanged

### Requirement: Browser observations SHALL provide versioned semantic references

页面观察 MUST 返回 observation ID、revision、页面标识、可访问性树以及可用元素引用；元素动作 MUST 引用最近一次有效 observation。

#### Scenario: Agent acts on a current element reference
- **WHEN** an Agent obtains an observation and submits a click using one of its element references
- **THEN** the Runtime executes the semantic click and returns an action result

#### Scenario: Stale observation is rejected
- **WHEN** the page changes after an observation and the Agent submits an action using the old observation revision
- **THEN** the Runtime returns `browser_observation_stale`
- **AND** it does not perform the action

### Requirement: Browser actions SHALL support bounded semantic interaction

Runtime MUST support navigation, click, fill, key press, scroll, wait and screenshot actions through a vendor-neutral contract，并为每次动作返回稳定结果。

#### Scenario: Form interaction completes
- **WHEN** an Agent observes a page, fills a referenced input and waits for a visible success condition
- **THEN** the Runtime returns completed action results in order
- **AND** the next observation can be requested from the same Page

#### Scenario: Wait reaches its deadline
- **WHEN** a wait condition is not satisfied before its configured deadline
- **THEN** the Runtime returns a stable timeout result
- **AND** it releases the wait without leaving an unbounded operation running

#### Scenario: Wait deadline is already expired
- **WHEN** the calculated deadline remainder is less than or equal to zero
- **THEN** the Runtime returns the timeout result immediately
- **AND** it never schedules `setTimeout` with a negative delay

### Requirement: Browser inspection batching SHALL remain within configured work budgets

Runtime SHALL execute independent browser inspection items in ordered batches bounded by maximum items, actions, and elapsed time. It SHALL start with the smallest batch and SHALL NOT start another item after the current batch has exhausted its admission budget.

For admission purposes, an item's `actionCount` is charged once when that logical item is admitted. Retries are limited to that item and do not replay completed items or multiply the item's admission cost.

#### Scenario: Fast items can expand a batch
- **WHEN** the first inspection item completes well within the configured time budget and the item and action limits allow another item
- **THEN** Runtime SHALL admit the next item into the same batch up to the configured maximum

#### Scenario: Slow item closes the batch
- **WHEN** one item consumes the remaining time budget
- **THEN** Runtime SHALL finish that item, close the current batch, and defer remaining items to a later batch

### Requirement: Browser inspection batching SHALL preserve per-item outcomes

Runtime SHALL return an outcome for every submitted item, including status, elapsed time, attempt count, and a bounded error description when the item fails. A failed item SHALL NOT discard successful items or silently remove pending items.

#### Scenario: One item fails while others succeed
- **WHEN** an item fails after its allowed attempts and other items complete
- **THEN** the result SHALL report a partial outcome with the failed item and successful items separately

#### Scenario: Retry is limited to the failed item
- **WHEN** an item fails and retry budget remains
- **THEN** Runtime SHALL retry that item only and SHALL NOT replay already completed items

### Requirement: Browser inspection batching SHALL be capability-gated

The Application Browser Tool Runtime SHALL expose the independent inspection batch tool only when the selected Browser Adapter supports navigation and observation. Stateful actions SHALL remain available through the existing single-step tools and SHALL NOT be silently combined into a batch.

#### Scenario: Browser capability is not configured
- **WHEN** a Runtime is created without a Browser backend or without navigation and observation capabilities
- **THEN** the batch tool SHALL not appear in the model tool definitions

#### Scenario: Stateful action remains single-step
- **WHEN** a task requires clicking, filling, pressing, logging in, or using a page element reference
- **THEN** the model SHALL continue to use the existing single-step Browser Tool contract

### Requirement: Browser diagnostics SHALL be bounded and referential

Runtime MUST collect supported Console, Network, DOM, Accessibility Tree, Screenshot and Trace diagnostics；大内容 MUST 通过 Artifact reference 传递，不得直接膨胀事件或模型消息。

#### Scenario: Console error is captured
- **WHEN** a page emits a Console error during an active diagnostic capture
- **THEN** Runtime publishes a safe `browser.console.error` event
- **AND** the event does not contain credentials or arbitrary response bodies

#### Scenario: Debug bundle is created
- **WHEN** an Agent requests a screenshot and DOM capture
- **THEN** Runtime creates bounded Artifacts with media types and content references
- **AND** the event stream contains only the Artifact references and safe summaries

### Requirement: Browser permissions SHALL protect navigation and profile state

浏览器导航、下载、Cookie、Storage、外部域名和高风险调试操作 MUST 经过显式策略；Browser Profile 和页面状态 MUST 不得跨 Workspace 隐式共享。

#### Scenario: Unauthorized navigation is denied
- **WHEN** an Agent navigates to a domain excluded by the Browser policy
- **THEN** Runtime returns a stable permission failure
- **AND** the backend does not navigate

#### Scenario: Profiles remain isolated
- **WHEN** two Workspaces use Browser Sessions with different profiles
- **THEN** their cookies and local storage are not visible to each other

### Requirement: Headed and headless backends SHALL share behavior

有头和无头 Browser Backend MUST 实现相同的 Core Browser contract；差异 MUST 只体现在 Backend 能力和展示方式，不得改变页面动作与诊断事件语义。

#### Scenario: Headless automation uses the common contract
- **WHEN** a headless Backend runs navigation, observation, click and screenshot
- **THEN** it returns the same Protocol shapes as a headed Backend

#### Scenario: Headed debugging exposes live inspection
- **WHEN** a headed Backend is selected for a local Workspace
- **THEN** the user can inspect the active browser page while Agent actions continue through the same Browser Session

### Requirement: Browser lifecycle SHALL publish ordered runtime events

Runtime MUST publish Browser Session、Page、Observation、Action、Diagnostic 和 Artifact 生命周期事件，并保留 Workspace、Session、Task、Dispatch 和 trace correlation。

#### Scenario: Action events are observable
- **WHEN** an Agent performs a Browser action
- **THEN** the event stream contains ordered started and completed or failed events
- **AND** ChatSurface can render the action without reading backend-specific state

#### Scenario: Page failure is visible
- **WHEN** a page action fails because of a browser or upstream error
- **THEN** Runtime publishes a sanitized failure event and any available debug Artifact references
- **AND** it does not expose raw credentials or process internals

### Requirement: Agent integrations SHALL consume Browser through a generic tool boundary

Codex、Claude、DeepSeek 和外部 Agent MUST be able to invoke Browser tools through a generic Tool/CLI/MCP boundary；Core MUST NOT depend on a vendor-specific browser API。

#### Scenario: Two Agent vendors use one Browser contract
- **WHEN** Codex and Claude invoke snapshot and click for their own authorized Sessions
- **THEN** both calls use the same normalized Browser tool shapes
- **AND** neither integration needs to import Playwright or Chromium types

### Requirement: Browser Runtime SHALL initialize only the selected source

Browser Runtime SHALL initialize the explicitly selected Native Adapter or MCP-backed Adapter, and SHALL not connect or start any unselected Browser provider.

#### Scenario: Browser is not configured
- **WHEN** a Runtime starts without Browser selection
- **THEN** no Browser Adapter or Browser MCP resource is initialized
- **AND** no Browser Contract tool is advertised

#### Scenario: One Browser source is selected
- **WHEN** a Session selects one Browser source
- **THEN** only that source is initialized for the Session
- **AND** other registered Browser sources are not invoked

### Requirement: MCP-backed Browser Runtime SHALL use existing MCP lifecycle

An MCP-backed Browser Adapter SHALL use the selected MCP Server, scope and credential boundary from the existing MCP Runtime, and SHALL release only resources owned by the Browser binding.

#### Scenario: Session-scoped MCP Browser closes
- **WHEN** the owner Session is deleted
- **THEN** its Browser binding releases pages and Browser-owned state
- **AND** the existing Session-scoped MCP lifecycle removes its MCP registration according to MCP policy

#### Scenario: Browser binding closes
- **WHEN** the Browser Runtime closes while the MCP Server is still shared
- **THEN** it closes only Browser-owned resources
- **AND** it does not remove an unrelated Global MCP registration

### Requirement: Browser credentials SHALL remain reference-based

Browser selection and Adapter inputs SHALL contain credential references only; raw passwords, tokens, cookies and authorization headers SHALL not enter Browser tools, events or model-visible results.

#### Scenario: Adapter login uses a credential reference
- **WHEN** an authorized Session requests Browser login with `credentialRef`
- **THEN** the selected integration resolves the credential inside its boundary
- **AND** the model-visible request and result contain no credential value

#### Scenario: Raw credential input is rejected
- **WHEN** a Browser selection or tool input contains a password, Cookie or Authorization value
- **THEN** Runtime returns a stable validation error
- **AND** the selected backend or MCP Server receives no request
