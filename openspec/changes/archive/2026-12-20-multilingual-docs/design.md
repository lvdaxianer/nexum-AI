# Design

## Context

现有 `apis/nexum.md` 是最新的 Runtime API 合同，部分本地化版本仍停留在旧的 Prompt、Permission、Question 和 SSE 说明。事件能力文档也只有英文与简体中文记录了 `afterEventID` 和 transport frame 语义。详见 `proposal.md` 的 Why。

## Goals / Non-Goals

**Goals:**

- 以当前 canonical API 文档和已实现的 Server/Client 行为为事实来源，补齐所有语言版本的公共接口说明。
- 保持路径、字段、错误码、幂等键和恢复步骤跨语言一致。
- 让每个语言版本至少覆盖同一组新增端点和核心恢复语义。

**Non-Goals:**

- 不修改运行时代码、Protocol 类型、Client 生成文件或 API 行为。
- 不借此重写既有翻译质量，也不扩展未由实现支持的接口。
- 不把旧版文档整篇机械替换为英文 canonical 文本。

## Decisions

1. **先更新 canonical，再同步语言版本。** 英文 API/事件/Session 文档作为结构基线；本地化版本只补本次缺失的章节和表格，保留各语言已有内容。
2. **按文档族保持同构。** API 文档统一加入 Run control、Interaction replies and transport recovery 的契约；事件文档统一加入首次 event cursor 和 transport event 规则；Session 文档统一加入 Goal object lifecycle 概览。
3. **优先保证机器可用字段不翻译。** 路径、JSON 字段、Header、错误码、事件类型和代码示例保持原文，说明文字按语言翻译。
4. **以静态 parity 检查收口。** 使用 `rg` 对所有 locale 文件检查关键端点、字段和错误码，并运行 OpenSpec 校验；文档变更不新增运行时测试。

## Risks / Trade-offs

- [Risk] 本地化文档已有内容并非逐段对应 canonical → 只补缺失契约，不做整文件覆盖，并用关键 token parity 检查避免误删。
- [Risk] 翻译后的自然语言与实现细节漂移 → 所有路径、字段、状态码和示例以代码及 canonical 文档交叉核对。
- [Risk] 多文件更新遗漏某个语言版本 → 以 `apis/nexum*.md`、`events*.md`、`session*.md` 文件清单驱动检查。
