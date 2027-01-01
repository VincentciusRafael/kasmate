/* KasMate — Smart Draft client: asks /api/parse for an AI reading, then re-checks every
 * number, currency, duplicate and tax flag with the existing deterministic engine.
 * AI never saves anything; the user still confirms in the review screen. */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  const AI_TYPES = ['sale', 'expense', 'owner_deposit', 'owner_draw', 'receivable_payment', 'refund', 'non_transaction'];
  const AI_TO_LOCAL = {
    sale: 'income', expense: 'expense', owner_deposit: 'owner_deposit', owner_draw: 'owner_withdrawal',
    receivable_payment: 'debt_payment', refund: 'refund', non_transaction: 'other'
  };
  const REQUEST_TIMEOUT_MS = 14000;

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function titleFirst(s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function isRecord(v) { return typeof v === 'object' && v !== null && !Array.isArray(v); }
  function isNumOrNull(v) { return v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0); }
  function isStrOrNull(v) { return v === null || typeof v === 'string'; }

  /** Defensive client-side check of the /api/parse response. Returns null on anything unexpected. */
  function readResponse(payload) {
    if (!isRecord(payload)) return null;
    if (payload.ok !== true) return null;
    const d = payload.draft;
    if (!isRecord(d)) return null;
    if (typeof d.type !== 'string' || !AI_TYPES.includes(d.type)) return null;
    if (typeof d.item !== 'string' || typeof d.category !== 'string') return null;
    if (typeof d.taxable !== 'boolean' || typeof d.needs_confirmation !== 'boolean') return null;
    if (typeof d.confidence !== 'number' || d.confidence < 0 || d.confidence > 1) return null;
    if (!isNumOrNull(d.quantity) || !isNumOrNull(d.unit_price) || !isNumOrNull(d.total_amount)) return null;
    if (!isStrOrNull(d.payment_method) || !isStrOrNull(d.customer_or_vendor)) return null;
    if (typeof d.confirmation_reason !== 'string') return null;
    return {
      draft: d,
      model: typeof payload.model === 'string' ? payload.model : ''
    };
  }

  function aiTypeToLocal(type) { return AI_TO_LOCAL[type] || 'other'; }

  /** Calls the serverless proxy. Never throws; resolves { ok:false } for offline, timeout or bad output. */
  async function requestAi(text, ctx) {
    const c = KM.getCountry(ctx.country);
    if (typeof fetch !== 'function' || !/^https?:$/.test(window.location.protocol)) return { ok: false };
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (controller) controller.abort(); }, REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch('/api/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          text: String(text || '').slice(0, 4000),
          workspace: c.code === 'US' ? 'US_EXPORT' : c.code,
          currency: c.currency,
          source: ctx.source === 'ocr' ? 'ocr' : 'text',
          lang: KM.I18n && KM.I18n.getLang ? KM.I18n.getLang() : 'en'
        })
      });
      if (!res.ok) return { ok: false };
      const parsed = readResponse(await res.json());
      return parsed ? { ok: true, draft: parsed.draft, model: parsed.model } : { ok: false };
    } catch (_) {
      return { ok: false };
    } finally {
      clearTimeout(timer);
    }
  }

  function computeImpact(d) {
    const t = Number(d.total) || 0;
    const imp = { cash: 0, revenue: 0, expenses: 0, taxableSales: 0, receivables: 0 };
    if (d.type === 'income') { imp.cash = d.paymentMethod === 'credit' ? 0 : t; imp.revenue = t; imp.taxableSales = d.taxable ? t : 0; if (d.paymentMethod === 'credit') imp.receivables = t; }
    else if (d.type === 'expense') { imp.cash = -t; imp.expenses = t; }
    else if (d.type === 'owner_deposit') imp.cash = t;
    else if (d.type === 'owner_withdrawal') imp.cash = -t;
    else if (d.type === 'debt_payment') { imp.cash = t; imp.receivables = -t; }
    else if (d.type === 'refund') { imp.cash = -t; imp.revenue = -t; imp.taxableSales = d.taxable ? -t : 0; }
    return imp;
  }

  function suggestionFor(d) {
    const pm = KM.PAYMENT_METHODS[d.paymentMethod] ? KM.PAYMENT_METHODS[d.paymentMethod].label : d.paymentMethod;
    switch (d.type) {
      case 'income': return `Record as Sales · ${d.taxable ? 'taxable' : 'non-taxable'} · ${pm}`;
      case 'expense': return `Record as Business Expense · ${d.subcategory || 'Other'} · outside taxable sales`;
      case 'owner_deposit': return 'Record as Owner Deposit (equity) · not revenue · excluded from taxable sales';
      case 'owner_withdrawal': return 'Record as Personal Withdrawal · not a business expense · excluded from taxable sales';
      case 'debt_payment': return d.appliedCredit ? `Apply to open credit sale ${d.appliedCredit.id} (${KM.DateUtil.format(d.appliedCredit.date)}) · not revenue` : 'Link to an open credit sale · not revenue';
      case 'refund': return `Record as Refund · reduces revenue and cash · ${d.taxable ? 'reduces taxable sales' : 'non-taxable'}`;
      default: return 'Choose the correct transaction type in Edit before saving';
    }
  }

  function guessExpenseSubcategory(text) {
    const s = String(text || '').toLowerCase();
    const map = KM.EXPENSE_SUBCATEGORIES || {};
    for (const sub of Object.keys(map)) {
      if (sub === 'Other') continue;
      if (map[sub].some((k) => s.includes(k))) return sub;
    }
    return 'Other';
  }

  /**
   * Converts a validated AI reading into the same draft shape the local engine produces,
   * then re-applies every guardrail: arithmetic, currency isolation, receivables linking,
   * duplicate detection and tax flags. `base` is the deterministic local draft of the same input.
   */
  function buildTextDraft(ai, base, ctx) {
    const country = KM.COUNTRIES[ctx.country] ? ctx.country : 'ID';
    const c = KM.getCountry(country);
    const state = ctx.state || null;
    const raw = String(ctx.raw || '').trim();
    const type = aiTypeToLocal(ai.type);
    const d = {
      rawInput: raw, parser: 'Smart Draft', parserVersion: '1.0.0', adapter: 'gemini',
      aiUsed: true, aiModel: ctx.model || '', aiConfidence: ai.confidence,
      country, currency: c.currency, date: KM.DateUtil.today(),
      type, category: KM.CATEGORY_BY_TYPE[type] || 'Other Transactions', description: '', item: '',
      quantity: null, unit: null, unitPrice: null, total: null, paymentMethod: c.defaultPayment, paymentMethodAssumed: false,
      taxable: false, customer: null, relatedTransactionId: null, appliedCredit: null, incoterm: null, subcategory: null,
      needsConfirmation: true, confirmationReasons: [], blockingIssues: [], assumptions: [], issues: [], missing: [],
      currencyMismatch: false, duplicateOf: null, canConfirm: false, impact: null
    };

    const addReason = (code, title, message, blocking) => {
      if (d.confirmationReasons.some((r) => r.code === code)) return;
      d.confirmationReasons.push({ code, title, message, blocking: Boolean(blocking) });
      if (blocking && !d.blockingIssues.some((b) => b.message === message)) d.blockingIssues.push({ field: code, message });
    };
    const addAssumption = (msg) => { if (!d.assumptions.includes(msg)) d.assumptions.push(msg); };
    const addIssue = (field, message) => { d.issues.push({ field, message, severity: 'error' }); };

    /* Currency isolation: explicit foreign-currency wording in the note still blocks. */
    if (base && base.currencyMismatch) {
      d.currencyMismatch = true;
      d.currency = base.currency;
      addReason('currency_mismatch', 'Currency does not match', `The amount looks like ${d.currency}, but the active ${c.name} workspace uses ${c.currency}. KasMate never converts or mixes currencies automatically. Switch the workspace or enter the amount in ${c.currency}.`, true);
      addIssue('currency', `The amount is in ${d.currency}; the active workspace currency is ${c.currency}.`);
    }

    /* ---- Arithmetic is always recalculated here, never trusted from the note ---- */
    let qty = ai.quantity !== null && ai.quantity > 0 ? ai.quantity : null;
    let unitPrice = ai.unit_price !== null && ai.unit_price > 0 ? ai.unit_price : null;
    const stated = ai.total_amount !== null ? round2(ai.total_amount) : null;
    let total = null;
    d.item = ai.item || '';
    d.unit = base && base.quantity !== null && base.type === type ? base.unit : null;

    if (type === 'income' || type === 'expense') {
      if (qty !== null && unitPrice !== null) {
        const computed = round2(qty * unitPrice);
        if (stated !== null && Math.abs(stated - computed) > 0.01) {
          total = stated;
          addReason('price_mismatch', 'Total does not match quantity × unit price', `The stated total (${KM.Format.money(stated, country)}) differs from ${qty} × ${KM.Format.money(unitPrice, country)} = ${KM.Format.money(computed, country)}. Edit the values before saving.`, true);
          addIssue('total', 'Stated total does not match quantity × unit price.');
        } else {
          total = computed;
        }
      } else if (stated !== null) {
        total = stated;
        if (qty !== null && unitPrice === null) {
          unitPrice = round2(total / qty);
          addAssumption('Unit price was worked out from total ÷ quantity.');
        }
      } else if (unitPrice !== null) {
        addReason('missing_quantity', 'Quantity is missing', `A unit price of ${KM.Format.money(unitPrice, country)} was found, but no quantity. Add a quantity so the total can be worked out.`, true);
        addIssue('quantity', 'Quantity is missing.');
      } else {
        addReason('missing_price', 'Price or total is missing', 'No price or total amount was found. Use Edit details to add the amount before saving.', true);
        addIssue('total', 'No price or total amount was found.');
      }
      if (type === 'income' && qty === null && total !== null) {
        addReason('missing_quantity_info', 'Quantity not stated', 'A total was found without a quantity or unit price. Confirm that the total is correct, or edit to add the quantity breakdown.', false);
      }
    } else if (type === 'other') {
      total = stated !== null ? stated : (qty !== null && unitPrice !== null ? round2(qty * unitPrice) : null);
      addReason('unknown_type', 'Transaction type could not be determined', 'KasMate could not tell whether this is a sale, expense, owner movement or debt collection. Edit and choose the transaction type before saving.', true);
      addIssue('type', 'Transaction type could not be identified.');
    } else {
      total = stated !== null ? stated : (qty !== null && unitPrice !== null ? round2(qty * unitPrice) : null);
      if (total === null) {
        addReason('missing_amount', 'Amount is missing', 'No amount was found in the description. Use Edit details to add the amount before saving.', true);
        addIssue('total', 'No amount was found.');
      }
    }
    if (total !== null && total <= 0) total = null;
    d.quantity = qty; d.unitPrice = unitPrice; d.total = total;

    /* ---- Payment method ---- */
    let paymentMethod = ai.payment_method && KM.PAYMENT_METHODS[ai.payment_method] ? ai.payment_method : null;
    if (!paymentMethod) {
      d.paymentMethodAssumed = true;
      paymentMethod = (type === 'owner_deposit' || type === 'owner_withdrawal') ? 'bank_transfer' : c.defaultPayment;
      addAssumption(`Payment method was not stated — ${KM.PAYMENT_METHODS[paymentMethod].label} assumed. Edit if needed.`);
    }
    if (type !== 'income' && paymentMethod === 'credit') {
      paymentMethod = c.defaultPayment;
      d.paymentMethodAssumed = true;
      addAssumption(`“Credit” only applies to sales — ${KM.PAYMENT_METHODS[paymentMethod].label} assumed.`);
    }
    d.paymentMethod = paymentMethod;

    /* ---- Type-specific meaning ---- */
    const item = d.item;
    if (type === 'income') {
      const upper = country === 'US';
      const qtyLabel = qty !== null ? `${+qty.toFixed(2)}${d.unit ? ' ' + d.unit : ''} ` : '';
      d.description = titleFirst((upper ? `Export sale — ${qtyLabel}${item}` : (qty !== null ? `Sold ${qtyLabel}${item}` : `Sale — ${item}`)).replace(/\s+/g, ' ').trim());
      d.subcategory = upper ? 'Export sales' : (paymentMethod === 'credit' ? 'Wholesale' : 'Retail sales');
      d.taxable = country === 'US' ? false : true;
      if (country !== 'US' && ai.taxable === false) d.taxable = false;
      if (country === 'US') addAssumption('US export sales are not included in any tax estimate — tax is not modelled in US Export mode.');
      else if (!d.taxable) addAssumption('Marked non-taxable from the wording of your note — edit if this sale is taxable.');
      else addAssumption('Marked taxable under the current tax setting — edit if this sale is exempt.');
      if (paymentMethod === 'credit') {
        addReason('credit_sale', 'Credit sale — revenue now, cash later', 'This sale increases revenue and customer receivables, but not available business cash until it is collected. Track the repayment as a Customer Debt transaction.', false);
        if (ai.customer_or_vendor) d.customer = ai.customer_or_vendor;
      }
    } else if (type === 'expense') {
      d.description = titleFirst(item || 'Business expense');
      d.subcategory = guessExpenseSubcategory(`${item} ${ai.category || ''}`);
      d.taxable = false;
    } else if (type === 'owner_deposit') {
      d.description = 'Owner deposit — business cash';
      d.customer = 'Owner';
      addReason('owner_deposit', 'Owner deposit — equity, not revenue', 'Money added by the owner increases business cash and owner equity. It is never sales revenue or taxable sales. Confirm to record it as an Owner Deposit.', false);
    } else if (type === 'owner_withdrawal') {
      d.description = 'Owner withdrawal — personal use';
      d.customer = 'Owner';
      addReason('owner_withdrawal', 'Personal withdrawal — not a business expense', 'Money taken from the business for personal use reduces business cash and owner equity. It is not a business expense and never taxable sales.', false);
    } else if (type === 'refund') {
      d.description = `Refund — ${item || 'customer refund'}`;
      d.subcategory = 'Refund';
      d.taxable = country === 'US' ? false : ai.taxable !== false;
      addReason('refund', 'Refund — reduces revenue, not an expense', `Confirm this refund${total !== null ? ' of ' + KM.Format.money(total, country) : ''}. It reduces revenue and cash. ${country === 'US' ? 'US income tax is not modelled in this workspace.' : 'Taxable refunds also reduce taxable revenue.'}`, false);
    } else if (type === 'debt_payment') {
      const customer = ai.customer_or_vendor || null;
      const open = KM.Parser.helpers.openCreditSales(state, country, customer || '');
      d.customer = customer;
      d.subcategory = 'Receivable collection';
      if (!customer) {
        addReason('debt_no_customer', 'Customer name missing', 'A debt repayment must be linked to a customer with an open credit sale. Use Edit details to add the customer, or change the type if this is actually a new sale.', true);
        addIssue('customer', 'Customer name could not be identified.');
      } else if (!open.length) {
        addReason('debt_no_open_credit', 'No open credit sale found', `No unpaid credit sale was found for ${customer}. A customer debt repayment can only be recorded against an open credit sale; it must never be treated as new revenue.`, true);
        addIssue('relatedTransactionId', `No open credit sale found for ${customer}.`);
      } else {
        const target = open.find((o) => total !== null && total <= o.outstanding + 0.005) || open[0];
        d.relatedTransactionId = target.tx.id;
        d.appliedCredit = { id: target.tx.id, description: target.tx.description, date: target.tx.date, total: target.tx.total, outstanding: target.outstanding };
        if (total !== null && total > target.outstanding + 0.005) {
          addReason('debt_exceeds_outstanding', 'Amount exceeds outstanding balance', `${customer}'s open credit sale has ${KM.Format.money(target.outstanding, country)} outstanding, but the note says ${KM.Format.money(total, country)}. Edit the amount or check whether the excess is a new sale.`, true);
          addIssue('total', `Amount exceeds ${customer}'s open balance.`);
        }
        addReason('debt_payment', 'Customer debt repayment — not new revenue', `This collects an open receivable from ${customer} (${KM.Format.money(target.outstanding, country)} outstanding from ${target.tx.description}). It increases cash and reduces the receivable, but adds nothing to revenue or taxable sales.`, false);
      }
      d.description = `${/udhar|udhaar|udhaari|udhari/i.test(raw) ? 'Udhar repayment' : 'Customer debt repayment'} — ${customer || 'customer'}`;
    } else {
      d.description = titleFirst(item || raw.slice(0, 80));
      d.subcategory = 'Unclassified';
    }
    d.taxable = (type === 'income' || type === 'refund') ? Boolean(d.taxable) : false;

    /* ---- Smart Draft confidence flags (plain business wording) ---- */
    if (ai.needs_confirmation) {
      addReason('ai_check', 'Please double-check this draft', ai.confirmation_reason || 'Some details in your note were unclear. Check the draft before saving it to your cashbook.', false);
    } else if (ai.confidence < 0.6) {
      addReason('ai_unclear', 'Some details may be unclear', 'The note was read with low confidence. Check the item, amount and payment method against what really happened.', false);
    }

    /* ---- Duplicate guardrail ---- */
    if (type !== 'other' && total !== null && total > 0 && !d.confirmationReasons.some((r) => r.code === 'price_mismatch')) {
      const dup = state ? KM.Transactions.findDuplicate(state, { country, type, date: d.date, description: d.description, total, quantity: qty, unitPrice, paymentMethod }) : null;
      if (dup) {
        d.duplicateOf = dup.id;
        addReason('duplicate', 'Possible duplicate transaction', `This looks identical to ${dup.id} (${dup.description}, ${KM.Format.money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Edit the date or description if this is a separate transaction.`, true);
        addIssue('duplicate', `Possible duplicate of ${dup.id}.`);
      }
    }

    const seenMissing = new Set();
    if (type === 'income') { if (qty === null) seenMissing.add('quantity'); if (unitPrice === null) seenMissing.add('unitPrice'); }
    if (total === null) seenMissing.add('total');
    if (type === 'debt_payment' && !d.relatedTransactionId) seenMissing.add('relatedCreditSale');
    if (type === 'other') seenMissing.add('type');
    d.missing = Array.from(seenMissing);
    d.impact = computeImpact(d);
    d.suggestion = suggestionFor(d);
    d.needsConfirmation = d.confirmationReasons.length > 0 || d.blockingIssues.length > 0;
    d.canConfirm = !d.blockingIssues.length && total !== null && total > 0 && type !== 'other';
    return d;
  }

  /**
   * Receipt drafts keep their on-device reading (totals, line items, field statuses).
   * Smart Draft only fills the meaning: type, plain description, category and customer.
   */
  function enrichOcrDraft(draft, ai, ctx) {
    const country = KM.COUNTRIES[ctx.country] ? ctx.country : 'ID';
    const mapped = aiTypeToLocal(ai.type);
    const item = ai.item || '';
    // shortcut: Smart Draft only fills the type when on-device reading left it unclear; richer OCR merging can come later.
    if (mapped !== 'other' && draft.type === 'other') {
      draft.type = mapped;
      draft.category = KM.CATEGORY_BY_TYPE[mapped] || draft.category;
      draft.taxable = (mapped === 'income' || mapped === 'refund') ? (country !== 'US' && ai.taxable !== false) : false;
      if (mapped === 'income') {
        draft.description = `Sold ${item || draft.item || 'items'}`.replace(/\s+/g, ' ').trim();
        draft.subcategory = country === 'US' ? 'Export sales' : 'Retail sales';
      } else if (mapped === 'expense') {
        draft.description = titleFirst(item || draft.description || 'Receipt expense');
        draft.subcategory = guessExpenseSubcategory(`${item} ${draft.item || ''}`);
      } else if (mapped === 'refund') {
        draft.description = `Refund — ${item || draft.item || 'receipt'}`;
        draft.subcategory = 'Refund';
      } else if (mapped === 'owner_deposit') {
        draft.description = 'Owner deposit — business cash';
        draft.customer = 'Owner';
      } else if (mapped === 'owner_withdrawal') {
        draft.description = 'Owner withdrawal — personal use';
        draft.customer = 'Owner';
      } else if (mapped === 'debt_payment') {
        draft.description = `Customer debt repayment — ${ai.customer_or_vendor || 'customer'}`;
        draft.subcategory = 'Receivable collection';
      }
      draft.confirmationReasons = draft.confirmationReasons.filter((r) => r.code !== 'unknown_type');
      draft.blockingIssues = draft.blockingIssues.filter((b) => b.field !== 'type');
      draft.missing = draft.missing.filter((m) => m !== 'type');
      draft.confirmationReasons.push({ code: 'ai_type', title: `Suggested type: ${KM.UI.typeLabel(mapped)}`, message: 'KasMate Smart Draft read the receipt items and suggested this transaction type. Check it matches what really happened.', blocking: false });
      if (draft.extraction && draft.extraction.fields) draft.extraction.fields.type = 'ok';
    }
    if (ai.needs_confirmation && ai.confirmation_reason) {
      draft.confirmationReasons.push({ code: 'ai_check', title: 'Please double-check this draft', message: ai.confirmation_reason, blocking: false });
    }
    draft.aiUsed = true;
    draft.aiModel = ctx.model || '';
    draft.impact = computeImpact(draft);
    draft.suggestion = suggestionFor(draft);
    draft.needsConfirmation = draft.confirmationReasons.length > 0 || draft.blockingIssues.length > 0;
    draft.canConfirm = !draft.blockingIssues.length && draft.total !== null && draft.total > 0 && draft.type !== 'other';
    return draft;
  }

  KM.AIParser = { requestAi, buildTextDraft, enrichOcrDraft, readResponse, REQUEST_TIMEOUT_MS };
})();
