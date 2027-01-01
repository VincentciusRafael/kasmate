# KasMate — Finance, simplified.

**KasMate** is a local-first finance workspace for small businesses. Describe a sale or expense in your own words — or upload a receipt photo — check what KasMate understood, and watch every dashboard figure, cash-health signal and tax estimate update from the same confirmed cashbook.

> **Please read first.** KasMate is a static, no-bundler app. Books stay in your browser (`localStorage`); receipt photos are read on your device with Tesseract.js. Smart Draft sends note text or receipt text to `/api/parse` (Gemini via `@google/genai`) when online, and silently falls back to the built-in local reading when offline or on any error. AI never saves anything: totals, tax flags, currency isolation, duplicate checks and save confirmation stay in the existing local code. Accountant access is a local preview switch with no real login, and every tax rate, allowance and rule is an illustrative, unverified planning value. Nothing in KasMate is legal, tax, accounting or customs advice.

## 0. Smart Draft API, language & PWA

- **Build/check:** `npm install`, then `npm run build` (`tsc --noEmit` + `node --check` on every script). No bundler; `index.html` still works from `file://` (Smart Draft is skipped there and the local fallback is used).
- **Serverless function:** `api/parse.ts` (Vercel). Env vars: `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite`. Any failure returns HTTP 200 `{ ok:false, fallback:true, reason:"offline_fallback" }`; the client then shows “Offline mode — saved using quick built-in checks”. Never put the key in frontend files.
- **Language:** `EN | ID` toggle in the header and welcome screen; choice saved under `kasmate.lang`. Navigation, Smart Entry, tax, invoices and common labels flip; demo data, numbers and currency stay identical. Some untranslated dynamic sentences may remain in English.
- **PWA:** `manifest.webmanifest`, `sw.js`, `icons/icon-192.png`, `icons/icon-512.png`, plus offline notice and install button (`js/pwa.js`). The service worker never caches `/api/*` or non-GET requests. CDN scripts (Tailwind, fonts, Chart.js, Three.js, Tesseract) are not precached, so those extras need network on first use.
- **Tax Readiness Score:** card inside Tax Estimator (0–100 from pending items, overdue invoices, categorized expenses, credit sales with customer names) plus an amber/red allowance warning when taxable revenue passes 100% of the illustrative allowance.
- **Database (optional, not wired yet):** `supabase/migrations/` defines the additive Supabase/PostgreSQL schema (13 tables: profiles, workspaces, workspace membership, tax settings, preferences/settings, accountant metadata, document sequences, transactions, invoices, invoice items, and an AI model registry) with RLS on every exposed table, plus `supabase/seed.sql` (registry reference rows only) and pgTAP tests in `supabase/tests/`. See `docs/DATABASE_ARCHITECTURE.md` and the other database docs in `docs/`. The app still keeps its books in browser `localStorage` and does not read/write Supabase yet.

---

## 1. Run it

1. **Open `index.html`** in a modern browser (Chrome, Edge, Firefox or Safari), or deploy the folder to Vercel with the env vars above to enable Smart Draft. Double-clicking the file still works with the local fallback.
2. On the welcome screen, choose a **business** and a **starting country**, then select **Open workspace**.
3. Use the **country switcher** in the top bar to move between the Indonesia, India and US Export workspaces at any time. Each workspace keeps a separate ledger in its own currency.

**Internet is optional for everything except the first receipt reading.** Tailwind CSS, Google Fonts (Inter / Plus Jakarta Sans), Chart.js 4.4.7 and Three.js r128 load from public CDNs. If any or all of them are blocked, `css/style.css` is self-contained and the app falls back to a CSS/SVG hero sculpture, a CSS Cash Health orb and a simplified bar chart — every feature keeps working. Receipt reading loads Tesseract.js 5.1.1 and its English text data on first use, trying several public mirrors in turn (jsDelivr, unpkg and their data hosts). The image is read inside this browser and is never uploaded. If every mirror is blocked or times out, Upload Receipt shows a clear message and keeps your preview so you can retry, while Describe Transaction keeps working offline.

**Reset anything.** Profile menu → **Reset sample data**, or Settings → Data & reset controls → **Reset to sample data**. Data is stored only in this browser's `localStorage` under `kasmate.v1.state` (an unreadable or schema-invalid state is backed up to `kasmate.v1.backup` and the sample dataset is rebuilt automatically).

---

## 2. What is inside

| Screen | What to try | What it does |
| --- | --- | --- |
| **Welcome** | Pick a business and country; open the workspace. | Three.js hero sculpture, no credentials, saved-data hand-off. |
| **Dashboard** | Change the period (month → all time), toggle Monthly / Weekly, open the pending banner. | Four summary cards, **Cash Health** (Safe / Caution / Critical), 3D health indicator, Chart.js chart, recent activity and rule-based insights. Items waiting for confirmation are excluded from every figure. |
| **Smart Entry** | Type or tap an example such as `Sold 15 iced coffees @20k cash`, then read the details and confirm. Try `Owner added 500000 to business cash`, `ambil uang usaha 200 ribu untuk kebutuhan pribadi`, or the same sale twice. Switch to **Upload Receipt** to drop, browse or photograph a JPG/PNG/WEBP receipt (max 10 MB). | Plain-language reading with fixed local rules, a clear **Transaction details** preview, stated assumptions, **confirmation checks** (confirm / needs review / please correct), duplicate detection, currency-mismatch blocking, and nothing saved before you confirm. Receipt mode adds local reading on your device, editable fields with Clear / Check / Missing status, the original receipt text, and the same confirmation step. |
| **Cashbook** | Search, filter (type, category, status, date range, country), add, edit, delete, inspect a pending entry. | Full create / edit / delete over confirmed and pending records, pagination, filters, detail sheet, review modal, duplicate guard on add. |
| **Invoices** | Create an invoice, mark it **Paid**, mark it paid again, mark it unpaid, then delete it. | Unpaid invoices never touch revenue. Paid → exactly **one** linked sales entry in the cashbook. Repeated mark-paid is idempotent. Mark-unpaid reverses the linked entry. Deleting a paid invoice keeps the standalone sale. |
| **Tax Estimator** | Read the estimate and Audit Card; edit the illustrative rule; switch to the US workspace and test the landed-cost planner. | Indonesia and India illustrative turnover estimates with an **Audit Card** (inputs → rule → formula → steps → result, copy & print). US Export mode: landed-cost estimator with saved defaults, live recalculation, warnings and an FDA readiness checklist. |
| **Accountant Portal** | Revoke access, reload the page, restore preview access. | View-only preview: cross-country overview, permission list, revoke/restore switch. No real person can sign in. |
| **Settings** | Rename the business, change health thresholds, edit illustrative tax rules, edit US export defaults, sign out, reset. | Business profile across the workspace, editable Cash Health thresholds, editable (still unverified) illustrative tax values, saved US export defaults, sign-out without data loss, full sample-data reset. |

**Business presets:** Kopi Senja Nusantara (café & retail), Nusantara Bites Co. (packaged foods), Senja Retail Group (multi-outlet retail).

**Smart Entry examples**

- Indonesia: `Sold 15 iced coffees @20k cash` · `beli bahan baku 150 ribu` · `Owner added 500000 to business cash` · `ambil uang usaha 200 ribu untuk kebutuhan pribadi`
- India: `sharma ji paid 3000 rs udhar` · `sold 20 chai cups @40 rs cash` · `paid 1200 rs for packaging pouches` · `owner added 10000 rs to business cash`
- US Export: `ship 50 bags tempeh chips to USA @USD 8 FOB` · `paid 120 dollars for export packaging` · `owner added 500 dollars to business cash` · `owner withdrew 200 dollars for personal use`

These are the same one-tap example chips shown inside Smart Entry; the input also accepts free-form mixes such as `terjual 10 kopi susu 25 ribu`.

**Upload Receipt (reading on your device)**

- Switch the Smart Entry composer to **Upload Receipt**. Drop a receipt into the dropzone, browse files, or use **Take photo** (`capture="environment"` on mobile). Supported formats: **JPG, JPEG, PNG, WEBP**; one image at a time; maximum **10 MB**.
- A local preview shows the image, filename, type and size, with **Replace**, **Camera** and **Remove**. Object URLs are revoked on replace, remove, save and when leaving the screen.
- **Read receipt** loads the reader and English text data on first use (trying backup download sources automatically), then shows three honest stages driven by real progress: *Reading document* → *Understanding your transaction* → *Preparing transaction details*. Reading can be cancelled, and late results from a cancelled or closed run are ignored.
- The review screen shows a thumbnail, merchant, description, type, date, quantity, unit price, total, payment method, currency, line items, **Information status** and the **Original receipt text**. Every field carries a **Clear** (green), **Check** (amber) or **Missing** (red) indicator; the overall status is red while items need correcting, amber while anything needs a check, and green when everything is clear.
- **Edit details** lets you correct every field, including merchant, before returning to the confirmation checks and **Confirm & save**. Duplicate detection, currency-mismatch blocking, classification rules and owner deposit/withdrawal separation are unchanged — only confirmed records affect ledgers and summaries.
- Privacy: the image is processed in this browser and is never uploaded to a server (only the reader engine and language data are downloaded on first use). Images and Base64 are never written to `localStorage`; only the normal transaction fields and a note mentioning how the receipt was read are saved after confirmation.

**Periods:** This month, Last 30 days, Last 90 days, Last 12 months (default) and All time. Available cash and cash runway always use the full confirmed history; revenue, expenses, profit, margin and tax pocket use the selected period.

---

## 3. Navigation, layout & motion

### Responsive navigation

| Screen width | Navigation |
| --- | --- |
| **Desktop ≥ 1025 px** | Full collapsible sidebar with workspace switcher, sections and labels. |
| **Tablet 768–1024 px** | Compact icon rail (82 px) with tooltips and active indicator; the workspace switcher and labels are hidden. |
| **Mobile ≤ 767 px** | Fixed bottom navigation: **Home**, **Smart Entry** (emphasised centre action), **Cashbook** and **More**. The sidebar is hidden. |

- **More** opens an accessible bottom sheet containing **Invoices**, **Tax Estimator**, **Accountant Portal** and **Settings**. It traps focus while open, closes on Escape, backdrop click or item selection, and returns focus to the More button.
- The bottom bar respects `env(safe-area-inset-bottom)` and gives page content enough bottom padding to clear it on every screen.
- While an on-screen keyboard is open (or a field is focused on mobile), the bottom bar slides away and page padding adapts so fields are never crowded.
- Touch targets are 44–48 px or larger; the active section is marked with colour, weight and `aria-current="page"`.

### Spotlight cards

Selected cards (dashboard summary cards, Cash Health, insights, quick actions, Smart Entry composer and its first side card, key estimator cards) respond to a cursor with a soft radial spotlight and a slight lift. The effect uses CSS custom properties updated through one delegated `pointermove` listener throttled with `requestAnimationFrame`. It is disabled on touch-only devices and under reduced motion.

### Scroll reveal & micro-interactions

- Below-the-fold cards fade and rise into view through one shared `IntersectionObserver`, with a subtle stagger between siblings. Each element reveals once and never re-hides.
- Without JavaScript the reveal classes never hide content — cards stay fully visible.
- Small transitions (buttons, rows, cards, sheet, modals, count-up numbers) add polish without slowing down work.
- With `prefers-reduced-motion: reduce`, reveals resolve instantly, spotlight layers are hidden, count-ups snap to final values, 3D scenes render a single static frame, and modal/sheet transitions collapse.

---

## 4. Seeded sample scenario

The sample dataset is generated relative to the day you first open KasMate: **771 transactions** (518 ID + 223 IN + 30 US), **7 invoices**, and **3 pending items**. With default settings, the 12-month view shows:

| Workspace | Ledger | Revenue (12m) | Expenses (12m) | Net profit | Available cash | Tax pocket (illustrative) | Cash health | Pending item |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Indonesia (IDR)** | 518 tx · 3 invoices | Rp 573.968.000 | Rp 419.594.000 | Rp 154.374.000 | Rp 139.874.000 | Rp 362.340 | **Safe** · runway 4.07 mo · margin 26.9% | `TX-ID-0517` owner deposit Rp 2.000.000 |
| **India (INR)** | 223 tx · 2 invoices | ₹18,11,320 | ₹10,00,892 | ₹8,10,428 | ₹9,32,928 | ₹3,073 | **Safe** · runway 11.37 mo · margin 44.7% | `TX-IN-0222` owner deposit ₹10,000 |
| **US Export (USD)** | 30 tx · 2 invoices | $4,640.00 | $1,708.00 | $2,932.00 | $842.00 | $0.00 (landed-cost mode) | **Caution** · runway 2.34 mo · margin 63.2% | `TX-US-0029` refund $40.00 |

- **ID invoices:** INV-ID-001 (overdue, unpaid, Rp 3.000.000), INV-ID-002 (paid, Rp 3.200.000), INV-ID-003 (unpaid, Rp 2.400.000).
- **IN invoices:** IN-INV-001 (paid, ₹6,000), IN-INV-002 (unpaid, ₹2.160).
- **US invoices:** INV-US-001 (paid), INV-US-002 (unpaid).
- **Notifications** are derived live: 3 pending items, 1 overdue invoice, 2 unpaid invoices and 1 illustrative-rule reminder (7 items). Opening one marks it read and routes to the right screen.

All seeded figures change as soon as you confirm, add, edit or delete records — the numbers above describe the untouched sample data.

---

## 5. Rules encoded in the engine

### 5.1 Classification rules

| Transaction type | Revenue? | Expenses? | Cash? | Notes |
| --- | --- | --- | --- | --- |
| Sale / Income | ✅ (taxable if flagged) | — | + amount | Supports quantity × unit price and assumed unit prices. |
| Business expense | — | ✅ | − amount | Never includes personal spending. |
| **Owner deposit** | ❌ | ❌ | + amount | Owner equity only — never revenue, never taxable. |
| **Personal withdrawal** | ❌ | ❌ | − amount | Drawings, not a business expense. |
| **Debt collection / receivable payment** | ❌ (no new revenue) | — | + amount | Reduces receivables. |
| **Credit sale (udhar / outstanding)** | ✅ | — | ❌ | Creates a receivable; cash arrives only when collected. |
| **Refund** | Contra-revenue | — | − amount | Reduces revenue and taxable sales; never treated as an expense. |

Items waiting for confirmation are stored but **excluded from every summary, chart, health metric, tax estimate and invoice total** until confirmed.

### 5.2 Cash Health

- **Cash runway** = available business cash ÷ average monthly business expenses (confirmed expenses over the last 90 days).
- **Net margin** = period net profit ÷ period revenue.
- **Critical** if cash ≤ 0, runway is below the caution floor (default **1.0 month**) or margin is negative.
- **Caution** if runway is below the safe target (default **3.0 months**) or margin is below the safe margin (default **5%**).
- **Safe** otherwise.

All three thresholds are editable in Settings (validation: runway targets > 0, caution ≤ safe target, margin between −100% and 100%).

### 5.3 Tax estimators (illustrative values — unverified)

| Workspace | Illustrative rule | Formula | Default parameters |
| --- | --- | --- | --- |
| Indonesia | MSME Turnover (Illustrative Rule) · Illustrative 1.0 | `max(0, taxable revenue − allowance) × rate` | 0.5% · allowance Rp 500.000.000 |
| India | GST-Style Turnover (Illustrative Rule) · Illustrative 1.0 | `max(0, taxable revenue − threshold) × rate` | 1% · threshold ₹15,00,000 |
| US Export | US Export Readiness Planner · Illustrative 1.0 | Landed cost = goods (FOB) + freight + insurance + (CIF × duty rate entered) + destination costs | $400 goods, $185 freight, $12 insurance, 0% duty, $95 destination costs at Rp 16.000/USD → **$692.00 total / $13.84 per unit / Rp 11.072.000** |

- Taxable revenue = confirmed taxable sales − refunds of taxable sales. Excluded categories (owner deposits, personal withdrawals, debt collections, non-taxable sales, refunds total, expenses) are listed in the UI.
- Rates and thresholds are editable in Settings, and also from the Tax Estimator's **Edit illustrative rule** dialog. Every value is labelled Illustrative / Unverified; the US workspace models **no income or sales tax**.
- The **Audit Card** records the workspace, rule version, period, inputs, formula, step-by-step working and a timestamped audit ID. It can be copied to the clipboard (with a manual-copy fallback modal if clipboard access is blocked) or printed.
- The US planner keeps an FDA readiness checklist (6 items, saved locally) and stored defaults for FX, duty, freight, insurance and destination costs. It validates inputs and always shows the planning-estimate disclaimers.

### 5.4 Invoice → cashbook integration (idempotent)

- Creating, editing or deleting an **unpaid** invoice has zero effect on revenue, cash or tax.
- **Mark paid** posts exactly one confirmed sales entry (`invoiceId` link) dated to the payment date.
- Marking that invoice paid again is a no-op: the UI reports *"Already posted — no duplicate entry was created"*.
- **Mark unpaid** cancels the linked entry (with confirmation) and returns the figures to their previous state; paying again creates one new entry.
- Deleting a **paid** invoice keeps the posted sale as a standalone transaction (the link is cleared).
- Invoice numbers are per country (`INV-ID-004`, `IN-INV-003`, …) and the next number is previewed, never consumed until saved.

### 5.5 Receipt image reading rules (`js/image-processor.js`)

- **Assistive reader, not a replacement for checking.** Tesseract.js reads text from the image on your device. Cleaning and matching rules then find merchant, dates, line items, subtotal/tax/total candidates, currency cues, payment wording and explicit sales/purchase/refund wording. The result is passed through the existing `KM.Parser.parse()` rules, and reading metadata is attached to the in-memory draft. No result is hardcoded and no value is invented when it cannot be read.
- **Reliable loading:** the reader probes each mirror's worker, core and language files before starting, skips unreachable mirrors, retries the next mirror on load failure or timeout, and terminates its worker on cancel, timeout or leaving the screen. Friendly messages replace technical errors.
- **Currency mismatch:** any currency found on the receipt that differs from the active workspace currency (e.g. USD on an Indonesia receipt) creates a **blocking** check. KasMate never converts automatically: the review shows the detected-currency amount, and you must explicitly enter an amount in the workspace currency (or switch workspace) before confirming. Editing unrelated fields does not clear the block.
- **Transaction type is conservative:** the type is only inferred when the receipt contains explicit sales or purchase wording; it stays *Check*. Otherwise the type stays *Other* with a blocking check until you choose one in Edit details. Changing type recomputes category and subcategory.
- **Checks:** no readable text, low reading accuracy (below 50%), several possible totals, currency mismatch, unknown transaction type and duplicate transactions. Low accuracy becomes a non-blocking warning once you have reviewed or edited the draft. Ambiguous dates, inferred totals, missing dates, missing currency cues and unclear payment wording stay amber until the relevant field is edited; after an edit, only fields you actually changed turn green.
- **Runtime-only reading data:** `origin`, `extraction`, `merchant` and the raw receipt text live only on the in-memory draft. Saved transactions contain normal fields plus `sourceText: "Receipt image · <filename>"` and a note recording how the receipt was read — never the image or Base64 data.

---

## 6. Architecture

- **Stack:** HTML5, CSS3, vanilla JavaScript (classic scripts), Tailwind CDN, Chart.js 4.4.7, Three.js r128, Tesseract.js 5.1.1 (lazy-loaded for receipt reading), LocalStorage. No framework, bundler, backend or npm dependency is required at runtime.
- **Why classic scripts:** ES modules do not load reliably from `file://`; every module is an IIFE that attaches to the single global namespace **`window.KasMate`** (`KM`), loaded with `<script defer>` in dependency order (see `index.html`).
- **Single source of truth:** `KM.App.getState()` returns the persisted state object. Views read from it and trigger `KM.App.refreshView()` / `navigate()`; the engine (`js/calculator.js`) derives every summary from stored confirmed records.
- **Styling:** `css/style.css` (sections 1–21) contains the complete design system — tokens, layout, components, views, spotlight & reveal motion, mobile bottom navigation and More sheet, responsive breakpoints, reduced-motion and print rules — and does not depend on Tailwind being reachable. Tailwind is loaded only as a progressive enhancement.
- **Persistence:** `kasmate.v1.state` stores `{ schema, settings, prefs, app, transactions, invoices, accountantAccess, meta }`. Every mutation is validated and saved; `settings.taxRules` overrides the base illustrative rules. Receipt files, previews and Base64 payloads are never persisted.

### File map

```
index.html              Welcome screen + app shell + script order
README.md               This document
css/
  style.css             Complete design system, spotlight/reveal motion, mobile nav, responsive & reduced-motion rules, print
js/
  icons.js              Inline SVG icon set (no icon library)
  country-rules.js      Country config, illustrative base tax rules, US export defaults & FDA checklist
  data.js               Sample dataset & default state (date-relative to first run)
  storage.js            LocalStorage load / validate / backup / save / reset
  calculator.js         Engine: formatting, summaries, Cash Health, tax & landed cost, chart series, notifications
  transactions.js       Transaction CRUD, classification rules, duplicate protection, IDs
  parser.js             Smart Entry local rules parser (offline pattern rules + adapter seam)
  image-processor.js    Receipt image validation, Tesseract.js loading with mirror fallback, text normalisation → parser draft
  invoices.js           Invoice CRUD, statuses, stats, idempotent cashbook posting
  animations.js         Motion helpers: count-up, entrance, shared reveal observer with stagger, rAF spotlight, reduced-motion switch
  charts.js             Chart.js wrapper + dependency-free fallback chart
  three-scene.js        3D welcome hero + Cash Health indicator, visibility pause, disposal, fallbacks
  ui.js                 Toasts, accessible modals (focus trap, Escape), confirm dialog, flags, badges
  views-dashboard.js    Dashboard view
  views-smart-entry.js  Smart Entry: describe or upload receipt → read → review → confirmation → success
  views-cashbook.js     Cashbook: filters, pagination, CRUD, detail, review
  views-tax.js          Tax Estimator, Audit Card, illustrative rule editor, US export planner, FDA checklist
  views-invoices.js     Invoices list, create modal, detail sheet, mark paid/unpaid, delete
  views-misc.js         Accountant Portal (view-only preview) + Settings
  app.js                Shell: boot, welcome, routing, sidebar, topbar, bottom nav, More sheet, keyboard handling, country switch
```

### Useful globals for exploration (DevTools console)

```js
KasMate.App.getState()                                  // persisted state
KasMate.getSummary(KasMate.App.getState(), 'ID', '12m') // full derived summary
KasMate.estimateTax(KasMate.App.getState(), 'ID', '12m')// estimate + audit data
KasMate.getNotifications(KasMate.App.getState())        // live notifications
KasMate.App.navigate('tax')                             // route to a view
KasMate.App.openMoreSheet()                             // preview the mobile More sheet
KasMate.ImageProcessor.analyzeText(ocrText, { country: 'ID' }) // receipt-text analysis
```

---

## 7. Resilience, responsiveness & accessibility

- **Responsive layouts:** checked at 1440, 1280, 1024, 768, 430, 390, 375 and 360 px. Desktop keeps the collapsible sidebar; 768–1024 px uses a compact icon rail; ≤767 px uses the fixed bottom bar and More sheet. Summary grids step 4 → 2 → 1 columns; on phones (≤640 px) data tables become labelled cards, modals go full-width with single-column forms, and the welcome screen collapses to a single column with a compact hero. Wide tables sit in keyboard-focusable scroll regions on tablet widths (`tabindex="0"`, `role="region"`).
- **Reduced motion:** with `prefers-reduced-motion: reduce`, CSS keyframes/transitions collapse, JS count-ups resolve instantly, modals close without delay, scroll reveals are immediately visible, spotlight layers are hidden, and both 3D scenes render a single static frame with no animation loop. Smart Entry, invoices and all other flows still work.
- **3D lifecycle:** the hero pauses when the tab is hidden and resumes on return; it is disposed when entering the workspace or signing out, and `dispose()` releases geometries, materials, textures, render targets, the renderer and the WebGL context. The dashboard health indicator follows the same pause/reduced-motion rules.
- **Graceful fallbacks:**
  - WebGL or Three.js unavailable → static CSS/SVG hero sculpture and CSS Cash Health orb.
  - Chart.js unavailable → simplified CSS bar chart (still toggles Monthly 6 columns / Weekly 8 columns).
  - Tailwind / Google Fonts unavailable → local stylesheet and system font stack.
  - Receipt reader download fails → the next mirror is tried automatically (jsDelivr → jsDelivr data → unpkg → unpkg data); if all fail, Upload Receipt keeps the preview and shows a clear retry message (text entry is unaffected). Cancelling or leaving the screen terminates the worker and revokes the preview URL.
  - All CDNs blocked → the complete app (including text-mode Smart Entry) still boots, calculates, persists and navigates.
- **Accessibility:** semantic landmarks (`aside`, `header`, `main`, `nav`), labelled icon buttons, `aria-current` navigation, `aria-pressed` toggles, `role="dialog" aria-modal="true"` modals and the More sheet with focus trap + Escape, visible `:focus-visible` rings, `aria-live` toasts, text labels alongside colours, touch-sized controls on phones, and print styles for the Audit Card. Smart Entry's mode switch uses `role="tablist"`/`tab`/`tabpanel` with arrow/Home/End keyboard support, the reading progress bar exposes `role="progressbar"` with live status text, and upload errors use `role="alert"`.
- **Storage safety:** schema validation on load, corrupted-state backup, safe fallback to the sample dataset, and no uncaught errors when storage contains invalid JSON. Receipt images are never stored — not in state, LocalStorage, or saved transactions.

---

## 8. Transparency & limitations

- **No external AI model.** Smart Entry's text mode is a plain pattern-based parser with fixed rules. Receipt mode adds on-device reading with Tesseract.js 5.1.1 (English language data) and cleaning/matching rules — there is no cloud OCR, external AI model, speech or image upload. The `adapters` seam in `js/parser.js` shows where another reading provider could plug in while keeping the confirmation step; `js/image-processor.js` implements the image → parser adapter.
- **Receipt reading is assistive, not perfect.** Tesseract.js can misread amounts, dates, merchant names, line items or payment wording, especially on blurry photos, handwritten receipts, thermal paper, skewed shots or non-English/Indonesian receipts. Read values are never auto-saved: ambiguous or missing fields stay amber/red, blocking checks prevent confirmation until resolved, every field is editable, and the original receipt text is shown for comparison. First use needs internet access to fetch the reader and language data from a public mirror; those mirrors are not part of this repository.
- **No real authentication.** There are no accounts, passwords, sessions or permissions. The Accountant Portal is a local status switch — no accountant can sign in, no invitation or email is sent, and revoking access only hides the overview in this browser.
- **No verified tax or legal logic.** All rates, thresholds, allowances and disclaimers are illustrative values that can be edited in Settings. They are not verified against current law and must not be used for filing. The Audit Card is a transparency view, not an audit opinion.
- **US mode is a planning aid.** It estimates landed cost from your inputs; it does not validate HS/HTS codes, fetch tariff rates or FX, or submit anything to customs or the FDA. The FDA checklist is a local to-do list.
- **Local-only data.** Everything lives in this browser's `localStorage`. There is no server, sync, user account or backup; clearing site data erases your changes. Copy/print of the Audit Card is the only "export". Receipt images are processed in memory only and are not stored — only the confirmed transaction's normal fields, a source label and a reading note are kept.
- **Not a system of record.** No double-entry ledger, bank feeds, reconciliation, partial payments, invoice PDF/email delivery, stored receipt attachments, multi-user collaboration or real-time FX. The three country ledgers are deliberately separate and never converted or mixed (the US planner shows an indicative IDR equivalent at your entered FX rate).
- **Browser & network scope.** Tailwind CDN, Google Fonts and first-use receipt reading need internet; offline rendering uses local fallbacks and text-mode Smart Entry works offline. Verified in Chromium on desktop and mobile emulation; other modern evergreen browsers and physical devices are expected to work but were not tested.

---

## 9. QA summary

Checks executed on the current build using Playwright-driven Chromium (headless, loading the real `index.html` via `file://`) plus `node --check`:

| Suite | What it covered | Result |
| --- | --- | --- |
| Responsive navigation, motion & accessibility | Bottom nav at 360/375/390/430 px across all 7 views (overflow, fixed position, safe padding, active indicator, touch targets), More sheet (open/focus trap/Escape/close/route), keyboard hide behaviour (focus/blur), tablet rail at 768/1024 px, desktop sidebar + collapse at 1280 px, tablet/desktop overflow across all views, spotlight pointer tracking and touch opt-out, reveal binding and scroll reveal, reduced-motion behaviour, console/page errors | 56 / 56 pass |
| Receipt flow end-to-end (`flow-test.js`) | Upload drawn receipt → real Tesseract.js reading → review → Edit details → confirm → exactly one saved transaction (reading accuracy 93%) | Pass, no page errors |
| Receipt edge cases (`edge-test.js`) | Invalid file type, corrupt image, valid image after errors, cancel during reading, retry after cancel, start over, replace, blank image with manual completion | Pass, no console/page errors |
| Reader download failure & fallback (`cdn-test.js`) | All reader CDNs blocked → clear error + preview kept → retry succeeds; primary CDN blocked → backup succeeds | Pass |
| Reader mirror resilience (`mirror-test.js`) | 4 scenarios: data host blocked, two hosts blocked, alternate hosts blocked, all hosts blocked (clear error, no hang) | 4 / 4 pass; 92% reading accuracy when a mirror works, 0 page errors |
| Business rules checks (`rules-test.js`) | Owner deposit/withdrawal excluded from revenue, expenses and tax; pending items excluded until confirmed; confirmed taxable sale enters tax base; mismatched currency blocks; arithmetic mismatch blocks; duplicate blocks | 10 / 10 pass |
| JavaScript syntax | `node --check` on modified scripts | Pass |

Not verified in this pass: Safari, Firefox, physical mobile devices, real screen-reader software, and live CDN availability beyond the mirror simulations above.

---

*KasMate — Finance, simplified.*
