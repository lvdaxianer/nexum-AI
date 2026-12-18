-- 工时、审批、容量、分配与费率
create table worklog (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  project_id uuid not null references projects (id),
  task_id uuid references tasks (id),
  user_id uuid not null references users (id),
  work_date date not null,
  minutes int not null,
  description text,
  work_type varchar(32) not null default 'task',
  cost_center varchar(64),
  billable boolean not null default true,
  status varchar(16) not null default 'draft',
  overflow_reason text,
  idempotency_key varchar(128),
  is_reversal boolean not null default false,
  reversal_of uuid references worklog (id),
  approved_by uuid references users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_worklog_minutes check (minutes <> 0),
  constraint ck_worklog_status check (status in ('draft', 'submitted', 'approved', 'rejected', 'reversed'))
);
create index ix_worklog_org_date on worklog (organization_id, work_date desc) where deleted_at is null;
create index ix_worklog_project on worklog (project_id, work_date desc) where deleted_at is null;
create index ix_worklog_user on worklog (organization_id, user_id, work_date desc) where deleted_at is null;
create unique index ux_worklog_idempotency on worklog (organization_id, idempotency_key)
  where idempotency_key is not null and deleted_at is null;

create table worklog_approval (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  worklog_id uuid not null references worklog (id),
  decision varchar(16) not null,
  comment text,
  actor_id uuid references users (id),
  created_at timestamptz not null default now(),
  constraint ck_worklog_approval_decision check (decision in ('approve', 'reject'))
);
create index ix_worklog_approval on worklog_approval (worklog_id, created_at desc);

create table resource_capacity (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  user_id uuid not null references users (id),
  team_id uuid references teams (id),
  workday_minutes int not null default 480,
  availability_pct numeric(5, 2) not null default 100,
  effective_from date not null default current_date,
  effective_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint ck_capacity_pct check (availability_pct >= 0 and availability_pct <= 100),
  constraint ck_capacity_minutes check (workday_minutes > 0 and workday_minutes <= 1440)
);
create index ix_capacity_org_user on resource_capacity (organization_id, user_id, effective_from desc) where deleted_at is null;

create table resource_allocation (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  user_id uuid not null references users (id),
  project_id uuid not null references projects (id),
  start_date date not null,
  end_date date not null,
  planned_minutes int not null,
  role varchar(64),
  status varchar(16) not null default 'planned',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_allocation_range check (end_date >= start_date),
  constraint ck_allocation_minutes check (planned_minutes > 0),
  constraint ck_allocation_status check (status in ('planned', 'confirmed', 'locked', 'cancelled'))
);
create index ix_allocation_org_user on resource_allocation (organization_id, user_id, start_date, end_date) where deleted_at is null;
create index ix_allocation_project on resource_allocation (project_id, start_date) where deleted_at is null;

create table rate_card (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  user_id uuid references users (id),
  team_id uuid references teams (id),
  hourly_rate numeric(18, 2) not null,
  currency varchar(8) not null default 'CNY',
  effective_from date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint ck_rate_positive check (hourly_rate >= 0)
);
create index ix_rate_card_org on rate_card (organization_id, user_id, effective_from desc) where deleted_at is null;
