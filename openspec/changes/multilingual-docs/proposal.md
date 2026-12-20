# Proposal

## Why

本次 Runtime API 已增加 Prompt/Goal/interaction 控制和 SSE 游标恢复契约，但本地化 API 与事件文档没有同步，调用方会在不同语言版本之间看到不一致的路由、字段和恢复行为。现在补齐文档，避免 Web、CLI、ACP 集成时因语言版本落后而误用接口。

## What Changes

- 将 Prompt queue、Goal lifecycle、interaction reply 和 cursor-expired recovery 的公共契约同步到所有 `apis/nexum.*.md` 版本。
- 将 `afterEventID`、`Last-Event-ID` 首次连接、transport event `sequence = 0` 和 authoritative snapshot recovery 同步到所有 `docs/capabilities/events.*.md` 版本。
- 在 canonical Session 文档增加 Goal object lifecycle 说明，并同步到各语言版本。
- 保持端点、字段名、错误码和示例与当前 Server/Client 实现一致；不修改运行时代码或 API 行为。

## Capabilities

### New Capabilities

无。本次为既有 Runtime 能力的文档同步。

### Modified Capabilities

无。文档补充不改变系统行为，因此通过 `skip_specs: true` 跳过规格 delta。

## Impact

- 受影响文档：`apis/nexum*.md`、`docs/capabilities/events*.md`、`docs/capabilities/session*.md`。
- 不新增运行时依赖，不改变 Protocol、Server、Client 的实现或生成文件。
- 仅在 `agent-runtime` 的独立 task worktree 中修改，完成后合并回该分支。
