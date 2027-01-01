-- KasMate AI model registry (reference data).
--
-- Mirrors the existing Gemini model configuration used by api/parse.ts without
-- changing that serverless function or its environment variables, and adds a
-- planned Adaption entry. No API keys, base revisions, adapter weights or
-- training metadata are stored in this schema.
--
-- Depends on: 20270101000000_init_kasmate.sql

-- ---------------------------------------------------------------------------
-- 1. Providers
-- ---------------------------------------------------------------------------
create table if not exists public.ai_providers (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name text not null unique check (char_length(btrim(name)) between 1 and 80),
  status text not null default 'planned' check (status in ('active', 'planned', 'retired')),
  enabled boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint ai_providers_planned_disabled check (status <> 'planned' or enabled = false)
);

-- ---------------------------------------------------------------------------
-- 2. Models
-- ---------------------------------------------------------------------------
create table if not exists public.ai_models (
  id text primary key check (id ~ '^[a-z0-9_.-]+$'),
  provider_id text not null references public.ai_providers (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  status text not null default 'planned' check (status in ('active', 'planned', 'retired')),
  enabled boolean not null default false,
  deployment text not null default 'not deployed'
    check (char_length(btrim(deployment)) between 1 and 120),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint ai_models_provider_name_key unique (provider_id, name),
  constraint ai_models_planned_disabled check (status <> 'planned' or enabled = false)
);

create index if not exists ai_models_provider_id_idx on public.ai_models (provider_id);
create index if not exists ai_models_status_idx on public.ai_models (status);

drop trigger if exists ai_providers_set_updated_at on public.ai_providers;
create trigger ai_providers_set_updated_at before update on public.ai_providers
  for each row execute function public.set_updated_at();

drop trigger if exists ai_models_set_updated_at on public.ai_models;
create trigger ai_models_set_updated_at before update on public.ai_models
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Registry seed data (idempotent, never overwrites existing rows)
-- ---------------------------------------------------------------------------
insert into public.ai_providers (id, name, status, enabled, notes)
values
  (
    'google_gemini',
    'Google Gemini',
    'active',
    true,
    'Existing serverless provider used by api/parse.ts through GEMINI_API_KEY. Configuration unchanged.'
  ),
  (
    'adaption',
    'Adaption',
    'planned',
    false,
    'Planned provider. No credentials, base revision, weights or training details are recorded.'
  )
on conflict (id) do nothing;

insert into public.ai_models (id, provider_id, name, status, enabled, deployment, metadata)
values
  (
    'gemini-3.5-flash-lite',
    'google_gemini',
    'gemini-3.5-flash-lite',
    'active',
    true,
    'serverless',
    '{"role":"primary","env_override":"GEMINI_MODEL","integration":"api/parse.ts"}'::jsonb
  ),
  (
    'gemini-3.1-flash-lite',
    'google_gemini',
    'gemini-3.1-flash-lite',
    'active',
    true,
    'serverless',
    '{"role":"fallback","env_override":"GEMINI_FALLBACK_MODEL","integration":"api/parse.ts"}'::jsonb
  ),
  (
    'gpt-oss-120b-lora',
    'adaption',
    'GPT-OSS 120B LoRA',
    'planned',
    false,
    'not deployed',
    '{}'::jsonb
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Grants and Row Level Security
--    Registry tables are shared reference data: read-only for authenticated
--    users, no client write policies, anon has no access. service_role (or a
--    migration) manages changes.
-- ---------------------------------------------------------------------------
alter table public.ai_providers enable row level security;
alter table public.ai_models enable row level security;

revoke all on public.ai_providers, public.ai_models from anon, authenticated;
grant select on public.ai_providers, public.ai_models to authenticated;

drop policy if exists "ai_providers_select_authenticated" on public.ai_providers;
create policy "ai_providers_select_authenticated" on public.ai_providers
  for select to authenticated
  using (true);

drop policy if exists "ai_models_select_authenticated" on public.ai_models;
create policy "ai_models_select_authenticated" on public.ai_models
  for select to authenticated
  using (true);
