/* KasMate — Tax Estimator: ID/IN turnover estimate with Audit Card + US export landed-cost planner */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  KM.Views = KM.Views || {};
  const esc = (s) => KM.UI.esc(s);
  const money = (v, c) => KM.Format.money(v, c);
  const icon = (n, s) => KM.UI.icon(n, s || 18);

  function pctText(rate) { return `${+(rate * 100).toFixed(4)}%`; }
  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function stamp() {
    try { return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date()); }
    catch (_) { return new Date().toISOString(); }
  }

  /* -------------------------------- Audit Card ------------------------------- */
  function buildAuditText(est, state) {
    const c = KM.getCountry(est.country);
    const lines = [];
    lines.push('KASMATE — AUDIT CARD');
    lines.push('==========================');
    lines.push(`Audit reference: ${est.auditId}`);
    lines.push(`Generated: ${stamp()}`);
    lines.push(`Business: ${state.settings.businessName}`);
    lines.push(`Country / currency: ${c.name} (${c.currency})`);
    lines.push('');
    if (est.mode === 'turnover') {
      lines.push(`Period: ${est.periodLabel}`);
      lines.push('');
      lines.push('1. INPUTS');
      lines.push(`- Recorded sales (${est.inputs.recordedSalesCount} entries): ${money(est.inputs.recordedSales, est.country)}`);
      lines.push(`- Taxable sales (${est.inputs.taxableSalesCount} entries): ${money(est.inputs.taxableSales, est.country)}`);
      lines.push(`- Taxable refunds: −${money(est.inputs.taxableRefunds, est.country)}`);
      lines.push(`- Net taxable revenue: ${money(est.inputs.taxableRevenue, est.country)}`);
      lines.push(`- Allowance: ${money(est.inputs.allowance, est.country)}`);
      lines.push(`- Rate: ${pctText(est.inputs.rate)}`);
      lines.push('');
      lines.push('2. RULE');
      lines.push(`${est.rule.name} ${est.rule.version} (not verified — illustrative values)`);
      lines.push(est.rule.formulaHuman);
      lines.push('');
      lines.push('3. STEPS');
      est.steps.forEach((s) => { lines.push(`${s.n}. ${s.title}: ${s.expression}`);
        lines.push(`   ${s.detail}`); });
      lines.push('');
      lines.push('4. RESULT');
      lines.push(`Estimated tax (illustrative): ${money(est.estimatedTax, est.country)}`);
      lines.push(`Tax pocket target: ${money(est.pocket, est.country)}`);
      lines.push(`Remaining allowance: ${money(est.inputs.remainingThreshold, est.country)}`);
      lines.push('');
      lines.push('5. DISCLAIMER');
      lines.push(est.rule.disclaimer);
      lines.push('');
      lines.push('Generated locally by KasMate. Not a filing, not tax advice.');
    } else {
      const i = est.input;
      lines.push('Mode: US Export readiness — landed cost planning (no income tax modelled)');
      lines.push('');
      lines.push('1. INPUTS');
      lines.push(`- Product: ${i.productName || 'Product'}`);
      lines.push(`- HS/HTS code: ${i.hsCode || 'not provided'}`);
      lines.push(`- Incoterm: ${i.incoterm}; Destination: ${i.destination}`);
      lines.push(`- Quantity: ${KM.Format.number(i.quantity, 2)} units at ${money(i.unitPrice, 'US')} each`);
      lines.push(`- Freight: ${money(est.freight, 'US')}; Insurance: ${money(est.insurance, 'US')}`);
      lines.push(`- Duty rate entered by user: ${i.dutyRatePct}%`);
      lines.push(`- Destination costs: ${money(est.destinationCosts, 'US')}`);
      lines.push(`- FX rate (editable, not live): ${money(i.fxRate, 'ID')} per USD`);
      lines.push('');
      lines.push('2. RULE');
      lines.push(`${est.rule.name} ${est.rule.version} (not verified — planning estimate)`);
      lines.push(est.rule.formula);
      lines.push('');
      lines.push('3. STEPS');
      est.steps.forEach((s) => { lines.push(`${s.n}. ${s.title}: ${s.expression}`);
        lines.push(`   ${s.detail}`); });
      lines.push('');
      lines.push('4. RESULT');
      lines.push(`Total landed cost: ${money(est.totalLanded, 'US')} (${money(est.perUnit, 'US')} per unit)`);
      lines.push(`Indicative IDR equivalent: ${money(est.idrEquivalent, 'ID')}`);
      if (est.warnings.length) { lines.push('Warnings:'); est.warnings.forEach((w) => lines.push(`- ${w}`)); }
      lines.push('');
      lines.push('5. DISCLAIMER');
      lines.push(est.rule.disclaimer);
      lines.push('');
      lines.push('Generated locally by KasMate. Not customs, legal, tax or FDA advice.');
    }
    return lines.join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      // Clipboard API resolves to undefined on success — normalise to a boolean so callers can trust it.
      return navigator.clipboard.writeText(text).then(() => true).catch(() => Boolean(legacyCopy(text)));
    }
    return Promise.resolve(Boolean(legacyCopy(text)));
  }
  function openCopyFallback(text) {
    KM.UI.openModal({
      title: 'Copy audit summary', eyebrow: 'Manual copy fallback', icon: 'copy', iconTone: 'navy', size: 'md',
      body: `<div class="form-banner info">${icon('info', 17)}<div><strong>Clipboard access was blocked by this browser</strong><p>The audit summary is selected below. Press Ctrl/Cmd + C to copy it manually.</p></div></div>
        <textarea class="audit-fallback-text" id="audit-fallback-text" readonly rows="14" aria-label="Audit summary text">${esc(text)}</textarea>`,
      footer: `<span class="modal-foot-note">${icon('lock', 14)} Generated locally · nothing sent anywhere</span><div class="modal-foot-right"><button type="button" class="btn btn-primary" data-modal-close>Done</button></div>`,
      onMount(panel) {
        const ta = panel.querySelector('#audit-fallback-text');
        if (ta) { ta.focus(); ta.select(); }
      }
    });
  }
  function legacyCopy(text) {
    let ta = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '-9999px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      // execCommand reports success/failure via its return value — trust it, or the
      // caller shows "Copied" even when the browser refused the copy.
      return document.execCommand('copy') === true;
    } catch (_) { return false; }
    finally { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); }
  }

  function openAuditCard(state, est) {
    const c = KM.getCountry(est.country);
    const isTurnover = est.mode === 'turnover';
    let inputRows = '';
    if (isTurnover) {
      inputRows = [
        ['Period', esc(est.periodLabel)],
        ['Recorded sales', `${money(est.inputs.recordedSales, est.country)} <small>${est.inputs.recordedSalesCount} confirmed entries</small>`],
        ['Taxable sales', `${money(est.inputs.taxableSales, est.country)} <small>${est.inputs.taxableSalesCount} entries marked taxable</small>`],
        ['Taxable refunds', `−${money(est.inputs.taxableRefunds, est.country)} <small>contra-revenue</small>`],
        ['Net taxable revenue', money(est.inputs.taxableRevenue, est.country)],
        ['Allowance (illustrative)', money(est.inputs.allowance, est.country)],
        ['Rate (illustrative)', pctText(est.inputs.rate)]
      ].map(([k, v]) => `<div class="audit-kv"><span>${k}</span><strong>${v}</strong></div>`).join('');
    } else {
      const i = est.input;
      inputRows = [
        ['Product', esc(i.productName || 'Product')],
        ['HS / HTS code', esc(i.hsCode || 'Not provided')],
        ['Incoterm', `${esc(i.incoterm)} · ${esc(i.destination || 'United States')}`],
        ['Quantity × unit price', `${KM.Format.number(i.quantity, 2)} × ${money(i.unitPrice, 'US')} = ${money(est.goodsValue, 'US')}`],
        ['Freight', money(est.freight, 'US')],
        ['Insurance', money(est.insurance, 'US')],
        ['Duty rate (entered by you)', `${esc(String(i.dutyRatePct))}%`],
        ['Destination costs', money(est.destinationCosts, 'US')],
        ['FX rate (editable, not live)', `${money(i.fxRate, 'ID')} per USD`]
      ].map(([k, v]) => `<div class="audit-kv"><span>${k}</span><strong>${v}</strong></div>`).join('');
    }
    const resultBlock = isTurnover
      ? `<div class="audit-result-main"><small>ESTIMATED TAX · ILLUSTRATIVE</small><strong class="num">${money(est.estimatedTax, est.country)}</strong></div>
         <div class="audit-result-side">
           <div><small>Tax pocket target</small><strong class="num">${money(est.pocket, est.country)}</strong></div>
           <div><small>Remaining allowance</small><strong class="num">${money(est.inputs.remainingThreshold, est.country)}</strong></div>
           <div><small>Taxable revenue above allowance</small><strong class="num">${money(est.aboveAllowance, est.country)}</strong></div>
         </div>`
      : `<div class="audit-result-main"><small>TOTAL LANDED COST · PLANNING ESTIMATE</small><strong class="num">${money(est.totalLanded, 'US')}</strong></div>
         <div class="audit-result-side">
           <div><small>Per unit</small><strong class="num">${money(est.perUnit, 'US')}</strong></div>
           <div><small>Indicative IDR equivalent</small><strong class="num">${money(est.idrEquivalent, 'ID')}</strong></div>
           <div><small>Duty at entered rate</small><strong class="num">${money(est.duty, 'US')}</strong></div>
         </div>`;
    const body = `<div class="audit-sheet">
      <div class="audit-top">
        <div class="audit-brand"><span class="brand-mark sm">${icon('shield', 16)}</span><div><strong>KasMate Audit Card</strong><small>${esc(est.auditId)}</small></div></div>
        <div class="audit-stamp"><span class="demo-tag"><span>UNVERIFIED</span>Illustrative estimate</span><small>${esc(stamp())}</small></div>
      </div>
      <div class="audit-meta">
        <div><small>BUSINESS</small><strong>${esc(state.settings.businessName)}</strong></div>
        <div><small>JURISDICTION / CURRENCY</small><strong>${esc(c.name)} · ${esc(c.currency)}</strong></div>
        <div><small>${isTurnover ? 'PERIOD' : 'MODE'}</small><strong>${isTurnover ? esc(est.periodLabel) : 'US Export · landed cost'}</strong></div>
      </div>
      <section class="audit-sec">
        <h3><span>01</span> Inputs</h3>
        <div class="audit-kv-grid">${inputRows}</div>
      </section>
      <section class="audit-sec">
        <h3><span>02</span> Rule applied</h3>
        <div class="audit-rule">
          <div class="audit-rule-head"><strong>${esc(est.rule.name)} · ${esc(est.rule.version)}</strong><span class="badge badge-amber">${icon('alert-triangle', 13)} Unverified illustrative rule</span></div>
          <code class="audit-formula">${esc(est.rule.formula)}</code>
          <p>${esc(est.rule.formulaHuman)} · Rounding: ${esc(est.rule.rounding || 'as entered')}</p>
          <ul>${est.rule.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
        </div>
      </section>
      <section class="audit-sec">
        <h3><span>03</span> Calculation steps</h3>
        <ol class="audit-steps">
          ${est.steps.map((s) => `<li><div class="audit-step-head"><strong>${esc(s.title)}</strong><span>${s.n}</span></div><p>${esc(s.detail)}</p><code>${esc(s.expression)}</code></li>`).join('')}
        </ol>
      </section>
      <section class="audit-sec">
        <h3><span>04</span> Result</h3>
        <div class="audit-result">${resultBlock}</div>
        ${!isTurnover && est.warnings && est.warnings.length ? `<ul class="audit-warnings">${est.warnings.map((w) => `<li>${icon('alert-triangle', 14)} ${esc(w)}</li>`).join('')}</ul>` : ''}
        ${isTurnover ? `<p class="audit-result-note">${icon('info', 14)} This is the amount KasMate sets aside as the <strong>tax pocket</strong> for the selected period under the configured illustrative rule. It is not a payment, filing or assessment.</p>` : ''}
      </section>
      <section class="audit-sec audit-disclaimer">
        <h3><span>05</span> Disclaimer</h3>
        <p>${esc(est.rule.disclaimer)}</p>
        <p class="audit-fine">Generated locally by KasMate from confirmed records stored in this browser. Pending transactions are excluded. No data was transmitted to any server.</p>
      </section>
    </div>`;
    KM.UI.openModal({
      title: 'Audit Card', eyebrow: 'Traceable estimate · Illustrative', icon: 'file-check', iconTone: 'emerald', size: 'xl', body,
      footer: `<span class="modal-foot-note">${icon('lock', 14)} Generated locally · nothing sent anywhere</span>
        <div class="modal-foot-right"><button type="button" class="btn btn-ghost" data-modal-close>Close</button><button type="button" class="btn btn-primary" id="audit-copy">${icon('copy', 16)} Copy audit summary</button></div>`,
      onMount(panel, api) {
        panel.querySelector('#audit-copy').addEventListener('click', async () => {
          const txt = buildAuditText(est, state);
          const ok = await copyText(txt);
          if (ok) {
            KM.UI.toast('Audit Card summary copied to clipboard.', { type: 'success', title: 'Copied' });
          } else {
            KM.UI.toast('Clipboard access was blocked. Copy the summary from the text box instead.', { type: 'warning', title: 'Copy manually' });
            openCopyFallback(txt);
          }
        });
      }
    });
  }

  /* ------------------------------ Shared fragments --------------------------- */
  function kpi(label, value, iconName, tone, foot, chip) {
    return `<article class="card kpi-card enter-up spotlight-card" data-spotlight>
      <div class="kpi-top"><span class="kpi-icon tone-${tone}">${icon(iconName, 19)}</span><span class="kpi-label">${esc(label)}</span>${chip ? `<span class="kpi-chip">${chip}</span>` : ''}</div>
      <div class="kpi-value num">${value}</div>
      <div class="kpi-foot">${foot}</div>
    </article>`;
  }

  function demoBanner(extra) {
    return `<div class="demo-banner enter-up" role="note">
      <span class="demo-banner-ico">${icon('alert-triangle', 20)}</span>
      <div><strong>Illustrative values — not tax, legal or customs advice.</strong>
      <p>${extra || 'Rates, thresholds and rules are illustrative planning values. They are not verified against current law and are editable in Settings. Open the Audit Card to see every input and step.'}</p></div>
      <span class="demo-tag"><span>UNVERIFIED</span>Illustrative</span>
    </div>`;
  }

  function editRuleModal(state, country) {
    const c = KM.getCountry(country);
    const rule = KM.getRule(state, country);
    const base = KM.BASE_TAX_RULES[country];
    const body = `<form id="rule-form" novalidate>
      <div class="form-banner warning">${icon('alert-triangle', 17)}<div><strong>Illustrative rule parameters</strong><p>Changing these values only affects estimates on this device. Official rates and thresholds must be confirmed with a qualified tax professional.</p></div></div>
      <div class="form-grid form-grid-2">
        <label class="field"><span>Rate (% of turnover above allowance)</span><input type="number" id="rule-rate" min="0" max="100" step="0.01" value="${+(rule.rate * 100).toFixed(4)}" data-autofocus /><small class="field-hint">Currently ${pctText(rule.rate)} · illustrative default ${pctText(base.rate)}</small></label>
        <label class="field"><span>Allowance / threshold (${c.currency})</span><input type="number" id="rule-allowance" min="0" step="1" value="${rule.allowance}" /><small class="field-hint">Illustrative default ${money(base.allowance, country)}</small></label>
      </div>
      <p class="form-error" id="rule-error" hidden></p>
    </form>`;
    KM.UI.openModal({
      title: `Edit ${c.name} illustrative rule`, eyebrow: `${rule.name} · ${rule.version}`, icon: 'calculator', iconTone: 'navy', size: 'md', body,
      footer: `<button type="button" class="btn btn-ghost" id="rule-reset">Use illustrative defaults</button>
        <div class="modal-foot-right"><button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="rule-save">${icon('check', 16)} Save illustrative values</button></div>`,
      onMount(panel, api) {
        const rateEl = panel.querySelector('#rule-rate'), allowEl = panel.querySelector('#rule-allowance'), err = panel.querySelector('#rule-error');
        panel.querySelector('#rule-reset').addEventListener('click', () => {
          rateEl.value = String(+(base.rate * 100).toFixed(4)); allowEl.value = String(base.allowance); err.hidden = true;
        });
        panel.querySelector('#rule-save').addEventListener('click', () => {
          err.hidden = true;
          const ratePct = Number(rateEl.value), allowance = Number(allowEl.value);
          if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 100) { err.textContent = 'Rate must be between 0% and 100%.'; err.hidden = false; return; }
          if (!Number.isFinite(allowance) || allowance < 0) { err.textContent = 'Allowance must be zero or more.'; err.hidden = false; return; }
          state.settings.taxRules[country] = { rate: ratePct / 100, allowance: Math.round(allowance) };
          KM.Storage.save(state);
          api.close(true);
          KM.UI.toast(`Illustrative rule updated for ${c.name}. Estimates recalculated.`, { type: 'success', title: 'Rule saved' });
          KM.App.refreshChrome(); KM.App.refreshView({ animate: false });
        });
      }
    });
  }

  /* ------------------------- Tax Readiness Score (0-100) --------------------- */
  // shortcut: simple weighted checklist of real workspace records; replace weights if accountants define a rubric.
  function readinessFor(state, country) {
    const lang = KM.I18n && KM.I18n.getLang ? KM.I18n.getLang() : 'en';
    const L = (en, id) => (lang === 'id' ? id : en);
    const txs = (state.transactions || []).filter((t) => t.country === country);
    const confirmed = txs.filter((t) => t.status === 'confirmed');
    const pending = txs.filter((t) => t.status === 'pending').length;
    const inv = KM.invoiceStats(state, country);
    const overdue = inv.overdueCount || 0;
    const expenses = confirmed.filter((t) => t.type === 'expense');
    const uncategorized = expenses.filter((t) => {
      const s = t.subcategory ? String(t.subcategory).trim() : '';
      return !s || s === 'Other' || s === 'Uncategorized';
    }).length;
    const sales = confirmed.filter((t) => t.type === 'income');
    const creditNoCustomer = sales.filter((t) => t.paymentMethod === 'credit' && !(t.customer && String(t.customer).trim())).length;

    let score = 0;
    score += pending === 0 ? 30 : pending <= 2 ? 18 : 8;
    score += overdue === 0 ? 20 : overdue === 1 ? 10 : 0;
    score += expenses.length === 0 ? 25 : Math.round(25 * (expenses.length - uncategorized) / expenses.length);
    score += sales.length === 0 ? 0 : Math.round(25 * (sales.length - creditNoCustomer) / sales.length);
    score = Math.max(0, Math.min(100, score));

    const tips = [];
    if (sales.length === 0) tips.push(L('Record your sales so the tax estimate has a real base.', 'Catat penjualan agar estimasi pajak punya dasar yang nyata.'));
    if (pending > 0) tips.push(L(`Review ${pending} item${pending === 1 ? '' : 's'} waiting for confirmation so ${pending === 1 ? 'it counts' : 'they count'} in your books.`, `Cek ${pending} catatan yang belum dikonfirmasi agar masuk pembukuan.`));
    if (overdue > 0) tips.push(L(`Follow up on ${overdue} overdue invoice${overdue === 1 ? '' : 's'} and mark ${overdue === 1 ? 'it' : 'them'} paid when the money arrives.`, `Tindak lanjuti ${overdue} faktur yang terlambat dan tandai lunas saat uangnya masuk.`));
    if (uncategorized > 0) tips.push(L(`${uncategorized} expense${uncategorized === 1 ? '' : 's'} still use “Other” — add a clearer subcategory.`, `${uncategorized} pengeluaran masih memakai “Lainnya” — pilih subkategori yang lebih jelas.`));
    if (creditNoCustomer > 0) tips.push(L(`${creditNoCustomer} credit sale${creditNoCustomer === 1 ? '' : 's'} have no customer name — add one so you can track the repayment.`, `${creditNoCustomer} penjualan kredit belum ada nama pelanggan — tambahkan agar pembayarannya bisa dilacak.`));
    if (!tips.length) tips.push(L('Books look clear — keep confirming new entries every week.', 'Pembukuan sudah rapi — rutin cek entri baru tiap minggu.'));
    const fallbackTip = L('Estimates use illustrative rules — confirm with a tax professional before filing.', 'Estimasi memakai aturan ilustratif — konfirmasi ke konsultan pajak sebelum lapor.');
    if (tips.length < 2) tips.push(fallbackTip);

    const label = score >= 85 ? L('Well prepared', 'Siap') : score >= 60 ? L('Almost ready', 'Hampir siap') : L('Needs attention', 'Perlu dirapikan');
    const tone = score >= 85 ? 'emerald' : score >= 60 ? 'amber' : 'rose';
    return { score, label, tone, tips: tips.slice(0, 3), pending };
  }

  /* ============================ Turnover (ID / IN) ========================== */
  function renderTurnover(state, country, c) {
    const period = state.prefs.taxPeriod || '12m';
    const est = KM.estimateTax(state, country, period);
    const summary = KM.getSummary(state, country, period);
    const pending = summary.pendingCount;
    const periodOptions = KM.PERIODS.map((p) => `<option value="${p.value}" ${p.value === period ? 'selected' : ''}>${p.label}</option>`).join('');
    const pctUsed = est.inputs.thresholdUsedPct;
    const rawPct = est.inputs.thresholdUsedPctRaw !== undefined ? est.inputs.thresholdUsedPctRaw : pctUsed;
    const over = est.aboveAllowance > 0;
    const usedLabel = `${Math.round(rawPct)}% of allowance used`;
    const lang = KM.I18n && KM.I18n.getLang ? KM.I18n.getLang() : 'en';
    const L = (en, id) => (lang === 'id' ? id : en);
    const ready = readinessFor(state, country);
    const alertTone = rawPct >= 150 ? 'rose' : 'amber';
    const allowanceAlert = rawPct > 100 ? `<div class="allowance-alert tone-${alertTone}" role="status">
      <span class="allowance-alert-ico">${icon('alert-triangle', 20)}</span>
      <div>
        <strong>${L('Sales passed your tax-free allowance', 'Penjualan melewati batas bebas pajak')}</strong>
        <p>${L(
          `${Math.round(rawPct)}% of the ${esc(c.currency)} allowance is used. About ${money(est.aboveAllowance, country)} is above the limit, so this estimate sets aside ${money(est.estimatedTax, country)} as tax pocket.`,
          `${Math.round(rawPct)}% batas ${esc(c.currency)} sudah terpakai. Sekitar ${money(est.aboveAllowance, country)} di atas batas, jadi estimasi ini menyisihkan ${money(est.estimatedTax, country)} sebagai uang pajak.`
        )}</p>
        <small>${L('Illustrative threshold — check the current rule with a tax professional.', 'Batas ilustratif — cek aturan terbaru dengan konsultan pajak.')}</small>
      </div>
    </div>` : '';

    const readinessCard = `<section class="card readiness-card enter-up" aria-label="Tax Readiness Score">
      <div class="readiness-head">
        <div class="readiness-score-wrap">
          <span class="readiness-score num tone-${ready.tone}">${ready.score}<small>/100</small></span>
          <div><h2 class="card-title">Tax Readiness Score</h2><p class="card-sub">${esc(c.name)} workspace · ${L('from your saved records', 'dari catatan tersimpan')}</p></div>
        </div>
        <span class="badge badge-${ready.tone}"><span class="badge-dot"></span>${esc(ready.label)}</span>
      </div>
      <div class="readiness-bar" role="img" aria-label="${L('Tax readiness', 'Kesiapan pajak')} ${ready.score} ${L('out of 100', 'dari 100')}"><span class="tone-${ready.tone}" style="width:${Math.max(3, ready.score)}%"></span></div>
      <ul class="readiness-tips">
        ${ready.tips.map((tip) => `<li>${icon('check-circle', 15)}<span>${esc(tip)}</span></li>`).join('')}
      </ul>
    </section>`;

    const kpis = `<section class="kpi-grid kpi-grid-4" aria-label="Tax estimate summary">
      ${kpi('Recorded sales', money(est.inputs.recordedSales, country), 'trending-up', 'emerald',
        `All confirmed sales in ${esc(est.periodLabel.toLowerCase())} · ${est.inputs.recordedSalesCount} entries`, 'Gross')}
      ${kpi('Taxable revenue', money(est.inputs.taxableRevenue, country), 'percent', 'blue',
        `Taxable sales ${money(est.inputs.taxableSales, country)} − taxable refunds ${money(est.inputs.taxableRefunds, country)}`, 'Net base')}
      ${kpi('Estimated tax · tax pocket', money(est.estimatedTax, country), 'calculator', 'navy',
        `Pocket target under ${esc(est.rule.shortName)} rule ${esc(est.rule.version)} · ${esc(est.periodLabel.toLowerCase())}`, 'Illustrative')}
      ${kpi('Remaining allowance', money(est.inputs.remainingThreshold, country), 'shield', over ? 'amber' : 'emerald',
        `${money(est.inputs.allowance, country)} allowance configured · ${esc(usedLabel)}`, `${Math.round(rawPct)}%`)}
    </section>`;

    const stepsHtml = est.steps.map((s) => `<li class="calc-step">
      <span class="calc-num">${s.n}</span>
      <div class="calc-body"><strong>${esc(s.title)}</strong><p>${esc(s.detail)}</p><code>${esc(s.expression)}</code></div>
    </li>`).join('');

    const ex = est.excluded;
    const excludedRows = [
      ['wallet', 'blue', 'Owner deposits', ex.ownerDepositsCount, ex.ownerDeposits, 'Equity contributions — never revenue or taxable sales.'],
      ['user', 'violet', 'Personal withdrawals', ex.ownerWithdrawalsCount, ex.ownerWithdrawals, 'Owner drawings — not a business expense, outside the tax base.'],
      ['history', 'amber', 'Customer debt collections', ex.debtCollectionsCount, ex.debtCollections, 'Repayments of credit sales — cash in, but never new revenue.'],
      ['trending-up', 'slate', 'Non-taxable sales', ex.nonTaxableSalesCount, ex.nonTaxableSales, 'Sales explicitly marked non-taxable.'],
      ['undo', 'rose', 'Refunds (total)', ex.refundsCount, ex.refunds, ex.taxableRefunds > 0 ? `${money(ex.taxableRefunds, country)} of these are taxable and already reduced the base above.` : 'Non-taxable refunds; none reduced the taxable base.'],
      ['arrow-down-left', 'slate', 'Business expenses', ex.businessExpensesCount, ex.businessExpenses, 'Shown for transparency. This turnover-style estimate does not deduct expenses.']
    ].map(([ic, tone, label, count, amount, note]) => `<div class="excl-row">
      <span class="excl-ico tone-${tone}">${icon(ic, 16)}</span>
      <div class="excl-copy"><strong>${esc(label)} <em>${count} ${count === 1 ? 'entry' : 'entries'}</em></strong><small>${esc(note)}</small></div>
      <span class="excl-amt num">${count ? money(amount, country) : '—'}</span>
    </div>`).join('');

    return `<div class="view-stack tax-view">
      ${KM.UI.pageHead({
        eyebrow: `Tax Estimator · ${esc(c.workspaceLabel)}`,
        title: 'Know your tax pocket before it’s due.',
        subtitle: `A straightforward estimate built only from your <strong>confirmed</strong> ${esc(c.name)} records. Every number is reproducible on an Audit Card — nothing is hidden inside a black box.`,
        actions: `<label class="select-wrap" aria-label="Tax period"><span class="select-label">Period</span><select id="tax-period" class="select select-compact">${periodOptions}</select></label>
          <button type="button" class="btn btn-secondary" id="tax-edit-rule">${icon('edit', 16)} Edit illustrative rule</button>
          <button type="button" class="btn btn-primary" id="tax-audit">${icon('file-check', 16)} Open Audit Card</button>`
      })}
      ${demoBanner()}

      ${kpis}

      ${allowanceAlert}
      ${readinessCard}

      <section class="tax-grid">
        <article class="card calc-card enter-up spotlight-card" data-spotlight>
          <div class="card-head">
            <div><h2 class="card-title">How this estimate is calculated</h2><p class="card-sub">${esc(est.rule.name)} · ${esc(est.rule.version)} · ${esc(est.periodLabel)}</p></div>
            <span class="badge badge-amber">${icon('alert-triangle', 13)} Unverified rule</span>
          </div>
          <div class="formula-strip"><small>FORMULA</small><code>${esc(est.formula)}</code></div>
          <ol class="calc-steps">${stepsHtml}</ol>
          <div class="calc-foot">
            <p>${icon('info', 14)} ${pending ? `<strong>${pending} pending item${pending === 1 ? '' : 's'}</strong> in this workspace ${pending === 1 ? 'is' : 'are'} excluded until confirmed. ` : 'No pending items in this workspace. '}Only confirmed records feed this estimate.</p>
            <button type="button" class="link-btn" id="tax-audit-inline">View Audit Card ${icon('arrow-right', 14)}</button>
          </div>
        </article>

        <div class="tax-side">
          <article class="card pocket-card reveal-scroll state-${est.estimatedTax > 0 ? 'due' : 'clear'}">
            <div class="card-head"><div><h2 class="card-title">Tax pocket</h2><p class="card-sub">Set this aside for ${esc(est.periodLabel.toLowerCase())}</p></div><span class="demo-tag"><span>ILLUSTRATIVE</span>Unverified</span></div>
            <div class="pocket-amount num">${money(est.estimatedTax, country)}</div>
            <div class="pocket-bar" role="img" aria-label="${esc(usedLabel)}"><span style="width:${Math.max(2, Math.min(100, pctUsed))}%" class="${over ? 'is-over' : ''}"></span></div>
            <div class="pocket-legend"><span>${money(est.inputs.taxableRevenue, country)} taxable revenue</span><span>${money(est.inputs.allowance, country)} allowance</span></div>
            <p class="pocket-note">${over ? `Taxable revenue exceeds the illustrative allowance by ${money(est.aboveAllowance, country)}.` : `Taxable revenue is still within the illustrative allowance. ${money(est.inputs.remainingThreshold, country)} remains before the illustrative rule produces a tax pocket.`}</p>
            <button type="button" class="btn btn-secondary btn-block" id="tax-audit-side">${icon('file-check', 16)} Open full Audit Card</button>
          </article>

          <article class="card excl-card reveal-scroll">
            <div class="card-head"><div><h2 class="card-title">Excluded from taxable sales</h2><p class="card-sub">${esc(est.periodLabel)} · handled by explicit rules</p></div></div>
            <div class="excl-list">${excludedRows}</div>
          </article>
        </div>
      </section>
    </div>`;
  }

  /* ================================ US Export ================================ */
  function usDraft(state) {
    const defaults = Object.assign({
      productName: 'Tempeh chips', quantity: 50, unitPrice: 8, hsCode: '', incoterm: 'FOB', destination: 'United States'
    }, state.settings.usExport || {});
    const saved = state.prefs.usDraft || {};
    const d = Object.assign(defaults, saved);
    return {
      productName: d.productName || '', quantity: Number(d.quantity) || 0, unitPrice: Number(d.unitPrice) || 0,
      hsCode: d.hsCode || '', incoterm: d.incoterm || 'FOB', destination: d.destination || 'United States',
      fxRate: Number(d.fxRate) || 0, freight: Number(d.freight) || 0, insurance: Number(d.insurance) || 0,
      destinationCosts: Number(d.destinationCosts) || 0, dutyRatePct: Number(d.dutyRatePct) || 0
    };
  }

  function usResultHtml(r) {
    const usd = (v) => money(v, 'US');
    return {
      kpis: `<article class="card kpi-card"><div class="kpi-top"><span class="kpi-icon tone-blue">${icon('truck', 19)}</span><span class="kpi-label">Total landed cost</span><span class="kpi-chip">USD</span></div><div class="kpi-value num">${usd(r.totalLanded)}</div><div class="kpi-foot">Goods + freight + insurance + duty + destination costs</div></article>
        <article class="card kpi-card"><div class="kpi-top"><span class="kpi-icon tone-emerald">${icon('package', 19)}</span><span class="kpi-label">Landed cost per unit</span></div><div class="kpi-value num">${usd(r.perUnit)}</div><div class="kpi-foot">${KM.Format.number(r.input.quantity, 2)} units · ${esc(r.input.incoterm)} ${esc(r.input.destination || '')}</div></article>
        <article class="card kpi-card"><div class="kpi-top"><span class="kpi-icon tone-navy">${icon('globe', 19)}</span><span class="kpi-label">Indicative IDR equivalent</span><span class="kpi-chip">Not live FX</span></div><div class="kpi-value num">${money(r.idrEquivalent, 'ID')}</div><div class="kpi-foot">At editable rate ${money(r.input.fxRate, 'ID')} per USD</div></article>
        <article class="card kpi-card"><div class="kpi-top"><span class="kpi-icon tone-amber">${icon('percent', 19)}</span><span class="kpi-label">Duty at your entered rate</span></div><div class="kpi-value num">${usd(r.duty)}</div><div class="kpi-foot">${KM.Format.number(r.input.dutyRatePct, 2)}% of ${usd(r.cifValue)} dutiable value</div></article>`,
      breakdown: `<div class="cost-rows">
          <div><span>Goods value (FOB)</span><strong class="num">${usd(r.goodsValue)}</strong></div>
          <div><span>International freight</span><strong class="num">${usd(r.freight)}</strong></div>
          <div><span>Insurance</span><strong class="num">${usd(r.insurance)}</strong></div>
          <div class="cost-sub"><span>CIF-type dutiable value</span><strong class="num">${usd(r.cifValue)}</strong></div>
          <div><span>Duty <em>${KM.Format.number(r.input.dutyRatePct, 2)}% entered by you</em></span><strong class="num">${usd(r.duty)}</strong></div>
          <div><span>Destination handling &amp; brokerage</span><strong class="num">${usd(r.destinationCosts)}</strong></div>
          <div class="cost-total"><span>Total landed cost</span><strong class="num">${usd(r.totalLanded)}</strong></div>
          <div class="cost-sub"><span>Indicative IDR equivalent <em>at ${money(r.input.fxRate, 'ID')} / USD</em></span><strong class="num">${money(r.idrEquivalent, 'ID')}</strong></div>
        </div>
        <ol class="calc-steps compact">${r.steps.map((s) => `<li class="calc-step"><span class="calc-num">${s.n}</span><div class="calc-body"><strong>${esc(s.title)}</strong><p>${esc(s.detail)}</p><code>${esc(s.expression)}</code></div></li>`).join('')}</ol>
        ${r.warnings.length ? `<div class="us-warnings">${r.warnings.map((w) => `<p>${icon('alert-triangle', 15)} ${esc(w)}</p>`).join('')}</div>` : ''}`
    };
  }

  function renderUS(state) {
    const d = usDraft(state);
    const r = KM.estimateLandedCost(d);
    const res = usResultHtml(r);
    const checklist = KM.US_FDA_CHECKLIST;
    const checked = state.prefs.usChecklist || {};
    const doneCount = checklist.filter((x) => checked[x.id]).length;
    const pct = Math.round((doneCount / checklist.length) * 100);
    const incoterms = KM.US_INCOTERMS.map((x) => `<option value="${x.value}" ${d.incoterm === x.value ? 'selected' : ''}>${esc(x.label)}</option>`).join('');

    return `<div class="view-stack tax-view us-tax-view">
      ${KM.UI.pageHead({
        eyebrow: 'Tax Estimator · US Export workspace',
        title: 'Price the landing before you ship.',
        subtitle: 'US Export mode does not model income tax. Instead, plan the full <strong>landed cost</strong> of a shipment — goods, freight, insurance, duty and destination costs — and track FDA readiness before quoting a buyer.',
        actions: `<button type="button" class="btn btn-primary" id="us-audit">${icon('file-check', 16)} Open Audit Card</button>`
      })}
      ${demoBanner('No income or sales tax is estimated for US Export mode. Landed cost is a planning estimate from the values you enter. HS/HTS codes, duty rates, FX and FDA requirements must be verified with official sources, a customs broker or a regulatory specialist.')}

      <section class="kpi-grid kpi-grid-4" id="us-kpis" aria-label="Landed cost results">${res.kpis}</section>

      <section class="us-grid">
        <article class="card us-form-card enter-up spotlight-card" data-spotlight>
          <div class="card-head"><div><h2 class="card-title">Shipment inputs</h2><p class="card-sub">Edit any value — results update instantly and the draft is saved locally.</p></div><span class="demo-tag"><span>ILLUSTRATIVE</span>Planning tool</span></div>
          <form id="us-form" class="us-form" novalidate>
            <fieldset class="us-fieldset"><legend>Product &amp; shipment</legend>
              <div class="form-grid form-grid-2">
                <label class="field span-2"><span>Product</span><input type="text" data-us-field="productName" maxlength="80" value="${esc(d.productName)}" placeholder="e.g. Tempeh chips" /></label>
                <label class="field"><span>Quantity</span><input type="number" data-us-field="quantity" min="0" step="any" value="${esc(d.quantity)}" /></label>
                <label class="field"><span>Unit price (USD)</span><input type="number" data-us-field="unitPrice" min="0" step="0.01" value="${esc(d.unitPrice)}" /></label>
                <label class="field"><span>Incoterm</span><select data-us-field="incoterm">${incoterms}</select></label>
                <label class="field"><span>Destination</span><input type="text" data-us-field="destination" maxlength="80" value="${esc(d.destination)}" /></label>
                <label class="field span-2"><span>HS / HTS code (manual entry, not validated)</span><input type="text" data-us-field="hsCode" maxlength="20" value="${esc(d.hsCode)}" placeholder="e.g. 2008.19.0000" inputmode="numeric" /><small class="field-hint">KasMate does not look up tariff codes. Duty uses only the rate you enter below.</small></label>
              </div>
            </fieldset>
            <fieldset class="us-fieldset"><legend>Costs &amp; duty (USD unless noted)</legend>
              <div class="form-grid form-grid-2">
                <label class="field"><span>International freight</span><input type="number" data-us-field="freight" min="0" step="0.01" value="${esc(d.freight)}" /></label>
                <label class="field"><span>Insurance</span><input type="number" data-us-field="insurance" min="0" step="0.01" value="${esc(d.insurance)}" /></label>
                <label class="field"><span>Destination costs</span><input type="number" data-us-field="destinationCosts" min="0" step="0.01" value="${esc(d.destinationCosts)}" /></label>
                <label class="field"><span>Duty rate (% you provide)</span><input type="number" data-us-field="dutyRatePct" min="0" max="100" step="0.01" value="${esc(d.dutyRatePct)}" /></label>
                <label class="field span-2"><span>FX rate — IDR per 1 USD (illustrative, not live)</span><input type="number" data-us-field="fxRate" min="1" step="1" value="${esc(d.fxRate)}" /></label>
              </div>
            </fieldset>
            <div class="us-form-foot">
              <span class="se-save-note">${icon('info', 14)} Values are planning estimates you control. Nothing here is sent anywhere.</span>
              <button type="button" class="btn btn-ghost btn-sm" id="us-reset-defaults">${icon('refresh', 14)} Reset to saved defaults</button>
            </div>
          </form>
        </article>

        <div class="us-result-col">
          <article class="card us-result-card reveal-scroll">
            <div class="card-head"><div><h2 class="card-title">Landed cost breakdown</h2><p class="card-sub">${esc(d.productName || 'Product')} · ${esc(d.incoterm)} · planning estimate</p></div><span class="badge badge-blue-soft">${icon('globe', 13)} Export</span></div>
            <div id="us-breakdown">${res.breakdown}</div>
          </article>
        </div>
      </section>

      <section class="card fda-card reveal-scroll">
        <div class="card-head">
          <div><h2 class="card-title">US market readiness checklist</h2><p class="card-sub">A self-assessment aid for FDA-related preparation. KasMate does not register, file, certify or give legal advice.</p></div>
          <div class="fda-progress-copy"><strong class="num" id="fda-pct">${pct}%</strong><small id="fda-count">${doneCount} of ${checklist.length} reviewed</small></div>
        </div>
        <div class="fda-progress"><span id="fda-bar" style="width:${pct}%"></span></div>
        <div class="fda-list" id="fda-list">
          ${checklist.map((x) => `<label class="fda-item ${checked[x.id] ? 'is-done' : ''}">
            <input type="checkbox" data-fda-id="${esc(x.id)}" ${checked[x.id] ? 'checked' : ''} />
            <span class="fda-check">${icon('check', 14)}</span>
            <span class="fda-copy"><strong>${esc(x.label)}</strong><small>${esc(x.hint)}</small></span>
          </label>`).join('')}
        </div>
        <p class="fda-foot">${icon('info', 14)} This checklist is saved only in this browser as an export-readiness planning aid — verify every requirement with official sources and qualified advisers.</p>
      </section>
    </div>`;
  }

  const TaxView = {
    render(state) {
      const country = state.app.activeCountry;
      const c = KM.getCountry(country);
      if (country === 'US') return renderUS(state);
      return renderTurnover(state, country, c);
    },

    mount(root, state) {
      const country = state.app.activeCountry;
      let saveTimer = null;
      let unmounted = false;
      const cleanups = [];
      const on = (el, ev, fn) => { if (el) { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); } };

      if (country === 'US') {
        const form = root.querySelector('#us-form');
        let draft = usDraft(state);
        const updateResults = () => {
          const r = KM.estimateLandedCost(draft);
          const kpis = root.querySelector('#us-kpis'); const bd = root.querySelector('#us-breakdown');
          if (kpis) kpis.innerHTML = usResultHtml(r).kpis;
          if (bd) bd.innerHTML = usResultHtml(r).breakdown;
          return r;
        };
        const scheduleSave = () => {
          clearTimeout(saveTimer);
          saveTimer = setTimeout(() => { if (!unmounted) { state.prefs.usDraft = Object.assign({}, draft); KM.Storage.save(state); } }, 220);
        };
        on(form, 'input', (e) => {
          const field = e.target && e.target.getAttribute && e.target.getAttribute('data-us-field');
          if (!field) return;
          const numFields = ['quantity', 'unitPrice', 'fxRate', 'freight', 'insurance', 'destinationCosts', 'dutyRatePct'];
          if (numFields.includes(field)) {
            let n = Number(e.target.value);
            if (!Number.isFinite(n) || n < 0) n = 0;
            if (field === 'dutyRatePct') n = Math.min(100, n);
            draft[field] = n;
          } else {
            draft[field] = e.target.value;
          }
          updateResults();
          scheduleSave();
        });
        on(form, 'change', (e) => { if (e.target && e.target.tagName === 'SELECT') scheduleSave(); });
        on(form, 'submit', (e) => e.preventDefault());
        const resetBtn = root.querySelector('#us-reset-defaults');
        on(resetBtn, 'click', () => {
          state.prefs.usDraft = null;
          draft = usDraft(state);
          KM.Storage.save(state);
          KM.UI.toast('Estimator reset to saved US export defaults.', { type: 'info', title: 'Draft reset' });
          KM.App.refreshView({ animate: false });
        });

        const usAudit = () => {
          clearTimeout(saveTimer);
          state.prefs.usDraft = Object.assign({}, draft); KM.Storage.save(state);
          openAuditCard(state, KM.estimateLandedCost(draft));
        };
        on(root.querySelector('#us-audit'), 'click', usAudit);

        // FDA checklist
        const fdaList = root.querySelector('#fda-list');
        on(fdaList, 'change', (e) => {
          const id = e.target && e.target.getAttribute('data-fda-id');
          if (!id) return;
          if (!state.prefs.usChecklist) state.prefs.usChecklist = {};
          state.prefs.usChecklist[id] = Boolean(e.target.checked);
          if (!e.target.checked) delete state.prefs.usChecklist[id];
          KM.Storage.save(state);
          const item = e.target.closest('.fda-item'); if (item) item.classList.toggle('is-done', e.target.checked);
          const checked = state.prefs.usChecklist;
          const done = KM.US_FDA_CHECKLIST.filter((x) => checked[x.id]).length;
          const p = Math.round((done / KM.US_FDA_CHECKLIST.length) * 100);
          const pctEl = root.querySelector('#fda-pct'), barEl = root.querySelector('#fda-bar'), countEl = root.querySelector('#fda-count');
          if (pctEl) pctEl.textContent = `${p}%`; if (barEl) barEl.style.width = `${p}%`;
          if (countEl) countEl.textContent = `${done} of ${KM.US_FDA_CHECKLIST.length} reviewed`;
        });

        KM.Motion.enterView(root);
        KM.Motion.observeReveals(root);
        return function cleanup() { unmounted = true; clearTimeout(saveTimer); cleanups.forEach((fn) => fn()); };
      }

      /* Turnover view events */
      const periodSel = root.querySelector('#tax-period');
      on(periodSel, 'change', () => {
        state.prefs.taxPeriod = periodSel.value;
        KM.Storage.save(state);
        KM.App.refreshView({ animate: false });
      });
      const openAudit = () => {
        const est = KM.estimateTax(state, country, state.prefs.taxPeriod || '12m');
        openAuditCard(state, est);
      };
      ['#tax-audit', '#tax-audit-inline', '#tax-audit-side'].forEach((sel) => on(root.querySelector(sel), 'click', openAudit));
      on(root.querySelector('#tax-edit-rule'), 'click', () => editRuleModal(state, country));

      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);
      return function cleanup() { unmounted = true; clearTimeout(saveTimer); cleanups.forEach((fn) => fn()); };
    }
  };

  KM.Views.tax = TaxView;
  KM.Views.tax.openAuditCard = openAuditCard;
  KM.Views.tax.editRuleModal = editRuleModal;
})();
