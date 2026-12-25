# Tasks

## 1. 协议契约

- [x] 1.1 在 `nexum-protocol` 定义可 JSON 序列化的 Tool、Tool Group、Invocation、Result、Error 和 Citation 契约，并用协议测试验证安全等级、来源、版本、Schema 和稳定错误码
- [x] 1.2 从 `packages/nexum-protocol` 运行 `bun test test/function-calling.test.ts` 与 `bun run typecheck`，确认契约测试和类型检查通过

## 2. 解耦工具包与显式注册

- [ ] 2.1 创建仅依赖 Protocol 的 `nexum-function-calling` 包，定义抽象 capability ports、Tool executor 和 Registry，并用测试验证默认空目录、单 Tool/Group 注册、重复 ID 拒绝及稳定顺序
- [ ] 2.2 将 Registry 以显式参数接入现有 Session Tool Runtime，验证没有注册时现有目录不变、注册只在目标 Session 生效、未注册调用返回稳定 unavailable
- [ ] 2.3 从 `packages/nexum-function-calling` 及 `packages/nexum-application` 运行对应测试和 `bun run typecheck`，确认包边界不依赖 Agent、UI、Server 或具体存储

## 3. 附件边界与上传兼容性

- [ ] 3.1 将资源单文件默认上限改为 100 MiB、单批最多 10 个且总量最多 256 MiB，保留图片 20 MiB 和小文本 64 KiB/8,000 Token，并用 Server/ChatSurface 测试验证边界
- [ ] 3.2 将上传幂等键中的文件名转换为 ASCII-safe 表示，增加中文文件名请求 Header 测试，并保持 Session、文件名、大小和修改时间的稳定幂等身份
- [ ] 3.3 将所有语言的附件摘要从硬编码 `20 MB` 改为批次限制插值，并验证 UI 使用 256 MiB 文案而不是图片限制
- [ ] 3.4 从 Server、ChatSurface 和 Surface Adapter 运行附件相关测试及类型检查，确认 100 MiB/10 个/256 MiB 和中文文件名场景均通过

## 4. 有界 CSV 数据源

- [ ] 4.1 先添加 UTF-8/中文、引号换行、Schema 推断、抽样、投影、过滤、游标、聚合、非法列、跨 Session 和取消/超时的失败测试，再确认测试在实现前为 RED
- [ ] 4.2 基于抽象资源读取能力实现流式 CSV 行解析、有限 Schema/样本和有界扫描，不把整个 CSV 载入内存或 Prompt，并用 CSV 数据源测试验证最大行数、字节数和超时边界
- [ ] 4.3 实现绑定 Session、attachment、查询摘要和下一行位置的游标，以及 COUNT/SUM/AVG/MIN/MAX 和有限分组聚合；用 Server 测试验证跨资源游标和绝对路径泄露被拒绝
- [ ] 4.4 从 `packages/nexum-server` 运行 CSV、附件资源和 API 测试及 `bun run typecheck`，确认 100 MiB CSV 可进入 ready/查询流程且不会完整返回

## 5. 预制只读 Tool Group

- [ ] 5.1 实现 `attachment.readonly`、`dataset.csv`、`dataset.json` 和 `document.readonly` 的抽象 Port 与 Tool 定义，并用测试验证 ID、输入 Schema、安全等级、来源和有界结果引用
- [ ] 5.2 为 CSV 导出 `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate`，只接受结构化 filters、columns、limit、cursor 和 measures，不接受任意 SQL；用 Tool 测试验证 Port 调用和错误透传
- [ ] 5.3 运行 `packages/nexum-function-calling` 的全部测试和 `bun run typecheck`，确认没有具体文件系统、数据库、HTTP 客户端或模型 SDK 依赖

## 6. 只读与高风险能力分组

- [ ] 6.1 实现 workspace、git、browser、web 的只读 Group 及抽象 Port，并用安全测试验证只读 Group 不携带 write/execute Tool
- [ ] 6.2 实现显式授权的 `workspace.write`、`git.write`、`shell` 和 `orchestration` Group，声明 `write`/`execute` 与 required capabilities；无授权 Port 时返回稳定 unavailable
- [ ] 6.3 运行 Group 安全测试和工具包类型检查，确认未注册高风险 Group 时 Catalog 不出现写入、Shell 或编排能力

## 7. 单包 Subpath 发布与文档

- [ ] 7.1 在 `nexum-ai` public entry registry、构建脚本和发布验证中登记 `function-calling` 及各 Tool Group subpath，并用 tarball consumer 测试验证 JavaScript 与 `.d.ts` 均来自 `dist`
- [ ] 7.2 验证发布 manifest 不暴露 `@nexum/*`，且导入工具包不会自动改变 Runtime Catalog；从仓库根目录运行 `bun run build:packages`、`bun run verify:nexum`
- [ ] 7.3 更新根 README、工具包 README 和受影响包的中英文等多语言文档，说明 Subpath 导入、显式注入、默认空目录、附件边界、CSV 查询和高风险授权；运行 `bun run verify:docs`

## 8. 集成验证与交付

- [ ] 8.1 从各受影响包运行聚焦测试，并从仓库根目录运行 `bun run check`、`bun run verify:nexum`、`bun run verify:docs` 和 `git diff --check`
- [ ] 8.2 完成代码边界、后端可靠性、前端交互和发布入口审查，记录默认不注入、Session/附件隔离、结果上限、取消、幂等和错误稳定性的证据
- [ ] 8.3 将每个已完成任务在独立 worktree 提交并以 `--no-ff` 合并到 `develop`，更新主 specs、完成 OpenSpec archive，并验证最终 `develop` 工作区干净

## Workflow follow-up

- 每个实现任务先在独立 worktree 完成对应测试和审查，再合并回 `develop`。
- 所有任务完成后归档 `function-calling-tools` OpenSpec change，并以归档结果作为最终交付依据。
