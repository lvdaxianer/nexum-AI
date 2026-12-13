# Skill 作用域与失效恢复设计

## 背景

当前结构化 Skill 引用只有 ID、名称和 mention 范围，没有表达 Skill 来源作用域。Core 将 Global 与 Session Skill 按 ID 合并，导致同名 Session Skill 覆盖 Global Skill；Session 目录被删除后，Registry 元数据和实际文件也可能短暂不一致，读取异常最终被 Coding Loop 映射成通用失败。

## 设计

### 作用域贯穿引用链路

在 Protocol/Core 的 `NexumSkillReference` 增加可选 `namespace`，取值为 `global` 或 `session`。ChatSurface 从 Skill 摘要复制该字段，Server 在请求边界校验并透传。带 namespace 的引用按 `(namespace, id)` 精确解析；没有 namespace 的旧请求继续使用当前 Session 优先的兼容行为。

建议列表不再按 ID 折叠两个作用域；同名 Global 和 Session 项都保留，并显示“全局”或“当前 Session”标签。管理面板仍按 Session 版本折叠，避免同一个绑定出现两个管理按钮。

### 两层失效保护

Application Registry 的 owned 查询重新扫描来源后，只返回 `ready` candidate；Session runtime 在有 binding 的 Prompt 前调用 `refreshFor`，使删除目录被清理、无效目录被标记为 invalid，并让 binding 变为 unavailable。Core 在最终读取 `SKILL.md` 时仍将竞态文件缺失统一为 `skill_not_ready`，不传播原始文件系统错误。

### 兼容与验证

这是向后兼容的 Protocol 扩展，不新增持久化字段。验证覆盖：同 ID Global/Session 的显式选择、Session 目录删除后的普通 Prompt、读取竞态、Server 非法 namespace、ChatSurface 发送的引用元数据，以及 Client 类型同步。仓库实际使用 `packages/nexum-client` 直接 re-export Protocol 类型，没有 `generate` 脚本，因此以该包的 typecheck/test 验证。

## 取舍

始终 Global 优先会破坏已有 Session Skill 语义；只在删除命令上绕过 Skill 激活则无法覆盖一般 Skill 引用。因此采用显式作用域 + 旧调用兼容 + Registry/Core 双层保护的组合。
