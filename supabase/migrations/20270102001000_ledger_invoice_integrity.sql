-- KasMate ledger and invoicing integrity.
--
-- Adds workspace links, foreign keys, check constraints, duplicate protection,
-- invoice line items, invoice numbering sequences and payment/link triggers.
-- Depends on: 20270101000000_init_kasmate.sql and 20270102000000_workspaces_preferences_settings.sql

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------
create or replace function public.normalize_description(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', ' ', 'g'));
$$;

revoke all on function public.normalize_description(text) from public, anon;
grant execute on function public.normalize_description(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Ensure every referenced (user, country) has a workspace, then link rows
-- ---------------------------------------------------------------------------
insert into public.workspaces (user_id, country, currency, name)
select distinct
  t.user_id,
  t.country,
  case t.country when 'ID' then 'IDR' when 'IN' then 'INR' else 'USD' end,
  case t.country when 'ID' then 'Indonesia workspace' when 'IN' then 'India workspace' else 'US Export workspace' end
from public.transactions t
left join public.workspaces w on w.user_id = t.user_id and w.country = t.country
where w.id is null
on conflict (user_id, country) do nothing;

insert into public.workspaces (user_id, country, currency, name)
select distinct
  i.user_id,
  i.country,
  case i.country when 'ID' then 'IDR' when 'IN' then 'INR' else 'USD' end,
  case i.country when 'ID' then 'Indonesia workspace' when 'IN' then 'India workspace' else 'US Export workspace' end
from public.invoices i
left join public.workspaces w on w.user_id = i.user_id and w.country = i.country
where w.id is null
on conflict (user_id, country) do nothing;

alter table public.transactions add column if not exists workspace_id uuid;
alter table public.invoices add column if not exists workspace_id uuid;

update public.transactions t
set workspace_id = w.id
from public.workspaces w
where w.user_id = t.user_id and w.country = t.country and t.workspace_id is null;

update public.invoices i
set workspace_id = w.id
from public.workspaces w
where w.user_id = i.user_id and w.country = i.country and i.workspace_id is null;

alter table public.transactions alter column workspace_id set not null;
alter table public.invoices alter column workspace_id set not null;

-- ---------------------------------------------------------------------------
-- 3. Transaction constraints, foreign keys and indexes
-- ---------------------------------------------------------------------------
alter table public.transactions
  add constraint transactions_workspace_fk
  foreign key (workspace_id, user_id, country)
  references public.workspaces (id, user_id, country) on delete restrict;

alter table public.transactions
  add constraint transactions_currency_matches_country check (
    (country = 'ID' and currency = 'IDR') or
    (country = 'IN' and currency = 'INR') or
    (country = 'US' and currency = 'USD')
  );

alter table public.transactions
  add constraint transactions_category_matches_type check (
    category = case type
      when 'income' then 'Sales'
      when 'expense' then 'Business Expenses'
      when 'owner_deposit' then 'Owner Deposits'
      when 'owner_withdrawal' then 'Personal Withdrawals'
      when 'debt_payment' then 'Customer Debts'
      when 'refund' then 'Refunds'
      else 'Other Transactions'
    end
  );

alter table public.transactions
  add constraint transactions_payment_method_allowed check (
    payment_method in ('cash', 'bank_transfer', 'qris', 'upi', 'card', 'credit', 'other')
  );

alter table public.transactions
  add constraint transactions_incoterm_check check (
    incoterm is null or incoterm in ('FOB', 'CIF', 'DDP')
  );

alter table public.transactions
  add constraint transactions_quantity_nonnegative check (quantity is null or quantity >= 0);

alter table public.transactions
  add constraint transactions_unit_price_nonnegative check (unit_price is null or unit_price >= 0);

alter table public.transactions
  add constraint transactions_receipt_meta_object check (
    receipt_meta is null or jsonb_typeof(receipt_meta) = 'object'
  );

alter table public.transactions
  add constraint transactions_receipt_items_array check (
    receipt_items is null or jsonb_typeof(receipt_items) = 'array'
  );

alter table public.transactions
  add constraint transactions_related_not_self check (
    related_transaction_id is null or related_transaction_id <> id
  );

alter table public.transactions
  add constraint transactions_related_requires_debt_payment check (
    related_transaction_id is null or type = 'debt_payment'
  );

-- Note: legacy/local datasets may contain debt_payment rows without a related id
-- (the app falls back to matching an open credit sale by customer name).
-- The relation is validated when present; it is not forced by a check constraint.

alter table public.transactions
  add constraint transactions_invoice_link_is_income check (
    invoice_id is null or type = 'income'
  );

alter table public.transactions
  add constraint transactions_related_transaction_fk
  foreign key (user_id, related_transaction_id)
  references public.transactions (user_id, id) on delete restrict;

alter table public.invoices
  add constraint invoices_workspace_fk
  foreign key (workspace_id, user_id, country)
  references public.workspaces (id, user_id, country) on delete restrict;

alter table public.invoices
  add constraint invoices_currency_matches_country check (
    (country = 'ID' and currency = 'IDR') or
    (country = 'IN' and currency = 'INR') or
    (country = 'US' and currency = 'USD')
  );

alter table public.invoices
  add constraint invoices_due_date_after_issue check (due_date >= issue_date);

alter table public.invoices
  add constraint invoices_paid_date_consistent check (
    (status = 'paid' and paid_date is not null) or
    (status = 'unpaid' and paid_date is null)
  );

alter table public.invoices
  add constraint invoices_customer_object check (jsonb_typeof(customer) = 'object');

alter table public.invoices
  add constraint invoices_items_array check (jsonb_typeof(items) = 'array');

alter table public.invoices
  add constraint invoices_id_user_workspace_key unique (id, user_id, workspace_id);

alter table public.transactions
  add constraint transactions_invoice_fk
  foreign key (user_id, invoice_id)
  references public.invoices (user_id, id) on delete set null (invoice_id);

-- At most one linked cashbook entry per invoice (idempotent mark-paid).
create unique index if not exists transactions_invoice_unique_idx
  on public.transactions (user_id, invoice_id) where invoice_id is not null;

-- Prevent exact duplicate transactions (matches Transactions.findDuplicate).
create unique index if not exists transactions_duplicate_guard_idx
  on public.transactions (
    user_id, country, type, date, total,
    coalesce(quantity, '-1'::numeric),
    public.normalize_description(description)
  );

create index if not exists transactions_workspace_fk_idx
  on public.transactions (workspace_id, user_id, country);
create index if not exists transactions_workspace_date_idx
  on public.transactions (workspace_id, date desc);
create index if not exists transactions_workspace_status_idx
  on public.transactions (workspace_id, status);
create index if not exists transactions_related_transaction_idx
  on public.transactions (user_id, related_transaction_id) where related_transaction_id is not null;

create unique index if not exists invoices_number_lower_uidx
  on public.invoices (user_id, lower(number));
create index if not exists invoices_workspace_fk_idx
  on public.invoices (workspace_id, user_id, country);
create index if not exists invoices_workspace_status_due_idx
  on public.invoices (workspace_id, status, due_date);

-- ---------------------------------------------------------------------------
-- 4. Invoice line items (normalized from invoices.items JSONB)
-- ---------------------------------------------------------------------------
create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null,
  invoice_id text not null,
  line_no integer not null check (line_no >= 1),
  description text not null check (char_length(btrim(description)) between 1 and 160),
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(16, 2) not null check (unit_price > 0),
  line_total numeric(18, 2) generated always as (round(quantity * unit_price, 2)) stored,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint invoice_items_invoice_fk
    foreign key (invoice_id, user_id, workspace_id)
    references public.invoices (id, user_id, workspace_id) on delete cascade,
  constraint invoice_items_invoice_line_key unique (user_id, invoice_id, line_no)
);

create index if not exists invoice_items_workspace_invoice_idx
  on public.invoice_items (workspace_id, invoice_id);
create index if not exists invoice_items_invoice_fk_idx
  on public.invoice_items (invoice_id, user_id, workspace_id);

drop trigger if exists invoice_items_set_updated_at on public.invoice_items;
create trigger invoice_items_set_updated_at before update on public.invoice_items
  for each row execute function public.set_updated_at();

-- Backfill line items from existing invoices.items JSONB (read-only on invoices).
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

insert into public.invoice_items (
  user_id, workspace_id, invoice_id, line_no, description, quantity, unit_price
)
select
  i.user_id,
  i.workspace_id,
  i.id,
  e.ordinality::integer,
  left(btrim(coalesce(e.item ->> 'description', 'Item')), 160),
  public._kasmate_try_numeric(e.item ->> 'quantity'),
  public._kasmate_try_numeric(e.item ->> 'unitPrice')
from public.invoices i
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(i.items) = 'array' then i.items else '[]'::jsonb end
) with ordinality as e(item, ordinality)
where btrim(coalesce(e.item ->> 'description', '')) <> ''
  and public._kasmate_try_numeric(e.item ->> 'quantity') > 0
  and public._kasmate_try_numeric(e.item ->> 'unitPrice') > 0
on conflict (user_id, invoice_id, line_no) do nothing;

drop function if exists public._kasmate_try_numeric(text);

-- ---------------------------------------------------------------------------
-- 5. Transaction relation validation and credit-sale integrity
-- ---------------------------------------------------------------------------
create or replace function public.validate_transaction_relations()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_invoice record;
  v_credit record;
  v_paid numeric;
begin
  if tg_op = 'UPDATE' and (
    new.id <> old.id
    or new.user_id <> old.user_id
    or new.country <> old.country
    or new.currency <> old.currency
  ) then
    raise exception 'Transaction identity, user, workspace country and currency are immutable'
      using errcode = '23514';
  end if;

  if new.related_transaction_id is not null then
    select t.id, t.country, t.type, t.payment_method, t.status, t.total
      into v_credit
    from public.transactions t
    where t.user_id = new.user_id and t.id = new.related_transaction_id;

    if not found then
      raise exception 'Related credit sale % was not found for this user', new.related_transaction_id
        using errcode = '23503';
    end if;
    if v_credit.country <> new.country or v_credit.type <> 'income'
       or v_credit.payment_method <> 'credit' or v_credit.status <> 'confirmed' then
      raise exception 'Related transaction must be a confirmed credit sale in the same workspace'
        using errcode = '23514';
    end if;

    select coalesce(sum(p.total), 0)
      into v_paid
    from public.transactions p
    where p.user_id = new.user_id
      and p.related_transaction_id = new.related_transaction_id
      and p.type = 'debt_payment'
      and p.status = 'confirmed'
      and p.id <> new.id;

    if new.total > v_credit.total - v_paid + 0.005 then
      raise exception 'Repayment exceeds the outstanding balance of credit sale %', new.related_transaction_id
        using errcode = '23514';
    end if;
  end if;

  if new.invoice_id is not null then
    select i.country, i.currency, i.status, i.total
      into v_invoice
    from public.invoices i
    where i.user_id = new.user_id and i.id = new.invoice_id;

    if not found then
      raise exception 'Invoice % was not found for this user', new.invoice_id
        using errcode = '23503';
    end if;
    if v_invoice.country <> new.country or v_invoice.currency <> new.currency then
      raise exception 'Linked transaction must match the invoice country and currency'
        using errcode = '23514';
    end if;
  end if;

  -- Protect an open credit sale once repayments reference it.
  if tg_op = 'UPDATE' and exists (
    select 1 from public.transactions p
    where p.user_id = new.user_id and p.related_transaction_id = new.id
  ) then
    if new.type <> 'income' or new.payment_method <> 'credit' or new.status <> 'confirmed' then
      raise exception 'Cannot change a credit sale that has linked repayments'
        using errcode = '23514';
    end if;
    select coalesce(sum(p.total), 0)
      into v_paid
    from public.transactions p
    where p.user_id = new.user_id
      and p.related_transaction_id = new.id
      and p.type = 'debt_payment'
      and p.status = 'confirmed';
    if new.total < v_paid then
      raise exception 'Credit sale total cannot be lower than collected repayments'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists transactions_validate_relations on public.transactions;
create trigger transactions_validate_relations
  before insert or update on public.transactions
  for each row execute function public.validate_transaction_relations();

-- ---------------------------------------------------------------------------
-- 6. Invoice payment sync / guard triggers
-- ---------------------------------------------------------------------------
create or replace function public.sync_invoice_payment_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.invoice_id is not null then
      update public.invoices
      set status = 'unpaid', paid_date = null
      where user_id = old.user_id and id = old.invoice_id and status = 'paid';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.invoice_id is distinct from new.invoice_id
     and old.invoice_id is not null then
    update public.invoices
    set status = 'unpaid', paid_date = null
    where user_id = old.user_id and id = old.invoice_id and status = 'paid';
  end if;

  if new.invoice_id is not null then
    update public.invoices
    set status = 'paid', paid_date = new.date
    where user_id = new.user_id and id = new.invoice_id
      and (status <> 'paid' or paid_date is distinct from new.date);
  end if;

  return new;
end;
$$;

drop trigger if exists transactions_sync_invoice_payment on public.transactions;
create trigger transactions_sync_invoice_payment
  after insert or update or delete on public.transactions
  for each row execute function public.sync_invoice_payment_status();

create or replace function public.guard_invoice_paid_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (
    new.id <> old.id
    or new.user_id <> old.user_id
    or new.country <> old.country
    or new.currency <> old.currency
    or new.number <> old.number
  ) then
    raise exception 'Invoice identity, user, workspace country, currency and number are immutable'
      using errcode = '23514';
  end if;

  if new.status = 'paid' then
    if not exists (
      select 1 from public.transactions t
      where t.user_id = new.user_id and t.invoice_id = new.id
    ) then
      raise exception 'Invoice % cannot be marked paid without a linked cashbook transaction', new.number
        using errcode = '23514';
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'paid' and new.status = 'unpaid' then
    if exists (
      select 1 from public.transactions t
      where t.user_id = new.user_id and t.invoice_id = new.id
    ) then
      raise exception 'Remove the linked cashbook transaction before marking invoice % unpaid', new.number
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists invoices_guard_paid_status on public.invoices;
create trigger invoices_guard_paid_status
  before insert or update on public.invoices
  for each row execute function public.guard_invoice_paid_status();

-- ---------------------------------------------------------------------------
-- 7. Document numbering: preview functions + triggers
-- ---------------------------------------------------------------------------
create or replace function public.next_invoice_number(p_country text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_max integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_country not in ('ID', 'IN', 'US') then
    raise exception 'Invalid country workspace: %', p_country using errcode = '22023';
  end if;

  select greatest(
    coalesce((
      select ds.last_value from public.document_sequences ds
      where ds.user_id = v_uid and ds.country = p_country and ds.doc_type = 'invoice'
    ), 0),
    coalesce((
      select max(substring(i.number from '[0-9]+$')::integer)
      from public.invoices i
      where i.user_id = v_uid and i.country = p_country
        and i.number ~ ('^INV-' || p_country || '-[0-9]+$')
    ), 0)
  ) into v_max;

  return 'INV-' || p_country || '-' || lpad((v_max + 1)::text, 3, '0');
end;
$$;

create or replace function public.next_transaction_id(p_country text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_max integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_country not in ('ID', 'IN', 'US') then
    raise exception 'Invalid country workspace: %', p_country using errcode = '22023';
  end if;

  select greatest(
    coalesce((
      select ds.last_value from public.document_sequences ds
      where ds.user_id = v_uid and ds.country = p_country and ds.doc_type = 'transaction'
    ), 0),
    coalesce((
      select max(substring(t.id from '[0-9]+$')::integer)
      from public.transactions t
      where t.user_id = v_uid and t.country = p_country
        and t.id ~ ('^TX-' || p_country || '-[0-9]+$')
    ), 0)
  ) into v_max;

  return 'TX-' || p_country || '-' || lpad((v_max + 1)::text, 4, '0');
end;
$$;

revoke all on function public.next_invoice_number(text) from public, anon;
revoke all on function public.next_transaction_id(text) from public, anon;
grant execute on function public.next_invoice_number(text) to authenticated;
grant execute on function public.next_transaction_id(text) to authenticated;

create or replace function public.bump_document_sequence()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_doc_type text;
  v_raw text;
  v_country text;
  v_prefix text;
  v_suffix text;
  v_num integer;
begin
  if tg_table_name = 'invoices' then
    v_doc_type := 'invoice';
    v_raw := new.number;
    v_country := new.country;
    v_prefix := 'INV-' || new.country || '-';
  else
    v_doc_type := 'transaction';
    v_raw := new.id;
    v_country := new.country;
    v_prefix := 'TX-' || new.country || '-';
  end if;

  if v_raw is null or left(v_raw, char_length(v_prefix)) <> v_prefix then
    return new;
  end if;
  v_suffix := substring(v_raw from char_length(v_prefix) + 1);
  if v_suffix !~ '^[0-9]+$' then
    return new;
  end if;
  v_num := v_suffix::integer;

  insert into public.document_sequences (user_id, country, doc_type, last_value)
  values (new.user_id, v_country, v_doc_type, v_num)
  on conflict (user_id, country, doc_type) do update
    set last_value = greatest(public.document_sequences.last_value, excluded.last_value),
        updated_at = timezone('utc', now());

  return new;
end;
$$;

drop trigger if exists transactions_bump_sequence on public.transactions;
create trigger transactions_bump_sequence
  after insert or update of id on public.transactions
  for each row execute function public.bump_document_sequence();

drop trigger if exists invoices_bump_sequence on public.invoices;
create trigger invoices_bump_sequence
  after insert or update of number on public.invoices
  for each row execute function public.bump_document_sequence();

-- Trigger functions are invoked by triggers, not by client RPC calls.
revoke all on function public.validate_transaction_relations() from public, anon, authenticated;
revoke all on function public.sync_invoice_payment_status() from public, anon, authenticated;
revoke all on function public.guard_invoice_paid_status() from public, anon, authenticated;
revoke all on function public.bump_document_sequence() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. RLS for new tables and workspace-member read access on existing tables
-- ---------------------------------------------------------------------------
alter table public.invoice_items enable row level security;

revoke all on public.invoice_items from anon, authenticated;
grant select, insert, update, delete on public.invoice_items to authenticated;

-- Additive policy evolution: replace the original owner-all policies with
-- one policy per operation so SELECT can be shared with view-only workspace
-- members without multiple permissive policies. Writes remain owner-only.
drop policy if exists "transactions_owner_all" on public.transactions;
drop policy if exists "transactions_workspace_member_select" on public.transactions;
drop policy if exists "transactions_select_owner_or_member" on public.transactions;
create policy "transactions_select_owner_or_member" on public.transactions
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_workspace_member(workspace_id)
  );

drop policy if exists "transactions_insert_owner" on public.transactions;
create policy "transactions_insert_owner" on public.transactions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_update_owner" on public.transactions;
create policy "transactions_update_owner" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_delete_owner" on public.transactions;
create policy "transactions_delete_owner" on public.transactions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "invoices_owner_all" on public.invoices;
drop policy if exists "invoices_workspace_member_select" on public.invoices;
drop policy if exists "invoices_select_owner_or_member" on public.invoices;
create policy "invoices_select_owner_or_member" on public.invoices
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_workspace_member(workspace_id)
  );

drop policy if exists "invoices_insert_owner" on public.invoices;
create policy "invoices_insert_owner" on public.invoices
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "invoices_update_owner" on public.invoices;
create policy "invoices_update_owner" on public.invoices
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "invoices_delete_owner" on public.invoices;
create policy "invoices_delete_owner" on public.invoices
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "invoice_items_select_member" on public.invoice_items;
drop policy if exists "invoice_items_owner_all" on public.invoice_items;
drop policy if exists "invoice_items_select_owner_or_member" on public.invoice_items;
create policy "invoice_items_select_owner_or_member" on public.invoice_items
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_workspace_member(workspace_id)
  );

drop policy if exists "invoice_items_insert_owner" on public.invoice_items;
create policy "invoice_items_insert_owner" on public.invoice_items
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "invoice_items_update_owner" on public.invoice_items;
create policy "invoice_items_update_owner" on public.invoice_items
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "invoice_items_delete_owner" on public.invoice_items;
create policy "invoice_items_delete_owner" on public.invoice_items
  for delete to authenticated
  using ((select auth.uid()) = user_id);
