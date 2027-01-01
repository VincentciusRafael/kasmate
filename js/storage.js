/* KasMate — LocalStorage persistence, validation & recovery */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  const KEY = 'kasmate.v1.state';
  const BACKUP_KEY = 'kasmate.v1.backup';
  const SCHEMA = 1;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
  function str(v, fallback) { return typeof v === 'string' ? v : fallback; }

  function sanitizeReceiptItems(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const out = list.map((it, idx) => {
      if (!it || typeof it !== 'object') return null;
      const name = String(it.name || it.description || '').trim().slice(0, 120);
      if (!name) return null;
      const quantity = it.quantity === null || it.quantity === undefined || it.quantity === '' ? null : Math.max(0, num(it.quantity, 0));
      const unitPrice = it.unitPrice === null || it.unitPrice === undefined || it.unitPrice === '' ? null : Math.max(0, Math.round(num(it.unitPrice, 0) * 100) / 100);
      const lineTotal = it.lineTotal === null || it.lineTotal === undefined || it.lineTotal === '' ? null : Math.max(0, Math.round(num(it.lineTotal, 0) * 100) / 100);
      const ex = ['verified', 'needs_review', 'missing'].includes(it.extractionStatus) ? it.extractionStatus : 'verified';
      return {
        id: str(it.id, `ri-${idx + 1}`),
        name, quantity, unitPrice, lineTotal,
        extractionStatus: ex,
        rawText: str(it.rawText, '').slice(0, 220),
        manuallyVerified: Boolean(it.manuallyVerified)
      };
    }).filter(Boolean);
    return out.length ? out : null;
  }

  function sanitizeTransaction(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const country = KM.COUNTRIES[raw.country] ? raw.country : null;
    if (!country) return null;
    if (!KM.TRANSACTION_TYPES[raw.type]) return null;
    const type = raw.type;
    const c = KM.getCountry(country);
    const total = Math.max(0, num(raw.total, NaN));
    if (!Number.isFinite(total)) return null;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date)) ? raw.date : KM.DateUtil.today();
    const quantity = raw.quantity === null || raw.quantity === undefined || raw.quantity === '' ? null : Math.max(0, num(raw.quantity, 0));
    const unitPrice = raw.unitPrice === null || raw.unitPrice === undefined || raw.unitPrice === '' ? null : Math.max(0, num(raw.unitPrice, 0));
    const status = raw.status === 'pending' ? 'pending' : 'confirmed';
    const pm = KM.PAYMENT_METHODS[raw.paymentMethod] ? raw.paymentMethod : c.defaultPayment;
    const category = KM.CATEGORIES.includes(raw.category) && raw.category === KM.CATEGORY_BY_TYPE[type] ? raw.category : KM.CATEGORY_BY_TYPE[type];
    const tx = {
      id: str(raw.id, `TX-${country}-${Date.now()}`),
      date,
      country,
      currency: c.currency,
      description: (str(raw.description, '') || 'Untitled transaction').slice(0, 220),
      category,
      type,
      quantity,
      unitPrice,
      unit: raw.unit ? String(raw.unit).slice(0, 24) : null,
      total: Math.round(total * 100) / 100,
      taxable: Boolean(raw.taxable),
      status,
      paymentMethod: pm,
      invoiceId: raw.invoiceId ? String(raw.invoiceId) : null,
      customer: raw.customer ? String(raw.customer).slice(0, 120) : null,
      relatedTransactionId: raw.relatedTransactionId ? String(raw.relatedTransactionId) : null,
      subcategory: raw.subcategory ? String(raw.subcategory).slice(0, 60) : null,
      sourceText: raw.sourceText ? String(raw.sourceText).slice(0, 500) : null,
      notes: raw.notes ? String(raw.notes).slice(0, 500) : null,
      incoterm: raw.incoterm ? String(raw.incoterm).toUpperCase().slice(0, 8) : null,
      needsConfirmationReason: raw.needsConfirmationReason ? String(raw.needsConfirmationReason).slice(0, 400) : null,
      createdAt: str(raw.createdAt, new Date().toISOString())
    };
    const rItems = sanitizeReceiptItems(raw.receiptItems);
    if (rItems) tx.receiptItems = rItems;
    if (raw.receiptMeta && typeof raw.receiptMeta === 'object') {
      tx.receiptMeta = {
        merchant: raw.receiptMeta.merchant ? String(raw.receiptMeta.merchant).slice(0, 120) : null,
        subtotal: Number.isFinite(num(raw.receiptMeta.subtotal, NaN)) ? Math.round(num(raw.receiptMeta.subtotal, 0) * 100) / 100 : null,
        discount: Number.isFinite(num(raw.receiptMeta.discount, NaN)) ? Math.round(num(raw.receiptMeta.discount, 0) * 100) / 100 : null,
        tax: Number.isFinite(num(raw.receiptMeta.tax, NaN)) ? Math.round(num(raw.receiptMeta.tax, 0) * 100) / 100 : null,
        grandTotal: Number.isFinite(num(raw.receiptMeta.grandTotal, NaN)) ? Math.round(num(raw.receiptMeta.grandTotal, 0) * 100) / 100 : null,
        paymentMethod: raw.receiptMeta.paymentMethod ? String(raw.receiptMeta.paymentMethod).slice(0, 40) : null
      };
    }
    return tx;
  }

  function sanitizeInvoice(raw) {
    if (!raw || typeof raw !== 'object' || !KM.COUNTRIES[raw.country]) return null;
    const items = Array.isArray(raw.items) ? raw.items.map((it) => {
      const q = Math.max(0, num(it.quantity, 0));
      const p = Math.max(0, num(it.unitPrice, 0));
      return { description: str(it.description, 'Item').slice(0, 160), quantity: q, unitPrice: p, total: Math.round(q * p * 100) / 100 };
    }).filter((it) => it.description) : [];
    if (!items.length) return null;
    const c = KM.getCountry(raw.country);
    const cust = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};
    const total = Math.round(items.reduce((s, it) => s + it.total, 0) * 100) / 100;
    const id = str(raw.id, `INV-${raw.country}-${Date.now()}`);
    return {
      id,
      number: str(raw.number, id).slice(0, 40),
      country: raw.country,
      currency: c.currency,
      customer: {
        name: str(cust.name, 'Customer').slice(0, 120),
        email: str(cust.email, '').slice(0, 120),
        phone: str(cust.phone, '').slice(0, 60),
        address: str(cust.address, '').slice(0, 220)
      },
      items,
      total,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date)) ? raw.date : KM.DateUtil.today(),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.dueDate)) ? raw.dueDate : KM.DateUtil.today(),
      status: raw.status === 'paid' ? 'paid' : 'unpaid',
      paidDate: raw.paidDate || null,
      taxable: raw.country === 'US' ? false : Boolean(raw.taxable !== false),
      notes: str(raw.notes, '').slice(0, 500),
      createdAt: str(raw.createdAt, new Date().toISOString())
    };
  }

  function defaultPrefs() {
    return { sidebarCollapsed: false, dashPeriod: '12m', chartView: 'monthly', taxPeriod: '12m', invoiceFilter: 'all', readNotifications: [], usChecklist: {}, welcomeSeen: false };
  }
  function defaultSettings() {
    return {
      businessName: 'Kopi Senja Nusantara', ownerName: 'Ayu Prameswari', email: 'ayu@kopisenja.example',
      taxRules: { ID: { rate: 0.005, allowance: 500000000 }, IN: { rate: 0.01, allowance: 1500000 } },
      cashHealth: Object.assign({}, KM.CASH_HEALTH_DEFAULTS),
      usExport: Object.assign({}, KM.US_EXPORT_DEFAULTS)
    };
  }

  function validateState(raw) {
    if (!raw || typeof raw !== 'object' || raw.schemaVersion !== SCHEMA) return null;
    if (!Array.isArray(raw.transactions) || !Array.isArray(raw.invoices)) return null;

    const tx = raw.transactions.map(sanitizeTransaction).filter(Boolean);
    const invoices = raw.invoices.map(sanitizeInvoice).filter(Boolean);
    if (raw.transactions.length > 0 && tx.length === 0) return null;

    const prefs = Object.assign(defaultPrefs(), raw.prefs || {});
    if (!['month', '30d', '90d', '12m', 'all'].includes(prefs.dashPeriod)) prefs.dashPeriod = '12m';
    if (!['month', '30d', '90d', '12m', 'all'].includes(prefs.taxPeriod)) prefs.taxPeriod = '12m';
    if (!['monthly', 'weekly'].includes(prefs.chartView)) prefs.chartView = 'monthly';
    if (!['all', 'unpaid', 'paid', 'overdue'].includes(prefs.invoiceFilter)) prefs.invoiceFilter = 'all';
    if (!Array.isArray(prefs.readNotifications)) prefs.readNotifications = [];
    if (!prefs.usChecklist || typeof prefs.usChecklist !== 'object') prefs.usChecklist = {};

    const dSettings = defaultSettings();
    const s = raw.settings || {};
    const settings = {
      businessName: str(s.businessName, dSettings.businessName).slice(0, 80) || dSettings.businessName,
      ownerName: str(s.ownerName, dSettings.ownerName).slice(0, 80) || dSettings.ownerName,
      email: str(s.email, dSettings.email).slice(0, 120) || dSettings.email,
      taxRules: {
        ID: { rate: Math.max(0, num(s.taxRules && s.taxRules.ID && s.taxRules.ID.rate, 0.005)), allowance: Math.max(0, num(s.taxRules && s.taxRules.ID && s.taxRules.ID.allowance, 500000000)) },
        IN: { rate: Math.max(0, num(s.taxRules && s.taxRules.IN && s.taxRules.IN.rate, 0.01)), allowance: Math.max(0, num(s.taxRules && s.taxRules.IN && s.taxRules.IN.allowance, 1500000)) }
      },
      cashHealth: {
        safeRunwayMonths: Math.max(0.1, num(s.cashHealth && s.cashHealth.safeRunwayMonths, KM.CASH_HEALTH_DEFAULTS.safeRunwayMonths)),
        cautionRunwayMonths: Math.max(0, num(s.cashHealth && s.cashHealth.cautionRunwayMonths, KM.CASH_HEALTH_DEFAULTS.cautionRunwayMonths)),
        safeNetMarginPct: num(s.cashHealth && s.cashHealth.safeNetMarginPct, KM.CASH_HEALTH_DEFAULTS.safeNetMarginPct)
      },
      usExport: {
        fxRate: Math.max(1, num(s.usExport && s.usExport.fxRate, KM.US_EXPORT_DEFAULTS.fxRate)),
        freight: Math.max(0, num(s.usExport && s.usExport.freight, KM.US_EXPORT_DEFAULTS.freight)),
        insurance: Math.max(0, num(s.usExport && s.usExport.insurance, KM.US_EXPORT_DEFAULTS.insurance)),
        destinationCosts: Math.max(0, num(s.usExport && s.usExport.destinationCosts, KM.US_EXPORT_DEFAULTS.destinationCosts)),
        dutyRatePct: Math.max(0, num(s.usExport && s.usExport.dutyRatePct, KM.US_EXPORT_DEFAULTS.dutyRatePct))
      }
    };
    if (settings.cashHealth.cautionRunwayMonths > settings.cashHealth.safeRunwayMonths) {
      settings.cashHealth.cautionRunwayMonths = settings.cashHealth.safeRunwayMonths;
    }

    const app = Object.assign({ entered: false, activeView: 'dashboard', activeCountry: 'ID' }, raw.app || {});
    if (!KM.COUNTRIES[app.activeCountry]) app.activeCountry = 'ID';
    if (app.activeView === 'welcome') app.activeView = 'dashboard';
    if (!raw.meta || !app.entered) app.entered = false;

    const accessRaw = raw.accountantAccess || {};
    const acc = accessRaw.accountant || {};
    const accountantAccess = {
      status: accessRaw.status === 'revoked' ? 'revoked' : 'active',
      scope: 'view_only',
      grantedAt: accessRaw.grantedAt || KM.DateUtil.ago(21),
      lastReviewed: accessRaw.lastReviewed || KM.DateUtil.ago(2),
      accountant: {
        name: str(acc.name, 'Raka Mahendra').slice(0, 80),
        firm: str(acc.firm, 'Mahendra & Rekan').slice(0, 100),
        email: str(acc.email, 'raka@mahendra.example').slice(0, 120),
        credential: str(acc.credential, 'Illustrative CA profile').slice(0, 120)
      }
    };

    return {
      schemaVersion: SCHEMA,
      meta: {
        seed: str(raw.meta && raw.meta.seed, 'DEMO-1.0'),
        generatedAt: str(raw.meta && raw.meta.generatedAt, new Date().toISOString()),
        updatedAt: str(raw.meta && raw.meta.updatedAt, new Date().toISOString()),
        idCounters: (raw.meta && raw.meta.idCounters) || null,
        invoiceCounters: (raw.meta && raw.meta.invoiceCounters) || { ID: 0, IN: 0, US: 0 }
      },
      app: { entered: Boolean(app.entered), activeView: app.activeView, activeCountry: app.activeCountry },
      prefs, settings, transactions: tx, invoices, accountantAccess
    };
  }

  KM.Storage = {
    KEY,
    save(state) {
      try {
        state.meta.updatedAt = new Date().toISOString();
        if (state.app.entered) state.prefs.welcomeSeen = true;
        const serialized = JSON.stringify(state);
        localStorage.setItem(KEY, serialized);
        return true;
      } catch (err) {
        console.warn('[KasMate] Could not save state', err);
        return false;
      }
    },
    load() {
      let rawText = null;
      let parsed = null;
      try {
        rawText = localStorage.getItem(KEY);
        if (rawText) {
          parsed = JSON.parse(rawText);
          const valid = validateState(parsed);
          if (valid) return valid;
          // Preserve a corrupt copy for inspection before falling back.
          try { localStorage.setItem(BACKUP_KEY, rawText); } catch (_) { /* ignore */ }
        }
      } catch (err) {
        console.warn('[KasMate] Stored state could not be read; rebuilding sample state.', err);
        try { if (rawText) localStorage.setItem(BACKUP_KEY, rawText); } catch (_) { /* ignore */ }
      }
      const fresh = KM.buildSeedState();
      this.save(fresh);
      return fresh;
    },
    reset() {
      const fresh = KM.buildSeedState();
      fresh.app.entered = true;
      fresh.app.activeView = 'dashboard';
      fresh.app.activeCountry = 'ID';
      fresh.prefs.welcomeSeen = true;
      this.save(fresh);
      return fresh;
    },
    nextId(state, country) {
      if (!state.meta.idCounters) state.meta.idCounters = { ID: 0, IN: 0, US: 0 };
      const list = state.transactions.filter((t) => t.country === country);
      let max = Number(state.meta.idCounters[country]) || 0;
      list.forEach((t) => {
        const m = /^TX-[A-Z]{2}-(\d+)$/.exec(t.id || '');
        if (m) max = Math.max(max, Number(m[1]));
      });
      max += 1;
      state.meta.idCounters[country] = max;
      return `TX-${country}-${String(max).padStart(4, '0')}`;
    },
    clone,
    validateState
  };
})();
