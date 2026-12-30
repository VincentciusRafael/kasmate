/* KasMate — country configuration & deterministic rule sets
 * IMPORTANT: All tax parameters below are ILLUSTRATIVE planning values.
 * They are unverified, not sourced from any regulator, and not tax advice.
 * Replace them only with parameters reviewed by a qualified professional.
 */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  KM.COUNTRIES = {
    ID: {
      code: 'ID',
      name: 'Indonesia',
      shortName: 'Indonesia',
      workspaceLabel: 'Indonesia workspace',
      currency: 'IDR',
      locale: 'id-ID',
      symbol: 'Rp',
      sequence: 'Rp',
      decimals: 0,
      flag: 'ID',
      focus: 'MSME Final Tax',
      focusShort: 'MSME final tax',
      taxLabel: 'Illustrative MSME final tax',
      description: 'Daily bookkeeping, cash health and a transparent MSME turnover-tax estimate.',
      accent: '#EF4444',
      defaultPayment: 'cash'
    },
    IN: {
      code: 'IN',
      name: 'India',
      shortName: 'India',
      workspaceLabel: 'India workspace',
      currency: 'INR',
      locale: 'en-IN',
      symbol: '₹',
      sequence: '₹',
      decimals: 0,
      flag: 'IN',
      focus: 'GST & small-business thresholds',
      focusShort: 'GST-style turnover',
      taxLabel: 'Illustrative GST-oriented turnover rule',
      description: 'GST-oriented calculation configuration with a configurable small-business threshold.',
      accent: '#F59E0B',
      defaultPayment: 'upi'
    },
    US: {
      code: 'US',
      name: 'US Export',
      shortName: 'US Export',
      workspaceLabel: 'US export workspace',
      currency: 'USD',
      locale: 'en-US',
      symbol: '$',
      sequence: '$',
      decimals: 2,
      flag: 'US',
      focus: 'Export readiness',
      focusShort: 'Export readiness',
      taxLabel: 'Export landed cost (no income tax modelled)',
      description: 'Export cashbook, currency conversion, landed-cost estimate and an FDA readiness checklist.',
      accent: '#3B82F6',
      defaultPayment: 'bank_transfer'
    }
  };

  /* Tax rules: illustrative rules are deliberately marked verified:false.
   * `rate` and `allowance` are illustrative planning parameters, editable in Settings.
   * No official rates, thresholds or legal references are claimed. */
  KM.BASE_TAX_RULES = {
    ID: {
      country: 'ID',
      name: 'MSME Turnover (Illustrative Rule)',
      shortName: 'MSME turnover',
      version: 'Illustrative 1.0',
      verified: false,
      currency: 'IDR',
      effectiveDate: 'Planning date: today',
      rate: 0.005,                 // illustrative 0.5%
      allowance: 500000000,        // illustrative Rp 500M allowance
      thresholdLabel: 'Illustrative turnover allowance',
      rateLabel: 'Illustrative rate',
      basis: 'turnover',
      formula: 'max(0, Taxable revenue − Allowance) × Rate',
      formulaHuman: 'max(0, Taxable revenue − Rp 500,000,000) × 0.5%',
      rounding: 'nearest whole rupiah',
      notes: [
        'Illustrative rule only. Rate and allowance are planning parameters — not verified official figures.',
        'Only confirmed Sales marked taxable enter the base. Owner deposits, owner withdrawals, customer debt repayments and non-taxable sales are excluded.',
        'Taxable refunds reduce the taxable revenue base before the allowance is applied.'
      ],
      disclaimer: 'This is an illustrative estimate only. It is not official tax advice, a tax return, or a statement of current law. Confirm all rates, thresholds and eligibility with a qualified tax professional.'
    },
    IN: {
      country: 'IN',
      name: 'GST-Style Turnover (Illustrative Rule)',
      shortName: 'GST-style turnover',
      version: 'Illustrative 1.0',
      verified: false,
      currency: 'INR',
      effectiveDate: 'Planning date: today',
      rate: 0.01,                  // illustrative 1%
      allowance: 1500000,          // illustrative ₹15L threshold
      thresholdLabel: 'Illustrative small-business threshold',
      rateLabel: 'Illustrative rate',
      basis: 'turnover',
      formula: 'max(0, Taxable turnover − Threshold) × Rate',
      formulaHuman: 'max(0, Taxable turnover − ₹1,500,000) × 1%',
      rounding: 'nearest whole rupee',
      notes: [
        'Illustrative rule only. It is a simplified turnover estimate, not a GST return or composition-scheme determination.',
        'Real GST depends on supply type, place of supply, registration, input tax credit and applicable returns. None of those are modelled here.',
        'Threshold and rate are editable planning parameters — not verified official figures.'
      ],
      disclaimer: 'This is a simplified illustrative estimate. It does not represent official GST law, rates, thresholds or eligibility. Consult a qualified tax professional before relying on any figure.'
    },
    US: {
      country: 'US',
      name: 'US Export Readiness Planner',
      shortName: 'Landed cost',
      version: 'Illustrative 1.0',
      verified: false,
      currency: 'USD',
      effectiveDate: 'Planning date: today',
      rate: null,
      allowance: null,
      thresholdLabel: 'Not applicable',
      rateLabel: 'Not applicable',
      basis: 'landed_cost',
      formula: 'Goods value + Freight + Insurance + Duty + Destination costs',
      formulaHuman: 'FOB goods + international freight + insurance + (dutiable value × duty rate) + destination costs',
      notes: [
        'No income or sales tax estimate is modelled for US Export mode.',
        'Landed cost is a planning estimate based on the inputs you provide, including any tariff rate you enter.',
        'HS/HTS codes, duty rates, FX rates and FDA requirements must be verified with official sources and a customs broker.'
      ],
      disclaimer: 'Planning estimate only. Not customs, legal, tax or FDA advice. Tariff rates, fees, FX rates and regulatory requirements must be verified with official sources.'
    }
  };

  KM.TRANSACTION_TYPES = {
    income: { label: 'Sale / Income', icon: 'trending-up', tone: 'emerald' },
    expense: { label: 'Business expense', icon: 'arrow-down-left', tone: 'slate' },
    owner_deposit: { label: 'Owner deposit', icon: 'wallet', tone: 'blue' },
    owner_withdrawal: { label: 'Personal withdrawal', icon: 'user', tone: 'violet' },
    debt_payment: { label: 'Customer debt', icon: 'history', tone: 'amber' },
    refund: { label: 'Refund', icon: 'undo', tone: 'rose' },
    other: { label: 'Other', icon: 'layers', tone: 'slate' }
  };

  KM.CATEGORIES = ['Sales', 'Business Expenses', 'Owner Deposits', 'Personal Withdrawals', 'Customer Debts', 'Refunds', 'Other Transactions'];

  KM.CATEGORY_BY_TYPE = {
    income: 'Sales',
    expense: 'Business Expenses',
    owner_deposit: 'Owner Deposits',
    owner_withdrawal: 'Personal Withdrawals',
    debt_payment: 'Customer Debts',
    refund: 'Refunds',
    other: 'Other Transactions'
  };

  KM.TYPE_BY_CATEGORY = Object.fromEntries(Object.entries(KM.CATEGORY_BY_TYPE).map(([k, v]) => [v, k]));

  KM.PAYMENT_METHODS = {
    cash: { label: 'Cash', icon: 'banknote' },
    bank_transfer: { label: 'Bank transfer', icon: 'landmark' },
    qris: { label: 'QRIS', icon: 'credit-card' },
    upi: { label: 'UPI', icon: 'credit-card' },
    card: { label: 'Debit / credit card', icon: 'credit-card' },
    credit: { label: 'Credit (unpaid)', icon: 'clock' },
    other: { label: 'Other', icon: 'wallet' }
  };

  KM.EXPENSE_SUBCATEGORIES = {
    'Raw materials': ['bahan baku', 'kopi', 'coffee', 'milk', 'susu', 'tea', 'spices', 'beans', 'flour', 'ingredient', 'materials', 'milk, spices'],
    'Rent': ['rent', 'sewa', 'lease', 'shop rent', 'stall'],
    'Payroll': ['salary', 'gaji', 'wages', 'payroll', 'helper', 'staff'],
    'Utilities': ['electricity', 'listrik', 'internet', 'wifi', 'water', 'air', 'utilities', 'phone', 'pulsa'],
    'Packaging': ['packaging', 'kemasan', 'pouch', 'label', 'cups', 'cup', 'box', 'boxes', 'bags for'],
    'Logistics': ['delivery', 'freight', 'shipping', 'courier', 'logistik', 'transport', 'forwarder', 'documentation'],
    'Marketing': ['marketing', 'ads', 'iklan', 'promo', 'trade show', 'booth', 'sample'],
    'Maintenance': ['repair', 'maintenance', 'servis', 'cleaning', 'perbaikan'],
    'Other': []
  };

  KM.US_FDA_CHECKLIST = [
    { id: 'facility', label: 'Facility registration (FFR) reviewed for the manufacturing site', hint: 'Food facility registration is generally an FDA requirement for facilities manufacturing/processing food for US consumption. Confirm applicability.' },
    { id: 'agent', label: 'US agent identified for a foreign facility', hint: 'A foreign facility may need a US agent. Verify with a qualified US regulatory consultant.' },
    { id: 'prior_notice', label: 'Prior notice process planned for each shipment', hint: 'FDA prior notice is generally required for imported food shipments. KasMate does not file anything.' },
    { id: 'labels', label: 'English labels drafted with Nutrition Facts and allergens', hint: 'US food labeling rules are detailed. Have labels reviewed by a labelling specialist.' },
    { id: 'preventive', label: 'Preventive controls / food safety plan in place', hint: 'FSMA preventive controls may apply depending on the product and facility. Confirm with a food safety expert.' },
    { id: 'hts', label: 'HS/HTS code and duty rate verified separately', hint: 'KasMate does not look up HTS codes or official duty rates. Confirm with a licensed customs broker.' }
  ];

  KM.US_INCOTERMS = [
    { value: 'FOB', label: 'FOB — Free On Board (origin)' },
    { value: 'CIF', label: 'CIF — Cost, Insurance & Freight' },
    { value: 'DDP', label: 'DDP — Delivered Duty Paid' }
  ];

  KM.PARSER_EXAMPLES = {
    ID: [
      { label: 'Normal sale', text: 'Sold 15 iced coffees @20k cash', tone: 'emerald' },
      { label: 'Business expense', text: 'beli bahan baku 150 ribu', tone: 'slate' },
      { label: 'Owner deposit', text: 'Owner added 500000 to business cash', tone: 'blue' },
      { label: 'Personal withdrawal', text: 'ambil uang usaha 200 ribu untuk kebutuhan pribadi', tone: 'violet' }
    ],
    IN: [
      { label: 'Customer debt repayment', text: 'sharma ji paid 3000 rs udhar', tone: 'amber' },
      { label: 'Normal sale', text: 'sold 20 chai cups @40 rs cash', tone: 'emerald' },
      { label: 'Business expense', text: 'paid 1200 rs for packaging pouches', tone: 'slate' },
      { label: 'Owner deposit', text: 'owner added 10000 rs to business cash', tone: 'blue' }
    ],
    US: [
      { label: 'Export sale', text: 'ship 50 bags tempeh chips to USA @USD 8 FOB', tone: 'emerald' },
      { label: 'Export cost', text: 'paid 120 dollars for export packaging', tone: 'slate' },
      { label: 'Owner deposit', text: 'owner added 500 dollars to business cash', tone: 'blue' },
      { label: 'Personal withdrawal', text: 'owner withdrew 200 dollars for personal use', tone: 'violet' }
    ]
  };

  KM.CASH_HEALTH_DEFAULTS = {
    safeRunwayMonths: 3,
    cautionRunwayMonths: 1,
    safeNetMarginPct: 5
  };

  KM.US_EXPORT_DEFAULTS = {
    fxRate: 16000,          // indicative user-editable IDR per USD (not live)
    freight: 185,
    insurance: 12,
    destinationCosts: 95,
    dutyRatePct: 0
  };

  KM.getCountry = function (code) {
    return KM.COUNTRIES[code] || KM.COUNTRIES.ID;
  };
})();
