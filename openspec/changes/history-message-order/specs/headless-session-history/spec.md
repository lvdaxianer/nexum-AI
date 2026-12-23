# Spec Delta

## MODIFIED Requirements

### Requirement: 服务可以分页返回 Session canonical 消息历史

服务 SHALL 为已存在的 Session 提供只读的分页消息历史查询，并返回消息顺序、分页游标、快照标识和是否还有更早消息。历史页中的消息 SHALL 按 canonical `index` 升序返回；分页游标仍 SHALL 表示向更早历史移动，而不改变页内的升序表达。Fork 创建的 Session SHALL 暴露源 Session 的 canonical 消息历史副本，并使用自己的历史快照。

#### Scenario: 查询最新一页消息

- **WHEN** 客户端以合法 Session ID 查询消息历史且未提供向前游标
- **THEN** 服务返回该 Session 最新的一页 canonical 消息、快照标识、下一页游标和 `hasMore` 状态
- **AND** 该页中的消息按 `index` 升序排列

#### Scenario: 查询更早一页消息

- **WHEN** 客户端携带服务返回的向前游标和快照标识再次查询
- **THEN** 服务返回紧邻当前页之前的消息，且不会重复当前页中的消息
- **AND** 该页中的消息仍按 `index` 升序排列

#### Scenario: Fork 后读取历史副本

- **WHEN** 客户端查询刚刚 Fork 的 Session 历史
- **THEN** 服务返回与源 Session 等价的 canonical 消息顺序
- **AND** 返回的历史快照、Session ID 和后续写入均属于新 Session

#### Scenario: 历史快照过期

- **WHEN** 上下文压缩或其他写入使客户端持有的历史快照失效
- **THEN** 服务返回稳定的快照过期错误，客户端丢弃旧游标并从最新页重新加载

#### Scenario: 查询不存在的 Session

- **WHEN** 客户端使用不存在的 Session ID 查询消息历史
- **THEN** 服务返回稳定的资源不存在错误，不泄露文件路径或内部异常
