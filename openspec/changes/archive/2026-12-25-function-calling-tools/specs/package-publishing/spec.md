# Spec Delta

## MODIFIED Requirements

### Requirement: Modular subpath exports

公共 `nexum-ai` 包 MUST 为已支持的模块提供稳定 subpath exports，并且每个 subpath MUST 指向编译后的 JavaScript 和对应 TypeScript 声明；需求编排 Plugin MUST 作为 `nexum-ai/requirement-orchestration` 随主包发布；Function Calling MUST 作为 `nexum-ai/function-calling` 及其内置 Tool Group subpaths 随主包发布；可嵌入聊天 UI 还 MUST 提供 `chat-surface` 配套 CSS subpath，且不得发布完整工作台 `surfaces` subpath。

#### Scenario: Import a runtime module
- **WHEN** 用户从 `nexum-ai/core`、`nexum-ai/application`、`nexum-ai/client` 或 `nexum-ai/server` 导入公开 API
- **THEN** 运行时解析到 `dist` 中的 JavaScript，类型解析到对应的 `.d.ts`，不得解析到 `src`

#### Scenario: Import persistence variants
- **WHEN** 用户从 `nexum-ai/persistence/memory`、`nexum-ai/persistence/file` 或 `nexum-ai/persistence/sqlite` 导入适配器
- **THEN** 对应实现、类型和运行时外部依赖均可从同一个 `nexum-ai` 包安装结果中解析

#### Scenario: Import the requirement orchestration plugin
- **WHEN** 用户从 `nexum-ai/requirement-orchestration` 导入需求编排 Plugin 的公开工厂
- **THEN** 运行时解析到 tarball 内的编译 JavaScript，类型解析到对应的 `.d.ts`，不要求安装或访问任何 `@nexum/*` workspace 包

#### Scenario: Import the Function Calling root module
- **WHEN** 用户从 `nexum-ai/function-calling` 导入公共 Tool、Group 和 Registry 契约
- **THEN** 运行时解析到 tarball 内的编译 JavaScript，类型解析到对应的 `.d.ts`，不要求安装或访问任何 `@nexum/*` workspace 包

#### Scenario: Import a Function Calling Tool Group
- **WHEN** 用户从 `nexum-ai/function-calling/csv` 或其他已支持的 Tool Group subpath 导入预制工具
- **THEN** 运行时解析到对应的编译模块和声明文件，且该导入不会自动将 Tool 注入 Agent Catalog

#### Scenario: Import the embeddable surfaces module
- **WHEN** 用户从历史发布包检查 `surfaces` subpath
- **THEN** 该旧工作台入口不再作为当前发布契约提供，迁移到 `nexum-ai/chat-surface`

#### Scenario: Import the public Chat Surface
- **WHEN** 用户从 `nexum-ai/chat-surface` 及 `nexum-ai/chat-surface/styles.css` 导入组件和样式
- **THEN** 运行时、类型声明和 CSS 均解析到 tarball 内的编译产物，不要求安装或访问任何 `@nexum/*` workspace 包

#### Scenario: Reject the internal workbench subpath
- **WHEN** 用户检查发布 manifest 或尝试解析 `nexum-ai/surfaces`
- **THEN** manifest 不包含该 subpath，发布包不提供完整工作台入口
