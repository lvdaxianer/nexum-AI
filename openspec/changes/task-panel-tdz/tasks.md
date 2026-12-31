# Tasks

## 1. 初始化顺序修复

- [x] 1.1 增加 `subagents`/`subagentActivity` 先于任务看板 memo 声明的回归测试，并确认旧代码失败。
- [x] 1.2 移动 signal 声明，确认响应式契约测试通过。

## 2. 验证

- [x] 2.1 运行任务看板和响应式契约测试，10 个测试全部通过。
- [x] 2.2 运行 lint；通过。
- [x] 2.3 运行类型检查；受仓库已有缺失依赖 `@mdgate/doc`、`@playwright/test`、`vite-plugin-solid` 阻断，未发现本次修改引入的类型错误。
