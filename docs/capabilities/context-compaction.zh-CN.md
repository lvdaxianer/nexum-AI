# 上下文压缩

[English](context-compaction.md) · [繁體中文](context-compaction.zh-TW.md) · [日本語](context-compaction.ja-JP.md) · [한국어](context-compaction.ko-KR.md) · [Español](context-compaction.es.md) · [Português (Brasil)](context-compaction.pt-BR.md)

Nexum 会在模型请求前本地估算模型可见输入；达到阈值时先压缩上下文。阈值会根据模型窗口动态计算，不调用供应商 tokenizer 或远程 token 计算接口。

## 默认策略

对于提供了可靠上下文窗口的模型：

```text
outputReserve = 有效且小于 contextWindow 的 maxOutputTokens
                否则 floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

示例：`16,000` 窗口得到 `10,240` 阈值；`32,000` 窗口且最大输出 `4,000` 得到 `22,400` 阈值。

适配器没有提供有效窗口时，假定总上下文为 `256,000 token`，并预留 `76,800 token`（30%）作为最大输出；由此得到 `143,360 token` 的压缩阈值。这些都是策略值，不代表供应商真实 tokenizer 或窗口大小。

## 计算范围

本地估算覆盖模型实际可见的系统消息、用户消息、助手文本、思考内容、工具调用、工具结果、工具定义、工具选择、附件和协议开销。图片、音频、文件使用有界估算，不把 base64 编码长度直接当作普通文本。适配器或协议可以提供更精确的本地估算，但必须同步执行且不能联网。

这个估算用于准入和压缩，不用于计费；它可能与供应商最终 usage 不同，并且会偏保守。

## 适配器协议

适配器可以在 preset 中声明已验证的 `contextWindow` 与 `maxOutputTokens`。应用层把它们写入不可变的 Session 模型快照，Core 后续每一步都使用快照。未知或非法值安全回退，不需要也不允许调用远程 token 计算接口。

显式 `compactionThreshold` 仍然可用：正数覆盖自动计算；`0`、负数或非有限数关闭自动压缩；供应商报告上下文溢出时仍可强制压缩。

## 执行与界面状态

自动压缩发生在下一次模型步骤之前：Core 本地估算，发布 `context.compaction.started`，生成摘要并保留最近消息，再发布 `context.compaction.completed` 或 `context.compaction.failed`，随后继续模型步骤。界面应复用现有的思考/进度动画，压缩期间不能只显示空白。

旧 Session 快照没有容量字段时仍兼容，使用 `256,000 token` 上下文、`76,800 token` 输出预留和同一套本地估算器。
