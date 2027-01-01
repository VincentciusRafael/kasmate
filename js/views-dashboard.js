/* KasMate — Dashboard view */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  KM.Views = KM.Views || {};
  const U = () => KM.UI;
  const F = () => KM.Format;

  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  }

  function todayLong() {
    try { return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); }
    catch (_) { return KM.DateUtil.format(KM.DateUtil.today()); }
  }

  function kpiCard(o) {
    return `<article class="card kpi-card enter-up spotlight-card ${o.className || ''}" data-spotlight>
      <div class="kpi-top">
        <span class="kpi-icon tone-${o.tone}">${U().icon(o.icon, 19)}</span>
        <span class="kpi-label">${U().esc(o.label)}</span>
        ${o.chip ? `<span class="kpi-chip ${o.chipClass || ''}">${o.chip}</span>` : ''}
      </div>
      <div class="kpi-value num" data-countup data-value="${o.value}" data-country="${o.country}">${F().money(o.value, o.country)}</div>
      <div class="kpi-foot">${o.foot}</div>
    </article>`;
  }

  function buildInsights(state, country, sum) {
    const c = KM.getCountry(country);
    const list = [];
    const h = sum.cashHealth;
    const tone = h.level === 'safe' ? 'emerald' : h.level === 'caution' ? 'amber' : 'rose';
    list.push({ tone, icon: 'shield', title: `Cash health is ${h.label}`, text: `Cash runway is ${h.runwayMonths >= 98 ? '99+' : h.runwayMonths.toFixed(1)} months against ${h.avgMonthlyExpenses > 0 ? F().money(h.avgMonthlyExpenses, country) : 'no recent'} average monthly expenses. ${h.reason ? 'Because ' + h.reason + '.' : ''}` });
    if (sum.topExpense) {
      list.push({ tone: 'blue', icon: 'pie-chart', title: `${sum.topExpense.name} leads spending`, text: `${F().money(sum.topExpense.total, country)} in ${sum.periodLabel.toLowerCase()} — ${sum.topExpense.share.toFixed(0)}% of total business expenses.` });
    }
    if (sum.receivables > 0) {
      list.push({ tone: 'amber', icon: 'clock', title: `${F().money(sum.receivables, country)} tied up in customer credit`, text: 'Credit sales count as revenue when invoiced, not as cash. Record repayments as Customer Debts — never as new revenue.' });
    } else if (sum.refunds > 0) {
      list.push({ tone: 'slate', icon: 'undo', title: `${F().money(sum.refunds, country)} refunded this period`, text: 'Refunds reduce revenue and cash. They are never counted as business expenses.' });
    }
    if (country === 'US') {
      list.push({ tone: 'blue', icon: 'truck', title: 'Export mode uses landed-cost planning', text: 'No income tax is modelled in US Export mode. Use the Tax Estimator to model goods, freight, duty and destination costs.' });
    } else {
      const est = sum.taxEstimate;
      if (est.estimatedTax > 0) list.push({ tone: 'emerald', icon: 'calculator', title: `Set aside ${F().money(est.estimatedTax, country)} for tax`, text: `Tax pocket target for ${sum.periodLabel.toLowerCase()} uses ${est.rule.name}. The rule is illustrative and unverified — open the Audit Card to see every step.` });
      else list.push({ tone: 'emerald', icon: 'calculator', title: 'Illustrative allowance covers this period', text: `Taxable revenue of ${F().money(est.inputs.taxableRevenue, country)} is within the illustrative allowance. ${F().money(est.inputs.remainingThreshold, country)} of allowance remains before the illustrative rule sets aside any tax.` });
    }
    if (sum.pendingCount > 0) {
      list.push({ tone: 'amber', icon: 'shield-alert', title: `${sum.pendingCount} item${sum.pendingCount === 1 ? '' : 's'} need your review`, text: 'Items waiting for your confirmation are kept outside every financial summary until you approve them.' });
    }
    return list.slice(0, 4);
  }

  function txRow(t) {
    const country = t.country;
    const tone = U().typeTone(t.type);
    const sign = (t.type === 'owner_deposit' || t.type === 'debt_payment') ? '+' : (t.type === 'income' ? '+' : (t.type === 'expense' || t.type === 'owner_withdrawal' || t.type === 'refund') ? '−' : '');
    const pm = KM.PAYMENT_METHODS[t.paymentMethod] ? KM.PAYMENT_METHODS[t.paymentMethod].label : t.paymentMethod;
    return `<button type="button" class="tx-row ${t.status === 'pending' ? 'is-pending' : ''}" data-tx-id="${U().esc(t.id)}">
      <span class="tx-ico tone-${tone}">${U().icon(t.type === 'income' && t.paymentMethod === 'credit' ? 'clock' : U().typeIcon(t.type), 18)}</span>
      <span class="tx-main">
        <span class="tx-desc">${U().esc(t.description)}</span>
        <span class="tx-meta">${U().esc(t.category)} · ${KM.DateUtil.formatShort(t.date)} · ${U().esc(pm)}${t.status === 'pending' ? ' · <em>Needs your review</em>' : ''}</span>
      </span>
      <span class="tx-right">
        <span class="tx-amount tone-${tone}">${sign}${F().money(t.total, country)}</span>
        <span class="tx-tax">${t.status === 'pending' ? 'Not in totals' : (t.taxable ? 'Taxable' : 'Non-taxable')}</span>
      </span>
    </button>`;
  }

  const DashboardView = {
    render(state) {
      const country = state.app.activeCountry;
      const c = KM.getCountry(country);
      const period = state.prefs.dashPeriod || '12m';
      const sum = KM.getSummary(state, country, period);
      const health = sum.cashHealth;
      const pending = KM.Transactions.getPending(state, country);
      const recent = KM.Transactions.getAll(state).filter((t) => t.country === country).slice(0, 5);
      const insights = buildInsights(state, country, sum);
      const ownerFirst = (state.settings.ownerName || 'there').trim().split(/\s+/)[0];
      const receivableNote = sum.receivables > 0 ? ` · ${F().money(sum.receivables, country)} in receivables` : '';

      const periodOptions = KM.PERIODS.map((p) => `<option value="${p.value}" ${p.value === period ? 'selected' : ''}>${p.label}</option>`).join('');

      const pendingBanner = pending.length ? `<div class="pending-banner enter-up" role="status">
        <span class="pending-ico">${U().icon('shield-alert', 20)}</span>
        <div class="pending-copy">
          <strong>${pending.length} transaction${pending.length > 1 ? 's' : ''} waiting for your confirmation</strong>
          <span>${U().esc(pending[0].description)} · ${F().money(pending[0].total, country)} — excluded from all summaries until confirmed.</span>
        </div>
        <button type="button" class="btn btn-sm btn-amber" data-action="review-first">Review now ${U().icon('arrow-right', 15)}</button>
      </div>` : '';

      const healthIndicators = health.indicators.map((ind) => `<div class="health-ind">
        <div class="health-ind-top"><span>${U().esc(ind.label)}</span><strong class="num">${U().esc(ind.value)}</strong></div>
        <div class="health-ind-bar"><span class="tone-bg-${ind.status}" style="width:${ind.key === 'runway' ? Math.min(100, Math.max(6, (health.runwayMonths / Math.max(health.thresholds.safeRunwayMonths, 0.1)) * 100)) : ind.key === 'margin' ? Math.min(100, Math.max(6, Math.abs(health.marginPct) * 2.5)) : 100}%"></span></div>
        <small>Target: ${U().esc(ind.target)}</small>
      </div>`).join('');

      return `<div class="view-stack">
        ${U().pageHead({
          eyebrow: `${c.workspaceLabel} · ${todayLong()}`,
          title: `${greeting()}, ${U().esc(ownerFirst)}`,
          subtitle: `Here is how <strong>${U().esc(state.settings.businessName)}</strong> is performing in ${U().esc(c.name)}. All figures come from confirmed records in your cashbook on this device.`,
          actions: `<label class="select-wrap" aria-label="Summary period"><span class="select-label">Period</span><select id="dash-period" class="select select-compact">${periodOptions}</select></label>
            <button type="button" class="btn btn-primary" data-action="quick-entry">${U().icon('sparkles', 17)}<span>Record Sale or Expense</span></button>`
        })}
        ${pendingBanner}

        <div class="kpi-carousel-wrap">
          <section class="kpi-grid dash-kpi-carousel" id="dash-kpi-carousel" aria-label="Financial summary for ${U().esc(sum.periodLabel)}">
            ${kpiCard({
              label: 'Total business revenue', icon: 'trending-up', tone: 'emerald', value: sum.revenue, country, className: 'enter-up',
              chip: `${sum.metrics.salesCount} sale${sum.metrics.salesCount === 1 ? '' : 's'}`,
              foot: `Net margin <strong>${sum.marginPct.toFixed(1)}%</strong> · ${U().esc(sum.periodLabel.toLowerCase())}${sum.refunds > 0 ? ` · after ${F().money(sum.refunds, country)} refunds` : ''}`
            })}
            ${kpiCard({
              label: 'Total expenses', icon: 'trending-down', tone: 'slate', value: sum.expenses, country, className: 'enter-up',
              chip: `${sum.metrics.expensesCount} entr${sum.metrics.expensesCount === 1 ? 'y' : 'ies'}`,
              foot: `<strong>${sum.metrics.expenseRatioPct.toFixed(1)}%</strong> of revenue · excludes personal withdrawals`
            })}
            ${kpiCard({
              label: 'Net profit', icon: 'wallet', tone: 'blue', value: sum.netProfit, country, className: 'enter-up kpi-card-featured',
              chip: sum.netProfit >= 0 ? 'Profitable' : 'Loss', chipClass: sum.netProfit >= 0 ? 'chip-up' : 'chip-down',
              foot: `Revenue − refunds − business expenses · ${U().esc(sum.periodLabel.toLowerCase())}`
            })}
            ${kpiCard({
              label: 'Available business cash', icon: 'landmark', tone: 'navy', value: sum.availableCash, country, className: 'enter-up',
              chip: 'All-time balance',
              foot: `Confirmed cash movements only${receivableNote}${sum.pendingCount ? ' · needs review excluded' : ''}`
            })}
          </section>
          <div class="kpi-dots" role="tablist" aria-label="Financial summary cards">
            <button type="button" class="kpi-dot is-active" role="tab" aria-selected="true" aria-label="Card 1 of 4: Total business revenue" data-kpi-dot="0"></button>
            <button type="button" class="kpi-dot" role="tab" aria-selected="false" aria-label="Card 2 of 4: Total expenses" data-kpi-dot="1"></button>
            <button type="button" class="kpi-dot" role="tab" aria-selected="false" aria-label="Card 3 of 4: Net profit" data-kpi-dot="2"></button>
            <button type="button" class="kpi-dot" role="tab" aria-selected="false" aria-label="Card 4 of 4: Available business cash" data-kpi-dot="3"></button>
          </div>
        </div>

        <section class="dash-grid">
          <article class="card cash-health-card span-5 reveal-scroll spotlight-card state-${health.level}" id="cash-health-card" data-spotlight>
            <div class="card-head">
              <div><h2 class="card-title">Cash health</h2><p class="card-sub">Computed from real cash, runway and margin.</p></div>
              <span class="status-pill tone-${health.level}"><span class="status-dot"></span>${U().esc(health.label)}</span>
            </div>
            <div class="health-main">
              <div class="health-orb" id="health-orb" data-level="${health.level}">
                <canvas id="health-canvas" width="190" height="190" aria-label="3D cash health indicator: ${U().esc(health.label)}"></canvas>
                <div class="health-orb-fallback" aria-hidden="true"><span></span></div>
              </div>
              <div class="health-copy">
                <h3>${U().esc(health.headline)}</h3>
                <p>${U().esc(health.reason ? health.reason.charAt(0).toUpperCase() + health.reason.slice(1) + '.' : '')}</p>
                <div class="health-runway"><strong class="num">${health.runwayMonths >= 98 ? '99+' : health.runwayMonths.toFixed(1)}</strong><span>months of runway<br><small>${F().money(health.availableCash, country)} cash ÷ ${health.avgMonthlyExpenses > 0 ? F().money(health.avgMonthlyExpenses, country) : '—'} avg. monthly expenses</small></span></div>
              </div>
            </div>
            <div class="health-inds">${healthIndicators}</div>
            <details class="health-details">
              <summary>${U().icon('info', 15)} How is this calculated?</summary>
              <div class="health-details-body">
                <p><strong>Runway</strong> = available cash ÷ average monthly business expenses over the last 90 days (90-day expenses ÷ 3).</p>
                <p><strong>State thresholds:</strong> Critical if cash ≤ 0, runway &lt; ${health.thresholds.cautionRunwayMonths.toFixed(1)} months, or margin &lt; 0%; Caution if runway &lt; ${health.thresholds.safeRunwayMonths.toFixed(1)} months or net margin &lt; ${health.thresholds.safeNetMarginPct}%; otherwise Safe. Net margin uses the selected period (${U().esc(sum.periodLabel.toLowerCase())}).</p>
                <p>Owner deposits, withdrawals, credit sales and debt collections are handled separately — they are never counted as revenue or expenses. Thresholds are configurable in Settings.</p>
              </div>
            </details>
          </article>

          <article class="card chart-card span-7 reveal-scroll">
            <div class="card-head chart-head">
              <div><h2 class="card-title">Revenue, expenses &amp; net profit</h2><p class="card-sub" id="chart-sub">Confirmed transactions only · ${state.prefs.chartView === 'weekly' ? 'last 8 weeks' : 'last 6 months'}.</p></div>
              <div class="chart-controls">
                <div class="segmented" role="group" aria-label="Chart grouping">
                  <button type="button" class="seg-btn ${state.prefs.chartView !== 'weekly' ? 'is-active' : ''}" data-chart-view="monthly" aria-pressed="${state.prefs.chartView !== 'weekly'}">Monthly</button>
                  <button type="button" class="seg-btn ${state.prefs.chartView === 'weekly' ? 'is-active' : ''}" data-chart-view="weekly" aria-pressed="${state.prefs.chartView === 'weekly'}">Weekly</button>
                </div>
              </div>
            </div>
            <div class="chart-legend">
              <span><i class="lg-dot emerald"></i>Revenue</span>
              <span><i class="lg-dot slate"></i>Expenses</span>
              <span><i class="lg-line"></i>Net profit</span>
            </div>
            <div class="chart-canvas"><canvas id="dashboard-chart" aria-label="Revenue, expenses and net profit chart" role="img"></canvas></div>
            <p class="chart-note">${U().icon('info', 14)} Owner deposits, personal withdrawals, debt collections and pending items are excluded from revenue.</p>
          </article>

          <section class="card recent-card span-7 reveal-scroll">
            <div class="card-head">
              <div><h2 class="card-title">Recent transactions</h2><p class="card-sub">${U().esc(c.name)} cashbook · latest activity first</p></div>
              <button type="button" class="btn btn-ghost btn-sm" data-action="go-cashbook">View all ${U().icon('arrow-right', 15)}</button>
            </div>
            <div class="tx-list">${recent.length ? recent.map(txRow).join('') : U().emptyState('book', 'No transactions yet', 'Use Record Sale or Expense or add a transaction manually to begin.', `<button type="button" class="btn btn-primary btn-sm" data-action="quick-entry">${U().icon('sparkles', 15)} Record Sale or Expense</button>`)}</div>
          </section>

          <div class="dash-side span-5">
            <section class="card quick-card reveal-scroll">
              <div class="card-head"><div><h2 class="card-title">Quick actions</h2><p class="card-sub">Keep the books moving.</p></div></div>
              <div class="quick-grid">
                <button type="button" class="quick-action quick-primary" data-action="quick-entry" data-spotlight><span class="qa-ico">${U().icon('sparkles', 18)}</span><span><strong>Describe a transaction</strong><small>Record Sale or Expense · in your own words</small></span>${U().icon('arrow-up-right', 16, 'qa-arrow')}</button>
                <button type="button" class="quick-action" data-action="quick-add" data-spotlight><span class="qa-ico tone-slate">${U().icon('plus', 18)}</span><span><strong>Add manually</strong><small>Simple cashbook form</small></span>${U().icon('arrow-up-right', 16, 'qa-arrow')}</button>
                <button type="button" class="quick-action" data-action="quick-invoice" data-spotlight><span class="qa-ico tone-blue">${U().icon('receipt', 18)}</span><span><strong>Create invoice</strong><small>Paid invoices post to cashbook</small></span>${U().icon('arrow-up-right', 16, 'qa-arrow')}</button>
                <button type="button" class="quick-action" data-action="quick-tax" data-spotlight><span class="qa-ico tone-emerald">${U().icon('calculator', 18)}</span><span><strong>Tax estimator</strong><small>${country === 'US' ? 'Export landed cost' : 'View estimate & Audit Card'}</small></span>${U().icon('arrow-up-right', 16, 'qa-arrow')}</button>
              </div>
            </section>

            <section class="card insights-card reveal-scroll spotlight-card" data-spotlight>
              <div class="card-head"><div><h2 class="card-title">Financial insights</h2><p class="card-sub">Based on your books — no generic advice.</p></div><span class="badge badge-slate">${U().icon('info', 12)} Automatic</span></div>
              <ul class="insight-list">
                ${insights.map((ins) => `<li class="insight-item">
                  <span class="insight-ico tone-${ins.tone}">${U().icon(ins.icon, 17)}</span>
                  <div><strong>${U().esc(ins.title)}</strong><p>${U().esc(ins.text)}</p></div>
                </li>`).join('')}
              </ul>
            </section>
          </div>
        </section>
      </div>`;
    },

    mount(root, state) {
      const country = state.app.activeCountry;
      let chartHandle = null;
      let healthHandle = null;

      // Number count-up (skips unchanged values via Motion)
      root.querySelectorAll('[data-countup]').forEach((el) => {
        KM.Motion.countTo(el, Number(el.dataset.value), { country: el.dataset.country || country, from: 0, duration: 620 });
      });

      // Period filter
      const periodSel = root.querySelector('#dash-period');
      if (periodSel) periodSel.addEventListener('change', () => {
        state.prefs.dashPeriod = periodSel.value;
        KM.Storage.save(state);
        KM.App.refreshView({ animate: false });
      });

      // Chart
      const canvas = root.querySelector('#dashboard-chart');
      if (canvas) chartHandle = KM.Charts.dashboard(canvas, state, country, state.prefs.chartView || 'monthly');
      root.querySelectorAll('[data-chart-view]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const view = btn.dataset.chartView;
          if (state.prefs.chartView === view) return;
          state.prefs.chartView = view;
          KM.Storage.save(state);
          root.querySelectorAll('[data-chart-view]').forEach((b) => {
            const active = b.dataset.chartView === view;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', String(active));
          });
          const sub = root.querySelector('#chart-sub');
          if (sub) sub.textContent = `Confirmed transactions only · ${view === 'weekly' ? 'last 8 weeks' : 'last 6 months'}.`;
          KM.Charts.dashboard(canvas, state, country, view);
        });
      });

      // Cash health 3D indicator (CSS fallback remains if WebGL/Three.js unavailable)
      const orb = root.querySelector('#health-orb');
      const healthCanvas = root.querySelector('#health-canvas');
      if (orb && healthCanvas) {
        const sum = KM.getSummary(state, country, state.prefs.dashPeriod || '12m');
        healthHandle = KM.ThreeScene.mountHealth(healthCanvas, sum.cashHealth.level);
        if (healthHandle) orb.classList.add('has-3d');
      }

      // Quick actions & pending
      root.querySelectorAll('[data-action="quick-entry"]').forEach((b) => b.addEventListener('click', () => KM.App.navigate('smart-entry')));
      root.querySelectorAll('[data-action="quick-add"]').forEach((b) => b.addEventListener('click', () => KM.Views.cashbook.openAddModal()));
      root.querySelectorAll('[data-action="quick-invoice"]').forEach((b) => b.addEventListener('click', () => KM.Views.invoices.openCreateModal()));
      root.querySelectorAll('[data-action="quick-tax"]').forEach((b) => b.addEventListener('click', () => KM.App.navigate('tax')));
      root.querySelectorAll('[data-action="go-cashbook"]').forEach((b) => b.addEventListener('click', () => KM.App.navigate('cashbook')));
      root.querySelectorAll('[data-action="review-first"], [data-action="review-pending"]').forEach((b) => b.addEventListener('click', () => {
        const first = KM.Transactions.getPending(state, country)[0];
        if (first) KM.App.openReviewModal(first.id);
      }));
      root.querySelectorAll('.tx-row[data-tx-id]').forEach((row) => row.addEventListener('click', () => KM.App.openTransactionDetail(row.dataset.txId)));

      // Mobile KPI carousel pagination sync (no autoplay, no forced scrolling)
      const kpiTrack = root.querySelector('#dash-kpi-carousel');
      const kpiDots = Array.from(root.querySelectorAll('[data-kpi-dot]'));
      let kpiRaf = 0;
      const setActiveDot = (idx) => {
        kpiDots.forEach((d, i) => {
          const active = i === idx;
          d.classList.toggle('is-active', active);
          d.setAttribute('aria-selected', String(active));
        });
      };
      const syncKpiDot = () => {
        kpiRaf = 0;
        if (!kpiTrack || !kpiDots.length) return;
        const cards = Array.from(kpiTrack.querySelectorAll('.kpi-card'));
        if (!cards.length) return;
        const trackRect = kpiTrack.getBoundingClientRect();
        let bestIdx = 0;
        let bestDist = Infinity;
        cards.forEach((card, i) => {
          const dist = Math.abs(card.getBoundingClientRect().left - trackRect.left);
          if (dist < bestDist) { bestDist = dist; bestIdx = i; }
        });
        setActiveDot(bestIdx);
      };
      const onKpiScroll = () => {
        if (!kpiRaf) kpiRaf = requestAnimationFrame(syncKpiDot);
      };
      if (kpiTrack && kpiDots.length) {
        kpiTrack.addEventListener('scroll', onKpiScroll, { passive: true });
        kpiDots.forEach((dot) => {
          dot.addEventListener('click', () => {
            const idx = Number(dot.dataset.kpiDot);
            const card = kpiTrack.querySelectorAll('.kpi-card')[idx];
            if (!card) return;
            const reduced = document.documentElement.classList.contains('reduce-motion') ||
              (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            kpiTrack.scrollTo({ left: card.offsetLeft - kpiTrack.offsetLeft, behavior: reduced ? 'auto' : 'smooth' });
            setActiveDot(idx);
          });
        });
      }

      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);

      return function cleanup() {
        if (kpiTrack) kpiTrack.removeEventListener('scroll', onKpiScroll);
        if (kpiRaf) { cancelAnimationFrame(kpiRaf); kpiRaf = 0; }
        if (chartHandle || KM.Charts) { /* chart instance cleared by id */ }
        KM.Charts.destroy('dashboard-chart');
        if (healthHandle) { healthHandle.dispose(); healthHandle = null; }
      };
    }
  };

  KM.Views.dashboard = DashboardView;
})();
