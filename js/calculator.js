/* KasMate — deterministic financial engine: formatting, summaries, cash health, tax & landed cost */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  /* ------------------------------- Formatting ------------------------------- */
  const Format = {
    _decimals(v) { return Math.abs(v % 1) > 1e-9 ? 2 : 0; },
    money(value, countryCode, opts) {
      opts = opts || {};
      const c = KM.getCountry(countryCode);
      let v = Number(value);
      if (!Number.isFinite(v)) v = 0;
      if (opts.abs) v = Math.abs(v);
      const neg = v < 0;
      const av = Math.abs(v);
      let numberStr;
      const decimals = opts.decimals !== undefined ? opts.decimals : c.decimals;
      if (opts.compact) {
        numberStr = Format.compactNumber(av, countryCode);
      } else if (decimals === 0) {
        numberStr = new Intl.NumberFormat(c.locale, { maximumFractionDigits: 0 }).format(Math.round(av));
      } else {
        numberStr = new Intl.NumberFormat(c.locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(av);
      }
      const space = countryCode === 'ID' ? ' ' : '';
      let out = `${c.symbol}${space}${numberStr}`;
      if (neg) out = `−${out}`;
      if (opts.sign && !neg && v > 0) out = `+${out}`;
      return out;
    },
    compactNumber(abs, countryCode) {
      if (countryCode === 'INR' || countryCode === 'IN') {
        if (abs >= 1e7) return `${+(abs / 1e7).toFixed(abs >= 1e8 ? 0 : 1)}Cr`;
        if (abs >= 1e5) return `${+(abs / 1e5).toFixed(abs >= 1e6 ? 0 : 1)}L`;
        if (abs >= 1e3) return `${+(abs / 1e3).toFixed(0)}k`;
        return `${Math.round(abs)}`;
      }
      if (countryCode === 'ID' || countryCode === 'IDR') {
        if (abs >= 1e9) return `${+(abs / 1e9).toFixed(1)}B`;
        if (abs >= 1e6) return `${+(abs / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
        if (abs >= 1e3) return `${+(abs / 1e3).toFixed(0)}k`;
        return `${Math.round(abs)}`;
      }
      if (abs >= 1e6) return `${+(abs / 1e6).toFixed(1)}M`;
      if (abs >= 1e3) return `${+(abs / 1e3).toFixed(1)}k`;
      return `${Math.round(abs)}`;
    },
    moneyCompact(value, countryCode) {
      const c = KM.getCountry(countryCode);
      const v = Number(value) || 0;
      const neg = v < 0;
      const space = countryCode === 'ID' ? ' ' : '';
      const label = `${c.symbol}${space}${Format.compactNumber(Math.abs(v), countryCode)}`;
      return neg ? `−${label}` : label;
    },
    signedMoney(value, countryCode) {
      const v = Number(value) || 0;
      if (v === 0) return Format.money(0, countryCode);
      return `${v > 0 ? '+' : '−'}${Format.money(Math.abs(v), countryCode)}`;
    },
    number(value, decimals) {
      return new Intl.NumberFormat('en-US', { maximumFractionDigits: decimals === undefined ? 2 : decimals }).format(Number(value) || 0);
    },
    percent(value, decimals) {
      const n = Number(value) || 0;
      return `${n.toFixed(decimals === undefined ? 1 : decimals)}%`;
    },
    initials(name) {
      return String(name || 'K').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'K';
    }
  };
  KM.Format = Format;

  /* --------------------------------- Periods -------------------------------- */
  const PERIODS = [
    { value: 'month', label: 'This month' },
    { value: '30d', label: 'Last 30 days' },
    { value: '90d', label: 'Last 90 days' },
    { value: '12m', label: 'Last 12 months' },
    { value: 'all', label: 'All time' }
  ];
  KM.PERIODS = PERIODS;
  KM.periodLabel = function (p) { const f = PERIODS.find((x) => x.value === p); return f ? f.label : 'Last 12 months'; };

  function periodStart(period, today) {
    const t = today || KM.DateUtil.today();
    if (period === 'all') return null;
    if (period === 'month') return `${t.slice(0, 8)}01`;
    const map = { '30d': 29, '90d': 89, '12m': 364 };
    return KM.DateUtil.addDays(t, -(map[period] || 364));
  }
  KM.periodStart = periodStart;

  function inPeriod(t, period) {
    const start = periodStart(period);
    return !start || (t.date >= start && t.date <= KM.DateUtil.today());
  }
  KM.inPeriod = inPeriod;

  function confirmedFor(state, country) {
    return state.transactions.filter((t) => t.country === country && t.status === 'confirmed');
  }

  /* ------------------------------ Cash mechanics ----------------------------- */
  KM.cashImpactOf = function (t) {
    switch (t.type) {
      case 'income': return t.paymentMethod === 'credit' ? 0 : t.total;
      case 'expense': return -t.total;
      case 'owner_deposit': return t.total;
      case 'owner_withdrawal': return -t.total;
      case 'debt_payment': return t.total;
      case 'refund': return -t.total;
      default: return 0;
    }
  };

  function cashPosition(allConfirmed) {
    let cash = 0;
    allConfirmed.forEach((t) => { cash += KM.cashImpactOf(t); });
    return Math.round(cash * 100) / 100;
  }
  KM.cashPosition = cashPosition;

  function isOverdue(inv) {
    return inv.status === 'unpaid' && inv.dueDate < KM.DateUtil.today();
  }
  KM.isOverdue = isOverdue;

  function basicMetrics(txList) {
    const m = {
      count: txList.length,
      salesGross: 0, salesCount: 0,
      taxableSales: 0, taxableSalesCount: 0,
      nonTaxableSales: 0, nonTaxableSalesCount: 0,
      refunds: 0, refundsCount: 0, taxableRefunds: 0,
      expenses: 0, expensesCount: 0,
      ownerDeposits: 0, ownerDepositsCount: 0,
      ownerWithdrawals: 0, ownerWithdrawalsCount: 0,
      debtCollections: 0, debtCollectionsCount: 0,
      other: 0
    };
    txList.forEach((t) => {
      if (t.type === 'income') {
        m.salesGross += t.total; m.salesCount += 1;
        if (t.taxable) { m.taxableSales += t.total; m.taxableSalesCount += 1; }
        else { m.nonTaxableSales += t.total; m.nonTaxableSalesCount += 1; }
      } else if (t.type === 'refund') {
        m.refunds += t.total; m.refundsCount += 1;
        if (t.taxable) m.taxableRefunds += t.total;
      } else if (t.type === 'expense') {
        m.expenses += t.total; m.expensesCount += 1;
      } else if (t.type === 'owner_deposit') {
        m.ownerDeposits += t.total; m.ownerDepositsCount += 1;
      } else if (t.type === 'owner_withdrawal') {
        m.ownerWithdrawals += t.total; m.ownerWithdrawalsCount += 1;
      } else if (t.type === 'debt_payment') {
        m.debtCollections += t.total; m.debtCollectionsCount += 1;
      } else if (t.type === 'other') {
        m.other += t.total;
      }
    });
    m.revenue = m.salesGross - m.refunds;
    m.expenses = m.expenses;
    m.netProfit = m.revenue - m.expenses;
    m.marginPct = m.revenue > 0 ? (m.netProfit / m.revenue) * 100 : (m.netProfit < 0 ? -100 : 0);
    m.taxableRevenue = Math.max(0, m.taxableSales - m.taxableRefunds);
    m.expenseRatioPct = m.revenue > 0 ? (m.expenses / m.revenue) * 100 : 0;
    return m;
  }
  KM.basicMetrics = basicMetrics;

  /* --------------------------------- Tax rules -------------------------------- */
  KM.getRule = function (state, country) {
    const base = KM.BASE_TAX_RULES[country] || KM.BASE_TAX_RULES.ID;
    const override = state && state.settings && state.settings.taxRules ? state.settings.taxRules[country] : null;
    const rule = Object.assign({}, base, { notes: base.notes.slice() });
    if (override && country !== 'US') {
      if (Number.isFinite(Number(override.rate))) rule.rate = Number(override.rate);
      if (Number.isFinite(Number(override.allowance))) rule.allowance = Number(override.allowance);
    }
    if (country !== 'US') {
      const ratePct = +(rule.rate * 100).toFixed(4);
      const fmtRate = Format.money(rule.allowance, country);
      rule.formulaHuman = `max(0, Taxable revenue − ${fmtRate}) × ${ratePct}%`;
    }
    return rule;
  };

  function estimateTaxFromMetrics(state, country, period, txList) {
    const rule = KM.getRule(state, country);
    if (country === 'US') {
      return { country, currency: 'USD', mode: 'landed_cost', hasEstimate: false, estimatedTax: 0, pocket: 0, rule, period, periodLabel: KM.periodLabel(period) };
    }
    const m = basicMetrics(txList);
    const taxableRevenue = m.taxableRevenue;
    const allowance = rule.allowance;
    const aboveAllowance = Math.max(0, taxableRevenue - allowance);
    const estimatedTax = Math.round(aboveAllowance * rule.rate);
    const remainingThreshold = Math.max(0, allowance - taxableRevenue);
    const thresholdUsedPctRaw = allowance > 0 ? (taxableRevenue / allowance) * 100 : (taxableRevenue > 0 ? 100 : 0);
    const thresholdUsedPct = Math.min(100, thresholdUsedPctRaw);
    const ratePct = +(rule.rate * 100).toFixed(4);
    const fmt = (v) => Format.money(v, country);

    const steps = [
      {
        n: 1, title: 'Sum confirmed taxable sales',
        detail: `${m.taxableSalesCount} confirmed sales marked taxable · ${fmt(m.taxableSales)}`,
        expression: `Taxable sales = ${fmt(m.taxableSales)}`,
        value: m.taxableSales
      },
      {
        n: 2, title: 'Subtract taxable refunds',
        detail: `${m.refundsCount} refund${m.refundsCount === 1 ? '' : 's'} in period, of which ${fmt(m.taxableRefunds)} are taxable`,
        expression: `${fmt(m.taxableSales)} − ${fmt(m.taxableRefunds)} = ${fmt(taxableRevenue)}`,
        value: taxableRevenue
      },
      {
        n: 3, title: `Apply the ${rule.thresholdLabel.toLowerCase()} (illustrative)`,
        detail: `Allowance configured at ${fmt(allowance)} · remaining allowance after this period: ${fmt(remainingThreshold)}`,
        expression: `max(0, ${fmt(taxableRevenue)} − ${fmt(allowance)}) = ${fmt(aboveAllowance)}`,
        value: aboveAllowance
      },
      {
        n: 4, title: `Apply the ${rule.rateLabel.toLowerCase()} (illustrative)`,
        detail: `Rate configured at ${ratePct}% · rounded to ${rule.rounding}`,
        expression: `${fmt(aboveAllowance)} × ${ratePct}% = ${fmt(estimatedTax)}`,
        value: estimatedTax
      }
    ];

    return {
      country, currency: rule.currency, mode: 'turnover', hasEstimate: true, period, periodLabel: KM.periodLabel(period),
      rule,
      inputs: {
        taxableSales: m.taxableSales, taxableSalesCount: m.taxableSalesCount,
        taxableRefunds: m.taxableRefunds, refundsCount: m.refundsCount,
        nonTaxableSales: m.nonTaxableSales, nonTaxableSalesCount: m.nonTaxableSalesCount,
        recordedSales: m.salesGross, recordedSalesCount: m.salesCount,
        salesNet: m.revenue,
        taxableRevenue, allowance, rate: rule.rate, ratePct,
        remainingThreshold, thresholdUsedPct, thresholdUsedPctRaw,
        projectedAnnualTax: null
      },
      excluded: {
        ownerDeposits: m.ownerDeposits, ownerDepositsCount: m.ownerDepositsCount,
        ownerWithdrawals: m.ownerWithdrawals, ownerWithdrawalsCount: m.ownerWithdrawalsCount,
        debtCollections: m.debtCollections, debtCollectionsCount: m.debtCollectionsCount,
        nonTaxableSales: m.nonTaxableSales, nonTaxableSalesCount: m.nonTaxableSalesCount,
        businessExpenses: m.expenses, businessExpensesCount: m.expensesCount,
        refunds: m.refunds, refundsCount: m.refundsCount
      },
      nonTaxableTransactions: m.nonTaxableSales + m.ownerDeposits + m.debtCollections,
      aboveAllowance, estimatedTax, pocket: estimatedTax,
      formula: rule.formulaHuman, steps,
      auditId: `AUDIT-${country}-${String(rule.version).replace(/[^A-Za-z0-9]+/g, '-')}-${period.toUpperCase()}`,
      generatedAt: new Date().toISOString()
    };
  }

  KM.estimateTax = function (state, country, period) {
    const p = period || '12m';
    const list = confirmedFor(state, country).filter((t) => inPeriod(t, p));
    return estimateTaxFromMetrics(state, country, p, list);
  };

  /* ------------------------------ Cash health -------------------------------- */
  KM.cashHealth = function (state, country, period, summary) {
    const p = period || '12m';
    const cfg = state.settings.cashHealth;
    const allConfirmed = confirmedFor(state, country);
    const availableCash = summary ? summary.availableCash : cashPosition(allConfirmed);
    const last90Start = KM.DateUtil.addDays(KM.DateUtil.today(), -89);
    let exp90 = 0;
    allConfirmed.forEach((t) => { if (t.type === 'expense' && t.date >= last90Start && t.date <= KM.DateUtil.today()) exp90 += t.total; });
    const avgMonthlyExpenses = exp90 / 3;
    let runway = avgMonthlyExpenses > 0 ? availableCash / avgMonthlyExpenses : (availableCash > 0 ? 99 : 0);
    if (!Number.isFinite(runway)) runway = 99;
    const marginPct = summary ? summary.marginPct : basicMetrics(allConfirmed.filter((t) => inPeriod(t, p))).marginPct;

    let level = 'safe';
    let label = 'Safe';
    let headline = 'Business cash looks healthy.';
    let stateReason = '';
    if (availableCash <= 0 || runway < cfg.cautionRunwayMonths || marginPct < 0) {
      level = 'critical'; label = 'Critical'; headline = 'Immediate attention needed.';
      const reasons = [];
      if (availableCash <= 0) reasons.push('business cash is zero or negative');
      if (runway < cfg.cautionRunwayMonths) reasons.push(`cash runway is below the ${cfg.cautionRunwayMonths.toFixed(1)}-month caution floor`);
      if (marginPct < 0) reasons.push('the selected period is running at a loss');
      stateReason = reasons.join('; ');
    } else if (runway < cfg.safeRunwayMonths || marginPct < cfg.safeNetMarginPct) {
      level = 'caution'; label = 'Caution'; headline = 'Business cash needs attention.';
      const reasons = [];
      if (runway < cfg.safeRunwayMonths) reasons.push(`cash runway is below the ${cfg.safeRunwayMonths.toFixed(1)}-month safe target`);
      if (marginPct < cfg.safeNetMarginPct) reasons.push(`net margin is below the ${cfg.safeNetMarginPct}% safe target`);
      stateReason = reasons.join('; ');
    } else {
      stateReason = `cash runway is at least ${cfg.safeRunwayMonths.toFixed(1)} months and net margin is at least ${cfg.safeNetMarginPct}%`;
    }
    return {
      level, label, headline, reason: stateReason,
      availableCash, avgMonthlyExpenses, runwayMonths: runway, marginPct,
      thresholds: { safeRunwayMonths: cfg.safeRunwayMonths, cautionRunwayMonths: cfg.cautionRunwayMonths, safeNetMarginPct: cfg.safeNetMarginPct },
      formula: 'Runway = Available cash ÷ average monthly expenses (last 90 days)',
      indicators: [
        { key: 'runway', label: 'Cash runway', value: `${runway >= 98 ? '99+' : runway.toFixed(1)} months`, target: `${cfg.safeRunwayMonths.toFixed(1)}+ months`, status: runway < cfg.cautionRunwayMonths ? 'critical' : runway < cfg.safeRunwayMonths ? 'caution' : 'safe' },
        { key: 'margin', label: 'Net margin', value: `${marginPct.toFixed(1)}%`, target: `${cfg.safeNetMarginPct}%+`, status: marginPct < 0 ? 'critical' : marginPct < cfg.safeNetMarginPct ? 'caution' : 'safe' },
        { key: 'cash', label: 'Cash balance', value: Format.money(availableCash, country), target: 'Above zero', status: availableCash <= 0 ? 'critical' : 'safe' }
      ]
    };
  };

  /* --------------------------------- Summary --------------------------------- */
  KM.getSummary = function (state, country, period) {
    const p = period || '12m';
    const allConfirmed = confirmedFor(state, country);
    const scoped = allConfirmed.filter((t) => inPeriod(t, p));
    const m = basicMetrics(scoped);
    const availableCash = cashPosition(allConfirmed);
    const pending = state.transactions.filter((t) => t.country === country && t.status === 'pending');
    const creditSales = allConfirmed.filter((t) => t.type === 'income' && t.paymentMethod === 'credit').reduce((s, t) => s + t.total, 0);
    const debtCollected = allConfirmed.filter((t) => t.type === 'debt_payment').reduce((s, t) => s + t.total, 0);
    const receivables = Math.max(0, creditSales - debtCollected);
    const tax = estimateTaxFromMetrics(state, country, p, scoped);
    const taxableEstimate = country === 'US' ? 0 : tax.estimatedTax;
    const health = KM.cashHealth(state, country, p, {
      availableCash, marginPct: m.marginPct, revenue: m.revenue, netProfit: m.netProfit
    });
    // Top expense subcategory
    const bySub = {};
    scoped.forEach((t) => {
      if (t.type === 'expense') {
        const key = t.subcategory || 'Other';
        bySub[key] = (bySub[key] || 0) + t.total;
      }
    });
    const topExpense = Object.keys(bySub).sort((a, b) => bySub[b] - bySub[a]).map((k) => ({ name: k, total: bySub[k], share: m.expenses > 0 ? (bySub[k] / m.expenses) * 100 : 0 }))[0] || null;

    return {
      country, currency: KM.getCountry(country).currency, period: p, periodLabel: KM.periodLabel(p),
      periodStart: periodStart(p),
      revenue: m.revenue, salesGross: m.salesGross, refunds: m.refunds, expenses: m.expenses, netProfit: m.netProfit, marginPct: m.marginPct,
      availableCash, cashHealth: health, taxPocket: taxableEstimate, taxEstimate: tax, hasTaxEstimate: country !== 'US',
      receivables, pendingCount: pending.length, pendingTotal: pending.reduce((s, t) => s + t.total, 0),
      metrics: m, topExpense
    };
  };

  KM.getSummaryAllTime = function (state, country) {
    return KM.getSummary(state, country, 'all');
  };

  /* ---------------------------- US landed cost ------------------------------- */
  KM.estimateLandedCost = function (input) {
    const i = Object.assign({ productName: 'Tempeh chips', quantity: 50, unitPrice: 8, hsCode: '', incoterm: 'FOB', destination: 'United States', fxRate: 16000, freight: 185, insurance: 12, destinationCosts: 95, dutyRatePct: 0 }, input || {});
    const quantity = Math.max(0, Number(i.quantity) || 0);
    const unitPrice = Math.max(0, Number(i.unitPrice) || 0);
    const fxRate = Math.max(0, Number(i.fxRate) || 0);
    const freight = Math.max(0, Number(i.freight) || 0);
    const insurance = Math.max(0, Number(i.insurance) || 0);
    const destinationCosts = Math.max(0, Number(i.destinationCosts) || 0);
    const dutyRatePct = Math.max(0, Number(i.dutyRatePct) || 0);

    const goodsValue = Math.round(quantity * unitPrice * 100) / 100;
    const cifValue = Math.round((goodsValue + freight + insurance) * 100) / 100;
    const duty = Math.round(cifValue * (dutyRatePct / 100) * 100) / 100;
    const totalLanded = Math.round((cifValue + duty + destinationCosts) * 100) / 100;
    const perUnit = quantity > 0 ? Math.round((totalLanded / quantity) * 100) / 100 : 0;
    const idrEquivalent = Math.round(totalLanded * fxRate);

    const cleanHs = String(i.hsCode || '').replace(/[.\s-]/g, '');
    const hsValid = /^\d{6,10}$/.test(cleanHs);
    const usd = (v) => Format.money(v, 'US');
    const steps = [
      { n: 1, title: 'Calculate goods value (FOB)', detail: `${Format.number(quantity, 2)} units × ${usd(unitPrice)}`, expression: `${Format.number(quantity, 2)} × ${usd(unitPrice)} = ${usd(goodsValue)}`, value: goodsValue },
      { n: 2, title: 'Build the dutiable value', detail: 'Goods value + international freight + insurance (simplified CIF-type planning base)', expression: `${usd(goodsValue)} + ${usd(freight)} + ${usd(insurance)} = ${usd(cifValue)}`, value: cifValue },
      { n: 3, title: 'Apply your entered tariff rate', detail: `Duty rate entered by user: ${dutyRatePct}% · HS/HTS field: ${i.hsCode ? String(i.hsCode) : 'not provided'} (manual entry, not validated against a tariff schedule)`, expression: `${usd(cifValue)} × ${dutyRatePct}% = ${usd(duty)}`, value: duty },
      { n: 4, title: 'Add destination costs & total landed cost', detail: `Destination handling, brokerage & inland costs entered: ${usd(destinationCosts)}`, expression: `${usd(cifValue)} + ${usd(duty)} + ${usd(destinationCosts)} = ${usd(totalLanded)}`, value: totalLanded },
      { n: 5, title: 'Currency reference (editable FX)', detail: `Illustrative FX rate: ${Format.money(fxRate, 'ID')} per USD (not live)`, expression: `${usd(totalLanded)} × ${Format.money(fxRate, 'ID')} = ${Format.money(idrEquivalent, 'ID')}`, value: idrEquivalent }
    ];
    const warnings = [];
    if (!i.hsCode) warnings.push('HS/HTS code not entered. Duty calculation uses only the rate you provide.');
    else if (!hsValid) warnings.push('HS/HTS code should contain 6–10 digits. KasMate does not check it against an official tariff schedule.');
    if (dutyRatePct === 0) warnings.push('Tariff rate is 0%. Verify the applicable duty rate for your product and origin before relying on this estimate.');
    if (quantity <= 0) warnings.push('Enter a quantity greater than zero.');
    if (!(unitPrice > 0)) warnings.push('Enter a unit price greater than zero.');

    return {
      country: 'US', currency: 'USD', mode: 'landed_cost', input: Object.assign({}, i, { quantity, unitPrice, fxRate, freight, insurance, destinationCosts, dutyRatePct }),
      goodsValue, freight, insurance, cifValue, dutyRatePct, duty, destinationCosts, totalLanded, perUnit, fxRate, idrEquivalent,
      hsValid, warnings, steps,
      rule: KM.BASE_TAX_RULES.US,
      formula: 'Landed cost = Goods + Freight + Insurance + Duty + Destination costs',
      auditId: 'AUDIT-US-Illustrative-1.0',
      generatedAt: new Date().toISOString()
    };
  };

  /* ------------------------------ Chart series ------------------------------- */
  KM.chartSeries = function (state, country, view) {
    const confirmed = confirmedFor(state, country);
    const buckets = [];
    const today = KM.DateUtil.today();
    if (view === 'weekly') {
      for (let w = 7; w >= 0; w--) {
        const end = KM.DateUtil.addDays(today, -w * 7);
        const start = KM.DateUtil.addDays(end, -6);
        buckets.push({ key: start + '|' + end, start, end, label: KM.DateUtil.formatShort(start), revenue: 0, expenses: 0 });
      }
    } else {
      const base = KM.DateUtil.parse(today);
      for (let m = 5; m >= 0; m--) {
        const d = new Date(base.getFullYear(), base.getMonth() - m, 1);
        const y = d.getFullYear(); const mo = d.getMonth() + 1;
        const next = new Date(y, mo, 1);
        const end = new Date(next.getTime() - 86400000);
        const startStr = `${y}-${String(mo).padStart(2, '0')}-01`;
        const endStr = KM.DateUtil.iso(end);
        buckets.push({ key: startStr + '|' + endStr, start: startStr, end: endStr, label: KM.DateUtil.monthShort[mo - 1], revenue: 0, expenses: 0 });
      }
    }
    confirmed.forEach((t) => {
      const b = buckets.find((x) => t.date >= x.start && t.date <= x.end);
      if (!b) return;
      if (t.type === 'income') b.revenue += t.total;
      else if (t.type === 'refund') b.revenue -= t.total;
      else if (t.type === 'expense') b.expenses += t.total;
    });
    buckets.forEach((b) => { b.revenue = Math.round(b.revenue * 100) / 100; b.expenses = Math.round(b.expenses * 100) / 100; b.net = Math.round((b.revenue - b.expenses) * 100) / 100; });
    return buckets;
  };

  /* -------------------------------- Invoices --------------------------------- */
  KM.invoiceStats = function (state, country) {
    const list = state.invoices.filter((i) => i.country === country);
    const paid = list.filter((i) => i.status === 'paid');
    const unpaid = list.filter((i) => i.status === 'unpaid');
    const overdue = list.filter(isOverdue);
    return {
      count: list.length,
      paidCount: paid.length, paidTotal: paid.reduce((s, i) => s + i.total, 0),
      unpaidCount: unpaid.length, unpaidTotal: unpaid.reduce((s, i) => s + i.total, 0),
      overdueCount: overdue.length, overdueTotal: overdue.reduce((s, i) => s + i.total, 0),
      totalInvoiced: list.reduce((s, i) => s + i.total, 0)
    };
  };

  /* ------------------------------ Notifications ------------------------------- */
  KM.getNotifications = function (state) {
    const items = [];
    const today = KM.DateUtil.today();
    state.transactions.filter((t) => t.status === 'pending').forEach((t) => {
      const c = KM.getCountry(t.country);
      const label = KM.TRANSACTION_TYPES[t.type] ? KM.TRANSACTION_TYPES[t.type].label : 'Transaction';
      items.push({
        id: `pending-${t.id}`, tone: 'warning', icon: 'shield-alert',
        title: `${label} needs confirmation`,
        body: `${t.description} · ${Format.money(t.total, t.country)} · ${c.name}`,
        action: 'review', txId: t.id, time: t.date
      });
    });
    state.invoices.filter(isOverdue).forEach((inv) => {
      const c = KM.getCountry(inv.country);
      items.push({
        id: `overdue-${inv.id}`, tone: 'danger', icon: 'receipt',
        title: `${inv.number} is overdue`,
        body: `${inv.customer.name} · ${Format.money(inv.total, inv.country)} · due ${KM.DateUtil.formatShort(inv.dueDate)} · ${c.name}`,
        action: 'invoices', country: inv.country, time: inv.dueDate
      });
    });
    state.invoices.filter((i) => i.status === 'unpaid' && !isOverdue(i)).slice(0, 2).forEach((inv) => {
      items.push({
        id: `unpaid-${inv.id}`, tone: 'info', icon: 'clock',
        title: `${inv.number} awaits payment`,
        body: `${inv.customer.name} · ${Format.money(inv.total, inv.country)} · due ${KM.DateUtil.formatShort(inv.dueDate)}`,
        action: 'invoices', country: inv.country, time: inv.dueDate
      });
    });
    items.push({
      id: 'demo-rules-v1', tone: 'neutral', icon: 'info',
      title: 'Tax rules are illustrative and unverified',
      body: 'Rates and allowances are illustrative values you can edit in Settings. Confirm official figures before relying on them.',
      action: 'tax', time: today
    });
    return items.sort((a, b) => {
      const rank = { warning: 0, danger: 1, info: 2, neutral: 3 };
      return rank[a.tone] - rank[b.tone];
    }).slice(0, 8);
  };
})();
