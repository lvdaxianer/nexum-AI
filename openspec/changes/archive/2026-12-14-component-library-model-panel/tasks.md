# Tasks

## 1. 交互测试基线

- [x] 1.1 为模型服务面板增加 Kobalte Select/TextField 的键盘、焦点和表单状态 smoke 场景，并确认测试在改造前能暴露原生控件差异。

## 2. 组件库迁移

- [x] 2.1 将通用 Drawer 迁移到 Kobalte Dialog，验证遮罩、ESC、关闭按钮和焦点恢复行为。
- [x] 2.2 将模型服务面板的选择器迁移到 Kobalte Select，保留 preset/custom 状态联动并验证保存请求字段不变。
- [x] 2.3 将模型服务面板的文本输入迁移到 Kobalte TextField，保留错误、只读、凭据和 pending 状态。
- [x] 2.4 补齐 Select、TextField、Dialog 的局部样式和移动端弹层边界，验证无横向溢出与可见焦点。

## 3. 集成验证

- [x] 3.1 运行页面构建、lint、typecheck 和隔离端口 UI smoke，确认通用抽屉使用方没有回归。
- [x] 3.2 完成代码审查、工作流审计并提交合并到 `develop`，验证远端分支包含提交。

## Workflow follow-up

- 组件库迁移完成后归档本 OpenSpec change，并验证归档结果。
