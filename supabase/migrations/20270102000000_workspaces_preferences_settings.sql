-- KasMate foundation: country workspaces, workspace membership, user preferences,
-- user settings (cash-health thresholds and US export defaults), accountant preview
-- metadata and document numbering sequences.
--
-- Depends on: 20270101000000_init_kasmate.sql
-- Existing tables and records are preserved. Normalized tables are backfilled from
-- profiles.prefs / profiles.settings (legacy JSONB snapshots) without overwriting them.

-- ---------------------------------------------------------------------------
-- 1. Workspaces (one per user per country ledger: ID / IN / US)
-- ---------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  country text not null check (country in ('ID', 'IN', 'US')),
  currency text not null check (currency in ('IDR', 'INR', 'USD')),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint workspaces_currency_matches_country check (
    (country = 'ID' and currency = 'IDR') or
    (country = 'IN' and currency = 'INR') or
    (country = 'US' and currency = 'USD')
  ),
  constraint workspaces_user_country_key unique (user_id, country),
  constraint workspaces_id_user_key unique (id, user_id),
  constraint workspaces_id_user_country_key unique (id, user_id, country)
);

create index if not exists workspaces_user_id_idx on public.workspaces (user_id);

-- ---------------------------------------------------------------------------
-- 2. Workspace members (owner + future view-only accountant role)
-- ---------------------------------------------------------------------------
create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'accountant_viewer')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint workspace_members_workspace_user_key unique (workspace_id, user_id)
);

create index if not exists workspace_members_user_id_idx on public.workspace_members (user_id);
create unique index if not exists workspace_members_one_owner_uidx
  on public.workspace_members (workspace_id) where role = 'owner';

-- ---------------------------------------------------------------------------
-- 3. Workspace tax configuration (illustrative, unverified values)
-- ---------------------------------------------------------------------------
create table if not exists public.workspace_tax_settings (
  workspace_id uuid primary key,
  user_id uuid not null,
  country text not null check (country in ('ID', 'IN', 'US')),
  basis text not null check (basis in ('turnover', 'landed_cost')),
  rule_name text not null check (char_length(btrim(rule_name)) between 1 and 120),
  rule_version text not null default 'Illustrative 1.0' check (char_length(rule_version) <= 60),
  verified boolean not null default false,
  rate numeric(7, 6) check (rate is null or (rate >= 0 and rate <= 1)),
  allowance numeric(16, 2) check (allowance is null or allowance >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint workspace_tax_settings_workspace_fk
    foreign key (workspace_id, user_id, country)
    references public.workspaces (id, user_id, country) on delete cascade,
  constraint workspace_tax_settings_basis_values check (
    (basis = 'turnover' and rate is not null and allowance is not null) or
    (basis = 'landed_cost' and rate is null and allowance is null)
  ),
  constraint workspace_tax_settings_country_basis check (
    (country in ('ID', 'IN') and basis = 'turnover') or
    (country = 'US' and basis = 'landed_cost')
  )
);

create index if not exists workspace_tax_settings_workspace_fk_idx
  on public.workspace_tax_settings (workspace_id, user_id, country);

-- ---------------------------------------------------------------------------
-- 4. User preferences (maps kasmate.v1.state.prefs)
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  sidebar_collapsed boolean not null default false,
  dash_period text not null default '12m' check (dash_period in ('month', '30d', '90d', '12m', 'all')),
  tax_period text not null default '12m' check (tax_period in ('month', '30d', '90d', '12m', 'all')),
  chart_view text not null default 'monthly' check (chart_view in ('monthly', 'weekly')),
  invoice_filter text not null default 'all' check (invoice_filter in ('all', 'unpaid', 'paid', 'overdue')),
  read_notifications jsonb not null default '[]'::jsonb check (jsonb_typeof(read_notifications) = 'array'),
  us_checklist jsonb not null default '{}'::jsonb check (jsonb_typeof(us_checklist) = 'object'),
  us_draft jsonb check (us_draft is null or jsonb_typeof(us_draft) = 'object'),
  welcome_seen boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 5. User settings (cash-health thresholds and US export defaults)
-- ---------------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  cash_health_safe_runway_months numeric(6, 2) not null default 3 check (cash_health_safe_runway_months > 0),
  cash_health_caution_runway_months numeric(6, 2) not null default 1 check (cash_health_caution_runway_months >= 0),
  cash_health_safe_net_margin_pct numeric(6, 2) not null default 5
    check (cash_health_safe_net_margin_pct >= -100 and cash_health_safe_net_margin_pct <= 100),
  us_export_fx_rate numeric(16, 2) not null default 16000 check (us_export_fx_rate >= 1),
  us_export_freight numeric(16, 2) not null default 185 check (us_export_freight >= 0),
  us_export_insurance numeric(16, 2) not null default 12 check (us_export_insurance >= 0),
  us_export_destination_costs numeric(16, 2) not null default 95 check (us_export_destination_costs >= 0),
  us_export_duty_rate_pct numeric(7, 4) not null default 0
    check (us_export_duty_rate_pct >= 0 and us_export_duty_rate_pct <= 100),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint user_settings_caution_lte_safe
    check (cash_health_caution_runway_months <= cash_health_safe_runway_months)
);

-- ---------------------------------------------------------------------------
-- 6. Accountant portal preview metadata (local preview record, not real auth)
-- ---------------------------------------------------------------------------
create table if not exists public.accountant_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'revoked')),
  scope text not null default 'view_only' check (scope = 'view_only'),
  granted_at date not null default current_date,
  last_reviewed date not null default current_date,
  accountant_name text not null default '' check (char_length(accountant_name) <= 80),
  accountant_firm text not null default '' check (char_length(accountant_firm) <= 100),
  accountant_email text not null default '' check (char_length(accountant_email) <= 120),
  accountant_credential text not null default '' check (char_length(accountant_credential) <= 120),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 7. Document sequences (transaction IDs and invoice numbers per country)
-- ---------------------------------------------------------------------------
create table if not exists public.document_sequences (
  user_id uuid not null references auth.users (id) on delete cascade,
  country text not null check (country in ('ID', 'IN', 'US')),
  doc_type text not null check (doc_type in ('transaction', 'invoice')),
  last_value integer not null default 0 check (last_value >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, country, doc_type)
);

-- ---------------------------------------------------------------------------
-- 8. Security helpers for RLS (locked down SECURITY DEFINER functions)
--    They only answer a boolean for the current auth.uid() and never accept a
--    caller-supplied user id.
-- ---------------------------------------------------------------------------
create or replace function public.is_workspace_owner(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and w.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and w.user_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_workspace_owner(uuid) from public, anon;
revoke all on function public.is_workspace_member(uuid) from public, anon;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Triggers: owner membership row + default tax settings + sequences
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.user_id, 'owner')
  on conflict (workspace_id, user_id) do nothing;

  insert into public.workspace_tax_settings (
    workspace_id, user_id, country, basis, rule_name, rule_version, verified, rate, allowance
  )
  values (
    new.id,
    new.user_id,
    new.country,
    case when new.country = 'US' then 'landed_cost' else 'turnover' end,
    case new.country
      when 'ID' then 'MSME Turnover (Illustrative Rule)'
      when 'IN' then 'GST-Style Turnover (Illustrative Rule)'
      else 'US Export Readiness Planner'
    end,
    'Illustrative 1.0',
    false,
    case new.country when 'ID' then 0.005 when 'IN' then 0.01 else null end,
    case new.country when 'ID' then 500000000 when 'IN' then 1500000 else null end
  )
  on conflict (workspace_id) do nothing;

  insert into public.document_sequences (user_id, country, doc_type, last_value)
  values (new.user_id, new.country, 'transaction', 0)
  on conflict (user_id, country, doc_type) do nothing;

  insert into public.document_sequences (user_id, country, doc_type, last_value)
  values (new.user_id, new.country, 'invoice', 0)
  on conflict (user_id, country, doc_type) do nothing;

  return new;
end;
$$;

drop trigger if exists workspaces_create_defaults on public.workspaces;
create trigger workspaces_create_defaults
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

-- Enforce that an owner membership must match the workspace owner.
create or replace function public.guard_workspace_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'owner' and not exists (
    select 1 from public.workspaces w
    where w.id = new.workspace_id and w.user_id = new.user_id
  ) then
    raise exception 'Owner membership must reference the workspace owner' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists workspace_members_guard_owner on public.workspace_members;
create trigger workspace_members_guard_owner
  before insert or update on public.workspace_members
  for each row execute function public.guard_workspace_owner_membership();

-- New auth users get profile, preferences, settings and three country workspaces.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, owner_name, business_name, email)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'owner_name', ''), 120),
    left(coalesce(new.raw_user_meta_data ->> 'business_name', ''), 160),
    left(coalesce(new.email, ''), 160)
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.workspaces (user_id, country, currency, name)
  values
    (new.id, 'ID', 'IDR', 'Indonesia workspace'),
    (new.id, 'IN', 'INR', 'India workspace'),
    (new.id, 'US', 'USD', 'US Export workspace')
  on conflict (user_id, country) do nothing;

  return new;
end;
$$;

drop trigger if exists kasmate_on_auth_user_created on auth.users;
create trigger kasmate_on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger functions are invoked by the auth service, not by clients.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.handle_new_workspace() from public, anon, authenticated;
revoke all on function public.guard_workspace_owner_membership() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. updated_at triggers
-- ---------------------------------------------------------------------------
drop trigger if exists workspaces_set_updated_at on public.workspaces;
create trigger workspaces_set_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();

drop trigger if exists workspace_members_set_updated_at on public.workspace_members;
create trigger workspace_members_set_updated_at before update on public.workspace_members
  for each row execute function public.set_updated_at();

drop trigger if exists workspace_tax_settings_set_updated_at on public.workspace_tax_settings;
create trigger workspace_tax_settings_set_updated_at before update on public.workspace_tax_settings
  for each row execute function public.set_updated_at();

drop trigger if exists user_preferences_set_updated_at on public.user_preferences;
create trigger user_preferences_set_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

drop trigger if exists user_settings_set_updated_at on public.user_settings;
create trigger user_settings_set_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

drop trigger if exists accountant_access_set_updated_at on public.accountant_access;
create trigger accountant_access_set_updated_at before update on public.accountant_access
  for each row execute function public.set_updated_at();

drop trigger if exists document_sequences_set_updated_at on public.document_sequences;
create trigger document_sequences_set_updated_at before update on public.document_sequences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 11. Backfill normalized rows from existing auth users / profiles
-- ---------------------------------------------------------------------------
-- Helper used only during this migration for safe numeric extraction from JSON.
create or replace function public._kasmate_try_numeric(p_value text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null or p_value !~ '^[0-9]+(\.[0-9]+)?$' then
    return null;
  end if;
  return p_value::numeric;
exception
  when others then
    return null;
end;
$$;

insert into public.profiles (id, owner_name, business_name, email)
select
  u.id,
  left(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'owner_name', ''), 120),
  left(coalesce(u.raw_user_meta_data ->> 'business_name', ''), 160),
  left(coalesce(u.email, ''), 160)
from auth.users u
on conflict (id) do nothing;

insert into public.user_preferences (
  user_id, sidebar_collapsed, dash_period, tax_period, chart_view, invoice_filter,
  read_notifications, us_checklist, us_draft, welcome_seen
)
select
  p.id,
  case when p.prefs ->> 'sidebarCollapsed' = 'true' then true else false end,
  case when p.prefs ->> 'dashPeriod' in ('month', '30d', '90d', '12m', 'all')
    then p.prefs ->> 'dashPeriod' else '12m' end,
  case when p.prefs ->> 'taxPeriod' in ('month', '30d', '90d', '12m', 'all')
    then p.prefs ->> 'taxPeriod' else '12m' end,
  case when p.prefs ->> 'chartView' in ('monthly', 'weekly')
    then p.prefs ->> 'chartView' else 'monthly' end,
  case when p.prefs ->> 'invoiceFilter' in ('all', 'unpaid', 'paid', 'overdue')
    then p.prefs ->> 'invoiceFilter' else 'all' end,
  case when jsonb_typeof(p.prefs -> 'readNotifications') = 'array'
    then p.prefs -> 'readNotifications' else '[]'::jsonb end,
  case when jsonb_typeof(p.prefs -> 'usChecklist') = 'object'
    then p.prefs -> 'usChecklist' else '{}'::jsonb end,
  case when jsonb_typeof(p.prefs -> 'usDraft') = 'object'
    then p.prefs -> 'usDraft' else null end,
  case when p.prefs ->> 'welcomeSeen' = 'true' then true else false end
from public.profiles p
on conflict (user_id) do nothing;

insert into public.user_settings (
  user_id,
  cash_health_safe_runway_months,
  cash_health_caution_runway_months,
  cash_health_safe_net_margin_pct,
  us_export_fx_rate,
  us_export_freight,
  us_export_insurance,
  us_export_destination_costs,
  us_export_duty_rate_pct
)
select
  p.id,
  v.safe_runway,
  least(coalesce(
    case when v.caution_runway is not null then greatest(v.caution_runway, 0) end,
    1
  ), v.safe_runway),
  coalesce(
    case when v.safe_margin is not null
      then least(greatest(v.safe_margin, -100), 100) end,
    5
  ),
  coalesce(case when v.fx is not null then greatest(v.fx, 1) end, 16000),
  coalesce(case when v.freight is not null then greatest(v.freight, 0) end, 185),
  coalesce(case when v.insurance is not null then greatest(v.insurance, 0) end, 12),
  coalesce(case when v.destination is not null then greatest(v.destination, 0) end, 95),
  coalesce(case when v.duty is not null then least(greatest(v.duty, 0), 100) end, 0)
from public.profiles p
cross join lateral (
  select
    coalesce(case when x.safe_raw is not null then greatest(x.safe_raw, 0.1) end, 3) as safe_runway,
    x.caution_raw as caution_runway,
    x.margin_raw as safe_margin,
    x.fx_raw as fx,
    x.freight_raw as freight,
    x.insurance_raw as insurance,
    x.dest_raw as destination,
    x.duty_raw as duty
  from (
    select
      public._kasmate_try_numeric(p.settings #>> '{cashHealth,safeRunwayMonths}') as safe_raw,
      public._kasmate_try_numeric(p.settings #>> '{cashHealth,cautionRunwayMonths}') as caution_raw,
      public._kasmate_try_numeric(p.settings #>> '{cashHealth,safeNetMarginPct}') as margin_raw,
      public._kasmate_try_numeric(p.settings #>> '{usExport,fxRate}') as fx_raw,
      public._kasmate_try_numeric(p.settings #>> '{usExport,freight}') as freight_raw,
      public._kasmate_try_numeric(p.settings #>> '{usExport,insurance}') as insurance_raw,
      public._kasmate_try_numeric(p.settings #>> '{usExport,destinationCosts}') as dest_raw,
      public._kasmate_try_numeric(p.settings #>> '{usExport,dutyRatePct}') as duty_raw
  ) x
) v
on conflict (user_id) do nothing;

insert into public.workspaces (user_id, country, currency, name)
select p.id, v.country, v.currency, v.name
from public.profiles p
cross join (values
  ('ID', 'IDR', 'Indonesia workspace'),
  ('IN', 'INR', 'India workspace'),
  ('US', 'USD', 'US Export workspace')
) as v(country, currency, name)
on conflict (user_id, country) do nothing;

-- Carry over per-country tax rule overrides stored in profiles.settings.
update public.workspace_tax_settings ts
set rate = case
      when public._kasmate_try_numeric(p.settings #>> '{taxRules,ID,rate}') between 0 and 1
      then public._kasmate_try_numeric(p.settings #>> '{taxRules,ID,rate}')
      else ts.rate
    end,
    allowance = coalesce(
      case
        when public._kasmate_try_numeric(p.settings #>> '{taxRules,ID,allowance}') >= 0
        then public._kasmate_try_numeric(p.settings #>> '{taxRules,ID,allowance}')
      end,
      ts.allowance
    )
from public.profiles p
where ts.user_id = p.id and ts.country = 'ID';

update public.workspace_tax_settings ts
set rate = case
      when public._kasmate_try_numeric(p.settings #>> '{taxRules,IN,rate}') between 0 and 1
      then public._kasmate_try_numeric(p.settings #>> '{taxRules,IN,rate}')
      else ts.rate
    end,
    allowance = coalesce(
      case
        when public._kasmate_try_numeric(p.settings #>> '{taxRules,IN,allowance}') >= 0
        then public._kasmate_try_numeric(p.settings #>> '{taxRules,IN,allowance}')
      end,
      ts.allowance
    )
from public.profiles p
where ts.user_id = p.id and ts.country = 'IN';

drop function if exists public._kasmate_try_numeric(text);

-- ---------------------------------------------------------------------------
-- 12. Grants and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_tax_settings enable row level security;
alter table public.user_preferences enable row level security;
alter table public.user_settings enable row level security;
alter table public.accountant_access enable row level security;
alter table public.document_sequences enable row level security;

revoke all on public.workspaces, public.workspace_members, public.workspace_tax_settings,
  public.user_preferences, public.user_settings, public.accountant_access,
  public.document_sequences from anon;
revoke all on public.workspaces, public.workspace_members, public.workspace_tax_settings,
  public.user_preferences, public.user_settings, public.accountant_access,
  public.document_sequences from authenticated;

grant select, insert, update, delete on public.workspaces, public.workspace_members,
  public.workspace_tax_settings, public.user_preferences, public.user_settings,
  public.accountant_access, public.document_sequences to authenticated;

-- workspaces: owner manages; active members (including view-only accountants) can read.
drop policy if exists "workspaces_select_member" on public.workspaces;
create policy "workspaces_select_member" on public.workspaces
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_workspace_member(id)
  );

drop policy if exists "workspaces_insert_owner" on public.workspaces;
create policy "workspaces_insert_owner" on public.workspaces
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "workspaces_update_owner" on public.workspaces;
create policy "workspaces_update_owner" on public.workspaces
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "workspaces_delete_owner" on public.workspaces;
create policy "workspaces_delete_owner" on public.workspaces
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- workspace_members: users see their own membership; workspace owner manages members.
drop policy if exists "workspace_members_select" on public.workspace_members;
create policy "workspace_members_select" on public.workspace_members
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_workspace_owner(workspace_id)
  );

drop policy if exists "workspace_members_insert_owner" on public.workspace_members;
create policy "workspace_members_insert_owner" on public.workspace_members
  for insert to authenticated
  with check (public.is_workspace_owner(workspace_id));

drop policy if exists "workspace_members_update_owner" on public.workspace_members;
create policy "workspace_members_update_owner" on public.workspace_members
  for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

drop policy if exists "workspace_members_delete_owner" on public.workspace_members;
create policy "workspace_members_delete_owner" on public.workspace_members
  for delete to authenticated
  using (public.is_workspace_owner(workspace_id));

-- workspace_tax_settings: members read; owner writes.
drop policy if exists "workspace_tax_settings_select_member" on public.workspace_tax_settings;
create policy "workspace_tax_settings_select_member" on public.workspace_tax_settings
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_workspace_member(workspace_id)
  );

drop policy if exists "workspace_tax_settings_insert_owner" on public.workspace_tax_settings;
create policy "workspace_tax_settings_insert_owner" on public.workspace_tax_settings
  for insert to authenticated
  with check (public.is_workspace_owner(workspace_id) and (select auth.uid()) = user_id);

drop policy if exists "workspace_tax_settings_update_owner" on public.workspace_tax_settings;
create policy "workspace_tax_settings_update_owner" on public.workspace_tax_settings
  for update to authenticated
  using (public.is_workspace_owner(workspace_id) and (select auth.uid()) = user_id)
  with check (public.is_workspace_owner(workspace_id) and (select auth.uid()) = user_id);

drop policy if exists "workspace_tax_settings_delete_owner" on public.workspace_tax_settings;
create policy "workspace_tax_settings_delete_owner" on public.workspace_tax_settings
  for delete to authenticated
  using (public.is_workspace_owner(workspace_id) and (select auth.uid()) = user_id);

-- Owner-only tables: user_preferences, user_settings, accountant_access, document_sequences.
drop policy if exists "user_preferences_owner_all" on public.user_preferences;
create policy "user_preferences_owner_all" on public.user_preferences
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_owner_all" on public.user_settings;
create policy "user_settings_owner_all" on public.user_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "accountant_access_owner_all" on public.accountant_access;
create policy "accountant_access_owner_all" on public.accountant_access
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "document_sequences_owner_all" on public.document_sequences;
create policy "document_sequences_owner_all" on public.document_sequences
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
