-- 资产配置域：资产台账、配置项、资产关系、软件许可证与证书
--
-- 设计要点：
-- 1) 所有业务表都带 organization_id，读写必须带组织边界，跨组织按 ID 访问等价于不存在；
-- 2) 资产生命周期由 status 上的检查约束 + 领域服务状态机双重约束，避免脏状态落库；
-- 3) 配置项通过 asset_id 绑定到资产上，资产关系（asset_relation）以资产为端点，
--    配置项之间的关系即其绑定资产之间的关系；删除配置项时按资产关系判断生产依赖；
-- 4) 许可证席位在数据库层用 check 约束兜底 used_seats <= total_seats，
--    并发分配在领域服务用带条件的原子 update 保证不会超卖。
create table asset (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  code varchar(64) not null,
  name varchar(200) not null,
  type varchar(32) not null,
  owner_id uuid references users (id),
  user_id uuid references users (id),
  location varchar(200),
  vendor varchar(200),
  purchased_at date,
  cost numeric(14, 2),
  warranty_until date,
  depreciation_months int,
  confidentiality varchar(16) not null default 'internal',
  status varchar(32) not null default 'procurement',
  tags text[],
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_asset_type check (type in ('hardware', 'software', 'cloud', 'domain', 'certificate',
      'database', 'service_account', 'third_party', 'contract', 'knowledge')),
  constraint ck_asset_status check (status in ('procurement', 'registered', 'pending_assignment', 'in_use',
      'maintenance', 'frozen', 'transferred', 'lost', 'retired', 'archived')),
  constraint ck_asset_confidentiality check (confidentiality in ('public', 'internal', 'confidential', 'secret')),
  constraint ck_asset_cost check (cost is null or cost >= 0),
  constraint ck_asset_depreciation check (depreciation_months is null or depreciation_months >= 0)
);
-- 组织内资产编号唯一（软删除后允许重新登记）
create unique index ux_asset_code on asset (organization_id, lower(code)) where deleted_at is null;
create index ix_asset_org_status on asset (organization_id, status) where deleted_at is null;
create index ix_asset_org_type on asset (organization_id, type) where deleted_at is null;
create index ix_asset_org_owner on asset (organization_id, owner_id) where deleted_at is null;

create table configuration_item (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  ci_key varchar(64) not null,
  name varchar(200) not null,
  ci_type varchar(32) not null,
  environment varchar(32) not null default 'production',
  criticality varchar(16) not null default 'medium',
  owner_id uuid references users (id),
  status varchar(16) not null default 'active',
  -- 配置项承载/对应的资产：关系与删除阻塞检查都以该资产为锚点
  asset_id uuid references asset (id),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_ci_type check (ci_type in ('service', 'application', 'database', 'host', 'container',
      'network', 'certificate')),
  constraint ck_ci_environment check (environment in ('production', 'staging', 'testing', 'development')),
  constraint ck_ci_criticality check (criticality in ('low', 'medium', 'high', 'critical')),
  constraint ck_ci_status check (status in ('active', 'inactive', 'maintenance', 'retired'))
);
create unique index ux_ci_key on configuration_item (organization_id, lower(ci_key)) where deleted_at is null;
create index ix_ci_org_env on configuration_item (organization_id, environment, status) where deleted_at is null;
create index ix_ci_asset on configuration_item (asset_id) where deleted_at is null;

create table asset_relation (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  from_asset_id uuid not null references asset (id),
  to_asset_id uuid not null references asset (id),
  relation_type varchar(32) not null,
  note text,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_asset_relation_type check (relation_type in ('depends_on', 'deployed_on', 'connects_to',
      'provided_by', 'belongs_to', 'replaces')),
  -- 自环在数据库层直接拒绝，领域服务额外返回 CIRCULAR_REFERENCE 语义
  constraint ck_asset_relation_not_self check (from_asset_id <> to_asset_id)
);
create unique index ux_asset_relation on asset_relation (from_asset_id, to_asset_id, relation_type)
  where deleted_at is null;
create index ix_asset_relation_from on asset_relation (from_asset_id);
create index ix_asset_relation_to on asset_relation (to_asset_id);

create table license (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(200) not null,
  vendor varchar(200),
  total_seats int not null default 0,
  used_seats int not null default 0,
  renew_at date,
  status varchar(16) not null default 'active',
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_license_seats check (used_seats >= 0 and total_seats >= 0 and used_seats <= total_seats),
  constraint ck_license_status check (status in ('active', 'expired', 'cancelled'))
);
create index ix_license_org_status on license (organization_id, status) where deleted_at is null;
create index ix_license_org_renew on license (organization_id, renew_at) where deleted_at is null;

-- 许可证分配明细：同一用户对同一许可证只能有一条有效分配，分配与释放都可追溯
create table license_assignment (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  license_id uuid not null references license (id),
  user_id uuid not null references users (id),
  assigned_by uuid references users (id),
  assigned_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index ux_license_assignment_active on license_assignment (license_id, user_id)
  where revoked_at is null;
create index ix_license_assignment_user on license_assignment (organization_id, user_id);

create table certificate (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  domain varchar(255) not null,
  issuer varchar(200),
  serial_no varchar(160) not null,
  issued_at date,
  expires_at date not null,
  auto_renew boolean not null default false,
  status varchar(16) not null default 'active',
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_certificate_status check (status in ('active', 'expired', 'revoked')),
  constraint ck_certificate_range check (issued_at is null or expires_at >= issued_at)
);
create unique index ux_certificate_serial on certificate (organization_id, serial_no) where deleted_at is null;
create index ix_certificate_org_expires on certificate (organization_id, expires_at) where deleted_at is null;
create index ix_certificate_org_domain on certificate (organization_id, domain) where deleted_at is null;
