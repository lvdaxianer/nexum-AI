# 模型容量契约设计

## 目标

让官方模型和自定义模型都明确表达总上下文长度与最大输出长度，使压缩和输出预算基于同一份协议中立元数据，且不依赖 Provider 的远程 token 计数接口。

## 关键决策

1. `contextWindow` 是总上下文容量；`maxOutputTokens` 是单次输出上限。自定义模型两者必填、为正整数且前者不小于后者。
2. 官方 preset 的容量字段允许缺失，只填已核实的官方资料；不能用猜测值掩盖未知限制。
3. 发送前输出预算取 Provider 上限、当前剩余上下文和 128K 全局安全上限的最小值。
4. 已知容量的主动压缩阈值为有效输入容量的 80%，最小 8K；未知模型回退 8K，并通过 watermark 避免摘要后立刻重复压缩。
5. UI 和 Server 校验自定义输入；Server 是公共边界，Persistence 校验已提供字段并保留 legacy 缺失字段读取兼容。

## 非目标

- 不调用 `count_tokens`/`countTokens` 之类 Provider HTTP 接口。
- 不修改现有思考动画或另造压缩动画。
- 不把凭据写入 preset、catalog、snapshot 或错误消息。
