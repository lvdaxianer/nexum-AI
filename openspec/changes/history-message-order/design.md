# Design

## Context

See `proposal.md` for the user-visible problem and scope. 当前 Server 的 `listSessionMessages` 已按持久化数组的 canonical 位置生成升序 `index`，但公共适配器直接透传响应，ChatSurface 的历史投影也直接消费数组顺序。外部 Runtime 或非默认适配器仍可能返回倒序页，因此两个边界都需要保持顺序不变量。

## Goals / Non-Goals

**Goals:**

- 在 ChatSurface 默认协议适配器返回历史页前复制并按 `index` 升序排序。
- 在历史消息投影入口再次按 `index` 升序排序，保证非默认适配器也不会倒序渲染。
- 保留分页元数据、消息对象引用内容、重复 `index` 的稳定相对顺序，以及现有工具结果与 assistant run 的关联规则。
- 用倒序输入测试证明最新回答不会跑到旧消息前面。

**Non-Goals:**

- 不修改 Protocol 消息类型、HTTP 路径、分页游标或 Server 已有的 canonical 历史查询逻辑。
- 不使用 `at` 或改变实时事件的时间排序策略来解决历史顺序问题。
- 不对未知或缺失 `index` 做静默修复；协议类型已保证 `index` 为数字。

## Decisions

### 在适配器边界做一次规范化

`createChatProtocolAdapter().loadHistory` 在 `readData` 完成后返回一个新 page，其中 `messages` 是按 `entry.index` 升序的浅复制数组，其余 page 字段保持原值。这样默认适配器向所有 ChatSurface 使用者提供稳定契约，不修改调用方输入，也不改变响应消息的内容。

备选方案是只修 Server。当前 Server 已经按历史切片顺序返回升序消息，但外部 Runtime 或代理层仍可能违约，因此单点修 Server 不能覆盖实际故障路径。

### 在投影入口保留防御性排序

`historyItemsFromMessages` 在 reduce 前创建按 `index` 升序的副本，再沿用现有逐条投影逻辑。这样自定义适配器、测试夹具和未来新的历史传输实现即使返回倒序，也不会让 UI 产生反向对话；排序在同一入口只做一次，不改变分页合并或实时项排序。

备选方案是依赖 `at` 重新排序。历史项都使用 `at = 0`，且没有可靠的服务端时间戳，因此无法区分历史项的先后，继续依赖它会保留根因。

### 以 index 作为唯一历史顺序键

排序比较器使用 `a.index - b.index`，JavaScript 的稳定排序保留相同 `index` 的输入相对顺序。协议已保证 index 是数字，因此不增加重复的运行时类型防御或改变公共类型。

## Risks / Trade-offs

- [Risk] 同一页消息通常已经有序，重复排序会增加一次 O(n log n) 成本 → 历史页上限为 100，且排序只发生在加载/投影边界，换取稳定契约和低复杂度。
- [Risk] 两层都排序可能看起来重复 → 适配器负责默认传输契约，投影负责组件对任意适配器的安全边界；两者职责不同，均保留回归测试。
- [Risk] 仅修客户端无法修复其他直接调用 Runtime 的消费者 → 本次不改 Server，因为当前实现和现有服务测试已证明其返回升序；若另一个 Runtime 的公共契约仍返回倒序，应在该 Runtime 发布独立修复。

## Migration Plan

1. 发布适配器和 ChatSurface 的排序修复，不需要数据迁移或 Protocol codegen。
2. 运行受影响包测试、类型检查和仓库级检查。
3. 启动 `packages/nexum-test` 的开发服务，使用倒序历史夹具进行浏览器冒烟验证；若服务端真实接口返回升序，额外通过测试夹具验证客户端防御路径。
4. 若需要回滚，回滚本次客户端提交即可，不影响存储数据、快照或 API 兼容性。
