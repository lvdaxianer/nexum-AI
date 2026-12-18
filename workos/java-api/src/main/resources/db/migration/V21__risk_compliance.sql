-- 风险登记册、控制项、合规证据与访问复核
-- 1) risk / risk_control / compliance_evidence：风险治理闭环，等级由概率×影响在后端计算
-- 2) access_review / access_review_item：访问权复核，revoke 决定需要真实回收或显式标记人工回收
-- 所有业务表统一带 organization_id 边界、软删除与乐观锁 version

create table risk (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  code varchar(64) not null,
  title varchar(240) not null,
  description text,
  category varchar(32) not null default 'operational',
  probability int not null default 3,
  impact int not null default 3,
  inherent_level varchar(16) not null default 'medium',
  residual_probability int not null default 3,
  residual_impact int not null default 3,
  residual_level varchar(16) not null default 'medium',
  owner_id uuid references users (id),
  mitigation text,
  contingency text,
  due_date date,
  status varchar(16) not null default 'identified',
  linked_project_id uuid references projects (id),
  linked_goal_id uuid references goal (id),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_risk_probability check (probability between 1 and 5),
  constraint ck_risk_impact check (impact between 1 and 5),
  constraint ck_risk_residual_probability check (residual_probability between 1 and 5),
  constraint ck_risk_residual_impact check (residual_impact between 1 and 5),
  constraint ck_risk_inherent_level check (inherent_level in ('low', 'medium', 'high', 'critical')),
  constraint ck_risk_residual_level check (residual_level in ('low', 'medium', 'high', 'critical')),
  constraint ck_risk_status check (status in ('identified', 'assessing', 'treating', 'accepted', 'transferred',
      'mitigated', 'expired', 'closed'))
);
create unique index ux_risk_org_code on risk (organization_id, code) where deleted_at is null;
create index ix_risk_org_status on risk (organization_id, status) where deleted_at is null;
create index ix_risk_org_due on risk (organization_id, due_date) where deleted_at is null;
create index ix_risk_org_level on risk (organization_id, inherent_level) where deleted_at is null;
create index ix_risk_owner on risk (organization_id, owner_id) where deleted_at is null;

-- 状态流转留痕：状态机注释与操作备注必须可追溯，不能只写审计摘要
create table risk_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  risk_id uuid not null references risk (id),
  from_status varchar(16),
  to_status varchar(16) not null,
  comment text,
  actor_id uuid references users (id),
  created_at timestamptz not null default now()
);
create index ix_risk_status_history on risk_status_history (risk_id, created_at desc);

create table risk_control (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  risk_id uuid not null references risk (id),
  code varchar(64) not null,
  title varchar(240),
  objective text,
  frequency varchar(32) not null default 'quarterly',
  owner_id uuid references users (id),
  reviewer_id uuid references users (id),
  evidence_type varchar(32) not null default 'document',
  effective_from date,
  effective_to date,
  status varchar(16) not null default 'planned',
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_risk_control_frequency check (frequency in ('continuous', 'daily', 'weekly', 'monthly', 'quarterly',
      'annual', 'ad_hoc')),
  constraint ck_risk_control_status check (status in ('planned', 'active', 'retired')),
  constraint ck_risk_control_effective_range check (effective_to is null or effective_from is null
      or effective_to >= effective_from)
);
create unique index ux_risk_control_org_code on risk_control (organization_id, code) where deleted_at is null;
create index ix_risk_control_risk on risk_control (risk_id, status) where deleted_at is null;
create index ix_risk_control_owner on risk_control (organization_id, owner_id) where deleted_at is null;

create table compliance_evidence (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  control_id uuid not null references risk_control (id),
  title varchar(240) not null,
  source varchar(120),
  file_ref varchar(512),
  sha256 varchar(64) not null,
  collected_at timestamptz not null default now(),
  collected_by uuid references users (id),
  retention_until date,
  locked boolean not null default false,
  locked_at timestamptz,
  locked_by uuid references users (id),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_evidence_sha256 check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint ck_evidence_locked check (
    (locked = false and locked_at is null and locked_by is null)
    or (locked = true and locked_at is not null))
);
create unique index ux_evidence_control_sha256 on compliance_evidence (control_id, sha256) where deleted_at is null;
create index ix_evidence_control on compliance_evidence (control_id, collected_at desc) where deleted_at is null;
create index ix_evidence_org_locked on compliance_evidence (organization_id, locked) where deleted_at is null;

create table access_review (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(240) not null,
  scope varchar(32) not null default 'organization',
  status varchar(16) not null default 'in_progress',
  due_date date,
  reviewer_id uuid references users (id),
  completed_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_access_review_status check (status in ('draft', 'in_progress', 'completed', 'cancelled'))
);
create index ix_access_review_org_status on access_review (organization_id, status) where deleted_at is null;
create index ix_access_review_reviewer on access_review (organization_id, reviewer_id) where deleted_at is null;

create table access_review_item (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  review_id uuid not null references access_review (id),
  subject_user_id uuid not null references users (id),
  permission_code varchar(64) not null,
  decision varchar(16) not null default 'pending',
  decided_by uuid references users (id),
  decided_at timestamptz,
  reason text,
  grant_source varchar(32),
  revoke_status varchar(16),
  revoke_detail text,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_access_review_item_decision check (decision in ('keep', 'revoke', 'pending')),
  constraint ck_access_review_item_decided check (
    (decision = 'pending' and decided_at is null and decided_by is null)
    or (decision <> 'pending' and decided_at is not null and decided_by is not null)),
  constraint ck_access_review_item_revoke_status check (revoke_status is null
      or revoke_status in ('revoked', 'manual_required', 'no_grant'))
);
create unique index ux_access_review_item_subject on access_review_item (review_id, subject_user_id, permission_code)
  where deleted_at is null;
create index ix_access_review_item_decision on access_review_item (review_id, decision) where deleted_at is null;
create index ix_access_review_item_subject_user on access_review_item (organization_id, subject_user_id)
  where deleted_at is null;
