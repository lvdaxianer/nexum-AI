# 基础工具与附件动态注入实施计划

## 目标

统一默认文件操作入口，减少宿主工具与 Function Calling 工具的重复，并让 CSV、JSON、文档类附件能力在下一次模型调用前按 Session 动态出现。Function Calling 保持协议优先、Port 解耦、subpath 导出；测试模块默认注入全部保留 Group，开发工作台才启用动态可见性。

## 实施顺序

1. 先为默认工具、Host Adapter 和公开 Group 写失败测试，锁定行为与安全边界。
2. 增加受限的 Host 文件操作与 Application 默认工具定义，保留 `edit` 的兼容执行路径但隐藏其默认定义。
3. 增加 Function Calling filesystem Group，删除 Git/Web/旧 Workspace 公共模块及其发布入口。
4. 把 Prompt 附件资源引用传入 Session Tool Runtime，使用 Group 可见性过滤和 `allowedNames` 同步约束目录与执行。
5. 更新测试安装器、开发工作台、发布脚本、verify 脚本和中英文 README。
6. 运行聚焦测试、全量检查、OpenSpec 校验、后端可靠性检查和代码审查，最后合并到 `develop`。

## 关键设计约束

- 默认模型目录提供 `read`、`write`、`delete`、`list`、`search`，`shell` 仍是宿主级高权限能力；`edit` 只保留兼容执行。
- `read/list/search` 使用 read 权限，`write/delete` 使用 write 权限；任何删除都必须阻止 workspace 根目录删除，并要求显式递归确认。
- 搜索与目录列表必须有文件数量、单文件读取和结果字节上限，超限返回稳定的截断结果。
- 动态过滤只读取本次 Prompt 的 `NexumAttachmentResourceRef` 元数据，不重新读取附件正文；pending、failed、unsupported 只保留通用附件能力。
- Function Calling 包不会自动注入工具；Test 安装器默认全量注入，宿主自行决定是否调用动态 resolver。
- 不删除 `packages/nexum-web` 或浏览器 Runtime；删除范围仅为 Function Calling 的 Git/Web/旧 Workspace 公共模块。

## 验证策略

- 每个实现组先运行对应 package 的失败测试，再实现并重跑。
- 重点验证动态目录和执行权限使用同一份 Session catalog，避免隐藏工具仍可伪造调用。
- 验证公开 subpath、双语 README、测试工厂清单和开发工作台上传附件流程。
- 完成前运行根目录 `bun run check`，并执行 OpenSpec strict 校验。
