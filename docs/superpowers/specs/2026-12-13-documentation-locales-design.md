# 对外功能文档多语言导航设计

## 背景

当前 README 已有多语言版本，但 `docs/zh-CN/capabilities/model-adapters.md` 等功能文档只有 `[English]` 返回链接。需要让 API、能力、模块、示例、UI 和架构文档拥有统一的语言切换体验。

## 方案

以英文文档路径 stem 为文档身份，在同一目录创建 `.zh-CN.md`、`.ja-JP.md`、`.ko-KR.md`、`.es.md`、`.pt-BR.md` 和 `.zh-TW.md`。每个版本顶部包含 7 个语言链接；旧 `docs/zh-CN/**` 与 `apis/zh-CN/**` 入口保留，并链接到同一语言集合。

代码块、包名、API 名称、路径和锚点保持不变；正文按语言提供本地化内容。脚本审计 Git 跟踪文件，验证覆盖率、导航和所有 README/功能文档中的相对链接。

## 范围

纳入对外功能说明：根目录快速开始、`apis/`、`docs/architecture`、`docs/capabilities`、`docs/ui`、`docs/examples`、`docs/modules`、`skills/` 和 package README。排除 `openspec/**` 与 `docs/superpowers/**` 内部记录。

## 验收

- 每个纳入文档 stem 都存在 7 个语言版本。
- 每个版本都显示 7 个可点击语言链接。
- 每个本地 Markdown 引用都能解析到 Git 跟踪文件或目录。
- `openspec validate`、文档校验和 lint 通过。
