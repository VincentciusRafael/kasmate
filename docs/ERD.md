# Entity Relationship Diagram (ERD)

Logical/physical ERD for the `public` schema. `AUTH_USERS` represents Supabase's managed `auth.users` table (not created by KasMate migrations). Column-level constraints and indexes are detailed in `docs/PDM.md`.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "has profile"
  AUTH_USERS ||--|| USER_PREFERENCES : "has preferences"
  AUTH_USERS ||--|| USER_SETTINGS : "has settings"
  AUTH_USERS ||--o| ACCOUNTANT_ACCESS : "has preview metadata"
  AUTH_USERS ||--o{ WORKSPACES : "owns"
  AUTH_USERS ||--o{ WORKSPACE_MEMBERS : "is a member"
  AUTH_USERS ||--o{ DOCUMENT_SEQUENCES : "owns counters"
  AUTH_USERS ||--o{ TRANSACTIONS : "records"
  AUTH_USERS ||--o{ INVOICES : "creates"
  AUTH_USERS ||--o{ INVOICE_ITEMS : "owns"

  WORKSPACES ||--o{ WORKSPACE_MEMBERS : "has members"
  WORKSPACES ||--|| WORKSPACE_TAX_SETTINGS : "has tax settings"
  WORKSPACES ||--o{ TRANSACTIONS : "contains"
  WORKSPACES ||--o{ INVOICES : "contains"

  INVOICES ||--|{ INVOICE_ITEMS : "has line items"
  INVOICES |o--o| TRANSACTIONS : "paid by one entry"
  TRANSACTIONS |o--o{ TRANSACTIONS : "credit sale and repayments"

  AI_PROVIDERS ||--o{ AI_MODELS : "offers"

  AUTH_USERS {
    uuid id PK
    text email
    jsonb raw_user_meta_data
  }

  PROFILES {
    uuid id PK, FK
    text owner_name
    text business_name
    text email
    text active_country
    text active_view
    text lang
    text theme
    integer schema_version
    jsonb prefs "legacy snapshot"
    jsonb settings "legacy snapshot"
    timestamptz created_at
    timestamptz updated_at
  }

  USER_PREFERENCES {
    uuid user_id PK, FK
    boolean sidebar_collapsed
    text dash_period
    text tax_period
    text chart_view
    text invoice_filter
    jsonb read_notifications
    jsonb us_checklist
    jsonb us_draft
    boolean welcome_seen
    timestamptz created_at
    timestamptz updated_at
  }

  USER_SETTINGS {
    uuid user_id PK, FK
    numeric cash_health_safe_runway_months
    numeric cash_health_caution_runway_months
    numeric cash_health_safe_net_margin_pct
    numeric us_export_fx_rate
    numeric us_export_freight
    numeric us_export_insurance
    numeric us_export_destination_costs
    numeric us_export_duty_rate_pct
    timestamptz created_at
    timestamptz updated_at
  }

  ACCOUNTANT_ACCESS {
    uuid user_id PK, FK
    text status
    text scope
    date granted_at
    date last_reviewed
    text accountant_name
    text accountant_firm
    text accountant_email
    text accountant_credential
    timestamptz created_at
    timestamptz updated_at
  }

  WORKSPACES {
    uuid id PK
    uuid user_id FK
    text country "ID | IN | US"
    text currency "IDR | INR | USD"
    text name
    timestamptz created_at
    timestamptz updated_at
  }

  WORKSPACE_MEMBERS {
    uuid id PK
    uuid workspace_id FK
    uuid user_id FK
    text role "owner | accountant_viewer"
    timestamptz created_at
    timestamptz updated_at
  }

  WORKSPACE_TAX_SETTINGS {
    uuid workspace_id PK, FK
    uuid user_id
    text country
    text basis "turnover | landed_cost"
    text rule_name
    text rule_version
    boolean verified
    numeric rate
    numeric allowance
    timestamptz created_at
    timestamptz updated_at
  }

  DOCUMENT_SEQUENCES {
    uuid user_id PK, FK
    text country PK
    text doc_type PK "transaction | invoice"
    integer last_value
    timestamptz created_at
    timestamptz updated_at
  }

  TRANSACTIONS {
    uuid user_id PK, FK "composite PK with id"
    text id PK
    uuid workspace_id FK
    text country
    date date
    text description
    text type
    text category
    text subcategory
    numeric quantity
    text unit
    numeric unit_price
    numeric total
    text currency
    boolean taxable
    text payment_method
    text customer
    text status
    text source_text
    text related_transaction_id FK
    text invoice_id FK
    text incoterm
    text needs_confirmation_reason
    text notes
    jsonb receipt_meta
    jsonb receipt_items
    jsonb extra
    timestamptz created_at
    timestamptz updated_at
  }

  INVOICES {
    uuid user_id PK, FK "composite PK with id"
    text id PK
    uuid workspace_id FK
    text country
    text number
    jsonb customer
    jsonb items "snapshot"
    numeric total
    text currency
    text status "unpaid | paid"
    date issue_date
    date due_date
    date paid_date
    boolean taxable
    text notes
    timestamptz created_at
    timestamptz updated_at
  }

  INVOICE_ITEMS {
    uuid id PK
    uuid user_id FK
    uuid workspace_id
    text invoice_id FK
    integer line_no
    text description
    numeric quantity
    numeric unit_price
    numeric line_total "generated stored"
    timestamptz created_at
    timestamptz updated_at
  }

  AI_PROVIDERS {
    text id PK
    text name
    text status "active | planned | retired"
    boolean enabled
    text notes
    timestamptz created_at
    timestamptz updated_at
  }

  AI_MODELS {
    text id PK
    text provider_id FK
    text name
    text status "active | planned | retired"
    boolean enabled
    text deployment
    jsonb metadata
    timestamptz created_at
    timestamptz updated_at
  }
```

## Relationship notes

- `PROFILES`, `USER_PREFERENCES` and `USER_SETTINGS` are one-to-one with `AUTH_USERS`; `ACCOUNTANT_ACCESS` is optional preview metadata (one row at most) and is **not** an authentication or authorization link.
- A user normally has three `WORKSPACES` (`ID`, `IN`, `US`), enforced unique by `(user_id, country)`.
- `WORKSPACE_MEMBERS` links any auth user to a workspace with role `owner` or `accountant_viewer`. The workspace owner has an automatically created owner row; there is at most one `owner` row per workspace (partial unique index).
- `TRANSACTIONS` and `INVOICES` reference `WORKSPACES (id, user_id, country)`, not just `workspace_id`, so a row cannot mix a user, workspace and country. Their primary keys are composite `(user_id, id)`.
- A credit-sale `income` transaction can be referenced by many `debt_payment` rows through `related_transaction_id`; an optional self-FK keeps this within the same user and `ON DELETE RESTRICT` prevents deleting a credit sale that still has linked repayments. Local/legacy unlinked `debt_payment` rows remain valid.
- An invoice has zero or one linked cashbook transaction through `transactions.invoice_id`; a unique partial index enforces at most one transaction per invoice. Deleting the invoice keeps the transaction and clears `invoice_id` (`ON DELETE SET NULL (invoice_id)`).
- `INVOICE_ITEMS` are normalized children of `INVOICES` through `(invoice_id, user_id, workspace_id)` and cascade on invoice deletion. `invoices.items` JSONB remains the local-app snapshot.
- `DOCUMENT_SEQUENCES` is keyed by `(user_id, country, doc_type)` and maintains monotonic numbering independently of ledger rows.
- `AI_PROVIDERS` to `AI_MODELS` is a reference relationship (`ON DELETE RESTRICT`); registry rows are read-only for authenticated clients.
- 18 foreign keys total: 10 reference `auth.users` and 8 are relationships between public tables.
