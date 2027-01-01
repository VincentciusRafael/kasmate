/* KasMate — Smart Entry: conversational input → structured preview → safety confirmation → cashbook */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  KM.Views = KM.Views || {};

  function esc(s) { return KM.UI.esc(s); }
  function money(v, country) { return KM.Format.money(v, country); }
  function signed(v, country) { return KM.Format.signedMoney(v, country); }
  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  function placeholderFor(country) {
    if (country === 'IN') return 'e.g. Sharma ji paid 3000 rs udhar';
    if (country === 'US') return 'e.g. ship 50 bags tempeh chips to USA @USD 8 FOB';
    return 'e.g. Sold 15 iced coffees @20k cash';
  }

  function impactTone(key, v) {
    if (!v) return 'zero';
    if (key === 'expenses') return v > 0 ? 'amber' : 'emerald';
    if (key === 'receivables') return v > 0 ? 'blue' : 'emerald';
    return v > 0 ? 'emerald' : 'rose';
  }

  function impactChipsHtml(impact, country, foreignCode) {
    const rows = [
      ['cash', 'Cash', impact.cash],
      ['revenue', 'Revenue', impact.revenue],
      ['expenses', 'Expenses', impact.expenses],
      ['taxableSales', 'Taxable sales', impact.taxableSales],
      ['receivables', 'Receivables', impact.receivables]
    ];
    return rows.map(([key, label, v]) => {
      let text = 'No change';
      if (v) {
        if (foreignCode) {
          text = `${v > 0 ? '+' : '−'}${amountWithCurrency(Math.abs(v), foreignCode)}`;
        } else {
          text = signed(v, country);
        }
      }
      return `<div class="impact-chip tone-${impactTone(key, v)}">
      <small>${esc(label)}</small><strong class="num">${text}</strong>
    </div>`;
    }).join('');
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

  function amountWithCurrency(v, code) {
    const n = Number(v) || 0;
    const c = String(code || 'IDR').toUpperCase();
    const locale = c === 'IDR' ? 'id-ID' : c === 'INR' ? 'en-IN' : 'en-US';
    let formatted;
    try { formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n); }
    catch (_) { formatted = String(n); }
    return `${c} ${formatted}`;
  }

  /* Status of an image-extraction field: green (ok), amber (verify) or red (missing). */
  function imageFieldStatus(d, field) {
    const ext = d.extraction || {};
    if (d.fieldStatus && d.fieldStatus[field]) return d.fieldStatus[field];
    const initial = (ext.fields && ext.fields[field]) || 'verify';
    if (!d.edited) return initial;
    if (field === 'type') return d.type === 'other' ? 'missing' : 'ok';
    if (field === 'total') return d.total !== null && d.total !== undefined && d.total > 0 ? 'ok' : 'missing';
    if (field === 'merchant') return d.merchant ? 'ok' : 'missing';
    if (field === 'date') return d.date ? 'ok' : 'missing';
    if (field === 'description') return d.description && d.description.trim().length >= 3 ? 'ok' : 'missing';
    if (field === 'payment') return d.paymentMethod ? 'ok' : 'missing';
    if (field === 'currency') return 'ok';
    if (field === 'quantity') return d.quantity !== null && d.quantity !== undefined ? 'ok' : initial;
    if (field === 'unitPrice') {
      const multiItems = d.receiptItems && d.receiptItems.length > 1 && d.quantity !== null;
      return (d.unitPrice !== null && d.unitPrice !== undefined) || multiItems ? 'ok' : initial;
    }
    if (field === 'items') return initial === 'ok' ? 'ok' : (d.description ? 'verify' : 'missing');
    if (field === 'subtotal' || field === 'tax' || field === 'discount') return initial;
    return initial;
  }

  const IMAGE_STATUS_META = {
    ok: { label: 'Clear', icon: 'check-circle' },
    verify: { label: 'Check', icon: 'alert-triangle' },
    missing: { label: 'Missing', icon: 'alert-circle' }
  };
  const EXTRACTION_FIELDS = ['merchant', 'description', 'type', 'date', 'quantity', 'unitPrice', 'total', 'payment', 'currency', 'items'];
  const OPTIONAL_EXTRACTION_FIELDS = ['subtotal', 'tax', 'discount'];

  function activeExtractionFields(d) {
    return EXTRACTION_FIELDS.concat(OPTIONAL_EXTRACTION_FIELDS.filter((f) => {
      const s = imageFieldStatus(d, f);
      return s && s !== 'n/a';
    }));
  }

  function extractionCounts(d) {
    const counts = { ok: 0, verify: 0, missing: 0 };
    activeExtractionFields(d).forEach((f) => {
      const s = imageFieldStatus(d, f);
      if (s === 'ok') counts.ok += 1;
      else if (s === 'missing') counts.missing += 1;
      else counts.verify += 1;
    });
    return counts;
  }

  function overallExtraction(d) {
    if (d.blockingIssues && d.blockingIssues.length) return { tone: 'rose', label: 'Please review and correct', icon: 'alert-triangle' };
    const statuses = activeExtractionFields(d).map((f) => imageFieldStatus(d, f));
    if (statuses.some((s) => s === 'missing' || s === 'verify')) return { tone: 'amber', label: 'Check a few details', icon: 'info' };
    return { tone: 'emerald', label: 'Read successfully', icon: 'check-circle' };
  }

  /* Map Tesseract.js worker status events into one honest, real-progress bar. */
  function mapOcrProgress(m) {
    const status = String((m && m.status) || '').toLowerCase();
    const p = Math.max(0, Math.min(1, Number(m && m.progress) || 0));
    if (status === 'kas-mirror') return { label: 'Trying a backup download source…', progress: 0.04 };
    if (status.indexOf('loading tesseract core') === 0) return { label: 'Getting the reader ready…', progress: 0.04 + p * 0.10 };
    if (status === 'initializing tesseract') return { label: 'Starting the reader…', progress: 0.14 + p * 0.04 };
    if (status.indexOf('loading language traineddata') === 0) return { label: 'Loading English text data…', progress: 0.18 + p * 0.24 };
    if (status === 'initializing api') return { label: 'Preparing to read your receipt…', progress: 0.42 + p * 0.06 };
    if (status === 'recognizing text') return { label: 'Reading text from the image…', progress: 0.48 + p * 0.52 };
    return { label: '', progress: null };
  }

  function sameNum(a, b) {
    const aEmpty = a === null || a === undefined || a === '';
    const bEmpty = b === null || b === undefined || b === '';
    if (aEmpty || bEmpty) return aEmpty && bEmpty;
    return Math.abs(Number(a) - Number(b)) < 0.005;
  }

  /* Re-validate a draft after the user edits structured fields. */
  function rebuildAfterEdit(draft, state, country, editedFields) {
    const c = KM.getCountry(country);
    const isImage = draft.origin === 'image' && Boolean(draft.extraction);
    const d = Object.assign({}, draft, editedFields, { country, paymentMethodAssumed: false });
    d.manuallyVerified = Boolean(editedFields.manuallyVerified);
    d.quantity = d.quantity === '' || d.quantity === null || d.quantity === undefined ? null : Number(d.quantity);
    d.unitPrice = d.unitPrice === '' || d.unitPrice === null || d.unitPrice === undefined ? null : Number(d.unitPrice);
    const multiItemReceipt = isImage && draft.receiptItems && draft.receiptItems.length > 1;
    if (d.quantity !== null && d.unitPrice !== null) d.total = round2(d.quantity * d.unitPrice);
    else d.total = d.total === '' || d.total === null || d.total === undefined ? null : round2(Number(d.total));
    // A detected currency mismatch is only resolved when the user explicitly enters an amount in the workspace currency.
    const totalChanged = !sameNum(d.total, draft.total);
    const keepMismatch = Boolean(draft.currencyMismatch) && !totalChanged;
    d.currencyMismatch = keepMismatch;
    d.currency = keepMismatch ? draft.currency : c.currency;
    const typeChanged = d.type !== draft.type;
    if (typeChanged) d.subcategory = null;
    d.taxable = (d.type === 'income' || d.type === 'refund') ? Boolean(editedFields.taxable) : false;
    d.category = KM.CATEGORY_BY_TYPE[d.type] || 'Other Transactions';
    d.confirmationReasons = []; d.blockingIssues = []; d.issues = []; d.assumptions = []; d.missing = [];
    d.relatedTransactionId = null; d.appliedCredit = null;
    if (d.type === 'debt_payment' && d.paymentMethod === 'credit') d.paymentMethod = c.defaultPayment;

    const addBlock = (code, title, message, field) => {
      d.confirmationReasons.push({ code, title, message, blocking: true });
      d.blockingIssues.push({ field: field || code, message });
    };
    d.confirmationReasons.push({ code: 'edited', title: 'Details changed by you', message: 'You changed the details that were read. Check the updated values and confirm to save them to the cashbook.', blocking: false });
    if (d.origin === 'image' && d.extraction) {
      d.confirmationReasons.push({ code: 'image_ocr', title: 'Read from a receipt image', message: 'The details were read on your device, then edited by you. Receipt reading can still misread amounts, dates or item names — please check the values against the receipt before confirming.', blocking: false });
      if (Number(d.extraction.confidence) < 50) {
        d.confirmationReasons.push({ code: 'low_ocr_confidence_reviewed', title: 'Reading accuracy was low', message: `Reading accuracy was ${Math.round(Number(d.extraction.confidence) || 0)}%. You edited the details — please check every amount and date against the receipt before saving.`, blocking: false });
      }
    }

    if (keepMismatch) {
      const message = `The receipt shows ${d.currency}, but the active ${c.name} workspace uses ${c.currency}. KasMate never converts or mixes currencies automatically. Enter the amount in ${c.currency} (or switch the country workspace) before saving.`;
      addBlock('currency_mismatch', 'Currency does not match', message, 'currency');
      d.missing.push('currency');
    }
    if (!d.description || d.description.trim().length < 3) {
      addBlock('description', 'Description is required', 'Add a clear description of at least 3 characters.', 'description');
      d.missing.push('description');
    }
    if (!d.total || d.total <= 0) {
      addBlock('amount', 'Amount is required', 'Enter a quantity × unit price or a total amount greater than zero.', 'total');
      d.missing.push('total');
    }
    if (d.type === 'other') {
      addBlock('type', 'Transaction type is required', 'Choose the transaction type that best matches what happened.', 'type');
      d.missing.push('type');
    }
    if (d.type === 'income' && d.paymentMethod === 'credit') {
      d.confirmationReasons.push({ code: 'credit_sale', title: 'Credit sale — revenue now, cash later', message: 'This sale increases revenue and receivables, not available cash until collected. Track the repayment as a Customer Debt transaction.', blocking: false });
    }
    if (d.type === 'owner_deposit') d.confirmationReasons.push({ code: 'owner_deposit', title: 'Owner deposit — equity, not revenue', message: 'Owner contributions increase cash and equity. They are never sales revenue or taxable sales.', blocking: false });
    if (d.type === 'owner_withdrawal') d.confirmationReasons.push({ code: 'owner_withdrawal', title: 'Personal withdrawal — not a business expense', message: 'Money taken for personal use reduces cash and owner equity. It is not a business expense and never taxable sales.', blocking: false });
    if (d.type === 'refund') {
      d.confirmationReasons.push({ code: 'refund', title: 'Refund — reduces revenue, not an expense', message: `Refunds reduce revenue and cash. ${d.taxable ? 'Because it is taxable, it also reduces taxable revenue.' : 'Marked non-taxable.'}`, blocking: false });
      if (!d.subcategory) d.subcategory = 'Refund';
    }
    if (d.type === 'debt_payment') {
      d.subcategory = 'Receivable collection';
      const open = KM.Parser.helpers.openCreditSales(state, country, d.customer || '');
      let selected = editedFields.relatedTransactionId || null;
      if (!d.customer && selected) {
        const cTx = KM.Transactions.getById(state, selected);
        if (cTx && cTx.customer) d.customer = cTx.customer;
      }
      if (!d.customer) {
        addBlock('debt_no_customer', 'Customer name missing', 'A debt repayment must be linked to a customer with an open credit sale. Add the customer or choose a linked credit sale.', 'customer');
        d.missing.push('customer');
      } else if (!open.length) {
        addBlock('debt_no_open_credit', 'No open credit sale found', `No unpaid credit sale is open for ${d.customer}. Give the customer time to pay. Add sales as credit sales first. A debt repayment must never be counted as new revenue and is never recorded without an open credit sale.`, 'relatedTransactionId');
        d.missing.push('relatedCreditSale');
      } else {
        let target = selected ? open.find((o) => o.tx.id === selected) : null;
        if (!target) {
          addBlock('debt_link', 'Link the repayment to an open credit sale', 'Choose which open credit sale this repayment settles.', 'relatedTransactionId');
          d.missing.push('relatedCreditSale');
        } else {
          d.relatedTransactionId = target.tx.id;
          d.appliedCredit = { id: target.tx.id, description: target.tx.description, date: target.tx.date, total: target.tx.total, outstanding: target.outstanding };
          if (d.total !== null && d.total > target.outstanding + 0.005) {
            addBlock('debt_exceeds_outstanding', 'Amount exceeds outstanding balance', `${d.customer}'s open credit has ${money(target.outstanding, country)} outstanding, but the repayment is ${money(d.total, country)}. Reduce the amount or record the excess separately if it is a new sale.`, 'total');
          } else {
            d.confirmationReasons.push({ code: 'debt_payment', title: 'Customer debt repayment — not new revenue', message: `Collects ${money(d.total || 0, country)} against ${target.tx.description} (${money(target.outstanding, country)} outstanding). It increases cash and reduces receivables — it adds nothing to revenue or taxable sales.`, blocking: false });
          }
        }
      }
      if (!d.description || d.type === 'debt_payment' && draft.type !== 'debt_payment') d.description = `${/udhar/i.test(draft.rawInput || '') ? 'Udhar repayment' : 'Customer debt repayment'} — ${d.customer || 'customer'}`;
    }
    if (d.type === 'income' && (!d.subcategory || d.subcategory === 'Unclassified')) d.subcategory = country === 'US' ? 'Export sales' : (d.paymentMethod === 'credit' ? 'Wholesale' : 'Retail sales');
    if (d.type === 'expense' && (!d.subcategory || d.subcategory === 'Unclassified')) d.subcategory = 'Other';

    if (d.incoterm && d.type !== 'income') d.incoterm = null;

    /* Receipt arithmetic is re-checked against edited values; discrepancies are
     * never silently corrected. Explicit manual verification can resolve them. */
    if (isImage && draft.extraction) {
      if (Array.isArray(editedFields.receiptItems)) {
        d.receiptItems = editedFields.receiptItems;
        d.extraction = Object.assign({}, draft.extraction, { items: editedFields.receiptItems });
        if (editedFields.receiptItems.length) {
          const sumLines = round2(editedFields.receiptItems.reduce((s, it) => s + (Number(it.lineTotal) || 0), 0));
          d.subtotal = sumLines;
          const totalUnits = editedFields.receiptItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
          if (editedFields.receiptItems.length === 1) {
            d.quantity = editedFields.receiptItems[0].quantity;
            d.unitPrice = editedFields.receiptItems[0].unitPrice;
          } else {
            d.quantity = totalUnits > 0 ? totalUnits : null;
            const prices = Array.from(new Set(editedFields.receiptItems.map((it) => it.unitPrice)));
            d.unitPrice = prices.length === 1 ? prices[0] : null;
          }
        }
      }
      const v = KM.ImageProcessor.revalidateAmounts(d, { total: d.total, subtotal: d.subtotal });
      d.validation = v;
      d.extraction = Object.assign({}, d.extraction, { validation: v });
      if (!v.ok) {
        const msg = v.discrepancies.map((x) => x.message).join(' ');
        if (d.manuallyVerified) {
          d.confirmationReasons.push({ code: 'arithmetic_mismatch_verified', title: 'Totals checked by you', message: `You confirmed that the receipt totals match the document. ${msg}`, blocking: false });
        } else {
          addBlock('arithmetic_mismatch', 'Receipt totals do not match', `${msg} Nothing was changed automatically. Edit the amount or tick “I checked the receipt totals myself” in Edit details before saving.`, 'total');
        }
      } else if (draft.validation && !draft.validation.ok && v.taxIncludedInTotal) {
        d.confirmationReasons.push({ code: 'tax_already_included', title: 'Total already includes tax', message: 'The grand total already includes the tax line. Tax is recorded once — it is not added again.', blocking: false });
      }
      const totCheck = draft.extraction.total || {};
      if (!totalChanged && !d.manuallyVerified && (totCheck.inferred || totCheck.ambiguous || totCheck.value === null)) {
        const code = totCheck.ambiguous ? 'ambiguous_total' : (totCheck.value === null ? 'missing_total' : 'inferred_total');
        const title = totCheck.ambiguous ? 'Multiple possible totals found' : (totCheck.value === null ? 'Total amount is missing' : 'Total was inferred, not printed');
        addBlock(code, title, totCheck.note || 'Check or edit the total amount, or tick “I checked the receipt totals myself” in Edit details.', 'total');
      }
      const uncertain = d.extraction.uncertainFields || (d.extraction.fieldConfidence && d.extraction.fieldConfidence.uncertainFields) || [];
      if (uncertain.length && !d.manuallyVerified) {
        d.confirmationReasons.push({ code: 'field_confidence_review', title: 'Some details need a quick check', message: `Check these details against the receipt: ${uncertain.join(', ')}.`, blocking: false });
      }
    }

    if (d.type !== 'other' && d.total > 0) {
      const dup = KM.Transactions.findDuplicate(state, { country, type: d.type, date: d.date, description: d.description, total: d.total, quantity: d.quantity });
      if (dup) {
        addBlock('duplicate', 'Possible duplicate transaction', `This looks identical to ${dup.id} (${dup.description}, ${money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Change the date or description if this is a separate transaction.`, 'duplicate');
      }
    }

    /* Field-level statuses for image drafts: only fields the user actually changed clear their flag. */
    if (draft.origin === 'image' && draft.extraction) {
      const prev = (draft.extraction && draft.extraction.fields) || {};
      const status = Object.assign({}, prev);
      const changed = {
        merchant: (d.merchant || null) !== (draft.merchant || null),
        description: d.description !== draft.description,
        type: typeChanged,
        date: d.date !== draft.date,
        quantity: !sameNum(d.quantity, draft.quantity),
        unitPrice: !sameNum(d.unitPrice, draft.unitPrice),
        total: totalChanged,
        payment: d.paymentMethod !== draft.paymentMethod
      };
      const nextStatus = (field) => {
        if (field === 'type') return d.type === 'other' ? 'missing' : 'ok';
        if (field === 'total') return d.total !== null && d.total > 0 ? 'ok' : 'missing';
        if (field === 'merchant') return d.merchant ? 'ok' : 'missing';
        if (field === 'date') return d.date ? 'ok' : 'missing';
        if (field === 'description') return d.description && d.description.trim().length >= 3 ? 'ok' : 'missing';
        if (field === 'payment') return d.paymentMethod ? 'ok' : 'missing';
        if (field === 'quantity') return d.quantity !== null && d.quantity !== undefined ? 'ok' : (prev.quantity === 'missing' ? 'missing' : 'verify');
        if (field === 'unitPrice') return (d.unitPrice !== null && d.unitPrice !== undefined) || (multiItemReceipt && d.quantity !== null) ? 'ok' : (prev.unitPrice === 'missing' ? 'missing' : 'verify');
        return prev[field] || 'verify';
      };
      Object.keys(changed).forEach((field) => {
        if (changed[field]) status[field] = nextStatus(field);
        else status[field] = prev[field] || 'verify';
      });
      if (keepMismatch) status.currency = 'missing';
      else if (draft.currencyMismatch) status.currency = 'ok';
      else status.currency = prev.currency || 'verify';
      d.fieldStatus = status;
      d.extraction = Object.assign({}, d.extraction, { fields: status, reviewed: true });
    }

    d.impact = computeImpact(d);
    d.suggestion = suggestionFor(d);
    d.needsConfirmation = true;
    d.canConfirm = !d.blockingIssues.length && d.total !== null && d.total > 0 && d.type !== 'other';
    d.edited = true;
    return d;
  }

  const SmartEntryView = {
    render(state) {
      const country = state.app.activeCountry;
      const c = KM.getCountry(country);
      const examples = KM.PARSER_EXAMPLES[country] || KM.PARSER_EXAMPLES.ID;
      return `<div class="view-stack se-view">
        ${KM.UI.pageHead({
          eyebrow: `Record Sale or Expense · ${esc(c.workspaceLabel)}`,
          title: 'Tell us what happened. We’ll do the books.',
          subtitle: 'Describe a sale, expense, owner movement or customer payment in your own words — or scan a receipt photo. KasMate prepares a draft and asks you to confirm before anything is saved to your cashbook.',
          actions: `<span class="engine-pill">${KM.UI.icon('sparkles', 16)}<span>Smart Draft Ready</span></span>`
        })}
        <div class="se-layout">
          <section class="card se-composer-card enter-up spotlight-card" id="se-composer-card" aria-live="polite" data-spotlight></section>
          <aside class="se-side">
            <section class="card side-card reveal-scroll" data-spotlight>
              <div class="card-head"><div><h2 class="card-title">How it works</h2><p class="card-sub">You describe it. KasMate drafts it. You confirm it.</p></div></div>
              <ol class="pipeline">
                <li><span class="pipe-num">1</span><div><strong>Tell us what happened</strong><p>Type a note like “Sold 15 iced coffees @20k cash” or scan a receipt photo.</p></div></li>
                <li><span class="pipe-num">2</span><div><strong>Check the draft</strong><p>Unclear, missing or important details are flagged in plain words, with the effect on your books explained.</p></div></li>
                <li><span class="pipe-num">3</span><div><strong>Confirm to save</strong><p>Only confirmed records count in summaries, cash health and tax estimates. Nothing is saved before you confirm.</p></div></li>
              </ol>
              <div class="engine-note">
                <span class="engine-note-ico">${KM.UI.icon('info', 16)}</span>
                <p><strong>Totals &amp; tax checks are always verified automatically.</strong> Smart Draft reads your note or receipt text to prepare a draft. Your books stay on this device, and receipt photos are read on your device.</p>
              </div>
            </section>
            <section class="card side-card reveal-scroll">
              <div class="card-head"><div><h2 class="card-title">Needs Your Review</h2><p class="card-sub">${esc(c.name)} · not counted until you confirm</p></div><span class="count-pill" id="se-queue-count">0</span></div>
              <div id="se-queue"></div>
            </section>
            <section class="card side-card se-examples-card reveal-scroll">
              <div class="card-head"><div><h2 class="card-title">Try an example</h2><p class="card-sub">Tap an example to load it, then press Prepare draft.</p></div></div>
              <div class="example-list" id="se-examples">
                ${examples.map((ex, i) => `<button type="button" class="example-row" data-example="${i}">
                  <span class="example-dot tone-${ex.tone === 'slate' ? 'slate' : ex.tone}">${KM.UI.icon(ex.tone === 'emerald' ? 'trending-up' : ex.tone === 'slate' ? 'arrow-down-left' : ex.tone === 'blue' ? 'wallet' : ex.tone === 'amber' ? 'history' : 'user', 15)}</span>
                  <span><small>${esc(ex.label)}</small><strong>“${esc(ex.text)}”</strong></span>
                  ${KM.UI.icon('arrow-up-right', 15, 'example-arrow')}
                </button>`).join('')}
              </div>
            </section>
          </aside>
        </div>
      </div>`;
    },

    mount(root, state) {
      const country = state.app.activeCountry;
      const c = KM.getCountry(country);
      const examples = KM.PARSER_EXAMPLES[country] || KM.PARSER_EXAMPLES.ID;
      const comp = root.querySelector('#se-composer-card');
      const side = root.querySelector('.se-side');
      let stage = 'input';
      let inputMode = 'describe';
      let draft = null;
      let saved = null;
      let inputText = '';
      let processing = false;
      let parseTimer = null;
      let unmounted = false;
      let parseCounter = 0;
      let focusInputAfter = window.innerWidth > 767;
      let focusImageSelector = null;

      /* Image upload runtime state — the file and object URL never enter app state or storage. */
      let imageFile = null;
      let imageUrl = '';
      let imageError = '';
      let imageProbeToken = 0;
      let ocrState = null;
      let ocrWorker = null;
      let ocrTimer = null;
      let ocrToken = 0;

      // Stop the browser from navigating away when a file is dropped outside the dropzone.
      const preventFileDrop = (e) => {
        const types = e.dataTransfer && e.dataTransfer.types ? Array.from(e.dataTransfer.types) : [];
        if (types.includes('Files')) e.preventDefault();
      };
      root.addEventListener('dragover', preventFileDrop);
      root.addEventListener('drop', preventFileDrop);

      function tryRevoke(url) { if (url) { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } } }
      function revokeImageUrl() { if (imageUrl) { tryRevoke(imageUrl); imageUrl = ''; } }
      function clearImage() {
        imageProbeToken += 1;
        revokeImageUrl();
        imageFile = null;
        imageError = '';
      }
      function cancelOcr() {
        ocrToken += 1;
        clearTimeout(ocrTimer);
        ocrTimer = null;
        const w = ocrWorker;
        ocrWorker = null;
        if (w) { try { w.terminate(); } catch (_) { /* ignore */ } }
      }
      function focusEl(el) {
        if (!el) return;
        try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (__) { /* ignore */ } }
      }

      /* ----------------------------- Input stage ----------------------------- */
      function modeTabsHtml() {
        const tabs = [
          { id: 'describe', label: 'Type a Sale or Expense', icon: 'message' },
          { id: 'image', label: 'Scan Receipt Photo', icon: 'image' }
        ];
        return `<div class="se-mode-tabs" role="tablist" aria-label="Choose how to enter a transaction">
          ${tabs.map((t) => {
            const active = inputMode === t.id;
            return `<button type="button" role="tab" id="se-tab-${t.id}" class="se-mode-tab ${active ? 'is-active' : ''}" data-se-mode="${t.id}" aria-selected="${active ? 'true' : 'false'}" aria-controls="se-panel-${t.id}" tabindex="${active ? '0' : '-1'}">
              ${KM.UI.icon(t.icon, 16)}<span>${esc(t.label)}</span>${t.id === 'image' ? '<em>Photo</em>' : ''}
            </button>`;
          }).join('')}
        </div>`;
      }

      function describePanelHtml() {
        return `<div id="se-panel-describe" role="tabpanel" aria-labelledby="se-tab-describe" ${inputMode === 'describe' ? '' : 'hidden'}>
          <form id="se-form" novalidate>
            <div class="se-stage-head">
              <span class="step-tag"><i>1</i> Type</span>
              <span class="stage-hint">${esc(c.name)} workspace · ${c.currency}</span>
            </div>
            <label class="sr-only" for="se-input">Describe a sale or expense in plain language</label>
            <div class="se-input-wrap">
              <textarea id="se-input" rows="3" maxlength="300" placeholder="${esc(placeholderFor(country))}" spellcheck="true">${esc(inputText)}</textarea>
              <div class="se-input-foot"><span>${KM.UI.icon('message', 14)} Any mix of words and numbers — e.g. “@20k”, “150 ribu”, “3,000 rs”, “USD 8”</span><span id="se-count">${inputText.length} / 300</span></div>
            </div>
            <p class="se-inline-error" id="se-inline-error" hidden></p>
            <div class="se-suggest">
              <span class="se-suggest-label">Try an example</span>
              <div class="se-chips">
                ${examples.map((ex, i) => `<button type="button" class="se-chip" data-chip="${i}"><span class="chip-dot tone-${ex.tone}"></span>${esc(ex.text)}</button>`).join('')}
              </div>
            </div>
            <div class="se-actions">
              <span class="se-engine-inline">${KM.UI.icon('lock', 14)} Nothing is saved until you confirm</span>
              <button type="submit" class="btn btn-primary btn-lg" id="se-submit"><span class="btn-label">${KM.UI.icon('sparkles', 17)}<span>Prepare draft</span></span><span class="btn-spinner" aria-hidden="true"></span></button>
            </div>
          </form>
        </div>`;
      }

      function imagePanelHtml() {
        const hasImage = Boolean(imageFile && imageUrl);
        const preview = hasImage ? `
          <div class="se-preview">
            <div class="se-preview-thumb"><img src="${esc(imageUrl)}" alt="Selected receipt preview" /></div>
            <div class="se-preview-info">
              <span class="se-preview-ready">${KM.UI.icon('file-check', 14)} Image ready to read</span>
              <strong class="se-preview-name" title="${esc(imageFile.name)}">${esc(imageFile.name)}</strong>
              <small class="se-preview-meta">${esc(KM.ImageProcessor.fileTypeLabel(imageFile))} · ${esc(KM.ImageProcessor.formatBytes(imageFile.size))}</small>
              <div class="se-preview-actions">
                <button type="button" class="btn btn-sm btn-secondary" id="se-replace-image">${KM.UI.icon('refresh', 14)} Replace</button>
                <button type="button" class="btn btn-sm btn-secondary" id="se-replace-camera">${KM.UI.icon('camera', 14)} Camera</button>
                <button type="button" class="btn btn-sm btn-ghost" id="se-remove-image">${KM.UI.icon('trash', 14)} Remove</button>
              </div>
            </div>
          </div>` : `
          <div class="se-dropzone" id="se-dropzone" aria-label="Receipt upload area">
            <span class="se-drop-icon">${KM.UI.icon('upload', 24)}</span>
            <strong>Drop a receipt photo here</strong>
            <p>or browse files from your device</p>
            <div class="se-drop-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="se-browse-btn">${KM.UI.icon('image', 15)} Browse files</button>
              <button type="button" class="btn btn-ghost btn-sm" id="se-camera-btn">${KM.UI.icon('camera', 15)} Take photo</button>
            </div>
            <small class="se-drop-meta">Supported formats: JPG, PNG, WEBP · Maximum 10 MB</small>
          </div>`;
        return `<form id="se-image-form" class="se-image-form" novalidate>
            <div class="se-stage-head">
              <span class="step-tag"><i>1</i> Scan Receipt Photo</span>
              <span class="stage-hint">${esc(c.name)} workspace · ${c.currency}</span>
            </div>
            <input type="file" id="se-file-input" class="se-file-input" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden />
            <input type="file" id="se-camera-input" class="se-file-input" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" capture="environment" hidden />
            ${preview}
            <p class="se-inline-error se-image-error" id="se-image-error" role="alert" ${imageError ? '' : 'hidden'}>${KM.UI.icon('alert-circle', 15)}<span id="se-image-error-text">${esc(imageError || '')}</span></p>
            <div class="se-privacy-note">${KM.UI.icon('lock', 14)}<span>Your photo is read on this device and never uploaded. Only the receipt text may be sent for a Smart Draft when online.</span></div>
            <div class="se-actions">
              <span class="se-engine-inline">${KM.UI.icon('shield', 14)} First scan downloads the on-device reader</span>
              <button type="submit" class="btn btn-primary btn-lg" id="se-image-submit"><span class="btn-label">${KM.UI.icon('scan', 17)}<span>Scan receipt</span></span></button>
            </div>
          </form>`;
      }

      function inputHtml() {
        return `<div class="se-input-stage">
          ${modeTabsHtml()}
          ${describePanelHtml()}
          <div id="se-panel-image" role="tabpanel" aria-labelledby="se-tab-image" ${inputMode === 'image' ? '' : 'hidden'}>${imagePanelHtml()}</div>
        </div>`;
      }

      function setProcessing(isProcessing) {
        processing = isProcessing;
        const btn = comp.querySelector('#se-submit');
        if (!btn) return;
        btn.classList.toggle('is-loading', isProcessing);
        btn.disabled = isProcessing;
        const label = btn.querySelector('.btn-label span:last-child');
        if (label) label.textContent = isProcessing ? 'Preparing your draft…' : 'Prepare draft';
      }

      function switchMode(mode, opts) {
        opts = opts || {};
        if (processing || mode === inputMode || (mode !== 'describe' && mode !== 'image')) return;
        inputMode = mode;
        imageError = '';
        comp.querySelectorAll('[data-se-mode]').forEach((tab) => {
          const active = tab.dataset.seMode === inputMode;
          tab.classList.toggle('is-active', active);
          tab.setAttribute('aria-selected', active ? 'true' : 'false');
          tab.tabIndex = active ? 0 : -1;
        });
        const dp = comp.querySelector('#se-panel-describe');
        const ip = comp.querySelector('#se-panel-image');
        if (dp) dp.hidden = inputMode !== 'describe';
        if (ip) {
          ip.hidden = inputMode !== 'image';
          if (inputMode === 'image') { ip.innerHTML = imagePanelHtml(); bindImagePanel(); }
        }
        if (inputMode === 'describe' && !opts.skipPanelFocus && window.innerWidth > 767) {
          const ta = comp.querySelector('#se-input');
          if (ta) setTimeout(() => focusEl(ta), 20);
        }
      }

      function bindModeTabs() {
        const tabs = Array.from(comp.querySelectorAll('[data-se-mode]'));
        tabs.forEach((tab) => {
          tab.addEventListener('click', () => switchMode(tab.dataset.seMode));
          tab.addEventListener('keydown', (e) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            const idx = tabs.indexOf(tab);
            let next = idx;
            if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
            else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
            else if (e.key === 'Home') next = 0;
            else next = tabs.length - 1;
            const target = tabs[next];
            switchMode(target.dataset.seMode, { skipPanelFocus: true });
            focusEl(target);
          });
        });
      }

      function showImageError(msg) {
        imageError = msg || '';
        const wrap = comp.querySelector('#se-image-error');
        const txt = comp.querySelector('#se-image-error-text');
        if (wrap) wrap.hidden = !imageError;
        if (txt) txt.textContent = imageError;
      }

      function renderImagePanel(opts) {
        opts = opts || {};
        const ip = comp.querySelector('#se-panel-image');
        if (!ip) return;
        ip.innerHTML = imagePanelHtml();
        bindImagePanel();
        if (opts.focus && !unmounted) focusEl(comp.querySelector(opts.focus));
      }

      function acceptImageFile(file) {
        if (processing || unmounted) return;
        imageError = '';
        const check = KM.ImageProcessor.validateFile(file);
        if (!check.ok) {
          imageError = check.error;
          const wrap = comp.querySelector('#se-image-error');
          const txt = comp.querySelector('#se-image-error-text');
          if (wrap) wrap.hidden = false;
          if (txt) txt.textContent = imageError;
          return;
        }
        const token = ++imageProbeToken;
        let probeUrl = '';
        try { probeUrl = URL.createObjectURL(file); } catch (_) { probeUrl = ''; }
        const commit = () => {
          if (unmounted || token !== imageProbeToken) { tryRevoke(probeUrl); return; }
          revokeImageUrl();
          imageUrl = probeUrl;
          imageFile = file;
          imageError = '';
          renderImagePanel({ focus: '#se-image-submit' });
        };
        if (!probeUrl || typeof Image === 'undefined') {
          if (!probeUrl) {
            imageError = 'This browser could not create a preview for that file. Try another JPG, PNG or WEBP image.';
            renderImagePanel();
            return;
          }
          commit();
          return;
        }
        const probe = new Image();
        probe.onload = commit;
        probe.onerror = () => {
          if (unmounted || token !== imageProbeToken) return;
          tryRevoke(probeUrl);
          imageError = 'This file could not be opened as an image. It may be corrupted — choose a JPG, PNG or WEBP photo or screenshot.';
          const wrap = comp.querySelector('#se-image-error');
          const txt = comp.querySelector('#se-image-error-text');
          if (wrap) wrap.hidden = false;
          if (txt) txt.textContent = imageError;
        };
        probe.src = probeUrl;
      }

      function removeImage() {
        if (processing) return;
        clearImage();
        renderImagePanel({ focus: '#se-browse-btn' });
      }

      function bindImagePanel() {
        const form = comp.querySelector('#se-image-form');
        if (!form) return;
        const fileInput = comp.querySelector('#se-file-input');
        const cameraInput = comp.querySelector('#se-camera-input');
        const dropzone = comp.querySelector('#se-dropzone');
        const openBrowse = () => { if (fileInput) { try { fileInput.click(); } catch (_) { /* ignore */ } } };
        const openCamera = () => { if (cameraInput) { try { cameraInput.click(); } catch (_) { /* ignore */ } } };
        const onPick = (input) => {
          input.addEventListener('change', () => {
            const files = input.files ? Array.from(input.files) : [];
            input.value = '';
            if (!files.length) return;
            if (files.length > 1) {
              showImageError('Please upload one receipt image at a time.');
              return;
            }
            acceptImageFile(files[0]);
          });
        };
        if (fileInput) onPick(fileInput);
        if (cameraInput) onPick(cameraInput);
        const browseBtn = comp.querySelector('#se-browse-btn');
        const cameraBtn = comp.querySelector('#se-camera-btn');
        const replaceBtn = comp.querySelector('#se-replace-image');
        const replaceCam = comp.querySelector('#se-replace-camera');
        const removeBtn = comp.querySelector('#se-remove-image');
        if (browseBtn) browseBtn.addEventListener('click', openBrowse);
        if (cameraBtn) cameraBtn.addEventListener('click', openCamera);
        if (replaceBtn) replaceBtn.addEventListener('click', openBrowse);
        if (replaceCam) replaceCam.addEventListener('click', openCamera);
        if (removeBtn) removeBtn.addEventListener('click', removeImage);
        if (dropzone) {
          dropzone.addEventListener('click', (e) => {
            if (e.target.closest('button, input')) return;
            openBrowse();
          });
          ['dragenter', 'dragover'].forEach((evt) => dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            dropzone.classList.add('is-dragover');
          }));
          dropzone.addEventListener('dragleave', (e) => {
            if (e.relatedTarget && dropzone.contains(e.relatedTarget)) return;
            dropzone.classList.remove('is-dragover');
          });
          dropzone.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove('is-dragover');
            if (processing) return;
            const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
            if (!files.length) {
              showImageError('No image file was found in that drop. Drop a JPG, PNG or WEBP receipt image.');
              return;
            }
            if (files.length > 1) {
              showImageError('Please upload one receipt image at a time.');
              return;
            }
            acceptImageFile(files[0]);
          });
        }
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (processing) return;
          if (!imageFile || !imageUrl) {
            showImageError('Choose a receipt image first — drop a file, browse, or take a photo.');
            const browse = comp.querySelector('#se-browse-btn');
            if (browse) focusEl(browse);
            return;
          }
          startOcr();
        });
      }

      function bindInput() {
        bindModeTabs();
        const form = comp.querySelector('#se-form');
        const ta = comp.querySelector('#se-input');
        const count = comp.querySelector('#se-count');
        const err = comp.querySelector('#se-inline-error');
        if (form && ta) {
          ta.addEventListener('input', () => {
            inputText = ta.value;
            count.textContent = `${ta.value.length} / 300`;
            if (err) err.hidden = true;
          });
          ta.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); form.requestSubmit(); }
          });
          comp.querySelectorAll('[data-chip]').forEach((btn) => btn.addEventListener('click', () => {
            const ex = examples[Number(btn.dataset.chip)];
            if (!ex) return;
            inputText = ex.text;
            ta.value = ex.text;
            count.textContent = `${ex.text.length} / 300`;
            ta.focus();
            if (err) err.hidden = true;
          }));
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (processing) return;
            const raw = ta.value.trim();
            inputText = ta.value;
            if (!raw) {
              if (err) { err.textContent = 'Describe what happened first — for example, “Sold 15 iced coffees @20k cash”.'; err.hidden = false; }
              ta.focus();
              return;
            }
            runParse(raw);
          });
        }
        bindImagePanel();
        if (focusImageSelector) {
          const sel = focusImageSelector;
          focusImageSelector = null;
          focusInputAfter = false;
          setTimeout(() => { if (!unmounted) focusEl(comp.querySelector(sel)); }, 30);
        } else if (focusInputAfter) {
          focusInputAfter = false;
          if (inputMode === 'describe' && ta && window.innerWidth > 767) setTimeout(() => { if (!unmounted) focusEl(ta); }, 30);
        }
      }

      async function runParse(raw) {
        const token = ++parseCounter;
        setProcessing(true);
        const err = comp.querySelector('#se-inline-error');
        if (err) err.hidden = true;
        clearTimeout(parseTimer);
        try {
          const base = KM.Parser.parse(raw, { country, state, date: KM.DateUtil.today() });
          const ai = await KM.AIParser.requestAi(raw, { country, state, source: 'text' });
          if (unmounted || token !== parseCounter) return;
          if (ai.ok) {
            draft = KM.AIParser.buildTextDraft(ai.draft, base, { country, state, raw, model: ai.model });
            draft.aiFallback = false;
          } else {
            // Offline, slow or unavailable Smart Draft: built-in quick checks still prepare a full draft.
            draft = base;
            draft.aiFallback = true;
          }
          processing = false;
          stage = 'review';
          renderComposer();
        } catch (e) {
          console.error(e);
          setProcessing(false);
          KM.UI.toast('Could not read that entry. Try rephrasing it.', { type: 'error' });
        }
      }

      /* --------------------------- OCR processing stage ----------------------- */
      const OCR_STEPS = [
        { title: 'Reading your receipt', desc: 'Text is read on your device — your photo never leaves it.' },
        { title: 'Understanding your transaction', desc: 'Smart Draft sorts the items, totals, dates and currency.' },
        { title: 'Preparing transaction details', desc: 'We build an editable preview so you can check everything before saving.' }
      ];

      function ocrHtml() {
        const st = ocrState || { step: 1, progress: 0, statusText: 'Getting the reader ready…' };
        const pct = Math.round(Math.max(0, Math.min(1, st.progress || 0)) * 100);
        const stepsHtml = OCR_STEPS.map((s, i) => {
          const n = i + 1;
          const cls = n < st.step ? 'is-done' : n === st.step ? 'is-active' : 'is-pending';
          const mark = n < st.step ? KM.UI.icon('check', 14) : (n === st.step ? '<span class="ocr-spinner" aria-hidden="true"></span>' : String(n));
          return `<li class="ocr-step ${cls}">
            <span class="ocr-step-mark">${mark}</span>
            <div class="ocr-step-copy">
              <strong>${esc(s.title)}</strong>
              <p>${esc(s.desc)}</p>
              ${n === 1 ? `<div class="ocr-progress" id="se-ocr-progress" role="progressbar" aria-label="Text recognition progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
                <div class="ocr-progress-track"><span class="ocr-progress-fill" id="se-ocr-progress-fill" style="width:${pct}%"></span></div>
                <div class="ocr-progress-meta"><span id="se-ocr-status" aria-live="polite">${esc(st.statusText || 'Getting the reader ready…')}</span><strong id="se-ocr-percent">${pct}%</strong></div>
              </div>` : ''}
            </div>
          </li>`;
        }).join('');
        return `<div class="se-ocr-stage">
          <div class="se-stage-head">
            <span class="step-tag"><i>1</i> Read photo</span>
            <span class="stage-hint">${esc(c.name)} workspace · ${c.currency}</span>
          </div>
          <div class="ocr-doc-row">
            ${imageUrl ? `<span class="ocr-doc-thumb"><img src="${esc(imageUrl)}" alt="Receipt being processed" /></span>` : `<span class="ocr-doc-thumb ocr-doc-thumb-fallback">${KM.UI.icon('receipt', 24)}</span>`}
            <div class="ocr-doc-copy">
              <strong>${esc(imageFile ? imageFile.name : 'Receipt image')}</strong>
              <small>${imageFile ? `${esc(KM.ImageProcessor.fileTypeLabel(imageFile))} · ${esc(KM.ImageProcessor.formatBytes(imageFile.size))}` : 'Processing locally'}</small>
            </div>
            <span class="ocr-local-pill">${KM.UI.icon('lock', 13)} Read on your device</span>
          </div>
          <ol class="ocr-steps">${stepsHtml}</ol>
          <div class="se-actions">
            <span class="se-engine-inline">${KM.UI.icon('info', 14)} First scan downloads the on-device reader.</span>
            <button type="button" class="btn btn-ghost" id="se-ocr-cancel">Cancel</button>
          </div>
        </div>`;
      }

      function bindOcrStage() {
        const cancel = comp.querySelector('#se-ocr-cancel');
        if (cancel) cancel.addEventListener('click', () => {
          cancelOcr();
          clearTimeout(ocrTimer);
          processing = false;
          ocrState = null;
          stage = 'input';
          inputMode = 'image';
          focusImageSelector = '#se-image-submit';
          renderComposer();
        });
      }

      function updateOcrProgressUi() {
        if (!ocrState || stage !== 'ocr' || unmounted) return;
        const pct = Math.round(Math.max(0, Math.min(1, ocrState.progress || 0)) * 100);
        const statusText = ocrState.statusText || 'Getting the reader ready…';
        if (ocrState._lastPct === pct && ocrState._lastStatus === statusText) return;
        ocrState._lastPct = pct;
        ocrState._lastStatus = statusText;
        const fill = comp.querySelector('#se-ocr-progress-fill');
        const wrap = comp.querySelector('#se-ocr-progress');
        const pctEl = comp.querySelector('#se-ocr-percent');
        const statusEl = comp.querySelector('#se-ocr-status');
        if (fill) fill.style.width = `${pct}%`;
        if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (statusEl) statusEl.textContent = statusText;
      }

      function failOcr(message) {
        if (unmounted) return;
        cancelOcr();
        ocrWorker = null;
        processing = false;
        ocrState = null;
        imageError = message || 'We could not read text from this image. Check the image and try again, or enter the transaction manually.';
        stage = 'input';
        inputMode = 'image';
        focusImageSelector = '#se-image-submit';
        renderComposer();
      }

      function startOcr() {
        if (!imageFile || !imageUrl || processing || unmounted) return;
        cancelOcr();
        const token = ++ocrToken;
        const file = imageFile;
        const fileName = file.name;
        const fileSize = file.size;
        processing = true;
        imageError = '';
        ocrState = { token, step: 1, progress: 0, statusText: 'Getting the reader ready…', _lastPct: -1, _lastStatus: '' };
        stage = 'ocr';
        renderComposer();
        KM.ImageProcessor.recognizeImage(file, {
          onProgress: (m) => {
            if (unmounted || !ocrState || token !== ocrToken) return;
            const mapped = mapOcrProgress(m);
            if (mapped.progress !== null) ocrState.progress = Math.max(ocrState.progress, mapped.progress);
            if (mapped.label) ocrState.statusText = mapped.label;
            updateOcrProgressUi();
          },
          isCancelled: () => unmounted || token !== ocrToken,
          registerWorker: (w) => { if (token === ocrToken) ocrWorker = w; }
        }).then((res) => {
          if (unmounted || token !== ocrToken) return;
          ocrWorker = null;
          ocrState.step = 2;
          ocrState.progress = 1;
          ocrState.statusText = 'Document read';
          ocrState._lastPct = -1;
          renderComposer({ scroll: false });
          ocrTimer = setTimeout(async () => {
            if (unmounted || token !== ocrToken) return;
            let nextDraft;
            try {
              nextDraft = KM.ImageProcessor.buildDraft(res, { country, state, fileName, fileSize });
              // Smart Draft reads the receipt text when online; the on-device totals and line items stay untouched.
              const ocrText = String((nextDraft.extraction && nextDraft.extraction.rawText) || '').trim();
              if (ocrText) {
                const ai = await KM.AIParser.requestAi(ocrText, { country, state, source: 'ocr' });
                if (unmounted || token !== ocrToken) return;
                if (ai.ok) nextDraft = KM.AIParser.enrichOcrDraft(nextDraft, ai.draft, { country, model: ai.model });
                else nextDraft.aiFallback = true;
              } else {
                nextDraft.aiFallback = true;
              }
            } catch (err) {
              console.error(err);
              failOcr('We could not make sense of the text read from this receipt. Try a clearer image, or enter the transaction manually.');
              return;
            }
            draft = nextDraft;
            ocrState.step = 3;
            ocrState._lastPct = -1;
            renderComposer({ scroll: false });
            ocrTimer = setTimeout(() => {
              if (unmounted || token !== ocrToken) return;
              processing = false;
              ocrState = null;
              stage = 'review';
              renderComposer();
            }, KM.Motion.isReduced() ? 40 : 220);
          }, KM.Motion.isReduced() ? 40 : 200);
        }).catch((err) => {
          if (unmounted || token !== ocrToken) return;
          if (err && err.code === 'OCR_CANCELLED') return;
          console.warn('[KasMate] OCR error', err);
          failOcr((err && (err.userMessage || err.message)) || 'We could not read this receipt. Check your connection and try again, or enter the transaction manually.');
        });
      }

      /* ----------------------------- Review stage ---------------------------- */
      function missingMark(field) { return draft.missing && draft.missing.includes(field); }
      function fieldBox(label, value, opts) {
        opts = opts || {};
        const st = opts.status || null;
        const meta = st ? (IMAGE_STATUS_META[st] || IMAGE_STATUS_META.verify) : null;
        const cls = [
          'pv-field',
          (opts.missing || st === 'missing') ? 'is-missing' : '',
          st === 'verify' ? 'is-verify' : '',
          st === 'ok' ? 'is-ok' : '',
          st ? 'has-status' : '',
          opts.wide ? 'span-2' : ''
        ].filter(Boolean).join(' ');
        return `<div class="${cls}">
          <small>${esc(label)}${opts.assumed ? ' <em class="assumed-tag">assumed</em>' : ''}${meta ? `<span class="pv-status tone-${st}">${KM.UI.icon(meta.icon, 11)}${esc(meta.label)}</span>` : ''}</small>
          <strong>${value}</strong>
        </div>`;
      }

      function ocrNoticeHtml() {
        return `<div class="ocr-notice" role="note">
          <span class="ocr-notice-ico">${KM.UI.icon('alert-triangle', 17)}</span>
          <p><strong>Please review the information below.</strong> Reading a receipt can misread amounts, dates or item names.</p>
        </div>`;
      }

      function reviewHtml() {
        const d = draft;
        const isImage = d.origin === 'image' && Boolean(d.extraction);
        const ext = isImage ? d.extraction : null;
        const overall = isImage ? overallExtraction(d) : null;
        const counts = isImage ? extractionCounts(d) : null;
        const st = (field) => (isImage ? imageFieldStatus(d, field) : undefined);
        const fMissing = (field) => (isImage ? imageFieldStatus(d, field) === 'missing' : missingMark(field));
        const displayMoney = (v) => (isImage && d.currencyMismatch ? amountWithCurrency(v, d.currency) : money(v, country));
        const totalText = d.total !== null && d.total !== undefined ? displayMoney(d.total) : 'Not found';
        const qtyText = d.quantity !== null && d.quantity !== undefined ? `${+Number(d.quantity).toFixed(3)}${d.unit ? ' ' + esc(d.unit) : ''}` : 'Not provided';
        const priceText = d.unitPrice !== null && d.unitPrice !== undefined
          ? displayMoney(d.unitPrice)
          : (d.receiptItems && d.receiptItems.length > 1 && d.quantity !== null ? 'Varies · see line items' : 'Not provided');
        const pmLabel = KM.UI.paymentLabel(d.paymentMethod);
        const reasonCount = d.confirmationReasons.length;
        const blocking = d.blockingIssues.length > 0;
        const typeLabel = KM.UI.typeLabel(d.type);
        const taxableText = d.type === 'income' || d.type === 'refund'
          ? (d.taxable ? (d.country === 'US' ? 'No — US tax not modelled' : 'Yes — included in tax estimate') : 'No — excluded from taxable sales')
          : 'No — outside the tax base';

        let detailGrid;
        let originHtml;
        let extractionStatusHtml = '';
        let rawOcrHtml = '';
        let engineLabel = d.aiUsed
          ? `${KM.UI.icon('sparkles', 13)} Smart Draft Ready`
          : `${KM.UI.icon('lock', 13)} Offline mode — saved using quick built-in checks`;

        if (isImage) {
          const confPct = Math.round(Math.max(0, Math.min(100, Number(ext.confidence) || 0)));
          const overallBadge = `<span class="badge badge-${overall.tone === 'emerald' ? 'emerald' : overall.tone === 'rose' ? 'rose' : 'amber'}"><span class="badge-dot"></span>${esc(overall.label)}</span>`;
          const currencyValue = d.currencyMismatch
            ? `<span class="pv-mismatch">${esc(d.currency)} detected — workspace uses ${esc(c.currency)}</span>`
            : (ext.currency.value ? `${esc(c.currency)}` : `${esc(c.currency)} <em class="assumed-tag">assumed from workspace</em>`);
          const stepLabel = d.edited ? 'Edited by you' : 'Read from image — please review';
          const rItems = ext.items || [];
          const itemStatus = st('items');
          const rawLines = String(ext.rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).length;
          const itemRowsHtml = rItems.length ? `<div class="pv-item-list">
            <table class="receipt-item-table">
              <thead><tr><th>Item</th><th class="ta-right">Qty</th><th class="ta-right">Unit price</th><th class="ta-right">Line total</th><th>Status</th></tr></thead>
              <tbody>${rItems.map((it) => {
                const meta = it._meta || {};
                const exStatus = it.extractionStatus || (meta.status === 'verify' ? 'needs_review' : 'verified');
                const badge = exStatus === 'missing'
                  ? '<span class="pv-status tone-missing">Missing information</span>'
                  : exStatus === 'needs_review'
                    ? '<span class="pv-status tone-verify">Needs review</span>'
                    : '<span class="pv-status tone-ok">Verified</span>';
                return `<tr><td>${esc(it.name || it.description || '—')}</td>
                  <td class="ta-right num">${it.quantity !== null && it.quantity !== undefined ? +Number(it.quantity).toFixed(3) : '—'}</td>
                  <td class="ta-right num">${it.unitPrice !== null && it.unitPrice !== undefined ? displayMoney(it.unitPrice) : '—'}</td>
                  <td class="ta-right num">${it.lineTotal !== null && it.lineTotal !== undefined ? displayMoney(it.lineTotal) : '—'}</td>
                  <td>${badge}</td></tr>`;
              }).join('')}</tbody>
            </table>
          </div>` : '';
          const v = d.validation || ext.validation || {};
          const summaryRows = [];
          if (d.subtotal !== null && d.subtotal !== undefined) summaryRows.push(['Subtotal', displayMoney(d.subtotal), st('subtotal')]);
          if (d.discount !== null && d.discount !== undefined && d.discount > 0) summaryRows.push(['Discount', `−${displayMoney(d.discount)}`, st('discount')]);
          if (d.tax !== null && d.tax !== undefined && d.tax > 0) summaryRows.push(['Tax (counted once)', displayMoney(d.tax), st('tax')]);
          summaryRows.push(['Grand total', totalText, st('total')]);
          const summaryHtml = `<div class="receipt-summary">
            ${summaryRows.map(([label, val, status]) => {
              const meta = status ? IMAGE_STATUS_META[status] : null;
              return `<div class="receipt-summary-row"><span>${esc(label)}${meta && status !== 'ok' ? ` <span class="pv-status tone-${status}">${esc(meta.label)}</span>` : ''}</span><strong class="num">${val}</strong></div>`;
            }).join('')}
            ${v.ok === false ? `<p class="receipt-validation is-error">${KM.UI.icon('alert-triangle', 13)} ${esc((v.discrepancies || []).map((x) => x.message).join(' '))}</p>` : (v.taxIncludedInTotal ? `<p class="receipt-validation is-ok">${KM.UI.icon('check', 13)} Line totals and subtotal reconcile; grand total already includes tax (not counted twice).</p>` : '')}
          </div>`;

          const imageCurrencyField = fieldBox(isImage ? 'Currency' : 'Country / currency', currencyValue, { status: st('currency'), missing: fMissing('currency') });
          const typeNote = ext.classification && ext.classification.needsUserChoice ? '<div class="receipt-type-hint">Choose the transaction type in <strong>Edit details</strong> before saving.</div>' : '';
          const dateText = KM.DateUtil.format(d.date) + (d.dateRaw ? ` <small class="pv-raw">(${esc(d.dateRaw)})</small>` : '');
          detailGrid = `<div class="pv-grid">
            ${fieldBox('Merchant / supplier', d.merchant ? esc(d.merchant) : 'Not found', { status: st('merchant'), missing: fMissing('merchant') })}
            ${fieldBox('Description', esc(d.description || '—'), { status: st('description'), missing: fMissing('description'), wide: false })}
            ${fieldBox('Transaction type', `<span class="pv-badge tone-${KM.UI.typeTone(d.type)}">${KM.UI.icon(KM.UI.typeIcon(d.type), 14)}${esc(typeLabel)}</span>${typeNote}`, { status: st('type'), missing: fMissing('type') })}
            ${fieldBox('Date', dateText, { status: st('date'), missing: fMissing('date') })}
            ${fieldBox('Total amount', totalText, { status: st('total'), missing: fMissing('total') })}
            ${imageCurrencyField}
            ${fieldBox('Quantity', qtyText, { status: st('quantity'), missing: fMissing('quantity') })}
            ${fieldBox('Unit price', priceText, { status: st('unitPrice'), missing: fMissing('unitPrice') })}
            ${fieldBox('Payment method', esc(pmLabel), { status: st('payment'), assumed: d.paymentMethodAssumed, missing: fMissing('payment') })}
            ${fieldBox('Category', esc(d.category), {})}
            ${fieldBox('Line items', itemRowsHtml || 'None found', { status: itemStatus, missing: itemStatus === 'missing', wide: true })}
            ${fieldBox('Receipt totals &amp; arithmetic', summaryHtml, { status: v.ok === false ? 'missing' : 'ok', wide: true })}
            ${fieldBox('Country / workspace', `${KM.UI.flag(country)} ${esc(c.name)}`, {})}
            ${fieldBox('Taxable sales', esc(taxableText), {})}
            ${fieldBox('Information status', overallBadge, { status: overall.tone === 'emerald' ? 'ok' : overall.tone === 'rose' ? 'missing' : 'verify' })}
            ${fieldBox('Confirmation status', d.needsConfirmation ? '<span class="badge badge-amber"><span class="badge-dot"></span>Needs confirmation</span>' : '<span class="badge badge-emerald"><span class="badge-dot"></span>Ready to confirm</span>', {})}
            ${d.customer ? fieldBox('Customer', esc(d.customer), {}) : ''}
            ${d.incoterm ? fieldBox('Incoterm', esc(d.incoterm), {}) : ''}
            ${d.subcategory ? fieldBox('Subcategory', esc(d.subcategory), {}) : ''}
            ${d.appliedCredit ? fieldBox('Linked credit sale', `${esc(d.appliedCredit.id)} · ${esc(d.appliedCredit.description)} · outstanding ${money(d.appliedCredit.outstanding, country)}`, { wide: true }) : ''}
          </div>`;

          originHtml = `<div class="se-quote se-quote-image">
            ${imageUrl ? `<span class="se-quote-thumb"><img src="${esc(imageUrl)}" alt="Uploaded receipt preview" /></span>` : `<span class="se-quote-thumb se-quote-thumb-fallback">${KM.UI.icon('receipt', 22)}</span>`}
            <div>
              <small>RECEIPT IMAGE · ${esc(c.name)} workspace · ${esc(c.currency)}</small>
              <p class="se-quote-filename">${esc(ext.fileName || d.rawInput)}</p>
              <span class="se-quote-meta">${ext.fileSize ? `${esc(KM.ImageProcessor.formatBytes(ext.fileSize))} · ` : ''}Reading accuracy ${confPct}% · ${esc(stepLabel)}</span>
            </div>
          </div>`;

          extractionStatusHtml = `<div class="ocr-status-panel tone-${overall.tone}">
            <span class="ocr-status-ico">${KM.UI.icon(overall.icon, 19)}</span>
            <div class="ocr-status-copy">
              <strong>Information status: ${esc(overall.label)}</strong>
              <p>${counts.ok} clear · ${counts.verify} to check · ${counts.missing} missing · Reading accuracy ${confPct}%</p>
            </div>
            ${overallBadge}
          </div>`;

          rawOcrHtml = `<details class="ocr-raw">
            <summary>${KM.UI.icon('file-text', 14)}<span>Original receipt text</span><em>${rawLines ? `${rawLines} line${rawLines === 1 ? '' : 's'} read` : 'No text read'}</em></summary>
            <pre>${esc(String(ext.rawText || '').trim() || 'No text was found in this image.')}</pre>
          </details>`;

          engineLabel = d.aiUsed
            ? `${KM.UI.icon('sparkles', 13)} Smart Draft Ready`
            : `${KM.UI.icon('scan', 13)} Read on your device`;
        } else {
          detailGrid = `<div class="pv-grid">
            ${fieldBox('Transaction type', `<span class="pv-badge tone-${KM.UI.typeTone(d.type)}">${KM.UI.icon(KM.UI.typeIcon(d.type), 14)}${esc(typeLabel)}</span>`, { missing: missingMark('type') })}
            ${fieldBox('Category', esc(d.category), { missing: missingMark('type') })}
            ${fieldBox('Country / currency', `${KM.UI.flag(country)} ${esc(c.name)} · ${c.currency}`, {})}
            ${fieldBox('Item / description', esc(d.item || d.description || '—'))}
            ${fieldBox('Quantity', qtyText, { missing: missingMark('quantity') })}
            ${fieldBox('Unit price', priceText, { missing: missingMark('unitPrice') })}
            ${fieldBox('Total amount', totalText, { missing: missingMark('total'), wide: false })}
            ${fieldBox('Payment method', esc(pmLabel), { assumed: d.paymentMethodAssumed })}
            ${fieldBox('Date', KM.DateUtil.format(d.date), {})}
            ${fieldBox('Taxable sales', esc(taxableText), {})}
            ${fieldBox('Customer', d.customer ? esc(d.customer) : '—', {})}
            ${fieldBox('Confirmation status', d.needsConfirmation ? '<span class="badge badge-amber"><span class="badge-dot"></span>Needs confirmation</span>' : '<span class="badge badge-emerald"><span class="badge-dot"></span>Ready to confirm</span>', {})}
            ${d.incoterm ? fieldBox('Incoterm', esc(d.incoterm), {}) : ''}
            ${d.subcategory ? fieldBox('Subcategory', esc(d.subcategory), {}) : ''}
            ${d.appliedCredit ? fieldBox('Linked credit sale', `${esc(d.appliedCredit.id)} · ${esc(d.appliedCredit.description)} · outstanding ${money(d.appliedCredit.outstanding, country)}`, { wide: true }) : ''}
          </div>`;
          originHtml = `<div class="se-quote">
            <span class="quote-mark">“</span>
            <div><small>ORIGINAL INPUT · ${esc(c.name)} workspace</small><p>${esc(d.rawInput)}</p></div>
          </div>`;
        }

        const reasonsHtml = d.needsConfirmation ? `<div class="safety-panel ${blocking ? 'has-blocking' : ''}">
          <div class="safety-head">
            <span class="safety-ico">${KM.UI.icon(blocking ? 'shield-alert' : 'shield', 21)}</span>
            <div><span class="safety-kicker">${blocking ? 'PLEASE CORRECT THIS INFORMATION' : 'PLEASE REVIEW BEFORE SAVING'}</span><h3>${blocking ? 'Please correct this information before saving' : 'Please review before saving to your cashbook'}</h3></div>
            <span class="badge ${blocking ? 'badge-rose' : 'badge-amber'}">${reasonCount} check${reasonCount === 1 ? '' : 's'}</span>
          </div>
          <div class="safety-type-row">
            <div><small>TYPE</small><strong>${esc(typeLabel)}</strong></div>
            <div><small>SUGGESTED RECORDING</small><strong>${esc(d.suggestion)}</strong></div>
          </div>
          <ul class="safety-reasons">
            ${d.confirmationReasons.map((r) => `<li class="${r.blocking ? 'is-blocking' : ''}">
              <span class="reason-ico">${KM.UI.icon(r.blocking ? 'alert-triangle' : 'info', 16)}</span>
              <div><strong>${esc(r.title)}${r.blocking ? ' <em class="block-tag">Please correct</em>' : ''}</strong><p>${esc(r.message)}</p></div>
            </li>`).join('')}
          </ul>
          <div class="impact-block">
            <small>EFFECT ON YOUR BOOKS · IF CONFIRMED</small>
            <div class="impact-chips">${impactChipsHtml(d.impact, country, isImage && d.currencyMismatch ? d.currency : null)}</div>
            ${isImage && d.currencyMismatch ? `<p class="impact-note">${KM.UI.icon('info', 13)} Shown in the receipt’s ${esc(d.currency)} (not converted to ${esc(KM.getCountry(country).currency)}). The currency does not match this workspace — please correct this before saving.</p>` : ''}
          </div>
        </div>` : `<div class="clear-panel">
          <span class="clear-ico">${KM.UI.icon('check-circle', 20)}</span>
          <div><strong>Everything looks clear — ready for your confirmation</strong><p>Every essential field was filled in. You still decide before anything is saved to your cashbook.</p></div>
        </div>`;

        const assumptionsHtml = d.assumptions && d.assumptions.length ? `<div class="assumption-box">
          <strong>${KM.UI.icon('info', 15)} What KasMate assumed</strong>
          <ul>${d.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
        </div>` : '';

        return `<div class="se-review ${isImage ? 'se-review-image' : ''}">
          <div class="se-stage-head">
            <span class="step-tag"><i>2</i> Review</span>
            ${d.aiUsed
              ? `<span class="badge badge-emerald se-draft-badge"><span class="badge-dot"></span>Smart Draft Ready</span>`
              : `<span class="badge badge-slate se-draft-badge"><span class="badge-dot"></span>Offline mode — saved using quick built-in checks</span>`}
            <button type="button" class="link-btn" id="se-start-over">${KM.UI.icon('refresh', 14)} Start over</button>
          </div>
          ${originHtml}
          ${isImage ? ocrNoticeHtml() : ''}
          ${extractionStatusHtml}
          ${reasonsHtml}
          <div class="pv-section-head">
            <h3>Transaction details</h3>
            <span class="pv-engine">${engineLabel}</span>
          </div>
          ${detailGrid}
          ${assumptionsHtml}
          ${rawOcrHtml}
          <div class="se-review-foot">
            <div class="se-foot-left">
              ${d.canConfirm ? `<span class="se-save-note">${KM.UI.icon('shield', 15)} Nothing is saved until you confirm.</span>` : `<span class="se-block-note">${KM.UI.icon('lock', 15)} Please correct the highlighted item${d.blockingIssues.length === 1 ? '' : 's'} in Edit details before saving.</span>`}
            </div>
            <div class="se-foot-actions">
              <button type="button" class="btn btn-ghost" id="se-discard">Cancel</button>
              <button type="button" class="btn btn-secondary" id="se-edit">${KM.UI.icon('edit', 16)} Edit details</button>
              <button type="button" class="btn btn-primary" id="se-confirm" ${d.canConfirm ? '' : 'disabled'} data-autofocus>${d.needsConfirmation ? KM.UI.icon('shield', 16) : KM.UI.icon('check', 16)}<span>Confirm &amp; save</span></button>
            </div>
          </div>
        </div>`;
      }

      function bindReview() {
        const startOver = comp.querySelector('#se-start-over');
        const discard = comp.querySelector('#se-discard');
        const edit = comp.querySelector('#se-edit');
        const confirm = comp.querySelector('#se-confirm');
        const leave = () => {
          const wasImage = Boolean(draft && draft.origin === 'image');
          stage = 'input';
          draft = null;
          if (wasImage) {
            inputMode = 'image';
            focusInputAfter = false;
            focusImageSelector = imageFile ? '#se-image-submit' : '#se-browse-btn';
          } else {
            inputMode = 'describe';
            inputText = '';
            focusInputAfter = true;
          }
          renderComposer();
        };
        if (startOver) startOver.addEventListener('click', leave);
        if (discard) discard.addEventListener('click', leave);
        if (edit) edit.addEventListener('click', () => { stage = 'edit'; renderComposer(); });
        if (confirm) confirm.addEventListener('click', () => {
          if (!draft || !draft.canConfirm) return;
          confirm.disabled = true;
          confirm.classList.add('is-loading');
          saveDraft();
        });
      }

      /* ------------------------------ Edit stage ----------------------------- */
      function editHtml() {
        const d = draft;
        const isImage = d.origin === 'image' && Boolean(d.extraction);
        const typeOptions = Object.keys(KM.TRANSACTION_TYPES).map((k) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${esc(KM.TRANSACTION_TYPES[k].label)}</option>`).join('');
        const pmOptions = Object.keys(KM.PAYMENT_METHODS).filter((k) => !(k === 'credit' && d.type === 'debt_payment')).map((k) => `<option value="${k}" ${d.paymentMethod === k ? 'selected' : ''}>${esc(KM.PAYMENT_METHODS[k].label)}</option>`).join('');
        const originBlock = isImage
          ? `<div class="edit-image-row">
              ${imageUrl ? `<span class="edit-thumb"><img src="${esc(imageUrl)}" alt="Receipt being edited" /></span>` : ''}
              <div class="edit-origin">Source image: <q>${esc(d.extraction.fileName || d.rawInput)}</q> · Reading accuracy ${Math.round(Number(d.extraction.confidence) || 0)}%</div>
            </div>
            ${ocrNoticeHtml()}
            ${d.currencyMismatch ? `<div class="se-mismatch-note">${KM.UI.icon('alert-triangle', 15)}<span><strong>Currency does not match:</strong> the receipt shows ${esc(d.currency)} but this workspace records in ${esc(c.currency)}. KasMate never converts currencies automatically — enter the amount in ${esc(c.currency)} below, or switch the country workspace.</span></div>` : ''}`
          : `<div class="edit-origin">Original input: <q>${esc(d.rawInput)}</q></div>`;
        return `<form id="se-edit-form" class="se-edit" novalidate>
          <div class="se-stage-head">
            <span class="step-tag"><i>2</i> Edit details</span>
            <span class="stage-hint">Currency locked to ${c.currency} · country ${esc(c.name)}</span>
          </div>
          ${originBlock}
          <div class="form-grid form-grid-3">
            ${isImage ? `<label class="field span-3"><span>Merchant / supplier</span><input type="text" id="ef-merchant" maxlength="80" value="${esc(d.merchant || '')}" placeholder="e.g. Warung Kopi" /></label>` : ''}
            <label class="field span-3"><span>Description <em>*</em></span><input type="text" id="ef-desc" maxlength="220" value="${esc(d.description)}" required /></label>
            <label class="field"><span>Transaction type <em>*</em></span><select id="ef-type">${typeOptions}</select></label>
            <label class="field"><span>Category (derived)</span><input type="text" id="ef-category" value="${esc(d.category)}" readonly tabindex="-1" /></label>
            <label class="field"><span>Date <em>*</em></span><input type="date" id="ef-date" value="${esc(d.date)}" /></label>
            <label class="field"><span>Payment method</span><select id="ef-pm">${pmOptions}</select></label>
            <label class="field"><span>Customer (optional)</span><input type="text" id="ef-customer" maxlength="120" value="${esc(d.customer || '')}" placeholder="e.g. Sharma Ji" /></label>
            <label class="field"><span>Unit (optional)</span><input type="text" id="ef-unit" maxlength="24" value="${esc(d.unit || '')}" placeholder="e.g. bags" /></label>
            <label class="field"><span>Quantity</span><input type="number" id="ef-qty" min="0" step="any" value="${d.quantity !== null && d.quantity !== undefined ? esc(d.quantity) : ''}" placeholder="e.g. 15" /></label>
            <label class="field"><span>Unit price (${c.currency})</span><input type="number" id="ef-price" min="0" step="any" value="${d.unitPrice !== null && d.unitPrice !== undefined ? esc(d.unitPrice) : ''}" placeholder="e.g. 20000" /></label>
            <label class="field"><span>Total amount (${c.currency}) <em>*</em></span><input type="number" id="ef-total" min="0" step="any" value="${d.total !== null && d.total !== undefined ? esc(d.total) : ''}" placeholder="Auto: qty × unit price" /></label>
            <div class="field span-3 field-check-row">
              <label class="check-field" id="ef-tax-wrap"><input type="checkbox" id="ef-taxable" ${d.taxable ? 'checked' : ''} ${d.type === 'income' || d.type === 'refund' ? '' : 'disabled'} /><span><strong>Taxable sale</strong><small>Only applies to Sales and Refunds. ${country === 'US' ? 'US income tax is not modelled in this workspace.' : 'Subject to the illustrative tax rule.'}</small></span></label>
            </div>
            <label class="field span-3" id="ef-credit-wrap" hidden><span>Related open credit sale <em>*</em></span><select id="ef-related"></select><small class="field-hint" id="ef-credit-hint"></small></label>
            ${isImage ? `<div class="field span-3">
              <div class="ef-items-head"><span>Receipt line items (each row has Qty, Unit Price &amp; Line Total)</span><button type="button" class="btn btn-ghost btn-sm" id="ef-add-item">${KM.UI.icon('plus', 14)} Add item</button></div>
              <div class="pv-item-list">
                <table class="receipt-item-table ef-item-table">
                  <thead><tr><th>Item</th><th class="ta-right">Qty</th><th class="ta-right">Unit price (${c.currency})</th><th class="ta-right">Line total (${c.currency})</th><th></th></tr></thead>
                  <tbody id="ef-items-body">${(d.receiptItems || []).map((it, idx) => `<tr data-ef-item-row="${idx}" data-item-id="${esc(it.id || '')}" data-raw-text="${esc(it.rawText || '')}">
                    <td><input type="text" class="ef-item-name" maxlength="120" value="${esc(it.name || it.description || '')}" placeholder="Item name" /></td>
                    <td><input type="number" class="ef-item-qty num ta-right" min="0" step="any" value="${it.quantity !== null && it.quantity !== undefined ? esc(it.quantity) : ''}" /></td>
                    <td><input type="number" class="ef-item-price num ta-right" min="0" step="any" value="${it.unitPrice !== null && it.unitPrice !== undefined ? esc(it.unitPrice) : ''}" /></td>
                    <td><input type="number" class="ef-item-total num ta-right" min="0" step="any" value="${it.lineTotal !== null && it.lineTotal !== undefined ? esc(it.lineTotal) : ''}" /></td>
                    <td><button type="button" class="icon-btn ef-item-remove" aria-label="Remove item">${KM.UI.icon('x', 14)}</button></td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>
              <small class="field-hint" id="ef-items-sum-hint"></small>
            </div>` : ''}
            ${isImage && ((d.validation && !d.validation.ok) || (d.extraction.total && (d.extraction.total.inferred || d.extraction.total.ambiguous || d.extraction.total.value === null)) || (d.extraction.uncertainFields && d.extraction.uncertainFields.length))
              ? `<div class="field span-3 field-check-row"><label class="check-field" id="ef-manual-wrap"><input type="checkbox" id="ef-manual-verify" ${d.manuallyVerified ? 'checked' : ''} /><span><strong>I checked the receipt totals myself</strong><small>I checked the flagged amounts, line items and unclear fields against the original receipt. Values read from the image are never changed automatically.</small></span></label></div>` : ''}
            <label class="field span-3"><span>Notes (optional)</span><input type="text" id="ef-notes" maxlength="500" value="${esc(d.notes || '')}" placeholder="Any context for your accountant" /></label>
          </div>
          <p class="se-inline-error" id="se-edit-error" hidden></p>
          <div class="se-review-foot">
            <div class="se-foot-left"><span class="se-save-note">${KM.UI.icon('lock', 15)} Currency is fixed to this workspace. Switch country to record in another currency.</span></div>
            <div class="se-foot-actions">
              <button type="button" class="btn btn-ghost" id="se-edit-back">Back to preview</button>
              <button type="submit" class="btn btn-primary">${KM.UI.icon('check', 16)}<span>Save changes &amp; review</span></button>
            </div>
          </div>
        </form>`;
      }

      function populateCreditSelect(preferred) {
        const sel = comp.querySelector('#ef-related');
        const cust = (comp.querySelector('#ef-customer') || {}).value || '';
        if (!sel) return;
        const open = KM.Parser.helpers.openCreditSales(state, country, cust.trim());
        const all = open.length ? open : KM.Parser.helpers.openCreditSales(state, country, '');
        if (!all.length) {
          sel.innerHTML = `<option value="">No open credit sales found for ${esc(cust.trim() || 'this workspace')}</option>`;
          sel.disabled = true;
          return;
        }
        sel.disabled = false;
        sel.innerHTML = `<option value="">Select an open credit sale…</option>` + all.map((o) => `<option value="${esc(o.tx.id)}" ${preferred === o.tx.id ? 'selected' : ''}>${esc(o.tx.customer || 'Customer')} — ${esc(o.tx.description)} · ${money(o.outstanding, country)} outstanding</option>`).join('');
      }

      function bindEdit() {
        const form = comp.querySelector('#se-edit-form');
        const typeSel = comp.querySelector('#ef-type');
        const qty = comp.querySelector('#ef-qty');
        const price = comp.querySelector('#ef-price');
        const total = comp.querySelector('#ef-total');
        const tax = comp.querySelector('#ef-taxable');
        const taxWrap = comp.querySelector('#ef-tax-wrap');
        const creditWrap = comp.querySelector('#ef-credit-wrap');
        const customer = comp.querySelector('#ef-customer');
        const pm = comp.querySelector('#ef-pm');
        const err = comp.querySelector('#se-edit-error');
        // Keep the draft's original taxable choice when toggling to a non-taxable type and back.
        const taxDefault = tax.checked;

        const deriveTotal = () => {
          const q = qty.value.trim(); const p = price.value.trim();
          if (q !== '' && p !== '' && Number.isFinite(Number(q)) && Number.isFinite(Number(p))) {
            total.value = String(round2(Number(q) * Number(p)));
            total.readOnly = true;
          } else {
            total.readOnly = false;
          }
        };
        const onType = () => {
          const t = typeSel.value;
          comp.querySelector('#ef-category').value = KM.CATEGORY_BY_TYPE[t] || 'Other Transactions';
          const eligible = t === 'income' || t === 'refund';
          tax.disabled = !eligible;
          taxWrap.classList.toggle('is-disabled', !eligible);
          if (!eligible) tax.checked = false;
          else if (!tax.dataset.touched) tax.checked = taxDefault;
          creditWrap.hidden = t !== 'debt_payment';
          if (t === 'debt_payment') {
            // Ensure a non-credit payment method is selected for collections.
            if (pm.value === 'credit') pm.value = c.defaultPayment;
            populateCreditSelect(draft.relatedTransactionId);
          }
          // For credit sales, allow 'credit' payment method; for others it is irrelevant.
          Array.from(pm.options).forEach((opt) => { opt.disabled = (opt.value === 'credit' && t !== 'income'); });
          if (t !== 'income' && pm.value === 'credit') pm.value = c.defaultPayment;
        };
        typeSel.addEventListener('change', onType);
        tax.addEventListener('change', () => { tax.dataset.touched = '1'; });
        [qty, price].forEach((inp) => inp.addEventListener('input', deriveTotal));
        customer.addEventListener('input', () => { if (typeSel.value === 'debt_payment') populateCreditSelect(''); });
        onType();
        deriveTotal();

        // Editable receipt line-item table bindings
        const itemsBody = comp.querySelector('#ef-items-body');
        const itemsSumHint = comp.querySelector('#ef-items-sum-hint');
        const updateItemsHint = () => {
          if (!itemsBody || !itemsSumHint) return;
          const rows = Array.from(itemsBody.querySelectorAll('tr'));
          if (!rows.length) { itemsSumHint.textContent = 'No line items. Click “Add item” to record individual products.'; return; }
          let sum = 0; let mismatches = 0;
          rows.forEach((tr) => {
            const q = Number((tr.querySelector('.ef-item-qty') || {}).value);
            const p = Number((tr.querySelector('.ef-item-price') || {}).value);
            const lt = Number((tr.querySelector('.ef-item-total') || {}).value);
            if (Number.isFinite(lt)) sum += lt;
            if (Number.isFinite(q) && Number.isFinite(p) && Number.isFinite(lt) && Math.abs(q * p - lt) > Math.max(0.01, Math.abs(lt) * 0.005)) mismatches += 1;
          });
          itemsSumHint.textContent = `Line items subtotal: ${money(round2(sum), country)}${mismatches ? ` · ${mismatches} item${mismatches === 1 ? '' : 's'} need review (Qty × Unit Price ≠ Line Total)` : ''}`;
        };
        const bindItemRow = (tr) => {
          if (!tr) return;
          const qInp = tr.querySelector('.ef-item-qty');
          const pInp = tr.querySelector('.ef-item-price');
          const tInp = tr.querySelector('.ef-item-total');
          const rem = tr.querySelector('.ef-item-remove');
          const recalc = () => {
            if (tInp && tInp.dataset.manualTotal === '1') { updateItemsHint(); return; }
            const qv = qInp.value.trim(); const pv = pInp.value.trim();
            if (qv !== '' && pv !== '' && Number.isFinite(Number(qv)) && Number.isFinite(Number(pv))) {
              tInp.value = String(round2(Number(qv) * Number(pv)));
            }
            updateItemsHint();
          };
          if (qInp) qInp.addEventListener('input', recalc);
          if (pInp) pInp.addEventListener('input', recalc);
          if (tInp) tInp.addEventListener('input', () => { tInp.dataset.manualTotal = '1'; updateItemsHint(); });
          if (rem) rem.addEventListener('click', () => { tr.remove(); updateItemsHint(); });
        };
        if (itemsBody) {
          Array.from(itemsBody.querySelectorAll('tr')).forEach(bindItemRow);
          updateItemsHint();
          const addBtn = comp.querySelector('#ef-add-item');
          if (addBtn) addBtn.addEventListener('click', () => {
            const tr = document.createElement('tr');
            tr.dataset.efItemRow = String(Date.now());
            tr.innerHTML = `<td><input type="text" class="ef-item-name" maxlength="120" value="" placeholder="Item name" /></td>
              <td><input type="number" class="ef-item-qty num ta-right" min="0" step="any" value="1" /></td>
              <td><input type="number" class="ef-item-price num ta-right" min="0" step="any" value="" /></td>
              <td><input type="number" class="ef-item-total num ta-right" min="0" step="any" value="" /></td>
              <td><button type="button" class="icon-btn ef-item-remove" aria-label="Remove item">${KM.UI.icon('x', 14)}</button></td>`;
            itemsBody.appendChild(tr);
            bindItemRow(tr);
            updateItemsHint();
            const nameInp = tr.querySelector('.ef-item-name');
            if (nameInp) nameInp.focus();
          });
        }
        comp.querySelector('#se-edit-back').addEventListener('click', () => { stage = 'review'; renderComposer(); });

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          err.hidden = true;
          const t = typeSel.value;
          const qv = qty.value.trim(); const pv = price.value.trim();
          const qNum = qv === '' ? null : Number(qv); const pNum = pv === '' ? null : Number(pv);
          const computed = qNum !== null && pNum !== null && Number.isFinite(qNum) && Number.isFinite(pNum) ? round2(qNum * pNum) : null;
          const totalVal = computed !== null ? computed : (total.value.trim() === '' ? null : round2(Number(total.value)));
          if (totalVal !== null && (!Number.isFinite(totalVal) || totalVal <= 0)) { err.textContent = 'Enter a valid total amount greater than zero (or a quantity and unit price).'; err.hidden = false; return; }
          if ((qNum !== null && (!Number.isFinite(qNum) || qNum < 0)) || (pNum !== null && (!Number.isFinite(pNum) || pNum < 0))) { err.textContent = 'Quantity and unit price must be zero or more.'; err.hidden = false; return; }
          const fields = {
            type: t, description: comp.querySelector('#ef-desc').value.trim(), date: comp.querySelector('#ef-date').value || KM.DateUtil.today(),
            paymentMethod: pm.value, customer: customer.value.trim() || null, unit: comp.querySelector('#ef-unit').value.trim() || null,
            quantity: qNum, unitPrice: pNum, total: totalVal, taxable: tax.checked,
            notes: comp.querySelector('#ef-notes').value.trim() || null,
            relatedTransactionId: t === 'debt_payment' ? (comp.querySelector('#ef-related').value || null) : null
          };
          const merchantEl = comp.querySelector('#ef-merchant');
          if (merchantEl) fields.merchant = merchantEl.value.trim() || null;
          const manualEl = comp.querySelector('#ef-manual-verify');
          if (manualEl) fields.manuallyVerified = manualEl.checked;
          if (itemsBody && itemsBody.querySelectorAll) {
            const editedRows = Array.from(itemsBody.querySelectorAll('tr'));
            if (editedRows.length || (draft.receiptItems && draft.receiptItems.length)) {
              fields.receiptItems = editedRows.map((tr, idx) => {
                const name = ((tr.querySelector('.ef-item-name') || {}).value || '').trim();
                const qRaw = ((tr.querySelector('.ef-item-qty') || {}).value || '').trim();
                const pRaw = ((tr.querySelector('.ef-item-price') || {}).value || '').trim();
                const tRaw = ((tr.querySelector('.ef-item-total') || {}).value || '').trim();
                const q = qRaw === '' ? null : Number(qRaw);
                const p = pRaw === '' ? null : round2(Number(pRaw));
                const lt = tRaw === '' ? null : round2(Number(tRaw));
                const consistent = q !== null && p !== null && lt !== null && Math.abs(q * p - lt) <= Math.max(0.01, Math.abs(lt) * 0.005);
                return {
                  id: tr.dataset.itemId || `ri-edit-${idx + 1}`,
                  name,
                  quantity: q,
                  unitPrice: p,
                  lineTotal: lt,
                  rawText: tr.dataset.rawText || '',
                  manuallyVerified: Boolean(manualEl && manualEl.checked) || consistent,
                  extractionStatus: (q === null || p === null || lt === null) ? 'missing' : (consistent ? 'verified' : 'needs_review')
                };
              }).filter((it) => it.name);
            }
          }
          draft = rebuildAfterEdit(draft, state, country, fields);
          stage = 'review';
          renderComposer();
        });
      }

      /* ---------------------------- Success & save --------------------------- */
      function saveDraft() {
        try {
          const d = draft;
          const isImage = d.origin === 'image' && Boolean(d.extraction);
          const defaultNotes = isImage
            ? `Added from a receipt photo (reading accuracy ${Math.round(Number(d.extraction.confidence) || 0)}%). Details were checked before confirming.`
            : 'Added with KasMate Smart Draft.';
          const payload = {
            country, date: d.date, description: d.description, type: d.type, category: d.category,
            quantity: d.quantity, unitPrice: d.unitPrice, unit: d.unit, total: d.total, taxable: d.taxable,
            paymentMethod: d.paymentMethod, customer: d.customer, relatedTransactionId: d.relatedTransactionId,
            subcategory: d.subcategory, incoterm: d.incoterm, sourceText: d.rawInput, status: 'confirmed',
            needsConfirmationReason: d.needsConfirmation ? d.confirmationReasons.map((r) => r.title).join('; ') : null,
            notes: d.notes || defaultNotes
          };
          if (isImage && Array.isArray(d.receiptItems) && d.receiptItems.length) {
            payload.receiptItems = d.receiptItems.map((it, idx) => KM.ReceiptParser.serializeItem(it, idx));
            payload.receiptMeta = {
              merchant: d.merchant || null,
              subtotal: d.subtotal !== undefined ? d.subtotal : null,
              discount: d.discount !== undefined ? d.discount : null,
              tax: d.tax !== undefined ? d.tax : null,
              grandTotal: d.total !== undefined ? d.total : null,
              paymentMethod: d.paymentMethod || null
            };
          }
          const tx = KM.Transactions.add(state, payload);
          saved = { tx, draft: d };
          cancelOcr();
          clearImage();
          inputText = '';
          inputMode = 'describe';
          processing = false;
          stage = 'success';
          KM.App.refreshChrome();
          renderComposer();
          refreshQueue();
          const toastCopy = d.type === 'owner_deposit' ? 'Owner deposit recorded as equity — not revenue.' : d.type === 'owner_withdrawal' ? 'Personal withdrawal recorded — excluded from business expenses.' : d.type === 'debt_payment' ? 'Debt repayment linked to the open credit sale — not counted as new revenue.' : d.type === 'refund' ? 'Refund recorded — reduces revenue and cash.' : `Saved ${tx.id} to the ${c.name} cashbook.`;
          KM.UI.toast(toastCopy, { type: 'success', title: 'Saved to cashbook' });
        } catch (e) {
          console.error(e);
          KM.UI.toast(e.message || 'Could not save this transaction.', { type: 'error' });
          stage = 'review';
          renderComposer();
        }
      }

      function successHtml() {
        const tx = saved.tx;
        const semanticNote = tx.type === 'owner_deposit' ? 'Classified as owner equity. It adds to business cash but is excluded from revenue and taxable sales.'
          : tx.type === 'owner_withdrawal' ? 'Classified as a personal withdrawal. It reduces business cash but is never counted as a business expense or taxable sale.'
          : tx.type === 'debt_payment' ? 'Linked to an open credit sale. Cash increased and receivables decreased; revenue did not change.'
          : tx.type === 'refund' ? 'Recorded as a refund. Revenue and cash decreased; business expenses did not change.'
          : tx.type === 'expense' ? 'Recorded as a business expense. It reduces net profit and cash, outside taxable sales.'
          : tx.paymentMethod === 'credit' ? 'Recorded as a credit sale. Revenue increased, but cash will increase only when the customer pays.'
          : 'Recorded as sales revenue. Cash, revenue and (if taxable) taxable sales increased.';
        return `<div class="se-success">
          <div class="success-mark">${KM.UI.icon('check', 30)}</div>
          <span class="step-tag"><i>3</i> Saved</span>
          <h2>Saved to cashbook</h2>
          <p class="se-success-sub">${esc(semanticNote)}</p>
          <div class="success-receipt">
            <div class="receipt-top"><span class="receipt-ico tone-${KM.UI.typeTone(tx.type)}">${KM.UI.icon(KM.UI.typeIcon(tx.type), 19)}</span><div><strong>${esc(tx.description)}</strong><small>${esc(tx.id)} · ${KM.DateUtil.format(tx.date)} · ${esc(c.name)}</small></div><span class="receipt-amt num">${money(tx.total, country)}</span></div>
            <div class="receipt-grid">
              <div><small>TYPE</small><span>${esc(KM.UI.typeLabel(tx.type))}</span></div>
              <div><small>CATEGORY</small><span>${esc(tx.category)}</span></div>
              <div><small>PAYMENT</small><span>${esc(KM.UI.paymentLabel(tx.paymentMethod))}</span></div>
              <div><small>TAXABLE SALES</small><span>${tx.type === 'income' || tx.type === 'refund' ? (tx.taxable ? 'Yes' : 'No') : 'Outside tax base'}</span></div>
            </div>
          </div>
          <div class="success-actions">
            <button type="button" class="btn btn-primary" id="se-another">${KM.UI.icon('plus', 16)} Record another</button>
            <button type="button" class="btn btn-secondary" id="se-view-cashbook">${KM.UI.icon('book', 16)} View in cashbook</button>
            <button type="button" class="btn btn-ghost" id="se-view-dashboard">Back to dashboard ${KM.UI.icon('arrow-right', 15)}</button>
          </div>
          <p class="success-foot">Dashboard summaries, cash health, invoice tracker and tax estimates now include this confirmed record.</p>
        </div>`;
      }

      function bindSuccess() {
        comp.querySelector('#se-another').addEventListener('click', () => {
          stage = 'input'; draft = null; saved = null; inputText = ''; inputMode = 'describe';
          processing = false; clearImage(); focusInputAfter = true; renderComposer();
        });
        comp.querySelector('#se-view-cashbook').addEventListener('click', () => KM.App.navigate('cashbook'));
        comp.querySelector('#se-view-dashboard').addEventListener('click', () => KM.App.navigate('dashboard'));
      }

      function renderComposer(opts) {
        opts = opts || {};
        if (unmounted) return;
        if (stage === 'input') { comp.innerHTML = inputHtml(); processing = false; bindInput(); }
        else if (stage === 'ocr') { comp.innerHTML = ocrHtml(); bindOcrStage(); }
        else if (stage === 'review') { comp.innerHTML = reviewHtml(); bindReview(); }
        else if (stage === 'edit') { comp.innerHTML = editHtml(); bindEdit(); }
        else if (stage === 'success') { comp.innerHTML = successHtml(); bindSuccess(); }
        // Each stage replaces the whole composer; return the reader to its top so nothing is missed.
        if (opts.scroll !== false) { try { window.scrollTo(0, 0); } catch (_) { /* ignore */ } }
      }

      /* ------------------------------ Side queue ----------------------------- */
      function refreshQueue() {
        const q = root.querySelector('#se-queue');
        const count = root.querySelector('#se-queue-count');
        const pending = KM.Transactions.getPending(state, country);
        if (count) count.textContent = String(pending.length);
        if (!q) return;
        if (!pending.length) {
          q.innerHTML = `<div class="queue-empty"><span>${KM.UI.icon('check-circle', 22)}</span><div><strong>All clear</strong><p>No transactions are waiting for your confirmation in ${esc(c.name)}.</p></div></div>`;
          return;
        }
        q.innerHTML = `<div class="queue-list">${pending.map((t) => `<div class="queue-item">
          <span class="queue-ico tone-${KM.UI.typeTone(t.type)}">${KM.UI.icon(KM.UI.typeIcon(t.type), 16)}</span>
          <div class="queue-copy"><strong>${esc(t.description)}</strong><small>${money(t.total, country)} · ${KM.DateUtil.format(t.date)} · ${esc(KM.UI.typeLabel(t.type))}</small></div>
          <button type="button" class="btn btn-sm btn-secondary" data-queue-review="${esc(t.id)}">Review</button>
        </div>`).join('')}</div>`;
        q.querySelectorAll('[data-queue-review]').forEach((btn) => btn.addEventListener('click', () => {
          KM.App.openReviewModal(btn.dataset.queueReview, { onChanged: refreshQueue });
        }));
      }

      renderComposer();
      refreshQueue();
      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);

      return function cleanup() {
        unmounted = true;
        clearTimeout(parseTimer);
        cancelOcr();
        clearImage();
        root.removeEventListener('dragover', preventFileDrop);
        root.removeEventListener('drop', preventFileDrop);
      };
    }
  };

  KM.Views['smart-entry'] = SmartEntryView;
  KM.Views.smartEntry = SmartEntryView;
})();
