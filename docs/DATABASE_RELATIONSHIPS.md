# Database Relationships

## 1. Foreign key inventory

The schema contains **18 foreign keys** (10 to `auth.users`, 8 between `public` tables). All FK columns are NUMERIC/ID/text as appropriate; money is never stored as floating point.

| # | Constraint | Child columns | Parent | On delete / update | Purpose |
| --- | --- | --- | --- | --- | --- |
| 1 | `profiles_id_fkey` (init) | `profiles.id` | `auth.users(id)` | cascade / no action | One profile per auth user |
| 2 | `transactions_user_id_fkey` (init) | `transactions.user_id` | `auth.users(id)` | cascade | User owns ledger rows |
| 3 | `invoices_user_id_fkey` (init) | `invoices.user_id` | `auth.users(id)` | cascade | User owns invoices |
| 4 | `workspaces_user_id_fkey` | `workspaces.user_id` | `auth.users(id)` | cascade | Country workspace belongs to user |
| 5 | `workspace_members_workspace_id_fkey` | `workspace_members.workspace_id` | `workspaces(id)` | cascade | Membership belongs to workspace |
| 6 | `workspace_members_user_id_fkey` | `workspace_members.user_id` | `auth.users(id)` | cascade | Membership references a real user |
| 7 | `workspace_tax_settings_workspace_fk` | `workspace_id, user_id, country` | `workspaces(id, user_id, country)` | cascade | Tax settings match the exact workspace owner and country |
| 8 | `user_preferences_user_id_fkey` | `user_preferences.user_id` | `auth.users(id)` | cascade | Preferences belong to user |
| 9 | `user_settings_user_id_fkey` | `user_settings.user_id` | `auth.users(id)` | cascade | Settings belong to user |
| 10 | `accountant_access_user_id_fkey` | `accountant_access.user_id` | `auth.users(id)` | cascade | Preview metadata belongs to user |
| 11 | `document_sequences_user_id_fkey` | `document_sequences.user_id` | `auth.users(id)` | cascade | Numbering counters belong to user |
| 12 | `transactions_workspace_fk` | `workspace_id, user_id, country` | `workspaces(id, user_id, country)` | restrict | Transaction must match workspace owner and country |
| 13 | `transactions_related_transaction_fk` | `user_id, related_transaction_id` | `transactions(user_id, id)` | restrict | Debt repayment references a credit sale of the same user |
| 14 | `transactions_invoice_fk` | `user_id, invoice_id` | `invoices(user_id, id)` | set null (`invoice_id` only) | Optional invoice payment link; deleting invoice keeps the sale |
| 15 | `invoices_workspace_fk` | `workspace_id, user_id, country` | `workspaces(id, user_id, country)` | restrict | Invoice must match workspace owner and country |
| 16 | `invoice_items_user_id_fkey` | `invoice_items.user_id` | `auth.users(id)` | cascade | Line item owner |
| 17 | `invoice_items_invoice_fk` | `invoice_id, user_id, workspace_id` | `invoices(id, user_id, workspace_id)` | cascade | Line item belongs to the exact invoice/workspace/owner |
| 18 | `ai_models_provider_id_fkey` | `ai_models.provider_id` | `ai_providers(id)` | restrict | Model belongs to a provider |

The init migration names the first three constraints using PostgreSQL's default names (`profiles_id_fkey`, `transactions_user_id_fkey`, `invoices_user_id_fkey`); those constraints are preserved as-is.

Every FK has a supporting index on the referencing columns (including the composite workspace FKs and `invoice_items_invoice_fk_idx`).

## 2. Cardinalities

| Relationship | Cardinality | Notes |
| --- | --- | --- |
| Auth user → profile / preferences / settings | 1 : 1 | Created by `kasmate_on_auth_user_created`; rows cascade with the user |
| Auth user → accountant preview metadata | 1 : 0..1 | Owner-only metadata; not authorization |
| Auth user → workspaces | 1 : 0..3 (normally 3) | Unique `(user_id, country)`; new user trigger creates ID/IN/US |
| Workspace → members | 1 : 0..N | Normally one owner plus optional `accountant_viewer` rows; unique `(workspace_id, user_id)`; at most one `owner` row |
| Workspace → tax settings | 1 : 1 | Created with workspace; cascades with workspace |
| Workspace → transactions | 1 : 0..N | Composite FK keeps `workspace.user_id = transaction.user_id` and same country |
| Workspace → invoices | 1 : 0..N | Same composite isolation |
| Invoice → invoice items | 1 : 0..N | Backfilled from `invoices.items` JSONB when present; cascade delete |
| Credit-sale transaction → debt repayments | 1 : 0..N | Via `related_transaction_id`; restricted delete |
| Invoice → payment transaction | 1 : 0..1 | Via `transactions.invoice_id`; unique partial index enforces at most one entry per invoice |
| Auth user → document sequences | 1 : 0..6 | Two document types per ID/IN/US country |
| AI provider → AI models | 1 : 0..N | Reference data only |

## 3. Key business relationships

### 3.1 Auth bootstrap and workspaces

1. Inserting an `auth.users` row fires `kasmate_on_auth_user_created` (`handle_new_user()`), creating `profiles`, `user_preferences`, `user_settings` and three `workspaces` (`ID/IDR`, `IN/INR`, `US/USD`).
2. Each workspace insert fires `workspaces_create_defaults` (`handle_new_workspace()`), creating the owner `workspace_members` row, default illustrative `workspace_tax_settings`, and two `document_sequences` rows (`transaction`, `invoice`).
3. All trigger functions are `SECURITY DEFINER` with `search_path = ''`; they are not executable by `anon` or `authenticated`.

Workspaces are the ownership boundary for the ledger. A transaction or invoice carries `workspace_id`, `user_id` and `country`; the composite FK guarantees all three agree with a workspace row. Country/currency pairs are restricted to `ID/IDR`, `IN/INR`, `US/USD` on both workspaces and ledger tables.

### 3.2 Membership and accountant access

- `workspace_members` controls read sharing. An `accountant_viewer` membership grants RLS read access to:
  - the workspace row,
  - its `workspace_tax_settings`,
  - its `transactions`, `invoices` and `invoice_items`.
- The accountant retains normal owner access to their own three workspaces.
- The accountant cannot see the owner's `profiles`, `user_preferences`, `user_settings`, `accountant_access`, `document_sequences` or other members' `workspace_members` rows. Writes remain owner-only; inserts into shared ledger tables by the accountant are blocked by the `auth.uid() = user_id` insert policies and, for owner-attributed rows, by the workspace composite FK/RLS checks.
- `accountant_access` is separate owner-only preview metadata from the local Accountant Portal. It is **not** tied by a foreign key to the accountant's user id and does not create login/invitation. Currently, changing `accountant_access.status` does not automatically remove a `workspace_members` row; future integration must coordinate revocation.

### 3.3 Credit sales and debt repayments

- A **credit sale** is an `income` transaction with `payment_method = 'credit'`, `status = 'confirmed'`, in the workspace country/currency.
- A **debt repayment** is a `debt_payment` transaction. If `related_transaction_id` is set:
  - the referenced row must be the same user's confirmed credit-sale income in the same country workspace (`validate_transaction_relations()`),
  - it cannot reference itself,
  - total linked repayments for that credit sale may not exceed the credit sale `total` (overpayment is rejected with `23514`),
  - a credit sale with linked repayments cannot be deleted (`23001`), cannot change type or from credit payment method, cannot be demoted from confirmed, and cannot reduce `total` below collected repayments.
- If `related_transaction_id` is `NULL`, the row is allowed as a legacy/local `debt_payment` (the app can match an open credit sale by customer name in its local flow). This keeps import/backfill compatibility while validating new links.
- A repayment with a non-null `related_transaction_id` cannot cross countries/workspaces; a `debt_payment` cannot point at a non-credit or non-credit-sale transaction. A missing referenced transaction fails the self-FK with `23503`.

### 3.4 Invoices and payment synchronization

- `invoices` rows belong to one user/workspace/country and have a unique case-insensitive number per user (`invoices_number_lower_uidx` on `(user_id, lower(number))`), in addition to the init unique `(user_id, country, number)`.
- `invoice_items` normalizes invoice lines. `line_total` is a stored generated column `round(quantity * unit_price, 2)`. Lines cascade when the invoice is deleted. The app's `invoices.items` JSONB remains the snapshot payload; no trigger currently regenerates normalized items when JSONB is edited because frontend wiring is out of scope.
- Paid status is linked to exactly one cashbook entry:
  - At most one `transactions` row may have a given `(user_id, invoice_id)` (`transactions_invoice_unique_idx`).
  - A linked transaction must be an `income` row in the invoice's country/currency (`transactions_validate_relations`, `transactions_invoice_link_is_income`).
  - Inserting a linked transaction with `status = 'confirmed'` synchronizes the invoice to `paid` and copies the transaction `date` to `paid_date` (`transactions_sync_invoice_payment`).
  - Updating the linked transaction's date updates `paid_date`; deleting the linked transaction returns the invoice to `unpaid` and clears `paid_date`.
  - Directly setting an invoice to `paid` without a linked transaction fails with `23514`; setting it `unpaid` while a linked transaction exists also fails with `23514` (`invoices_guard_paid_status`).
  - Deleting an invoice keeps the former sale transaction in the cashbook and clears its `invoice_id` via `ON DELETE SET NULL (invoice_id)`; its normalized line items cascade away.
- Invoice numbers and transaction IDs are advanced by triggers into `document_sequences`. Preview RPCs `next_invoice_number(country)` and `next_transaction_id(country)` compute the next value from both the sequence counter and existing max IDs, so previews never consume a number and deletions do not reduce the next number.

### 3.5 AI registry

`ai_providers` and `ai_models` are shared reference tables. `ai_models.provider_id` references `ai_providers.id` with `ON DELETE RESTRICT`. They have no relationship to user or ledger rows; see `docs/AI_MODEL_REGISTRY.md`.

## 4. Deletion behavior summary

| Action | Behavior |
| --- | --- |
| Delete `auth.users` row | Cascades profile, preferences, settings, accountant metadata, workspaces, memberships, tax settings, sequences, transactions, invoices and invoice items; verified locally with linked transactions |
| Delete workspace with ledger rows | Blocked by `transactions_workspace_fk` / `invoices_workspace_fk` (`ON DELETE RESTRICT`) |
| Delete workspace with no ledger rows | Cascades members and tax settings |
| Delete invoice | Cascades `invoice_items`; linked transaction remains with `invoice_id = NULL` and invoice payment sync returns any state consistently |
| Delete linked payment transaction | Invoice resets to `unpaid` and `paid_date = NULL` |
| Delete credit sale with linked repayments | Blocked (`23001`) by relation validation |
| Delete debt repayment | Allowed; credit sale outstanding balance increases for future repayment checks |
| Delete AI provider with models | Blocked (`ON DELETE RESTRICT`) |
