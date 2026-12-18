-- 表单定义、版本、字段，申请单与串行审批
create table form_definition (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(160) not null,
  description text,
  category varchar(32) not null default 'general',
  status varchar(16) not null default 'draft',
  approver_id uuid references users (id),
  current_version_id uuid,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_form_status check (status in ('draft', 'published', 'archived'))
);
create unique index ux_form_name on form_definition (organization_id, lower(name)) where deleted_at is null;

create table form_version (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  form_id uuid not null references form_definition (id),
  version_no int not null,
  status varchar(16) not null default 'draft',
  published_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  constraint ck_form_version_status check (status in ('draft', 'published', 'archived'))
);
create unique index ux_form_version_no on form_version (form_id, version_no);

create table form_field (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  form_version_id uuid not null references form_version (id),
  field_key varchar(64) not null,
  label varchar(160) not null,
  field_type varchar(32) not null default 'text',
  required boolean not null default false,
  options_json text,
  default_value text,
  visible_to varchar(32) not null default 'all',
  editable_by varchar(32) not null default 'applicant',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create unique index ux_form_field_key on form_field (form_version_id, field_key);

create table request_ticket (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  form_id uuid not null references form_definition (id),
  form_version_id uuid not null references form_version (id),
  title varchar(240) not null,
  values_json text not null default '{}',
  snapshot_json text not null default '{}',
  status varchar(16) not null default 'draft',
  applicant_id uuid not null references users (id),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_request_status check (status in ('draft', 'submitted', 'in_approval', 'approved', 'rejected', 'withdrawn', 'archived'))
);
create index ix_request_org_status on request_ticket (organization_id, status, created_at desc) where deleted_at is null;
create index ix_request_applicant on request_ticket (organization_id, applicant_id, created_at desc) where deleted_at is null;

create table approval_instance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  request_id uuid not null references request_ticket (id),
  form_version_id uuid not null references form_version (id),
  status varchar(16) not null default 'in_approval',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 0,
  constraint ck_instance_status check (status in ('in_approval', 'approved', 'rejected', 'withdrawn'))
);
create unique index ux_instance_request on approval_instance (request_id);
create index ix_instance_org on approval_instance (organization_id, status);

create table approval_node (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  instance_id uuid not null references approval_instance (id),
  node_order int not null,
  name varchar(120) not null,
  approver_id uuid references users (id),
  status varchar(16) not null default 'pending',
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 0,
  constraint ck_node_status check (status in ('pending', 'approved', 'rejected', 'skipped'))
);
create unique index ux_node_order on approval_node (instance_id, node_order);
create index ix_node_approver on approval_node (organization_id, approver_id, status);

create table approval_action (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  request_id uuid not null references request_ticket (id),
  node_id uuid references approval_node (id),
  actor_id uuid references users (id),
  action varchar(16) not null,
  comment text,
  created_at timestamptz not null default now(),
  constraint ck_action_type check (action in ('submit', 'approve', 'reject', 'delegate', 'withdraw'))
);
create index ix_action_request on approval_action (request_id, created_at asc);
