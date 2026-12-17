# Tasks

## 1. 主包发布入口

- [x] 1.1 将需求编排入口加入统一发布入口表，并扩展仓库外 consumer 的运行时与类型验证；先以失败断言证明 `nexum-ai/requirement-orchestration` 尚未配置，再实现最小发布配置并验证相关测试通过

## 2. 发布产物验收

- [x] 2.1 执行发布构建、tarball 打包和发布验证，确认新增 JavaScript、`.d.ts`、manifest subpath 及显式 Plugin 工厂导入均通过，并确认无 `@nexum/*` 泄漏；验证命令必须从受影响包或发布脚本入口执行

## 3. 公开使用文档

- [x] 3.1 将官方需求编排 Plugin 的公开导入示例统一为 `nexum-ai/requirement-orchestration`，并保留 workspace 源码位置与独立 Plugin 注册说明；通过文档校验和全量搜索确认不再把 workspace 包写成外部安装入口

## Workflow follow-up

- 完成 code review、专项审计和 OpenSpec 校验后归档本 change。
- 将任务分支以 `--no-ff` 合并回 `develop`，验证 ancestry 和集成分支最终状态。
