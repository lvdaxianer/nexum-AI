# Proposal

## Why

模型服务面板当前混用原生下拉框、输入框和自定义抽屉，交互行为与已使用的 Kobalte 组件不一致。统一到 Kobalte 可以补齐键盘导航、焦点管理、弹层关闭和表单状态表达，同时保持现有模型适配器配置能力。

## What Changes

- 将通用右侧 Drawer 改为基于 Kobalte Dialog 的实现，保留现有标题、描述、遮罩和右侧布局。
- 将模型服务面板的下拉选择改为 Kobalte Select，覆盖模型来源、Provider/Adapter、模型 preset、协议和模型类型。
- 将模型服务面板的文本输入改为 Kobalte TextField，保留地址、模型、凭据、错误和只读 preset 状态。
- 保留现有语义化按钮和业务保存状态，因为 Kobalte 没有需要引入的 Button 原语。
- 增加键盘、焦点、选择和保存流程的 UI smoke 验证。

## Capabilities

### New Capabilities

（无，纯 UI 组件实现重构。）

### Modified Capabilities

（无，模型适配器协议和运行时行为不变。）

## Impact

- 代码：`packages/nexum-test/src/drawer.tsx`、模型服务面板所在的 `main.tsx`、相关样式和 smoke 测试。
- 依赖：复用现有 `@kobalte/core`，不新增组件库依赖。
- API：无 API 或协议变更。
