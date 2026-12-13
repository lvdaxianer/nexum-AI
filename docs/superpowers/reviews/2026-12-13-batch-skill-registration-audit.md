# 批量 Skill 注册与 Session 清理一致性审计

## 代码审查报告

### 修改范围

- Core/Application：增加 Global/Session 批量注册端口、输入边界、幂等冲突判断和失败回滚。
- Server/Client/Runtime Tool：增加数组请求、`registerMany`、`addMany`、`register_many` 和 `add_many`。
- Session 生命周期：删除时维护元数据与受控副本一致；刷新时清理外部删除造成的孤儿元数据。
- 文档与测试：同步 REST、客户端、Runtime Tool 和 OpenSpec 契约，补充批量、权限、绝对路径和一致性回归测试。

### 13.1 正确性

通过。批次在写入前完成数量、重复名称、来源和同名 digest 校验；已有同 digest 项幂等成功，冲突项拒绝整批。失败只回滚本批次新建项。

### 13.2 一致性与恢复

通过。Session 删除先删除元数据；元数据写入失败时受控目录保持不变，受控目录删除失败时恢复元数据。`refreshFor` 会移除已不存在受控路径对应的元数据。

### 13.3 安全边界

通过。REST 和 Runtime Tool 均要求源目录使用绝对路径，受控目录仍由 `skillRoot` 派生；批量操作沿用显式 scope 和权限规则，限制为最多 64 项。

### 13.4 API 兼容性

通过。单对象请求和单项操作保持兼容；数组请求和批量客户端方法是增量能力。批量错误映射为稳定的 `NEXUM_*` 错误码。

### 13.5 并发与事务边界

通过。Registry 复用已有串行生命周期锁；批量复制按顺序提交，预校验并发执行，回滚仅针对本批次创建的项。

### 13.6 可观测性

通过。REST 批量成功逐项发布 Skill 更新事件，失败返回稳定错误码；未返回源文件内容或敏感文件内容。

### 13.7 测试充分性

通过。覆盖 Global/Session 批量成功、Global 中途失败回滚、Session 元数据删除失败、外部删除后的刷新清理、Runtime Tool、REST 和 Client。

### 13.8 文档与规范

通过。REST API、客户端模块、Skill 能力说明和 OpenSpec 已同步；OpenSpec 严格校验及文档校验通过。

### 13.9 工程质量

通过。未引入额外依赖，保留现有单项 API；`git diff --check`、专项测试和全量检查通过。

### 总体评价

实现满足批量注册和 Session Skill 删除一致性目标，可以合并到 `develop`。

### 需要修复的问题

无阻塞问题。
