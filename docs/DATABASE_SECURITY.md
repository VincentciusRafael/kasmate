# Database Security

This document records the security model, RLS policies, grants, function security, local audits and the status of live Supabase advisors. It reflects the migrations in `supabase/migrations/` and local PostgreSQL verification; live Supabase verification could not be performed in this run (see §7).

## 1. Security principles

- **Authorization uses `auth.uid()` only.** No RLS policy or authorization function reads `raw_user_meta_data` / `user_metadata`. Auth metadata is used only to populate display defaults (`owner_name`, `business_name`) during signup bootstrap.
- **Every public table has RLS enabled.** There are 13 tables in `public` and each has at least one policy.
- **`anon` has no access.** All table privileges are revoked from `anon`; helper RPCs are not granted to `anon`; RLS policies target `authenticated`.
- **Least privilege for authenticated users.**
  - Owner tables/ledger rows are readable and writable only by their owner (`auth.uid() = user_id`/`id`).
  - Shared `accountant_viewer` membership grants read-only visibility to shared workspace data through SELECT policies only.
  - AI registry tables are read-only reference data (`SELECT` grant + SELECT policy), with no client write grants or policies.
- **`service_role` is trusted server-side only.** It bypasses RLS by design and must never be exposed in frontend files. No service-role key is used in this repository.
- **SECURITY DEFINER functions are locked down.** All `SECURITY DEFINER` functions set `search_path = ''`. Trigger-only functions have client execute revoked. RLS helpers only test the current `auth.uid()` and accept a workspace id, never a user id.
- **No secrets in schema or seed.** No API keys, tokens, weights, training data or credentials are stored; `supabase/seed.sql` contains only public registry reference rows.

## 2. Table grants

| Table | `anon` | `authenticated` | Notes |
| --- | --- | --- | --- |
| `profiles` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS owner-only (`id = auth.uid()`) |
| `workspaces` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS select owner/member; writes owner |
| `workspace_members` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS select own/owner; writes owner |
| `workspace_tax_settings` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS select owner/member; writes owner |
| `user_preferences` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS owner-only |
| `user_settings` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS owner-only |
| `accountant_access` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS owner-only preview metadata |
| `document_sequences` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS owner-only |
| `transactions` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS select owner/member; writes owner; triggers validate relations |
| `invoices` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS select owner/member; writes owner; triggers guard status |
| `invoice_items` | none | `SELECT, INSERT, UPDATE, DELETE` | RLS select owner/member; writes owner |
| `ai_providers` | none | `SELECT` only | Shared read-only reference |
| `ai_models` | none | `SELECT` only | Shared read-only reference |

No table privileges are granted to `anon`; local audit queried `information_schema.role_table_grants` for `anon` in `public` and returned zero rows.

## 3. RLS policy inventory (31 policies)

| Table | Policy | Command | Applies to | Rule |
| --- | --- | --- | --- | --- |
| `profiles` | `profiles_owner_all` | ALL | authenticated | `auth.uid() = id` |
| `workspaces` | `workspaces_select_member` | SELECT | authenticated | `auth.uid() = user_id OR is_workspace_member(id)` |
| `workspaces` | `workspaces_insert_owner` | INSERT | authenticated | `auth.uid() = user_id` |
| `workspaces` | `workspaces_update_owner` | UPDATE | authenticated | using/check `auth.uid() = user_id` |
| `workspaces` | `workspaces_delete_owner` | DELETE | authenticated | `auth.uid() = user_id` |
| `workspace_members` | `workspace_members_select` | SELECT | authenticated | `auth.uid() = user_id OR is_workspace_owner(workspace_id)` |
| `workspace_members` | `workspace_members_insert_owner` | INSERT | authenticated | `is_workspace_owner(workspace_id)` |
| `workspace_members` | `workspace_members_update_owner` | UPDATE | authenticated | using/check `is_workspace_owner(workspace_id)` |
| `workspace_members` | `workspace_members_delete_owner` | DELETE | authenticated | `is_workspace_owner(workspace_id)` |
| `workspace_tax_settings` | `workspace_tax_settings_select_member` | SELECT | authenticated | `auth.uid() = user_id OR is_workspace_member(workspace_id)` |
| `workspace_tax_settings` | `workspace_tax_settings_insert_owner` | INSERT | authenticated | `is_workspace_owner(workspace_id) AND auth.uid() = user_id` |
| `workspace_tax_settings` | `workspace_tax_settings_update_owner` | UPDATE | authenticated | using/check `is_workspace_owner(workspace_id) AND auth.uid() = user_id` |
| `workspace_tax_settings` | `workspace_tax_settings_delete_owner` | DELETE | authenticated | `is_workspace_owner(workspace_id) AND auth.uid() = user_id` |
| `user_preferences` | `user_preferences_owner_all` | ALL | authenticated | `auth.uid() = user_id` |
| `user_settings` | `user_settings_owner_all` | ALL | authenticated | `auth.uid() = user_id` |
| `accountant_access` | `accountant_access_owner_all` | ALL | authenticated | `auth.uid() = user_id` |
| `document_sequences` | `document_sequences_owner_all` | ALL | authenticated | `auth.uid() = user_id` |
| `transactions` | `transactions_select_owner_or_member` | SELECT | authenticated | `auth.uid() = user_id OR is_workspace_member(workspace_id)` |
| `transactions` | `transactions_insert_owner` | INSERT | authenticated | `auth.uid() = user_id` |
| `transactions` | `transactions_update_owner` | UPDATE | authenticated | using/check `auth.uid() = user_id` |
| `transactions` | `transactions_delete_owner` | DELETE | authenticated | `auth.uid() = user_id` |
| `invoices` | `invoices_select_owner_or_member` | SELECT | authenticated | `auth.uid() = user_id OR is_workspace_member(workspace_id)` |
| `invoices` | `invoices_insert_owner` | INSERT | authenticated | `auth.uid() = user_id` |
| `invoices` | `invoices_update_owner` | UPDATE | authenticated | using/check `auth.uid() = user_id` |
| `invoices` | `invoices_delete_owner` | DELETE | authenticated | `auth.uid() = user_id` |
| `invoice_items` | `invoice_items_select_owner_or_member` | SELECT | authenticated | `auth.uid() = user_id OR is_workspace_member(workspace_id)` |
| `invoice_items` | `invoice_items_insert_owner` | INSERT | authenticated | `auth.uid() = user_id` |
| `invoice_items` | `invoice_items_update_owner` | UPDATE | authenticated | using/check `auth.uid() = user_id` |
| `invoice_items` | `invoice_items_delete_owner` | DELETE | authenticated | `auth.uid() = user_id` |
| `ai_providers` | `ai_providers_select_authenticated` | SELECT | authenticated | `true` (shared reference data) |
| `ai_models` | `ai_models_select_authenticated` | SELECT | authenticated | `true` (shared reference data) |

The additive ledger migration replaced the init owner-all policies on `transactions` and `invoices` with per-command policies so SELECT could be shared with workspace members without creating multiple permissive policies for the same command. All `auth.uid()` calls in policies are wrapped as `(select auth.uid())` for init-plan stability.

### 3.1 Accountant viewer access and limits

- A workspace owner can insert a `workspace_members` row with `role = 'accountant_viewer'` for an existing auth user. The owner can remove/update memberships.
- `is_workspace_member(workspace_id)` returns true for the workspace owner and for any membership row. `is_workspace_owner(workspace_id)` returns true only when `workspaces.user_id = auth.uid()`.
- View-only accountants can SELECT shared workspace, workspace tax settings, transactions, invoices and invoice items. They cannot write those rows: write policies require `auth.uid() = user_id`, and attempting to insert owner-attributed rows is blocked by RLS (`42501`); inserting self-attributed rows into a shared workspace is blocked by the workspace composite FK (`23503`). Direct paid/invoice mutations are likewise constrained by triggers.
- The accountant does not see the owner's profile, preferences, settings, accountant preview metadata, document sequences, or other members' membership rows.
- `accountant_access` is owner-only preview metadata. It is **not** linked to an auth user and does not grant access. Removing/revoking `accountant_access.status` does not automatically delete a `workspace_members` row; this coordination is a frontend/future integration responsibility.

## 4. Function security

| Function | Security | `search_path` | Execute granted to | Notes |
| --- | --- | --- | --- | --- |
| `set_updated_at()` | invoker | `''` | nobody (revoked from public/anon/authenticated) | Trigger only |
| `is_workspace_owner(uuid)` | `SECURITY DEFINER`, stable | `''` | `authenticated` | RLS helper; checks current `auth.uid()` |
| `is_workspace_member(uuid)` | `SECURITY DEFINER`, stable | `''` | `authenticated` | RLS helper; owner or membership row |
| `handle_new_user()` | `SECURITY DEFINER` | `''` | nobody (trigger only) | Auth bootstrap trigger on `auth.users` |
| `handle_new_workspace()` | `SECURITY DEFINER` | `''` | nobody (trigger only) | Creates owner member, tax settings, sequences |
| `guard_workspace_owner_membership()` | `SECURITY DEFINER` | `''` | nobody (trigger only) | Enforces owner row matches workspace owner |
| `normalize_description(text)` | invoker, immutable | `''` | `authenticated` | Used by duplicate-guard index |
| `validate_transaction_relations()` | invoker | `''` | nobody (trigger only) | Credit-sale/invoice relation validation |
| `sync_invoice_payment_status()` | invoker | `''` | nobody (trigger only) | Syncs invoice paid state from linked transaction |
| `guard_invoice_paid_status()` | invoker | `''` | nobody (trigger only) | Immutable invoice fields and paid/unpaid guard |
| `next_invoice_number(text)` | invoker, stable | `''` | `authenticated` | Preview next invoice number; requires authenticated user |
| `next_transaction_id(text)` | invoker, stable | `''` | `authenticated` | Preview next transaction id; requires authenticated user |
| `bump_document_sequence()` | invoker | `''` | nobody (trigger only) | Advances `document_sequences` |

- All 5 `SECURITY DEFINER` functions pin `search_path = ''` and are not executable by `anon` or `public`; only the two RLS helpers are executable by `authenticated`.
- Metadata used in `handle_new_user()` is sanitized/truncated and only populates name fields, never authorization decisions.
- `service_role` can bypass RLS and should only be used in trusted server/migration contexts. Never put a service_role key in the frontend or commit it to the repository.

## 5. Input and logic protections

- CHECK constraints restrict country, currency/country pair, transaction type, category/type mapping, payment methods, incoterms, non-negative money/quantities, JSON shapes, invoice due/paid dates, and workspace/tax basis consistency.
- Composite FKs isolate rows by both user and workspace/country; foreign keys chain children to their parent ownership tuples.
- Unique indexes guard duplicate transactions, case-insensitive invoice numbers per user, one owner membership per workspace, one invoice line number per invoice/user, one linked payment per invoice, and one workspace per user/country.
- Triggers protect immutable identities (`transactions.id`, `user_id`, `country`, `currency`; `invoices.id`, `user_id`, `country`, `currency`, `number`), credit-sale collectability, invoice payment state, and document sequence monotonicity.
- Money uses `numeric` with explicit precision/scale; no floating-point columns.

## 6. Local security/performance audit evidence

A local PostgreSQL 19 audit of all migrations and seed (embedded Supabase auth shim) observed:

- Public tables with RLS disabled: **0**
- Public tables with at least one policy: **13 / 13** (31 policies total)
- `anon` table grants in `public`: **none**
- `SECURITY DEFINER` functions without pinned `search_path`: **0** (5 definer functions all pinned)
- Non-extension public functions without pinned `search_path`: **0** (13 functions)
- Multiple permissive policies for the same table/command/role: **0**
- Duplicate index definitions: **0**
- Foreign keys without a supporting index on all referencing columns: **0**
- Catalog summary: 13 tables, 268 `pg_constraint` rows (includes PG19 not-null constraints), 43 indexes, 31 policies, 20 public-table triggers, 13 user functions.

The pgTAP suite includes 63 schema/RLS/registry assertions, 67 workspace/isolation/RLS assertions and 55 ledger/invoice assertions, including negative tests for anon access, cross-user writes, accountant escalation, credential-free direct writes and invalid states.

## 7. Supabase Security Advisor and Performance Advisor status

**Not executed live.** The repository environment had no Supabase access token, database password, logged-in CLI or installed `supabase`/`psql`/`docker` tooling, so the following could not be run against project `jzuihnsplrmpnbrkbqvh`:

- Supabase **Security Advisor** (`get_advisors` / Dashboard → Advisors → Security)
- Supabase **Performance Advisor** (`get_advisors` / Dashboard → Advisors → Performance)
- Live migration history/RLS policy inspection

No claim is made that live advisors are clean. Once credentials/CLI are available, run the migrations from `docs/DATABASE_MIGRATIONS.md`, then run both advisors and address any environment-specific findings (for example extension placement, auth trigger ownership, or unused-index suggestions based on real workload statistics).

## 8. Security follow-ups / limitations

1. **Frontend not wired to Supabase yet.** The app remains local-first and does not authenticate or call these tables. Real accountant login/invitations are not implemented; the Accountant Portal is still a local preview.
2. **Accountant metadata vs membership.** `accountant_access` and `workspace_members` must be coordinated by future application logic; revoking preview metadata does not automatically revoke a membership row.
3. **Legacy JSONB duplication.** `profiles.prefs`/`settings` remain for compatibility and can drift from normalized `user_preferences`/`user_settings`/`workspace_tax_settings` until a frontend write path or synchronization policy exists.
4. **Auth trigger smoke test in real Supabase.** Local tests used a Supabase-compatible `auth` shim; live signup trigger behavior should be re-verified after applying to Supabase.
5. **Live advisors pending.** Run Security and Performance Advisors on the live project after migration application.
