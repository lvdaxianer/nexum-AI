# Proposal

## Why

需求编排 Plugin 已在 workspace 中实现，但当前 `nexum-ai` 的发布构建没有枚举它，导致仓库外安装主包后无法使用该能力。需要将它纳入唯一公共包的编译、声明和 consumer 验证链路，保持“随 `nexum-ai` 一起发布、显式注册”的使用方式。

## What Changes

- 将需求编排 Plugin 加入 `nexum-ai` 发布构建的公开 subpath 列表。
- 生成并发布 `nexum-ai/requirement-orchestration` 的 JavaScript 和 TypeScript 声明入口。
- 扩展仓库外 consumer、发布 manifest 和 tarball 验证，确保该入口可安装解析且不泄漏 workspace 引用或源码路径。
- 保持 Plugin 不在主包根入口自动注册；宿主仍通过 `createRequirementOrchestrationPluginSource()` 显式配置。

## Capabilities

### New Capabilities

### Modified Capabilities

- `package-publishing`: 唯一公共 `nexum-ai` 包必须把需求编排 Plugin 作为稳定 subpath 一起发布，并纳入完整发布验证。

## Impact

- 影响 `script/nexum-package.ts`、发布构建与验证脚本，以及 `nexum-ai` 的仓库外 consumer 验证样例。
- 不新增 npm workspace 包，不改变 Plugin Runtime 协议、自动激活策略或依赖方向。
- 发布产物将新增 `dist/requirement-orchestration.js` 和对应 `.d.ts`，并暴露 `nexum-ai/requirement-orchestration`。
