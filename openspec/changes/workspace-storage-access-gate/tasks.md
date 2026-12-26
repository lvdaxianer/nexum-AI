# Tasks

## 1. Core 空间契约与权限门禁

- [x] 1.1 在 Core 增加 `workspace`、`file-space`、`external` 类型、分类端口及 `ToolRequest` 元数据，并为附件引用生成 file-space 资源语义；用 Core 单元测试验证三类请求和不泄露宿主路径
- [x] 1.2 在 Coding Loop 的权限前和执行前调用分类端口，并在 Permission Broker 中让 external 请求绕过 Goal mode 与宽泛 wildcard 放行；用权限测试验证 pending、allow_once、精确 allow_always、deny 和 Goal mode 场景
- [x] 1.3 将 external 请求以 `external_directory` 语义写入权限快照/交互记录，并扩展 Server 权限 action 校验；用 Server/API 测试验证申请能被列出、回复且旧 action 仍兼容

## 2. Application 默认双空间实现

- [x] 2.1 实现基于 Session 工作目录和附件 opaque ID 的默认分类器，覆盖绝对路径、`~`、父目录、重定向、cwd、网络命令、变量/命令替换及符号链接；先写失败测试并验证分类边界
- [x] 2.2 将默认分类器注入 Application Coding Loop，并在执行前复核；用应用测试验证普通工作空间工具保持可用、附件工具不回退宿主路径、外部 Shell 在进程创建前进入权限申请
- [x] 2.3 保持文件存储空间的会话隔离和无绝对路径结果；补充附件跨 Session、未 ready、同名宿主文件存在时的回归测试，并运行受影响包 typecheck

## 3. 集成验证

- [x] 3.1 运行 `openspec validate --change workspace-storage-access-gate --strict` 并检查所有 Spec Delta、任务勾选和设计决策一致
- [x] 3.2 运行受影响包的 focused tests、`bun run check`，确认工作空间内现有读写、附件解析和权限交互无回归

## Workflow follow-up

- 通过 code-review-spec、backend-reliability-guidelines 和 per-task audit 后，标记任务并提交。
- 合并任务分支回 `develop`，执行 closure gate，然后归档 OpenSpec change 并验证归档后的规格。
