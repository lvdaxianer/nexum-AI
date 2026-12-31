# Design

页面已经通过 `subagents` 和 `subagentActivity` 持有直接子代理的可视化数据，因此不引入新的服务端状态源。`subagentTaskProgress` 将每个子代理映射为一个无依赖任务，并使用稳定的 `subagents:<parentSessionID>` 计划 ID。若存在带任务的真实 orchestration 计划，则继续使用该计划；只有在真实计划为空时才使用子代理回退，保证两种执行路径共享同一只读面板。
