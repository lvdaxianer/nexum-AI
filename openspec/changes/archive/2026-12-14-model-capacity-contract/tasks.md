# Tasks

## 1. Core 容量契约与压缩策略

- [x] 1.1 在 `packages/nexum-core` 为容量字段增加正整数和大小关系的失败测试，并验证官方 preset 缺失最大输出仍可注册；以 `cd packages/nexum-core && bun test test/model-adapter-registry.test.ts` 验证先红灯。
- [x] 1.2 在 `packages/nexum-core/src/model-adapter.ts` 复用共享容量校验，拒绝非整数和 `maxOutputTokens > contextWindow`，并以同一条定向测试验证通过。
- [x] 1.3 在 `packages/nexum-core/src/context-tokens.ts` 将已知窗口压缩比例改为 80%、未知窗口 fallback 改为 8K，并新增 `resolveNexumOutputTokenBudget`；以 `bun test test/context-token-standard.test.ts` 验证边界和“无远程调用”。
- [x] 1.4 在 Core Coding Loop 增加成功压缩后的 watermark，验证相同摘要不会连续调用 compaction，且 force recovery 仍可用；以 `bun test test/context-compaction.test.ts` 验证事件顺序。

## 2. Persistence、Server 与公共 Protocol

- [x] 2.1 在 Persistence 测试覆盖已提供容量的非法字段、超界字段和完整 round-trip，并确认失败时旧配置不变；以 `cd packages/nexum-persistence && bun test test/model-config.test.ts` 验证。
- [x] 2.2 在 Core/Persistence model input、stored definition 和 safe output 中贯通容量字段；公共 Server update/upsert 强制自定义容量，Persistence 保留 legacy 缺失字段读取兼容；以持久化定向测试验证。
- [x] 2.3 在 Server HTTP 入参校验和 catalog/config response 中贯通容量字段，保证错误不泄露凭据；以 `cd packages/nexum-server && bun test test/provider-catalog-api.test.ts` 验证。
- [x] 2.4 仓库实际客户端包为 `packages/nexum-client`，且没有 `generate` 脚本或 `packages/client` 路径；已通过根目录 `bun run check` 验证 Client 直接引用 Protocol 类型，无需手工改生成文件。

## 3. Official Integrations

- [x] 3.1 为 official adapter/catalog 测试增加已核实容量和未知 max output 的断言，并用 `cd packages/nexum-integrations && bun test test/official-adapters.test.ts test/provider-catalog.test.ts` 验证先红灯。
- [x] 3.2 在 `provider-profiles.ts` 写入已核实的官方容量：DeepSeek 1M/384K、OpenAI 1,050,000/128K、Anthropic 按型号 1M/128K 或 Haiku 200K/64K、Qwen/GLM/Gemini 已核实值；未核实字段保持缺失。
- [x] 3.3 确保 preset override、runtime snapshot 和 catalog 映射不丢容量，并运行 Integrations 定向测试验证通过。

## 4. Custom Model UI

- [x] 4.1 为普通自定义模型和自定义视觉模型增加 `contextWindow`、`maxOutputTokens` 两个 number 输入，均展示“必填”；以现有 UI smoke 测试验证控件存在。
- [x] 4.2 在 `main.tsx` 增加整数、正数、大小关系和字段聚焦校验，并把容量传给 model update/upsert；以 UI 定向测试验证缺失时不发请求。
- [x] 4.3 官方 preset 选择时从 preset 带入容量并只读展示；以 provider catalog/UI 类型检查验证官方和自定义路径不混淆。

## 5. Integration Verification

- [x] 5.1 运行所有受影响包的定向测试并修复回归：Core、Persistence、Integrations、Server、Test。
- [x] 5.2 从仓库根目录运行 `bun run check`，确认 lint/typecheck 通过。
- [x] 5.3 使用当前 CLI 对应的 `openspec validate --strict model-capacity-contract` 完成 OpenSpec 校验；仓库 CLI 没有 `verify` 子命令，严格校验已通过。

## Workflow follow-up

- 运行 code-review-spec，处理发现的问题。
- 提交 conventional commits，合并到 `develop`，再次核对根目录无关改动未被修改。
- 同步 delta specs 到主 specs 后归档 OpenSpec change。
