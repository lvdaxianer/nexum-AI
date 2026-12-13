# README 多语言支持 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Nexum 根目录 README 增加日语、韩语、西班牙语、巴西葡萄牙语和繁体中文版本，并让七个版本互相可导航。

**Architecture:** 每种语言使用独立的根目录 Markdown 文件，保持与英文 README 相同的章节顺序、技术标识、图片资源和详细文档入口。语言导航使用固定文件名映射，不引入运行时或构建依赖。

**Tech Stack:** Markdown、Bun 脚本/现有文档验证命令、Git。

---

### Task 1: 建立统一语言导航

**Files:**
- Modify: `README.md:3`
- Modify: `README.zh-CN.md:3`
- Create: `README.ja-JP.md`
- Create: `README.ko-KR.md`
- Create: `README.es.md`
- Create: `README.pt-BR.md`
- Create: `README.zh-TW.md`

- [x] **Step 1: 定义七语种文件映射**

  使用以下固定映射，所有 README 顶部都必须包含这七个入口：

  ```text
  English -> README.md
  简体中文 -> README.zh-CN.md
  日本語 -> README.ja-JP.md
  한국어 -> README.ko-KR.md
  Español -> README.es.md
  Português (Brasil) -> README.pt-BR.md
  繁體中文 -> README.zh-TW.md
  ```

- [x] **Step 2: 为现有 README 补齐导航**

  在 `README.md` 和 `README.zh-CN.md` 的现有语言入口前，加入其余五个语言链接；保留原有 npm、Documentation/文档中心和 Quick start/快速上手链接。

- [x] **Step 3: 为新增 README 写入导航和完整翻译**

  每个新增文件的第一段使用对应本地语言名称作为当前语言的纯文本，并链接到另外六个文件；导航之后保留 npm、详细文档和快速上手入口。

### Task 2: 翻译并保持 README 内容一致

**Files:**
- Modify: `README.md`
- Modify: `README.zh-CN.md`
- Modify: `README.ja-JP.md`
- Modify: `README.ko-KR.md`
- Modify: `README.es.md`
- Modify: `README.pt-BR.md`
- Modify: `README.zh-TW.md`

- [x] **Step 1: 保留不可翻译标识**

  原样保留 `nexum-ai`、`Nexum`、`ChatSurface`、`Session`、`Core`、`Protocol`、`MCP`、`SSE`、Bun 版本、命令、代码块、API 路径和表格中的技术名称。

- [x] **Step 2: 翻译全部用户可读章节**

  为每种语言覆盖英文 README 中的标题、定位介绍、Highlights、Why Nexum、能力分节、竞品对比、Quick start、问题/能力说明、模块划分、文档、项目状态和 License；不删除限制、Beta 状态或竞品对比信息。

- [x] **Step 3: 复用现有媒体与详细文档**

  图片和 GIF 继续使用 `docs/assets/readme/` 的现有路径，仅翻译 alt 文本。由于本次不创建 Quick Start/docs 本地化文件，所有新增版本的详细资料链接指向现有英文 `QUICKSTART.md`、`docs/README.md` 和 `apis/README.md` 等有效目标。

### Task 3: 文档验证与交付

**Files:**
- Test: repository-local shell checks and `bun run verify:docs`
- Modify: `openspec/changes/readme-multilingual/tasks.md`

- [x] **Step 1: 检查七个 README 与导航**

  运行：

  ```bash
  for file in README.md README.zh-CN.md README.ja-JP.md README.ko-KR.md README.es.md README.pt-BR.md README.zh-TW.md; do test -f "$file"; done
  for file in README.md README.zh-CN.md README.ja-JP.md README.ko-KR.md README.es.md README.pt-BR.md README.zh-TW.md; do for target in README.md README.zh-CN.md README.ja-JP.md README.ko-KR.md README.es.md README.pt-BR.md README.zh-TW.md; do rg -F "$target" "$file"; done; done
  ```

  预期：七个文件全部存在，且每个文件都能找到七个 README 文件名。

- [x] **Step 2: 检查 Markdown 相对链接和图片路径**

  用仓库已有文档验证脚本检查 README 中的本地相对链接和媒体目标，确认没有新增断链。

- [x] **Step 3: 运行仓库文档验证**

  在任务工作区执行 `bun run verify:docs`；若验证覆盖范围超出 README 且暴露既有问题，记录原始输出并区分本次变更造成的问题。

- [x] **Step 4: 更新 OpenSpec 任务并审查 diff**

  将 `openspec/changes/readme-multilingual/tasks.md` 中已完成项标记为 `[x]`，运行 `git diff --check`、`git status --short` 和敏感信息检查，确认只包含计划内的 README、设计、计划和 OpenSpec 文件。

- [ ] **Step 5: Commit**

  ```bash
  git add README.md README.zh-CN.md README.ja-JP.md README.ko-KR.md README.es.md README.pt-BR.md README.zh-TW.md docs/superpowers/specs/2026-12-13-readme-multilingual-design.md docs/superpowers/plans/2026-12-13-readme-multilingual.md openspec/changes/readme-multilingual
  git commit -m "docs: add multilingual readmes"
  ```
