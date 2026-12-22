# Nexum Test Workbench（内部）

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

`@nexum/test` 是跨层验证和可启动 Test Workbench，不是生产运行时，也不是发布包公共入口。完整演示平台的左侧导航、Session、模型、Skill、权限和 MCP 管理都在这里；右侧聊天区域通过 `import { ChatSurface } from "@nexum/chat-surface"` 引入。

它对应内部 Test Workbench（含 ChatSurface），不是 `nexum-ai` 的公共 UI 入口。外部项目只应安装 `nexum-ai` 并导入 `nexum-ai/chat-surface`。

它重点验证 Session、Coding Loop、工具、Permission、Question、Skill、Context、HTTP/SSE、事件、SQLite 重启恢复和三语言 UI。语言选择是全局的新 Session 默认值；切换语言后，当前 Session 的提示词语言标识和输入内容保持不变。

仓库内运行：`bun run dev`；自动化验证：在该包目录执行 `bun test` 和 `bun run typecheck:tsc`。用户不应从 `@nexum/test` 导入运行时能力。

## MCP Runtime 验证

MCP Server 在 Runtime 统一注册和管理，支持远程 HTTP 与本地 stdio；Global
注册跨 Session 可见并持久化，Session 注册只对目标 Session 可见并在关闭时清理。
CLI、Client 和这个 Web Workbench 读取同一份 Runtime 状态快照。页面中的 MCP
Server 数量不等于 MCP Tool 数量，也不包含直接注册的本地 Function Calling Tool。

MCP Tool 来自 Server 的 `tools/list`，调用时走 MCP `tools/call`；本地
Function Calling Tool 直接执行应用函数。两者可以同时出现在模型工具目录中，
但只有 MCP Server 会出现在 Runtime 的 MCP 状态卡片里。状态卡片只显示连接状态、
Scope、transport 和安全错误摘要，不显示 HTTP headers、stdio 环境凭据或 OAuth token。

## DeepSeek Web Search / Web Fetch 联调

测试工作台默认不注入 Web 能力。需要联网搜索和网页读取时，将 `NEXUM_AI_USE` 设置为 DeepSeek Search API Key 后重新启动：

```bash
NEXUM_AI_USE=sk-... bun run dev
```

该变量只在测试工作台启动时启用 Runtime 级 `web_search` 和 `web_fetch`：

- `web_search` 使用 DeepSeek Search Provider，并通过显式 `env` 来源读取 API Key。
- `web_fetch` 使用本地安全 HTTP Provider，不会把 DeepSeek API Key 发送给网页。

凭据不会写入 Session 持久化数据或 Web metadata。未设置或为空时，两个 Web Tool 都不会注册。

## Test MCP fixture

Test Workbench 默认注入一个本地 `test-mcp`，通过真实 stdio MCP 进程提供确定性 Tools、Resources 和 Prompts。工具返回会根据参数变化：`search_documents` 支持关键词、分类、分页和全文，`create_test_record` 会影响后续搜索，`calculate_metrics` 接受项目、日期范围和分组方式；资源包含目录、周报和 `test://records/{id}`，Prompt 会展开传入的文档、问题或项目参数。

需要测试异常路径时设置场景变量：

```bash
NEXUM_TEST_MCP_SCENARIO=slow bun run dev
NEXUM_TEST_MCP_SCENARIO=flaky bun run dev
NEXUM_TEST_MCP_SCENARIO=error bun run dev
NEXUM_TEST_MCP_SCENARIO=needs-auth bun run dev
```

如需使用其他本地 API 端口，设置 `NEXUM_TEST_API_PORT` 即可；后端和 Vite
UI 会使用同一个端口：

```bash
NEXUM_TEST_API_PORT=4099 bun run dev
```

## 首个有效增量超时

如果模型在 10 秒内没有产生 reasoning、文本或工具调用增量，Workbench 会中断当前模型流，压缩上下文，然后只重试当前步骤一次。只要已经产生 reasoning 增量，就视为模型仍在正常思考，不会被这个 watchdog 打断。可以通过 `NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS` 覆盖默认值：

```bash
NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS=15000 bun run dev
```

第二次首个有效增量超时会稳定结束本轮运行，不会无限重试。

支持的场景是 `normal`、`slow`、`flaky`、`error` 和 `needs-auth`；未识别的值安全回退为 `normal`。测试代码可使用 `createTestMcpFixture()` 注入进程内 Connector，或使用 `startTestMcpStdio()`、`startTestMcpHttp()` 验证真实协议。HTTP fixture 只监听本机随机端口，所有真实传输都必须在测试结束时调用返回的 `close()`；stdio 客户端关闭后会回收子进程。

## 滚动条样式约定

WorkBench 内有两套滚动条定制，覆盖范围不同，新增滚动容器时按归属选用：

- **标准属性**（`scrollbar-width` / `scrollbar-color`，`.drawer-body` 等）：右侧抽屉面板统一用这套，细滑块 + 透明轨道，暗色主题下换成 `--d-border`。这是默认选择，新抽屉/弹层滚动容器直接复用 `.drawer-body` 即可。
- **WebKit 伪元素**（`::-webkit-scrollbar`，`.app-sidebar` / `.conversation-body` / `.timeline`）：8px 圆角滑块，只用于左侧导航、聊天主区域和时间线这三个长列表区域。

改滚动条外观时先确认目标容器属于哪套；需要新增容器时优先挂到 `.drawer-body` 标准属性这套，避免再扩散 WebKit 伪元素规则。

## 页脚状态抽屉

ChatSurface 页脚的 `MCP N/M` 触发芯片由本 Workbench 通过 `footerExtras` 注入（MCP 连接管理），交互为右侧抽屉，样式复用 `.mcp-*` 与 `.drawer-*` 类。Session Skill 不设独立入口：`@` 引用发送后 ChatSurface 会自动启用为当前会话绑定（见 ChatSurface `sendPrompt`），核心价值是上下文策展——每启用一个 Skill，其完整 SKILL.md 每轮注入，启用越多注意力越稀释；全局注册不自动占上下文，模型经 `skill_registry` 工具按需查看。
