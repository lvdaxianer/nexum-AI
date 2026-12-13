# README 文档多语言任务

## 1. 规划与入口规则

- [x] 1.1 建立 23 个有效 README 文档单元的语言文件映射；验证：每个单元明确七个文件，且不包含 `openspec/**`
- [x] 1.2 统一 API、docs、packages、skills README 的语言导航；验证：每个语言文件都能切换到同一单元的其他六种语言

## 2. API、docs 与 Skill 文档

- [x] 2.1 翻译 `apis/README.md`、`docs/README.md`、`docs/examples/README.md`、`docs/modules/README.md` 和 `skills/README.md`；验证：章节、链接和代码标识一致
- [x] 2.2 对已有 `docs/zh-CN/**` README 镜像补齐入口导航；验证：不新增 OpenSpec 或伪造详细 docs 的语言路径

## 3. Package 文档

- [x] 3.1 将中文主导的 `packages/*/README.md` 整理为英文主入口并保留简体中文副本；验证：包名、安装命令、导入路径和职责描述不丢失
- [x] 3.2 为全部 `packages/*` README 补齐日语、韩语、西班牙语、巴西葡萄牙语和繁体中文；验证：每个 package 文档单元拥有七种语言版本

## 4. 验证与交付

- [x] 4.1 运行语言覆盖率、导航、可点击引用、相对链接、图片路径、章节一致性和敏感信息检查；验证：全部通过且 `openspec/**` 无变更
- [x] 4.2 运行 `bun run verify:docs`、`bun run lint`、OpenSpec 严格校验和 `git diff --check`；验证：全部通过；全量 `bun run check` 仅因 `@nexum/test` OOM 退出
- [ ] 4.3 完成分批提交、合并回 `develop` 并归档 OpenSpec；验证：集成分支干净且包含全部 README 语言版本
