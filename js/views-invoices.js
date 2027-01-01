/* KasMate — Invoices: create, filter, view, mark paid/unpaid (idempotent cashbook posting), delete */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  KM.Views = KM.Views || {};
  const esc = (s) => KM.UI.esc(s);
  const money = (v, c) => KM.Format.money(v, c);
  const icon = (n, s) => KM.UI.icon(n, s || 18);

  function afterChange() {
    KM.App.refreshChrome();
    KM.App.refreshView({ animate: false });
  }

  function lineTotal(q, p) {
    const qn = Number(q), pn = Number(p);
    if (!Number.isFinite(qn) || !Number.isFinite(pn) || qn <= 0 || pn <= 0) return 0;
    return Math.round(qn * pn * 100) / 100;
  }

  function itemsSummary(inv) {
    if (inv.items.length === 1) return inv.items[0].description;
    return `${inv.items[0].description} +${inv.items.length - 1} more`;
  }

  function linkedTx(state, inv) {
    return state.transactions.find((t) => t.invoiceId === inv.id) || null;
  }

  /* ------------------------------- Create modal ------------------------------ */
  const PLACEHOLDERS = {
    ID: { customer: 'e.g. PT Sinar Pagi', phone: '+62 812 3456 7890', item: 'e.g. 15 iced coffees', price: '20000' },
    IN: { customer: 'e.g. Sharma General Store', phone: '+91 98765 43210', item: 'e.g. 10 masala chai cups', price: '40' },
    US: { customer: 'e.g. US buyer', phone: '+1 212 555 0100', item: 'e.g. Tempeh chips cartons', price: '25' }
  };
  function placeholdersFor(country) {
    return PLACEHOLDERS[country] || PLACEHOLDERS.ID;
  }

  function itemRowHtml(country) {
    const ph = placeholdersFor(country);
    return `<div class="item-row" data-item-row>
      <input type="text" data-item="description" maxlength="160" placeholder="${esc(ph.item)}" aria-label="Item description" autocomplete="off" />
      <input type="number" data-item="quantity" min="0" step="any" value="1" inputmode="decimal" aria-label="Quantity" />
      <input type="number" data-item="unitPrice" min="0" step="0.01" inputmode="decimal" placeholder="${esc(ph.price)}" aria-label="Unit price" />
      <span class="item-line-total num" data-line-total>—</span>
      <button type="button" class="icon-btn sm danger" data-remove-item aria-label="Remove line item" title="Remove line">${icon('trash', 15)}</button>
    </div>`;
  }

  function openCreateModal(state, opts) {
    opts = opts || {};
    const country = state.app.activeCountry;
    const c = KM.getCountry(country);
    const today = KM.DateUtil.today();
    const autoDue = KM.DateUtil.addDays(today, 14);
    const previewNumber = KM.Invoices.nextNumber(state, country);
    const body = `<form id="inv-form" class="inv-form" novalidate>
      <div class="form-banner info">${icon('receipt', 17)}<div><strong>${esc(c.name)} workspace · ${esc(c.currency)}</strong><p>Invoice currency follows the active country workspace. When marked paid, the invoice posts exactly one confirmed Sales entry to this workspace's cashbook.</p></div></div>
      <div class="form-grid form-grid-3">
        <label class="field span-3"><span>Customer / business name <em>*</em></span><input type="text" id="inv-customer" maxlength="120" placeholder="${esc(placeholdersFor(country).customer)}" data-autofocus autocomplete="off" /></label>
        <label class="field"><span>Email (optional)</span><input type="email" id="inv-email" maxlength="120" placeholder="billing@customer.example" autocomplete="off" /></label>
        <label class="field"><span>Phone (optional)</span><input type="text" id="inv-phone" maxlength="60" placeholder="${esc(placeholdersFor(country).phone)}" autocomplete="off" /></label>
        <label class="field"><span>Invoice number (optional)</span><input type="text" id="inv-number" maxlength="40" placeholder="Auto: ${esc(previewNumber)}" autocomplete="off" /></label>
        <label class="field"><span>Address (optional)</span><input type="text" id="inv-address" maxlength="220" placeholder="Street, city" autocomplete="off" /></label>
        <label class="field span-2"><span>Invoice date <em>*</em></span><input type="date" id="inv-date" value="${today}" /></label>
        <label class="field"><span>Due date <em>*</em></span><input type="date" id="inv-due" value="${autoDue}" /></label>
      </div>
      <div class="items-block">
        <div class="items-head"><h3>Line items</h3><button type="button" class="btn btn-ghost btn-sm" id="inv-add-item">${icon('plus', 14)} Add item</button></div>
        <div class="item-row item-row-head" aria-hidden="true"><span>Description</span><span>Qty</span><span>Unit price</span><span>Line total</span><span></span></div>
        <div id="inv-items" class="items-list">${itemRowHtml(country)}</div>
        <div class="items-total"><span>Invoice total</span><strong class="num" id="inv-total">${money(0, country)}</strong></div>
      </div>
      <div class="form-grid form-grid-3">
        ${country !== 'US' ? `<div class="field span-3"><label class="check-field"><input type="checkbox" id="inv-taxable" checked /><span><strong>Taxable sale</strong><small>When paid, the cashbook entry is marked taxable under the configured illustrative tax rule. Uncheck if this invoice is exempt.</small></span></label></div>` : `<div class="field span-3"><div class="form-banner neutral compact">${icon('info', 16)}<div><strong>US Export invoice</strong><p>Recorded as non-taxable export revenue. US mode does not model income tax.</p></div></div></div>`}
        <label class="field span-3"><span>Notes (optional)</span><textarea id="inv-notes" rows="2" maxlength="500" placeholder="Payment terms, delivery details, PO reference…"></textarea></label>
      </div>
      <p class="form-error" id="inv-error" hidden></p>
    </form>`;
    KM.UI.openModal({
      title: 'Create invoice', eyebrow: `${c.name} workspace · ${c.currency}`, icon: 'receipt', iconTone: 'blue', size: 'lg',
      subtitle: 'Unpaid invoices do not affect revenue, cash or tax until they are marked paid.',
      body,
      footer: `<button type="button" class="btn btn-ghost" id="inv-cancel">Cancel</button>
        <div class="modal-foot-right"><span class="modal-foot-note">${icon('shield', 14)} Posting happens only when marked paid</span><button type="button" class="btn btn-primary" id="inv-submit">${icon('check', 16)} Create invoice</button></div>`,
      onMount(panel, api) {
        const form = panel.querySelector('#inv-form');
        const itemsEl = panel.querySelector('#inv-items');
        const totalEl = panel.querySelector('#inv-total');
        const err = panel.querySelector('#inv-error');
        const dateEl = panel.querySelector('#inv-date');
        const dueEl = panel.querySelector('#inv-due');
        let lastAutoDue = autoDue;

        const updateTotals = () => {
          const rows = Array.from(itemsEl.querySelectorAll('[data-item-row]'));
          let sum = 0;
          rows.forEach((row) => {
            const q = row.querySelector('[data-item="quantity"]').value;
            const p = row.querySelector('[data-item="unitPrice"]').value;
            const lt = lineTotal(q, p);
            sum += lt;
            const cell = row.querySelector('[data-line-total]');
            cell.textContent = lt > 0 ? money(lt, country) : '—';
            cell.classList.toggle('is-zero', lt <= 0);
            const rm = row.querySelector('[data-remove-item]');
            rm.disabled = rows.length <= 1;
          });
          totalEl.textContent = money(sum, country);
        };
        itemsEl.addEventListener('input', updateTotals);
        itemsEl.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-remove-item]');
          if (!btn) return;
          const rows = itemsEl.querySelectorAll('[data-item-row]');
          if (rows.length <= 1) return;
          btn.closest('[data-item-row]').remove();
          updateTotals();
        });
        panel.querySelector('#inv-add-item').addEventListener('click', () => {
          itemsEl.insertAdjacentHTML('beforeend', itemRowHtml(country));
          const rows = itemsEl.querySelectorAll('[data-item-row]');
          const last = rows[rows.length - 1];
          const desc = last.querySelector('[data-item="description"]');
          if (desc) desc.focus();
          updateTotals();
        });
        dateEl.addEventListener('change', () => {
          if (dateEl.value && (!dueEl.value || dueEl.value === lastAutoDue)) {
            lastAutoDue = KM.DateUtil.addDays(dateEl.value, 14);
            dueEl.value = lastAutoDue;
          }
        });
        form.addEventListener('submit', (e) => e.preventDefault());
        panel.querySelector('#inv-cancel').addEventListener('click', () => api.close());

        panel.querySelector('#inv-submit').addEventListener('click', () => {
          err.hidden = true;
          const name = panel.querySelector('#inv-customer').value.trim();
          if (!name) { err.textContent = 'Customer name is required.'; err.hidden = false; panel.querySelector('#inv-customer').focus(); return; }
          const rows = Array.from(itemsEl.querySelectorAll('[data-item-row]'));
          const items = rows.map((row) => ({
            description: row.querySelector('[data-item="description"]').value.trim(),
            quantity: row.querySelector('[data-item="quantity"]').value === '' ? NaN : Number(row.querySelector('[data-item="quantity"]').value),
            unitPrice: row.querySelector('[data-item="unitPrice"]').value === '' ? NaN : Number(row.querySelector('[data-item="unitPrice"]').value)
          }));
          if (items.some((it) => !it.description)) { err.textContent = 'Every line item needs a description.'; err.hidden = false; return; }
          const invDate = dateEl.value || today;
          const dueDate = dueEl.value || KM.DateUtil.addDays(invDate, 14);
          if (dueDate < invDate) { err.textContent = 'Due date cannot be before the invoice date.'; err.hidden = false; return; }
          const taxableEl = panel.querySelector('#inv-taxable');
          const payload = {
            country, customer: {
              name, email: panel.querySelector('#inv-email').value.trim(), phone: panel.querySelector('#inv-phone').value.trim(), address: panel.querySelector('#inv-address').value.trim()
            },
            date: invDate, dueDate, number: panel.querySelector('#inv-number').value.trim(),
            items, notes: panel.querySelector('#inv-notes').value.trim(),
            taxable: country === 'US' ? false : (taxableEl ? taxableEl.checked : true)
          };
          try {
            const inv = KM.Invoices.create(state, payload);
            api.close(true);
            KM.UI.toast(`Invoice ${inv.number} created for ${inv.customer.name} · ${money(inv.total, country)}. It stays outside revenue until marked paid.`, { type: 'success', title: 'Invoice created' });
            afterChange();
            if (typeof opts.onCreated === 'function') opts.onCreated(inv);
          } catch (e) { err.textContent = e.message || 'Could not create this invoice.'; err.hidden = false; }
        });
        updateTotals();
      }
    });
  }

  /* ------------------------------- Detail modal ------------------------------ */
  function openDetailModal(state, id, opts) {
    opts = opts || {};
    const inv = KM.Invoices.getById(state, id);
    if (!inv) { KM.UI.toast('Invoice not found.', { type: 'error' }); return; }
    const c = KM.getCountry(inv.country);
    const linked = linkedTx(state, inv);
    const overdue = KM.isOverdue(inv);
    const body = `<div class="invoice-sheet">
      <div class="sheet-top">
        <div><span class="sheet-kicker">INVOICE</span><strong class="sheet-number">${esc(inv.number)}</strong><small>${esc(state.settings.businessName)} · ${esc(c.name)} workspace</small></div>
        <div class="sheet-status">${KM.UI.invoiceBadge(inv)}<small>${inv.country === 'US' ? 'Export sale · tax not modelled' : (inv.taxable ? 'Taxable when paid' : 'Non-taxable')}</small></div>
      </div>
      <div class="sheet-meta">
        <div><small>BILL TO</small><strong>${esc(inv.customer.name)}</strong><span>${esc(inv.customer.email || '—')}</span><span>${esc(inv.customer.phone || '')}</span><span>${esc(inv.customer.address || '')}</span></div>
        <div class="sheet-dates">
          <div><small>ISSUED</small><strong>${esc(KM.DateUtil.format(inv.date))}</strong></div>
          <div><small>DUE</small><strong class="${overdue ? 'tone-text-rose' : ''}">${esc(KM.DateUtil.format(inv.dueDate))}</strong></div>
          <div><small>${inv.status === 'paid' ? 'PAID' : 'STATUS'}</small><strong>${inv.status === 'paid' ? esc(KM.DateUtil.format(inv.paidDate)) : overdue ? 'Overdue' : 'Awaiting payment'}</strong></div>
        </div>
      </div>
      <div class="sheet-items">
        <div class="sheet-item sheet-item-head"><span>Description</span><span>Qty</span><span>Unit price</span><span>Amount</span></div>
        ${inv.items.map((it) => `<div class="sheet-item"><span><strong>${esc(it.description)}</strong></span><span class="num">${KM.Format.number(it.quantity, 2)}</span><span class="num">${money(it.unitPrice, inv.country)}</span><span class="num"><strong>${money(it.total, inv.country)}</strong></span></div>`).join('')}
        <div class="sheet-total"><span>Total (${esc(inv.currency)})</span><strong class="num">${money(inv.total, inv.country)}</strong></div>
      </div>
      ${inv.notes ? `<p class="sheet-notes">${icon('message', 14)} ${esc(inv.notes)}</p>` : ''}
      ${linked ? `<div class="sheet-link ok">${icon('check-circle', 17)}<div><strong>Recorded in cashbook · ${esc(linked.id)}</strong><p>Linked confirmed Sales entry dated ${esc(KM.DateUtil.format(linked.date))} for ${money(linked.total, inv.country)}. This invoice can never post a second cashbook entry.</p></div></div>`
        : `<div class="sheet-link">${icon('info', 17)}<div><strong>No cashbook entry yet</strong><p>When you mark this invoice paid, KasMate creates exactly one confirmed Sales entry dated today. Until then it is excluded from revenue, cash, cash health and tax estimates.</p></div></div>`}
    </div>`;
    const payBtn = inv.status === 'paid'
      ? `<button type="button" class="btn btn-secondary" id="inv-unpay">${icon('undo', 16)} Mark unpaid</button>`
      : `<button type="button" class="btn btn-primary" id="inv-pay">${icon('check-circle', 16)} Mark paid &amp; record sale</button>`;
    KM.UI.openModal({
      title: inv.status === 'paid' ? 'Paid invoice' : overdue ? 'Overdue invoice' : 'Unpaid invoice',
      eyebrow: `${inv.number} · ${c.workspaceLabel}`, icon: 'receipt', iconTone: inv.status === 'paid' ? 'emerald' : overdue ? 'rose' : 'amber', size: 'lg', body,
      footer: `<button type="button" class="btn btn-ghost btn-danger-text" id="inv-delete">${icon('trash', 16)} Delete invoice</button>
        <div class="modal-foot-right"><button type="button" class="btn btn-ghost" data-modal-close>Close</button>${payBtn}</div>`,
      onMount(panel, api) {
        const pay = panel.querySelector('#inv-pay');
        if (pay) pay.addEventListener('click', () => { api.close(true); markPaid(state, inv.id, opts); });
        const unpay = panel.querySelector('#inv-unpay');
        if (unpay) unpay.addEventListener('click', () => { api.close(true); markUnpaid(state, inv.id, opts); });
        panel.querySelector('#inv-delete').addEventListener('click', () => { api.close(true); deleteInvoice(state, inv.id, opts); });
      }
    });
  }

  /* --------------------------- Paid / unpaid / delete ------------------------ */
  async function markPaid(state, id, opts) {
    opts = opts || {};
    const inv = KM.Invoices.getById(state, id);
    if (!inv) { KM.UI.toast('Invoice not found.', { type: 'error' }); return; }
    const c = KM.getCountry(inv.country);
    const existing = linkedTx(state, inv);
    if (existing) {
      // Idempotent path: never create a second entry.
      try {
        KM.Invoices.markPaid(state, id);
        KM.UI.toast(`${inv.number} is already recorded as ${existing.id}. No duplicate entry was created.`, { type: 'info', title: 'Already posted' });
        afterChange();
      } catch (e) { KM.UI.toast(e.message || 'Could not update this invoice.', { type: 'error' }); }
      return;
    }
    const taxNote = inv.country === 'US' ? 'US Export revenue is recorded as non-taxable; US income tax is not modelled.' : inv.taxable ? 'The linked sale is marked taxable under the illustrative tax setting.' : 'This invoice is marked non-taxable, so the sale will be excluded from taxable sales.';
    const ok = await KM.UI.confirm({
      title: 'Mark invoice as paid?', tone: 'primary', icon: 'check-circle', confirmLabel: 'Mark paid & record sale', cancelLabel: 'Not yet',
      message: `<p><strong>${esc(inv.number)}</strong> · ${esc(inv.customer.name)} · <strong>${money(inv.total, inv.country)}</strong></p>
        <p>Confirming posts <strong>exactly one</strong> confirmed Sales entry to the ${esc(c.name)} cashbook dated today. Available cash, revenue and ${inv.country === 'US' ? 'receivables' : 'taxable sales'} update immediately.</p>
        <p>KasMate checks for an existing invoice-linked entry first, so this action can never create a duplicate.</p>
        <p class="confirm-note">${esc(taxNote)}</p>`
    });
    if (!ok) return;
    try {
      const res = KM.Invoices.markPaid(state, id);
      KM.UI.toast(res.alreadyPaid ? `${inv.number} was already linked to ${res.transaction.id}. No duplicate created.` : `Invoice ${inv.number} paid · ${res.transaction.id} added to the ${c.name} cashbook for ${money(inv.total, inv.country)}.`,
        { type: 'success', title: res.alreadyPaid ? 'Already recorded' : 'Payment recorded once' });
      afterChange();
      if (typeof opts.onChanged === 'function') opts.onChanged(res);
    } catch (e) { KM.UI.toast(e.message || 'Could not mark this invoice paid.', { type: 'error' }); }
  }

  async function markUnpaid(state, id, opts) {
    opts = opts || {};
    const inv = KM.Invoices.getById(state, id);
    if (!inv) { KM.UI.toast('Invoice not found.', { type: 'error' }); return; }
    const linked = linkedTx(state, inv);
    const ok = await KM.UI.confirm({
      title: 'Mark invoice as unpaid?', tone: 'danger', icon: 'undo', confirmLabel: 'Mark unpaid & remove entry', cancelLabel: 'Keep as paid',
      message: linked
        ? `<p><strong>${esc(inv.number)}</strong> · ${esc(inv.customer.name)} · ${money(inv.total, inv.country)}</p>
           <p>This removes the linked cashbook entry <strong>${esc(linked.id)}</strong> (${money(linked.total, inv.country)}) and marks the invoice unpaid. Revenue, cash, receivables and tax estimates will be recalculated.</p>
           <p>You can mark it paid again later — a new entry will be created once.</p>`
        : `<p><strong>${esc(inv.number)}</strong> has no linked cashbook entry. Marking it unpaid only resets the invoice status.</p>`
    });
    if (!ok) return;
    try {
      const res = KM.Invoices.markUnpaid(state, id);
      KM.UI.toast(res.removedCount ? `${inv.number} is unpaid again · removed ${res.removedCount} linked entry (${res.removed.map((t) => t.id).join(', ')}).` : `${inv.number} marked unpaid.`, { type: 'success', title: 'Invoice updated' });
      afterChange();
      if (typeof opts.onChanged === 'function') opts.onChanged(res);
    } catch (e) { KM.UI.toast(e.message || 'Could not mark this invoice unpaid.', { type: 'error' }); }
  }

  async function deleteInvoice(state, id, opts) {
    opts = opts || {};
    const inv = KM.Invoices.getById(state, id);
    if (!inv) return;
    const linked = linkedTx(state, inv);
    const ok = await KM.UI.confirm({
      title: 'Delete this invoice?', tone: 'danger', icon: 'trash', confirmLabel: 'Delete invoice', cancelLabel: 'Keep invoice',
      message: `<p><strong>${esc(inv.number)}</strong> · ${esc(inv.customer.name)} · ${money(inv.total, inv.country)}</p>
        ${linked ? `<p class="confirm-warn">${icon('alert-triangle', 15)} This invoice was paid and is linked to cashbook entry <strong>${esc(linked.id)}</strong>. Deleting the invoice keeps that confirmed sale in the cashbook as a standalone record — the money was received — and simply removes the invoice link.</p>`
          : `<p>This unpaid invoice has no cashbook entry, so deleting it changes no revenue, cash, expense or tax figures. This cannot be undone.</p>`}`
    });
    if (!ok) return;
    try {
      const res = KM.Invoices.remove(state, id);
      KM.UI.toast(res.keptTransaction ? `Invoice removed · cashbook sale ${res.keptTransaction.id} kept as a standalone confirmed record.` : `Invoice ${res.invoice.number} deleted. No cashbook entry existed.`, { type: 'success', title: 'Invoice deleted' });
      afterChange();
      if (typeof opts.onChanged === 'function') opts.onChanged(res);
    } catch (e) { KM.UI.toast(e.message || 'Could not delete this invoice.', { type: 'error' }); }
  }

  /* ---------------------------------- View ----------------------------------- */
  function filterRows(state, country, filter) {
    const all = KM.Invoices.getAll(state, country);
    if (filter === 'unpaid') return all.filter((i) => i.status === 'unpaid');
    if (filter === 'paid') return all.filter((i) => i.status === 'paid');
    if (filter === 'overdue') return all.filter((i) => KM.isOverdue(i));
    return all;
  }

  function rowHtml(state, inv) {
    const overdue = KM.isOverdue(inv);
    const paid = inv.status === 'paid';
    const dueNote = paid ? `Paid ${KM.DateUtil.formatShort(inv.paidDate)}` : overdue ? `Due ${KM.DateUtil.formatShort(inv.dueDate)} · ${KM.DateUtil.daysBetween(inv.dueDate, KM.DateUtil.today())}d overdue` : `Due ${KM.DateUtil.formatShort(inv.dueDate)}`;
    return `<tr class="inv-row" data-inv-id="${esc(inv.id)}">
      <td data-label="Invoice"><div class="tt-desc"><span class="inv-ico ${paid ? 'tone-emerald' : overdue ? 'tone-rose' : 'tone-blue'}">${icon('receipt', 17)}</span><div><strong>${esc(inv.number)}</strong><small>${inv.country === 'US' ? 'Export · non-taxable' : inv.taxable ? 'Taxable sale' : 'Non-taxable sale'}</small></div></div></td>
      <td data-label="Customer"><span class="cat-cell"><strong>${esc(inv.customer.name)}</strong><small>${esc(inv.customer.email || inv.customer.phone || '—')}</small></span></td>
      <td data-label="Dates"><span class="cat-cell"><strong class="num">${KM.DateUtil.format(inv.date)}</strong><small class="${overdue ? 'tone-text-rose' : ''}">${esc(dueNote)}</small></span></td>
      <td data-label="Items"><span class="cat-cell"><strong>${esc(itemsSummary(inv))}</strong><small>${inv.items.length} line item${inv.items.length === 1 ? '' : 's'}</small></span></td>
      <td data-label="Amount" class="ta-right"><span class="tt-amount num">${money(inv.total, inv.country)}</span></td>
      <td data-label="Status">${KM.UI.invoiceBadge(inv)}</td>
      <td data-label="Actions" class="ta-right"><div class="row-actions">
        <button type="button" class="icon-btn sm" data-action="view" title="View invoice" aria-label="View invoice ${esc(inv.number)}">${icon('eye', 16)}</button>
        ${paid
          ? `<button type="button" class="icon-btn sm" data-action="unpay" title="Mark unpaid" aria-label="Mark ${esc(inv.number)} unpaid">${icon('undo', 16)}</button>`
          : `<button type="button" class="icon-btn sm pay" data-action="pay" title="Mark paid & record sale" aria-label="Mark ${esc(inv.number)} paid">${icon('check-circle', 16)}</button>`}
        <button type="button" class="icon-btn sm danger" data-action="delete" title="Delete invoice" aria-label="Delete invoice ${esc(inv.number)}">${icon('trash', 16)}</button>
      </div></td>
    </tr>`;
  }

  const InvoicesView = {
    render(state) {
      const country = state.app.activeCountry;
      const c = KM.getCountry(country);
      const stats = KM.invoiceStats(state, country);
      const filter = state.prefs.invoiceFilter || 'all';
      const filters = [['all', 'All', stats.count], ['unpaid', 'Unpaid', stats.unpaidCount], ['overdue', 'Overdue', stats.overdueCount], ['paid', 'Paid', stats.paidCount]];
      return `<div class="view-stack inv-view">
        ${KM.UI.pageHead({
          eyebrow: `Invoices · ${esc(c.workspaceLabel)}`,
          title: 'Invoices that post themselves — exactly once.',
          subtitle: 'Create an invoice for a customer. It stays outside your revenue until marked paid, then posts one confirmed Sales entry to the cashbook. Marking it paid again never duplicates the entry.',
          actions: `<button type="button" class="btn btn-primary" id="inv-new">${icon('plus', 16)} Create invoice</button>`
        })}
        <div class="inv-flow-strip enter-up" aria-label="How invoice posting works">
          <div class="inv-flow-step"><span class="inv-flow-num">1</span><div><strong>Create invoice</strong><small>Unpaid · outside revenue, cash and tax</small></div></div>
          <span class="inv-flow-arrow">${icon('arrow-right', 16)}</span>
          <div class="inv-flow-step"><span class="inv-flow-num">2</span><div><strong>Mark paid</strong><small>One confirmed Sales entry linked to the invoice</small></div></div>
          <span class="inv-flow-arrow">${icon('arrow-right', 16)}</span>
          <div class="inv-flow-step"><span class="inv-flow-num">3</span><div><strong>Protected against duplicates</strong><small>KasMate checks the invoice ID before posting</small></div></div>
        </div>
        <section class="stat-strip enter-up" aria-label="Invoice statistics">
          <article class="stat-card"><span class="stat-ico tone-navy">${icon('receipt', 18)}</span><div><small>Total invoiced</small><strong class="num">${money(stats.totalInvoiced, country)}</strong><span>${stats.count} invoice${stats.count === 1 ? '' : 's'} in ${esc(c.name)}</span></div></article>
          <article class="stat-card"><span class="stat-ico tone-emerald">${icon('check-circle', 18)}</span><div><small>Collected · paid</small><strong class="num">${money(stats.paidTotal, country)}</strong><span>${stats.paidCount} paid · posted to cashbook</span></div></article>
          <article class="stat-card"><span class="stat-ico tone-amber">${icon('clock', 18)}</span><div><small>Outstanding · unpaid</small><strong class="num">${money(stats.unpaidTotal, country)}</strong><span>${stats.unpaidCount} awaiting payment · excluded from revenue</span></div></article>
          <article class="stat-card ${stats.overdueCount ? 'is-alert' : ''}"><span class="stat-ico tone-rose">${icon('alert-triangle', 18)}</span><div><small>Overdue</small><strong class="num">${money(stats.overdueTotal, country)}</strong><span>${stats.overdueCount} past due date</span></div></article>
        </section>
        <section class="card inv-card reveal-scroll">
          <div class="card-head inv-head">
            <div><h2 class="card-title">Invoices</h2><p class="card-sub" id="inv-sub">${esc(c.name)} · ${esc(c.currency)} · newest first</p></div>
            <div class="segmented" role="group" aria-label="Filter invoices">
              ${filters.map(([val, label, count]) => `<button type="button" class="seg-btn ${filter === val ? 'is-active' : ''}" data-inv-filter="${val}" aria-pressed="${filter === val}">${label} <em>${count}</em></button>`).join('')}
            </div>
          </div>
          <div id="inv-list"></div>
        </section>
      </div>`;
    },

    mount(root, state) {
      const country = state.app.activeCountry;
      const listEl = root.querySelector('#inv-list');
      let filter = state.prefs.invoiceFilter || 'all';

      const renderList = () => {
        const rows = filterRows(state, country, filter);
        if (!rows.length) {
          const copy = { all: ['No invoices yet', 'Create your first invoice. It stays outside revenue until marked paid.'], paid: ['No paid invoices', 'Mark an unpaid invoice as paid to post its sale to the cashbook.'], unpaid: ['Nothing outstanding', 'Every invoice in this workspace has been paid.'], overdue: ['Nothing overdue', 'No unpaid invoice is past its due date.'] }[filter] || ['No invoices', 'Nothing to show for this filter.'];
          listEl.innerHTML = KM.UI.emptyState('receipt', copy[0], copy[1], filter === 'all' ? `<button type="button" class="btn btn-primary btn-sm" id="inv-empty-new">${icon('plus', 15)} Create invoice</button>` : `<button type="button" class="btn btn-secondary btn-sm" id="inv-empty-clear">Show all invoices</button>`);
          const nb = listEl.querySelector('#inv-empty-new'); if (nb) nb.addEventListener('click', () => openCreateModal(state));
          const cb = listEl.querySelector('#inv-empty-clear'); if (cb) cb.addEventListener('click', () => setFilter('all'));
          return;
        }
        listEl.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="Invoices table"><table class="data-table inv-table">
          <thead><tr><th>Invoice</th><th>Customer</th><th>Issued / Payment</th><th>Items</th><th class="ta-right">Amount (${esc(KM.getCountry(country).currency)})</th><th>Status</th><th class="ta-right">Actions</th></tr></thead>
          <tbody>${rows.map((inv) => rowHtml(state, inv)).join('')}</tbody></table></div>`;
        listEl.querySelectorAll('.inv-row').forEach((tr) => {
          const id = tr.dataset.invId;
          tr.addEventListener('click', (e) => { if (e.target.closest('[data-action]')) return; openDetailModal(state, id); });
          tr.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const action = btn.dataset.action;
            if (action === 'view') openDetailModal(state, id);
            else if (action === 'pay') markPaid(state, id);
            else if (action === 'unpay') markUnpaid(state, id);
            else if (action === 'delete') deleteInvoice(state, id);
          }));
        });
      };

      const setFilter = (val) => {
        filter = val;
        state.prefs.invoiceFilter = val;
        KM.Storage.save(state);
        root.querySelectorAll('[data-inv-filter]').forEach((b) => {
          const active = b.dataset.invFilter === val;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderList();
      };

      root.querySelectorAll('[data-inv-filter]').forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.invFilter)));
      const newBtn = root.querySelector('#inv-new');
      if (newBtn) newBtn.addEventListener('click', () => openCreateModal(state));
      renderList();
      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);
      return function cleanup() { /* no persistent resources */ };
    }
  };

  KM.Views.invoices = InvoicesView;
  KM.Views.invoices.openCreateModal = openCreateModal;
  KM.Views.invoices.openDetailModal = openDetailModal;
  KM.Views.invoices.markPaid = markPaid;
  KM.Views.invoices.markUnpaid = markUnpaid;
  KM.Views.invoices.deleteInvoice = deleteInvoice;
})();
