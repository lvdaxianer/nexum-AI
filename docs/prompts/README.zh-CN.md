# Nexum 提示词体系与关系矩阵

[English](README.md) · 简体中文 · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

本文说明 Nexum 的提示词、上下文和工具定义如何共同组成一次模型请求。
它回答三个问题：

1. 每一层提示词负责什么；
2. 各层之间如何叠加、隔离和覆盖；
3. 为什么复杂任务可以由模型理解后主动使用 subAgent，而不依赖需求文档中的固定关键词。

## 一、核心结论

Nexum 不是把所有内容拼成一段“大提示词”，而是把不同职责拆成多个来源，
在每次模型调用前临时组装：

```text
产品边界
  + 内置默认角色策略
  + 自定义全局角色策略
  + Session 级任务约束
  + 语言策略
  + Agent 模式策略
  + 本次激活的 Skill 指令
  + 项目上下文
  + canonical 历史与本次用户输入
  + 独立的 Tool Definition 工具契约
  = 一次模型请求
```

其中最重要的关系是：

- **内置默认角色策略是基础层，不能被自定义全局角色提示词删除。**
- **自定义全局角色提示词是追加层**，适合设置产品角色、回答风格和组织习惯。
- **Session 提示词是任务层**，只影响当前 Session，不改变 Runtime 的基础能力。
- **模型负责理解任务复杂度并决定是否委派。** Runtime 负责保证默认编排规则和 `subagent`、`subagent_fork` 工具始终可见，并负责执行、持久化和恢复。
- **工具定义不是 system prompt**，但它与提示词一起决定模型能否采取行动。

因此，“跨 Java、Node.js、前端、数据库和部署的复杂任务”不需要写入某个业务需求文档才能触发编排。默认角色策略已经告诉模型如何识别复杂度；工具目录和 Runtime 则保证模型识别后确实有能力委派。

## 二、提示词矩阵

| 层级 | 来源/文件 | 作用 | 作用域 | 注入时机 | 是否落盘 | 是否允许被覆盖 | 稳定来源 ID |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 产品边界 | `packages/nexum-core/src/prompts/product-context.txt` | 说明 Nexum 的产品边界、运行方式和基本交互语义 | 所有 Runtime / 所有模型调用 | 每次模型请求前 | 否 | 否，Runtime 基础层 | `runtime:product-context` |
| 内置默认角色 | `packages/nexum-core/src/prompts/default-role.txt` | 定义 Agent 角色、任务拆解、复杂度判断、subAgent 协作、验证和交付规则 | 所有 Runtime / 所有 Session | 每次模型请求前 | 否 | 否；自定义角色只追加 | `runtime:default-role` |
| 自定义全局角色 | `rolePrompt.update({ prompt })` | 设置业务角色、团队习惯、输出风格、通用约束 | 当前 Runtime 的所有 Session | 每次模型请求前 | 是，由 Role Prompt Store 持久化 | 不替换内置默认角色；可补充或收窄行为 | `runtime:custom-role` |
| Session 角色约束 | `sessionPrompt` / `session.update` | 设置当前会话的目标、范围、输出格式和任务偏好 | 当前 Session | 每次该 Session 模型请求前 | 是，作为 Session 元数据 | 不替换 Runtime 级提示词 | `session:prompt` |
| 语言策略 | `language-zh-CN.txt`、`language-en-US.txt`、`language-ja-JP.txt` | 约束回答语言、推理语言和本地化表达 | 当前 Session | 每次该 Session 模型请求前 | Session 保存 locale/profile；提示词本身临时注入 | 由 Session locale 决定，不由普通用户文本替换 | `runtime:language-profile` |
| Agent 模式 | `agent-mode-plan.txt` | 在 Plan 模式下约束工具范围、计划文件和只读规划行为 | 当前 Session 的当前运行 | Plan 模式每次模型请求前 | 模式状态落盘；提示词临时注入 | 仅在对应模式启用 | `runtime:agent-mode` |
| Skill 指令 | Skill 的 `SKILL.md` 及其声明 | 提供一个明确能力的领域规则、工作边界和调用说明 | 当前 Prompt 激活的 Skill | Prompt 受理并完成 Skill 解析后 | Skill 注册信息可持久化；指令正文默认不写入 Session 历史 | 只有显式激活且通过权限后才注入 | `skill:<skill-id>` |
| 项目上下文 | 项目上下文 Port 返回的 instruction/reference/skill 文件 | 提供仓库规则、项目背景和局部约束 | 当前 Session / 当前项目 | 每次模型请求前按需加载 | 默认不落 canonical 历史 | 由项目上下文来源和读取结果决定 | 来源自身的 `sourceID` |
| 历史消息 | Message Store 中的 canonical history | 保留用户、assistant、tool 和必要的 system 事实，支持继续、压缩和恢复 | 当前 Session | 每次模型请求前加载 | 是 | 不由临时提示词覆盖 | 消息自身来源 |
| 当前用户输入 | `prompt({ text })` | 表达本轮要完成的具体任务 | 当前 Prompt | Prompt admission 后进入 canonical history | 是 | 不适用 | 用户消息来源 |
| 动态运行提示 | `max-steps.txt`、`output-continuation.txt`、附件解释模板、压缩摘要 | 处理步骤上限、输出截断、附件理解和上下文压缩等运行状态 | 当前 step / 当前运行 | 只有满足条件时临时追加 | 只有压缩摘要会作为 canonical system message 保留 | 由 Runtime 状态触发 | 对应运行时来源 ID |
| Tool Definition | `local-tools.ts`、Skill/MCP/Plugin Tool Registry | 告诉模型有哪些能力、参数和调用边界 | 当前 Session / 当前模型请求 | 每个模型 step 前解析 | 否 | 显式目录不能移除内置编排工具 | 工具名，如 `subagent` |

## 三、实际装配顺序

一次普通 Build 模式的模型请求，大致按以下顺序形成：

```text
┌──────────────────────────────────────────────────────────┐
│ 1. runtime:product-context                               │
├──────────────────────────────────────────────────────────┤
│ 2. runtime:default-role                                  │
│    - 复杂任务识别                                         │
│    - 任务拆解                                             │
│    - subAgent 委派                                        │
│    - 主 Agent 汇总与验证                                  │
├──────────────────────────────────────────────────────────┤
│ 3. runtime:custom-role（存在时追加）                     │
├──────────────────────────────────────────────────────────┤
│ 4. session:prompt（存在时追加）                          │
├──────────────────────────────────────────────────────────┤
│ 5. runtime:language-profile                              │
├──────────────────────────────────────────────────────────┤
│ 6. runtime:agent-mode（Plan 模式时追加）                 │
├──────────────────────────────────────────────────────────┤
│ 7. skill:<skill-id>（本次 Prompt 激活的 Skill）           │
├──────────────────────────────────────────────────────────┤
│ 8. 项目上下文                                             │
├──────────────────────────────────────────────────────────┤
│ 9. canonical history + 当前用户输入                      │
└──────────────────────────────────────────────────────────┘

另行传入：Tool Definitions
  read / write / edit / shell / skill_registry / MCP / Plugin
  subagent / subagent_fork
```

项目上下文和历史消息会按 Runtime 的上下文恢复与去重规则重新排列；上图表达的是职责和优先层级，不承诺每个模型适配器使用完全相同的底层序列化格式。

## 四、各层之间如何协作

### 1. 默认角色 + 自定义全局角色

默认角色是 Runtime 的最小行为基线。自定义角色例如：

```text
所有回复使用中文；代码修改后必须给出验证结果。
```

最终效果是：

```text
默认角色策略
  + 自定义全局角色策略
```

自定义角色不会把默认角色替换成“只使用中文”这一句话，因此不会丢失复杂任务拆解和 subAgent 协作规则。

### 2. 全局角色 + Session 提示词

全局角色适合描述“这个 Runtime 通常如何工作”；Session 提示词适合描述“当前任务有什么特殊要求”。例如：

```text
全局角色：使用中文，代码必须经过测试。
Session：只处理 packages/nexum-core，不修改协议层。
```

它们的关系是：

```text
Runtime 通用行为
  + 当前 Session 的任务边界
  + 当前 Prompt 的用户目标
```

Session 提示词不会改变其他 Session，也不应该被用来复制完整的系统角色策略。

### 3. 默认角色 + Tool Definition

默认角色负责告诉模型“什么时候应该考虑委派”；Tool Definition 负责告诉模型“可以怎样委派”。两者缺一不可：

| 情况 | 模型能否稳定委派 |
| --- | --- |
| 有默认策略，没有 `subagent` 工具 | 模型知道应该委派，但无法执行 |
| 有 `subagent` 工具，没有默认策略 | 模型有工具，但可能不知道何时使用 |
| 默认策略和 `subagent` 工具都存在 | 模型可根据任务理解主动委派，Runtime 负责执行和恢复 |
| 显式 Workflow 目录过滤掉 `subagent` | 编排能力被意外削弱；Runtime 会自动补回内置编排工具 |

### 4. Skill / 项目上下文 / 历史消息

这三者都可能影响模型，但职责不同：

- Skill 是可激活的能力模块，解决“如何完成某类工作”；
- 项目上下文是当前代码库或工作目录的事实和规则，解决“在什么环境中工作”；
- 历史消息是已经发生过的交互和工具结果，解决“之前做了什么”。

不要把临时 Skill 指令或项目文件内容手工复制进全局角色提示词，否则会扩大所有 Session 的上下文并破坏隔离。

## 五、subAgent 的系统级触发链路

```text
用户提交复杂任务
        │
        ▼
Runtime 注入默认角色策略
        │  模型理解复杂度、依赖和可并行边界
        ▼
模型决定调用 subagent / subagent_fork
        │
        ▼
Tool Definition 校验参数与权限
        │
        ▼
Subagent Coordinator 创建独立子 Session
        │
        ├── 子任务运行、事件、权限和超时隔离
        ├── 并行子任务各自返回结果
        └── Runtime 推送安全结算摘要
        │
        ▼
主 Agent 汇总、比较、验证并交付
```

这里的“触发”是模型理解后的工具调用，不是 Runtime 对用户文本做简单关键词匹配。Runtime 的强制边界包括：

- 默认角色策略始终存在；
- `subagent` 和 `subagent_fork` 在可用时始终进入模型工具目录；
- 显式工具目录不能意外移除内置编排工具；
- 子代理创建、权限、取消、恢复、结算和父子 Session 关系由 Runtime 控制；
- 主 Agent 仍然必须审查子代理结果，不能只相信“已完成”文本。

## 六、应该把需求写在哪一层

| 需求类型 | 推荐位置 | 示例 |
| --- | --- | --- |
| 所有任务都遵守的 Agent 工作原则 | 内置默认角色或产品级 Runtime 配置 | 复杂任务先拆解，必要时主动委派并验证 |
| 所有 Session 的团队习惯 | 自定义全局角色 | 使用中文、遵守团队代码风格 |
| 当前会话的范围和交付格式 | Session 提示词 | 只修改前端，不改 API；最终输出变更清单 |
| 某一类专业工作的详细步骤 | Skill | 数据库迁移检查、接口审查、UI 可访问性检查 |
| 当前仓库的事实、目录规则和约束 | 项目上下文 | AGENTS.md、贡献指南、模块边界说明 |
| 当前用户真正要完成的事情 | 当前 Prompt | 实现登录、运行测试并修复失败项 |
| 可执行的能力和参数 | Tool Definition / Plugin / MCP | 文件读写、Shell、subAgent、外部服务 |

## 七、调试检查清单

当模型没有调用 subAgent 时，按以下顺序检查：

1. Runtime 是否启用了 `subagent` capability；
2. 当前模型请求是否包含 `runtime:default-role`；
3. 默认角色是否包含复杂任务和 subAgent 规则；
4. 当前工具目录是否包含 `subagent` 或 `subagent_fork`；
5. 是否配置了显式 Workflow 工具目录；
6. 自定义角色是否只是追加层，而不是覆盖默认角色；
7. 模型是否支持并实际返回 Tool Calling；
8. 子代理是否因权限、并发、深度、超时或父 Session 状态被拒绝；
9. 是否有 `subagent.started`、`subagent.failed`、`subagent.result.ready` 等事件可以定位链路。

## 八、相关实现

- 默认角色策略：[default-role.txt](../../packages/nexum-core/src/prompts/default-role.txt)
- Coding Loop 装配：[packages/nexum-core/src/index.ts](../../packages/nexum-core/src/index.ts)
- 本地工具定义：[packages/nexum-application/src/local-tools.ts](../../packages/nexum-application/src/local-tools.ts)
- Session 工具目录：[packages/nexum-application/src/session-tool-runtime.ts](../../packages/nexum-application/src/session-tool-runtime.ts)
- Subagent 使用说明：[快速入门](../../QUICKSTART.zh-CN.md#使用-subagent-子代理)
- Session 运行说明：[Session 能力文档](../capabilities/session.zh-CN.md)

