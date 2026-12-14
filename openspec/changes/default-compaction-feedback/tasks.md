# Tasks

## 1. Core 默认压缩与即时等待事件

- [x] 1.1 为内部演示 Runtime 增加默认 3000 压缩阈值，保留正数覆盖和 0 关闭语义，并用配置行为测试验证三种路径
- [x] 1.2 让 Core 在模型等待开始时立即发布一次现有 `assistant.thinking` 事件，保留周期心跳和取消清理，并用 Coding Loop 测试验证事件顺序与终态收敛

## 2. ChatSurface 运行反馈

- [x] 2.1 将运行开始和上下文压缩开始纳入 ChatSurface 运行态，复用现有上下文压缩执行节点和 thinking 动画，并用投影测试验证压缩期间可见、模型等待立即可见
- [x] 2.2 验证完成、失败、取消和事件重放不会遗留 thinking 动画或错误的运行态，并运行 ChatSurface 相关测试

## 3. 集成验证

- [ ] 3.1 运行受影响包测试、类型检查和 OpenSpec 校验，并用 live UI 发送旧 Session 验证默认压缩节点、思考动画和终态显示

## Workflow follow-up

- 完成代码审查、逐任务审计和集成分支验证。
- 归档 OpenSpec change 并确认归档后的规格完整。
