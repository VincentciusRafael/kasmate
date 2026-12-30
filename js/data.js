/* KasMate — sample dataset & default state (fixed rules, date-relative to first run) */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function shift(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return d;
  }
  function ago(days) { return iso(shift(-days)); }
  function inDays(days) { return iso(shift(days)); }
  function roundTo(n, step) { return Math.round(n / step) * step; }

  KM.DateUtil = {
    pad, iso, ago, inDays,
    today: () => iso(shift(0)),
    parse: (s) => { const p = String(s).split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1, 12, 0, 0); },
    addDays: (s, n) => { const d = KM.DateUtil.parse(s); d.setDate(d.getDate() + n); return iso(d); },
    daysBetween: (a, b) => Math.round((KM.DateUtil.parse(b) - KM.DateUtil.parse(a)) / 86400000),
    monthShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    format(s) {
      if (!s) return '—';
      const d = KM.DateUtil.parse(s);
      return `${d.getDate()} ${KM.DateUtil.monthShort[d.getMonth()]} ${d.getFullYear()}`;
    },
    formatShort(s) {
      if (!s) return '—';
      const d = KM.DateUtil.parse(s);
      return `${d.getDate()} ${KM.DateUtil.monthShort[d.getMonth()]}`;
    }
  };

  KM.buildSeedState = function () {
    const today = ago(0);
    const tx = [];
    const invoices = [];
    const counters = { ID: 0, IN: 0, US: 0 };

    function addTx(country, data) {
      const c = KM.getCountry(country);
      counters[country] += 1;
      const quantity = data.quantity === undefined ? null : data.quantity;
      const unitPrice = data.unitPrice === undefined ? null : data.unitPrice;
      const total = data.total !== undefined ? data.total : Math.round(quantity * unitPrice * 100) / 100;
      const t = {
        id: `TX-${country}-${String(counters[country]).padStart(4, '0')}`,
        date: data.date || today,
        country,
        currency: c.currency,
        description: data.description,
        category: data.category || KM.CATEGORY_BY_TYPE[data.type] || 'Other Transactions',
        type: data.type || 'other',
        quantity,
        unitPrice,
        unit: data.unit || null,
        total,
        taxable: Boolean(data.taxable),
        status: data.status || 'confirmed',
        paymentMethod: data.paymentMethod || c.defaultPayment,
        invoiceId: data.invoiceId || null,
        customer: data.customer || null,
        relatedTransactionId: data.relatedTransactionId || null,
        subcategory: data.subcategory || null,
        sourceText: data.sourceText || null,
        notes: data.notes || null,
        incoterm: data.incoterm || null,
        createdAt: data.createdAt || `${data.date || today}T09:00:00.000Z`
      };
      tx.push(t);
      return t;
    }

    function addInvoice(country, data) {
      const c = KM.getCountry(country);
      const total = data.items.reduce((s, it) => s + it.total, 0);
      const inv = {
        id: data.id,
        number: data.id,
        country,
        currency: c.currency,
        customer: data.customer,
        items: data.items,
        total,
        date: data.date,
        dueDate: data.dueDate,
        status: data.status || 'unpaid',
        paidDate: data.paidDate || null,
        taxable: country !== 'US',
        notes: data.notes || '',
        createdAt: data.createdAt || `${data.date}T09:00:00.000Z`
      };
      invoices.push(inv);
      return inv;
    }

    function item(description, quantity, unitPrice) {
      return { description, quantity, unitPrice, total: Math.round(quantity * unitPrice * 100) / 100 };
    }

    /* ============================ INDONESIA ============================ */
    // Historical opening capital (outside the trailing 12 months)
    addTx('ID', { date: ago(400), type: 'owner_deposit', description: 'Opening capital — business account', total: 50000000, paymentMethod: 'bank_transfer', notes: 'Equity contribution. Not revenue.' });

    // Daily café & retail sales over 365 days
    const idSalesDesc = ['Daily café & retail sales', 'Counter sales — coffee, tea & pastries', 'Dine-in & takeaway sales'];
    const idPay = ['qris', 'cash', 'qris', 'bank_transfer', 'cash', 'qris', 'qris'];
    let idDailyTotal = 0;
    for (let i = 0; i < 365; i++) {
      const d = shift(-i);
      const dow = d.getDay();
      const weekend = dow === 6 ? 390000 : dow === 0 ? 310000 : dow === 5 ? 190000 : 0;
      const growth = (364 - i) * 780;
      const wave = Math.sin(i / 17) * 110000;
      const noise = ((i * 7919) % 210000) - 105000;
      const amt = roundTo(1270000 + weekend + growth + wave + noise, 1000);
      idDailyTotal += amt;
      addTx('ID', {
        date: ago(i), type: 'income', description: idSalesDesc[i % 3], total: amt,
        taxable: true, paymentMethod: idPay[i % idPay.length], subcategory: 'Retail sales', status: 'confirmed'
      });
    }

    // Indonesia — non-taxable sale (marked in sample data)
    addTx('ID', { date: ago(52), type: 'income', description: 'Event space rental — marked non-taxable (sample)', total: 1500000, taxable: false, paymentMethod: 'bank_transfer', subcategory: 'Other income', notes: 'Owner marked non-taxable in this sample dataset.' });

    // Indonesia — credit sale & debt collection
    const idCredit = addTx('ID', { date: ago(18), type: 'income', description: 'Catering order — Bank Mandiri team (credit)', quantity: 30, unitPrice: 150000, total: 4500000, taxable: true, paymentMethod: 'credit', customer: 'Bank Mandiri team', subcategory: 'Wholesale' });
    addTx('ID', { date: ago(8), type: 'debt_payment', description: 'Part payment — Bank Mandiri team catering', total: 2000000, taxable: false, paymentMethod: 'bank_transfer', customer: 'Bank Mandiri team', relatedTransactionId: idCredit.id, notes: 'Collection of receivable; not new revenue.' });

    // Indonesia — refund
    addTx('ID', { date: ago(6), type: 'refund', description: 'Partial refund — 2 pastries (quality issue)', total: 45000, taxable: true, paymentMethod: 'cash', notes: 'Contra-revenue. Reduces net and taxable revenue.' });

    // Indonesia — monthly operating expenses
    for (let k = 0; k < 12; k++) {
      addTx('ID', { date: ago(4 + 30 * k), type: 'expense', description: 'Shop rent — Kemang outlet', total: 8500000, paymentMethod: 'bank_transfer', subcategory: 'Rent' });
      addTx('ID', { date: ago(1 + 30 * k), type: 'expense', description: 'Team payroll & benefits', total: 13500000, paymentMethod: 'bank_transfer', subcategory: 'Payroll' });
      addTx('ID', { date: ago(8 + 30 * k), type: 'expense', description: 'Electricity, water & internet', total: 1300000, paymentMethod: 'bank_transfer', subcategory: 'Utilities' });
      addTx('ID', { date: ago(12 + 30 * k), type: 'expense', description: 'Local promotion & content', total: 600000, paymentMethod: 'qris', subcategory: 'Marketing' });
    }
    // Raw materials — weekly
    for (let k = 0; k < 52; k++) {
      const amt = 1850000 + ((k * 37) % 9) * 45000 + k * 4000;
      addTx('ID', { date: ago(2 + 7 * k), type: 'expense', description: 'Coffee beans, milk & bakery ingredients', total: amt, paymentMethod: k % 3 === 0 ? 'bank_transfer' : 'cash', subcategory: 'Raw materials' });
    }
    // Packaging — fortnightly
    for (let k = 0; k < 26; k++) {
      addTx('ID', { date: ago(6 + 14 * k), type: 'expense', description: 'Cups, lids, bags & takeaway packaging', total: 700000 + (k % 4) * 35000, paymentMethod: 'qris', subcategory: 'Packaging' });
    }
    // Misc maintenance
    for (let k = 0; k < 7; k++) {
      addTx('ID', { date: ago(20 + 48 * k), type: 'expense', description: 'Equipment servicing & cleaning supplies', total: 350000 + (k % 3) * 50000, paymentMethod: 'cash', subcategory: 'Maintenance' });
    }

    // Indonesia — owner activity
    addTx('ID', { date: ago(140), type: 'owner_deposit', description: 'Owner added to business cash', total: 10000000, paymentMethod: 'bank_transfer', sourceText: 'owner added 10000000 to business cash', notes: 'Equity contribution; excluded from revenue.' });
    for (let k = 0; k < 12; k++) {
      addTx('ID', { date: ago(10 + 30 * k), type: 'owner_withdrawal', description: 'Owner drawing — personal use', total: 6000000, paymentMethod: 'bank_transfer', customer: 'Owner', notes: 'Distribution to owner; not a business expense.' });
    }
    // Pending safety confirmation (excluded until confirmed)
    addTx('ID', { date: ago(2), type: 'owner_deposit', description: 'Owner added to business cash', total: 2000000, paymentMethod: 'cash', status: 'pending', sourceText: 'owner added 2 juta to business cash', notes: 'Confirmation required: owner contributions are equity, not sales.' });

    // Indonesia — invoices
    addInvoice('ID', {
      id: 'INV-ID-001', country: 'ID', status: 'unpaid', date: ago(12), dueDate: ago(2),
      customer: { name: 'PT Sinar Pagi', email: 'finance@sinarpagi.example', phone: '+62 21 5550 0142', address: 'Jl. Jend. Sudirman, Jakarta' },
      items: [item('Catering package — 40 pax', 40, 75000)]
    });
    const invId2 = addInvoice('ID', {
      id: 'INV-ID-002', country: 'ID', status: 'paid', date: ago(6), dueDate: ago(1), paidDate: ago(4),
      customer: { name: 'Warung Kopi Timur', email: 'hello@warungtimur.example', phone: '+62 812 5550 0199', address: 'Jl. Timor, Bandung' },
      items: [item('Wholesale coffee beans — 5 kg', 5, 640000)]
    });
    addTx('ID', { date: invId2.paidDate, type: 'income', description: `Invoice ${invId2.number} — ${invId2.customer.name}`, quantity: 5, unitPrice: 640000, total: invId2.total, taxable: true, paymentMethod: 'bank_transfer', invoiceId: invId2.id, subcategory: 'Wholesale' });
    addInvoice('ID', {
      id: 'INV-ID-003', country: 'ID', status: 'unpaid', date: ago(1), dueDate: inDays(13),
      customer: { name: 'CV Artha Digital', email: 'ops@arthadigital.example', phone: '+62 22 5550 0110', address: 'Jl. Asia Afrika, Bandung' },
      items: [item('Office coffee subscription — monthly', 1, 2400000)]
    });

    /* ============================== INDIA ============================== */
    addTx('IN', { date: ago(400), type: 'owner_deposit', description: 'Opening capital — business account', total: 150000, paymentMethod: 'bank_transfer', notes: 'Equity contribution. Not revenue.' });
    addTx('IN', { date: ago(100), type: 'owner_deposit', description: 'Owner added to business cash', total: 25000, paymentMethod: 'bank_transfer', notes: 'Equity contribution; excluded from revenue.' });

    const inSalesDesc = ['Weekly sales — chai, snacks & packaged goods', 'Counter & wholesale sales — packaged snacks', 'Weekly store sales — food & beverages'];
    for (let i = 0; i < 52; i++) {
      const amt = roundTo(33000 + i * 60 + 900 * Math.sin(i * 0.9) + (((i * 37) % 11) - 5) * 180, 10);
      addTx('IN', {
        date: ago(7 + (51 - i) * 7), type: 'income', description: inSalesDesc[i % 3], total: amt,
        taxable: true, paymentMethod: i % 3 === 0 ? 'bank_transfer' : i % 5 === 0 ? 'cash' : 'upi', subcategory: 'Retail sales'
      });
    }
    addTx('IN', { date: ago(40), type: 'income', description: 'Sale of used display rack — marked non-taxable (sample)', total: 4000, taxable: false, paymentMethod: 'cash', subcategory: 'Other income' });

    const inCredit1 = addTx('IN', { date: ago(15), type: 'income', description: 'Packaged snacks — Sharma Ji (udhar)', quantity: 20, unitPrice: 150, total: 3000, taxable: true, paymentMethod: 'credit', customer: 'Sharma Ji', subcategory: 'Wholesale' });
    const inCredit2 = addTx('IN', { date: ago(28), type: 'income', description: 'Wholesale snacks — Gupta General Store (udhar)', quantity: 25, unitPrice: 100, total: 2500, taxable: true, paymentMethod: 'credit', customer: 'Gupta General Store', subcategory: 'Wholesale' });
    addTx('IN', { date: ago(12), type: 'debt_payment', description: 'Part payment — Gupta General Store (udhar)', total: 1000, taxable: false, paymentMethod: 'upi', customer: 'Gupta General Store', relatedTransactionId: inCredit2.id, notes: 'Collection of receivable; not new revenue.' });
    addTx('IN', { date: ago(22), type: 'refund', description: 'Damaged pouch refund — 2 packs', total: 500, taxable: true, paymentMethod: 'cash', notes: 'Contra-revenue.' });

    for (let k = 0; k < 52; k++) {
      addTx('IN', { date: ago(5 + 7 * k), type: 'expense', description: 'Milk, spices & tea leaves', total: 9200 + ((k * 13) % 7) * 180 - 540 + k * 12, paymentMethod: 'cash', subcategory: 'Raw materials' });
    }
    for (let k = 0; k < 26; k++) {
      addTx('IN', { date: ago(9 + 14 * k), type: 'expense', description: 'Packaging pouches & labels', total: 2400 + (k % 4) * 60, paymentMethod: 'upi', subcategory: 'Packaging' });
    }
    for (let k = 0; k < 12; k++) {
      addTx('IN', { date: ago(3 + 30 * k), type: 'expense', description: 'Shop rent — market lane', total: 18000, paymentMethod: 'bank_transfer', subcategory: 'Rent' });
      addTx('IN', { date: ago(6 + 30 * k), type: 'expense', description: 'Helper wages', total: 13000, paymentMethod: 'cash', subcategory: 'Payroll' });
      addTx('IN', { date: ago(10 + 30 * k), type: 'expense', description: 'Electricity & internet', total: 2600, paymentMethod: 'upi', subcategory: 'Utilities' });
    }
    for (let k = 0; k < 36; k++) {
      addTx('IN', { date: ago(4 + 10 * k), type: 'expense', description: 'Delivery & courier charges', total: 950 + ((k * 17) % 5) * 60, paymentMethod: 'upi', subcategory: 'Logistics' });
    }
    for (let k = 0; k < 12; k++) {
      addTx('IN', { date: ago(8 + 30 * k), type: 'owner_withdrawal', description: 'Owner drawing — personal use', total: 4000, paymentMethod: 'upi', customer: 'Owner', notes: 'Distribution to owner; not a business expense.' });
    }
    addTx('IN', { date: ago(3), type: 'owner_deposit', description: 'Owner added capital to shop', total: 10000, paymentMethod: 'cash', status: 'pending', sourceText: 'added 10000 rs capital to shop', notes: 'Confirmation required: owner contributions are equity, not sales.' });

    addInvoice('IN', {
      id: 'INV-IN-001', country: 'IN', status: 'paid', date: ago(6), dueDate: ago(1), paidDate: ago(4),
      customer: { name: 'Verma Stores', email: 'verma.stores@example.com', phone: '+91 98100 55501', address: 'Lajpat Nagar, New Delhi' },
      items: [item('Festive snack hampers — 25 packs', 25, 240)], taxable: true
    });
    const invIn1 = invoices.find((i) => i.id === 'INV-IN-001');
    addTx('IN', { date: invIn1.paidDate, type: 'income', description: `Invoice ${invIn1.number} — ${invIn1.customer.name}`, quantity: 25, unitPrice: 240, total: invIn1.total, taxable: true, paymentMethod: 'upi', invoiceId: invIn1.id, subcategory: 'Wholesale' });
    addInvoice('IN', {
      id: 'INV-IN-002', country: 'IN', status: 'unpaid', date: ago(2), dueDate: inDays(7),
      customer: { name: 'Metro Cafe', email: 'orders@metrocafe.example', phone: '+91 98100 55502', address: 'Connaught Place, New Delhi' },
      items: [item('Wholesale cookies — 12 packs', 12, 180)], taxable: true
    });

    /* ============================= US EXPORT ============================= */
    addTx('US', { date: ago(220), type: 'owner_deposit', description: 'Opening capital — export account', total: 1400, paymentMethod: 'bank_transfer', notes: 'Equity contribution. Not revenue.' });
    const usSales = [
      { d: 150, q: 60, p: 8.5 }, { d: 105, q: 90, p: 8.5 }, { d: 62, q: 80, p: 9 }, { d: 30, q: 110, p: 8.5 }, { d: 9, q: 70, p: 9 }
    ];
    usSales.forEach((s) => {
      addTx('US', { date: ago(s.d), type: 'income', description: `Export sale — tempeh chips ${s.q} bags FOB`, quantity: s.q, unitPrice: s.p, total: Math.round(s.q * s.p * 100) / 100, taxable: false, paymentMethod: 'bank_transfer', subcategory: 'Export sales', incoterm: 'FOB' });
    });
    const usCredit = addTx('US', { date: ago(18), type: 'income', description: 'Export sale — Pacific Foods LLC (net 30)', quantity: 80, unitPrice: 7.5, total: 600, taxable: false, paymentMethod: 'credit', customer: 'Pacific Foods LLC', subcategory: 'Export sales', incoterm: 'FOB' });
    addTx('US', { date: ago(4), type: 'debt_payment', description: 'Part payment — Pacific Foods LLC', total: 250, taxable: false, paymentMethod: 'bank_transfer', customer: 'Pacific Foods LLC', relatedTransactionId: usCredit.id, notes: 'Collection of receivable; not new revenue.' });

    const usExp = [
      [140, 'Export packaging & labels', 180, 'Packaging'], [100, 'Freight forwarder & documentation', 120, 'Logistics'], [146, 'Domestic freight to port', 85, 'Logistics'],
      [95, 'Export packaging & labels', 160, 'Packaging'], [70, 'Trade show booth deposit', 180, 'Marketing'], [58, 'Freight forwarder & documentation', 115, 'Logistics'],
      [101, 'Domestic freight to port', 85, 'Logistics'], [55, 'Export packaging & labels', 150, 'Packaging'], [58, 'Domestic freight to port', 80, 'Logistics'],
      [35, 'Sample courier to buyer', 48, 'Marketing'], [26, 'Domestic freight to port', 80, 'Logistics'], [22, 'Export packaging & labels', 145, 'Packaging'],
      [16, 'Product testing contribution', 95, 'Other'], [12, 'Freight forwarder & documentation', 110, 'Logistics'], [5, 'Domestic freight to port', 75, 'Logistics']
    ];
    usExp.forEach(([d, desc, amt, sub]) => {
      addTx('US', { date: ago(d), type: 'expense', description: desc, total: amt, paymentMethod: 'bank_transfer', subcategory: sub });
    });
    [110, 80, 50, 20].forEach((d) => addTx('US', { date: ago(d), type: 'owner_withdrawal', description: 'Owner drawing — personal use', total: 700, paymentMethod: 'bank_transfer', customer: 'Owner', notes: 'Distribution to owner; not a business expense.' }));
    addTx('US', { date: ago(12), type: 'owner_withdrawal', description: 'Owner drawing — personal use', total: 340, paymentMethod: 'bank_transfer', customer: 'Owner', notes: 'Distribution to owner; not a business expense.' });
    addTx('US', { date: ago(2), type: 'refund', description: 'Partial refund request — damaged bag', total: 40, taxable: false, paymentMethod: 'bank_transfer', status: 'pending', sourceText: 'refund 40 dollars to customer for one damaged bag', notes: 'Confirmation required: partial refund reduces revenue and cash, not an expense.' });

    addInvoice('US', {
      id: 'INV-US-001', country: 'US', status: 'paid', date: ago(27), dueDate: ago(13), paidDate: ago(25),
      customer: { name: 'Pacific Foods LLC', email: 'purchasing@pacificfoods.example', phone: '+1 (415) 555-0148', address: 'Oakland, CA, USA' },
      items: [item('Tempeh chips — 60 bags, FOB', 60, 8)], taxable: false
    });
    const invUs1 = invoices.find((i) => i.id === 'INV-US-001');
    addTx('US', { date: invUs1.paidDate, type: 'income', description: `Invoice ${invUs1.number} — ${invUs1.customer.name}`, quantity: 60, unitPrice: 8, total: invUs1.total, taxable: false, paymentMethod: 'bank_transfer', invoiceId: invUs1.id, subcategory: 'Export sales', incoterm: 'FOB' });
    addInvoice('US', {
      id: 'INV-US-002', country: 'US', status: 'unpaid', date: ago(1), dueDate: inDays(14),
      customer: { name: 'Harbor Market', email: 'buying@harbormarket.example', phone: '+1 (206) 555-0116', address: 'Seattle, WA, USA' },
      items: [item('Tempeh chips — trial order, 40 bags', 40, 8.5)], taxable: false
    });

    const settings = {
      businessName: 'Kopi Senja Nusantara',
      ownerName: 'Ayu Prameswari',
      email: 'ayu@kopisenja.example',
      taxRules: {
        ID: { rate: 0.005, allowance: 500000000 },
        IN: { rate: 0.01, allowance: 1500000 }
      },
      cashHealth: Object.assign({}, KM.CASH_HEALTH_DEFAULTS),
      usExport: Object.assign({}, KM.US_EXPORT_DEFAULTS)
    };

    return {
      schemaVersion: 1,
      meta: { seed: 'DEMO-1.0', generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), idCounters: counters },
      app: { entered: false, activeView: 'dashboard', activeCountry: 'ID' },
      prefs: {
        sidebarCollapsed: false,
        dashPeriod: '12m',
        chartView: 'monthly',
        taxPeriod: '12m',
        invoiceFilter: 'all',
        readNotifications: [],
        usChecklist: {},
        welcomeSeen: false
      },
      settings,
      transactions: tx,
      invoices,
      accountantAccess: {
        status: 'active',
        scope: 'view_only',
        grantedAt: ago(21),
        lastReviewed: ago(2),
        accountant: {
          name: 'Raka Mahendra',
          firm: 'Mahendra & Rekan',
          email: 'raka@mahendra.example',
          credential: 'Illustrative CA profile'
        }
      }
    };
  };

  KM._seedStats = null; // available after first build for QA
})();
