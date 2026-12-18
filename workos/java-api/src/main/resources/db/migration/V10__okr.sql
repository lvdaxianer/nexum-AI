-- 目标 / OKR：周期、目标树、关键结果、进度历史、检查、评分、复盘
create table okr_cycle (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(160) not null,
  period_type varchar(16) not null default 'quarter',
  start_date date not null,
  end_date date not null,
  status varchar(16) not null default 'draft',
  locked_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_okr_cycle_range check (end_date >= start_date),
  constraint ck_okr_cycle_status check (status in ('draft', 'open', 'locked', 'scoring', 'review', 'archived'))
);
create unique index ux_okr_cycle_name on okr_cycle (organization_id, lower(name)) where deleted_at is null;
create index ix_okr_cycle_org on okr_cycle (organization_id, start_date desc) where deleted_at is null;

create table goal (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  cycle_id uuid references okr_cycle (id),
  parent_goal_id uuid references goal (id),
  title varchar(240) not null,
  description text,
  level varchar(16) not null default 'team',
  owner_id uuid references users (id),
  visibility varchar(16) not null default 'organization',
  priority varchar(16) not null default 'medium',
  status varchar(16) not null default 'draft',
  progress numeric(6, 2) not null default 0,
  budget numeric(18, 2),
  risk_level varchar(16),
  start_date date,
  end_date date,
  review_json text,
  reviewed_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_goal_status check (status in ('draft', 'active', 'at_risk', 'achieved', 'missed', 'archived')),
  constraint ck_goal_level check (level in ('platform', 'organization', 'department', 'team', 'project', 'personal', 'temporary')),
  constraint ck_goal_progress check (progress >= 0 and progress <= 100)
);
create index ix_goal_org_cycle on goal (organization_id, cycle_id, status) where deleted_at is null;
create index ix_goal_parent on goal (parent_goal_id) where deleted_at is null;
create index ix_goal_owner on goal (organization_id, owner_id) where deleted_at is null;

create table key_result (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  goal_id uuid not null references goal (id),
  title varchar(240) not null,
  metric_type varchar(16) not null default 'numeric',
  start_value numeric(18, 4) not null default 0,
  target_value numeric(18, 4) not null default 100,
  current_value numeric(18, 4) not null default 0,
  unit varchar(24),
  trend varchar(16) not null default 'up',
  confidence int not null default 70,
  weight numeric(6, 2) not null default 1,
  linked_task_id uuid references tasks (id),
  linked_project_id uuid references projects (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_kr_metric check (metric_type in ('numeric', 'percent', 'binary', 'milestone', 'score')),
  constraint ck_kr_confidence check (confidence >= 0 and confidence <= 100)
);
create index ix_kr_goal on key_result (goal_id) where deleted_at is null;

create table key_result_update (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  key_result_id uuid not null references key_result (id),
  previous_value numeric(18, 4) not null,
  new_value numeric(18, 4) not null,
  note text,
  actor_id uuid references users (id),
  created_at timestamptz not null default now()
);
create index ix_kr_update on key_result_update (key_result_id, created_at desc);

create table goal_check_in (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  goal_id uuid not null references goal (id),
  summary text not null,
  confidence int not null default 70,
  risks text,
  actions text,
  actor_id uuid references users (id),
  created_at timestamptz not null default now()
);
create index ix_goal_checkin on goal_check_in (goal_id, created_at desc);

create table goal_score (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  goal_id uuid not null references goal (id),
  score numeric(5, 2) not null,
  comment text,
  reviewer_id uuid references users (id),
  created_at timestamptz not null default now(),
  constraint ck_goal_score_range check (score >= 0 and score <= 100)
);
create index ix_goal_score on goal_score (goal_id, created_at desc);
