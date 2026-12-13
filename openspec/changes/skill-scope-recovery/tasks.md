# Tasks

## 1. 作用域引用协议与精确解析

- [x] 1.1 完成 Protocol/Core/Server/ChatSurface 的可选 `namespace` 贯通、同 ID Global/Session 的精确解析、候选项作用域标识、旧引用兼容、Server 非法值校验，并核对 `packages/nexum-client` 直接 re-export Protocol 类型；通过 Core、Server、ChatSurface、Protocol、Client 的 focused test/typecheck 验证，且不伪造或手改生成文件。

## 2. 失效 Session Skill 的刷新与读取保护

- [ ] 2.1 完成 Registry owned 查询、Session reconcile 刷新和 Core `SKILL.md` 读取错误归一化；通过 Registry、Session runtime、Core 的 RED/GREEN 回归测试验证删除或损坏的 Session Skill 不阻断普通 Prompt，且不泄漏底层异常。
- [ ] 2.2 对两个任务的完整变更运行 `bun run check`，运行受影响包测试，执行 OpenSpec 严格校验，并完成代码审查、计划一致性审计和最终运行时回归检查。

## Workflow follow-up

- 完成每个任务的 per-task audit 后，将对应 OpenSpec checkbox 标记为完成并创建带完整正文和 footer 的原子提交。
- 每个任务提交后合并回 `develop`，通过 worktree closure gate 后再开始下一个任务。
- 所有任务完成并完成最终审计后归档 `skill-scope-recovery` OpenSpec change。
