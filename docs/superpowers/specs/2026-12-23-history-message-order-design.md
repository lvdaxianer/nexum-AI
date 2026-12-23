# 历史消息顺序修复设计

## 背景

历史消息带有递增的 canonical `index`，但部分 Runtime/适配器路径可能按倒序返回。ChatSurface 当前直接按数组顺序投影，而历史项统一使用 `at = 0`，因此最新助手回答可能出现在旧消息之前。当前仓库 Server 的消息分页实现已经按持久化顺序返回升序页，本次重点补齐客户端边界的契约防御。

## 方案

在 `@nexum/surface-adapter` 的默认 `loadHistory` 适配器中，对 `messages` 做浅复制并按 `index` 升序排序，保留原始分页元数据和消息内容。随后在 `@nexum/chat-surface` 的 `historyItemsFromMessages` 入口再次按 `index` 排序，确保自定义适配器或异常 Runtime 返回倒序时，视图仍按对话顺序渲染。

两层职责不同：适配器统一默认传输契约，ChatSurface 保护组件自身不依赖外部实现细节。排序不使用 `at`，不改变实时事件排序、分页游标或工具结果与 assistant run 的关联逻辑。

## 验证

- 适配器测试传入倒序历史响应，断言返回消息按 `index` 升序且分页字段不变。
- ChatSurface 投影测试传入倒序 user/assistant/tool 消息，断言渲染顺序与工具归属正确。
- 运行两个包的 Bun 测试和类型检查，再运行仓库级 `bun run check`。
- 启动本地示例服务并进行浏览器冒烟测试，确认历史对话首屏顺序正确。
