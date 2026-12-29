# KasMate — Finance, simplified.

**KasMate** is a premium fintech SaaS interactive prototype built for **OpenVerse '26 · Campus Code**. Describe a sale in plain language — or upload a receipt image for browser OCR — confirm what KasMate understood, and watch every dashboard figure, cash-health signal and tax estimate update from the same confirmed ledger.

> **Demo prototype — please read.** Every "smart" behaviour is deterministic local logic plus optional browser OCR via Tesseract.js (no external AI model is connected), demo access is simulated (there is no real authentication), and every tax parameter is an illustrative, unverified demo value. Nothing in KasMate is legal, tax, accounting or customs advice.

---

## 1. Run it

1. **Open `index.html`** in a modern browser (Chrome, Edge, Firefox or Safari). Double-clicking the file is enough — there is no build step, no package install, no server and no credentials.
2. On the welcome screen, choose a **business preset** and a **starting country**, then select **Enter demo workspace**.
3. Use the **country switcher** in the top bar to move between the Indonesia, India and US Export workspaces at any time. Each workspace keeps a separate ledger in its own currency.

**Internet is optional for everything except the first receipt OCR run.** Tailwind CSS, Google Fonts (Inter / Plus Jakarta Sans), Chart.js 4.4.7 and Three.js r128 are loaded from public CDNs. If any or all of them are blocked, `css/style.css` is fully self-contained and the app falls back to a CSS/SVG hero sculpture, a CSS Cash Health orb and a simplified bar chart — every feature keeps working. Receipt OCR uses Tesseract.js 5.1.1, which is loaded lazily from jsDelivr (with unpkg as fallback) together with its English language data on first use; the image itself is read locally in the browser and is never uploaded. If both CDNs are blocked, Upload Receipt shows a clear error and preserves the preview so you can retry, while Describe Transaction keeps working offline.

**Reset anything.** Profile menu → **Reset demo data**, or Settings → Data & demo controls → **Reset demo data**. Data is stored only in this browser's `localStorage` under `kasmate.v1.state` (an unreadable or schema-invalid state is backed up to `kasmate.v1.backup` and the seed dataset is rebuilt automatically).

---

## 2. What is inside

| Screen | What to try | What it demonstrates |
| --- | --- | --- |
| **Welcome** | Pick a business and country; enter the demo. | Three.js hero sculpture, simulated demo access, no credentials, saved-data hand-off. |
| **Dashboard** | Change the period (month → all time), toggle Monthly / Weekly, open the pending banner. | Four KPI cards, **Cash Health** (SAFE / CAUTION / CRITICAL), 3D health orb, Chart.js chart, recent activity, rule-based insights. Pending items are excluded from every figure. |
| **Smart Entry** | Type or tap an example such as `Sold 15 iced coffees @20k cash`, then read the preview and confirm. Try `Owner added 500000 to business cash`, `ambil uang usaha 200 ribu untuk kebutuhan pribadi`, or the same sale twice. Switch to **Upload Receipt** to drop, browse or photograph a JPG/PNG/WEBP receipt (max 10 MB) and run browser OCR. | Deterministic natural-language parser, structured preview, assumptions, **Safety Confirmation** (confirm / needs review / blocked), duplicate detection, currency-mismatch blocking, nothing saved before confirmation. Receipt mode adds 3-step local Tesseract.js OCR, editable extracted fields with clear/verify/missing status, raw OCR text, and the same confirmation workflow. |
| **Cashbook** | Search, filter (type, category, status, date range, country), add, edit, delete, inspect a pending entry. | Full CRUD over the confirmed + pending ledger, pagination, filters, detail sheet, pending review modal, duplicate guard on add. |
| **Invoices** | Create an invoice, mark it **Paid**, mark it paid again, mark it unpaid, then delete it. | Unpaid invoices never touch revenue. Paid → exactly **one** linked Sales entry in the cashbook. Repeated mark-paid is idempotent. Mark-unpaid reverses the linked entry. Deleting a paid invoice keeps the standalone sale. |
| **Tax Estimator** | Read the estimate and Audit Card; edit the DEMO rule; switch to the US workspace and test the landed-cost planner. | Indonesia & India illustrative turnover rules with an **Audit Card** (inputs → rule → formula → steps → result, copy & print). US Export mode: landed-cost estimator with saved defaults, live recalculation, warnings and a demo FDA readiness checklist. |
| **Accountant Portal** | Revoke access, reload the page, restore demo access. | Simulated view-only accountant workspace: cross-country overview, permission list, revoke/restore switch. |
| **Settings** | Rename the business, change health thresholds, edit DEMO tax rules, edit US export defaults, sign out, reset. | Business profile propagated across chrome, editable Cash Health thresholds, editable (still unverified) demo tax rules, saved US export defaults, sign-out without data loss, full demo reset. |

**Demo presets:** Kopi Senja Nusantara (café & retail), Nusantara Bites Co. (packaged foods), Senja Retail Group (multi-outlet retail).

**Smart Entry examples**

- Indonesia: `Sold 15 iced coffees @20k cash` · `beli bahan baku 150 ribu` · `Owner added 500000 to business cash` · `ambil uang usaha 200 ribu untuk kebutuhan pribadi`
- India: `sharma ji paid 3000 rs udhar` · `sold 20 chai cups @40 rs cash` · `paid 1200 rs for packaging pouches` · `owner added 10000 rs to business cash`
- US Export: `ship 50 bags tempeh chips to USA @USD 8 FOB` · `paid 120 dollars for export packaging` · `owner added 500 dollars to business cash` · `owner withdrew 200 dollars for personal use`

These are the same one-tap example chips shown inside Smart Entry; the input also accepts free-form mixes such as `terjual 10 kopi susu 25 ribu`.

**Upload Receipt (browser OCR)**

- Switch the Smart Entry composer to **Upload Receipt**. Drop a receipt into the dropzone, browse files, or use **Take photo** (`capture="environment"` on mobile). Supported formats: **JPG, JPEG, PNG, WEBP**; one image at a time; maximum **10 MB**.
- A local preview shows the image (`object-fit: contain`), filename, type and size, with **Replace**, **Camera** and **Remove**. Object URLs are revoked on replace, remove, save and view unmount.
- **Extract transaction** loads Tesseract.js 5.1.1 (jsDelivr, then unpkg) and English language data on first use, then shows three honest stages driven by real OCR events: *Reading document* → *Extracting transaction details* → *Preparing transaction preview*. The OCR run can be cancelled; late results from a cancelled or unmounted run are ignored.
- The image review screen shows a thumbnail, merchant, description, type, date, quantity, unit price, total, payment method, currency, line items, extraction status and the original OCR text. Every field carries a **Clear** (green), **Verify** (amber) or **Missing** (red) indicator; the overall status is red while blocking issues remain, amber while anything needs verification, and green when everything is clear.
- Edit details allows correcting every extracted field, including merchant, before going back through **Safety Confirmation** and **Confirm & save**. Duplicate detection, currency-mismatch blocking, classification rules and owner deposit/withdrawal separation are unchanged — only confirmed records affect ledgers and summaries.
- Privacy: the document is processed locally in this browser and no image is uploaded to an external server (only the OCR engine and language data are fetched from the CDN on first use). Images and Base64 are never written to `localStorage`; only the normal transaction fields and a note mentioning OCR confidence are saved after confirmation.

**Periods:** This month, Last 30 days, Last 90 days, Last 12 months (default) and All time. Available cash and cash runway always use the full confirmed history; revenue, expenses, profit, margin and tax pocket use the selected period.

---

## 3. Seeded demo scenario

The seed dataset is generated relative to the day you first open KasMate: **771 transactions** (518 ID + 223 IN + 30 US), **7 invoices**, and **3 pending items**. With default settings, the 12-month view shows:

| Workspace | Ledger | Revenue (12m) | Expenses (12m) | Net profit | Available cash | Tax pocket (DEMO) | Cash health | Pending item |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Indonesia (IDR)** | 518 tx · 3 invoices | Rp 573.968.000 | Rp 419.594.000 | Rp 154.374.000 | Rp 139.874.000 | Rp 362.340 | **SAFE** · runway 4.07 mo · margin 26.9% | `TX-ID-0517` owner deposit Rp 2.000.000 |
| **India (INR)** | 223 tx · 2 invoices | ₹18,11,320 | ₹10,00,892 | ₹8,10,428 | ₹9,32,928 | ₹3,073 | **SAFE** · runway 11.37 mo · margin 44.7% | `TX-IN-0222` owner deposit ₹10,000 |
| **US Export (USD)** | 30 tx · 2 invoices | $4,640.00 | $1,708.00 | $2,932.00 | $842.00 | $0.00 (landed-cost mode) | **CAUTION** · runway 2.34 mo · margin 63.2% | `TX-US-0029` refund $40.00 |

- **ID invoices:** INV-ID-001 (overdue, unpaid, Rp 3.000.000), INV-ID-002 (paid, Rp 3.200.000), INV-ID-003 (unpaid, Rp 2.400.000).
- **IN invoices:** IN-INV-001 (paid, ₹6,000), IN-INV-002 (unpaid, ₹2.160).
- **US invoices:** INV-US-001 (paid), INV-US-002 (unpaid).
- **Notifications** are derived live: 3 pending items, 1 overdue invoice, 2 unpaid invoices and 1 DEMO rule reminder (7 items). Opening one marks it read and routes to the right screen.

All seeded figures change as soon as you confirm, add, edit or delete records — the numbers above describe the untouched seed.

---

## 4. Rules encoded in the engine

### 4.1 Classification rules

| Transaction type | Revenue? | Expenses? | Cash? | Notes |
| --- | --- | --- | --- | --- |
| Sale / Income | ✅ (taxable if flagged) | — | + amount | Supports quantity × unit price and assumed unit prices. |
| Business expense | — | ✅ | − amount | Never includes personal spending. |
| **Owner deposit** | ❌ | ❌ | + amount | Owner equity only — never revenue, never taxable. |
| **Personal withdrawal** | ❌ | ❌ | − amount | Drawings, not a business expense. |
| **Debt collection / receivable payment** | ❌ (no new revenue) | — | + amount | Reduces receivables. |
| **Credit sale (udhar / outstanding)** | ✅ | — | ❌ | Creates a receivable; cash arrives only when collected. |
| **Refund** | Contra-revenue | — | − amount | Reduces revenue and taxable sales; never treated as an expense. |

Pending transactions are stored but **excluded from every summary, chart, health metric, tax estimate and invoice total** until confirmed.

### 4.2 Cash Health

- **Cash runway** = available business cash ÷ average monthly business expenses (confirmed expenses over the last 90 days).
- **Net margin** = period net profit ÷ period revenue.
- **CRITICAL** if cash ≤ 0, runway is below the caution floor (default **1.0 month**) or margin is negative.
- **CAUTION** if runway is below the safe target (default **3.0 months**) or margin is below the safe margin (default **5%**).
- **SAFE** otherwise.

All three thresholds are editable in Settings (validation: runway targets > 0, caution ≤ safe target, margin between −100% and 100%).

### 4.3 Tax estimators (illustrative DEMO values — unverified)

| Workspace | DEMO rule | Formula | Default parameters |
| --- | --- | --- | --- |
| Indonesia | UMKM turnover demo rule · DEMO-1.0 | `max(0, taxable revenue − allowance) × rate` | 0.5% · allowance Rp 500.000.000 |
| India | Presumptive turnover demo rule · DEMO-1.0 | `max(0, taxable revenue − threshold) × rate` | 1% · threshold ₹15,00,000 |
| US Export | Export Readiness Mode · DEMO-1.0 | Landed cost = goods (FOB) + freight + insurance + (CIF × duty rate entered) + destination costs | $400 goods, $185 freight, $12 insurance, 0% duty, $95 destination costs at Rp 16.000/USD → **$692.00 total / $13.84 per unit / Rp 11.072.000** |

- Taxable revenue = confirmed taxable sales − refunds of taxable sales. Excluded categories (owner deposits, personal withdrawals, debt collections, non-taxable sales, refunds total, expenses) are listed in the UI.
- Rates and thresholds are editable in Settings, and also from the Tax Estimator's **Edit DEMO rule** dialog. Every value is labelled `DEMO` / `Unverified`; the US workspace models **no income or sales tax**.
- The **Audit Card** records the workspace, rule version, period, inputs, formula, step-by-step working and a timestamped DEMO audit ID. It can be copied to the clipboard (with a manual-copy fallback modal if clipboard access is blocked) or printed.
- The US planner keeps an FDA readiness checklist (6 demo items, saved locally) and stored defaults for FX, duty, freight, insurance and destination costs. It validates inputs and always shows the planning-estimate disclaimers.

### 4.4 Invoice → cashbook integration (idempotent)

- Creating, editing or deleting an **unpaid** invoice has zero effect on revenue, cash or tax.
- **Mark paid** posts exactly one confirmed Sales entry (`invoiceId` link) dated to the payment date.
- Marking that invoice paid again is a no-op: the UI reports *"Already posted — no duplicate entry was created"*.
- **Mark unpaid** cancels the linked entry (with confirmation) and returns the figures to their previous state; paying again creates one new entry.
- Deleting a **paid** invoice keeps the posted sale as a standalone transaction (the link is cleared).
- Invoice numbers are per-country (`INV-ID-004`, `IN-INV-003`, …) and the next number is previewed, never consumed until saved.

### 4.5 Receipt image OCR rules (`js/image-processor.js`)

- **Adapter, not a replacement.** Tesseract.js reads raw text locally. Deterministic cleaning and normalisation then detect merchant, dates, line items, subtotal/tax/total candidates, currency cues, payment wording and explicit sales/purchase/refund wording. The adapter builds a canonical phrase and passes it through the existing `KM.Parser.parse()` rules, then attaches OCR metadata to the runtime draft. No OCR result is hardcoded and no value is fabricated when it cannot be read.
- **Currency mismatch:** any currency found on the document that differs from the active workspace currency (e.g. USD on an Indonesia receipt) sets a **blocking** Currency mismatch. KasMate never converts silently: the review shows the detected-currency amount, and the user must explicitly enter an amount in the workspace currency (or switch workspace) before confirming. Editing unrelated fields does not clear the block.
- **Transaction type is conservative:** the type is only inferred when the document contains explicit sales/receipt wording or purchase/supplier wording; it stays **Verify**. Otherwise the type stays *Other* with a blocking *Transaction type could not be determined* check until the user chooses one in Edit details. Changing type recomputes category and subcategory.
- **Blocking OCR checks:** no readable text, OCR confidence below 50%, multiple possible totals, currency mismatch, unknown transaction type and duplicate transactions. Low confidence becomes a non-blocking warning once the user has reviewed/edited the draft. Ambiguous dates, inferred totals, missing dates, missing currency cues and unreadable payment wording stay amber until the relevant field is edited; after an edit, only fields the user actually changed turn green.
- **Runtime-only extraction data:** `origin`, `extraction`, `merchant` and raw OCR text live only on the in-memory draft. Persisted transactions contain normal fields plus `sourceText: "Receipt image · <filename>"` and a note recording OCR usage and confidence — never the image or Base64 data.

---

## 5. Architecture

- **Stack:** HTML5, CSS3, vanilla JavaScript (classic scripts), Tailwind CDN, Chart.js 4.4.7, Three.js r128, Tesseract.js 5.1.1 (lazy-loaded CDN script for receipt OCR), LocalStorage. No framework, bundler, backend or npm dependency is required at runtime.
- **Why classic scripts:** ES modules do not load reliably from `file://`; every module is an IIFE that attaches to the single global namespace **`window.KasMate`** (`KM`), loaded with `<script defer>` in dependency order (see `index.html`).
- **Single source of truth:** `KM.App.getState()` returns the persisted state object. Views read from it and trigger `KM.App.refreshView()` / `navigate()`; the engine (`js/calculator.js`) derives every summary from stored confirmed records.
- **Styling:** `css/style.css` (~166 KB, sections 1–19) contains the complete design system — tokens, layout, components, views, responsive breakpoints, reduced-motion and print rules — and does not depend on Tailwind being reachable. Tailwind is loaded only as a progressive enhancement/CDN requirement.
- **Persistence:** `kasmate.v1.state` stores `{ schema, settings, prefs, app, transactions, invoices, accountantAccess, meta }`. Every mutation is validated and saved; `settings.taxRules` overrides the base DEMO rules. Receipt files, previews and Base64 payloads are never persisted.

### File map

```
index.html              Welcome screen + app shell + script order
README.md               This document
css/
  style.css             Complete design system, responsive & reduced-motion rules, print
js/
  icons.js              Inline SVG icon set (no icon library)
  country-rules.js      Country config, BASE DEMO tax rules, US export defaults & FDA checklist
  data.js               Deterministic seed dataset & default state (date-relative to first run)
  storage.js            LocalStorage load / validate / backup / save / reset
  calculator.js         Engine: formatting, summaries, Cash Health, tax & landed cost, chart series, notifications
  transactions.js       Transaction CRUD, classification rules, duplicate protection, IDs
  parser.js             Smart Entry deterministic parser (offline pattern rules + adapter seam)
  image-processor.js    Receipt image validation, lazy Tesseract.js OCR, text normalisation → parser draft
  invoices.js           Invoice CRUD, statuses, stats, idempotent cashbook posting
  animations.js         Motion helpers: count-up, staggered entrance, reveal observer, reduced-motion switch
  charts.js             Chart.js wrapper + dependency-free fallback chart
  three-scene.js        3D welcome hero + Cash Health indicator, visibility pause, disposal, fallbacks
  ui.js                 Toasts, accessible modals (focus trap, Escape), confirm dialog, flags, badges
  views-dashboard.js    Dashboard view
  views-smart-entry.js  Smart Entry: describe or upload receipt → OCR/review → safety confirmation → success
  views-cashbook.js     Cashbook: filters, pagination, CRUD, detail, safety review
  views-tax.js          Tax Estimator, Audit Card, DEMO rule editor, US export planner, FDA checklist
  views-invoices.js     Invoices list, create modal, detail sheet, mark paid/unpaid, delete
  views-misc.js         Accountant Portal (simulated) + Settings
  app.js                Shell: boot, welcome, routing, sidebar, topbar dropdowns, notifications, country switch
```

### Useful globals for exploration (DevTools console)

```js
KasMate.App.getState()                                  // persisted state
KasMate.getSummary(KasMate.App.getState(), 'ID', '12m') // full derived summary
KasMate.estimateTax(KasMate.App.getState(), 'ID', '12m')// estimate + audit data
KasMate.getNotifications(KasMate.App.getState())        // live notifications
KasMate.App.navigate('tax')                             // route to a view
KasMate.ImageProcessor.analyzeText(ocrText, { country: 'ID' }) // deterministic receipt-text analysis
```

---

## 6. Resilience, responsiveness & accessibility

- **Responsive layouts:** verified at 1440, 1100, 1024, 768, 390 and 360-ish phone widths. The sidebar becomes a drawer with overlay at ≤1024 px; KPI grids step 4 → 2 → 1 columns; on phones (≤640 px) data tables become labelled cards, modals go full-width with single-column forms, and the welcome screen collapses to a single column with a compact hero. Wide tables sit in keyboard-focusable scroll regions on tablet widths (`tabindex="0"`, `role="region"`).
- **Reduced motion:** with `prefers-reduced-motion: reduce`, CSS keyframes/transitions collapse, JS count-ups resolve instantly, modals close without delay, scroll reveals are immediately visible, and both 3D scenes render a single static frame with no animation loop. Smart Entry, invoices and all other flows still work.
- **3D lifecycle:** the hero pauses when the tab is hidden and resumes on return; it is disposed when entering the workspace or signing out, and `dispose()` releases geometries, materials, textures, render targets, the renderer and the WebGL context. The dashboard health orb follows the same pause/reduced-motion rules.
- **Graceful fallbacks:**
  - WebGL or Three.js unavailable → static CSS/SVG hero sculpture and CSS Cash Health orb.
  - Chart.js unavailable → simplified CSS bar chart (still toggles Monthly 6 columns / Weekly 8 columns).
  - Tailwind / Google Fonts unavailable → local stylesheet and system font stack.
  - Receipt OCR CDN unavailable → jsDelivr failure falls back to unpkg; if both fail, Upload Receipt keeps the preview and shows a clear retry message (text entry is unaffected). A cancelled OCR run or navigating away terminates the worker and revokes the preview URL.
  - All CDNs blocked → the complete app (including text-mode Smart Entry) still boots, calculates, persists and navigates.
- **Accessibility:** semantic landmarks (`aside`, `header`, `main`), labelled icon buttons, `aria-current` navigation, `aria-pressed` toggles, `role="dialog" aria-modal="true"` modals with focus trap + Escape, visible `:focus-visible` rings, `aria-live` toasts, text labels alongside colours, touch-sized primary controls on phones, and print styles for the Audit Card. Smart Entry's mode switch uses `role="tablist"`/`tab`/`tabpanel` with arrow/Home/End keyboard support, the OCR progress bar exposes `role="progressbar"` with live status text, and upload errors use `role="alert"`.
- **Storage safety:** schema validation on load, corrupted-state backup, safe fallback to the seeded dataset, and no uncaught errors when storage contains invalid JSON. Receipt images are never stored — not in state, LocalStorage, or saved transactions.

---

## 7. Demo transparency & limitations

- **No external AI model.** Smart Entry's text mode is a deterministic pattern-based parser. Receipt mode adds real browser OCR via Tesseract.js 5.1.1 (English language data) and deterministic normalisation rules — there is no cloud OCR, external AI model, speech or image upload. The `adapters` seam in `js/parser.js` shows where another extraction provider could plug in while keeping the confirmation step, and `js/image-processor.js` implements the image → parser adapter.
- **OCR is assistive, not perfect.** Tesseract.js can misread amounts, dates, merchant names, line items or payment wording, especially on blurry photos, handwritten receipts, thermal paper, skewed shots or non-English/Indonesian receipts. Extracted values are never auto-saved: ambiguous or missing fields stay amber/red, blocking checks prevent confirmation until resolved, every field is editable, and the original OCR text is shown for comparison. First use of receipt OCR needs internet access to fetch the engine and language data from a CDN; the CDN is not part of this repository.
- **No real authentication.** Demo access is simulated; there are no accounts, passwords, sessions or permissions. The Accountant Portal is a local status switch — no accountant can sign in, no invitation or email is sent, and revoking access only hides the overview in this browser.
- **No verified tax or legal logic.** All rates, thresholds, allowances and disclaimers are illustrative DEMO values that can be edited in Settings. They are not verified against current law and must not be used for filing. The Audit Card is a transparency demonstration, not an audit opinion.
- **US mode is a planning aid.** It estimates landed cost from your inputs; it does not validate HS/HTS codes, fetch tariff rates or FX, or submit anything to customs or the FDA. The FDA checklist is a local to-do list.
- **Local-only data.** Everything lives in this browser's `localStorage`. There is no server, sync, user account or backup; clearing site data erases your changes. Copy/print of the Audit Card is the only "export". Receipt images are processed in memory only and are not stored — only the confirmed transaction's normal fields, a source label and an OCR note are kept.
- **Not a system of record.** No double-entry ledger, bank feeds, reconciliation, partial payments, invoice PDF/email delivery, stored receipt attachments, multi-user collaboration or real-time FX. The three country ledgers are deliberately separate and never converted or mixed (the US planner shows an indicative IDR equivalent at your entered FX rate).
- **Prototype scope.** Tailwind CDN, Google Fonts and first-run receipt OCR require internet; offline rendering uses local fallbacks and text-mode Smart Entry works offline. Tested in Chromium; other modern evergreen browsers are expected to work.

---

## 8. QA summary

The prototype was verified with a Node logic test plus Playwright-driven Chromium (headless, software WebGL) suites covering the real `index.html` via `file://`.

| Suite | Checks | Result |
| --- | --- | --- |
| Core engine test (`km-core-test.js`) — rules, summaries, health, tax, Audit Card, parser, invoices, storage round-trip | scenario assertions | `DONE errors=0` |
| Smart Entry scenarios (unit-price assumption, duplicates, currency mismatch, missing price, expense classification, confirm flow) | all scenarios passed | No errors |
| Cashbook — filters, pagination, add/edit/delete, duplicate block, pending review, persistence | 70 | 70 PASS / 0 FAIL |
| Invoices — creation validations, multi-line totals, mark paid/unpaid, idempotency, deletion, persistence | 54 | 54 PASS / 0 FAIL |
| Tax Estimator — ID/IN rules, Audit Card, copy fallback, rule editing, US landed cost, FDA checklist, persistence | 72 | 72 PASS / 0 FAIL |
| App shell — welcome, top-bar menus, notifications routing, country switching, ledger separation, sidebar collapse | 88 | 88 PASS / 0 FAIL |
| Accountant Portal & Settings — revoke/restore, profile, thresholds, tax rules, US defaults, sign out, reset | 105 | 105 PASS / 0 FAIL |
| Responsive — phone 390 px, tablet 768/1024 px, desktop 1100 px, drawer, mobile modals, overflow audits | 92 | 92 PASS / 0 FAIL |
| Resilience — reduced motion, all CDNs blocked, WebGL disabled, corrupt storage recovery | 57 | 57 PASS / 0 FAIL |
| Smart Entry receipt OCR — tabs/keyboard, upload copy & validation (type/size/empty/corrupt/multi-file), drag-drop/browse/camera, preview/replace/remove, real Tesseract.js OCR (ID receipt, IN sale, US expense, missing type, foreign currency), 3-step progress, review/status badges/raw OCR, duplicate detection + edit, safety confirmation, persistence & privacy scan | 156 | 156 PASS / 0 FAIL |
| Smart Entry receipt robustness & UX — CDN unavailable + retry, primary CDN fallback, cancel/late-result guard, blank image manual completion, currency-mismatch persistence + unconverted impact display through unrelated edits, type change category/subcategory reset, truthful field statuses after edits, unmount cleanup/URL revocation, low OCR confidence review, mobile 390 px overflow audit, reduced motion | 144 | 144 PASS / 0 FAIL |
| **Total** | **838 browser checks + core test** | **0 failures, no unexpected console errors** |

Screenshots from these runs were reviewed for desktop, tablet and phone layouts. The QA harness itself is external to the deliverable — the project contains only `index.html`, `css/style.css`, `js/*.js` and this `README.md`.

---

*KasMate — Finance, simplified. Built for OpenVerse '26 · Campus Code.*
