# Database Migrations

Project: Supabase `jzuihnsplrmpnbrkbqvh` (PostgreSQL). All migrations live in `supabase/migrations/`, seed data in `supabase/seed.sql`, and pgTAP tests in `supabase/tests/`.

## 1. Migration policy

- **Additive only.** Existing tables/columns/records are preserved.
- **Baseline untouched.** `20270101000000_init_kasmate.sql` is not recreated, edited, or replaced.
- No deletes/drops of user data, no table recreation, no overwrite of existing records.
- New constraints are added on top of existing tables after backfilling required new columns (`workspace_id`) and creating workspaces for any existing ledger owners/countries.
- All migrations are written to be applied once in lexicographic filename order; helper/idempotent clauses (`if not exists`, `on conflict do nothing`, `create or replace`) are used where safe, but migrations are not intended to be manually rerun out of order.

## 2. Migration files

| Order | File | Status in repo | Purpose |
| --- | --- | --- | --- |
| 0 | `supabase/migrations/20270101000000_init_kasmate.sql` | Existing baseline — unchanged | Creates `profiles`, `transactions`, `invoices`, `set_updated_at()`, baseline RLS owner-only policies and grants. |
| 1 | `supabase/migrations/20270102000000_workspaces_preferences_settings.sql` | New additive migration | Workspaces, memberships, illustrative tax settings, normalized user preferences/settings, accountant preview metadata, document sequences; RLS helper functions; auth/workspace bootstrap triggers; updated_at triggers; backfill from existing `auth.users`/`profiles` snapshots; RLS policies and grants. |
| 2 | `supabase/migrations/20270102001000_ledger_invoice_integrity.sql` | New additive migration | Adds `workspace_id` to `transactions`/`invoices` with backfill and composite workspace FKs; constraints/indexes; normalized `invoice_items` with backfill; normalization, relation validation, invoice payment sync/guard and sequence triggers; numbering preview functions; per-command RLS policies including view-only workspace member reads; trigger function privilege revokes. |
| 3 | `supabase/migrations/20270102002000_ai_model_registry.sql` | New additive migration | Creates `ai_providers`, `ai_models`; seeds existing Gemini entries and planned Adaption entry; enables RLS with authenticated read-only access; no client write grants. |
| — | `supabase/seed.sql` | New idempotent seed | Re-asserts AI registry reference rows only (`on conflict (id) do nothing`). No fake auth users, API keys, credentials or ledger records. |

### What migration 1 adds

- Tables: `workspaces`, `workspace_members`, `workspace_tax_settings`, `user_preferences`, `user_settings`, `accountant_access`, `document_sequences`.
- Constraints: ID/IN/US country and currency pairing, one workspace per `(user_id, country)`, unique workspace composite keys `(id, user_id)` and `(id, user_id, country)`, one owner membership per workspace (partial unique), tax basis/value rules, cash-health threshold validation, JSONB shape checks, non-negative numbers.
- Functions/triggers: `is_workspace_owner`, `is_workspace_member`, `handle_new_workspace`, `guard_workspace_owner_membership`, `handle_new_user` + `kasmate_on_auth_user_created` on `auth.users`; `updated_at` triggers on all new mutable tables.
- Backfill: existing auth users/profiles receive missing defaults and three workspaces; normalized preferences/settings/tax overrides are copied from legacy `profiles.prefs`/`settings` JSONB. Existing `profiles` rows are not overwritten (`on conflict do nothing`); legacy JSONB snapshots remain intact.
- RLS: enabled on all 7 new tables; grants only to `authenticated`; owner write policies and view-only member SELECT policies where applicable.

### What migration 2 adds

- Prepares workspaces for any pre-existing transaction/invoice `(user_id, country)` pairs, adds `workspace_id` columns, backfills, sets `NOT NULL`, adds composite FK to `workspaces (id, user_id, country)` with `ON DELETE RESTRICT`.
- Adds transaction checks (currency/country, category/type mapping, allowed payment methods, incoterm, non-negative quantity/unit price, JSON shapes, relation constraints), self-FK and invoice FK; indices for workspace, duplicate transactions, one linked transaction per invoice, related transactions and case-insensitive invoice numbers.
- Adds invoice constraints (currency/country, due date ≥ issue date, paid/unpaid date consistency, JSON shapes, unique `(id, user_id, workspace_id)`), indices.
- Creates `invoice_items` and backfills lines from `invoices.items` JSONB; generated `line_total`; cascade FK; line uniqueness.
- Adds `normalize_description`, `validate_transaction_relations`, `sync_invoice_payment_status`, `guard_invoice_paid_status`, `next_invoice_number`, `next_transaction_id`, `bump_document_sequence` and triggers. Trigger-only function execute is revoked from clients.
- Replaces init owner-all policies on `transactions`/`invoices` with per-command owner/member policies; adds owner/member policies on `invoice_items`.
- Adds supporting FK indexes (`transactions_workspace_fk_idx`, `invoices_workspace_fk_idx`; plus `workspace_tax_settings_workspace_fk_idx` from migration 1).

### What migration 3 adds

- `ai_providers` and `ai_models` reference tables with status/deployment/metadata checks, timestamps triggers, provider/model seed rows and read-only RLS for authenticated users.

## 3. Local verification evidence

Verification was executed locally because live Supabase credentials were unavailable.

**Environment**

- PostgreSQL 19.0 (embedded via `embedded-postgres@19.0.0-beta.20`, Supabase-compatible `auth` schema/roles shim; no Docker).
- pgTAP 1.3.4 extension.
- Harness located outside the repo (`C:\Users\Infinix\AppData\Local\Temp\kasmate-pg\`); repo artifacts are the migrations, `seed.sql` and tests.

**Execution result**

1. Fresh database created with mock `auth.users`, `anon`, `authenticated`, `service_role` roles and `auth.uid()`/`auth.role()` helpers.
2. Applied in order:
   - `20270101000000_init_kasmate.sql`
   - `20270102000000_workspaces_preferences_settings.sql`
   - `20270102001000_ledger_invoice_integrity.sql`
   - `20270102002000_ai_model_registry.sql`
3. Applied `supabase/seed.sql` twice; registry counts remained **2 providers / 3 models** (idempotent).
4. Created `pgtap` extension and ran all tests via `node run-pgtap.mjs`:

| Test file | Assertions | Failed |
| --- | ---: | ---: |
| `supabase/tests/01_schema_and_registry.test.sql` | 63 | 0 |
| `supabase/tests/02_rls_and_workspaces.test.sql` | 67 | 0 |
| `supabase/tests/03_ledger_and_invoices.test.sql` | 55 | 0 |
| **Total** | **185** | **0** |

5. Local schema/security/performance audit:
   - 13 public tables, all with RLS enabled and policies (31 policies total).
   - `anon` table grants: none.
   - 5 `SECURITY DEFINER` functions, all with `search_path = ''`; trigger-only functions not executable by clients.
   - No multiple permissive policies, no duplicate indexes, no foreign keys without supporting index on all referencing columns.
   - 43 indexes, 20 public-table triggers, 13 user functions; 18 foreign keys (10 to `auth.users`, 8 internal).

**Test coverage summary**

- `01_schema_and_registry.test.sql`: required tables/columns/indexes/FKs/functions/triggers; RLS enabled on all 13 tables and policy presence; anon has no privileges; authenticated read-only registry grants; SECURITY DEFINER search_path checks; trigger function execute revocation; Gemini entries unchanged; Adaption planned/disabled/not deployed/empty metadata; idempotent seed insertion; 17 FKs among non-profile tables (plus profile FK to auth = 18 total).
- `02_rls_and_workspaces.test.sql`: auth trigger bootstrap (profile, prefs, settings, 3 country workspaces/currencies/tax defaults/sequences); owner isolation; cross-user read/update/delete/insert rejection; document numbering starting values; workspace member add; accountant sees shared workspace/tax/transactions/invoices/items and own membership only, cannot see owner private rows, cannot update/delete/insert or escalate; anon denied table reads.
- `03_ledger_and_invoices.test.sql`: numbering previews and country independence; credit sale creation; duplicate guard normalization; invalid payment method/category/currency/negative quantity/receipt shape/workspace-country mismatch rejection; linked debt repayment, overpayment/full-collection rejection, protected credit sale fields/delete; unlinked legacy debt payment allowed; cross-country/missing/non-credit reference rejection; invoice creation/items/line totals/sequence; duplicate line/zero quantity/due-date/case-insensitive number/paid-date consistency errors; invoice-linked transaction validation/country/type, paid sync/date sync, duplicate payment idempotency, mark-paid/unpaid guards, delete transaction resets invoice, delete invoice keeps sale/clears link/cascades items; sequence monotonicity after deletes; second-user isolation; deleting auth user cascades private rows.

**Repo build/check**

- `npm.cmd run build` passed: `tsc --noEmit`, `node scripts/check.mjs` (`check ok: 28 scripts, 0 secret-like values, sw api guard present`) and build copy (`6 entries to dist/`).

## 4. Live Supabase status

**Live application has NOT been performed or verified in this run.**

- No Supabase access token / database password / CLI (`supabase`, `psql`, `pg_dump`) was available in the environment.
- The project database migration history, existing rows, live Security Advisor and Performance Advisor could not be inspected.
- Consequently, do not assume the new migrations are applied on `jzuihnsplrmpnbrkbqvh`; local verification uses a fresh database and is not a substitute for testing against existing live data.

### Live application runbook (when credentials are available)

1. **Back up / snapshot** the live database (Supabase Dashboard backup or `pg_dump` with the database password). Never commit connection strings or keys.
2. Inspect migration history and confirm whether the baseline `20270101000000_init_kasmate.sql` is already applied. If the project is fresh, apply the baseline first; if applied, leave it untouched.
3. **Pre-flight existing data** against new constraints, because constraints are validated on existing rows and can fail if legacy data is invalid. Check for:
   - existing transactions/invoices with invalid country/currency pair, category/type mismatch, payment method outside the seven allowed values, negative quantity/unit price, malformed `receipt_meta`/`receipt_items` JSON, or self-related `related_transaction_id`;
   - existing `related_transaction_id` rows that point to missing, non-credit-sale or cross-country transactions;
   - existing duplicate transactions under the normalized duplicate key;
   - existing invoices with `paid` and null `paid_date`, `unpaid` with non-null `paid_date`, due date before issue date, or duplicate case-insensitive numbers;
   - existing `invoices.items` entries that cannot be normalized to valid positive quantity/unit price/description lines (the backfill skips/handles invalid lines defensively, but review diagnostics).
   Test on a staging/branch database first if possible; fix data with reviewed, backup-taking scripts rather than destructive resets.
4. Apply additive migrations in order using Supabase CLI (`supabase link --project-ref jzuihnsplrmpnbrkbqvh`, then `supabase db push`) or execute each SQL file in the Supabase SQL Editor in order:
   1. `20270102000000_workspaces_preferences_settings.sql`
   2. `20270102001000_ledger_invoice_integrity.sql`
   3. `20270102002000_ai_model_registry.sql`
   4. `seed.sql` (idempotent; registry reference only)
5. Verify:
   - migration list includes all four files and `supabase_migrations.schema_migrations` is consistent;
   - run pgTAP tests on a test database (with Docker/local Supabase available) or `supabase test db`;
   - test a new auth signup to confirm `kasmate_on_auth_user_created` creates profile/preferences/settings/3 workspaces;
   - run Supabase **Security Advisor** and **Performance Advisor** and review findings;
   - spot-check RLS via anon and authenticated JWTs.
6. Rollback strategy: migrations are additive and no down migrations are supplied. Prefer restoring the pre-change backup or a reviewed forward-fix migration; do not drop tables or user data to roll back.

## 5. Remaining migration/testing gaps

- Live apply, live migration history verification, and live advisors are pending credentials/CLI.
- Local harness used a Supabase-compatible auth shim, not the actual Supabase Auth/PostgREST stack; `supabase test db` in Docker was not run (Docker unavailable).
- Migrations were tested on a fresh database only; behavior against pre-existing production data must be checked via the pre-flight steps above.
- The frontend remains local-first and is not wired to these tables; no data is synced yet.
