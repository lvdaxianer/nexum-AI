# Design

## Context

发布构建由 `script/nexum-package.ts` 的 `publicEntries` 驱动：每个入口都会生成 bundled JavaScript、声明文件，并由发布 manifest 暴露为 `nexum-ai/<subpath>`。需求编排 Plugin 当前只作为 workspace 包源文件存在，入口依赖 `@nexum/application` 和 `@nexum/core`，因此必须复用现有的 bundle、声明重写和仓库外 consumer 验证链路。

## Goals / Non-Goals

**Goals:**

- 让 `nexum-ai/requirement-orchestration` 成为主包的稳定公开入口。
- 将运行时实现和 TypeScript 声明一起编译进发布 tarball。
- 验证仓库外 consumer 能导入该入口，且产物不泄漏 workspace 包名或源码路径。

**Non-Goals:**

- 不把需求编排 Plugin 自动注册到主 Runtime 根入口。
- 不改变 Plugin manifest、Loop Hook、模型调用或 Session 行为。
- 不把 `@nexum/builtin-plugins` 改造成独立公共 npm 包。

## Decisions

### 将入口加入统一 `publicEntries`

在现有发布入口表中加入 `./requirement-orchestration`，让构建、声明生成和 manifest 导出自动共享同一配置。这样比在 build、manifest 和 verifier 中分别手写入口更不容易出现漏配；独立发布 `@nexum/builtin-plugins` 则违反项目唯一公共 `nexum-ai` 包的发布边界。

### 继续使用现有 bundle 和声明重写流程

需求编排入口沿用其他 runtime entry 的 Bun bundle 流程，使 `@nexum/application` 和 `@nexum/core` 在发布 JavaScript 中被解析为主包内部代码。声明生成继续走现有 `tsc` 与 `rewriteDeclarations`，将 workspace 类型引用重写成 `nexum-ai/application`、`nexum-ai/core` 等主包 subpath。

### 在仓库外 consumer 验证中加入入口

发布验证新增该入口的 ESM import 和类型导入，并保留显式创建 Plugin Source 的最小用例，确保导出的不是空壳路径。验证仍使用 tarball 安装，不依赖当前 workspace 的 symlink。

## Risks / Trade-offs

- [Risk] 生成的声明仍可能残留 `@nexum/*` 引用 → [Mitigation] 复用现有声明重写，并让 `verify-nexum` 扫描所有发布声明和 JavaScript。
- [Risk] 发布 manifest 有入口但 tarball 缺少对应文件 → [Mitigation] 由 `publicEntries` 驱动构建，并在 verifier 中同时检查 JS、`.d.ts`、manifest 和仓库外 import。
- [Risk] 主包暴露入口后被误解为自动启用 Plugin → [Mitigation] 保持根入口不导出自动注册副作用，文档和 consumer 只调用显式工厂。

## Migration Plan

1. 更新统一发布入口和仓库外 consumer 验证。
2. 执行发布构建、tarball 打包、发布验证和受影响 package 检查。
3. 发布新版本后，外部用户改用 `nexum-ai/requirement-orchestration`；workspace 内部路径继续仅作为开发实现路径存在。
4. 如需回滚，从 `publicEntries` 移除该入口并发布修订版本；不会影响已有其他 subpath。
