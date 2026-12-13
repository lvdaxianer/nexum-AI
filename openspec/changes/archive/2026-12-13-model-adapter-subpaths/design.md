# Design

## Context

当前 `@nexum/core` 已有协议中立的模型消息、模型端口、协议标识和快照契约；`@nexum/integrations` 中已有 Chat Completions、Messages 和 Provider catalog 实现，但模型运行时仍通过默认 Integration 注册表直接绑定协议实现。公共配置也主要保存 `protocol`、地址和模型，缺少 Adapter/Preset 的显式身份。

本变更必须保持现有单一 `@nexum/integrations` 包和依赖方向，不把官方 Provider 类型或实现放进 Core，也不能让 Application/Server 通过 Provider 名称分支选择请求格式。

## Goals / Non-Goals

**Goals:**

- 为 Adapter、Protocol、Preset 和模型能力定义可复用的标准契约。
- 通过 `adapterID` 选择实现、通过 `protocol` 校验线协议，禁止隐式回退。
- 在现有 `@nexum/integrations` 包内提供稳定 model-adapters subpath。
- 让官方 Adapter 和用户自定义 Adapter 使用同一注册端口。
- 内置安全的 Provider/Model Preset 元数据，支持用户覆盖模型和地址而不修改内置定义。
- 让凭证通过 `credentialRef` 或现有凭证端口进入请求边界。

**Non-Goals:**

- 本变更不新增 npm 包。
- 本变更不把 Provider SDK 作为运行时依赖引入 Core。
- 本变更不实现所有 Provider 的远程模型目录自动同步。
- 本变更不改变 Session 执行、重试或流式语义。
- 本变更不要求一次性提供音频、图像生成或 Embedding 适配器。

## Decisions

### Decision: Adapter ID 与 Protocol ID 分离

模型配置保存 `adapterID`、`presetID` 和 `protocol`。Registry 先按 Adapter ID 找到实现，再校验 Protocol；同一 Protocol 可以由多个 Adapter 实现。这样不会把“协议标准”误当成“Provider 实现”，也不会因为 Provider 名称猜测线格式。

备选方案是只保留 `protocol` 并让协议注册表承载 Provider profile，但这无法表达多个实现同一协议，也不利于用户注册自定义 Adapter，因此不采用。

### Decision: Preset 是 Adapter 的公开只读元数据

Preset 包含稳定 ID、展示信息、协议、默认地址、模型名、模型类型、输入输出模态、能力和凭证要求。用户覆盖值存入独立的模型配置，不回写 Preset。Preset 不携带 secret，运行时只通过凭证端口解析 `credentialRef`。

### Decision: 官方实现留在单包 subpath

官方协议实现和 Provider profile 放在 `@nexum/integrations` 的 `src/model-adapters` 下，并通过 `./model-adapters`、`./model-adapters/protocols/*` 和 `./model-adapters/providers/*` 暴露。根入口保留旧导出，避免现有调用方一次性迁移。

### Decision: Core 提供契约，Integration 提供实现

Core 导出 Adapter 接口、Registry、Preset 和标准模型语义；Integration 只依赖 Core 并实现 HTTP、SSE、Provider profile 和官方 Preset。Application 接收 Registry，不直接导入 Provider 实现细节。用户模块可只依赖 Core，或使用 Integration 的公共协议工具。

### Decision: 模型类型与能力分层

模型类型使用 `text-generation` 与 `multimodal-generation` 表示输入范围，输入输出模态单独描述，推理、工具调用、流式和结构化输出继续作为 capabilities。这样多模态模型仍可同时表达文本生成和工具调用。

## Risks / Trade-offs

- [兼容性] 配置增加 `adapterID`/`presetID` 可能影响旧配置 → 读取旧配置时根据默认兼容 Adapter 和 Protocol 补齐，并保持旧根入口导出。
- [扩展性] 用户 Adapter 的实现质量不可控 → Registry 只接收标准接口，未知 Adapter、协议不匹配和凭证缺失均在边界返回稳定错误。
- [模型元数据过时] 内置模型名可能随 Provider 变化 → Preset 作为可更新模块数据，现有用户配置保存实际模型和地址，不被静默替换。
- [包入口膨胀] Integration 包包含多个领域 → 使用明确 subpath 和按需导入；Application 不再依赖模型实现文件的内部路径。
- [敏感信息泄露] Provider profile 可能携带认证细节 → Preset 只保存凭证要求和语义鉴权配置，Catalog、日志和错误结果统一经过安全边界。

## Migration Plan

1. 在 Core 增加 Adapter/Preset 契约和 Registry，并为旧配置补齐兼容默认值。
2. 将现有协议实现迁移到 `src/model-adapters/protocols/*`，保留根入口兼容 re-export。
3. 将官方 Provider profile 和 Preset 迁移到 `src/model-adapters/providers/*`，Application 改为注入官方 Registry。
4. 扩展 Protocol/Server/Client 的安全模型配置和 Catalog 类型。
5. 增加用户 Adapter 注册、凭证缺失、协议不匹配、Preset 覆盖和 subpath 导入测试。
6. 在所有验证通过后同步主规格并归档 OpenSpec change。
