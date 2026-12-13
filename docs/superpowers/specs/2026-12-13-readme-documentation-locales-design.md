# README 文档多语言支持设计

## 目标

为 Nexum 的 API、Skill、docs hub、示例、模块和 packages README 提供统一的英文、简体中文、日语、韩语、西班牙语、巴西葡萄牙语和繁体中文入口，使功能说明文档不再只有单一语言版本。

## 范围

- 覆盖当前有效的 README 文档单元：根目录、`apis/`、`docs/` 英文入口、`packages/` 和 `skills/`。
- 排除全部 `openspec/**`，包括 `openspec/README.md` 和归档变更 README。
- 保留已有的 `docs/zh-CN/**` 中文镜像，并在相关入口中补齐语言导航；不为 OpenSpec 创建语言副本。
- 对每个有效文档单元使用相邻文件命名：`README.md`、`README.zh-CN.md`、`README.ja-JP.md`、`README.ko-KR.md`、`README.es.md`、`README.pt-BR.md`、`README.zh-TW.md`。

## 内容规则

- 每种语言版本保留相同的章节、功能事实、安装命令、代码片段、包名、API 名称和链接目标。
- 自然语言段落、表格、图片 alt 文本和导航标题翻译；技术标识、代码和协议字段保持原样。
- README 中引用仓库内 API、模块、Skill、示例或其他文档时必须使用可点击的 Markdown 链接，不保留裸文件名或不可跳转的引用文字。
- 当前以中文为主的 package README 整理为英文 `README.md` 主入口，并将中文内容放入 `README.zh-CN.md`，避免默认入口语言不一致。
- 详细文档页面本身不在本次范围内；README 中的链接必须指向现有目标，不能创建伪造的本地化链接。

## 验证

使用一次性 Bun 检查验证每个有效 README 单元拥有七种语言文件、七种语言导航互相可达、相对 Markdown/图片链接存在、章节数量一致且没有误改 `openspec/**`。随后运行 `bun run verify:docs`、`bun run lint` 和 `git diff --check`。
