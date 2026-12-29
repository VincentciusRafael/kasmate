/* KasMate — Cashbook: filters, pagination, CRUD, detail, safety review & edit modals */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  KM.Views = KM.Views || {};
  const esc = (s) => KM.UI.esc(s);
  const money = (v, c) => KM.Format.money(v, c);
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const PAGE_SIZE = 8;

  /* --------------------------- Shared tx helpers --------------------------- */
  function cashSign(type) {
    if (type === 'income' || type === 'owner_deposit' || type === 'debt_payment') return '+';
    if (type === 'expense' || type === 'owner_withdrawal' || type === 'refund') return '−';
    return '';
  }

  function txImpact(tx) {
    const t = Number(tx.total) || 0; const imp = { cash: 0, revenue: 0, expenses: 0, taxableSales: 0, receivables: 0 };
    if (tx.type === 'income') { imp.cash = tx.paymentMethod === 'credit' ? 0 : t; imp.revenue = t; imp.taxableSales = tx.taxable ? t : 0; if (tx.paymentMethod === 'credit') imp.receivables = t; }
    else if (tx.type === 'expense') { imp.cash = -t; imp.expenses = t; }
    else if (tx.type === 'owner_deposit') imp.cash = t;
    else if (tx.type === 'owner_withdrawal') imp.cash = -t;
    else if (tx.type === 'debt_payment') { imp.cash = t; imp.receivables = -t; }
    else if (tx.type === 'refund') { imp.cash = -t; imp.revenue = -t; imp.taxableSales = tx.taxable ? -t : 0; }
    return imp;
  }

  function impactTone(key, v) {
    if (!v) return 'zero';
    if (key === 'expenses') return v > 0 ? 'amber' : 'emerald';
    if (key === 'receivables') return v > 0 ? 'blue' : 'emerald';
    return v > 0 ? 'emerald' : 'rose';
  }

  function impactChipsHtml(tx) {
    const imp = txImpact(tx);
    const rows = [['cash', 'Cash', imp.cash], ['revenue', 'Revenue', imp.revenue], ['expenses', 'Expenses', imp.expenses], ['taxableSales', 'Taxable sales', imp.taxableSales], ['receivables', 'Receivables', imp.receivables]];
    return rows.map(([key, label, v]) => `<div class="impact-chip tone-${impactTone(key, v)}"><small>${esc(label)}</small><strong class="num">${v ? KM.Format.signedMoney(v, tx.country) : 'No change'}</strong></div>`).join('');
  }

  function semanticReason(tx) {
    switch (tx.type) {
      case 'owner_deposit': return 'Owner contributions add to business cash and owner equity. They are never classified as business revenue or taxable sales.';
      case 'owner_withdrawal': return 'Money withdrawn for personal use reduces business cash and owner equity. It is not a business expense, so it never reduces net profit and is excluded from taxable sales.';
      case 'debt_payment': return 'Collecting an open receivable increases cash and reduces outstanding customer credit. It must not be counted as new revenue.';
      case 'refund': return 'A refund reduces revenue and cash. It is never counted as a business expense. Taxable refunds also reduce taxable revenue.';
      case 'income': return tx.paymentMethod === 'credit' ? 'A credit sale recognises revenue now, but cash is not received until the customer pays. It creates a customer receivable.' : 'This sales entry increases cash, revenue and — if marked taxable — taxable sales.';
      case 'expense': return 'This business expense reduces cash and net profit. It sits outside taxable sales.';
      default: return 'This entry is unclassified and will remain outside financial summaries until its type is corrected.';
    }
  }

  function suggestionFor(tx) {
    const pm = KM.UI.paymentLabel(tx.paymentMethod);
    switch (tx.type) {
      case 'owner_deposit': return 'Record as Owner Deposit (equity) · not revenue · excluded from taxable sales';
      case 'owner_withdrawal': return 'Record as Personal Withdrawal · not a business expense · excluded from taxable sales';
      case 'debt_payment': return `Apply against an open credit sale · not revenue · ${pm}`;
      case 'refund': return `Record as Refund · reduces revenue and cash · ${tx.taxable ? 'reduces taxable sales' : 'non-taxable'}`;
      case 'income': return `Record as Sales · ${tx.taxable ? 'taxable' : 'non-taxable'} · ${pm}`;
      case 'expense': return `Record as Business Expense · ${tx.subcategory || 'Other'} · outside taxable sales`;
      default: return 'Edit and choose the correct transaction type before confirming';
    }
  }

  function openCreditsExcluding(state, country, customer, excludeTx) {
    const key = String(customer || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const credits = state.transactions.filter((t) => t.country === country && t.status === 'confirmed' && t.type === 'income' && t.paymentMethod === 'credit');
    const payments = state.transactions.filter((t) => t.country === country && t.status === 'confirmed' && t.type === 'debt_payment' && (!excludeTx || t.id !== excludeTx.id));
    return credits.map((c) => {
      const paid = payments.filter((p) => p.relatedTransactionId === c.id || (!p.relatedTransactionId && String(p.customer || '').toLowerCase() === String(c.customer || '').toLowerCase())).reduce((s, p) => s + p.total, 0);
      return { tx: c, outstanding: round2(c.total - paid), key: String(c.customer || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() };
    }).filter((o) => o.outstanding > 0.005 && (!key || o.key === key)).sort((a, b) => a.tx.date.localeCompare(b.tx.date));
  }

  function fillCreditSelect(sel, hintEl, state, country, customer, excludeTx, preferred) {
    if (!sel) return;
    const open = openCreditsExcluding(state, country, customer, excludeTx);
    const all = open.length ? open : openCreditsExcluding(state, country, '', excludeTx);
    if (!all.length) {
      sel.innerHTML = `<option value="">No open credit sales${customer ? ' for ' + esc(customer) : ''}</option>`;
      sel.disabled = true;
      if (hintEl) hintEl.textContent = 'No open credit sales in this workspace. A debt repayment cannot be recorded without one — record the original credit sale first (payment method: Credit) or choose another type.';
      return;
    }
    sel.disabled = false;
    sel.innerHTML = `<option value="">Select an open credit sale…</option>` + all.map((o) => `<option value="${esc(o.tx.id)}" ${preferred === o.tx.id ? 'selected' : ''}>${esc(o.tx.customer || 'Customer')} — ${esc(o.tx.description)} · ${money(o.outstanding, country)} open</option>`).join('');
    if (hintEl) hintEl.textContent = 'Repayments are never counted as new revenue and cannot exceed the open balance.';
  }

  /* ------------------------------ Add/Edit form ----------------------------- */
  function formHtml(state, tx, country, opts) {
    const c = KM.getCountry(country);
    const isEdit = Boolean(tx);
    const addMode = !isEdit;
    const locked = Boolean(tx && tx.invoiceId);
    const d = tx || {
      type: 'income', date: KM.DateUtil.today(), description: '', quantity: null, unitPrice: null, unit: null, total: null,
      paymentMethod: c.defaultPayment, taxable: country !== 'US', customer: '', subcategory: '', notes: '', relatedTransactionId: null
    };
    const typeOptions = Object.keys(KM.TRANSACTION_TYPES).map((k) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${esc(KM.TRANSACTION_TYPES[k].label)}</option>`).join('');
    const pmOptions = Object.keys(KM.PAYMENT_METHODS).map((k) => `<option value="${k}" ${d.paymentMethod === k ? 'selected' : ''}>${esc(KM.PAYMENT_METHODS[k].label)}</option>`).join('');
    const lockedAttr = locked ? 'disabled' : '';
    return `<form id="tx-form" class="tx-form" novalidate>
      ${locked ? `<div class="form-banner info">${KM.UI.icon('receipt', 17)}<div><strong>Linked to invoice ${esc(tx.invoiceId)}</strong><p>Amount, description and tax fields are managed by the invoice. You can still edit the payment date, method and notes. To change the amount, mark the invoice unpaid first.</p></div></div>` : ''}
      ${tx && tx.status === 'pending' ? `<div class="form-banner warning">${KM.UI.icon('shield-alert', 17)}<div><strong>Waiting for safety confirmation</strong><p>This record is currently excluded from every summary. Saving changes keeps it pending; “Confirm &amp; save” posts it to the ledger.</p></div></div>` : ''}
      <div class="form-grid form-grid-3">
        <label class="field span-3"><span>Description <em>*</em></span><input type="text" id="tf-desc" maxlength="220" value="${esc(d.description)}" placeholder="e.g. Sold 15 iced coffees" ${locked ? 'disabled' : ''} data-autofocus /></label>
        <label class="field"><span>Transaction type <em>*</em></span><select id="tf-type" ${locked ? 'disabled' : ''}>${typeOptions}</select></label>
        <label class="field"><span>Category (derived)</span><input type="text" id="tf-category" value="${esc(KM.CATEGORY_BY_TYPE[d.type])}" readonly tabindex="-1" /></label>
        <label class="field"><span>Date <em>*</em></span><input type="date" id="tf-date" value="${esc(d.date)}" /></label>
        <label class="field"><span>Payment method</span><select id="tf-pm">${pmOptions}</select></label>
        <label class="field"><span>Country / currency</span><input type="text" value="${esc(c.name)} · ${c.currency}" readonly tabindex="-1" /></label>
        <label class="field"><span>Customer (optional)</span><input type="text" id="tf-customer" maxlength="120" value="${esc(d.customer || '')}" placeholder="e.g. Sharma Ji" ${locked ? 'disabled' : ''} /></label>
        <label class="field"><span>Quantity</span><input type="number" id="tf-qty" min="0" step="any" value="${d.quantity !== null && d.quantity !== undefined ? esc(d.quantity) : ''}" placeholder="e.g. 15" ${locked ? 'disabled' : ''} /></label>
        <label class="field"><span>Unit (optional)</span><input type="text" id="tf-unit" maxlength="24" value="${esc(d.unit || '')}" placeholder="e.g. bags" ${locked ? 'disabled' : ''} /></label>
        <label class="field"><span>Unit price (${c.currency})</span><input type="number" id="tf-price" min="0" step="any" value="${d.unitPrice !== null && d.unitPrice !== undefined ? esc(d.unitPrice) : ''}" placeholder="e.g. 20000" ${locked ? 'disabled' : ''} /></label>
        <label class="field"><span>Total amount (${c.currency}) <em>*</em></span><input type="number" id="tf-total" min="0" step="any" value="${d.total !== null && d.total !== undefined ? esc(d.total) : ''}" placeholder="Auto: quantity × unit price" ${locked ? 'disabled' : ''} /></label>
        <label class="field"><span>Subcategory (optional)</span><input type="text" id="tf-subcategory" maxlength="60" value="${esc(d.subcategory || '')}" placeholder="e.g. Packaging" ${locked ? 'disabled' : ''} /></label>
        <div class="field span-3" id="tf-tax-wrap"><label class="check-field"><input type="checkbox" id="tf-taxable" ${d.taxable ? 'checked' : ''} ${(d.type === 'income' || d.type === 'refund') && !locked ? '' : 'disabled'} /><span><strong>Taxable sale</strong><small>Only applies to Sales and Refunds. Owner movements, debt collections and business expenses are never taxable sales.</small></span></label></div>
        <label class="field span-3" id="tf-credit-wrap" ${d.type === 'debt_payment' ? '' : 'hidden'}><span>Open credit sale <em>*</em></span><select id="tf-related" ${locked ? 'disabled' : ''}></select><small class="field-hint" id="tf-credit-hint"></small></label>
        <label class="field span-3"><span>Notes (optional)</span><input type="text" id="tf-notes" maxlength="500" value="${esc(d.notes || '')}" placeholder="Context for your accountant or future self" /></label>
      </div>
      <p class="form-error" id="tf-error" hidden></p>
    </form>`;
  }

  function bindForm(panel, api, state, tx, country, opts) {
    const c = KM.getCountry(country);
    const isEdit = Boolean(tx);
    const q = (id) => panel.querySelector('#' + id);
    const typeSel = q('tf-type'), catInput = q('tf-category'), qty = q('tf-qty'), price = q('tf-price'), total = q('tf-total');
    const tax = q('tf-taxable'), taxWrap = q('tf-tax-wrap'), creditWrap = q('tf-credit-wrap'), related = q('tf-related'), creditHint = q('tf-credit-hint');
    const pm = q('tf-pm'), customer = q('tf-customer'), err = q('tf-error');
    const locked = Boolean(tx && tx.invoiceId);
    // Remember the initial taxable choice so toggling to a non-taxable type and back does not silently clear it.
    const taxDefault = tax.checked;

    const deriveTotal = () => {
      if (locked) return;
      const qv = qty.value.trim(), pv = price.value.trim();
      if (qv !== '' && pv !== '' && Number.isFinite(Number(qv)) && Number.isFinite(Number(pv))) { total.value = String(round2(Number(qv) * Number(pv))); total.readOnly = true; }
      else total.readOnly = false;
    };
    const syncType = () => {
      const t = typeSel.value;
      catInput.value = KM.CATEGORY_BY_TYPE[t] || 'Other Transactions';
      const eligible = t === 'income' || t === 'refund';
      tax.disabled = locked || !eligible;
      taxWrap.classList.toggle('is-disabled', !eligible);
      if (!eligible) tax.checked = false;
      else if (!tax.dataset.touched) tax.checked = taxDefault;
      if (t === 'income' && pm.value === 'credit' && country === 'US') { /* allowed */ }
      Array.from(pm.options).forEach((opt) => { opt.disabled = (opt.value === 'credit' && t !== 'income'); });
      if (t !== 'income' && pm.value === 'credit') pm.value = c.defaultPayment;
      creditWrap.hidden = t !== 'debt_payment';
      if (t === 'debt_payment') {
        if (pm.value === 'credit') pm.value = c.defaultPayment;
        fillCreditSelect(related, creditHint, state, country, customer.value.trim(), tx || null, (tx && tx.relatedTransactionId) || '');
      }
    };
    if (!locked) {
      typeSel.addEventListener('change', syncType);
      tax.addEventListener('change', () => { tax.dataset.touched = '1'; });
      [qty, price].forEach((inp) => inp.addEventListener('input', deriveTotal));
      customer.addEventListener('input', () => { if (typeSel.value === 'debt_payment') fillCreditSelect(related, creditHint, state, country, customer.value.trim(), tx || null, related.value || ''); });
      if (isEdit) total.addEventListener('input', () => { const qv = qty.value.trim(), pv = price.value.trim(); if (!(qv !== '' && pv !== '')) total.readOnly = false; });
    } else {
      Array.from(pm.options).forEach((opt) => { opt.disabled = false; });
    }
    if (typeSel.value === 'debt_payment') fillCreditSelect(related, creditHint, state, country, customer.value.trim(), tx || null, (tx && tx.relatedTransactionId) || '');
    deriveTotal();

    async function save(confirmPending) {
      err.hidden = true;
      const showErr = (msg) => { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); };
      const type = typeSel.value;
      const t = typeSel.value;
      const qv = qty.value.trim(), pv = price.value.trim();
      const qNum = qv === '' ? null : Number(qv), pNum = pv === '' ? null : Number(pv);
      const computed = qNum !== null && pNum !== null && Number.isFinite(qNum) && Number.isFinite(pNum) ? round2(qNum * pNum) : null;
      const totalVal = computed !== null ? computed : (total.value.trim() === '' ? null : round2(Number(total.value)));
      const dateVal = q('tf-date').value || KM.DateUtil.today();
      const description = q('tf-desc').value.trim();
      if (!description) return showErr('Description is required.');
      if (!dateVal) return showErr('Choose a date.');
      if (qNum !== null && (!Number.isFinite(qNum) || qNum < 0)) return showErr('Quantity must be zero or more.');
      if (pNum !== null && (!Number.isFinite(pNum) || pNum < 0)) return showErr('Unit price must be zero or more.');
      if (totalVal === null || !Number.isFinite(totalVal) || totalVal <= 0) return showErr('Enter a quantity and unit price, or a total amount greater than zero.');
      const payload = {
        type, date: dateVal, description, quantity: qNum, unitPrice: pNum, unit: q('tf-unit').value.trim() || null, total: totalVal,
        paymentMethod: pm.value, customer: customer.value.trim() || null, subcategory: q('tf-subcategory').value.trim() || (type === 'income' && country === 'US' ? 'Export sales' : null),
        taxable: (type === 'income' || type === 'refund') ? tax.checked : false, notes: q('tf-notes').value.trim() || null
      };
      if (type === 'debt_payment') {
        const open = openCreditsExcluding(state, country, payload.customer || '', tx || null);
        const rel = related.value;
        const match = open.find((o) => o.tx.id === rel);
        if (!match) return showErr('Select an open credit sale for this customer debt repayment. Debt collections must never be recorded as new revenue.');
        if (payload.total > match.outstanding + 0.005) return showErr(`Repayment cannot exceed the open balance of ${money(match.outstanding, country)} for ${match.tx.customer || 'this customer'}.`);
        payload.relatedTransactionId = match.tx.id;
        payload.customer = payload.customer || match.tx.customer || null;
        payload.subcategory = 'Receivable collection';
      } else {
        payload.relatedTransactionId = null;
      }
      if (type === 'income' && country === 'US') payload.subcategory = payload.subcategory || 'Export sales';
      if (type === 'expense' && !payload.subcategory) payload.subcategory = 'Other';
      // Duplicate protection (never silently allow duplicates)
      const dup = KM.Transactions.findDuplicate(state, { country, type, date: dateVal, description, total: totalVal, quantity: qNum }, isEdit ? tx.id : null);
      if (dup) return showErr(`Possible duplicate of ${dup.id} (${dup.description}, ${money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Change the date or description if this is a separate transaction.`);

      try {
        let savedTx;
        if (isEdit) {
          savedTx = KM.Transactions.update(state, tx.id, payload);
          if (tx.status === 'pending' && confirmPending) savedTx = KM.Transactions.confirm(state, tx.id);
        } else {
          savedTx = KM.Transactions.add(state, Object.assign({ country, status: 'confirmed', sourceText: null }, payload));
        }
        api.close(true);
        KM.App.refreshChrome();
        KM.UI.toast(
          tx && tx.status === 'pending' && !confirmPending ? 'Changes saved. The record is still pending and excluded from summaries.' : confirmPending ? (isEdit ? 'Transaction updated and confirmed.' : 'Transaction added to cashbook.') : (isEdit ? 'Transaction updated.' : 'Transaction added to cashbook.'),
          { type: 'success', title: tx && tx.status === 'pending' && !confirmPending ? 'Saved as pending' : 'Cashbook updated' }
        );
        if (typeof opts.onSaved === 'function') opts.onSaved(savedTx);
        else KM.App.refreshView({ animate: false });
      } catch (e) {
        console.error(e); showErr(e.message || 'Could not save this transaction.');
      }
    }

    panel.querySelector('#tx-cancel').addEventListener('click', () => api.close());
    const savePendingBtn = panel.querySelector('#tx-save-pending');
    if (savePendingBtn) savePendingBtn.addEventListener('click', () => save(false));
    const saveBtn = panel.querySelector('#tx-save');
    if (saveBtn) saveBtn.addEventListener('click', () => save(Boolean(saveBtn.dataset.confirm === '1')));
  }

  function openAddModal(opts) {
    opts = opts || {};
    const state = KM.state; const country = state.app.activeCountry; const c = KM.getCountry(country);
    const api = KM.UI.openModal({
      title: 'Add transaction', eyebrow: `${c.name} workspace · ${c.currency}`, icon: 'plus', iconTone: 'emerald', size: 'lg',
      subtitle: 'Record a structured entry directly. Currency is locked to the active workspace so currencies never mix.',
      body: formHtml(state, null, country, opts),
      footer: `<button type="button" class="btn btn-ghost" id="tx-cancel">Cancel</button><button type="button" class="btn btn-primary" id="tx-save">${KM.UI.icon('check', 16)} Add transaction</button>`,
      onMount(panel, modal) { bindForm(panel, modal, state, null, country, opts); const f = panel.querySelector('#tf-desc'); if (f) setTimeout(() => f.focus(), 40); }
    });
    return api;
  }

  function openEditModal(id, opts) {
    opts = opts || {};
    const state = KM.state; const tx = KM.Transactions.getById(state, id);
    if (!tx) { KM.UI.toast('Transaction not found.', { type: 'error' }); return null; }
    const country = tx.country; const c = KM.getCountry(country);
    const pending = tx.status === 'pending';
    const footer = `<button type="button" class="btn btn-ghost" id="tx-cancel">Cancel</button>
      ${pending ? `<button type="button" class="btn btn-secondary" id="tx-save-pending">Save only</button><button type="button" class="btn btn-primary" id="tx-save" data-confirm="1">${KM.UI.icon('shield', 16)} Confirm &amp; save</button>`
        : `<button type="button" class="btn btn-primary" id="tx-save">${KM.UI.icon('check', 16)} Save changes</button>`}`;
    return KM.UI.openModal({
      title: 'Edit transaction', eyebrow: `${tx.id} · ${c.name} · ${c.currency}`, icon: 'edit', iconTone: 'navy', size: 'lg',
      subtitle: tx.invoiceId ? 'This entry is linked to an invoice.' : 'Update the record. Classification rules are re-applied on save.',
      body: formHtml(state, tx, country, opts), footer,
      onMount(panel, modal) { bindForm(panel, modal, state, tx, country, opts); }
    });
  }

  /* ------------------------------ Detail modal ------------------------------ */
  function openDetailModal(id, opts) {
    opts = opts || {};
    const state = KM.state; const tx = KM.Transactions.getById(state, id);
    if (!tx) { KM.UI.toast('Transaction not found.', { type: 'error' }); return; }
    if (tx.status === 'pending') { openReviewModal(id, opts); return; }
    const c = KM.getCountry(tx.country);
    const tone = KM.UI.typeTone(tx.type);
    const rows = [
      ['Transaction ID', tx.id], ['Date', KM.DateUtil.format(tx.date)], ['Country', c.name], ['Currency', tx.currency],
      ['Type', KM.UI.typeLabel(tx.type)], ['Category', tx.category], ['Subcategory', tx.subcategory || '—'],
      ['Quantity', tx.quantity !== null && tx.quantity !== undefined ? `${+Number(tx.quantity).toFixed(3)}${tx.unit ? ' ' + tx.unit : ''}` : '—'],
      ['Unit price', tx.unitPrice !== null && tx.unitPrice !== undefined ? money(tx.unitPrice, tx.country) : '—'],
      ['Payment method', KM.UI.paymentLabel(tx.paymentMethod)],
      ['Taxable status', (tx.type === 'income' || tx.type === 'refund') ? (tx.taxable ? 'Taxable' : 'Non-taxable') : 'Outside tax base'],
      ['Customer', tx.customer || '—'], ['Invoice reference', tx.invoiceId || '—']
    ];
    const body = `<div class="detail-top">
        <span class="tx-ico lg tone-${tone}">${KM.UI.icon(KM.UI.typeIcon(tx.type), 22)}</span>
        <div class="detail-title"><h3>${esc(tx.description)}</h3><div class="detail-badges">${KM.UI.txStatusBadge(tx)} ${KM.UI.taxBadge(tx)}</div></div>
        <div class="detail-amount num tone-${tone}">${cashSign(tx.type)}${money(tx.total, tx.country)}</div>
      </div>
      <div class="detail-grid">${rows.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>
      ${tx.sourceText ? `<div class="detail-source"><small>ORIGINAL SMART ENTRY INPUT</small><p>“${esc(tx.sourceText)}”</p></div>` : ''}
      ${tx.notes ? `<div class="detail-note">${KM.UI.icon('info', 15)}<span>${esc(tx.notes)}</span></div>` : ''}
      <div class="detail-impact"><small>FINANCIAL IMPACT WHEN CONFIRMED</small><div class="impact-chips">${impactChipsHtml(tx)}</div></div>`;
    KM.UI.openModal({
      title: 'Transaction details', eyebrow: `${tx.id} · confirmed`, icon: KM.UI.typeIcon(tx.type), iconTone: tone, size: 'md', body,
      footer: `<button type="button" class="btn btn-ghost btn-danger-text" id="td-delete">${KM.UI.icon('trash', 16)} Delete</button>
        <div class="modal-foot-right"><button type="button" class="btn btn-secondary" id="td-edit">${KM.UI.icon('edit', 16)} Edit</button><button type="button" class="btn btn-primary" data-modal-close>Close</button></div>`,
      onMount(panel, api) {
        panel.querySelector('#td-edit').addEventListener('click', () => { api.close(true); openEditModal(tx.id, opts); });
        panel.querySelector('#td-delete').addEventListener('click', () => { api.close(true); confirmDeleteTx(tx.id, opts); });
      }
    });
  }

  async function confirmDeleteTx(id, opts) {
    opts = opts || {};
    const state = KM.state; const tx = KM.Transactions.getById(state, id);
    if (!tx) return;
    const linkedNote = tx.invoiceId ? `<p class="confirm-warn">${KM.UI.icon('alert-triangle', 15)} This entry was created from invoice <strong>${esc(tx.invoiceId)}</strong>. Deleting it will mark that invoice as <strong>unpaid</strong> so the ledger stays consistent.</p>` : '';
    const ok = await KM.UI.confirm({
      title: 'Delete this transaction?', tone: 'danger', confirmLabel: 'Delete transaction', cancelLabel: 'Keep it',
      message: `<p><strong>${esc(tx.description)}</strong></p><p class="confirm-amount">${money(tx.total, tx.country)} · ${esc(KM.DateUtil.format(tx.date))} · ${esc(tx.id)}</p><p>This removes the record from the cashbook and recalculates every summary, cash-health indicator and tax estimate. This cannot be undone.</p>${linkedNote}`,
      icon: 'trash'
    });
    if (!ok) return;
    try {
      const res = KM.Transactions.remove(state, id);
      KM.App.refreshChrome();
      KM.UI.toast(`Deleted ${res.tx.id}${res.linkedInvoice ? ` · invoice ${res.linkedInvoice.number} marked unpaid` : ''}.`, { type: 'success', title: 'Transaction removed' });
      if (typeof opts.onSaved === 'function') opts.onSaved(null); else KM.App.refreshView({ animate: false });
    } catch (e) { KM.UI.toast(e.message || 'Could not delete this transaction.', { type: 'error' }); }
  }

  /* ------------------------- Safety confirmation modal ---------------------- */
  function openReviewModal(id, opts) {
    opts = opts || {};
    const state = KM.state; const tx = KM.Transactions.getById(state, id);
    if (!tx) { KM.UI.toast('Pending transaction not found.', { type: 'error' }); return; }
    const c = KM.getCountry(tx.country);
    const tone = KM.UI.typeTone(tx.type);
    const linkedCredit = tx.relatedTransactionId ? KM.Transactions.getById(state, tx.relatedTransactionId) : null;
    const storedReason = tx.needsConfirmationReason ? `<li><span class="reason-ico">${KM.UI.icon('alert-triangle', 16)}</span><div><strong>Why this was flagged</strong><p>${esc(tx.needsConfirmationReason)}</p></div></li>` : '';
    const body = `<div class="review-modal">
      <div class="se-quote"><span class="quote-mark">“</span><div><small>ORIGINAL INPUT · ${esc(c.name)} workspace</small><p>${esc(tx.sourceText || tx.description)}</p></div></div>
      <div class="safety-panel has-blocking">
        <div class="safety-head">
          <span class="safety-ico">${KM.UI.icon('shield-alert', 21)}</span>
          <div><span class="safety-kicker">SAFETY CONFIRMATION · EXCLUDED FROM SUMMARIES</span><h3>Confirm before this touches your books</h3></div>
          <span class="badge badge-amber">Awaiting review</span>
        </div>
        <div class="safety-type-row">
          <div><small>DETECTED TYPE</small><strong><span class="pv-badge tone-${tone}">${KM.UI.icon(KM.UI.typeIcon(tx.type), 14)}${esc(KM.UI.typeLabel(tx.type))}</span></strong></div>
          <div><small>SUGGESTED INTERPRETATION</small><strong>${esc(suggestionFor(tx))}</strong></div>
        </div>
        <ul class="safety-reasons">
          ${storedReason}
          <li><span class="reason-ico">${KM.UI.icon('info', 16)}</span><div><strong>Classification rule</strong><p>${esc(semanticReason(tx))}</p></div></li>
          ${linkedCredit ? `<li><span class="reason-ico">${KM.UI.icon('link', 16)}</span><div><strong>Linked open credit sale</strong><p>${esc(linkedCredit.id)} · ${esc(linkedCredit.description)} · ${esc(KM.DateUtil.format(linkedCredit.date))}</p></div></li>` : ''}
        </ul>
        <div class="impact-block"><small>POTENTIAL FINANCIAL IMPACT · IF CONFIRMED</small><div class="impact-chips">${impactChipsHtml(tx)}</div></div>
      </div>
      <div class="pv-section-head"><h3>Extracted details</h3><span class="badge badge-amber"><span class="badge-dot"></span>Unconfirmed</span></div>
      <div class="pv-grid">
        <div class="pv-field"><small>Description</small><strong>${esc(tx.description)}</strong></div>
        <div class="pv-field"><small>Transaction type</small><strong>${esc(KM.UI.typeLabel(tx.type))}</strong></div>
        <div class="pv-field"><small>Category</small><strong>${esc(tx.category)}</strong></div>
        <div class="pv-field"><small>Date</small><strong>${esc(KM.DateUtil.format(tx.date))}</strong></div>
        <div class="pv-field"><small>Quantity</small><strong>${tx.quantity !== null && tx.quantity !== undefined ? esc(tx.quantity) : '—'}</strong></div>
        <div class="pv-field"><small>Unit price</small><strong>${tx.unitPrice !== null && tx.unitPrice !== undefined ? money(tx.unitPrice, tx.country) : '—'}</strong></div>
        <div class="pv-field"><small>Total amount</small><strong>${money(tx.total, tx.country)}</strong></div>
        <div class="pv-field"><small>Currency</small><strong>${esc(tx.currency)}</strong></div>
        <div class="pv-field"><small>Payment method</small><strong>${esc(KM.UI.paymentLabel(tx.paymentMethod))}</strong></div>
        <div class="pv-field"><small>Taxable sales</small><strong>${(tx.type === 'income' || tx.type === 'refund') ? (tx.taxable ? 'Taxable' : 'Non-taxable') : 'Outside tax base'}</strong></div>
      </div>
      <p class="review-foot-note">${KM.UI.icon('info', 14)} Confirming posts this record to confirmed summaries. Nothing changes unless you confirm.</p>
    </div>`;
    const api = KM.UI.openModal({
      title: 'Safety confirmation', eyebrow: `Pending transaction review · ${tx.id}`, icon: 'shield-alert', iconTone: 'amber', size: 'lg', body,
      footer: `<button type="button" class="btn btn-ghost btn-danger-text" id="rv-cancel">Cancel</button>
        <div class="modal-foot-right"><button type="button" class="btn btn-secondary" id="rv-edit">${KM.UI.icon('edit', 16)} Edit</button><button type="button" class="btn btn-primary" id="rv-confirm" data-autofocus>${KM.UI.icon('shield', 16)} Confirm &amp; save</button></div>`,
      onMount(panel, modal) {
        const finish = (result) => {
          KM.App.refreshChrome();
          if (typeof opts.onChanged === 'function') opts.onChanged(result);
          if (KM.state.app.activeView !== 'smart-entry' && opts.refresh !== false) KM.App.refreshView({ animate: false });
        };
        panel.querySelector('#rv-confirm').addEventListener('click', () => {
          try {
            const dup = KM.Transactions.findDuplicate(state, tx, tx.id);
            if (dup) { KM.UI.toast(`A confirmed duplicate exists (${dup.id}). Edit this record before confirming.`, { type: 'error' }); return; }
            KM.Transactions.confirm(state, tx.id);
            modal.close(true);
            KM.UI.toast(`${tx.description} confirmed and posted to the ledger.`, { type: 'success', title: 'Now included in summaries' });
            finish('confirmed');
          } catch (e) { KM.UI.toast(e.message || 'Could not confirm this transaction.', { type: 'error' }); }
        });
        panel.querySelector('#rv-edit').addEventListener('click', () => {
          modal.close(true);
          openEditModal(tx.id, { confirmOnSave: true, onSaved: () => finish('edited') });
        });
        const cancelBtn = panel.querySelector('#rv-cancel');
        let armed = false; let armTimer = null;
        cancelBtn.addEventListener('click', () => {
          if (!armed) {
            armed = true;
            cancelBtn.classList.add('is-armed'); cancelBtn.classList.remove('btn-ghost', 'btn-danger-text'); cancelBtn.classList.add('btn-danger');
            cancelBtn.innerHTML = `${KM.UI.icon('alert-triangle', 16)} <span>Click again to discard</span>`;
            armTimer = setTimeout(() => {
              armed = false; cancelBtn.classList.remove('is-armed', 'btn-danger'); cancelBtn.classList.add('btn-ghost', 'btn-danger-text');
              cancelBtn.innerHTML = 'Cancel';
            }, 3200);
            return;
          }
          clearTimeout(armTimer);
          try {
            KM.Transactions.remove(state, tx.id);
            modal.close(true);
            KM.UI.toast('Pending record discarded. It was never included in any summary.', { type: 'info', title: 'Record cancelled' });
            finish('cancelled');
          } catch (e) { KM.UI.toast(e.message || 'Could not discard this record.', { type: 'error' }); }
        });
      }
    });
    return api;
  }

  /* -------------------------------- The view -------------------------------- */
  function filteredRows(state, f) {
    let list = KM.Transactions.getByCountry(state, f.country, true);
    if (f.search) {
      const q = f.search.toLowerCase();
      list = list.filter((t) => [t.description, t.id, t.category, t.subcategory, t.customer, t.notes, t.sourceText, t.paymentMethod, String(t.total)].some((v) => v && String(v).toLowerCase().includes(q)));
    }
    if (f.type !== 'all') list = list.filter((t) => t.type === f.type);
    if (f.category !== 'all') list = list.filter((t) => t.category === f.category);
    if (f.status !== 'all') list = list.filter((t) => (f.status === 'pending' ? t.status === 'pending' : t.status === 'confirmed'));
    if (f.from) list = list.filter((t) => t.date >= f.from);
    if (f.to) list = list.filter((t) => t.date <= f.to);
    return list;
  }

  function rowHtml(t, country) {
    const tone = KM.UI.typeTone(t.type);
    const pending = t.status === 'pending';
    const meta = `${KM.DateUtil.format(t.date)}`;
    return `<tr class="tx-table-row ${pending ? 'is-pending' : ''}" data-id="${esc(t.id)}">
      <td data-label="Transaction">
        <div class="tt-desc"><span class="tx-ico tone-${tone}">${KM.UI.icon(KM.UI.typeIcon(t.type), 17)}</span><div><strong>${esc(t.description)}</strong><small>${esc(t.id)}${t.customer ? ' · ' + esc(t.customer) : ''}${t.invoiceId ? ' · ' + esc(t.invoiceId) : ''}</small></div></div>
      </td>
      <td data-label="Category"><span class="cat-cell"><strong>${esc(t.category)}</strong>${t.subcategory ? `<small>${esc(t.subcategory)}</small>` : ''}</span></td>
      <td data-label="Date"><span class="num">${meta}</span></td>
      <td data-label="Payment"><span class="pm-cell">${KM.UI.icon(KM.UI.paymentIcon(t.paymentMethod), 14)}${esc(KM.UI.paymentLabel(t.paymentMethod))}</span></td>
      <td data-label="Taxable">${(t.type === 'income' || t.type === 'refund') ? `<span class="badge ${t.taxable ? 'badge-emerald-soft' : 'badge-slate'}">${t.taxable ? 'Taxable' : 'Non-taxable'}</span>` : `<span class="muted-dash">Outside tax base</span>`}</td>
      <td data-label="Amount" class="ta-right"><span class="tt-amount num tone-${tone}">${cashSign(t.type)}${money(t.total, country)}</span></td>
      <td data-label="Status">${KM.UI.txStatusBadge(t)}</td>
      <td data-label="Actions" class="ta-right"><div class="row-actions">
        ${pending ? `<button type="button" class="icon-btn sm" data-action="review" title="Review for safety confirmation" aria-label="Review ${esc(t.id)}">${KM.UI.icon('shield-alert', 16)}</button>` : `<button type="button" class="icon-btn sm" data-action="view" title="View details" aria-label="View ${esc(t.id)}">${KM.UI.icon('eye', 16)}</button>`}
        <button type="button" class="icon-btn sm" data-action="edit" title="Edit transaction" aria-label="Edit ${esc(t.id)}">${KM.UI.icon('edit', 16)}</button>
        <button type="button" class="icon-btn sm danger" data-action="delete" title="Delete transaction" aria-label="Delete ${esc(t.id)}">${KM.UI.icon('trash', 16)}</button>
      </div></td>
    </tr>`;
  }

  const CashbookView = {
    render(state) {
      const country = state.app.activeCountry; const c = KM.getCountry(country);
      const countryOptions = Object.values(KM.COUNTRIES).map((x) => `<option value="${x.code}" ${x.code === country ? 'selected' : ''}>${esc(x.name)} · ${x.currency}</option>`).join('');
      const typeOptions = `<option value="all">All types</option>` + Object.keys(KM.TRANSACTION_TYPES).map((k) => `<option value="${k}">${esc(KM.TRANSACTION_TYPES[k].label)}</option>`).join('');
      const catOptions = `<option value="all">All categories</option>` + KM.CATEGORIES.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
      return `<div class="view-stack">
        ${KM.UI.pageHead({
          eyebrow: `Cashbook · ${esc(c.workspaceLabel)}`,
          title: 'Every transaction, accounted for.',
          subtitle: 'Search and manage the full ledger. Pending items remain visible here but are excluded from confirmed summaries and tax estimates until you approve them.',
          actions: `<button type="button" class="btn btn-secondary" id="cb-smart">${KM.UI.icon('sparkles', 16)} Smart Entry</button><button type="button" class="btn btn-primary" id="cb-add">${KM.UI.icon('plus', 16)} Add transaction</button>`
        })}
        <section class="card cb-card enter-up">
          <div class="cb-toolbar">
            <label class="search-box"><span class="sr-only">Search transactions</span>${KM.UI.icon('search', 17)}<input type="search" id="cb-search" placeholder="Search description, ID, customer, category…" autocomplete="off" /></label>
            <div class="cb-filters">
              <label class="filter-field"><span>Country</span><select id="cb-country" class="select select-sm">${countryOptions}</select></label>
              <label class="filter-field"><span>Type</span><select id="cb-type" class="select select-sm">${typeOptions}</select></label>
              <label class="filter-field"><span>Category</span><select id="cb-category" class="select select-sm">${catOptions}</select></label>
              <label class="filter-field"><span>Status</span><select id="cb-status" class="select select-sm"><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="pending">Needs review</option></select></label>
              <label class="filter-field"><span>From</span><input type="date" id="cb-from" class="select select-sm" /></label>
              <label class="filter-field"><span>To</span><input type="date" id="cb-to" class="select select-sm" /></label>
              <button type="button" class="btn btn-ghost btn-sm cb-clear" id="cb-clear" hidden>${KM.UI.icon('x', 14)} Clear</button>
            </div>
          </div>
          <div class="cb-summary" id="cb-summary"></div>
          <div class="table-wrap" id="cb-table-wrap" tabindex="0" role="region" aria-label="Cashbook transactions table"></div>
          <div class="cb-foot" id="cb-foot"></div>
        </section>
      </div>`;
    },

    mount(root, state) {
      const filters = { country: state.app.activeCountry, search: '', type: 'all', category: 'all', status: 'all', from: '', to: '' };
      let page = 1;
      const $ = (id) => root.querySelector('#' + id);
      const tbodyWrap = $('cb-table-wrap'), foot = $('cb-foot'), summary = $('cb-summary'), clearBtn = $('cb-clear');

      function renderTable() {
        const rows = filteredRows(state, filters);
        const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
        if (page > totalPages) page = totalPages;
        const start = (page - 1) * PAGE_SIZE;
        const slice = rows.slice(start, start + PAGE_SIZE);
        const pendingShown = rows.filter((t) => t.status === 'pending').length;
        const confirmedShown = rows.length - pendingShown;
        // Keep the scrollable table region keyboard-focusable only while a table exists.
        if (rows.length) tbodyWrap.setAttribute('tabindex', '0'); else tbodyWrap.removeAttribute('tabindex');
        const anyFilter = filters.search || filters.type !== 'all' || filters.category !== 'all' || filters.status !== 'all' || filters.from || filters.to;
        clearBtn.hidden = !anyFilter;
        summary.innerHTML = `<div class="cb-summary-left"><span class="badge badge-navy-soft">${KM.UI.flag(filters.country)} ${esc(KM.getCountry(filters.country).currency)} ledger</span><span><strong>${rows.length}</strong> record${rows.length === 1 ? '' : 's'} match${rows.length === 1 ? 'es' : ''} your filters</span>${pendingShown ? `<span class="cb-pending-count">${KM.UI.icon('shield-alert', 14)} ${pendingShown} pending · excluded from totals</span>` : ''}</div>
          <div class="cb-summary-right">${confirmedShown} confirmed${pendingShown ? ` · ${pendingShown} needs review` : ''}</div>`;
        if (!rows.length) {
          tbodyWrap.innerHTML = KM.UI.emptyState('search', 'No transactions match', anyFilter ? 'Try clearing a filter or searching for something broader.' : 'Add your first transaction to this workspace.', anyFilter ? `<button type="button" class="btn btn-secondary btn-sm" id="cb-empty-clear">Clear filters</button>` : `<button type="button" class="btn btn-primary btn-sm" id="cb-empty-add">${KM.UI.icon('plus', 15)} Add transaction</button>`);
          foot.innerHTML = '';
          const ec = root.querySelector('#cb-empty-clear'); if (ec) ec.addEventListener('click', resetFilters);
          const ea = root.querySelector('#cb-empty-add'); if (ea) ea.addEventListener('click', () => openAddModal());
          return;
        }
        tbodyWrap.innerHTML = `<table class="data-table tx-table">
          <thead><tr><th>Transaction</th><th>Category</th><th>Date</th><th>Payment</th><th>Taxable</th><th class="ta-right">Amount (${esc(KM.getCountry(filters.country).currency)})</th><th>Status</th><th class="ta-right">Actions</th></tr></thead>
          <tbody>${slice.map((t) => rowHtml(t, filters.country)).join('')}</tbody>
        </table>`;
        foot.innerHTML = `<span class="cb-foot-info">Showing ${start + 1}–${Math.min(start + PAGE_SIZE, rows.length)} of ${rows.length}</span>
          <div class="pager">
            <button type="button" class="icon-btn sm" id="cb-prev" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">${KM.UI.icon('chevron-left', 17)}</button>
            ${Array.from({ length: totalPages }, (_, i) => i + 1).filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1).map((p, i, arr) => `${i > 0 && p - arr[i - 1] > 1 ? '<span class="pager-gap">…</span>' : ''}<button type="button" class="page-btn ${p === page ? 'is-active' : ''}" data-page="${p}" aria-label="Page ${p}" ${p === page ? 'aria-current="page"' : ''}>${p}</button>`).join('')}
            <button type="button" class="icon-btn sm" id="cb-next" ${page >= totalPages ? 'disabled' : ''} aria-label="Next page">${KM.UI.icon('chevron-right', 17)}</button>
          </div>`;
        // Row actions
        tbodyWrap.querySelectorAll('.tx-table-row').forEach((tr) => {
          const id = tr.dataset.id;
          tr.addEventListener('click', (e) => {
            if (e.target.closest('[data-action]')) return;
            const tx = KM.Transactions.getById(state, id);
            if (tx && tx.status === 'pending') openReviewModal(id); else openDetailModal(id);
          });
          tr.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const action = btn.dataset.action;
            if (action === 'review') openReviewModal(id);
            else if (action === 'view') openDetailModal(id);
            else if (action === 'edit') openEditModal(id);
            else if (action === 'delete') confirmDeleteTx(id);
          }));
        });
        const prev = root.querySelector('#cb-prev'); if (prev) prev.addEventListener('click', () => { if (page > 1) { page--; renderTable(); } });
        const next = root.querySelector('#cb-next'); if (next) next.addEventListener('click', () => { if (page < totalPages) { page++; renderTable(); } });
        foot.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.page); renderTable(); }));
      }

      function resetFilters() {
        filters.search = ''; filters.type = 'all'; filters.category = 'all'; filters.status = 'all'; filters.from = ''; filters.to = '';
        $('cb-search').value = ''; $('cb-type').value = 'all'; $('cb-category').value = 'all'; $('cb-status').value = 'all'; $('cb-from').value = ''; $('cb-to').value = '';
        page = 1; renderTable();
      }

      let searchTimer = null;
      $('cb-search').addEventListener('input', (e) => {
        clearTimeout(searchTimer);
        const val = e.target.value;
        searchTimer = setTimeout(() => { filters.search = val.trim(); page = 1; renderTable(); }, 130);
      });
      $('cb-country').addEventListener('change', (e) => { KM.App.setCountry(e.target.value); });
      $('cb-type').addEventListener('change', (e) => { filters.type = e.target.value; page = 1; renderTable(); });
      $('cb-category').addEventListener('change', (e) => { filters.category = e.target.value; page = 1; renderTable(); });
      $('cb-status').addEventListener('change', (e) => { filters.status = e.target.value; page = 1; renderTable(); });
      $('cb-from').addEventListener('change', (e) => { filters.from = e.target.value; page = 1; renderTable(); });
      $('cb-to').addEventListener('change', (e) => { filters.to = e.target.value; page = 1; renderTable(); });
      clearBtn.addEventListener('click', resetFilters);
      $('cb-add').addEventListener('click', () => openAddModal());
      $('cb-smart').addEventListener('click', () => KM.App.navigate('smart-entry'));

      renderTable();
      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);
      return function cleanup() {
        clearTimeout(searchTimer);
        KM.Charts.destroyAll();
      };
    }
  };

  KM.Views.cashbook = CashbookView;
  KM.Views.cashbook.openAddModal = openAddModal;
  KM.Views.cashbook.openEditModal = openEditModal;
  KM.Views.cashbook.openReviewModal = openReviewModal;
  KM.Views.cashbook.openDetailModal = openDetailModal;
  KM.Views.cashbook.confirmDeleteTx = confirmDeleteTx;
  KM.Views.cashbook.helpers = { txImpact, semanticReason, suggestionFor, impactChipsHtml, openCreditsExcluding };
})();
