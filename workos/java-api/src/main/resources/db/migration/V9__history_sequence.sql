-- 状态历史增加单调序列号：审批耗时、待审批队列与「最后进入状态」判断不再依赖墙钟单调性。
-- 背景：多实例或宿主机 NTP 微调时，created_at 可能出现毫秒级回拨（演练中已观测到 1 例），
-- 导致 order by created_at desc 取到错误的历史行，进而算出错误甚至为负的审批耗时。
alter table task_status_history add column if not exists seq bigserial;

create index if not exists ix_tsh_task_seq on task_status_history (task_id, seq desc);
