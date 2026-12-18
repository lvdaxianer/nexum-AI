# Proposal

## Why

Test Workbench 的 UI 可以通过 `VITE_NEXUM_API_URL` 连接到任意端口，但后端端口目前硬编码在 `src/dev.ts`，并且 UI 子进程继承外部环境变量后可能连接到另一套未配置 Plugin 的 Runtime。这样会让已经发布并接入的 Plugin 在当前工作台表现为“未加载”。

## What Changes

- 让 Test Workbench 从统一配置解析本地 API 端口，默认保持 `4097`。
- 使用同一端口启动 Nexum Server，并将对应 API 地址传给 Vite UI 子进程。
- 保留现有 `requirement-orchestration` Plugin Registry 和自动 Loop Plugin 配置。
- 增加配置解析与启动契约测试，防止 UI/API 端口再次漂移。
- 在环境变量模板中记录新的 Workbench API 端口配置。

## Capabilities

### New Capabilities

- `test-workbench-runtime`: Test Workbench SHALL use one configured local API endpoint for its backend Server and UI client.

### Modified Capabilities

- None.

## Impact

- 影响 `packages/nexum-test/src/dev.ts` 的 Server/UI 启动编排和相关测试。
- 影响仓库 `.env.example` 的 Workbench 配置说明。
- 不改变 Plugin Runtime、Protocol、Server API 或已发布包的公开契约。
