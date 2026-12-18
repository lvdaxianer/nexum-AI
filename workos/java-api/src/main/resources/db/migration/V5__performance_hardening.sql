-- Phase 3 / 阶段 C：压测与容量加固
-- 1) 幂等键（POST 重试安全）
-- 2) 高频读路径索引（SSE 增量拉取、深分页、提醒扫描）
-- 说明：任务评论 (task_id, created_at)、作业队列 (status, scheduled_at) 已有等价索引，此处不重复创建

create table idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id),
  scope varchar(64) not null,
  idem_key varchar(128) not null,
  request_hash varchar(64) not null,
  status varchar(16) not null default 'in_progress',
  status_code int,
  response_body text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz not null
);
create unique index ux_idempotency_scope_key on idempotency_keys (user_id, scope, idem_key);
create index ix_idempotency_expiry on idempotency_keys (expires_at);

-- SSE 增量推送：按用户 + 创建时间升序扫描
create index if not exists ix_notifications_user_created on notifications (user_id, created_at asc);
-- 任务深分页与列表排序
create index if not exists ix_tasks_project_created on tasks (project_id, created_at desc)
  where deleted_at is null;
-- 提醒扫描：只关心待发送提醒
create index if not exists ix_reminders_pending on reminders (remind_at asc)
  where status = 'pending';
