# Proposal

## Why

适配器实现已经支持 `contextWindow`、`maxOutputTokens`，Messages 协议还使用独立的 `maxTokens` 请求上限，但根 README、Integrations README 和模型适配器文档没有完整说明这些参数。多语言入口还把多个语言版本指向简体中文文档，导致功能、参数语义和文档导航不一致。

## What Changes

- 在英文、简体中文、繁体中文、日文、韩文、西班牙文和巴西葡萄牙文的模型适配器文档中说明容量参数、协议请求参数、默认值、运行时用途和两者区别。
- 在同一组文档中增加官方模型容量对照，保留代码中未核实的 `maxOutputTokens` 缺失状态，不猜测或补齐未知值。
- 在七种语言的 `packages/nexum-integrations` README 中增加精简参数参考和详细文档链接。
- 在根目录七种语言 README 中补充适配器参数入口，并将各语言链接指向对应语言文档。
- 只修改 Markdown 与 OpenSpec 计划资产，不修改运行时代码、公共 API、生成文件或依赖。

## Capabilities

### New Capabilities

无。该变更仅同步已有运行时行为的文档，不引入新的系统能力。

### Modified Capabilities

无。该变更不改变任何运行时需求或公共契约。

## Impact

受影响范围为根目录 README、`docs/capabilities/model-adapters.*`、`packages/nexum-integrations/README.*` 以及对应的 OpenSpec 计划文件。验证重点是字段覆盖、官方 preset 数量与容量值对齐、相对链接可解析和 Markdown 格式检查。
