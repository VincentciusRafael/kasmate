# AI Model Registry

## 1. Purpose and scope

The AI registry is **reference data only** inside the database. It records which AI providers/models KasMate currently uses or plans to use. It does **not** run inference, store prompts/receipts, configure serverless routes, or hold credentials. `api/parse.ts` and its Gemini environment variables are intentionally unchanged by this database work.

- Migration: `supabase/migrations/20270102002000_ai_model_registry.sql`
- Seed: `supabase/seed.sql` (idempotent registry re-assertion)
- Tables: `public.ai_providers`, `public.ai_models`

## 2. Table design

### `public.ai_providers`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | PK, slug `^[a-z0-9_]+$` |
| `name` | `text` | not null, unique, trimmed length 1–80 |
| `status` | `text` | not null default `'planned'`, in `active`/`planned`/`retired` |
| `enabled` | `boolean` | not null default false |
| `notes` | `text` | null or ≤ 1000 chars |
| `created_at`, `updated_at` | `timestamptz` | not null, default UTC now |

Constraint `ai_providers_planned_disabled`: `status = 'planned'` requires `enabled = false`.

### `public.ai_models`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | PK, slug `^[a-z0-9_.-]+$` |
| `provider_id` | `text` | not null, FK → `ai_providers(id)` on delete restrict |
| `name` | `text` | not null, trimmed length 1–120 |
| `status` | `text` | not null default `'planned'`, in `active`/`planned`/`retired` |
| `enabled` | `boolean` | not null default false |
| `deployment` | `text` | not null default `'not deployed'`, trimmed length 1–120 |
| `metadata` | `jsonb` | not null default `{}`, must be JSON object |
| `created_at`, `updated_at` | `timestamptz` | not null, default UTC now |

Constraints/indexes: unique `(provider_id, name)`, `ai_models_planned_disabled` (`planned` requires disabled), indexes `ai_models_provider_id_idx` and `ai_models_status_idx`, `updated_at` triggers on both tables.

## 3. Registered rows

### 3.1 Existing Google Gemini configuration (unchanged)

| Provider | Provider name | Status | Enabled | Model id | Model name | Status | Enabled | Deployment | Metadata |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `google_gemini` | Google Gemini | `active` | `true` | `gemini-3.5-flash-lite` | gemini-3.5-flash-lite | `active` | `true` | `serverless` | `{"role":"primary","env_override":"GEMINI_MODEL","integration":"api/parse.ts"}` |
| `google_gemini` | Google Gemini | `active` | `true` | `gemini-3.1-flash-lite` | gemini-3.1-flash-lite | `active` | `true` | `serverless` | `{"role":"fallback","env_override":"GEMINI_FALLBACK_MODEL","integration":"api/parse.ts"}` |

These mirror the existing serverless setup in `api/parse.ts` (`GEMINI_MODEL` default `gemini-3.5-flash-lite`, `GEMINI_FALLBACK_MODEL` default `gemini-3.1-flash-lite`). The code and env vars were not modified. No API key is stored; `GEMINI_API_KEY` remains a server-side environment variable.

### 3.2 Planned Adaption entry

| Provider | Provider name | Status | Enabled | Notes |
| --- | --- | --- | --- | --- |
| `adaption` | Adaption | `planned` | `false` | Planned provider. No credentials, base revision, weights or training details are recorded. |

| Model id | Model name | Provider | Status | Enabled | Deployment | Metadata |
| --- | --- | --- | --- | --- | --- | --- |
| `gpt-oss-120b-lora` | GPT-OSS 120B LoRA | `adaption` | `planned` | `false` | `not deployed` | `{}` |

Deliberately absent/not invented: base model revision, adapter/LoRA weights, training metadata, endpoints, API keys, latency/cost claims, quantization or hardware details. `metadata` is intentionally empty. The provider/model stay disabled until real deployment details exist.

## 4. Seed behavior and change management

- Both the migration and `supabase/seed.sql` insert registry rows with `on conflict (id) do nothing`.
- Re-running `supabase/seed.sql` is idempotent and does not overwrite edits to existing rows; local verification applied it twice and observed **2 providers / 3 models**.
- No fake auth users, credentials, API keys or ledger records are seeded.
- Registry changes are administrative: managed by migrations or `service_role`/dashboard, not by client writes.
- To activate Adaption in future, first verify real deployment details, then update provider and model in a migration (status `active` + enabled true + actual deployment), adding only verified metadata. The `planned` check constraint requires status and enabled to change consistently in the same UPDATE.

## 5. Access control

- RLS is enabled on `ai_providers` and `ai_models`.
- `anon`: no table privileges; no access.
- `authenticated`: `SELECT` only, with policies `ai_providers_select_authenticated` and `ai_models_select_authenticated` (`using (true)`) because the registry is shared reference data.
- No `INSERT`/`UPDATE`/`DELETE` grants or policies for `authenticated`; local tests assert write privileges are absent and authenticated reads succeed.
- `service_role` bypasses RLS by design and must never be used in frontend code.

## 6. Verification

- pgTAP schema/registry assertions confirm provider/model rows, Gemini active/enabled status, Adaption `planned`/disabled/not deployed/empty metadata, registry read-only grants, and idempotent insertion (`supabase/tests/01_schema_and_registry.test.sql`); workspace tests confirm authenticated users can read shared registry and anon cannot (`02_rls_and_workspaces.test.sql`).
- Live Supabase application/advisor verification is pending credentials; see `docs/DATABASE_MIGRATIONS.md` and `docs/DATABASE_SECURITY.md`.
