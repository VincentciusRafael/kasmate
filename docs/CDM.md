# Conceptual Data Model (CDM)

This model describes **what** KasMate stores conceptually, derived from real application features. It deliberately excludes entities that the app does not support (for example receipt image files, double-entry journals, payroll runs, tax filings, bank feeds, or a separate product/customer master).

## 1. Concept map

```mermaid
flowchart LR
  User["Owner / Auth User"]
  Acc["Accountant Viewer"]
  Profile["Business Profile & UI Preferences"]
  Workspace["Country Workspace<br/>ID · IN · US"]
  Member["Workspace Membership"]
  Tax["Illustrative Tax Rule Settings"]
  Pref["User Preferences & Thresholds"]
  Tx["Cashbook Transaction"]
  Invoice["Invoice"]
  Item["Invoice Line Item"]
  Seq["Document Number Sequence"]
  Provider["AI Provider"]
  Model["AI Model"]

  User -->|has one| Profile
  User -->|has one| Pref
  User -->|owns| Workspace
  Workspace -->|has| Member
  Acc -->|may be a view-only member of| Member
  Workspace -->|has one| Tax
  Workspace -->|contains| Tx
  Workspace -->|contains| Invoice
  Invoice -->|has one or more| Item
  User -->|has per-country counters| Seq
  Tx -->|optional repayment link to credit sale| Tx
  Invoice -->|optional single payment transaction| Tx
  Provider -->|offers| Model
```

## 2. Entities and meanings

### 2.1 Owner (Supabase Auth user)
The authenticated identity behind all private data. Supabase `auth.users` is the identity root and is not duplicated as a public table; `profiles` holds app-level profile data keyed by `auth.users.id`. A user owns three workspaces (Indonesia, India, US Export) and their own settings, accountant metadata, and document sequences.

### 2.2 Business profile
The owner's business identity and app UI state: owner name, business name, contact email, active country/view, language, theme, and schema version. The original init migration also stored preferences and settings as JSONB snapshots; normalized tables remain backward-compatible with those snapshots.

### 2.3 Country workspace
A ledger boundary for one of the three supported country/currency modes:

| Country | Currency | Default tax planning basis |
| --- | --- | --- |
| `ID` (Indonesia) | `IDR` | illustrative MSME turnover rule |
| `IN` (India) | `INR` | illustrative GST-style turnover rule |
| `US` (US Export) | `USD` | landed-cost planner (no income tax modelled) |

A workspace belongs to exactly one owner and one country; the pair `(owner, country)` is unique. Transactions and invoices never cross workspaces except that a view-only member can read the workspace they are invited to.

### 2.4 Workspace membership
Links an auth user to a workspace with one of two roles:

- `owner` — the workspace owner; automatically created for every workspace. Can read/write all workspace data.
- `accountant_viewer` — future/real view-only collaborator. Can read allowed workspace data via RLS; cannot write.

A workspace has at most one `owner` membership. This is the authorization concept for the app's "Accountant Portal" view-only feature.

### 2.5 Accountant preview metadata
The app persists placeholder details for the Accountant Portal (status active/revoked, scope `view_only`, granted/reviewed dates, accountant name/firm/email/credential). In the current frontend this is a **local illustrative preview**, not an invitation or login. The database stores this as owner-only metadata; real access control for a shared accountant is represented by `workspace_members.role = 'accountant_viewer'`.

### 2.6 User preferences and settings
- `user_preferences`: sidebar state, dashboard/tax periods, chart style, invoice filter, read notifications, US checklist/draft, welcome flag — maps `state.prefs`.
- `user_settings`: cash-health thresholds (`safeRunwayMonths`, `cautionRunwayMonths`, `safeNetMarginPct`) and US export planning defaults (`fxRate`, `freight`, `insurance`, `destinationCosts`, `dutyRatePct`) — maps `state.settings.cashHealth` and `state.settings.usExport`.
- `workspace_tax_settings`: per-workspace illustrative rule name/version/verified flag and editable rate/allowance for turnover-based rules; landed-cost basis for US. All values remain illustrative (`verified = false`).

### 2.7 Transaction (cashbook entry)
A confirmed or pending cashbook record in one workspace. Seven types exist: `income`, `expense`, `owner_deposit`, `owner_withdrawal`, `debt_payment`, `refund`, `other`. Categories are deterministically derived from type. Money is exact decimal (`numeric`), stored once in the workspace currency.

Important business concepts attached to a transaction:

- **Credit sale** — an `income` transaction with `payment_method = 'credit'`. It creates revenue and a receivable but no cash until repaid.
- **Debt repayment** — a `debt_payment` that may link (`related_transaction_id`) to one open confirmed credit sale of the same user/country. It increases cash and reduces receivables but is never new revenue. Legacy/local rows with no link are allowed; the app can fall back to matching an open credit sale by customer name. When linked, the database enforces the same workspace, credit-sale type/status, and outstanding-balance limit.
- **Invoice payment** — an `income` transaction optionally linked to one invoice (`invoice_id`); at most one per invoice. The invoice's paid state is derived from this link.
- **Receipt metadata** — `receipt_meta` JSONB and `receipt_items` JSONB store structured OCR/receipt metadata and parsed lines; receipt image bytes/Base64 are never stored.
- **US export fields** — `incoterm` (`FOB`/`CIF`/`DDP`), `subcategory` (e.g., Export sales), customer, notes, source text and pending-confirmation reason.

### 2.8 Invoice
A customer invoice in a workspace with an immutable business number (typically `INV-<CC>-NNN`), customer details JSONB, line items, total, issue/due dates, taxable flag, status (`unpaid`/`paid`) and paid date. Paid status can only be achieved through a linked cashbook transaction, preserving the app's idempotent invoice-to-cashbook posting rule. Deleting an invoice keeps the linked sale in the cashbook by clearing the link.

### 2.9 Invoice line item
A normalized child of an invoice: line number, description, positive quantity, positive unit price, and generated line total. It is backfilled from existing `invoices.items` JSONB. The invoice's `items` JSONB remains the transport/snapshot representation used by the local app.

### 2.10 Document sequence
Per-user, per-country, per-document-type last-used counter for transactions (`TX-<CC>-NNNN`) and invoices (`INV-<CC>-NNN`). Keeps numbering monotonic and non-reused after deletions; preview functions compute the next number from both the sequence and existing max IDs.

### 2.11 AI provider and AI model
Reference registry for AI capability planning:

- Existing Google Gemini provider and its two model entries (primary/fallback configuration used by `api/parse.ts`) are represented unchanged.
- Planned provider **Adaption** and model **GPT-OSS 120B LoRA** are recorded as `planned`, disabled, deployment `not deployed`, with empty metadata. No base revision, training metadata, weights, endpoints or API keys are invented.

## 3. Business rules encoded conceptually

1. Every private row belongs to one owner and is isolated by RLS using `auth.uid()` (never `user_metadata`).
2. Financial rows belong to one workspace; country/currency must match (`ID/IDR`, `IN/INR`, `US/USD`).
3. Transaction type fixes its category; payment methods are restricted to the seven supported values.
4. Exact duplicates are prevented per user by the same normalized fields the app compares.
5. Debt repayments cannot exceed an outstanding linked credit sale; linked credit sales with repayments cannot be deleted or downgraded below collected amounts.
6. Invoice numbers are unique per user case-insensitively; invoice paid state requires exactly one linked income transaction and stays in sync with that transaction.
7. Tax rates/thresholds are illustrative planning parameters, not verified legal rules.
8. Accountants are view-only: read access to shared workspace, tax settings, transactions, invoices and items; no write access; no access to owner profile/preferences/settings/metadata.
9. AI registry is shared read-only reference data for authenticated users; anon has no access.
