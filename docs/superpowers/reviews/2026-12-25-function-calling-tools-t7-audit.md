# T7 公共 Subpath 与文档审计

## 结果

通过。单一公共 `nexum-ai` 包现在构建并发布 Function Calling 根入口及全部 Tool Group subpaths，README 与模块文档说明了显式注入、默认空目录、附件边界、CSV 查询和高风险授权。

## 证据

- Function Calling 全量测试：`packages/nexum-function-calling` 中 `bun test`，15 个测试、38 个断言通过。
- Function Calling 类型检查：`packages/nexum-function-calling` 中 `bun run typecheck` 通过。
- 根 lint：`bun run lint` 通过。
- 文档检查：`bun run verify:docs` 通过，17 个模块通过。
- 发布构建：`bun run build:packages` 成功生成 36 个 public entrypoints，包括 `function-calling`、registry、ports、attachment、csv、json、document、workspace、git、browser、web、shell、orchestration 的 JavaScript 和声明文件。
- 发布验证：`bun run verify:nexum` 通过；tarball consumer 验证了 dist 入口、类型声明、外部 ESM import、Function Calling subpaths、manifest 无 `@nexum/*` 依赖和无 `surfaces` 入口。
- `git diff --check` 通过。

## 边界审查

- `script/nexum-package.ts` 将内部 `@nexum/function-calling` 映射为公共 `nexum-ai/function-calling`，并登记每个 Group subpath；发布包仍然只有一个 `nexum-ai`。
- `script/verify-nexum.ts` 对每个 Function Calling subpath 做运行时导入验证；发布构建生成的产物来自 `artifacts/nexum/dist`，不是 workspace 源文件。
- 根 README 的 English、简体中文、繁體中文、日本語、한국어、西班牙语、葡萄牙语版本均说明 subpath、显式 Session 注册、默认不注入和 CSV/高风险能力边界。
- `packages/nexum-function-calling/README.md` 与 `README.zh-CN.md` 说明抽象 Port、预制 Group、100 MiB 大附件按需读取和结构化 CSV 查询。
- `docs/modules/nexum-function-calling.md` 与 docs verifier 已登记公共入口。

## 结论

任务 7.1–7.3 完成；T7 变更可以提交并合并到 `develop`。
