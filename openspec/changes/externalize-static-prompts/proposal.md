# Proposal

## Why

当前只有全局默认角色提示词已外置，语言策略、产品上下文、附件解析、Session 标题和运行控制提示仍以内联字符串存在。提示词分散在 TypeScript 中，难以独立审阅、修改、复用和在发布包中核对；现在统一外置可以让所有静态模型指令拥有一致的资源边界。

## What Changes

- 将所有静态模型指令模板分别迁移到独立的 `.txt` 资源文件。
- 为 Core 和 Application 提供统一的按需读取、清理和安全兜底能力。
- 将中文、英文、日文语言策略分别作为独立资源读取。
- 将产品上下文、附件解释、Session 标题、Plan 模式、步骤耗尽和输出续写提示分别作为独立资源读取。
- 保留动态值注入能力，例如 Plan 模式中的 Session ID；不改变提示词注入顺序、来源标识或 Session 历史持久化规则。
- 发布构建复制全部提示词资源，并验证源码资源与 `dist` 资源一致。
- 不外置工具描述、错误消息、权限提示和子代理状态文本；这些属于运行时协议消息，不是静态模型指令模板。

## Capabilities

### New Capabilities

- `static-prompt-resources`: 为模型侧静态提示词提供独立文本资源、按需读取、兜底和发布边界。

### Modified Capabilities


## Impact

- 影响 `packages/nexum-core` 的语言策略、产品上下文、附件解释和 Coding Loop 注入逻辑。
- 影响 `packages/nexum-application` 的 Session 标题生成器。
- 影响发布构建脚本和产物校验。
- 不新增运行时依赖，不改变 HTTP API、持久化协议或公开提示词管理接口。
