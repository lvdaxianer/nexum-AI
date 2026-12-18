-- Phase 2 / 阶段 B：企业级多租户与权限深化
-- 1) 组织邀请（待接受/已接受/已拒绝/已撤销/已过期）
-- 2) 成员数据范围（本人 / 项目 / 团队 / 部门 / 组织）
-- 3) 角色继承链
-- 4) 任务范围查询索引

create table organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  invitee_user_id uuid references users (id),
  identifier varchar(191) not null,
  role_code varchar(32) not null default 'member',
  data_scope varchar(16) not null default 'organization',
  token_hash varchar(128) not null unique,
  status varchar(16) not null default 'pending',
  invited_by uuid not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ix_org_invitations_org on organization_invitations (organization_id, status, created_at desc);
create index ix_org_invitations_invitee on organization_invitations (invitee_user_id) where status = 'pending';
create unique index ux_org_invitations_pending on organization_invitations (organization_id, lower(identifier))
  where status = 'pending';

alter table organization_members add column data_scope varchar(16) not null default 'organization';
alter table organization_members add column expires_at timestamptz;
create index ix_org_members_expiry on organization_members (expires_at) where expires_at is not null;

create table role_inherits (
  role_id uuid not null references roles (id),
  inherits_role_id uuid not null references roles (id),
  created_at timestamptz not null default now(),
  primary key (role_id, inherits_role_id),
  constraint ck_role_inherits_self check (role_id <> inherits_role_id)
);
create index ix_role_inherits_parent on role_inherits (inherits_role_id);

-- 组织内角色编码唯一约束已由 ux_roles_org_code 覆盖；补充按组织查询自定义角色
create index ix_roles_org on roles (organization_id) where organization_id is not null and deleted_at is null;

create index ix_tasks_org_status on tasks (organization_id, status) where deleted_at is null;
create index ix_tasks_creator on tasks (creator_id) where deleted_at is null;
create index ix_tasks_org_due on tasks (organization_id, due_at)
  where deleted_at is null and status not in ('done', 'cancelled');
create index ix_department_members_user on department_members (user_id);
create index ix_team_members_user on team_members (user_id);
