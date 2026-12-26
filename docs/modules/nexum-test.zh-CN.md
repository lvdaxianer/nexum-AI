# `@nexum/test`

[English](nexum-test.md) · 简体中文 · [日本語](nexum-test.ja-JP.md) · [한국어](nexum-test.ko-KR.md) · [Español](nexum-test.es.md) · [Português (Brasil)](nexum-test.pt-BR.md) · [繁體中文](nexum-test.zh-TW.md)

状态：现状基线

权威来源：[`packages/nexum-test/README.md`](../../packages/nexum-test/README.md)、[`packages/nexum-test/src/dev.ts`](../../packages/nexum-test/src/dev.ts)

最后核对：2026-11-24

## 职责

`@nexum/test` 是 Nexum 的内部跨层验证包和完整 Test Workbench。它不是生产 Runtime，也不是公共 UI 包；左侧导航、Session、模型、Skill、权限和 MCP 管理都在这里，右侧聊天区通过 `import { ChatSurface } from "nexum-ai/chat-surface"` 引入。

外部项目只应安装 `nexum-ai` 并导入 `nexum-ai/chat-surface`，完整工作台不再发布为 `nexum-ai/surfaces`。

## Workbench 接入

开发入口 [`src/dev.ts`](../../packages/nexum-test/src/dev.ts) 启动 `@nexum/server`，再拉起同一包内的 Vite Workbench；Workbench 通过 `@nexum/chat-surface` 组合右侧聊天区。默认 API 端口为 `4097`，也可通过 `NEXUM_TEST_API_PORT` 配置；后端与 Vite UI 会自动使用同一个端点。默认数据目录为 `packages/nexum-test/.nexum-test/`，也可用 `NEXUM_TEST_DATA_DIR` 覆盖。

```sh
bun run --cwd packages/nexum-test dev
```

打开 `http://127.0.0.1:5173` 后，可验证 Session 创建/恢复、模型和执行目录配置、Prompt、文本/工具/Permission/Question/Skill/Context 事件、终态以及刷新或重启后的历史恢复。

Test 模式在每个 Session 首次解析工具目录时，注册非动态的 Function Calling Group（`filesystem`、`browser.readonly`、`shell`、`orchestration`），并注册 4 个按附件元数据匹配的 Resolver（附件、CSV、JSON、文档），只在存在匹配的 `ready` 附件且已配置数据源时贡献对应工具。Function Calling 已不再发布工作区、Git 或 Web Group；XLSX 附件由 Server 解析后通过内置附件工具读取。未配置宿主 Port 的显式 Group 仍返回稳定的不可用结果。

## 持久化 POC

Test Workbench 使用文件型 Runtime，目录包含：

```text
.nexum-test/
├── sessions.json       ├── messages.json
├── interactions.json   ├── model-config.json
├── permission-policies.json
├── events.json         └── memory.json
```

[`test/persistent-poc.test.ts`](../../packages/nexum-test/test/persistent-poc.test.ts) 使用真实 Protocol/Client/Runtime 链路，关闭 Server 和 Runtime 后用同一数据目录重新打开，验证 Session、模型配置、Memory、Permission Policy、Interaction、Message 和 Event 恢复。临时目录由测试创建并清理，运行数据不应提交。

## 依赖与边界

Test 包可以依赖生产层和 UI 组合，用于验收跨层契约；生产包不能反向依赖它。它与 [`docs/ui/interaction-protocol.md`](../ui/interaction-protocol.zh-CN.md)、[`docs/capabilities/session.md`](../capabilities/session.zh-CN.md) 和 [`docs/capabilities/events.md`](../capabilities/events.zh-CN.md) 一起作为端到端行为入口。

## 测试与验证

```sh
cd packages/nexum-test
bun test
bun run typecheck:tsc
```

包级边界测试见 [`test/repository-boundary.test.ts`](../../packages/nexum-test/test/repository-boundary.test.ts)；持久化跨层测试见 [`test/persistent-poc.test.ts`](../../packages/nexum-test/test/persistent-poc.test.ts)。

## 修改同步清单

- 修改跨层 Protocol/Client/Server 行为：更新 [`apis/nexum.md`](../../apis/nexum.zh-CN.md) 和 POC 断言。
- 修改 Runtime 数据文件或恢复规则：同步 [`@nexum/persistence`](nexum-persistence.zh-CN.md)、Session/Events 文档和持久化 POC。
- 修改 Workbench 启动入口或端口：同步本页与 [`packages/nexum-test`](../../packages/nexum-test/README.md) 的启动说明。
