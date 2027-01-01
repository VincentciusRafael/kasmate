-- Ledger integrity, credit-sale repayment rules, invoice lifecycle and numbering.
begin;

select no_plan();

insert into auth.users (id, email, raw_user_meta_data)
values
  (
    '44444444-4444-4444-8444-444444444444',
    'ledger@example.test',
    '{"full_name":"Sari","business_name":"Sari Spices"}'::jsonb
  ),
  (
    '55555555-5555-4555-8555-555555555555',
    'other-ledger@example.test',
    '{"full_name":"Dewi","business_name":"Dewi Goods"}'::jsonb
  );

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);
end
$$;

-- ---------------------------------------------------------------------------
-- Numbering previews
-- ---------------------------------------------------------------------------
select is(public.next_transaction_id('ID'), 'TX-ID-0001', 'transaction numbering starts at 0001');
select is(public.next_transaction_id('US'), 'TX-US-0001', 'US transaction numbering is independent');
select is(public.next_invoice_number('ID'), 'INV-ID-001', 'invoice numbering starts at 001');
select is(public.next_invoice_number('IN'), 'INV-IN-001', 'India invoice numbering is independent');
select throws_ok(
  $$ select public.next_invoice_number('XX') $$,
  '22023',
  null,
  'invalid country is rejected by numbering function'
);

-- ---------------------------------------------------------------------------
-- Credit sale and legacy/uplinked debt payments
-- ---------------------------------------------------------------------------
insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  quantity, unit_price, total, currency, payment_method, status, customer
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0001',
  'ID',
  '2027-02-01',
  'Credit sale of spices',
  'income',
  'Sales',
  5,
  2000,
  10000,
  'IDR',
  'credit',
  'confirmed',
  'Sharma Ji'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select ok(exists(select 1 from public.transactions where id = 'TX-ID-0001'), 'credit sale is stored');

-- Matches Transactions.findDuplicate: same country/type/date/total/quantity/description.
select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      quantity, unit_price, total, currency, payment_method, status, customer
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0002',
      'ID',
      '2027-02-01',
      '  CREDIT Sale of Spices!! ',
      'income',
      'Sales',
      5,
      2000,
      10000,
      'IDR',
      'credit',
      'confirmed',
      'Sharma Ji'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23505',
  null,
  'duplicate transaction is rejected by the database guard'
);

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  quantity, unit_price, total, currency, payment_method, status, customer
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0002',
  'ID',
  '2027-02-01',
  'Cash sale of tea',
  'income',
  'Sales',
  2,
  2500,
  5000,
  'IDR',
  'cash',
  'confirmed',
  'Walk-in customer'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select is((select count(*)::int from public.transactions), 2, 'non-duplicate transaction is allowed');

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0003',
      'ID',
      '2027-02-02',
      'Invalid payment method',
      'income',
      'Sales',
      1000,
      'IDR',
      'bitcoin',
      'confirmed'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'unsupported payment method is rejected'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0003',
      'ID',
      '2027-02-02',
      'Category mismatch',
      'income',
      'Refunds',
      1000,
      'IDR',
      'cash',
      'confirmed'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'category must match transaction type'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0003',
      'ID',
      '2027-02-02',
      'Currency mismatch',
      'income',
      'Sales',
      1000,
      'USD',
      'cash',
      'confirmed'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'currency must match the workspace country'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      quantity, total, currency, payment_method, status, receipt_meta
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0003',
      'ID',
      '2027-02-02',
      'Negative quantity',
      'income',
      'Sales',
      -1,
      1000,
      'IDR',
      'cash',
      'confirmed',
      '[]'::jsonb
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'negative quantity and invalid receipt shape are rejected'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      (select id from public.workspaces where user_id = '44444444-4444-4444-8444-444444444444'::uuid and country = 'US'),
      'TX-ID-0003',
      'ID',
      '2027-02-02',
      'Wrong workspace',
      'income',
      'Sales',
      1000,
      'IDR',
      'cash',
      'confirmed'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23503',
  null,
  'workspace composite foreign key rejects country/workspace mismatch'
);

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status, customer
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-US-0001',
  'US',
  '2027-02-01',
  'Export credit sale',
  'income',
  'Sales',
  100,
  'USD',
  'credit',
  'confirmed',
  'US Buyer'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'US';

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status, customer, related_transaction_id
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0003',
  'ID',
  '2027-02-02',
  'First debt repayment',
  'debt_payment',
  'Customer Debts',
  4000,
  'IDR',
  'cash',
  'confirmed',
  'Sharma Ji',
  'TX-ID-0001'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select ok(exists(select 1 from public.transactions where id = 'TX-ID-0003'), 'linked debt repayment is stored');

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, customer, related_transaction_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0004',
      'ID',
      '2027-02-03',
      'Overpayment',
      'debt_payment',
      'Customer Debts',
      7000,
      'IDR',
      'cash',
      'confirmed',
      'Sharma Ji',
      'TX-ID-0001'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'repayment above the outstanding credit balance is rejected'
);

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status, customer, related_transaction_id
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0004',
  'ID',
  '2027-02-03',
  'Final debt repayment',
  'debt_payment',
  'Customer Debts',
  6000,
  'IDR',
  'cash',
  'confirmed',
  'Sharma Ji',
  'TX-ID-0001'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, customer, related_transaction_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0005',
      'ID',
      '2027-02-04',
      'Extra repayment',
      'debt_payment',
      'Customer Debts',
      1,
      'IDR',
      'cash',
      'confirmed',
      'Sharma Ji',
      'TX-ID-0001'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'fully collected credit sale rejects another repayment'
);

select throws_ok(
  $$
    update public.transactions
    set total = 9000
    where id = 'TX-ID-0001'
  $$,
  '23514',
  null,
  'credit sale total cannot drop below collected repayments'
);

select throws_ok(
  $$
    update public.transactions
    set payment_method = 'cash'
    where id = 'TX-ID-0001'
  $$,
  '23514',
  null,
  'credit sale with repayments cannot change payment method'
);

select throws_ok(
  $$
    update public.transactions
    set type = 'expense', category = 'Business Expenses'
    where id = 'TX-ID-0001'
  $$,
  '23514',
  null,
  'credit sale with repayments cannot change type'
);

select throws_ok(
  $$
    update public.transactions
    set country = 'US', workspace_id = (
      select id from public.workspaces
      where user_id = '44444444-4444-4444-8444-444444444444'::uuid and country = 'US'
    )
    where id = 'TX-ID-0001'
  $$,
  '23514',
  null,
  'transaction country is immutable'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, customer, related_transaction_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0005',
      'ID',
      '2027-02-04',
      'Repay non-credit sale',
      'debt_payment',
      'Customer Debts',
      1000,
      'IDR',
      'cash',
      'confirmed',
      'Walk-in customer',
      'TX-ID-0002'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'debt repayment must reference a confirmed credit sale income'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, customer, related_transaction_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0005',
      'ID',
      '2027-02-04',
      'Cross-workspace repayment',
      'debt_payment',
      'Customer Debts',
      50,
      'IDR',
      'cash',
      'confirmed',
      'US Buyer',
      'TX-US-0001'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'debt repayment must reference a credit sale in the same country workspace'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, customer, related_transaction_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0005',
      'ID',
      '2027-02-04',
      'Missing credit sale',
      'debt_payment',
      'Customer Debts',
      50,
      'IDR',
      'cash',
      'confirmed',
      'Sharma Ji',
      'TX-ID-9999'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23503',
  null,
  'debt repayment referencing a missing transaction is rejected'
);

-- Legacy/unlinked debt_payment rows are accepted when related_transaction_id is null.
insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status, customer
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0005',
  'ID',
  '2027-02-04',
  'Legacy debt collection',
  'debt_payment',
  'Customer Debts',
  1000,
  'IDR',
  'cash',
  'confirmed',
  'Legacy Customer'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select ok(exists(select 1 from public.transactions where id = 'TX-ID-0005'), 'unlinked legacy debt payment is preserved');

select throws_ok(
  $$ delete from public.transactions where id = 'TX-ID-0001' $$,
  '23001',
  null,
  'credit sale with linked repayments cannot be deleted'
);

-- ---------------------------------------------------------------------------
-- Invoice lifecycle, line items, immutable numbering and payment sync
-- ---------------------------------------------------------------------------
insert into public.invoices (
  user_id, workspace_id, id, country, number, customer, items, total,
  currency, status, issue_date, due_date, taxable
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'INV-ID-001',
  'ID',
  'INV-ID-001',
  '{"name":"Sharma Ji","email":"sharma@example.test"}'::jsonb,
  '[
    {"description":"Spice pack A","quantity":2,"unitPrice":5000,"total":10000},
    {"description":"Spice pack B","quantity":4,"unitPrice":5000,"total":20000}
  ]'::jsonb,
  30000,
  'IDR',
  'unpaid',
  '2027-02-01',
  '2027-02-15',
  true
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

insert into public.invoice_items (
  user_id, workspace_id, invoice_id, line_no, description, quantity, unit_price
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'INV-ID-001',
  1,
  'Spice pack A',
  2,
  5000
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

insert into public.invoice_items (
  user_id, workspace_id, invoice_id, line_no, description, quantity, unit_price
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'INV-ID-001',
  2,
  'Spice pack B',
  4,
  5000
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select is((select count(*)::int from public.invoice_items where invoice_id = 'INV-ID-001'), 2, 'invoice line items are stored');
select is((select sum(line_total) from public.invoice_items where invoice_id = 'INV-ID-001'), 30000.00::numeric, 'invoice item line totals match the invoice total');
select is(public.next_invoice_number('ID'), 'INV-ID-002', 'invoice insert advances the invoice sequence');

select throws_ok(
  $$
    insert into public.invoice_items (
      user_id, workspace_id, invoice_id, line_no, description, quantity, unit_price
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'INV-ID-001',
      1,
      'Duplicate line',
      1,
      1000
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23505',
  null,
  'duplicate invoice line number is rejected'
);

select throws_ok(
  $$
    insert into public.invoice_items (
      user_id, workspace_id, invoice_id, line_no, description, quantity, unit_price
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'INV-ID-001',
      3,
      'Zero quantity',
      0,
      1000
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'invoice item quantity must be greater than zero'
);

select throws_ok(
  $$
    insert into public.invoices (
      user_id, workspace_id, id, country, number, customer, items, total,
      currency, status, issue_date, due_date, taxable
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'INV-ID-002',
      'ID',
      'INV-ID-002',
      '{"name":"Bad Dates"}'::jsonb,
      '[{"description":"Item","quantity":1,"unitPrice":1000,"total":1000}]'::jsonb,
      1000,
      'IDR',
      'unpaid',
      '2027-02-10',
      '2027-02-01',
      true
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'invoice due date before issue date is rejected'
);

select throws_ok(
  $$
    insert into public.invoices (
      user_id, workspace_id, id, country, number, customer, items, total,
      currency, status, issue_date, due_date, taxable
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'INV-ID-001-lower',
      'ID',
      'inv-id-001',
      '{"name":"Duplicate Number"}'::jsonb,
      '[{"description":"Item","quantity":1,"unitPrice":1000,"total":1000}]'::jsonb,
      1000,
      'IDR',
      'unpaid',
      '2027-02-01',
      '2027-02-15',
      true
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23505',
  null,
  'invoice number uniqueness is case-insensitive per user'
);

select throws_ok(
  $$
    insert into public.invoices (
      user_id, workspace_id, id, country, number, customer, items, total,
      currency, status, issue_date, due_date, paid_date, taxable
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'INV-ID-003',
      'ID',
      'INV-ID-003',
      '{"name":"Bad Paid Date"}'::jsonb,
      '[{"description":"Item","quantity":1,"unitPrice":1000,"total":1000}]'::jsonb,
      1000,
      'IDR',
      'unpaid',
      '2027-02-01',
      '2027-02-15',
      '2027-02-05',
      true
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'unpaid invoice cannot carry a paid date'
);

select throws_ok(
  $$
    update public.invoices
    set status = 'paid', paid_date = '2027-02-05'
    where id = 'INV-ID-001'
  $$,
  '23514',
  null,
  'invoice cannot be marked paid without a linked cashbook transaction'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, invoice_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0006',
      'ID',
      '2027-02-05',
      'Wrong type for invoice',
      'expense',
      'Business Expenses',
      30000,
      'IDR',
      'bank_transfer',
      'confirmed',
      'INV-ID-001'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23514',
  null,
  'invoice-linked cashbook entry must be an income transaction'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, invoice_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-US-0002',
      'US',
      '2027-02-05',
      'Wrong country for invoice',
      'income',
      'Sales',
      30000,
      'USD',
      'bank_transfer',
      'confirmed',
      'INV-ID-001'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'US'
  $$,
  '23514',
  null,
  'invoice-linked transaction must match invoice country and currency'
);

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status, invoice_id
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0006',
  'ID',
  '2027-02-05',
  'Invoice INV-ID-001 payment',
  'income',
  'Sales',
  30000,
  'IDR',
  'bank_transfer',
  'confirmed',
  'INV-ID-001'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

select is(
  (select status from public.invoices where id = 'INV-ID-001'),
  'paid',
  'linked cashbook entry marks the invoice paid'
);
select is(
  (select paid_date from public.invoices where id = 'INV-ID-001'),
  '2027-02-05'::date,
  'invoice paid_date is taken from the linked transaction date'
);

select throws_ok(
  $$
    insert into public.transactions (
      user_id, workspace_id, id, country, date, description, type, category,
      total, currency, payment_method, status, invoice_id
    )
    select
      '44444444-4444-4444-8444-444444444444'::uuid,
      w.id,
      'TX-ID-0007',
      'ID',
      '2027-02-06',
      'Second payment for same invoice',
      'income',
      'Sales',
      30000,
      'IDR',
      'bank_transfer',
      'confirmed',
      'INV-ID-001'
    from public.workspaces w
    where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
      and w.country = 'ID'
  $$,
  '23505',
  null,
  'second cashbook entry for the same invoice is rejected (idempotency guard)'
);

select throws_ok(
  $$
    update public.invoices
    set status = 'unpaid', paid_date = null
    where id = 'INV-ID-001'
  $$,
  '23514',
  null,
  'invoice cannot be marked unpaid while a linked transaction exists'
);

delete from public.transactions where id = 'TX-ID-0006';

select is(
  (select status from public.invoices where id = 'INV-ID-001'),
  'unpaid',
  'deleting the linked transaction returns the invoice to unpaid'
);
select is(
  (select paid_date from public.invoices where id = 'INV-ID-001'),
  null,
  'deleting the linked transaction clears invoice paid_date'
);

insert into public.transactions (
  user_id, workspace_id, id, country, date, description, type, category,
  total, currency, payment_method, status, invoice_id
)
select
  '44444444-4444-4444-8444-444444444444'::uuid,
  w.id,
  'TX-ID-0007',
  'ID',
  '2027-02-06',
  'Invoice INV-ID-001 payment retry',
  'income',
  'Sales',
  30000,
  'IDR',
  'bank_transfer',
  'confirmed',
  'INV-ID-001'
from public.workspaces w
where w.user_id = '44444444-4444-4444-8444-444444444444'::uuid
  and w.country = 'ID';

update public.transactions set date = '2027-02-07' where id = 'TX-ID-0007';

select is(
  (select paid_date from public.invoices where id = 'INV-ID-001'),
  '2027-02-07'::date,
  'updating the linked transaction date keeps invoice paid_date in sync'
);

delete from public.invoices where id = 'INV-ID-001';

select is((select count(*)::int from public.invoices where id = 'INV-ID-001'), 0, 'invoice can be deleted');
select is(
  (select invoice_id from public.transactions where id = 'TX-ID-0007'),
  null,
  'deleting an invoice keeps the sale in the cashbook but clears the link'
);
select is(
  (select count(*)::int from public.invoice_items where invoice_id = 'INV-ID-001'),
  0,
  'deleting an invoice cascades its line items'
);

select is(public.next_transaction_id('ID'), 'TX-ID-0008', 'transaction sequence continues after deletes');
select is(public.next_transaction_id('US'), 'TX-US-0002', 'US transaction sequence is independent');
select is(public.next_invoice_number('ID'), 'INV-ID-002', 'invoice sequence is not decremented by a deleted invoice');

-- Invoice item ownership is isolated from the second user.
reset role;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
end
$$;

select is((select count(*)::int from public.transactions), 0, 'second user cannot see the ledger transactions');
select is((select count(*)::int from public.invoices), 0, 'second user cannot see the ledger invoices');
select is((select count(*)::int from public.invoice_items), 0, 'second user cannot see the ledger invoice items');

reset role;

-- Deleting the auth user cascades all private data owned by that user.
select lives_ok(
  $$ delete from auth.users where id = '44444444-4444-4444-8444-444444444444' $$,
  'deleting an auth user cascades their private rows'
);
select is(
  (select count(*)::int from public.transactions where user_id = '44444444-4444-4444-8444-444444444444'),
  0,
  'deleting an auth user removes their transactions'
);
select is(
  (select count(*)::int from public.workspaces where user_id = '44444444-4444-4444-8444-444444444444'),
  0,
  'deleting an auth user removes their workspaces'
);

select * from finish();
rollback;
