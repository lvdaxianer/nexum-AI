-- ============================================================
-- 阶段 E：企业项目交付中心
-- 新增：里程碑、附件元数据、审批记录、状态历史、导出任务
-- 扩展：审批门禁（workflow_transitions.requires_approval）、
--       通知去重键（notifications.dedupe_key）、交付相关权限
-- ============================================================

-- 1) 里程碑 -------------------------------------------------
create table milestones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null references projects (id),
  name varchar(128) not null,
  description text,
  due_at timestamptz,
  status varchar(16) not null default 'planned',
  sort_order int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0
);
create index ix_milestones_project on milestones (project_id, sort_order) where deleted_at is null;
create unique index ux_milestones_name on milestones (project_id, name) where deleted_at is null;

alter table tasks add column milestone_id uuid references milestones (id);
create index ix_tasks_milestone on tasks (milestone_id) where milestone_id is not null;
-- 逾期/即将逾期扫描与项目时间窗统计
create index ix_tasks_project_due on tasks (project_id, due_at) where deleted_at is null;

-- 2) 附件元数据（不存二进制，只存对象存储键与校验值） ----------
create table attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null references tasks (id),
  file_name varchar(255) not null,
  mime_type varchar(128) not null default 'application/octet-stream',
  size_bytes bigint not null,
  storage_key varchar(512) not null,
  checksum_sha256 varchar(64),
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_attachments_task on attachments (task_id, created_at desc) where deleted_at is null;

-- 3) 审批记录（幂等键唯一域 = 项目 + key） --------------------
create table approval_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null references projects (id),
  task_id uuid not null references tasks (id),
  from_status varchar(32) not null,
  to_status varchar(32) not null,
  action varchar(16) not null,
  actor_id uuid not null,
  actor_name varchar(128),
  reason text,
  idempotency_key varchar(128),
  duration_ms bigint,
  created_at timestamptz not null default now()
);
create unique index ux_approvals_idem on approval_records (project_id, idempotency_key)
  where idempotency_key is not null;
create index ix_approvals_task on approval_records (task_id, created_at desc);
create index ix_approvals_project_time on approval_records (project_id, created_at desc);

-- 4) 状态历史：SLA / 审批耗时 / 吞吐 / 失败率的计算基础 --------
create table task_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null references projects (id),
  task_id uuid not null references tasks (id),
  from_status varchar(32),
  to_status varchar(32) not null,
  actor_id uuid,
  actor_name varchar(128),
  reason text,
  source varchar(16) not null default 'manual',
  created_at timestamptz not null default now()
);
create index ix_tsh_task on task_status_history (task_id, created_at);
create index ix_tsh_project_time on task_status_history (project_id, created_at desc, to_status);

-- 5) 异步导出任务 -------------------------------------------
create table export_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null references projects (id),
  type varchar(32) not null,
  format varchar(8) not null default 'csv',
  status varchar(16) not null default 'queued',
  params jsonb not null default '{}'::jsonb,
  total_rows bigint not null default 0,
  exported_rows bigint not null default 0,
  file_path text,
  file_size_bytes bigint,
  attempts int not null default 0,
  max_attempts int not null default 3,
  error_message text,
  requested_by uuid not null,
  requested_by_name varchar(128),
  idempotency_key varchar(128),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  heartbeat_at timestamptz
);
create unique index ux_exports_idem on export_jobs (project_id, idempotency_key)
  where idempotency_key is not null;
create index ix_exports_status on export_jobs (status, created_at);
create index ix_exports_project on export_jobs (project_id, created_at desc);

-- 6) 审批门禁：标记必须走审批接口的状态迁移 -------------------
alter table workflow_transitions add column requires_approval boolean not null default false;
alter table workflow_transitions add column approval_action varchar(16);

-- 7) 通知去重键：不可重复投递 --------------------------------
alter table notifications add column dedupe_key varchar(160);
create unique index ux_notifications_dedupe on notifications (dedupe_key) where dedupe_key is not null;

-- 8) 交付相关权限 -------------------------------------------
insert into permissions (code, name, category) values
  ('task.approve', '审批任务', 'task'),
  ('task.attachment', '管理任务附件', 'task'),
  ('milestone.view', '查看里程碑', 'milestone'),
  ('milestone.manage', '管理里程碑', 'milestone'),
  ('project.export', '导出项目数据', 'project'),
  ('project.ops_view', '查看运营摘要', 'project')
on conflict (code) do nothing;

-- 9) 为既有项目补齐交付状态（草稿 / 待评审 / 已批准 / 待验收）
insert into workflow_states (project_id, code, name, color, category, sort_order, is_initial, is_final)
select p.id, v.code, v.name, v.color, v.category, v.sort_order, false, false
  from projects p
 cross join (values
   ('draft', '草稿', '#94a3b8', 'backlog', -1),
   ('pending_review', '待评审', '#f59e0b', 'review', 3),
   ('approved', '已批准', '#0ea5e9', 'in_progress', 4),
   ('pending_acceptance', '待验收', '#f97316', 'review', 5)
 ) as v(code, name, color, category, sort_order)
 where p.deleted_at is null
on conflict (project_id, code) do nothing;

-- 10) 补齐交付流转边，并把需要审批的边打上门禁
insert into workflow_transitions (project_id, from_state, to_state, require_comment)
select p.id, v.from_state, v.to_state, false
  from projects p
 cross join (values
   ('draft', 'pending_review'),
   ('pending_review', 'draft'),
   ('pending_review', 'approved'),
   ('approved', 'in_progress'),
   ('in_progress', 'pending_acceptance'),
   ('pending_acceptance', 'in_progress'),
   ('pending_acceptance', 'done')
 ) as v(from_state, to_state)
 where p.deleted_at is null
on conflict (project_id, from_state, to_state) do update set require_comment = workflow_transitions.require_comment;

-- 审批门禁：评审结论与验收结论必须由审批接口落地
insert into workflow_transitions (project_id, from_state, to_state, require_comment, requires_approval, approval_action)
select p.id, v.from_state, v.to_state, v.require_comment, true, v.approval_action
  from projects p
 cross join (values
   ('pending_review', 'approved', false, 'approve'),
   ('pending_review', 'draft', true, 'reject'),
   ('pending_acceptance', 'done', false, 'accept'),
   ('pending_acceptance', 'in_progress', true, 'reject')
 ) as v(from_state, to_state, require_comment, approval_action)
 where p.deleted_at is null
on conflict (project_id, from_state, to_state) do update
  set requires_approval = true,
      approval_action = excluded.approval_action,
      require_comment = excluded.require_comment;
