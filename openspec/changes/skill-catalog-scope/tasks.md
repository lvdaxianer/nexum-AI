# Tasks

## 1. Core Skill catalog 与激活边界

- [x] 1.1 Core Skill Invocation：将 ready Global Skill 与当前 Session enabled 的 ready Session Skill metadata 组装为临时 catalog system message，同名 Session Skill 覆盖 Global Skill；移除 enabled binding 的自动完整激活；保留显式结构化 `@skill` 的完整指令、权限、事件和 Tool declaration 行为。任务边界：只修改 `packages/nexum-core/src/skill-invocation.ts` 及其相关 Core 测试，不修改 Protocol/Server API、Registry 存储和 Provider 实现；由主 agent 直接执行，因为改动集中在同一 Core 文件且委派会增加合并与审查成本。验证：先在 `packages/nexum-core/test/skill-invocation.test.ts` 写 RED，运行 `cd packages/nexum-core && bun test test/skill-invocation.test.ts` 确认旧自动注入断言失败；实现后同一命令通过，并覆盖 catalog 范围、未选 Skill 不读取 `SKILL.md`、显式激活和同名作用域。

## 2. 文档与回归验证

- [ ] 2.1 更新 `docs/capabilities/skills.zh-CN.md` 与对应英文能力文档，说明 Session Skill 只缩小描述候选范围、完整 `SKILL.md` 需要显式选择；同步检查现有 Session Skill 测试名称和断言不再表达自动完整注入。验证：文档中的行为与 OpenSpec delta 一致，并运行受影响 Core/Application 测试。
- [ ] 2.2 运行 `openspec validate skill-catalog-scope --strict`、受影响包测试和仓库根目录 `bun run check`；完成 plan-implementation consistency、code-review-spec、per-task audit 后记录证据。

## Workflow follow-up

- 任务完成后按 workflow 将 task branch 合并回 `develop`，验证 ancestry 和工作区状态。
- 完成最终审计后归档 `skill-catalog-scope` OpenSpec change，并验证 `develop` 包含归档结果。
