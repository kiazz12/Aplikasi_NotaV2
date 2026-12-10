-- Neon/Postgres schema for Nota (no email verification)

create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  display_name text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(14,2) not null check (amount > 0),
  category text not null,
  note text not null default '',
  occurred_on date not null,
  receipt_url text,
  receipt_name text,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_created_idx on transactions(user_id, created_at desc);
create index if not exists transactions_created_idx on transactions(created_at desc);

create table if not exists subscriptions (
  user_id uuid primary key references users(id) on delete cascade,
  plan text not null default 'free',
  status text not null default 'inactive',
  provider text not null default 'none',
  provider_customer_id text,
  provider_subscription_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists monthly_usage (
  user_id uuid not null references users(id) on delete cascade,
  month_key text not null,
  transactions_count integer not null default 0 check (transactions_count >= 0),
  receipt_count integer not null default 0 check (receipt_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month_key)
);
