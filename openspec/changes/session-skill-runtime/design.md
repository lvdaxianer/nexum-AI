# Design

## Context

现有实现把 Skill 源和注册状态放在 Runtime 级 Registry，把 Session Skill 保存为指向 Registry Skill 的 binding；`SessionToolRuntime` 在 catalog 解析时加载 Provider，但当前同名 Tool 由全局 Tool 优先。Session Fork 只复制 Session 配置和 canonical history，不复制 Session Skill/Tool 状态。

本设计遵循现有模块依赖：Core 只定义端口和领域类型，Application 负责 Registry、Session Skill、Tool catalog 和 Fork 编排，Persistence adapters 保存安全 metadata/binding，Server/Protocol/Client 暴露控制面。Skill 内容仍以 `SKILL.md` 和相对文件为源，metadata index 只作为安全查询索引。

## Goals / Non-Goals

**Goals:**

- 用一个 Runtime 配置的 managed root 隔离全局 Skill 与每个 Session 的私有 Skill。
- 让列表、搜索和模型 Skill catalog 只查询 metadata，不扫描或读取未选中的 Skill 文件。
- 让全局/Session Skill 的添加、查询、更新、刷新、删除在 REST API、Runtime Tool、Session 创建和 Fork 中使用同一个 Application 服务。
- 保留 Skill declarations，只有当前 Session catalog 需要时才惰性加载 Provider。
- 让 Session Skill Tool 在 Tool 名称冲突时同时获得 catalog 和执行优先级。
- 让 Fork 复制 Session-owned Skill 状态，同时隔离源 Session 的文件、binding、Provider 和运行时状态。
- 在文件、SQLite 和 PostgreSQL Persistence 中保持可恢复、可幂等的状态转换。

**Non-Goals:**

- 不把 Skill 源文本、脚本、Provider 函数、连接或凭据持久化到 metadata。
- 不让模型通过普通 Skill Tool 绕过 `skill.manage`、`skill.use`、文件沙箱或路径校验。
- 不复制全局 Skill 源、事件历史、执行 claim、pending Permission、pending Question 或活动 Provider 到 Fork。
- 不在本次变更中引入远程 Skill 包仓库、网络下载协议或自动文件监控；refresh 和启动恢复仍是明确边界。

## Decisions

### 1. 一个 managed root，两个物理命名空间

Runtime 接受一个 `skillRoot`，目录布局固定为：

```text
<skillRoot>/
  .nexum/
    skills/
    sessions/
      <sessionID>/
        skills/
```

`<skillRoot>/.nexum/skills` 是全局受控目录，内置和注册的 Global Skill 都复制到这里，
由 Registry metadata 区分 `builtin` 与 `registered`；`<skillRoot>/.nexum/sessions/<sessionID>/skills`
通过路径表达 Session ownership，不把 `scope` 写进 `SKILL.md`。Metadata 仍保存
namespace/owner，避免查询时依赖字符串路径推断。

全局内置和注册 Skill 共用物理目录，来源类型由 metadata 区分；Session 使用独立目录，保证路径授权、Fork、Session 删除和跨 Session 读取都能在文件系统边界上被验证。配置 root 外的输入源在加入 Registry 时先校验，再复制到目标命名空间；后续 Session 管理不依赖任意外部路径。

### 2. Metadata index 是查询源，Skill 文件是内容源

扩展现有注册持久化能力，保存一条可查询的 Skill metadata：

```text
namespace/owner
skillID, name, description, version
managedPath
sourceKind
digest, status, diagnostics
files, toolDeclarations
registeredAt, updatedAt
```

`list`、catalog、Session 恢复和 UI/Tool 查询只读 index。添加、更新和 refresh 先在临时目录完成扫描、frontmatter 解析、相对路径校验、Tool declaration 规范化和 digest 计算，再原子替换源目录并提交 metadata。更新描述时，API 必须更新 Skill 的受管源 metadata，不能只改缓存字段后让下一次 refresh 静默覆盖；源和索引提交失败时恢复上一版本。

公共摘要不返回绝对路径；`managedPath` 只在受控 Application/Integration 边界内部使用。metadata store 不保存 `read` 函数或 Provider 对象。

### 3. 全局与 Session catalog 分层合并

`SkillCatalogResolver` 根据 `sessionID` 返回：

```text
ready global metadata
  + ready session-owned metadata for sessionID
```

Session namespace 中相同 ID 优先于 global namespace；其他 Session 的记录永远不可见。catalog 仅包含 ID、名称、描述、版本和可安全展示的声明摘要，不包含完整 `SKILL.md`。显式激活或 Session 自动启用时，Invocation 使用 metadata 定位源目录，再读取当前 Skill instructions。

### 4. declarations 与 Provider 生命周期分离

Skill refresh 时将 frontmatter 中的 `providerID/names` 保存到 metadata；Invocation 返回 declarations 和 digest，但不加载 Provider。`SessionToolRuntime.resolveCatalog` 只为当前 Session 已激活/绑定的 Skill 查找 declarations，并调用 `provider.load`。Provider binding、连接和执行函数只存在于进程内；Persistence 只保存 Skill/Provider/Tool 名称、digest、revision 和 status。

### 5. Session Tool 优先级在 catalog 和 execute 两处统一

Tool catalog 合并顺序为：

```text
global definitions
  → session Skill definitions 覆盖同名项
```

解析时用 Session Skill definition 覆盖全局同名 definition；执行时先按 `sessionID/toolName` 查 Session binding，再回退到全局 Tool。Session A 的覆盖不得修改 Session B 的 catalog，也不得删除全局定义。DIX-only 等显式 catalog 过滤仍优先于普通合并策略。

### 6. Session 创建、Fork 和删除复用 Application 服务

Core 的基础 `NexumSessionService` 继续只负责 Session 记录；Application 的 `createSession` 接受初始 private Skill IDs/源，并在 Session 记录建立后调用 Session Skill service 完成校验、复制、`skill.use` 和 binding。任一初始化失败都执行补偿删除，不返回部分成功。

Fork 流程为：创建目标 Session、复制 canonical history、复制源 Session Skill 目录到目标目录、复制 metadata/binding/Tool binding metadata、对目标 binding reconcile，并对新 Session 重新执行 `skill.use`。Provider 实例和 pending interaction 不复制。任一步失败都删除目标 Session、目标目录、metadata 和 bindings。

Session 删除通过同一清理边界删除 Session-owned Skill 目录、metadata、Skill binding 和 Session Tool binding；global namespace 不受影响。

### 7. API、Runtime Tool 和事件使用同一控制服务

全局与 Session CRUD 的 REST handler、`skill_registry`/Session Skill Runtime Tool、Session create 和 Fork 都调用 Application 层的 Skill management service。服务负责 namespace 校验、路径安全、幂等键、权限、事务/补偿和稳定错误映射；控制面只负责请求解析和响应。

Mutation 成功后发布包含 namespace、Skill ID、Session ID（如适用）、status、digest/revision 和 change type 的安全事件；失败只发布安全失败结果，不发布成功更新事件。

### 8. 兼容迁移

不再把项目目录作为 Runtime 的自动发现 root。宿主通过 `builtins: [{ name, path }]`
声明内置源，启动时复制到 `<skillRoot>/.nexum/skills`；外部注册和更新也复制到同一
目录，metadata 保存 `sourceKind`。Session Skill 复制到
`<skillRoot>/.nexum/sessions/<sessionID>/skills`。旧 API 的 global
list/register/refresh/unregister/remove 行为继续映射到 global namespace，新增 Session
CRUD 使用独立的 Session 路径。

## Risks / Trade-offs

- **[Risk]** 每个 Session 复制 Skill 包会增加磁盘占用。→ 复制时限制文件数量和大小；metadata、digest 和相对文件清单用于增量判断，暂不引入共享硬链接以保持跨 Session 物理隔离。
- **[Risk]** 源目录与 metadata 在异常中可能短暂不一致。→ 使用临时目录、原子 rename、版本化 metadata 写入和启动 reconcile；所有删除保留可恢复失败状态。
- **[Risk]** 全局 catalog 过大仍会稀释模型注意力。→ catalog 只传紧凑的 ID/name/description；Session Skill 放在前面；后续可在同一 catalog 接口增加预算或分组，不在本次引入向量检索。
- **[Risk]** 同名 Session Tool 覆盖全局 Tool 可能改变现有调用。→ catalog 和 execute 使用同一优先级函数，事件记录最终来源；增加跨 Session、同名冲突和回归测试。
- **[Risk]** Fork 重新执行 `skill.use` 可能导致用户感知到额外权限请求。→ 将 Fork 视为新 Session 的安全边界；在响应和事件中区分“binding copied”和“permission re-evaluated”。
- **[Risk]** 旧 binding 物化过程中源 Skill 可能已删除。→ 标记目标 binding 为 `unavailable`，保留稳定诊断，并确保 Fork/Session 请求不会读取其他 namespace。

## Migration Plan

1. 先发布兼容的 metadata schema 和 managed-root layout 读取能力，启动时安装 builtins 并重建 global metadata。
2. 发布 global CRUD 和 metadata-only catalog；旧 global API 继续工作并写入新 namespace。
3. 发布 Session-owned source/binding、Session 创建参数和 Session CRUD；旧 binding 在首次读取时执行物化迁移。
4. 切换 Session Tool catalog/execute 到 Session 优先，并保留 Provider lazy load。
5. 发布 Fork/Session 删除级联清理和相关事件，运行旧目录、重启、Fork、删除和失败恢复测试。
6. 回滚时停止写入新 Session namespace，保留旧 global metadata/registration；不删除已复制的 Session Skill 目录，使用迁移 reconcile 重新建立索引。

