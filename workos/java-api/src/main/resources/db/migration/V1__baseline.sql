-- Nexum WorkOS Phase 1 baseline
-- 约定：UUID 主键、UTC 时间（timestamptz）、软删除 deleted_at、并发版本 version

create table users (
  id uuid primary key default gen_random_uuid(),
  username varchar(64) not null,
  email varchar(191) not null,
  phone varchar(32),
  password_hash varchar(120) not null,
  nickname varchar(64) not null,
  avatar_url varchar(512),
  bio text,
  timezone varchar(64) not null default 'Asia/Shanghai',
  locale varchar(16) not null default 'zh-CN',
  status varchar(16) not null default 'active',
  failed_login_count int not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  default_organization_id uuid,
  default_workspace_id uuid,
  task_view varchar(16) not null default 'list',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0
);
create unique index ux_users_username on users (lower(username)) where deleted_at is null;
create unique index ux_users_email on users (lower(email)) where deleted_at is null;
create unique index ux_users_phone on users (phone) where phone is not null and deleted_at is null;

create table user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id),
  token_hash varchar(128) not null unique,
  device varchar(128),
  user_agent varchar(512),
  ip varchar(64),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index ix_user_sessions_user on user_sessions (user_id, revoked_at);

create table login_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  username varchar(191) not null,
  ip varchar(64),
  user_agent varchar(512),
  device varchar(128),
  success boolean not null,
  failure_reason varchar(64),
  risk_level varchar(16) not null default 'low',
  created_at timestamptz not null default now()
);
create index ix_login_logs_user on login_logs (user_id, created_at desc);
create index ix_login_logs_time on login_logs (created_at desc);

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name varchar(128) not null,
  code varchar(64) not null unique,
  logo_url varchar(512),
  contact_name varchar(64),
  contact_email varchar(191),
  industry varchar(64),
  timezone varchar(64) not null default 'Asia/Shanghai',
  locale varchar(16) not null default 'zh-CN',
  plan varchar(32) not null default 'free',
  max_users int not null default 50,
  max_projects int not null default 20,
  max_storage_bytes bigint not null default 5368709120,
  status varchar(16) not null default 'active',
  owner_user_id uuid not null,
  created_by uuid not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0
);

create table organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  user_id uuid not null references users (id),
  title varchar(64),
  role_code varchar(32) not null default 'member',
  status varchar(16) not null default 'active',
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index ux_org_members on organization_members (organization_id, user_id) where deleted_at is null;
create index ix_org_members_user on organization_members (user_id) where deleted_at is null;

create table departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  parent_id uuid,
  name varchar(128) not null,
  code varchar(64),
  leader_user_id uuid,
  status varchar(16) not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_departments_org on departments (organization_id) where deleted_at is null;

create table department_members (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments (id),
  user_id uuid not null references users (id),
  created_at timestamptz not null default now()
);
create unique index ux_department_members on department_members (department_id, user_id);

create table teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  department_id uuid,
  name varchar(128) not null,
  description text,
  leader_user_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_teams_org on teams (organization_id) where deleted_at is null;

create table team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams (id),
  user_id uuid not null references users (id),
  created_at timestamptz not null default now()
);
create unique index ux_team_members on team_members (team_id, user_id);

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(128) not null,
  code varchar(64) not null,
  description text,
  status varchar(16) not null default 'active',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index ux_workspaces_code on workspaces (organization_id, code) where deleted_at is null;

create table workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id),
  user_id uuid not null references users (id),
  role_code varchar(32) not null default 'member',
  created_at timestamptz not null default now()
);
create unique index ux_workspace_members on workspace_members (workspace_id, user_id);

create table roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  project_id uuid,
  code varchar(64) not null,
  name varchar(128) not null,
  description text,
  scope varchar(16) not null,
  is_system boolean not null default false,
  status varchar(16) not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz,
  deleted_at timestamptz
);
create unique index ux_roles_org_code on roles (organization_id, code) where organization_id is not null and deleted_at is null;
create unique index ux_roles_platform_code on roles (code) where organization_id is null and deleted_at is null;

create table permissions (
  code varchar(64) primary key,
  name varchar(128) not null,
  category varchar(32) not null
);

create table role_permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references roles (id),
  permission_code varchar(64) not null references permissions (code),
  data_scope varchar(32) not null default 'organization',
  created_at timestamptz not null default now()
);
create unique index ux_role_permissions on role_permissions (role_id, permission_code);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id),
  role_id uuid not null references roles (id),
  organization_id uuid,
  workspace_id uuid,
  project_id uuid,
  granted_by uuid,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  deleted_at timestamptz
);
create index ix_user_roles_user on user_roles (user_id) where deleted_at is null;

create table projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  workspace_id uuid not null references workspaces (id),
  name varchar(128) not null,
  code varchar(64) not null,
  description text,
  icon varchar(16),
  color varchar(16),
  type varchar(32) not null default 'general',
  owner_user_id uuid,
  status varchar(16) not null default 'planning',
  start_date date,
  end_date date,
  actual_end_date date,
  budget numeric(14, 2),
  progress int not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0
);
create unique index ux_projects_code on projects (workspace_id, code) where deleted_at is null;
create index ix_projects_org on projects (organization_id) where deleted_at is null;

create table project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id),
  user_id uuid not null references users (id),
  role_code varchar(32) not null default 'member',
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index ux_project_members on project_members (project_id, user_id) where deleted_at is null;

create table workflow_states (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id),
  code varchar(32) not null,
  name varchar(64) not null,
  color varchar(16) not null default '#64748b',
  category varchar(16) not null default 'todo',
  sort_order int not null default 0,
  is_initial boolean not null default false,
  is_final boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index ux_workflow_states on workflow_states (project_id, code);

create table workflow_transitions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id),
  from_state varchar(32) not null,
  to_state varchar(32) not null,
  require_comment boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index ux_workflow_transitions on workflow_transitions (project_id, from_state, to_state);

create sequence task_number_seq;

create table tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  project_id uuid not null references projects (id),
  number varchar(32) not null,
  title varchar(255) not null,
  description text,
  type varchar(32) not null default 'task',
  status varchar(32) not null default 'todo',
  priority varchar(16) not null default 'medium',
  creator_id uuid not null,
  assignee_id uuid,
  parent_id uuid,
  start_at timestamptz,
  due_at timestamptz,
  completed_at timestamptz,
  estimate_minutes int,
  spent_minutes int not null default 0,
  progress int not null default 0,
  position int not null default 0,
  is_favorite boolean not null default false,
  blocked_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  archived_at timestamptz,
  version bigint not null default 0
);
create unique index ux_tasks_number on tasks (project_id, number);
create index ix_tasks_project_status on tasks (project_id, status) where deleted_at is null;
create index ix_tasks_assignee on tasks (assignee_id, status) where deleted_at is null;
create index ix_tasks_due on tasks (due_at) where deleted_at is null;
create index ix_tasks_parent on tasks (parent_id) where parent_id is not null;

create table task_watchers (
  task_id uuid not null references tasks (id),
  user_id uuid not null references users (id),
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create table task_dependencies (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks (id),
  depends_on_task_id uuid not null references tasks (id),
  type varchar(16) not null default 'blocks',
  created_at timestamptz not null default now(),
  constraint ck_task_dependency_self check (task_id <> depends_on_task_id)
);
create unique index ux_task_dependencies on task_dependencies (task_id, depends_on_task_id);

create table tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid,
  name varchar(64) not null,
  color varchar(16) not null default '#2563eb',
  status varchar(16) not null default 'active',
  usage_count int not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index ux_tags_scope on tags (organization_id, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)) where deleted_at is null;

create table task_tags (
  task_id uuid not null references tasks (id),
  tag_id uuid not null references tags (id),
  created_at timestamptz not null default now(),
  primary key (task_id, tag_id)
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks (id),
  parent_id uuid,
  author_id uuid not null,
  content text not null,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_comments_task on comments (task_id, created_at) where deleted_at is null;

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  organization_id uuid,
  type varchar(48) not null,
  title varchar(255) not null,
  content text,
  resource_type varchar(32),
  resource_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index ix_notifications_user on notifications (user_id, is_read, created_at desc);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  actor_id uuid,
  actor_name varchar(64),
  module varchar(48) not null,
  action varchar(64) not null,
  object_type varchar(48),
  object_id varchar(64),
  before_summary text,
  after_summary text,
  ip varchar(64),
  user_agent varchar(512),
  request_id varchar(64),
  result varchar(16) not null default 'success',
  created_at timestamptz not null default now()
);
create index ix_audit_logs_org_time on audit_logs (organization_id, created_at desc);
create index ix_audit_logs_actor on audit_logs (actor_id, created_at desc);

create table reminders (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks (id),
  user_id uuid not null,
  organization_id uuid,
  kind varchar(32) not null,
  remind_at timestamptz not null,
  status varchar(16) not null default 'pending',
  attempts int not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index ux_reminders_slot on reminders (task_id, user_id, kind, remind_at);

create table job_executions (
  id uuid primary key default gen_random_uuid(),
  job_name varchar(64) not null,
  job_key varchar(191) not null,
  status varchar(16) not null default 'pending',
  attempts int not null default 0,
  max_attempts int not null default 3,
  last_error text,
  scheduled_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index ux_job_executions_key on job_executions (job_key);
create index ix_job_executions_status on job_executions (status, scheduled_at);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title varchar(255) not null,
  content text not null,
  level varchar(16) not null default 'info',
  audience varchar(16) not null default 'all',
  status varchar(16) not null default 'draft',
  pinned boolean not null default false,
  publish_at timestamptz,
  expire_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table system_configs (
  key varchar(64) primary key,
  value text not null,
  description varchar(255),
  updated_at timestamptz not null default now()
);

create table feature_flags (
  key varchar(64) primary key,
  enabled boolean not null default false,
  description varchar(255),
  scope varchar(16) not null default 'global',
  updated_at timestamptz not null default now()
);
