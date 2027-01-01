# KasMate Database Architecture

## 1. Purpose and scope

KasMate is a static, local-first bookkeeping application. The database layer in this repository is a **Supabase / PostgreSQL** schema prepared to mirror the app's real persisted features without changing the frontend's local-first behavior or AI provider configuration.

- **Supabase project reference:** `jzuihnsplrmpnbrkbqvh`
- **Target git branch:** `dev`
- **Engine:** PostgreSQL (Supabase). Local verification used PostgreSQL 19 via `embedded-postgres` with a Supabase-compatible `auth` shim.
- **Initial migration baseline:** `supabase/migrations/20270101000000_init_kasmate.sql` (created earlier in the repository and left untouched).
- **New migrations:** additive only, dated `20270102000000`, `20270102001000`, `20270102002000`.

Out of scope and intentionally untouched:

- No changes to `api/parse.ts`, Gemini env vars, or AI inference behavior.
- No frontend redesign and no Supabase client wiring into the app.
- No receipt image or Base64 storage (the app explicitly discards receipt images).
- No invented accounting/tax law values; tax rules remain illustrative and `verified = false`.

## 2. Source-of-truth mapping

The app's state (`kasmate.v1.state` in `localStorage`) is the functional reference for the schema:

| App state (`js/storage.js`) | Database representation |
| --- | --- |
| `schemaVersion`, `settings.businessName`, `settings.ownerName`, `settings.email`, `app.activeCountry`, `app.activeView`, language/theme | `profiles` (existing columns: `owner_name`, `business_name`, `email`, `active_country`, `active_view`, `lang`, `theme`, `schema_version`) |
| Legacy `profiles.prefs` JSONB snapshot | Normalized into `user_preferences` |
| Legacy `profiles.settings` JSONB snapshot | Normalized into `user_settings` (`cashHealth`, `usExport`) and `workspace_tax_settings` (`taxRules` per country) |
| Per-country ledger (`ID`/`IDR`, `IN`/`INR`, `US`/`USD`) | `workspaces` (one per user per country) + `workspace_members` |
| `transactions[]` | `transactions` (business-ID text key, numeric money, receipt JSONB metadata, credit/debt link, optional invoice link) |
| `invoices[]` + `items[]` | `invoices` + normalized `invoice_items` |
| `meta.invoiceCounters`, `meta.idCounters` | `document_sequences` plus SQL preview functions `next_invoice_number()` and `next_transaction_id()` |
| `accountantAccess` preview metadata | `accountant_access` (owner-only metadata; **not** authentication) + `workspace_members.role = 'accountant_viewer'` for view-only RLS |
| AI providers/models (Gemini today, Adaption planned) | `ai_providers`, `ai_models` (read-only reference registry) |

The existing `profiles.prefs` and `profiles.settings` JSONB columns are preserved for backward compatibility. During the additive migration, normalized rows are backfilled once from those snapshots without overwriting them; the new-user trigger creates default normalized rows for future users. No runtime trigger currently mirrors later edits between the legacy JSONB snapshots and the normalized tables because the frontend is not wired to Supabase yet. The normalized tables are the intended query-friendly representation; `profiles` remains the user-facing profile/UI summary.

## 3. Layered schema

1. **Identity and profile** — `profiles` (owned by `auth.users.id`), `user_preferences`, `user_settings`, `accountant_access`.
2. **Workspaces and membership** — `workspaces` (one ID, one IN, one US workspace per user), `workspace_members` (`owner` or `accountant_viewer`), `workspace_tax_settings` (illustrative planning parameters per workspace).
3. **Ledger** — `transactions` and `invoices` (extended additively with `workspace_id` and investor-grade constraints/indexes), `invoice_items`.
4. **Document numbering** — `document_sequences` and after-insert/update triggers that keep last-used numbers in sync with `TX-<CC>-NNNN` and `INV-<CC>-NNN` identifiers.
5. **AI model registry** — `ai_providers`, `ai_models`. Reference data only; no secrets, weights or training metadata.

## 4. Workspace isolation model

Every financial row carries both `user_id` and `workspace_id`, and the schema enforces that the two agree with the country workspace using composite foreign keys:

- `workspaces` unique key: `(id, user_id, country)`. It also has unique `(user_id, country)` and `(id, user_id)`.
- `transactions.workspace_id` / `invoices.workspace_id` are now `NOT NULL` and reference `workspaces (id, user_id, country)` so a row cannot mix a user, workspace and country.
- `invoice_items` references `invoices (id, user_id, workspace_id)` and cascades on invoice deletion.
- `transactions` references itself by `(user_id, id)` for `related_transaction_id`, keeping credit-sale repayments inside one user's ledger.
- `transactions` references `invoices (user_id, id)` for `invoice_id`, sets the link to `NULL` if the invoice is deleted (the sale stays in the cashbook), and has a unique partial index so at most one cashbook entry can pay an invoice.

Country/currency invariants are enforced in the database: `ID ↔ IDR`, `IN ↔ INR`, `US ↔ USD`.

## 5. Integrity and automation

Key database behaviors (all implemented in additive migrations):

- **Auth bootstrap trigger** (`kasmate_on_auth_user_created` on `auth.users`) creates a profile, preferences, settings and three country workspaces; workspace insert trigger then creates owner membership, default illustrative tax settings and transaction/invoice sequences.
- **Validation trigger** on `transactions` checks credit-sale repayment relationships, prevents overpayment, protects open credit sales with linked repayments and keeps identity/country/currency immutable.
- **Invoice payment sync** keeps `invoices.status`/`paid_date` in sync with the single linked income transaction; direct paid/unpaid transitions without link changes are guarded.
- **Duplicate protection** mirrors `Transactions.findDuplicate` as a unique index on normalized description, user, country, type, date, total and quantity.
- **Document numbering** is deterministic and idempotent (`next_invoice_number`, `next_transaction_id`, `bump_document_sequence`).
- **updated_at** is maintained by `public.set_updated_at()` on all mutable tables.

## 6. Security architecture

- RLS is enabled on **all 13 public tables**. `anon` has **no** table privileges.
- All authorization decisions use `auth.uid()` only. `raw_user_meta_data` is used solely for display profile defaults during auth bootstrap, never for authorization.
- Owners manage their own rows; `workspace_members` with role `accountant_viewer` receive read-only access to the shared workspace, tax settings, transactions, invoices and invoice items through RLS select policies, while writes remain owner-only and owner profile/preferences/settings remain private.
- `ai_providers`/`ai_models` are readable by authenticated users and have no client write grants/policies.
- SECURITY DEFINER functions pin `search_path = ''`; helper functions are executable by `authenticated` only; trigger functions have client execute revoked.

See `docs/DATABASE_SECURITY.md` for the complete policy and grant inventory.

## 7. Migration and verification status

- **Local PostgreSQL verification:** all four migrations + `supabase/seed.sql` applied cleanly on PostgreSQL 19.0 (`embedded-postgres@19.0.0-beta.20`), with pgTAP 1.3.4 executed: **185 assertions, 0 failed** across three test files. Local catalog audit found no RLS-disabled tables, no anon privileges, no unindexed foreign keys, no duplicate indexes, and no multiple permissive policies.
- **Seed idempotency:** running `supabase/seed.sql` twice leaves 2 providers / 3 models.
- **Live Supabase (`jzuihnsplrmpnbrkbqvh`):** not applied or inspected in this run because no Supabase access token/database password and no `supabase`/`psql` CLI were available. See `docs/DATABASE_MIGRATIONS.md` for the remaining live steps and `docs/DATABASE_SECURITY.md` for advisor status.

## 8. Related documents

- `docs/CDM.md` — conceptual model
- `docs/PDM.md` — physical tables/columns/constraints
- `docs/ERD.md` — Mermaid entity relationship diagram
- `docs/DATABASE_RELATIONSHIPS.md` — relationships and business semantics
- `docs/DATABASE_SECURITY.md` — RLS, grants, function security, advisor posture
- `docs/DATABASE_MIGRATIONS.md` — migrations, application, testing evidence
- `docs/AI_MODEL_REGISTRY.md` — AI registry and planned Adaption entry
