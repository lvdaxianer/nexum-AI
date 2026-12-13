# README 文档多语言支持 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为所有当前有效的 API、Skill、docs 和 packages README 提供七种语言版本，并排除全部 `openspec/**`。

**Architecture:** 每个文档单元以 `README.md` 为英文主入口，在同一目录添加六个区域语言文件；已有 `docs/zh-CN/**` 镜像保持兼容。翻译只改 Markdown 内容，不改代码、详细 docs 页面或运行时行为。

**Tech Stack:** Markdown、Bun 一次性验证脚本、OpenSpec、Git。

---

### Task 1: API、docs hub 与 Skill README

**Files:**
- Modify/Create: `apis/README*.md`
- Modify/Create: `docs/README*.md`, `docs/examples/README*.md`, `docs/modules/README*.md`
- Modify/Create: `skills/README*.md`
- Modify: `docs/zh-CN/README.md`, `docs/zh-CN/examples/README.md`, `docs/zh-CN/modules/README.md`

- [x] **Step 1: 写入失败的覆盖率检查**

  在任务工作区运行以下一次性检查，确认尚未补齐的语言文件会被报告：

  ```bash
  bun -e 'const units=["apis","docs","docs/examples","docs/modules","skills"]; const locales=["",".zh-CN",".ja-JP",".ko-KR",".es",".pt-BR",".zh-TW"]; const missing=[]; for(const unit of units) for(const locale of locales) if(!(await Bun.file(`${unit}/README${locale}.md`).exists())) missing.push(`${unit}/README${locale}.md`); if(missing.length){console.error(missing.join("\\n"));process.exit(1)}'
  ```

  预期：命令失败并列出缺少的语言文件。

- [x] **Step 2: 翻译 API、docs 和 Skill 文档**

  为每个文档单元创建 `README.zh-CN.md`、`README.ja-JP.md`、`README.ko-KR.md`、`README.es.md`、`README.pt-BR.md`、`README.zh-TW.md`，保留现有章节、表格、代码和有效链接；将 `apis/README.md` 原有的不存在 `zh-CN/README.md` 入口改为相邻的 `README.zh-CN.md`。

- [x] **Step 3: 补齐已有中文镜像导航**

  在 `docs/zh-CN/**/README.md` 顶部加入指向英文入口及其他相邻语言 README 的导航，不改变其现有中文内容和详细 docs 链接。

- [x] **Step 4: 运行覆盖率检查确认通过**

  重跑 Step 1 的命令，预期退出码为 0。

### Task 2: Packages README

**Files:**
- Modify/Create: `packages/README*.md`
- Modify/Create: `packages/nexum-*/README*.md`

- [x] **Step 1: 固定 package 文档单元**

  从 `rg --files packages -g 'README.md'` 获取 17 个 package 文档目录；每个目录必须最终拥有七个 README 文件，且不创建 `openspec` 文件。

- [x] **Step 2: 整理英文主入口**

  对当前中文主导的 `packages/*/README.md`，将职责、安装、导入、边界、验证和状态说明整理为英文；先把原有中文内容保存为同目录 `README.zh-CN.md`，再按同一事实源生成其他五种语言版本。

- [x] **Step 3: 翻译所有 package 功能说明**

  为每个 package 文档补齐六个区域版本。保持 `npm install nexum-ai`、`nexum-ai/*` subpath、TypeScript 代码块、`@nexum/*` workspace 名称、协议/API 标识和内部模块限制原样。

- [x] **Step 4: 运行 package 覆盖率检查**

  使用以下命令验证每个 package 目录拥有七个文件：

  ```bash
  bun -e 'const dirs=[...new Set((await Array.fromAsync(new Bun.Glob("packages/*/README.md").scan())).map((file)=>file.slice(0,-"/README.md".length)))]; const locales=["",".zh-CN",".ja-JP",".ko-KR",".es",".pt-BR",".zh-TW"]; const missing=[]; for(const dir of dirs) for(const locale of locales) if(!(await Bun.file(`${dir}/README${locale}.md`).exists())) missing.push(`${dir}/README${locale}.md`); if(missing.length){console.error(missing.join("\\n"));process.exit(1)}'
  ```

  预期：命令退出码为 0。

### Task 3: 全量文档验证与交付

**Files:**
- Modify: all active README files from Tasks 1–2
- Modify: `openspec/changes/readme-documentation-locales/tasks.md`

- [x] **Step 1: 验证语言导航、可点击引用和相对链接**

  遍历 23 个有效文档单元，确认每个版本含其他六个语言文件链接；确认 README 对 API、模块、Skill、示例和其他文档的引用都使用 Markdown 链接；解析所有相对链接和图片路径，确认目标存在；比较同一单元的二级标题数量，发现漂移即修复。

- [x] **Step 2: 验证范围与敏感信息**

  运行 `git diff --name-only -- openspec`，预期无输出；扫描新增 Markdown 中的私钥、API token、密码和临时文件模式，预期无匹配。

- [x] **Step 3: 运行仓库验证**

  运行 `bun run verify:docs`、`bun run lint`、`openspec validate readme-documentation-locales --type change --strict` 和 `git diff --check`。全量 `bun run check` 若再次因 `@nexum/test` 的既有 OOM 失败，记录原始输出并单独验证其余 packages。

- [ ] **Step 4: 更新任务、提交并合并**

  将 OpenSpec 任务和本计划标记为完成，分批提交中文 Conventional Commit，确认任务工作区与 `develop` 均干净后合并回 `develop`；最后归档 OpenSpec change。
