# Tasks

## 1. Protocol 与 Runtime 资源基础

- [x] 1.1 在 Protocol 定义附件资源引用、状态、来源摘要、搜索/读取结果和稳定错误码，并扩展 Prompt 输入；通过 Protocol 单元测试和 `bun typecheck` 验证旧图片附件兼容
- [x] 1.2 在 Server/Application 实现 Session 隔离的附件资源存储端口和文件系统实现，完成 manifest、原始二进制临时文件、原子状态迁移、TTL 元数据及配置校验；通过存储单元测试验证重启恢复、非法状态迁移、资源大小限制和 Session 隔离
- [x] 1.3 实现 experimental 资源 HTTP API：创建、chunk 写入、完成、状态、取消；通过 Server 集成测试验证顺序/重复 chunk、SHA-256、幂等重试、跨 Session 拒绝、超限拒绝和稳定错误响应
- [x] 1.4 将资源引用接入 Prompt admission，在写入 canonical history 和启动 Coding Loop 前校验资源归属与 ready 状态；通过 Server/Core 测试验证 foreign、missing、parsing、failed 资源均不写历史且不启动执行
- [x] 1.5 按 `apis/nexum.md` 的单模块约定补齐新增资源端点的请求、响应、错误和 curl 示例；通过路由覆盖检查确认每个新 route 都有文档章节

## 2. 确定性解析与受控检索

- [x] 2.1 实现文本、配置、代码、Markdown、CSV、DOC/DOCX、PDF 的解析器注册表和统一来源 chunk 模型；通过 Core/Application 测试验证 `.properties`、代码文件、页码/段落/行号来源信息及未知二进制降级行为
- [x] 2.2 实现 ZIP、TAR、TAR.GZ、TGZ 的目录解析和一层内部文件提取，加入路径穿越、绝对路径、链接、加密条目、entry 数量、单条大小、展开总量和嵌套归档边界；通过归档安全测试验证越界输入整体失败且不泄露部分 ready 内容
- [x] 2.3 实现资源 chunk 的持久化词法索引、Session 范围搜索和文件/行范围读取 API，统一返回 attachmentID、内部路径和来源范围；通过检索测试验证 top-k、limit、行范围、跨 Session 拒绝和不返回完整文件
- [x] 2.4 将资源搜索/读取接入 Core 的受控工具或资源能力，确保单次模型调用只获得有界片段，并为全文件分析提供有界批处理聚合；通过 Core 测试验证上下文预算、批次边界和失败恢复
- [x] 2.5 更新 Server 资源解析与检索 API 文档、配置说明和解析错误示例；通过文档示例检查和 `bun typecheck` 验证公开契约与实现一致

## 3. Client、Surface 与 Integration 适配

- [x] 3.1 扩展 Client 的资源上传、状态、搜索和读取方法，使用原始二进制 chunk、幂等键和断点状态；通过 Client 测试验证重试同一 chunk 不重复发送资源、完成后复用 attachmentID 及稳定错误映射
- [x] 3.2 在 ChatSurface 实现 64 KiB/8,000 Token 的双阈值分流、文件选择、拖放和文件型剪贴板粘贴；通过 Surface 测试验证文本仍插入输入框、PDF/配置/压缩包进入附件列表、超阈值不进入 Prompt Base64
- [x] 3.3 实现上传、解析、索引的阶段状态、取消、单附件重试、断线恢复和资源摘要展示；通过组件测试验证失败保留附件、ready 资源不重复上传、用户消息不显示 Base64/服务器绝对路径/完整正文
- [x] 3.4 更新 Integration adapters，使资源引用走受控资源能力、旧内联图片保持原路径、不可解析二进制明确报错；通过多附件和 Provider 适配测试验证有序语义与向后兼容

## 4. 集成验证与多语言交付

- [x] 4.1 更新根目录、Protocol、Client、Server、Core、Application、Integration、Surface 相关的全部多语言 README，说明支持格式、64 KiB 内联阈值、资源 workspace、分块上传、检索边界和不支持 OCR/RAR/7z；通过 README 链接与格式清单一致性检查验证
- [x] 4.2 运行 OpenSpec strict 校验、各受影响 package 的 focused tests/typecheck、Server/ChatSurface 集成测试和根目录 `bun run check`；记录所有命令的退出码与失败数
- [x] 4.3 完成 plan-implementation consistency audit、code-review-spec、backend/frontend/reliability/API 文档和 project-hygiene 审查，修复发现项后重新验证；通过干净 diff、无敏感文件和资源安全边界复核确认

## Workflow follow-up

- 在每个任务通过独立审计后标记对应 checkbox、按 Conventional Commit 规范提交，并合并回 `develop`。
- 全部任务完成后运行 OpenSpec verify/archive，输出最终审计报告，确认 `develop` 包含所有任务并清理已合并的 task worktree。
