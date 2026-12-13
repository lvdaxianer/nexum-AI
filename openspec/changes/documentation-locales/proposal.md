# Proposal

## Why

当前多语言支持只覆盖 README。对外功能文档（API、能力、模块、示例、UI、架构）仍然只有英文正文，`docs/zh-CN/**` 页面也只有一个英文返回链接，用户无法在同一文档中切换完整语言集合。

## What Changes

- 为所有对外功能说明文档建立统一的语言版本映射。
- 为每个版本加入完整的 English、简体中文、日本語、한국어、Español、Português (Brasil)、繁體中文跳转栏。
- 为缺少的语言版本补齐文档文件，并保留现有 `docs/zh-CN/**` 与 `apis/zh-CN/**` 入口的兼容链接。
- 保持代码示例、包名、API 名称、相对引用和锚点不变；所有文档引用必须是可点击 Markdown 链接。
- `openspec/**` 及内部工作流记录不纳入对外功能文档多语言覆盖范围。

## Capabilities

### New Capabilities

无。此变更只调整文档组织、翻译内容和链接导航，不改变运行时行为或公开 API 契约。

### Modified Capabilities

无。

## Impact

- 影响根目录快速开始、`apis/`、`docs/architecture`、`docs/capabilities`、`docs/ui`、`docs/examples`、`docs/modules`、`skills/` 以及已有 package README 的文档文件。
- 增加文档链接覆盖检查，验证语言文件、导航链接和 Markdown 相对引用完整。
- 不修改 `openspec/**`，不修改运行时代码、依赖或构建配置。
