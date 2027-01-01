import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI } from "@google/genai";

type Workspace = "ID" | "IN" | "US_EXPORT";
type Currency = "IDR" | "INR" | "USD";
type Source = "text" | "ocr";
type Lang = "en" | "id";

export type AiTxType =
  | "sale"
  | "expense"
  | "owner_deposit"
  | "owner_draw"
  | "receivable_payment"
  | "refund"
  | "non_transaction";

export type AiPaymentMethod =
  | "cash"
  | "bank_transfer"
  | "qris"
  | "upi"
  | "card"
  | "credit"
  | "other"
  | null;

export interface AiDraft {
  type: AiTxType;
  item: string;
  quantity: number | null;
  unit_price: number | null;
  total_amount: number | null;
  payment_method: AiPaymentMethod;
  category: string;
  customer_or_vendor: string | null;
  taxable: boolean;
  confidence: number;
  needs_confirmation: boolean;
  confirmation_reason: string;
}

export type ParseResponse =
  | { ok: true; model: string; draft: AiDraft }
  | { ok: false; fallback: true; reason: "offline_fallback" };

const TX_TYPES: readonly AiTxType[] = [
  "sale", "expense", "owner_deposit", "owner_draw", "receivable_payment", "refund", "non_transaction",
];
const WORKSPACES: readonly Workspace[] = ["ID", "IN", "US_EXPORT"];
const CURRENCIES: readonly Currency[] = ["IDR", "INR", "USD"];
const SOURCES: readonly Source[] = ["text", "ocr"];
const PAY_METHODS: readonly Exclude<AiPaymentMethod, null>[] = [
  "cash", "bank_transfer", "qris", "upi", "card", "credit", "other",
];

interface ParseRequest {
  text: string;
  workspace: Workspace;
  currency: Currency;
  source: Source;
  lang: Lang;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseRequest(body: unknown): ParseRequest | null {
  if (!isRecord(body)) return null;
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 4000) : "";
  if (!text) return null;
  const workspace = WORKSPACES.includes(body.workspace as Workspace) ? (body.workspace as Workspace) : "ID";
  const currency = CURRENCIES.includes(body.currency as Currency) ? (body.currency as Currency) : "IDR";
  const source = SOURCES.includes(body.source as Source) ? (body.source as Source) : "text";
  const lang: Lang = body.lang === "id" ? "id" : "en";
  return { text, workspace, currency, source, lang };
}

function buildPrompt(req: ParseRequest): string {
  const currencyNote = req.workspace === "US_EXPORT"
    ? "US Export workspace uses USD; export sales and export costs are the usual entries."
    : req.currency === "IDR"
      ? 'Indonesia workspace uses IDR. "20k" / "20rb" means 20000; "150 ribu" means 150000.'
      : 'India workspace uses INR. "3,000 rs" means 3000; "40 rs" means 40.';
  const task = req.source === "ocr"
    ? "The text below was read from a receipt photo by OCR. It may contain noise, broken lines and unrelated footer text."
    : "The text below is a short note typed by a small-business owner, possibly mixing English and Indonesian.";
  const langLine = req.lang === "id"
    ? "Write confirmation_reason and category in simple Indonesian."
    : "Write confirmation_reason and category in simple English.";

  return [
    "You read messy business notes and return ONE structured bookkeeping draft as JSON.",
    "You do NOT calculate final totals, tax or cash figures. Only extract what the note says.",
    task,
    currencyNote,
    `Workspace: ${req.workspace}. Currency: ${req.currency}.`,
    "Return ONLY a JSON object with exactly these keys:",
    '{"type":"sale|expense|owner_deposit|owner_draw|receivable_payment|refund|non_transaction","item":"string","quantity":number|null,"unit_price":number|null,"total_amount":number|null,"payment_method":"cash|bank_transfer|qris|upi|card|credit|other|null","category":"string","customer_or_vendor":"string|null","taxable":true|false,"confidence":0.0,"needs_confirmation":true|false,"confirmation_reason":"string"}',
    "Rules:",
    "- type: sale = sold goods/services; expense = business cost; owner_deposit = owner puts money in; owner_draw = owner takes money for personal use (never an expense); receivable_payment = customer pays an old debt; refund = money returned to a customer; non_transaction = no money movement or unclear.",
    "- Amounts are plain numbers in the workspace currency, no symbols or separators. Never invent an amount you cannot find: use null.",
    "- quantity and unit_price only when the note states both (e.g. 15 coffees at 20k). total_amount is the overall amount stated or clearly implied.",
    "- payment_method: credit = sale paid later (udhar/tempo/utang); null when not stated.",
    "- taxable: true only for sales/refunds in ID or IN unless the note says tax-exempt or non-taxable; false for expenses, owner movements, receivable payments and US Export.",
    "- confidence: 0 to 1, how sure you are about type and amounts.",
    "- needs_confirmation: true when type, amount, item or payment is ambiguous, missing or unusual. confirmation_reason: one short plain sentence a shop owner understands (no technical words); empty string when nothing to flag.",
    langLine,
    "Example input: 'terjual 10 kopi susu 25 ribu cash'",
    'Example output: {"type":"sale","item":"Kopi susu","quantity":10,"unit_price":25000,"total_amount":250000,"payment_method":"cash","category":"Sales","customer_or_vendor":null,"taxable":true,"confidence":0.92,"needs_confirmation":false,"confirmation_reason":""}',
    "--- NOTE START ---",
    req.text,
    "--- NOTE END ---",
  ].join("\n");
}

function stripFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  return start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
}

function toNumberOrNull(v: unknown): number | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.-]/g, "")) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 1e15) return undefined;
  return Math.round(n * 100) / 100;
}

function toNullableString(v: unknown, max: number): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s) return null;
  return s.slice(0, max);
}

function normalizePayment(v: unknown): AiPaymentMethod | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return undefined;
  const key = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (PAY_METHODS.includes(key as Exclude<AiPaymentMethod, null>)) return key as Exclude<AiPaymentMethod, null>;
  return null;
}

/** Strict runtime validation of model output. Returns null when shape is unusable. */
export function validateDraft(value: unknown): AiDraft | null {
  if (!isRecord(value)) return null;
  if (typeof value.type !== "string" || !TX_TYPES.includes(value.type as AiTxType)) return null;
  // Unclear notes come back as non_transaction with item: null; accept that instead of dropping to offline.
  const item = typeof value.item === "string" ? value.item.trim().slice(0, 200) : value.item === null && value.type === "non_transaction" ? "" : undefined;
  if (item === undefined) return null;
  if (typeof value.taxable !== "boolean") return null;
  if (typeof value.confidence !== "number" || !Number.isFinite(value.confidence)) return null;
  const quantity = toNumberOrNull(value.quantity);
  const unitPrice = toNumberOrNull(value.unit_price);
  const totalAmount = toNumberOrNull(value.total_amount);
  const customer = toNullableString(value.customer_or_vendor, 120);
  const category = typeof value.category === "string" ? value.category.trim().slice(0, 80) : "";
  const reason = typeof value.confirmation_reason === "string" ? value.confirmation_reason.trim().slice(0, 280) : "";
  const payment = normalizePayment(value.payment_method);
  if (quantity === undefined || unitPrice === undefined || totalAmount === undefined || customer === undefined || payment === undefined) return null;
  if (Number(value.confidence) < 0 || Number(value.confidence) > 1) return null;
  return {
    type: value.type as AiTxType,
    item,
    quantity,
    unit_price: unitPrice,
    total_amount: totalAmount,
    payment_method: payment,
    category: category || "Other Transactions",
    customer_or_vendor: customer,
    taxable: value.taxable,
    confidence: Math.round(Number(value.confidence) * 100) / 100,
    needs_confirmation: Boolean(value.needs_confirmation),
    confirmation_reason: reason,
  };
}

export function validateRawText(raw: string): AiDraft | null {
  try {
    return validateDraft(JSON.parse(stripFences(raw)) as unknown);
  } catch {
    return null;
  }
}

function getAi(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

// shortcut: per-request SDK client, fine on serverless; reuse module-level client if invocations become long-lived.
async function generateDraft(req: ParseRequest): Promise<{ draft: AiDraft; model: string } | null> {
  const ai = getAi();
  if (!ai) return null;
  const models = [
    process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    // shortcut: lite fallback chosen for latency; gemini-3.5-flash took >60s on a trivial prompt in testing.
    process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite",
  ];
  const prompt = buildPrompt(req);
  for (const model of models) {
    try {
      const interaction = await ai.interactions.create(
        { model, input: prompt, store: false },
        { timeout: 12000 },
      );
      const rawText = interaction.output_text || "";
      if (!rawText) {
        if (process.env.PARSE_DEBUG === "1") console.warn("[parse] empty output", model);
        continue;
      }
      const draft = validateRawText(rawText);
      if (draft) return { draft, model };
      if (process.env.PARSE_DEBUG === "1") console.warn("[parse] invalid draft", model, rawText.slice(0, 400));
    } catch (err) {
      if (process.env.PARSE_DEBUG === "1") console.warn("[parse] model error", model, err instanceof Error ? err.message.slice(0, 200) : String(err));
      // Free-tier rate limit, timeout or model error: try next model, then fall back to built-in checks.
    }
  }
  return null;
}

const offline: ParseResponse = { ok: false, fallback: true, reason: "offline_fallback" };

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, fallback: true, reason: "method_not_allowed" });
    return;
  }
  let body: unknown = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body) as unknown; } catch { body = null; }
  }
  const parsed = parseRequest(body);
  if (!parsed) {
    res.status(400).json({ ok: false, fallback: true, reason: "invalid_request" });
    return;
  }
  const result = await generateDraft(parsed);
  if (!result) {
    res.status(200).json(offline);
    return;
  }
  const payload: ParseResponse = { ok: true, model: result.model, draft: result.draft };
  res.status(200).json(payload);
}
