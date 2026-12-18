-- 客户服务台与 SLA：客户账户、联系人、服务合同、SLA 策略、工单与 SLA 事件
create table customer_account (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(200) not null,
  code varchar(64) not null,
  industry varchar(64),
  health_score int not null default 80,
  status varchar(16) not null default 'active',
  owner_id uuid references users (id),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_customer_account_status check (status in ('active', 'inactive', 'churned')),
  constraint ck_customer_account_health check (health_score between 0 and 100)
);
create unique index ux_customer_account_code on customer_account (organization_id, code) where deleted_at is null;
create index ix_customer_account_owner on customer_account (organization_id, owner_id) where deleted_at is null;

create table customer_contact (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  customer_id uuid not null references customer_account (id),
  name varchar(120) not null,
  email varchar(200),
  phone varchar(64),
  title varchar(120),
  is_primary boolean not null default false,
  portal_enabled boolean not null default false,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0
);
create index ix_customer_contact_customer on customer_contact (organization_id, customer_id) where deleted_at is null;
create unique index ux_customer_contact_primary on customer_contact (customer_id) where is_primary and deleted_at is null;

create table service_contract (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  customer_id uuid not null references customer_account (id),
  contract_no varchar(64) not null,
  level varchar(32) not null default 'standard',
  start_date date,
  end_date date,
  response_minutes int not null default 240,
  resolve_minutes int not null default 2880,
  status varchar(16) not null default 'active',
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_service_contract_status check (status in ('draft', 'active', 'expired', 'terminated')),
  constraint ck_service_contract_minutes check (response_minutes > 0 and resolve_minutes > 0),
  constraint ck_service_contract_dates check (start_date is null or end_date is null or end_date >= start_date)
);
create unique index ux_service_contract_no on service_contract (organization_id, contract_no) where deleted_at is null;
create index ix_service_contract_customer on service_contract (organization_id, customer_id, created_at desc) where deleted_at is null;

create table sla_policy (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(160) not null,
  priority varchar(16) not null default 'medium',
  response_minutes int not null,
  resolve_minutes int not null,
  -- 工作时间：workdays 使用 ISO 星期（1=周一），start/end 为本地时间，timezone 为 IANA 时区
  calendar jsonb not null default '{"workdays": [1, 2, 3, 4, 5], "start": "09:00", "end": "18:00", "timezone": "Asia/Shanghai"}'::jsonb,
  enabled boolean not null default true,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_sla_policy_priority check (priority in ('low', 'medium', 'high', 'urgent')),
  constraint ck_sla_policy_minutes check (response_minutes > 0 and resolve_minutes > 0)
);
create index ix_sla_policy_match on sla_policy (organization_id, priority, enabled) where deleted_at is null;

create table support_ticket (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  number varchar(32) not null,
  title varchar(240) not null,
  description text,
  customer_id uuid references customer_account (id),
  contact_id uuid references customer_contact (id),
  source varchar(32) not null default 'portal',
  type varchar(32) not null default 'question',
  priority varchar(16) not null default 'medium',
  status varchar(24) not null default 'new',
  assignee_id uuid references users (id),
  queue varchar(64),
  sla_policy_id uuid references sla_policy (id),
  first_response_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  satisfaction_score int,
  satisfaction_comment text,
  paused_at timestamptz,
  paused_seconds int not null default 0,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_support_ticket_priority check (priority in ('low', 'medium', 'high', 'urgent')),
  constraint ck_support_ticket_status check (status in (
    'new', 'assigned', 'in_progress', 'waiting_customer', 'waiting_internal',
    'resolved', 'reopened', 'closed')),
  constraint ck_support_ticket_satisfaction check (satisfaction_score is null or satisfaction_score between 1 and 5),
  constraint ck_support_ticket_paused check (paused_seconds >= 0)
);
create unique index ux_support_ticket_number on support_ticket (organization_id, number) where deleted_at is null;
create index ix_support_ticket_status on support_ticket (organization_id, status, priority) where deleted_at is null;
create index ix_support_ticket_assignee on support_ticket (organization_id, assignee_id) where deleted_at is null;
create index ix_support_ticket_customer on support_ticket (organization_id, customer_id, created_at desc) where deleted_at is null;

create table sla_event (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  ticket_id uuid not null references support_ticket (id),
  policy_id uuid references sla_policy (id),
  kind varchar(16) not null,
  due_at timestamptz,
  happened_at timestamptz not null default now(),
  state varchar(16) not null default 'pending',
  detail text,
  -- 幂等键：同一组织内唯一，配合 on conflict do nothing 避免重复事件
  dedupe_key varchar(160) not null,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_sla_event_kind check (kind in ('response', 'resolve', 'pause', 'resume', 'breach', 'escalate')),
  constraint ck_sla_event_state check (state in ('pending', 'met', 'breached', 'applied', 'skipped')),
  constraint ux_sla_event_dedupe unique (organization_id, dedupe_key)
);
create index ix_sla_event_ticket_kind on sla_event (ticket_id, kind);
create index ix_sla_event_due on sla_event (organization_id, state, due_at);
