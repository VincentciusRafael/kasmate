-- Auth bootstrap triggers, workspace isolation, accountant view-only access and RLS.
begin;

select no_plan();

-- ---------------------------------------------------------------------------
-- Three auth users: owner, other owner, and a shared view-only accountant.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'owner@example.test',
    '{"full_name":"Ayu","business_name":"Kopi Senja"}'::jsonb
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'other@example.test',
    '{"full_name":"Bima","business_name":"Nusantara Bites"}'::jsonb
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'accountant@example.test',
    '{"full_name":"Raka"}'::jsonb
  );

select is((select count(*)::int from public.profiles), 3, 'auth trigger creates a profile for every user');
select is(
  (select owner_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'Ayu',
  'profile owner name is populated from auth metadata'
);
select is(
  (select business_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'Kopi Senja',
  'profile business name is populated from auth metadata'
);
select is((select count(*)::int from public.user_preferences), 3, 'auth trigger creates preferences for every user');
select is((select count(*)::int from public.user_settings), 3, 'auth trigger creates settings for every user');
select is((select count(*)::int from public.workspaces), 9, 'auth trigger creates three country workspaces per user');
select is((select count(*)::int from public.workspace_members), 9, 'auth trigger creates one owner membership per workspace');
select is((select count(*)::int from public.workspace_tax_settings), 9, 'auth trigger creates tax settings per workspace');
select is((select count(*)::int from public.document_sequences), 18, 'auth trigger creates two document sequences per workspace');

select is(
  (
    select array_agg(country order by country)
    from public.workspaces
    where user_id = '11111111-1111-4111-8111-111111111111'
  ),
  array['ID', 'IN', 'US'],
  'owner has ID, IN and US workspaces'
);
select is(
  (
    select count(*)::int
    from public.workspaces
    where user_id = '11111111-1111-4111-8111-111111111111'
      and (
        (country = 'ID' and currency = 'IDR')
        or (country = 'IN' and currency = 'INR')
        or (country = 'US' and currency = 'USD')
      )
  ),
  3,
  'workspace currencies match their countries'
);
select is(
  (
    select count(*)::int
    from public.workspace_tax_settings
    where user_id = '11111111-1111-4111-8111-111111111111'
      and (
        (country = 'ID' and basis = 'turnover' and rate = 0.005 and allowance = 500000000 and verified = false)
        or (country = 'IN' and basis = 'turnover' and rate = 0.01 and allowance = 1500000 and verified = false)
        or (country = 'US' and basis = 'landed_cost' and rate is null and allowance is null and verified = false)
      )
  ),
  3,
  'illustrative per-workspace tax defaults match the app country rules'
);
select is(
  (
    select count(*)::int
    from public.workspace_members
    where user_id = '11111111-1111-4111-8111-111111111111' and role = 'owner'
  ),
  3,
  'owner membership rows are created for all three workspaces'
);

-- Capture the owner's ID workspace id for later cross-role checks.
do $$
begin
  perform set_config(
    'test.u1_workspace_id',
    (
      select id::text
      from public.workspaces
      where user_id = '11111111-1111-4111-8111-111111111111'
        and country = 'ID'
    ),
    true
  );
end
$$;

-- ---------------------------------------------------------------------------
-- Owner session
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
end
$$;

select is((select id::text from public.profiles), '11111111-1111-4111-8111-111111111111', 'owner sees only their own profile');
select is((select count(*)::int from public.workspaces), 3, 'owner sees only their own three workspaces');
select is((select count(*)::int from public.workspace_members), 3, 'owner sees only their own owner memberships');
select is((select count(*)::int from public.user_preferences), 1, 'owner sees only their own preferences');
select is((select count(*)::int from public.user_settings), 1, 'owner sees only their own settings');
select is((select count(*)::int from public.accountant_access), 0, 'owner has no accountant metadata before inserting it');

select is(public.next_invoice_number('ID'), 'INV-ID-001', 'next invoice number starts at INV-ID-001');
select is(public.next_transaction_id('ID'), 'TX-ID-0001', 'next transaction id starts at TX-ID-0001');

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status
)
select
  '11111111-1111-4111-8111-111111111111'::uuid,
  w.id,
  'TX-ID-0001',
  'ID',
  '2027-01-01',
  'Sold 10 coffees',
  'income',
  'Sales',
  250000,
  'IDR',
  'cash',
  'confirmed'
from public.workspaces w
where w.user_id = '11111111-1111-4111-8111-111111111111'::uuid
  and w.country = 'ID';

select is((select count(*)::int from public.transactions), 1, 'owner can insert and read their own transaction');
select is(
  (
    select last_value
    from public.document_sequences
    where user_id = '11111111-1111-4111-8111-111111111111'
      and country = 'ID'
      and doc_type = 'transaction'
  ),
  1,
  'transaction insert advances the document sequence'
);

insert into public.invoices (
  user_id, workspace_id, id, country, number, customer, items, total,
  currency, status, issue_date, due_date, taxable
)
select
  '11111111-1111-4111-8111-111111111111'::uuid,
  w.id,
  'INV-ID-001',
  'ID',
  'INV-ID-001',
  '{"name":"Sharma Ji"}'::jsonb,
  '[{"description":"Chai cups","quantity":12,"unitPrice":1250,"total":15000}]'::jsonb,
  15000,
  'IDR',
  'unpaid',
  '2027-01-01',
  '2027-01-15',
  true
from public.workspaces w
where w.user_id = '11111111-1111-4111-8111-111111111111'::uuid
  and w.country = 'ID';

insert into public.invoice_items (
  user_id, workspace_id, invoice_id, line_no, description, quantity, unit_price
)
select
  '11111111-1111-4111-8111-111111111111'::uuid,
  w.id,
  'INV-ID-001',
  1,
  'Chai cups',
  12,
  1250
from public.workspaces w
where w.user_id = '11111111-1111-4111-8111-111111111111'::uuid
  and w.country = 'ID';

select is(
  (select line_total from public.invoice_items where invoice_id = 'INV-ID-001' and line_no = 1),
  15000.00::numeric,
  'invoice item generated line_total is rounded to two decimals'
);
select is(public.next_invoice_number('ID'), 'INV-ID-002', 'next invoice number increments after INV-ID-001');

insert into public.accountant_access (
  user_id, status, scope, accountant_name, accountant_firm, accountant_email, accountant_credential
)
values (
  '11111111-1111-4111-8111-111111111111'::uuid,
  'active',
  'view_only',
  'Raka',
  'Mahendra & Rekan',
  'raka@mahendra.example',
  'Illustrative CA profile'
);

insert into public.workspace_members (workspace_id, user_id, role)
select
  w.id,
  '33333333-3333-4333-8333-333333333333'::uuid,
  'accountant_viewer'
from public.workspaces w
where w.user_id = '11111111-1111-4111-8111-111111111111'::uuid
  and w.country = 'ID';

select is(
  (
    select count(*)::int
    from public.workspace_members
    where workspace_id = current_setting('test.u1_workspace_id')::uuid
      and user_id = '33333333-3333-4333-8333-333333333333'::uuid
      and role = 'accountant_viewer'
  ),
  1,
  'workspace owner can add a view-only accountant member'
);

-- ---------------------------------------------------------------------------
-- Second owner: full isolation from the first owner
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
end
$$;

select is((select count(*)::int from public.profiles), 1, 'second owner sees only their own profile');
select is(
  (select count(*)::int from public.profiles where id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'second owner cannot see the first owner profile'
);
select is((select count(*)::int from public.workspaces), 3, 'second owner sees only their own three workspaces');
select is(
  (select count(*)::int from public.workspaces where user_id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'second owner cannot see the first owner workspaces'
);
select is((select count(*)::int from public.transactions), 0, 'second owner cannot see the first owner transactions');
select is((select count(*)::int from public.invoices), 0, 'second owner cannot see the first owner invoices');
select is((select count(*)::int from public.invoice_items), 0, 'second owner cannot see the first owner invoice items');
select is((select count(*)::int from public.workspace_members), 3, 'second owner sees only their own memberships');

select is_empty(
  $$ update public.transactions set description = 'hacked' where id = 'TX-ID-0001' returning id $$,
  'second owner update on first owner transaction affects zero rows'
);
select is_empty(
  $$ delete from public.transactions where id = 'TX-ID-0001' returning id $$,
  'second owner delete on first owner transaction affects zero rows'
);
select is_empty(
  $$ update public.invoices set notes = 'hacked' where id = 'INV-ID-001' returning id $$,
  'second owner update on first owner invoice affects zero rows'
);
select is_empty(
  $$ delete from public.invoices where id = 'INV-ID-001' returning id $$,
  'second owner delete on first owner invoice affects zero rows'
);
select is_empty(
  $$ delete from public.invoice_items where invoice_id = 'INV-ID-001' returning id $$,
  'second owner delete on first owner invoice item affects zero rows'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    select
      '11111111-1111-4111-8111-111111111111'::uuid,
      w.id,
      'TX-ID-0002',
      'ID',
      '2027-01-02',
      'Forged entry',
      'income',
      'Sales',
      1000,
      'IDR',
      'cash',
      'confirmed'
    from public.workspaces w
    where w.user_id = '22222222-2222-4222-8222-222222222222'::uuid
      and w.country = 'ID'
  $$,
  '42501',
  null,
  'second owner cannot insert a transaction attributed to another user'
);

select throws_ok(
  $$
    insert into public.workspace_members (workspace_id, user_id, role)
    values (
      current_setting('test.u1_workspace_id')::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      'accountant_viewer'
    )
  $$,
  '42501',
  null,
  'non-owner cannot add a member to another owner workspace'
);

select is_empty(
  $$
    update public.workspace_members
    set role = 'accountant_viewer'
    where workspace_id = current_setting('test.u1_workspace_id')::uuid
    returning id
  $$,
  'non-owner cannot update members of another owner workspace'
);

-- ---------------------------------------------------------------------------
-- Accountant: read-only access to the shared workspace, no write access
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);
end
$$;

select is(
  (select count(*)::int from public.workspaces),
  4,
  'accountant sees their own three workspaces plus the shared workspace'
);
select is(
  (
    select count(*)::int
    from public.workspaces
    where id = current_setting('test.u1_workspace_id')::uuid
  ),
  1,
  'accountant can read the shared workspace'
);
select is(
  (select count(*)::int from public.workspace_tax_settings where workspace_id = current_setting('test.u1_workspace_id')::uuid),
  1,
  'accountant can read shared workspace tax settings'
);
select is(
  (select count(*)::int from public.transactions where id = 'TX-ID-0001'),
  1,
  'accountant can read transactions in the shared workspace'
);
select is(
  (select count(*)::int from public.invoices where id = 'INV-ID-001'),
  1,
  'accountant can read invoices in the shared workspace'
);
select is(
  (select count(*)::int from public.invoice_items where invoice_id = 'INV-ID-001'),
  1,
  'accountant can read invoice items in the shared workspace'
);
select is(
  (select count(*)::int from public.workspace_members where workspace_id = current_setting('test.u1_workspace_id')::uuid),
  1,
  'accountant sees only their own membership row in the shared workspace'
);
select is(
  (select count(*)::int from public.profiles where id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'accountant cannot read the owner profile'
);
select is(
  (select count(*)::int from public.user_preferences where user_id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'accountant cannot read owner preferences'
);
select is(
  (select count(*)::int from public.user_settings where user_id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'accountant cannot read owner settings'
);
select is(
  (select count(*)::int from public.accountant_access where user_id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'accountant cannot read owner accountant metadata'
);
select is(
  (select count(*)::int from public.document_sequences where user_id = '11111111-1111-4111-8111-111111111111'::uuid),
  0,
  'accountant cannot read owner document sequences'
);
select is(
  (select count(*)::int from public.ai_providers),
  2,
  'authenticated accountant can read shared AI registry reference data'
);

select is_empty(
  $$ update public.transactions set description = 'accountant edit' where id = 'TX-ID-0001' returning id $$,
  'accountant cannot update shared workspace transactions'
);
select is_empty(
  $$ delete from public.transactions where id = 'TX-ID-0001' returning id $$,
  'accountant cannot delete shared workspace transactions'
);
select is_empty(
  $$ update public.invoices set notes = 'accountant edit' where id = 'INV-ID-001' returning id $$,
  'accountant cannot update shared workspace invoices'
);
select is_empty(
  $$ delete from public.invoices where id = 'INV-ID-001' returning id $$,
  'accountant cannot delete shared workspace invoices'
);
select is_empty(
  $$ delete from public.invoice_items where invoice_id = 'INV-ID-001' returning id $$,
  'accountant cannot delete shared workspace invoice items'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    values (
      '11111111-1111-4111-8111-111111111111'::uuid,
      current_setting('test.u1_workspace_id')::uuid,
      'TX-ID-0003',
      'ID',
      '2027-01-03',
      'Accountant edit',
      'expense',
      'Business Expenses',
      1000,
      'IDR',
      'cash',
      'confirmed'
    )
  $$,
  '42501',
  null,
  'accountant cannot insert transactions attributed to the owner'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    values (
      '33333333-3333-4333-8333-333333333333'::uuid,
      current_setting('test.u1_workspace_id')::uuid,
      'TX-ID-0004',
      'ID',
      '2027-01-03',
      'Accountant edit',
      'expense',
      'Business Expenses',
      1000,
      'IDR',
      'cash',
      'confirmed'
    )
  $$,
  '23503',
  null,
  'workspace foreign key blocks an accountant from writing into the shared workspace'
);

select throws_ok(
  $$
    insert into public.workspace_members (workspace_id, user_id, role)
    values (
      current_setting('test.u1_workspace_id')::uuid,
      '33333333-3333-4333-8333-333333333333'::uuid,
      'accountant_viewer'
    )
  $$,
  '42501',
  null,
  'view-only accountant cannot change workspace membership'
);

select is_empty(
  $$
    update public.workspace_members
    set role = 'owner'
    where workspace_id = current_setting('test.u1_workspace_id')::uuid
    returning id
  $$,
  'view-only accountant cannot escalate their membership role'
);

-- ---------------------------------------------------------------------------
-- Anonymous role has no table access
-- ---------------------------------------------------------------------------
reset role;
set local role anon;

select throws_ok(
  $$ select 1 from public.transactions limit 1 $$,
  '42501',
  null,
  'anon cannot read transactions'
);
select throws_ok(
  $$ select 1 from public.workspaces limit 1 $$,
  '42501',
  null,
  'anon cannot read workspaces'
);
select throws_ok(
  $$ select 1 from public.ai_models limit 1 $$,
  '42501',
  null,
  'anon cannot read ai_models'
);

reset role;

select * from finish();
rollback;
