# Tasks

## 1. 子代理任务投影

- [x] 1.1 将直接子代理目录映射为看板任务快照。
- [x] 1.2 在真实 orchestration 计划缺失时启用子代理快照回退。
- [x] 1.3 覆盖运行中、已完成、活动文案和空目录场景。

## 2. 验证

- [x] 2.1 运行 ChatSurface 任务进度测试和类型检查；聚焦测试通过，类型检查受仓库已有缺失依赖阻断。
- [x] 2.2 运行仓库级 `bun run check`；lint 通过，typecheck 受 `@mdgate/doc`、`@playwright/test` 和 `vite-plugin-solid` 缺失阻断。
- [ ] 2.3 核对运行中子代理场景下任务看板入口可见且默认收起。
