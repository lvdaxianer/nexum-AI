# Tasks

## 1. 默认提示词资源和加载边界

- [x] 1.1 新增通用型 Agent 默认提示词 `.txt` 资源、Core 加载函数和安全兜底，并通过 Core 聚焦测试验证资源内容被读取、首尾空白被清理以及资源异常时返回非空兜底
- [x] 1.2 将内存、文件、SQLite 和 PostgreSQL 角色提示词 Store 的默认读取与重置接入统一加载函数，并通过各适配器现有测试验证自定义值持久化、重启恢复和重置行为不回归

## 2. 发布资源和模型注入验证

- [x] 2.1 更新发布构建脚本复制默认提示词文本资源，并通过构建产物检查验证 `dist/default-role-prompt.txt` 存在且内容与源码资源一致
- [x] 2.2 运行 Core、Persistence、SQLite、PostgreSQL（可用时）聚焦测试和相关类型检查，验证每次模型调用仍注入资源解析后的默认提示词且不写入 Session 历史

## Workflow follow-up

- 完成 code-review-spec、计划一致性审计、项目卫生与密钥检查后提交任务。
- 将任务分支合并回 `develop`，验证 ancestry 后清理任务 worktree。
- 完成最终审计并归档 OpenSpec change。
