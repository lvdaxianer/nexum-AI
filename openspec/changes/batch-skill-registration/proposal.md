# 批量 Skill 注册与 Session 清理一致性

当前 Skill 注册接口和 Runtime Tool 只处理单个 Skill，调用方需要重复请求，失败时也难以判断已复制的受控副本和元数据是否完整。Session Skill 删除还存在受控目录与元数据不一致的风险。

本变更为 Global/Session 注册增加数组输入，提供有界、幂等、可回滚的批量语义；同时修复 Session Skill 删除时的元数据一致性，并补充 REST、Runtime Tool、客户端和文档契约。

## 影响

- `@nexum/core`：增加批量注册相关类型和可选端口能力。
- `@nexum/application`：实现批量 Global/Session 注册、回滚和 Session 删除补偿。
- `@nexum/server`：REST 接口支持对象数组并返回数组结果。
- `@nexum-client`：提供 `registerMany` 和 `session.skills.addMany`。
- 文档与测试：补充请求格式、幂等/回滚/清理一致性说明。
