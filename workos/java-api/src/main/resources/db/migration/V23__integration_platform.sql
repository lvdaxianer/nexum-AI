-- ============================================================
-- V23：集成平台（OAuth 应用 / API Key / Webhook 订阅·投递·死信）
-- 设计约束：
--   1. 所有表强制 organization_id 租户边界；
--   2. 密钥只存 SHA-256 哈希 + 前缀，任何列都不保存明文；
--   3. 投递表以 (subscription_id, event_id) 唯一约束保证同一事件不重复入队；
--   4. 死信表以 delivery_id 唯一约束保证同一失败投递只产生一条死信。
-- ============================================================

-- 1) OAuth 应用 -------------------------------------------------
create table oauth_application (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(128) not null,
  client_id varchar(64) not null,
  client_secret_hash varchar(128) not null,
  scopes text[] not null default '{}',
  redirect_uris text[] not null default '{}',
  status varchar(16) not null default 'active',
  last_rotated_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint uq_oauth_application_client_id unique (client_id),
  constraint ck_oauth_application_status check (status in ('active', 'disabled'))
);
create index idx_oauth_application_org on oauth_application (organization_id, status) where deleted_at is null;

-- 2) API Key ----------------------------------------------------
create table api_key (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(128) not null,
  key_prefix varchar(16) not null,
  key_hash varchar(128) not null,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint uq_api_key_prefix unique (organization_id, key_prefix)
);
create index idx_api_key_org on api_key (organization_id, revoked_at);

-- 3) Webhook 订阅 -----------------------------------------------
create table webhook_subscription (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  name varchar(128) not null,
  target_url text not null,
  event_types text[] not null default '{}',
  secret_hash varchar(128) not null,
  status varchar(16) not null default 'active',
  timeout_ms int not null default 5000,
  max_attempts int not null default 5,
  consecutive_failures int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 0,
  constraint ck_webhook_subscription_status check (status in ('active', 'paused', 'disabled')),
  constraint ck_webhook_subscription_url check (target_url like 'http://%' or target_url like 'https://%'),
  constraint ck_webhook_subscription_timeout check (timeout_ms between 100 and 30000),
  constraint ck_webhook_subscription_attempts check (max_attempts between 1 and 20)
);
create index idx_webhook_subscription_org on webhook_subscription (organization_id, status) where deleted_at is null;

-- 4) Webhook 投递 -----------------------------------------------
create table webhook_delivery (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  subscription_id uuid not null references webhook_subscription (id),
  event_id varchar(96) not null,
  event_type varchar(64) not null,
  payload jsonb not null default '{}'::jsonb,
  status varchar(16) not null default 'pending',
  attempts int not null default 0,
  response_status int,
  duration_ms int,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_webhook_delivery_event unique (subscription_id, event_id),
  constraint ck_webhook_delivery_status
    check (status in ('pending', 'sending', 'success', 'retrying', 'failed', 'dead'))
);
create index idx_webhook_delivery_due on webhook_delivery (status, next_attempt_at);
create index idx_webhook_delivery_sub on webhook_delivery (subscription_id, status, created_at desc);
create index idx_webhook_delivery_org on webhook_delivery (organization_id, created_at desc);

-- 5) 死信队列 ---------------------------------------------------
create table dead_letter_event (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations (id),
  delivery_id uuid not null references webhook_delivery (id),
  subscription_id uuid not null references webhook_subscription (id),
  reason text,
  payload jsonb not null default '{}'::jsonb,
  replayed_at timestamptz,
  replay_delivery_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_dead_letter_delivery unique (delivery_id)
);
create index idx_dead_letter_sub on dead_letter_event (subscription_id, replayed_at);
create index idx_dead_letter_org on dead_letter_event (organization_id, created_at desc);

comment on table oauth_application is '组织级 OAuth 应用；client_secret 仅存 SHA-256 哈希';
comment on table api_key is '组织级 API Key；明文只在创建响应中出现一次';
comment on table webhook_delivery is 'Webhook 投递记录；(subscription_id, event_id) 唯一保证幂等';
comment on table dead_letter_event is 'Webhook 死信队列；delivery_id 唯一，重放幂等';
