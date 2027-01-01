-- KasMate initial schema (PostgreSQL / Supabase)
-- Run in Supabase Dashboard -> SQL Editor, or apply with a personal access token.
-- Security model: every row belongs to auth.uid(); RLS is enabled on every table.
-- anon has NO access. Only authenticated users can touch their own rows.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper: keep updated_at fresh
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per signed-in owner (business + prefs + settings)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  owner_name text not null default '' check (char_length(owner_name) <= 120),
  business_name text not null default '' check (char_length(business_name) <= 160),
  email text not null default '' check (char_length(email) <= 160),
  active_country text not null default 'ID' check (active_country in ('ID', 'IN', 'US')),
  active_view text not null default 'dashboard' check (char_length(active_view) <= 40),
  lang text not null default 'en' check (lang in ('en', 'id')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  schema_version integer not null default 1,
  prefs jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- transactions: confirmed and pending cashbook records (per country workspace)
-- ---------------------------------------------------------------------------
create table if not exists public.transactions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  country text not null check (country in ('ID', 'IN', 'US')),
  date date not null,
  description text not null default '' check (char_length(description) <= 400),
  type text not null check (type in ('income', 'expense', 'owner_deposit', 'owner_withdrawal', 'debt_payment', 'refund', 'other')),
  category text not null default '' check (char_length(category) <= 80),
  subcategory text check (subcategory is null or char_length(subcategory) <= 80),
  quantity numeric(14, 3),
  unit text check (unit is null or char_length(unit) <= 24),
  unit_price numeric(16, 2),
  total numeric(16, 2) not null default 0 check (total >= 0),
  currency text not null default 'IDR' check (currency in ('IDR', 'INR', 'USD')),
  taxable boolean not null default false,
  payment_method text not null default 'cash' check (char_length(payment_method) <= 24),
  customer text check (customer is null or char_length(customer) <= 120),
  status text not null default 'confirmed' check (status in ('confirmed', 'pending')),
  source_text text check (source_text is null or char_length(source_text) <= 4000),
  related_transaction_id text,
  invoice_id text,
  incoterm text,
  needs_confirmation_reason text check (needs_confirmation_reason is null or char_length(needs_confirmation_reason) <= 400),
  notes text check (notes is null or char_length(notes) <= 1000),
  receipt_meta jsonb,
  receipt_items jsonb,
  extra jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, id)
);

create index if not exists transactions_user_country_date_idx on public.transactions (user_id, country, date desc);
create index if not exists transactions_user_status_idx on public.transactions (user_id, status);
create index if not exists transactions_user_invoice_idx on public.transactions (user_id, invoice_id) where invoice_id is not null;

-- ---------------------------------------------------------------------------
-- invoices: customer invoices; paid ones post exactly one linked transaction
-- ---------------------------------------------------------------------------
create table if not exists public.invoices (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  country text not null check (country in ('ID', 'IN', 'US')),
  number text not null check (char_length(number) <= 40),
  customer jsonb not null default '{}'::jsonb,
  items jsonb not null default '[]'::jsonb,
  total numeric(16, 2) not null default 0 check (total >= 0),
  currency text not null default 'IDR' check (currency in ('IDR', 'INR', 'USD')),
  status text not null default 'unpaid' check (status in ('unpaid', 'paid')),
  issue_date date not null,
  due_date date not null,
  paid_date date,
  taxable boolean not null default true,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, id),
  unique (user_id, country, number)
);

create index if not exists invoices_user_status_due_idx on public.invoices (user_id, status, due_date);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists transactions_set_updated_at on public.transactions;
create trigger transactions_set_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();

drop trigger if exists invoices_set_updated_at on public.invoices;
create trigger invoices_set_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security: owner-only (auth.uid()), anon blocked
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.transactions enable row level security;
alter table public.invoices enable row level security;

revoke all on public.profiles, public.transactions, public.invoices from anon;
grant select, insert, update, delete on public.profiles, public.transactions, public.invoices to authenticated;

drop policy if exists "profiles_owner_all" on public.profiles;
create policy "profiles_owner_all" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "transactions_owner_all" on public.transactions;
create policy "transactions_owner_all" on public.transactions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "invoices_owner_all" on public.invoices;
create policy "invoices_owner_all" on public.invoices
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Keep helper functions out of the public API surface.
revoke all on function public.set_updated_at() from public, anon, authenticated;
