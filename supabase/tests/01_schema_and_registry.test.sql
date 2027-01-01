-- Schema, constraints, RLS coverage and AI model registry checks.
begin;

select no_plan();

-- ---------------------------------------------------------------------------
-- Required tables
-- ---------------------------------------------------------------------------
select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'workspaces', 'workspaces table exists');
select has_table('public', 'workspace_members', 'workspace_members table exists');
select has_table('public', 'workspace_tax_settings', 'workspace_tax_settings table exists');
select has_table('public', 'user_preferences', 'user_preferences table exists');
select has_table('public', 'user_settings', 'user_settings table exists');
select has_table('public', 'accountant_access', 'accountant_access table exists');
select has_table('public', 'document_sequences', 'document_sequences table exists');
select has_table('public', 'transactions', 'transactions table exists');
select has_table('public', 'invoices', 'invoices table exists');
select has_table('public', 'invoice_items', 'invoice_items table exists');
select has_table('public', 'ai_providers', 'ai_providers table exists');
select has_table('public', 'ai_models', 'ai_models table exists');

-- Key columns added by the additive migrations.
select has_column('public', 'transactions', 'workspace_id', 'transactions.workspace_id exists');
select has_column('public', 'invoices', 'workspace_id', 'invoices.workspace_id exists');
select has_column('public', 'invoice_items', 'line_total', 'invoice_items.line_total exists');
select has_column('public', 'ai_models', 'deployment', 'ai_models.deployment exists');

-- ---------------------------------------------------------------------------
-- Key indexes and constraints
-- ---------------------------------------------------------------------------
select ok(to_regclass('public.transactions_invoice_unique_idx') is not null, 'one-cashbook-entry-per-invoice index exists');
select ok(to_regclass('public.transactions_duplicate_guard_idx') is not null, 'transaction duplicate guard index exists');
select ok(to_regclass('public.invoices_number_lower_uidx') is not null, 'case-insensitive invoice number index exists');
select ok(to_regclass('public.workspace_members_one_owner_uidx') is not null, 'single owner membership index exists');
select ok(to_regclass('public.invoice_items_invoice_line_key') is not null, 'invoice item line uniqueness index exists');

select is(
  (
    select count(*)::int
    from pg_constraint
    where conrelid in (
      'public.workspaces'::regclass,
      'public.workspace_members'::regclass,
      'public.workspace_tax_settings'::regclass,
      'public.user_preferences'::regclass,
      'public.user_settings'::regclass,
      'public.accountant_access'::regclass,
      'public.document_sequences'::regclass,
      'public.transactions'::regclass,
      'public.invoices'::regclass,
      'public.invoice_items'::regclass,
      'public.ai_providers'::regclass,
      'public.ai_models'::regclass
    )
      and contype = 'f'
  ),
  17,
  'expected foreign key constraints are installed'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conname = 'transactions_workspace_fk' and contype = 'f'
  ),
  'transactions workspace composite foreign key exists'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conname = 'invoices_workspace_fk' and contype = 'f'
  ),
  'invoices workspace composite foreign key exists'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conname = 'invoice_items_invoice_fk' and contype = 'f'
  ),
  'invoice_items invoice composite foreign key exists'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conname = 'transactions_related_transaction_fk' and contype = 'f'
  ),
  'transaction self-relation foreign key exists'
);

-- ---------------------------------------------------------------------------
-- Helper functions and triggers
-- ---------------------------------------------------------------------------
select has_function('public', 'is_workspace_owner', array['uuid']::name[], 'is_workspace_owner(uuid) exists');
select has_function('public', 'is_workspace_member', array['uuid']::name[], 'is_workspace_member(uuid) exists');
select has_function('public', 'normalize_description', array['text']::name[], 'normalize_description(text) exists');
select has_function('public', 'next_invoice_number', array['text']::name[], 'next_invoice_number(text) exists');
select has_function('public', 'next_transaction_id', array['text']::name[], 'next_transaction_id(text) exists');

select has_trigger('public', 'workspaces', 'workspaces_create_defaults', 'workspace defaults trigger exists');
select has_trigger('public', 'transactions', 'transactions_validate_relations', 'transaction relation trigger exists');
select has_trigger('public', 'transactions', 'transactions_sync_invoice_payment', 'invoice payment sync trigger exists');
select has_trigger('public', 'invoices', 'invoices_guard_paid_status', 'invoice paid status guard trigger exists');
select has_trigger('public', 'transactions', 'transactions_bump_sequence', 'transaction numbering trigger exists');
select has_trigger('public', 'invoices', 'invoices_bump_sequence', 'invoice numbering trigger exists');

-- Every SECURITY DEFINER function must pin search_path.
select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and not exists (
        select 1
        from unnest(coalesce(p.proconfig, '{}'::text[])) cfg
        where cfg like 'search_path=%'
      )
  ),
  0,
  'all SECURITY DEFINER functions pin search_path'
);

select ok(
  not has_function_privilege('authenticated', 'public.validate_transaction_relations()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.sync_invoice_payment_status()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.guard_invoice_paid_status()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.bump_document_sequence()', 'EXECUTE'),
  'trigger functions are not exposed as client RPCs'
);
select ok(
  not has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.handle_new_workspace()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.guard_workspace_owner_membership()', 'EXECUTE'),
  'auth/bootstrap trigger functions are not exposed as client RPCs'
);

-- ---------------------------------------------------------------------------
-- RLS and privilege posture
-- ---------------------------------------------------------------------------
select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity
      and c.relname in (
        'profiles', 'workspaces', 'workspace_members', 'workspace_tax_settings',
        'user_preferences', 'user_settings', 'accountant_access', 'document_sequences',
        'transactions', 'invoices', 'invoice_items', 'ai_providers', 'ai_models'
      )
  ),
  13,
  'row level security is enabled on every exposed table'
);

select is(
  (
    select count(distinct tablename)::int
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'profiles', 'workspaces', 'workspace_members', 'workspace_tax_settings',
        'user_preferences', 'user_settings', 'accountant_access', 'document_sequences',
        'transactions', 'invoices', 'invoice_items', 'ai_providers', 'ai_models'
      )
  ),
  13,
  'every exposed table has at least one RLS policy'
);

select ok(
  not exists (
    select 1
    from unnest(array[
      'profiles', 'workspaces', 'workspace_members', 'workspace_tax_settings',
      'user_preferences', 'user_settings', 'accountant_access', 'document_sequences',
      'transactions', 'invoices', 'invoice_items', 'ai_providers', 'ai_models'
    ]) as t(name)
    where has_table_privilege('anon', format('public.%I', t.name), 'SELECT')
       or has_table_privilege('anon', format('public.%I', t.name), 'INSERT')
       or has_table_privilege('anon', format('public.%I', t.name), 'UPDATE')
       or has_table_privilege('anon', format('public.%I', t.name), 'DELETE')
  ),
  'anon has no privileges on any exposed table'
);

select is(
  has_table_privilege('authenticated', 'public.ai_providers', 'SELECT'),
  true,
  'authenticated can read ai_providers'
);
select is(
  has_table_privilege('authenticated', 'public.ai_models', 'SELECT'),
  true,
  'authenticated can read ai_models'
);
select ok(
  not has_table_privilege('authenticated', 'public.ai_providers', 'INSERT')
  and not has_table_privilege('authenticated', 'public.ai_providers', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.ai_providers', 'DELETE'),
  'authenticated has no direct write privileges on ai_providers'
);
select ok(
  not has_table_privilege('authenticated', 'public.ai_models', 'INSERT')
  and not has_table_privilege('authenticated', 'public.ai_models', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.ai_models', 'DELETE'),
  'authenticated has no direct write privileges on ai_models'
);

-- ---------------------------------------------------------------------------
-- AI model registry: existing Gemini entries unchanged + planned Adaption entry
-- ---------------------------------------------------------------------------
select is(
  (select name from public.ai_providers where id = 'google_gemini'),
  'Google Gemini',
  'existing Google Gemini provider entry exists'
);
select is(
  (select count(*)::int from public.ai_models where provider_id = 'google_gemini'),
  2,
  'both existing Gemini model entries exist'
);
select ok(
  exists (
    select 1 from public.ai_models
    where provider_id = 'google_gemini'
      and id = 'gemini-3.5-flash-lite'
      and status = 'active'
      and enabled = true
  ),
  'primary Gemini model remains active and enabled'
);
select ok(
  exists (
    select 1 from public.ai_models
    where provider_id = 'google_gemini'
      and id = 'gemini-3.1-flash-lite'
      and status = 'active'
      and enabled = true
  ),
  'fallback Gemini model remains active and enabled'
);

select is(
  (select name from public.ai_providers where id = 'adaption'),
  'Adaption',
  'provider name is Adaption'
);
select is(
  (select status from public.ai_providers where id = 'adaption'),
  'planned',
  'Adaption provider status is planned'
);
select is(
  (select enabled from public.ai_providers where id = 'adaption'),
  false,
  'Adaption provider is disabled'
);
select is(
  (select name from public.ai_models where id = 'gpt-oss-120b-lora'),
  'GPT-OSS 120B LoRA',
  'Adaption model name is GPT-OSS 120B LoRA'
);
select is(
  (select provider_id from public.ai_models where id = 'gpt-oss-120b-lora'),
  'adaption',
  'Adaption model belongs to Adaption provider'
);
select is(
  (select status from public.ai_models where id = 'gpt-oss-120b-lora'),
  'planned',
  'Adaption model status is planned'
);
select is(
  (select enabled from public.ai_models where id = 'gpt-oss-120b-lora'),
  false,
  'Adaption model is disabled'
);
select is(
  (select deployment from public.ai_models where id = 'gpt-oss-120b-lora'),
  'not deployed',
  'Adaption model deployment is not deployed'
);
select is(
  (select metadata from public.ai_models where id = 'gpt-oss-120b-lora'),
  '{}'::jsonb,
  'Adaption model has no invented base revision, training metadata or weights'
);

-- Seed re-run must not duplicate rows.
select lives_ok(
  $$ insert into public.ai_providers (id, name, status, enabled) values ('adaption', 'Adaption', 'planned', false) on conflict (id) do nothing $$,
  'registry insert is idempotent'
);
select is(
  (select count(*)::int from public.ai_providers where id = 'adaption'),
  1,
  'providers remain unique after idempotent insert'
);

select * from finish();
rollback;
