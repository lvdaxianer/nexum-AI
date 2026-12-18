# Test Workbench 端口对齐设计

## 背景

`packages/nexum-test/src/dev.ts` 已负责注册 `requirement-orchestration` Plugin 并组装 Runtime，但后端端口和 UI API 地址目前来自不同入口：后端端口硬编码，Vite 子进程则继承外部 `VITE_NEXUM_API_URL`。这会让 UI 连接到没有 Plugin Registry 的另一套 Runtime。

## 方案

新增 `NEXUM_TEST_API_PORT` 作为 Test Workbench 的单一端口配置，默认值保持 `4097`。`src/dev.ts` 使用解析后的端口启动 Server，并将同一端口生成的 `http://127.0.0.1:<port>` 注入 Vite 子进程的 `VITE_NEXUM_API_URL`。Plugin Registry 仍由现有 Workbench 配置创建并传给 Runtime，不复制 Plugin 逻辑。

## 备选方案

- 只修改后端端口：无法阻止 UI 继承旧的 API 地址。
- 从 `VITE_NEXUM_API_URL` 反推后端端口：会让后端跟随可能过期或远程的客户端配置。
- 固定使用 4097：无法支持并行启动多个 Workbench。

## 验证

- 配置解析测试覆盖默认端口、自定义端口和非法端口。
- Workbench Plugin 注册测试继续确认 `requirement-orchestration` 存在。
- 包级 typecheck/test 验证代码契约；启动后请求 Plugin 列表确认运行时可见。
