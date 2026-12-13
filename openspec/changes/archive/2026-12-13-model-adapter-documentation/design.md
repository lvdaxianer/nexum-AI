# Design

## 文档边界

采用能力文档，而不是新增模块 API 文档。模块文档负责说明导入入口和模块职责；本页面负责解释模型适配器的概念、选择和完整使用流程。

## 入口设计

英文能力文档作为默认入口，中文页面保持镜像结构。文档中心的“Find a capability”增加 Model Adapters，Integrations 模块页增加显眼链接，模块索引不新增虚假的独立 npm 模块。

## 支持矩阵

文档按 Provider → Protocol → preset → model type/modalities/capabilities 展示，数据来自当前官方 profile。每个 Provider 说明鉴权方式和 base URL 只作为安全元数据，不展示真实凭据。

## 使用路径

文档提供三条路径：

1. 使用官方 preset：选择 catalog 条目并提交 `credentialRef`。
2. 使用兼容协议的自定义模型：填写 `baseUrl`、`model`、协议和模型元数据。
3. 使用非兼容服务：在宿主代码中实现 `NexumModelAdapter`，注册到显式 Registry，再注入 Application。

## 验证策略

文档示例只引用已存在的公开 API；模型清单通过源码核对；英文/中文页面使用相同章节；运行仓库文档校验脚本。
