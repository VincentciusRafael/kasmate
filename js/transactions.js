/* KasMate — transaction CRUD, classification rules & duplicate protection */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function text(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 220); }
  function normalizeDesc(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

  function normalizeDraft(state, data) {
    const country = KM.COUNTRIES[data.country] ? data.country : null;
    if (!country) throw new Error('A valid country is required.');
    const c = KM.getCountry(country);
    const type = KM.TRANSACTION_TYPES[data.type] ? data.type : null;
    if (!type) throw new Error('A valid transaction type is required.');
    const desc = text(data.description, 220);
    if (!desc) throw new Error('Description is required.');
    let quantity = data.quantity === null || data.quantity === undefined || data.quantity === '' ? null : Number(data.quantity);
    let unitPrice = data.unitPrice === null || data.unitPrice === undefined || data.unitPrice === '' ? null : Number(data.unitPrice);
    if (quantity !== null && (!Number.isFinite(quantity) || quantity < 0)) throw new Error('Quantity must be zero or more.');
    if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0)) throw new Error('Unit price must be zero or more.');
    let total = Number(data.total);
    if (quantity !== null && unitPrice !== null) total = round2(quantity * unitPrice);
    if (!Number.isFinite(total) || total <= 0) throw new Error('Enter an amount greater than zero.');
    total = round2(total);
    let pm = KM.PAYMENT_METHODS[data.paymentMethod] ? data.paymentMethod : c.defaultPayment;
    if (type === 'debt_payment' && pm === 'credit') pm = c.defaultPayment;
    const taxable = (type === 'income' || type === 'refund') ? Boolean(data.taxable) : false;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(data.date)) ? data.date : KM.DateUtil.today();
    const tx = {
      id: data.id || KM.Storage.nextId(state, country),
      date, country, currency: c.currency, description: desc, category: KM.CATEGORY_BY_TYPE[type], type,
      quantity, unitPrice, unit: data.unit ? text(data.unit, 24) : null, total, taxable,
      status: data.status === 'pending' ? 'pending' : 'confirmed', paymentMethod: pm,
      invoiceId: data.invoiceId || null, customer: data.customer ? text(data.customer, 120) : null,
      relatedTransactionId: data.relatedTransactionId || null, subcategory: data.subcategory ? text(data.subcategory, 60) : null,
      sourceText: data.sourceText ? text(data.sourceText, 500) : null, notes: data.notes ? text(data.notes, 500) : null,
      incoterm: data.incoterm ? text(data.incoterm, 8).toUpperCase() : null,
      needsConfirmationReason: data.needsConfirmationReason ? text(data.needsConfirmationReason, 400) : null,
      createdAt: data.createdAt || new Date().toISOString()
    };
    if (Array.isArray(data.receiptItems) && data.receiptItems.length) {
      tx.receiptItems = data.receiptItems.map((it, idx) => (
        KM.ReceiptParser && typeof KM.ReceiptParser.serializeItem === 'function'
          ? KM.ReceiptParser.serializeItem(it, idx)
          : {
            id: it.id || `ri-${idx + 1}`,
            name: text(it.name || it.description, 120),
            quantity: it.quantity === null || it.quantity === undefined || it.quantity === '' ? null : Number(it.quantity),
            unitPrice: it.unitPrice === null || it.unitPrice === undefined || it.unitPrice === '' ? null : round2(Number(it.unitPrice)),
            lineTotal: it.lineTotal === null || it.lineTotal === undefined || it.lineTotal === '' ? null : round2(Number(it.lineTotal)),
            extractionStatus: ['verified', 'needs_review', 'missing'].includes(it.extractionStatus) ? it.extractionStatus : 'verified',
            rawText: text(it.rawText, 220),
            manuallyVerified: Boolean(it.manuallyVerified)
          }
      )).filter((it) => it.name);
      if (!tx.receiptItems.length) delete tx.receiptItems;
    }
    if (data.receiptMeta && typeof data.receiptMeta === 'object') {
      tx.receiptMeta = {
        merchant: data.receiptMeta.merchant ? text(data.receiptMeta.merchant, 120) : null,
        subtotal: data.receiptMeta.subtotal !== null && data.receiptMeta.subtotal !== undefined && Number.isFinite(Number(data.receiptMeta.subtotal)) ? round2(Number(data.receiptMeta.subtotal)) : null,
        discount: data.receiptMeta.discount !== null && data.receiptMeta.discount !== undefined && Number.isFinite(Number(data.receiptMeta.discount)) ? round2(Number(data.receiptMeta.discount)) : null,
        tax: data.receiptMeta.tax !== null && data.receiptMeta.tax !== undefined && Number.isFinite(Number(data.receiptMeta.tax)) ? round2(Number(data.receiptMeta.tax)) : null,
        grandTotal: data.receiptMeta.grandTotal !== null && data.receiptMeta.grandTotal !== undefined && Number.isFinite(Number(data.receiptMeta.grandTotal)) ? round2(Number(data.receiptMeta.grandTotal)) : null,
        paymentMethod: data.receiptMeta.paymentMethod ? text(data.receiptMeta.paymentMethod, 40) : null
      };
    }
    return tx;
  }

  const Transactions = {
    normalizeDraft,
    getAll(state) {
      return state.transactions.slice().sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    },
    getByCountry(state, country, includePending) {
      return Transactions.getAll(state).filter((t) => t.country === country && (includePending || t.status === 'confirmed'));
    },
    getById(state, id) {
      return state.transactions.find((t) => t.id === id) || null;
    },
    getPending(state, country) {
      return Transactions.getAll(state).filter((t) => t.status === 'pending' && (!country || t.country === country));
    },
    findDuplicate(state, candidate, excludeId) {
      const desc = normalizeDesc(candidate.description);
      return state.transactions.find((t) => {
        if (t.id === excludeId) return false;
        if (t.country !== candidate.country || t.type !== candidate.type || t.date !== candidate.date) return false;
        if (round2(t.total) !== round2(candidate.total)) return false;
        if ((t.quantity === null ? null : Number(t.quantity)) !== (candidate.quantity === null || candidate.quantity === undefined ? null : Number(candidate.quantity))) return false;
        return normalizeDesc(t.description) === desc;
      }) || null;
    },
    add(state, data) {
      if (data.invoiceId && state.transactions.some((t) => t.invoiceId === data.invoiceId)) {
        throw new Error('A cashbook entry already exists for this invoice.');
      }
      const tx = normalizeDraft(state, data);
      state.transactions.push(tx);
      KM.Storage.save(state);
      return tx;
    },
    update(state, id, patch) {
      const idx = state.transactions.findIndex((t) => t.id === id);
      if (idx < 0) throw new Error('Transaction not found.');
      const existing = state.transactions[idx];
      const merged = Object.assign({}, existing, patch, {
        id: existing.id, country: existing.country, currency: existing.currency, createdAt: existing.createdAt,
        invoiceId: existing.invoiceId
      });
      if (patch.type && patch.type !== existing.type) merged.category = KM.CATEGORY_BY_TYPE[patch.type];
      // If quantity and unit price are both present, they are the source of truth.
      if (merged.quantity !== null && merged.quantity !== undefined && merged.quantity !== '' &&
          merged.unitPrice !== null && merged.unitPrice !== undefined && merged.unitPrice !== '') {
        if (patch.quantity !== undefined || patch.unitPrice !== undefined || patch.total === undefined) {
          merged.total = round2(Number(merged.quantity) * Number(merged.unitPrice));
        }
      }
      // Never allow payment method / taxable contradictions after a type change.
      if (merged.type === 'debt_payment' && merged.paymentMethod === 'credit') merged.paymentMethod = KM.getCountry(existing.country).defaultPayment;
      if (merged.type !== 'income' && merged.type !== 'refund') merged.taxable = false;
      const normalized = normalizeDraft(state, merged);
      normalized.invoiceId = existing.invoiceId;
      normalized.createdAt = existing.createdAt;
      state.transactions[idx] = normalized;
      KM.Storage.save(state);
      return normalized;
    },
    confirm(state, id) {
      const idx = state.transactions.findIndex((t) => t.id === id);
      if (idx < 0) throw new Error('Transaction not found.');
      state.transactions[idx].status = 'confirmed';
      state.transactions[idx].needsConfirmationReason = null;
      KM.Storage.save(state);
      return state.transactions[idx];
    },
    remove(state, id) {
      const idx = state.transactions.findIndex((t) => t.id === id);
      if (idx < 0) throw new Error('Transaction not found.');
      const tx = state.transactions[idx];
      const linked = tx.invoiceId ? state.invoices.find((i) => i.id === tx.invoiceId) : null;
      state.transactions.splice(idx, 1);
      if (linked && linked.status === 'paid') {
        linked.status = 'unpaid';
        linked.paidDate = null;
      }
      KM.Storage.save(state);
      return { tx, linkedInvoice: linked };
    },
    pendingCount(state) {
      return state.transactions.filter((t) => t.status === 'pending').length;
    }
  };

  KM.Transactions = Transactions;
})();
