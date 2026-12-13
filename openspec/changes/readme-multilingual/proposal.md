# Proposal

## Why

Nexum 当前根 README 只有英文和简体中文版本，限制了日本、韩国、西语地区、巴西和繁体中文用户对项目定位与能力的了解。现在补充主要开发者社区使用的语言，可以扩大项目入口，同时保持 GitHub 首页信息与现有英文版本一致。

## What Changes

- 新增日语、韩语、西班牙语、巴西葡萄牙语和繁体中文根 README。
- 更新现有英文和简体中文 README 的语言导航，使七个版本可以互相切换。
- 保持技术标识、命令、代码片段、图片资源和现有详细文档入口不变。
- 不修改运行时代码、API、依赖、Quick Start 或 `docs/` 内容。

## Capabilities

### New Capabilities

无。本变更是纯文档本地化，不引入可由行为规格描述的系统能力。

### Modified Capabilities

无。

本变更在 `.openspec.yaml` 中使用 `skip_specs: true`，因为没有运行时行为或系统能力变化。

## Impact

- 影响根目录的七个 README 文件和对应的文档设计/验证资产。
- 不影响 TypeScript、Bun、服务端、客户端、协议、构建或发布行为。
- 验证重点为章节覆盖、语言导航、Markdown 链接、图片路径和敏感信息扫描。
