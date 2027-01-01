/* KasMate — invoice management & idempotent invoice-to-cashbook integration */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function clean(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 200); }

  function defaultPaymentMethod(country) {
    return country === 'IN' ? 'upi' : 'bank_transfer';
  }

  const Invoices = {
    getAll(state, country) {
      return state.invoices.filter((i) => !country || i.country === country)
        .slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    },
    getById(state, id) {
      return state.invoices.find((i) => i.id === id) || null;
    },
    nextNumber(state, country) {
      if (!state.meta.invoiceCounters) state.meta.invoiceCounters = { ID: 0, IN: 0, US: 0 };
      let max = Number(state.meta.invoiceCounters[country]) || 0;
      state.invoices.filter((i) => i.country === country).forEach((i) => {
        const m = new RegExp('^INV-' + country + '-(\\d+)$').exec(i.number || '');
        if (m) max = Math.max(max, Number(m[1]));
      });
      state.transactions.forEach((t) => {
        const m = new RegExp('^INV-' + country + '-(\\d+)$').exec(t.invoiceId || '');
        if (m) max = Math.max(max, Number(m[1]));
      });
      max += 1;
      // Preview only — the counter is persisted by create() once the invoice actually exists.
      return `INV-${country}-${String(max).padStart(3, '0')}`;
    },
    validateDraft(state, data) {
      const country = KM.COUNTRIES[data.country] ? data.country : null;
      if (!country) throw new Error('A valid country is required.');
      const customerName = clean(data.customer && data.customer.name, 120);
      if (!customerName) throw new Error('Customer name is required.');
      const rawItems = Array.isArray(data.items) ? data.items : [];
      const items = rawItems.map((it, idx) => {
        const description = clean(it.description, 160);
        const quantity = Number(it.quantity);
        const unitPrice = Number(it.unitPrice);
        if (!description) throw new Error(`Item ${idx + 1}: description is required.`);
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error(`Item ${idx + 1}: quantity must be greater than zero.`);
        if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error(`Item ${idx + 1}: unit price must be greater than zero.`);
        return { description, quantity, unitPrice: round2(unitPrice), total: round2(quantity * unitPrice) };
      });
      if (!items.length) throw new Error('Add at least one line item.');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(data.date)) ? data.date : KM.DateUtil.today();
      let dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(data.dueDate)) ? data.dueDate : KM.DateUtil.addDays(date, 14);
      if (dueDate < date) throw new Error('Due date cannot be before the invoice date.');
      let number = clean(data.number, 40) || Invoices.nextNumber(state, country);
      if (state.invoices.some((i) => i.number.toLowerCase() === number.toLowerCase())) throw new Error(`Invoice number ${number} is already in use.`);
      if (state.transactions.some((t) => t.invoiceId === number)) throw new Error(`Invoice number ${number} is already linked to a cashbook entry.`);
      return {
        id: number, number, country, currency: KM.getCountry(country).currency,
        customer: {
          name: customerName, email: clean(data.customer.email, 120), phone: clean(data.customer.phone, 60), address: clean(data.customer.address, 220)
        },
        items, total: round2(items.reduce((s, it) => s + it.total, 0)),
        date, dueDate, status: 'unpaid', paidDate: null, taxable: country === 'US' ? false : data.taxable !== false,
        notes: clean(data.notes, 500), createdAt: new Date().toISOString()
      };
    },
    create(state, data) {
      const draft = Invoices.validateDraft(state, data);
      state.invoices.push(draft);
      if (!state.meta.invoiceCounters) state.meta.invoiceCounters = { ID: 0, IN: 0, US: 0 };
      const m = new RegExp('^INV-' + draft.country + '-(\\d+)$').exec(draft.number);
      if (m) state.meta.invoiceCounters[draft.country] = Math.max(Number(state.meta.invoiceCounters[draft.country]) || 0, Number(m[1]));
      KM.Storage.save(state);
      return draft;
    },
    markPaid(state, id, opts) {
      opts = opts || {};
      const inv = Invoices.getById(state, id);
      if (!inv) throw new Error('Invoice not found.');
      const linked = state.transactions.find((t) => t.invoiceId === inv.id) || null;
      if (linked) {
        // Idempotent: an entry already exists for this invoice — never create a second one.
        if (inv.status !== 'paid') { inv.status = 'paid'; inv.paidDate = linked.date || KM.DateUtil.today(); KM.Storage.save(state); }
        return { invoice: inv, transaction: linked, alreadyPaid: true };
      }
      const paidDate = opts.paidDate || KM.DateUtil.today();
      const single = inv.items.length === 1 ? inv.items[0] : null;
      const tx = KM.Transactions.add(state, {
        date: paidDate, country: inv.country, description: `Invoice ${inv.number} — ${inv.customer.name}`,
        category: 'Sales', type: 'income',
        quantity: single ? single.quantity : null, unitPrice: single ? single.unitPrice : null, total: inv.total,
        taxable: inv.country === 'US' ? false : Boolean(inv.taxable), paymentMethod: opts.paymentMethod || defaultPaymentMethod(inv.country),
        invoiceId: inv.id, subcategory: inv.country === 'US' ? 'Export sales' : 'Wholesale',
        customer: inv.customer.name, notes: `Auto-created when invoice ${inv.number} was marked paid.`,
        incoterm: inv.country === 'US' ? 'FOB' : null
      });
      inv.status = 'paid';
      inv.paidDate = paidDate;
      KM.Storage.save(state);
      return { invoice: inv, transaction: tx, alreadyPaid: false };
    },
    markUnpaid(state, id) {
      const inv = Invoices.getById(state, id);
      if (!inv) throw new Error('Invoice not found.');
      const before = state.transactions.length;
      const removed = state.transactions.filter((t) => t.invoiceId === inv.id);
      state.transactions = state.transactions.filter((t) => t.invoiceId !== inv.id);
      inv.status = 'unpaid';
      inv.paidDate = null;
      KM.Storage.save(state);
      return { invoice: inv, removedCount: before - state.transactions.length, removed };
    },
    remove(state, id) {
      const idx = state.invoices.findIndex((i) => i.id === id);
      if (idx < 0) throw new Error('Invoice not found.');
      const inv = state.invoices[idx];
      const linked = state.transactions.find((t) => t.invoiceId === inv.id) || null;
      if (linked) linked.invoiceId = null; // paid sale stays recorded in the cashbook
      state.invoices.splice(idx, 1);
      KM.Storage.save(state);
      return { invoice: inv, keptTransaction: linked };
    },
    isOverdue: KM.isOverdue
  };

  KM.Invoices = Invoices;
})();
