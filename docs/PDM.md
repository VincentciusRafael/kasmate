# Physical Data Model (PDM)

Target: PostgreSQL / Supabase. Schema: `public` (plus Supabase-managed `auth.users`). All timestamps are `timestamptz` stored in UTC via `timezone('utc', now())`. Money and rates use `numeric`.

Existing tables/columns from `20270101000000_init_kasmate.sql` are preserved. The additions below are in `supabase/migrations/20270102000000_workspaces_preferences_settings.sql`, `20270102001000_ledger_invoice_integrity.sql`, and `20270102002000_ai_model_registry.sql`.

## 1. Table inventory (13 tables)

| Table | Origin | Purpose |
| --- | --- | --- |
| `profiles` | init | One row per auth user: profile + legacy prefs/settings snapshot |
| `transactions` | init + extended | Cashbook entries with workspace, integrity constraints and relations |
| `invoices` | init + extended | Customer invoices with workspace, numbering and payment guards |
| `workspaces` | new | One ID/IN/US ledger workspace per user |
| `workspace_members` | new | Owner / view-only accountant membership |
| `workspace_tax_settings` | new | Illustrative per-workspace tax planning parameters |
| `user_preferences` | new | Normalized app preferences |
| `user_settings` | new | Cash-health thresholds and US export defaults |
| `accountant_access` | new | Owner-only Accountant Portal preview metadata |
| `document_sequences` | new | Per-user/country/doc-type numbering counters |
| `invoice_items` | new | Normalized invoice line items |
| `ai_providers` | new | AI provider reference registry |
| `ai_models` | new | AI model reference registry |

## 2. Existing tables (extended in place)

### 2.1 `public.profiles`

| Column | Type | Constraints / default |
| --- | --- | --- |
| `id` | `uuid` | PK, FK → `auth.users(id)` on delete cascade |
| `owner_name` | `text` | not null, default `''`, length ≤ 120 |
| `business_name` | `text` | not null, default `''`, length ≤ 160 |
| `email` | `text` | not null, default `''`, length ≤ 160 |
| `active_country` | `text` | not null, default `'ID'`, in (`ID`,`IN`,`US`) |
| `active_view` | `text` | not null, default `'dashboard'`, length ≤ 40 |
| `lang` | `text` | not null, default `'en'`, in (`en`,`id`) |
| `theme` | `text` | not null, default `'light'`, in (`light`,`dark`) |
| `schema_version` | `integer` | not null, default 1 |
| `prefs` | `jsonb` | not null, default `'{}'` — legacy snapshot |
| `settings` | `jsonb` | not null, default `'{}'` — legacy snapshot |
| `created_at`, `updated_at` | `timestamptz` | not null, default UTC now |

- Trigger: `profiles_set_updated_at` (before update).
- RLS: `profiles_owner_all` (all operations for authenticated, `auth.uid() = id`).
- New-user trigger populates profile from auth metadata (`full_name`/`owner_name`, `business_name`, `email`); `prefs`/`settings` JSONB are backfilled into normalized tables without being overwritten.

### 2.2 `public.transactions`

Base columns from init: `user_id uuid`, `id text` (1–64), `country text`, `date date`, `description text` (≤400), `type text` (7 types), `category text` (≤80), `subcategory text`, `quantity numeric(14,3)`, `unit text`, `unit_price numeric(16,2)`, `total numeric(16,2)` (≥0), `currency text`, `taxable boolean`, `payment_method text`, `customer text`, `status text` (`confirmed`/`pending`), `source_text text`, `related_transaction_id text`, `invoice_id text`, `incoterm text`, `needs_confirmation_reason text`, `notes text`, `receipt_meta jsonb`, `receipt_items jsonb`, `extra jsonb` default `'{}'`, `created_at`, `updated_at`.

Added column:

| Column | Type | Constraints |
| --- | --- | --- |
| `workspace_id` | `uuid` | not null; composite FK → `workspaces(id, user_id, country)` on delete restrict |

Additional constraints (init primary key `(user_id, id)` and inline checks remain):

- `transactions_currency_matches_country`: `ID/IDR`, `IN/INR`, `US/USD`.
- `transactions_category_matches_type`: category is the fixed mapping of type (`income→Sales`, `expense→Business Expenses`, `owner_deposit→Owner Deposits`, `owner_withdrawal→Personal Withdrawals`, `debt_payment→Customer Debts`, `refund→Refunds`, `other→Other Transactions`).
- `transactions_payment_method_allowed`: `cash`, `bank_transfer`, `qris`, `upi`, `card`, `credit`, `other`.
- `transactions_incoterm_check`: null or `FOB`/`CIF`/`DDP`.
- `transactions_quantity_nonnegative`, `transactions_unit_price_nonnegative`.
- `transactions_receipt_meta_object`, `transactions_receipt_items_array`.
- `transactions_related_not_self`: related id cannot equal id.
- `transactions_related_requires_debt_payment`: only `debt_payment` may have a related transaction (unlinked legacy `debt_payment` rows remain valid).
- `transactions_invoice_link_is_income`: linked invoice requires `type = 'income'`.
- `transactions_related_transaction_fk`: `(user_id, related_transaction_id)` → `transactions(user_id, id)` on delete restrict.
- `transactions_invoice_fk`: `(user_id, invoice_id)` → `invoices(user_id, id)` on delete set null (`invoice_id` only, preserving the sale and `user_id`).

Indexes:

- Existing: `transactions_user_country_date_idx (user_id, country, date desc)`, `transactions_user_status_idx (user_id, status)`, `transactions_user_invoice_idx (user_id, invoice_id) WHERE invoice_id IS NOT NULL`.
- Added: `transactions_workspace_fk_idx (workspace_id, user_id, country)` supporting `transactions_workspace_fk`; `transactions_workspace_date_idx (workspace_id, date desc)`; `transactions_workspace_status_idx (workspace_id, status)`; `transactions_related_transaction_idx (user_id, related_transaction_id) WHERE related_transaction_id IS NOT NULL`; unique `transactions_invoice_unique_idx (user_id, invoice_id) WHERE invoice_id IS NOT NULL`; unique `transactions_duplicate_guard_idx (user_id, country, type, date, total, coalesce(quantity, -1), normalize_description(description))`.

Triggers:

- `transactions_set_updated_at` before update (init).
- `transactions_validate_relations` before insert/update: immutable identity (`id`, `user_id`, `country`, `currency`); validates related credit sale, country, confirmed status and outstanding balance; validates invoice country/currency; protects credit sales with linked repayments from type/payment/status changes or total reductions below collected repayments.
- `transactions_sync_invoice_payment` after insert/update/delete: sets/unsets invoice paid status and `paid_date` from the linked transaction date.
- `transactions_bump_sequence` after insert/update of `id`: advances `document_sequences` for `TX-<CC>-NNNN`.

RLS: 4 per-operation policies: `transactions_select_owner_or_member`, `transactions_insert_owner`, `transactions_update_owner`, `transactions_delete_owner`. This additive migration replaces the original `transactions_owner_all` policy so the select policy can include view-only workspace members without multiple permissive policies.

### 2.3 `public.invoices`

Base columns from init: `user_id uuid`, `id text` (1–64), `country text`, `number text` (≤40), `customer jsonb` default `'{}'`, `items jsonb` default `'[]'`, `total numeric(16,2)` (≥0), `currency text`, `status text` (`unpaid`/`paid`), `issue_date date`, `due_date date`, `paid_date date`, `taxable boolean` default true, `notes text`, `created_at`, `updated_at`; primary key `(user_id, id)`; init unique `(user_id, country, number)`.

Added column:

| Column | Type | Constraints |
| --- | --- | --- |
| `workspace_id` | `uuid` | not null; composite FK → `workspaces(id, user_id, country)` on delete restrict |

Additional constraints/indexes:

- `invoices_currency_matches_country`: `ID/IDR`, `IN/INR`, `US/USD`.
- `invoices_due_date_after_issue`: `due_date >= issue_date`.
- `invoices_paid_date_consistent`: paid requires non-null `paid_date`; unpaid requires null `paid_date`.
- `invoices_customer_object`, `invoices_items_array`.
- `invoices_id_user_workspace_key` unique `(id, user_id, workspace_id)` for `invoice_items` FK.
- Existing index `invoices_user_status_due_idx`; added `invoices_workspace_fk_idx (workspace_id, user_id, country)`; `invoices_workspace_status_due_idx (workspace_id, status, due_date)`; unique `invoices_number_lower_uidx (user_id, lower(number))`.

Triggers:

- `invoices_set_updated_at` before update (init).
- `invoices_guard_paid_status` before insert/update: immutable identity/user/country/currency/number; paid requires a linked transaction; unpaid transition requires no linked transaction remaining.
- `invoices_bump_sequence` after insert/update of `number`: advances `document_sequences` for `INV-<CC>-NNN`.

RLS: 4 per-operation policies: `invoices_select_owner_or_member`, `invoices_insert_owner`, `invoices_update_owner`, `invoices_delete_owner` (replacing the original `invoices_owner_all`).

## 3. New workspace and profile tables

### 3.1 `public.workspaces`

| Column | Type | Constraints / default |
| --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `uuid` | not null, FK → `auth.users(id)` on delete cascade |
| `country` | `text` | not null, in (`ID`,`IN`,`US`) |
| `currency` | `text` | not null, in (`IDR`,`INR`,`USD`) |
| `name` | `text` | not null, trimmed length 1–100 |
| `created_at`, `updated_at` | `timestamptz` | not null, default UTC now |

Constraints: `workspaces_currency_matches_country`, unique `(user_id, country)`, unique `(id, user_id)`, unique `(id, user_id, country)`. Index `workspaces_user_id_idx`. Triggers: `workspaces_set_updated_at`, `workspaces_create_defaults` (after insert: owner membership, default tax settings, two sequences per country). RLS: select (owner or member), insert/update/delete owner.

### 3.2 `public.workspace_members`

`id uuid` PK default `gen_random_uuid()`, `workspace_id uuid` not null FK → `workspaces(id)` cascade, `user_id uuid` not null FK → `auth.users(id)` cascade, `role text` not null in (`owner`,`accountant_viewer`), `created_at`, `updated_at`; unique `(workspace_id, user_id)`; partial unique `workspace_members_one_owner_uidx (workspace_id) WHERE role = 'owner'`; index `workspace_members_user_id_idx`. Triggers: `workspace_members_guard_owner` (before insert/update: owner membership must reference the workspace owner), `workspace_members_set_updated_at`. RLS: select own row or workspace owner; insert/update/delete workspace owner.

### 3.3 `public.workspace_tax_settings`

`workspace_id uuid` PK; `user_id uuid` not null; `country text` not null in (`ID`,`IN`,`US`); `basis text` not null in (`turnover`,`landed_cost`); `rule_name text` not null length 1–120; `rule_version text` not null default `'Illustrative 1.0'` length ≤ 60; `verified boolean` not null default false; `rate numeric(7,6)` null or 0–1; `allowance numeric(16,2)` null or ≥ 0; `created_at`, `updated_at`. Composite FK `(workspace_id, user_id, country)` → `workspaces(id, user_id, country)` cascade, supported by index `workspace_tax_settings_workspace_fk_idx (workspace_id, user_id, country)`. Checks: turnover requires non-null rate and allowance; landed_cost requires both null; ID/IN must use turnover and US must use landed_cost. Trigger `workspace_tax_settings_set_updated_at`. RLS: read by owner or workspace member; write by owner only (4 policies).

### 3.4 `public.user_preferences`

`user_id uuid` PK FK → `auth.users(id)` cascade; `sidebar_collapsed boolean` default false; `dash_period` / `tax_period text` default `'12m'` in (`month`,`30d`,`90d`,`12m`,`all`); `chart_view` default `'monthly'` in (`monthly`,`weekly`); `invoice_filter` default `'all'` in (`all`,`unpaid`,`paid`,`overdue`); `read_notifications jsonb` default `'[]'` (array); `us_checklist jsonb` default `'{}'` (object); `us_draft jsonb` null or object; `welcome_seen boolean` default false; timestamps. Trigger `user_preferences_set_updated_at`. RLS: `user_preferences_owner_all`.

### 3.5 `public.user_settings`

`user_id uuid` PK FK → `auth.users(id)` cascade; `cash_health_safe_runway_months numeric(6,2)` default 3 (> 0); `cash_health_caution_runway_months numeric(6,2)` default 1 (≥ 0, ≤ safe runway); `cash_health_safe_net_margin_pct numeric(6,2)` default 5 (−100…100); `us_export_fx_rate numeric(16,2)` default 16000 (≥ 1); `us_export_freight numeric(16,2)` default 185 (≥ 0); `us_export_insurance numeric(16,2)` default 12 (≥ 0); `us_export_destination_costs numeric(16,2)` default 95 (≥ 0); `us_export_duty_rate_pct numeric(7,4)` default 0 (0…100); timestamps. Constraint `user_settings_caution_lte_safe`. Trigger `user_settings_set_updated_at`. RLS: owner all.

### 3.6 `public.accountant_access`

`user_id uuid` PK FK → `auth.users(id)` cascade; `status text` default `'active'` in (`active`,`revoked`); `scope text` default `'view_only'` check scope = `'view_only'`; `granted_at date` default current_date; `last_reviewed date` default current_date; `accountant_name` (≤80), `accountant_firm` (≤100), `accountant_email` (≤120), `accountant_credential` (≤120) all not null default `''`; timestamps. Trigger `accountant_access_set_updated_at`. RLS: `accountant_access_owner_all`. This stores preview metadata only; real shared access is modeled via `workspace_members`.

### 3.7 `public.document_sequences`

`user_id uuid` not null FK → `auth.users(id)` cascade; `country text` not null in (`ID`,`IN`,`US`); `doc_type text` not null in (`transaction`,`invoice`); `last_value integer` not null default 0 (≥0); timestamps. PK `(user_id, country, doc_type)`. Trigger `document_sequences_set_updated_at`. RLS: `document_sequences_owner_all`.

## 4. Invoice items and AI registry

### 4.1 `public.invoice_items`

| Column | Type | Constraints / default |
| --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `user_id` | `uuid` | not null, FK → `auth.users(id)` cascade |
| `workspace_id` | `uuid` | not null |
| `invoice_id` | `text` | not null |
| `line_no` | `integer` | not null, ≥ 1 |
| `description` | `text` | not null, trimmed length 1–160 |
| `quantity` | `numeric(14,3)` | not null, > 0 |
| `unit_price` | `numeric(16,2)` | not null, > 0 |
| `line_total` | `numeric(18,2)` | generated always as `round(quantity * unit_price, 2)` stored |
| `created_at`, `updated_at` | `timestamptz` | not null, default UTC now |

Composite FK `(invoice_id, user_id, workspace_id)` → `invoices(id, user_id, workspace_id)` cascade. Unique `(user_id, invoice_id, line_no)`. Indexes `invoice_items_workspace_invoice_idx (workspace_id, invoice_id)`, `invoice_items_invoice_fk_idx (invoice_id, user_id, workspace_id)`. Trigger `invoice_items_set_updated_at`. RLS: 4 owner/member-read policies (`invoice_items_select_owner_or_member`, `insert_owner`, `update_owner`, `delete_owner`). Backfilled from existing `invoices.items` on migration.

### 4.2 `public.ai_providers`

`id text` PK (slug `^[a-z0-9_]+$`), `name text` not null unique (1–80 trimmed), `status text` not null default `'planned'` in (`active`,`planned`,`retired`), `enabled boolean` not null default false, `notes text` null or ≤1000, timestamps. Constraint `ai_providers_planned_disabled` (`planned` requires disabled). Trigger `ai_providers_set_updated_at`. RLS: select for authenticated (`using (true)`); no client write policies/grants.

### 4.3 `public.ai_models`

`id text` PK (slug `^[a-z0-9_.-]+$`), `provider_id text` not null FK → `ai_providers(id)` on delete restrict, `name text` not null (1–120), `status text` not null default `'planned'` in (`active`,`planned`,`retired`), `enabled boolean` not null default false, `deployment text` not null default `'not deployed'` (1–120), `metadata jsonb` not null default `'{}'` (object), timestamps. Unique `(provider_id, name)`; constraint `ai_models_planned_disabled`; indexes on `provider_id` and `status`. Trigger `ai_models_set_updated_at`. RLS: select for authenticated; no client write policies/grants.

## 5. Functions and triggers inventory

Public non-extension functions (13):

| Function | Language / security | Execute grant | Purpose |
| --- | --- | --- | --- |
| `set_updated_at()` | plpgsql, invoker, `search_path=''` | revoked from clients (init) | trigger only: sets `updated_at` |
| `is_workspace_owner(uuid)` | sql, stable, SECURITY DEFINER, `search_path=''` | authenticated | RLS helper: owner of workspace |
| `is_workspace_member(uuid)` | sql, stable, SECURITY DEFINER, `search_path=''` | authenticated | RLS helper: owner or member |
| `handle_new_user()` | plpgsql, SECURITY DEFINER, `search_path=''` | revoked (trigger only) | bootstrap profile, prefs, settings, 3 workspaces |
| `handle_new_workspace()` | plpgsql, SECURITY DEFINER, `search_path=''` | revoked (trigger only) | bootstrap owner member, tax settings, sequences |
| `guard_workspace_owner_membership()` | plpgsql, SECURITY DEFINER, `search_path=''` | revoked (trigger only) | owner membership must match workspace owner |
| `normalize_description(text)` | sql, immutable, invoker, `search_path=''` | authenticated | duplicate-guard normalization used by index |
| `validate_transaction_relations()` | plpgsql, invoker, `search_path=''` | revoked (trigger only) | transaction relation/credit-sale validation |
| `sync_invoice_payment_status()` | plpgsql, invoker, `search_path=''` | revoked (trigger only) | invoice paid state synchronization |
| `guard_invoice_paid_status()` | plpgsql, invoker, `search_path=''` | revoked (trigger only) | invoice immutability and paid/unpaid guard |
| `next_invoice_number(text)` | plpgsql, stable, invoker, `search_path=''` | authenticated | preview next `INV-<CC>-NNN` |
| `next_transaction_id(text)` | plpgsql, stable, invoker, `search_path=''` | authenticated | preview next `TX-<CC>-NNNN` |
| `bump_document_sequence()` | plpgsql, invoker, `search_path=''` | revoked (trigger only) | advances `document_sequences` after insert/update |

Triggers on public tables: 20 (plus `kasmate_on_auth_user_created` on `auth.users`). Local catalog counts: 13 public tables, 43 indexes, 31 policies, 20 public-table triggers, 13 user functions. Foreign keys: 18 total (10 to `auth.users`, 8 between public tables).

## 6. App field to SQL field mapping (key mappings)

| App (`localStorage`) | SQL |
| --- | --- |
| `settings.businessName` / `ownerName` / `email` | `profiles.business_name` / `owner_name` / `email` |
| `prefs.sidebarCollapsed` | `user_preferences.sidebar_collapsed` |
| `prefs.dashPeriod` / `taxPeriod` / `chartView` / `invoiceFilter` | `user_preferences.dash_period` / `tax_period` / `chart_view` / `invoice_filter` |
| `prefs.readNotifications` / `usChecklist` / `usDraft` / `welcomeSeen` | `user_preferences.read_notifications` / `us_checklist` / `us_draft` / `welcome_seen` |
| `settings.taxRules[country].rate` / `.allowance` | `workspace_tax_settings.rate` / `.allowance` |
| `settings.cashHealth.*` | `user_settings.cash_health_*` columns |
| `settings.usExport.*` | `user_settings.us_export_*` columns |
| `transactions[].paymentMethod` / `relatedTransactionId` / `invoiceId` | `payment_method` / `related_transaction_id` / `invoice_id` |
| `transactions[].createdAt` | `created_at` |
| `invoices[].date` / `dueDate` / `paidDate` / `createdAt` | `issue_date` / `due_date` / `paid_date` / `created_at` |
| `invoices[].items[]` | `invoices.items` JSONB snapshot + normalized `invoice_items` |
| `accountantAccess.*` | `accountant_access.*` (`status`, `scope`, dates, accountant fields) |
| `meta.idCounters` / `meta.invoiceCounters` | `document_sequences` (`transaction` / `invoice`) |
