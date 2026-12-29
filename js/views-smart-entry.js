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

  function impactChipsHtml(impact, country) {
    const rows = [
      ['cash', 'Cash', impact.cash],
      ['revenue', 'Revenue', impact.revenue],
      ['expenses', 'Expenses', impact.expenses],
      ['taxableSales', 'Taxable sales', impact.taxableSales],
      ['receivables', 'Receivables', impact.receivables]
    ];
    return rows.map(([key, label, v]) => `<div class="impact-chip tone-${impactTone(key, v)}">
      <small>${esc(label)}</small><strong class="num">${v ? signed(v, country) : 'No change'}</strong>
    </div>`).join('');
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

  /* Re-validate a draft after the user edits structured fields. */
  function rebuildAfterEdit(draft, state, country, editedFields) {
    const c = KM.getCountry(country);
    const d = Object.assign({}, draft, editedFields, { country, currency: c.currency, currencyMismatch: false, paymentMethodAssumed: false });
    d.quantity = d.quantity === '' || d.quantity === null || d.quantity === undefined ? null : Number(d.quantity);
    d.unitPrice = d.unitPrice === '' || d.unitPrice === null || d.unitPrice === undefined ? null : Number(d.unitPrice);
    if (d.quantity !== null && d.unitPrice !== null) d.total = round2(d.quantity * d.unitPrice);
    else d.total = d.total === '' || d.total === null || d.total === undefined ? null : round2(Number(d.total));
    d.taxable = (d.type === 'income' || d.type === 'refund') ? Boolean(editedFields.taxable) : false;
    d.category = KM.CATEGORY_BY_TYPE[d.type] || 'Other Transactions';
    d.confirmationReasons = []; d.blockingIssues = []; d.issues = []; d.assumptions = []; d.missing = [];
    d.relatedTransactionId = null; d.appliedCredit = null;
    if (d.type === 'debt_payment' && d.paymentMethod === 'credit') d.paymentMethod = c.defaultPayment;

    const addBlock = (code, title, message, field) => {
      d.confirmationReasons.push({ code, title, message, blocking: true });
      d.blockingIssues.push({ field: field || code, message });
    };
    d.confirmationReasons.push({ code: 'edited', title: 'Details edited by you', message: 'You changed the extracted fields. Review the updated values and confirm to save them to the ledger.', blocking: false });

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
    if (d.type === 'income' && (!d.subcategory || d.subcategory === 'Unclassified')) d.subcategory = country === 'US' ? 'Export sales' : 'Retail sales';
    if (d.type === 'expense' && (!d.subcategory || d.subcategory === 'Unclassified')) d.subcategory = 'Other';

    if (d.incoterm && d.type !== 'income') d.incoterm = null;

    if (d.type !== 'other' && d.total > 0) {
      const dup = KM.Transactions.findDuplicate(state, { country, type: d.type, date: d.date, description: d.description, total: d.total, quantity: d.quantity });
      if (dup) {
        addBlock('duplicate', 'Possible duplicate transaction', `This looks identical to ${dup.id} (${dup.description}, ${money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Change the date or description if this is a separate transaction.`, 'duplicate');
      }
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
          eyebrow: `Smart Entry · ${esc(c.workspaceLabel)}`,
          title: 'Say it like you’d tell your bookkeeper.',
          subtitle: 'Describe a sale, expense, owner movement or debt collection in plain language. KasMate extracts structured fields, flags ambiguity, and waits for your confirmation before anything reaches the cashbook.',
          actions: `<span class="engine-pill">${KM.UI.icon('sparkles', 16)}<span>Local rules parser</span><em>v1.0</em></span>`
        })}
        <div class="se-layout">
          <section class="card se-composer-card enter-up" id="se-composer-card" aria-live="polite"></section>
          <aside class="se-side">
            <section class="card side-card enter-up">
              <div class="card-head"><div><h2 class="card-title">How KasMate handles your words</h2><p class="card-sub">Reading is assisted. Arithmetic and classification are fixed rules.</p></div></div>
              <ol class="pipeline">
                <li><span class="pipe-num">1</span><div><strong>Read locally</strong><p>Pattern rules extract type, item, quantity, price, payment method and currency cues.</p></div></li>
                <li><span class="pipe-num">2</span><div><strong>Check with you</strong><p>Ambiguous or high-impact entries surface a safety confirmation with the financial impact explained.</p></div></li>
                <li><span class="pipe-num">3</span><div><strong>Post to ledger</strong><p>Only confirmed records enter summaries, cash health and tax estimates. Nothing is saved before you confirm.</p></div></li>
              </ol>
              <div class="engine-note">
                <span class="engine-note-ico">${KM.UI.icon('info', 16)}</span>
                <p><strong>No external AI model is connected.</strong> This prototype uses deterministic JavaScript rules. A future Adaption Labs adapter can replace the extractor while keeping this confirmation flow.</p>
              </div>
            </section>
            <section class="card side-card enter-up">
              <div class="card-head"><div><h2 class="card-title">Pending confirmations</h2><p class="card-sub">${esc(c.name)} · excluded from summaries until approved</p></div><span class="count-pill" id="se-queue-count">0</span></div>
              <div id="se-queue"></div>
            </section>
            <section class="card side-card se-examples-card enter-up">
              <div class="card-head"><div><h2 class="card-title">Example inputs</h2><p class="card-sub">Click to load into the composer, then press Read transaction.</p></div></div>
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
      let draft = null;
      let saved = null;
      let inputText = '';
      let processing = false;
      let parseTimer = null;
      let unmounted = false;
      let parseCounter = 0;
      let focusInputAfter = true;

      /* ----------------------------- Input stage ----------------------------- */
      function inputHtml() {
        return `<form id="se-form" novalidate>
          <div class="se-stage-head">
            <span class="step-tag"><i>1</i> Describe</span>
            <span class="stage-hint">${esc(c.name)} workspace · ${c.currency}</span>
          </div>
          <label class="sr-only" for="se-input">Describe a transaction in plain language</label>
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
            <span class="se-engine-inline">${KM.UI.icon('lock', 14)} Deterministic extraction · no AI model connected</span>
            <button type="submit" class="btn btn-primary btn-lg" id="se-submit"><span class="btn-label">${KM.UI.icon('sparkles', 17)}<span>Read transaction</span></span><span class="btn-spinner" aria-hidden="true"></span></button>
          </div>
        </form>`;
      }

      function setProcessing(isProcessing) {
        processing = isProcessing;
        const btn = comp.querySelector('#se-submit');
        if (!btn) return;
        btn.classList.toggle('is-loading', isProcessing);
        btn.disabled = isProcessing;
        const label = btn.querySelector('.btn-label span:last-child');
        if (label) label.textContent = isProcessing ? 'Reading transaction…' : 'Read transaction';
      }

      function bindInput() {
        const form = comp.querySelector('#se-form');
        const ta = comp.querySelector('#se-input');
        const count = comp.querySelector('#se-count');
        const err = comp.querySelector('#se-inline-error');
        if (!form || !ta) return;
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
        if (focusInputAfter) { focusInputAfter = false; setTimeout(() => { try { ta.focus({ preventScroll: true }); } catch (_) { ta.focus(); } }, 30); }
      }

      function runParse(raw) {
        const token = ++parseCounter;
        setProcessing(true);
        const err = comp.querySelector('#se-inline-error');
        if (err) err.hidden = true;
        clearTimeout(parseTimer);
        // Brief, deliberate processing beat — no fake long AI wait.
        parseTimer = setTimeout(() => {
          if (unmounted || token !== parseCounter) return;
          try {
            draft = KM.Parser.parse(raw, { country, state, date: KM.DateUtil.today() });
            stage = 'review';
            renderComposer();
          } catch (e) {
            console.error(e);
            setProcessing(false);
            KM.UI.toast('Could not read that entry. Try rephrasing it.', { type: 'error' });
          }
        }, KM.Motion.isReduced() ? 40 : 380);
      }

      /* ----------------------------- Review stage ---------------------------- */
      function missingMark(field) { return draft.missing && draft.missing.includes(field); }
      function fieldBox(label, value, opts) {
        opts = opts || {};
        return `<div class="pv-field ${opts.missing ? 'is-missing' : ''} ${opts.wide ? 'span-2' : ''}">
          <small>${esc(label)}${opts.assumed ? ' <em class="assumed-tag">assumed</em>' : ''}</small>
          <strong>${value}</strong>
        </div>`;
      }

      function reviewHtml() {
        const d = draft;
        const totalText = d.total !== null && d.total !== undefined ? money(d.total, country) : 'Not determined';
        const qtyText = d.quantity !== null && d.quantity !== undefined ? `${+Number(d.quantity).toFixed(3)}${d.unit ? ' ' + esc(d.unit) : ''}` : 'Not stated';
        const priceText = d.unitPrice !== null && d.unitPrice !== undefined ? money(d.unitPrice, country) : 'Not stated';
        const pmLabel = KM.UI.paymentLabel(d.paymentMethod);
        const reasonCount = d.confirmationReasons.length;
        const blocking = d.blockingIssues.length > 0;
        const typeLabel = KM.UI.typeLabel(d.type);
        const taxableText = d.type === 'income' || d.type === 'refund'
          ? (d.taxable ? (d.country === 'US' ? 'No — US tax not modelled' : 'Yes — subject to configured demo rule') : 'No — excluded from taxable sales')
          : 'No — outside the tax base';

        const detailGrid = `<div class="pv-grid">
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

        const reasonsHtml = d.needsConfirmation ? `<div class="safety-panel ${blocking ? 'has-blocking' : ''}">
          <div class="safety-head">
            <span class="safety-ico">${KM.UI.icon(blocking ? 'shield-alert' : 'shield', 21)}</span>
            <div><span class="safety-kicker">SAFETY CONFIRMATION${blocking ? ' · RESOLVE BEFORE SAVING' : ''}</span><h3>${blocking ? 'Check these points before this touches your books' : 'Confirm before this touches your books'}</h3></div>
            <span class="badge ${blocking ? 'badge-rose' : 'badge-amber'}">${reasonCount} check${reasonCount === 1 ? '' : 's'}</span>
          </div>
          <div class="safety-type-row">
            <div><small>DETECTED TYPE</small><strong>${esc(typeLabel)}</strong></div>
            <div><small>SUGGESTED INTERPRETATION</small><strong>${esc(d.suggestion)}</strong></div>
          </div>
          <ul class="safety-reasons">
            ${d.confirmationReasons.map((r) => `<li class="${r.blocking ? 'is-blocking' : ''}">
              <span class="reason-ico">${KM.UI.icon(r.blocking ? 'alert-triangle' : 'info', 16)}</span>
              <div><strong>${esc(r.title)}${r.blocking ? ' <em class="block-tag">Blocking</em>' : ''}</strong><p>${esc(r.message)}</p></div>
            </li>`).join('')}
          </ul>
          <div class="impact-block">
            <small>POTENTIAL FINANCIAL IMPACT · IF CONFIRMED</small>
            <div class="impact-chips">${impactChipsHtml(d.impact, country)}</div>
          </div>
        </div>` : `<div class="clear-panel">
          <span class="clear-ico">${KM.UI.icon('check-circle', 20)}</span>
          <div><strong>Clear record — ready for your confirmation</strong><p>Local rules extracted every essential field. You still decide before anything is posted to the cashbook.</p></div>
        </div>`;

        const assumptionsHtml = d.assumptions && d.assumptions.length ? `<div class="assumption-box">
          <strong>${KM.UI.icon('info', 15)} Assumptions surfaced</strong>
          <ul>${d.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
        </div>` : '';

        return `<div class="se-review">
          <div class="se-stage-head">
            <span class="step-tag"><i>2</i> Review</span>
            <button type="button" class="link-btn" id="se-start-over">${KM.UI.icon('refresh', 14)} Start over</button>
          </div>
          <div class="se-quote">
            <span class="quote-mark">“</span>
            <div><small>ORIGINAL INPUT · ${esc(c.name)} workspace</small><p>${esc(d.rawInput)}</p></div>
          </div>
          ${reasonsHtml}
          <div class="pv-section-head">
            <h3>Structured transaction preview</h3>
            <span class="pv-engine">${KM.UI.icon('sparkles', 13)} Local deterministic parser · ${esc(d.parserVersion || '1.0.0')}</span>
          </div>
          ${detailGrid}
          ${assumptionsHtml}
          <div class="se-review-foot">
            <div class="se-foot-left">
              ${d.canConfirm ? `<span class="se-save-note">${KM.UI.icon('shield', 15)} Nothing is saved until you confirm.</span>` : `<span class="se-block-note">${KM.UI.icon('lock', 15)} Resolve the blocking check${d.blockingIssues.length === 1 ? '' : 's'} with Edit details before saving.</span>`}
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
        const leave = () => { stage = 'input'; draft = null; inputText = ''; focusInputAfter = true; renderComposer(); };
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
        const typeOptions = Object.keys(KM.TRANSACTION_TYPES).map((k) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${esc(KM.TRANSACTION_TYPES[k].label)}</option>`).join('');
        const pmOptions = Object.keys(KM.PAYMENT_METHODS).filter((k) => !(k === 'credit' && d.type === 'debt_payment')).map((k) => `<option value="${k}" ${d.paymentMethod === k ? 'selected' : ''}>${esc(KM.PAYMENT_METHODS[k].label)}</option>`).join('');
        return `<form id="se-edit-form" class="se-edit" novalidate>
          <div class="se-stage-head">
            <span class="step-tag"><i>2</i> Edit details</span>
            <span class="stage-hint">Currency locked to ${c.currency} · country ${esc(c.name)}</span>
          </div>
          <div class="edit-origin">Original input: <q>${esc(d.rawInput)}</q></div>
          <div class="form-grid form-grid-3">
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
              <label class="check-field" id="ef-tax-wrap"><input type="checkbox" id="ef-taxable" ${d.taxable ? 'checked' : ''} ${d.type === 'income' || d.type === 'refund' ? '' : 'disabled'} /><span><strong>Taxable sale</strong><small>Only applies to Sales and Refunds. ${country === 'US' ? 'US tax is not modelled in this demo.' : 'Subject to the configured demo rule.'}</small></span></label>
            </div>
            <label class="field span-3" id="ef-credit-wrap" hidden><span>Related open credit sale <em>*</em></span><select id="ef-related"></select><small class="field-hint" id="ef-credit-hint"></small></label>
            <label class="field span-3"><span>Notes (optional)</span><input type="text" id="ef-notes" maxlength="500" value="${esc(d.notes || '')}" placeholder="Any context for your accountant" /></label>
          </div>
          <p class="se-inline-error" id="se-edit-error" hidden></p>
          <div class="se-review-foot">
            <div class="se-foot-left"><span class="se-save-note">${KM.UI.icon('lock', 15)} Currency cannot be changed here. Switch the country workspace to record in another currency.</span></div>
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
          draft = rebuildAfterEdit(draft, state, country, fields);
          stage = 'review';
          renderComposer();
        });
      }

      /* ---------------------------- Success & save --------------------------- */
      function saveDraft() {
        try {
          const d = draft;
          const tx = KM.Transactions.add(state, {
            country, date: d.date, description: d.description, type: d.type, category: d.category,
            quantity: d.quantity, unitPrice: d.unitPrice, unit: d.unit, total: d.total, taxable: d.taxable,
            paymentMethod: d.paymentMethod, customer: d.customer, relatedTransactionId: d.relatedTransactionId,
            subcategory: d.subcategory, incoterm: d.incoterm, sourceText: d.rawInput, status: 'confirmed',
            needsConfirmationReason: d.needsConfirmation ? d.confirmationReasons.map((r) => r.title).join('; ') : null,
            notes: d.notes || 'Created with Smart Entry (local deterministic parser v1.0).'
          });
          saved = { tx, draft: d };
          stage = 'success';
          inputText = '';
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
        comp.querySelector('#se-another').addEventListener('click', () => { stage = 'input'; draft = null; saved = null; inputText = ''; focusInputAfter = true; renderComposer(); });
        comp.querySelector('#se-view-cashbook').addEventListener('click', () => KM.App.navigate('cashbook'));
        comp.querySelector('#se-view-dashboard').addEventListener('click', () => KM.App.navigate('dashboard'));
      }

      function renderComposer() {
        if (unmounted) return;
        if (stage === 'input') { comp.innerHTML = inputHtml(); setProcessing(false); bindInput(); }
        else if (stage === 'review') { comp.innerHTML = reviewHtml(); bindReview(); }
        else if (stage === 'edit') { comp.innerHTML = editHtml(); bindEdit(); }
        else if (stage === 'success') { comp.innerHTML = successHtml(); bindSuccess(); }
        // Each stage replaces the whole composer; return the reader to its top so nothing is missed.
        try { window.scrollTo(0, 0); } catch (_) { /* ignore */ }
      }

      /* ------------------------------ Side queue ----------------------------- */
      function refreshQueue() {
        const q = root.querySelector('#se-queue');
        const count = root.querySelector('#se-queue-count');
        const pending = KM.Transactions.getPending(state, country);
        if (count) count.textContent = String(pending.length);
        if (!q) return;
        if (!pending.length) {
          q.innerHTML = `<div class="queue-empty"><span>${KM.UI.icon('check-circle', 22)}</span><div><strong>All clear</strong><p>No transactions are waiting for safety confirmation in ${esc(c.name)}.</p></div></div>`;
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
      };
    }
  };

  KM.Views['smart-entry'] = SmartEntryView;
  KM.Views.smartEntry = SmartEntryView;
})();
