# T6 Tool Group 安全审计

## 结果

通过。工作区、Git、Browser、Web 的只读能力，以及 Workspace/Git 写入、Shell、Orchestration 高风险能力均已定义为抽象 Port + Tool Group；高风险组不会因为工具包被安装或只读组被注册而自动出现。

## 证据

- Group 安全测试：`bun test test/group-safety.test.ts`，4 个测试、11 个断言通过。
- Function Calling 全量测试：`bun test`，15 个测试、38 个断言通过。
- Function Calling 类型检查：`bun run typecheck` 通过。
- `git diff --check` 通过。

## 边界审查

- `workspace.readonly`、`git.readonly`、`browser.readonly`、`web.readonly` 的所有 Tool 均为 `readonly` + `builtin`，不包含写入或执行能力。
- `workspace.write`、`git.write` 使用 `write`；`shell`、`orchestration` 使用 `execute`，并分别声明 `workspace.write`、`git.write`、`shell.execute`、`orchestration.execute` required capability。
- 高风险组未注册时，空 Registry 目录不含任何高风险 Tool；只注册 Workspace 只读组时目录仍只有四个只读 Tool。
- 未配置抽象 Port 的高风险 Tool 返回 `tool_configuration`，不会访问真实文件系统、Git、浏览器、网络、Shell 或 Agent Loop。
- Group Registry 还会拒绝成员 safety 高于 Group safety 的降级配置，并把 Group required capability 合并到成员 Tool。

## 结论

任务 6.1–6.3 完成，可以提交并合并到 `develop`。
