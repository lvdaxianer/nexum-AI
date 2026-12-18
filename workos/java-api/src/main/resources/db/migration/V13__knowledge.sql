-- ============================================================
-- 第 35 章：知识库
-- 新增：知识空间、知识页面（页面树）、页面版本、页面评论
-- 规则：标签等半结构化字段用 text 存 JSON；页面删除为软删除（回收站）；
--       版本内容不可变（只插入，不更新）；所有业务表带 organization_id 做租户隔离。
-- ============================================================

-- 1) 知识空间 -------------------------------------------------
create table knowledge_space (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(128) not null,
  description text,
  -- organization：组织内可见；private：仅空间创建者或有发布权限的用户可见
  visibility varchar(16) not null default 'organization',
  sort_order int not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version bigint not null default 0,
  constraint ck_knowledge_space_visibility check (visibility in ('organization', 'private'))
);
create unique index ux_knowledge_space_name on knowledge_space (organization_id, lower(name))
  where deleted_at is null;
create index ix_knowledge_space_org on knowledge_space (organization_id, sort_order)
  where deleted_at is null;

-- 2) 知识页面（页面树） ---------------------------------------
create table knowledge_page (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  space_id uuid not null references knowledge_space (id),
  parent_page_id uuid references knowledge_page (id),
  title varchar(255) not null,
  content text not null default '',
  -- JSON 数组，例如 ["onboarding","sop"]
  labels text,
  status varchar(16) not null default 'draft',
  -- 当前内容的版本序号；0 表示还没有任何不可变版本
  content_version int not null default 0,
  -- 最近一次发布对应的版本序号
  published_version int,
  sort_order int not null default 0,
  created_by uuid not null,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  version bigint not null default 0,
  constraint ck_knowledge_page_status
    check (status in ('draft', 'in_review', 'published', 'deprecated', 'archived')),
  -- 禁止自引用；跨空间与循环由服务层校验（需要遍历祖先链）
  constraint ck_knowledge_page_self_parent check (parent_page_id is null or parent_page_id <> id)
);
-- 页面树按空间 + 父节点读取
create index ix_knowledge_page_tree on knowledge_page (space_id, parent_page_id, sort_order)
  where deleted_at is null;
create index ix_knowledge_page_parent on knowledge_page (parent_page_id)
  where parent_page_id is not null;
create index ix_knowledge_page_org_status on knowledge_page (organization_id, status)
  where deleted_at is null;
-- 回收站按组织 + 删除时间倒序
create index ix_knowledge_page_recycle on knowledge_page (organization_id, deleted_at desc)
  where deleted_at is not null;

-- 3) 页面版本（不可变快照） -----------------------------------
create table knowledge_page_version (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  page_id uuid not null references knowledge_page (id),
  version_no int not null,
  title varchar(255) not null,
  content text not null,
  labels text,
  status varchar(16) not null default 'draft',
  change_note varchar(512),
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create unique index ux_knowledge_version_no on knowledge_page_version (page_id, version_no);
create index ix_knowledge_version_page on knowledge_page_version (page_id, version_no desc);
create index ix_knowledge_version_org on knowledge_page_version (organization_id, created_at desc);

-- 4) 页面评论（支持父评论） -----------------------------------
create table knowledge_comment (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  page_id uuid not null references knowledge_page (id),
  parent_comment_id uuid references knowledge_comment (id),
  author_id uuid not null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_knowledge_comment_page on knowledge_comment (page_id, created_at)
  where deleted_at is null;
create index ix_knowledge_comment_parent on knowledge_comment (parent_comment_id)
  where parent_comment_id is not null;

-- 5) 权限码（与 Perm.KNOWLEDGE_* 一一对应，幂等） --------------
insert into permissions (code, name, category) values
  ('knowledge.view', '查看知识库', 'knowledge'),
  ('knowledge.create', '创建知识页面', 'knowledge'),
  ('knowledge.update', '修改知识页面', 'knowledge'),
  ('knowledge.delete', '删除知识页面', 'knowledge'),
  ('knowledge.publish', '发布知识页面', 'knowledge')
on conflict (code) do nothing;

-- 平台超级管理员拥有知识库全部权限（与 V17 的同类授权语义一致，幂等）
insert into role_permissions (role_id, permission_code, data_scope)
select r.id, p.code, 'platform'
from roles r
join permissions p on p.category = 'knowledge'
where r.code = 'platform_admin' and r.organization_id is null
on conflict do nothing;
