# Design

## Context

当前 `ToolRequest` 已统一进入 Core 权限 Broker，但它只携带 action、resource 和 risk；应用层 Host 仅在普通文件方法中校验工作目录，Shell 命令没有同等级的路径分类。附件资源已经按 Session 和 `attachmentID` 保存，但工具执行链尚未把“附件引用属于文件存储空间”作为统一语义传递。详见 `proposal.md` 及对应 Spec Delta。

## Goals / Non-Goals

**Goals:**

- 在 Core 保留与具体文件系统无关的资源空间抽象。
- 在 Application 提供默认分类器：工作空间路径归入 `workspace`，带会话附件引用的请求归入 `file-space`，无法安全落入前两者的请求归入 `external`。
- 在 Coding Loop 的权限评估前、工具执行前使用同一分类结果；外部请求必须可见地等待用户决定。
- 让已显式批准的精确外部资源可以复用 `allow_always`，但 Goal mode 和 `*`/模糊资源规则不能越过首次同意。
- 保持附件工具的宿主路径不可见，保持现有 Host 的工作空间包含校验和 100 MiB 附件限制。

**Non-Goals:**

- 本变更不提供操作系统级沙箱；Shell 仍需要容器、macOS sandbox 或进程级隔离才能抵抗所有宿主机攻击。
- 不改变浏览器截图、CSV/XLSX/PDF 解析器的业务能力，不把解析器自动注入模型上下文。
- 不允许通过“同意后复制到工作空间”隐式发生物化；物化仍是独立的、明确的操作。

## Decisions

### 1. Core 定义分类端口，Application 提供默认实现

在 Core 增加 `NexumResourceSpace` 与 `NexumResourceSpacePort.classify`，并在 `ToolRequest` 中携带 `space` 和 `requiresExplicitConsent`。Core 只消费分类结果，不直接读取文件系统、附件目录或环境变量。这样可以让 CLI、Server、测试 Host 注入不同的策略实现。

备选方案是把路径判断写进每一个 Tool；这会让内置工具、Function Calling Tool、插件和 Shell 逐渐产生不一致的门禁，因此不采用。

### 2. 外部权限使用现有 Permission Broker，但不可被 Goal mode 绕过

外部请求仍复用现有 pending permission、`allow_once`、`allow_always`、`deny` 和交互存储。Broker 对外部请求先尊重明确 deny；只有精确 resource 的已保存允许规则或本进程的精确 `allow_always` 可以复用，宽泛 wildcard 规则和 Goal mode 必须继续进入 pending 交互。待审批快照将 action 展示为 `external_directory`，让 UI 能直接显示门禁原因。

备选方案是新增独立 ExternalPermissionPort；这会产生第二套交互生命周期和恢复逻辑，无法保证 UI 只处理一个权限队列，因此不采用。

### 3. Shell 分类采用保守的路径候选扫描，并在执行前复核

Application 默认分类器检查 Shell 的 `cwd`、绝对路径、`~`、父目录、重定向目标、常见网络命令、环境变量和命令替换。明确落在 Session 工作空间内的候选路径归入 `workspace`；命中工作空间外路径或无法安全判断的动态路径归入 `external`。Coding Loop 在权限通过后再次调用分类器，防止权限评估期间请求被 Hook 改写后绕过门禁。

这不是 Shell 解析器或 OS 沙箱。它的目标是统一权限交互和阻止当前已知的绝对路径/下载目录回退；真正的强隔离仍由 Host/容器提供。

### 4. 文件存储空间只接受 opaque attachment reference

只要请求携带 `attachmentID`，默认分类为 `file-space`，权限和数据源端口继续使用 `sessionID + attachmentID` 绑定。返回结果只包含 attachment、内部 entry/locator 和范围，不返回物理目录。若缺少有效 Session 绑定，则在数据源端口拒绝，不回退按名称搜索宿主机。

### 5. 兼容策略

`resourceSpace` 作为 Coding Loop 可选端口；未注入时保持 Core 现有行为，便于既有纯 Core 测试和自定义 Runtime 逐步迁移。Application 默认创建并注入分类器，使正式运行时默认开启门禁。现有工作空间内的相对文件请求不新增交互。

## Risks / Trade-offs

- [风险] Shell 扫描不是完整语法树，可能漏掉动态生成的外部路径。→ 对变量、命令替换和无法安全解析的路径按 external 处理；生产环境仍建议使用 OS/container sandbox。
- [风险] 保守扫描会让部分合法命令多一次授权。→ 允许用户对精确资源选择 `allow_always`，并保留稳定的 pending 交互。
- [风险] 现有持久化权限记录没有 space 字段。→ 使用稳定的 `external_directory` action 和 reason 兼容旧记录；space 只作为 Core 内部分类信息，不要求数据迁移。
- [风险] 分类器与 Host 的 realpath 解析可能在符号链接和删除竞态下出现差异。→ Host 执行侧继续保留 realpath 包含校验；Core 分类只用于门禁，不替代最终 Host 校验。

## Migration Plan

1. 先增加 Core 类型、Broker 行为和失败测试，保持未注入分类器时兼容。
2. 增加 Application 默认分类器，并将其注入正式 Coding Loop。
3. 增加 Shell、附件和跨 Session 的回归测试；验证旧工作空间调用、Goal mode、精确 allow_always 和 wildcard 行为。
4. 若线上出现误报，可先通过 Host 沙箱或精确资源策略收敛；回滚只需停止 Application 注入分类器，Core API 保持向后兼容。
