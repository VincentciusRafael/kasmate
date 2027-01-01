-- KasMate local/reference seed.
--
-- This file is intentionally safe to run repeatedly. It re-asserts the shared
-- AI model registry reference rows only. It does NOT create fake auth users,
-- credentials, API keys or business ledger records. Transaction, invoice and
-- workspace rows are created per authenticated user through the database
-- triggers and application flows.

insert into public.ai_providers (id, name, status, enabled, notes)
values
  (
    'google_gemini',
    'Google Gemini',
    'active',
    true,
    'Existing serverless provider used by api/parse.ts through GEMINI_API_KEY. Configuration unchanged.'
  ),
  (
    'adaption',
    'Adaption',
    'planned',
    false,
    'Planned provider. No credentials, base revision, weights or training details are recorded.'
  )
on conflict (id) do nothing;

insert into public.ai_models (id, provider_id, name, status, enabled, deployment, metadata)
values
  (
    'gemini-3.5-flash-lite',
    'google_gemini',
    'gemini-3.5-flash-lite',
    'active',
    true,
    'serverless',
    '{"role":"primary","env_override":"GEMINI_MODEL","integration":"api/parse.ts"}'::jsonb
  ),
  (
    'gemini-3.1-flash-lite',
    'google_gemini',
    'gemini-3.1-flash-lite',
    'active',
    true,
    'serverless',
    '{"role":"fallback","env_override":"GEMINI_FALLBACK_MODEL","integration":"api/parse.ts"}'::jsonb
  ),
  (
    'gpt-oss-120b-lora',
    'adaption',
    'GPT-OSS 120B LoRA',
    'planned',
    false,
    'not deployed',
    '{}'::jsonb
  )
on conflict (id) do nothing;
