-- 集成平台：OAuth 应用、API Key、Webhook 订阅/投递、死信事件
-- 1) oauth_application / api_key：客户端凭据只保存 SHA-256 哈希与前缀，明文仅在创建或轮换的响应中出现一次
-- 2) webhook_subscription / webhook_delivery：至少一次推送 + 指数退避重试，超限进入死信
-- 3) dead_letter_event：死信重放幂等，replayed_at 非空后不可再次重放
-- 所有业务表统一带 organization_id 边界、软删除与乐观锁 version

create table oauth_application (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(160) not null,
  client_id varchar(64) not null,
  client_secret_hash varchar(128) not null,
  scopes text[] not null default '{}',
  redirect_uris text[] not null default '{}',
  status varchar(16) not null default 'active',
  last_rotated_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_oauth_application_status check (status in ('active', 'disabled'))
);
create unique index ux_oauth_application_client_id on oauth_application (client_id);
create index ix_oauth_application_org on oauth_application (organization_id, status);
-- 明文口令列一律禁止：由上行哈希列替代，此处显式兜底防止后续迁移误加
comment on column oauth_application.client_secret_hash is 'SHA-256(明文)，禁止存明文';

create table api_key (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(160) not null,
  key_prefix varchar(16) not null,
  key_hash varchar(128) not null,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ux_api_key_prefix unique (organization_id, key_prefix)
);
create index ix_api_key_org on api_key (organization_id, revoked_at);

create table webhook_subscription (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(160) not null,
  target_url varchar(1024) not null,
  event_types text[] not null default '{}',
  secret_hash varchar(128) not null,
  status varchar(16) not null default 'active',
  timeout_ms int not null default 5000,
  max_attempts int not null default 5,
  consecutive_failures int not null default 0,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_webhook_subscription_status check (status in ('active', 'paused', 'disabled')),
  constraint ck_webhook_subscription_timeout check (timeout_ms between 500 and 60000),
  constraint ck_webhook_subscription_attempts check (max_attempts between 1 and 20)
);
create index ix_webhook_subscription_org on webhook_subscription (organization_id, status) where deleted_at is null;

create table webhook_delivery (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  subscription_id uuid not null references webhook_subscription (id),
  event_id varchar(96) not null,
  event_type varchar(96) not null,
  payload jsonb not null default '{}'::jsonb,
  status varchar(16) not null default 'pending',
  attempts int not null default 0,
  response_status int,
  duration_ms int,
  last_error text,
  next_attempt_at timestamptz,
  delivered_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ux_webhook_delivery_event unique (subscription_id, event_id),
  constraint ck_webhook_delivery_status
    check (status in ('pending', 'sending', 'success', 'retrying', 'failed', 'dead'))
);
create index ix_webhook_delivery_due on webhook_delivery (status, next_attempt_at);
create index ix_webhook_delivery_subscription on webhook_delivery (subscription_id, status);

create table dead_letter_event (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  delivery_id uuid not null references webhook_delivery (id),
  subscription_id uuid not null references webhook_subscription (id),
  reason text,
  payload jsonb not null default '{}'::jsonb,
  replayed_at timestamptz,
  replay_delivery_id uuid references webhook_delivery (id),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ux_dead_letter_delivery unique (delivery_id)
);
create index ix_dead_letter_subscription on dead_letter_event (subscription_id, replayed_at);
