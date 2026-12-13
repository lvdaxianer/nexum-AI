# Proposal

## Why

当 Global Skill 与当前 Session 的 Skill 使用相同 ID 时，结构化 `@Skill` 引用没有携带作用域，解析器会让 Session 副本覆盖 Global Skill。Session 副本被外部删除后，注册表仍可能暴露过期元数据并在读取 `SKILL.md` 时抛出未归一化异常，导致一次本应可恢复的 Skill 问题把整个 Coding Loop 标记为失败。

## What Changes

- 为结构化 Skill 引用增加可选的 `global` / `session` 作用域，并让 ChatSurface 保留用户实际选择的作用域。
- 让显式 Skill 引用按作用域精确解析；未提供作用域的旧客户端继续使用兼容解析规则。
- 让 Registry 不再返回缺少有效 `SKILL.md` 的 Session Skill 包，并在 Session 请求前刷新和清理失效 Session 元数据。
- 将 Skill 文件在解析与读取之间失效的情况转换为稳定的 Skill 错误，避免暴露原始文件系统异常或产生通用 Coding Loop 失败。
- 增加同名 Global/Session Skill、失效 Session Skill、引用校验和公共协议的回归测试，并重新生成 Client 类型。

## Capabilities

### New Capabilities

### Modified Capabilities

- `headless-skill-invocation`: 显式 Skill 引用必须遵循其声明的作用域，失效 Skill 必须以稳定诊断结束。
- `headless-skill-registry`: Registry 不能把缺少主说明文件的过期 Session Skill 暴露为可读取包。
- `session-skill-binding`: Session 请求前必须刷新失效绑定，使删除或损坏的 Session Skill 变为 unavailable 而不阻断请求。
- `chat-surface`: Skill 建议必须保留同名 Global/Session 项，并向用户显示作用域以便选择正确的 Skill。

## Impact

- Protocol、Server、Client 类型和 Prompt admission 校验会增加 Skill 作用域字段；本仓库的 `packages/nexum-client` 直接 re-export Protocol 类型，没有生成脚本，因此通过该包的 typecheck/test 验证。
- Core Skill invocation、Application Skill Registry 和 Session Skill runtime 会调整解析、刷新和错误归一化逻辑。
- ChatSurface 的 Skill 选择和发送结构会携带作用域；相关 Core、Application、ChatSurface、Server 测试需要更新。
- 不改变 Skill 源目录本身，不删除 Global Skill，也不改变普通文本 `@skill` 不自动激活的语义。
