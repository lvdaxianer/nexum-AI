# Proposal

## Why

ChatSurface 的任务看板目前只读取 `orchestrations` 快照。直接通过 Subagent 并行执行时，页面已经能展示右侧子代理运行状态，但看板没有数据，因此用户看不到统一的任务进度入口。

## What Changes

- 将当前页面已有的直接子代理目录和活动消息投影为只读任务看板快照。
- 保留真实 orchestration 计划优先，避免同一执行链路重复展示。
- 为子代理投影增加状态、进度计数、活动文案和失败信息测试。

## Impact

- 修改 `packages/nexum-chat-surface/src/task-progress.ts` 和 `src/chat-surface.tsx`。
- 不新增 Protocol、Server API，不改变子代理控制权限。
