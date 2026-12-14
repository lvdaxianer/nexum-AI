# 执行前置失败终态收敛设计

## 背景

当前 Session 会在 admission 阶段先进入 `running` 并写入 execution claim。随后 Coding Loop 在进入模型调用前解析 Session 保存的模型快照；如果模型配置已被修改，快照解析会失败，但该失败发生在统一终态 `try/catch` 之前，导致 Promise 被静默观察、Session 保持 `running`，页面长期显示 Agent 正在回复。

## 设计

将统一异常边界覆盖到所有 admission 后执行步骤，包括 Session 读取、模型快照解析、历史加载、上下文准备和工具目录准备。生命周期发布器在这些步骤之前初始化，并先发布 `session.started` 与 `run.started`，随后由已有失败处理发布 `session.failed`、`run.usage`、`run.settled`，更新 Session 为 `failed`，并结算 execution claim。

前置失败不自动回退到新模型、不新增重试，也不改变公共 API。错误只使用现有 caller-safe failure code；模型配置、凭据和原始异常仍只留在内部诊断边界。正常完成、取消和超时路径保持不变。

## 验收

- 模型快照不可用时模型端口调用次数为零。
- 运行 Promise 以稳定模型不可用错误失败。
- Session 状态为 `failed`，execution 状态为 `failed`。
- 只产生一次失败结算事件，页面可以依据状态和事件退出运行态。
- Core 聚焦测试、包类型检查及仓库 `bun run check` 通过。
