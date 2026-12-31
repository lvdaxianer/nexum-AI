## ADDED Requirements

### Requirement: 任务看板兼容直接子代理执行

当当前 Session 没有带任务的 orchestration 计划、但存在可见的直接子代理目录时，ChatSurface MUST 将这些子代理投影为任务看板中的只读任务，并继续使用默认收起的任务看板入口展示进度。

#### Scenario: 直接子代理正在运行

- **WHEN** 页面收到一个或多个状态为 `starting` 或 `running` 的直接子代理
- **THEN** 任务看板展示这些子代理对应的运行中任务和当前活动文案

#### Scenario: 真实 orchestration 计划存在

- **WHEN** 页面同时拥有带任务的 orchestration 计划和直接子代理目录
- **THEN** 任务看板优先展示 orchestration 计划，不重复投影子代理任务
