# Proposal

## Why

上一轮只为根 README 增加了多语言版本，但 API、Skill、模块和 package 的功能说明仍然主要是单一语言，用户在深入使用 Nexum 时会在根入口和具体文档之间遇到语言断层。现在需要把同一套语言入口扩展到所有当前有效的功能说明 README。

## What Changes

- 为 API、docs hub、examples、modules、packages 和 skills README 补齐英文、简体中文、日语、韩语、西班牙语、巴西葡萄牙语和繁体中文版本。
- 统一所有有效 README 的语言导航和相邻文件命名。
- 将中文 package README 整理为英文主入口，同时保留简体中文版本。
- 排除全部 `openspec/**` 文档和历史归档。
- 不修改运行时代码、API 行为、依赖、详细 docs 页面或 OpenSpec 规格内容。

## Capabilities

### New Capabilities

无。本变更是纯文档本地化，不引入可由行为规格描述的系统能力。

### Modified Capabilities

无。

本变更使用 `.openspec.yaml` 中的 `skip_specs: true`，因为没有运行时行为或规格要求变化。

## Impact

- 影响 API、docs、packages、skills 目录下的 README 文件和相关文档导航。
- 预计新增约 100 个 Markdown README 文件。
- 不影响 TypeScript、Bun、服务端、客户端、协议、构建或发布行为。
