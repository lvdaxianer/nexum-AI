# 批量 Skill 注册与 Session 清理一致性设计

## 目标

支持一次请求注册多个 Skill，同时保证 Global/Session 受控目录、元数据和 Session binding 的生命周期一致。保留已有单个 Skill API，不改变当前调用方的行为。

## 方案

1. Global 和 Session 的现有注册接口接受单个对象或对象数组；客户端额外提供 `registerMany`/`addMany` 便于调用方获得明确的数组类型。
2. 批量注册使用有界数组、名称去重和逐项预校验。相同名称且摘要相同视为幂等成功；相同名称但内容不同拒绝整批，由单个 update 接口处理。
3. 预校验通过后顺序复制到受控目录。任意后续步骤失败，只回滚本批次新建的受控副本、元数据和 binding，不触碰已有幂等项。
4. Session 删除先持久化删除元数据，再删除受控副本；元数据删除失败时不触碰磁盘，受控副本删除失败时恢复元数据并返回失败。Session 刷新还会清理已被外部删除的受控副本对应的残留元数据，Session 清理入口继续执行最终 `deleteSession`，用于清除残留索引。
5. Runtime Tool 增加 `register_many` 和 `add_many`，沿用显式 `scope`、权限审批和 Session Skill 优先规则。

## 边界

- 每批最多 64 个 Skill。
- 输入路径必须是绝对路径的实际 Skill 目录，且包含有效 `SKILL.md`；复制后的运行时只读取 `skillRoot` 下的受控副本。
- 批量操作不覆盖已有不同内容的同名 Skill，避免部分更新无法安全回滚。
- 对外错误继续使用稳定的 `NEXUM_*` 错误码，不返回源文件内容或敏感路径。

## 验证

- Registry：两项成功、第二项失败回滚、同名摘要冲突拒绝。
- Session Runtime/API：两项绑定、批量失败不残留新副本/元数据/binding、删除失败时元数据可恢复。
- Runtime Tool：Global/Session 批量操作和参数边界。
- 执行相关 package 测试、`bun run check`、OpenSpec 严格校验和文档检查。
