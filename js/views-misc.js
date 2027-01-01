/* KasMate — Accountant Portal (view-only preview) and Settings */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  KM.Views = KM.Views || {};
  const esc = (s) => KM.UI.esc(s);
  const money = (v, c) => KM.Format.money(v, c);
  const icon = (n, s) => KM.UI.icon(n, s || 18);
  const numVal = (id) => Number(document.getElementById(id) && document.getElementById(id).value);

  function toastSaved(msg) {
    KM.UI.toast(msg, { type: 'success', title: 'Saved locally' });
    KM.App.refreshChrome();
    KM.App.refreshView({ animate: false });
  }

  /* ============================== Accountant Portal ========================== */
  const PERMISSIONS = [
    [true, 'View dashboard summaries, cash health and insights'],
    [true, 'Browse the cashbook in read-only mode'],
    [true, 'View invoices, customers and payment status'],
    [true, 'Review tax estimates and open Audit Cards'],
    [false, 'Create, edit, confirm or delete any record'],
    [false, 'Mark invoices paid or change receipt status'],
    [false, 'Export, download or print your data'],
    [false, 'Change settings or invite other people']
  ];

  function accOverviewHtml(state) {
    const rows = Object.values(KM.COUNTRIES).map((c) => {
      const sum = KM.getSummary(state, c.code, '12m');
      const taxCell = c.code === 'US' ? 'Landed-cost mode' : money(sum.taxPocket, c.code);
      return `<tr>
        <td data-label="Market"><span class="acc-market">${KM.UI.flag(c.code)}<span><strong>${esc(c.name)}</strong><small>${esc(c.currency)}</small></span></span></td>
        <td data-label="Revenue (12m)" class="ta-right"><span class="num">${money(sum.revenue, c.code)}</span></td>
        <td data-label="Expenses (12m)" class="ta-right"><span class="num">${money(sum.expenses, c.code)}</span></td>
        <td data-label="Net profit (12m)" class="ta-right"><span class="num ${sum.netProfit < 0 ? 'tone-text-rose' : ''}">${money(sum.netProfit, c.code)}</span></td>
        <td data-label="Available cash" class="ta-right"><span class="num"><strong>${money(sum.availableCash, c.code)}</strong></span></td>
        <td data-label="Tax pocket (12m)">${c.code === 'US' ? `<span class="badge badge-slate">${esc(taxCell)}</span>` : `<span class="num">${esc(taxCell)}</span> <span class="badge badge-amber-soft">Illustrative</span>`}</td>
        <td data-label="Pending (excluded)"><span class="num">${sum.pendingCount}</span></td>
      </tr>`;
    }).join('');
    return `<article class="card acc-overview reveal-scroll">
      <div class="card-head">
        <div><h2 class="card-title">View-only overview</h2><p class="card-sub">A read-only snapshot of all three workspaces · confirmed records only · last 12 months unless noted</p></div>
        <span class="badge badge-emerald"><span class="badge-dot"></span>Visible to accountant</span>
      </div>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Workspace overview table"><table class="data-table acc-table">
        <thead><tr><th>Market</th><th class="ta-right">Revenue (12m)</th><th class="ta-right">Expenses (12m)</th><th class="ta-right">Net profit (12m)</th><th class="ta-right">Available cash</th><th>Tax pocket (12m)</th><th>Pending excluded</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="acc-overview-foot">${icon('lock', 14)} Read-only preview. Pending transactions waiting for confirmation are excluded from every figure. Owner deposits, withdrawals, debt collections, credit sales and refunds are handled the same way as on the dashboard.</p>
    </article>`;
  }

  const AccountantView = {
    render(state) {
      const acc = state.accountantAccess;
      const active = acc.status === 'active';
      const a = acc.accountant;
      const initials = KM.Format.initials(a.name);
      return `<div class="view-stack acc-view">
        ${KM.UI.pageHead({
          eyebrow: 'Accountant Portal · View-only preview',
          title: 'Share clarity, not control.',
          subtitle: 'A view-only preview of how a trusted accountant could review your books. Access is a local preview switch — there are no real invitations, logins, emails or external sharing.',
          actions: `<span class="status-pill tone-${active ? 'safe' : 'critical'}"><span class="status-dot"></span>${active ? 'Access active' : 'Access revoked'}</span>`
        })}
        <div class="demo-banner enter-up" role="note">
          <span class="demo-banner-ico">${icon('users', 20)}</span>
          <div><strong>Preview only — no real accountant can sign in.</strong>
          <p>“${esc(a.name)}” is an illustrative placeholder profile. Revoking or restoring access only changes a status saved in this browser’s local storage. No data ever leaves this device.</p></div>
          <span class="demo-tag"><span>PREVIEW</span>No real access</span>
        </div>

        <section class="acc-grid">
          <article class="card acc-profile enter-up">
            <div class="acc-profile-top">
              <span class="acc-avatar">${esc(initials)}<i class="acc-avatar-dot"></i></span>
              <div class="acc-identity">
                <h2>${esc(a.name)}</h2>
                <p>${esc(a.firm)}</p>
                <span class="acc-credential">${icon('file-check', 13)} ${esc(a.credential || 'Illustrative profile')}</span>
              </div>
              <span class="status-pill tone-${active ? 'safe' : 'critical'}"><span class="status-dot"></span>${active ? 'Active' : 'Revoked'}</span>
            </div>
            <div class="acc-meta-grid">
              <div><small>EMAIL</small><strong>${esc(a.email)}</strong></div>
              <div><small>ACCESS SCOPE</small><strong>View-only · no edit rights</strong></div>
              <div><small>GRANTED</small><strong>${esc(KM.DateUtil.format(acc.grantedAt))}</strong></div>
              <div><small>LAST REVIEWED</small><strong>${esc(KM.DateUtil.format(acc.lastReviewed))}</strong></div>
            </div>
            <div class="acc-actions">
              <div>
                <strong>${active ? 'Access is currently active' : 'Access is currently revoked'}</strong>
                <p>${active ? 'The accountant can review confirmed records across Indonesia, India and US Export in view-only mode. Revoke at any time.' : 'The view-only overview is hidden. Restore preview access to see the shared view again.'}</p>
              </div>
              ${active
                ? `<button type="button" class="btn btn-danger" id="acc-revoke">${icon('lock', 16)} Revoke access</button>`
                : `<button type="button" class="btn btn-primary" id="acc-restore">${icon('refresh', 16)} Restore preview access</button>`}
            </div>
          </article>

          <article class="card acc-perm reveal-scroll">
            <div class="card-head"><div><h2 class="card-title">What this access allows</h2><p class="card-sub">Scope is locked to view-only</p></div><span class="badge badge-navy-soft">${icon('eye', 13)} View-only</span></div>
            <ul class="perm-list">
              ${PERMISSIONS.map(([allowed, label]) => `<li class="${allowed ? 'is-allowed' : 'is-blocked'}"><span class="perm-ico">${icon(allowed ? 'check' : 'x', 14)}</span><span>${esc(label)}</span><em>${allowed ? 'Allowed' : 'Blocked'}</em></li>`).join('')}
            </ul>
            <p class="perm-foot">${icon('info', 14)} Permissions describe intended behaviour for a view-only accountant role. They are labels on this device only, not enforced by a server.</p>
          </article>
        </section>

        ${active ? accOverviewHtml(state) : `<div class="card acc-locked enter-up" role="status">
          <span class="acc-locked-ico">${icon('lock', 28)}</span>
          <h2>Access revoked — overview hidden</h2>
          <p>${esc(a.name)} can no longer view summaries, cashbook records, invoices or Audit Cards. Nothing is ever transmitted from this device, so revoking simply hides the shared view.</p>
          <button type="button" class="btn btn-primary" data-acc-restore>${icon('refresh', 16)} Restore preview access</button>
        </div>`}

        <section class="card acc-disclosure reveal-scroll">
          <div class="card-head"><div><h2 class="card-title">Preview disclosure</h2><p class="card-sub">What is illustrative — and what is not included</p></div><span class="demo-tag"><span>LOCAL PREVIEW</span>No live sharing</span></div>
          <div class="disc-grid">
            <div><span class="disc-ico tone-slate">${icon('users', 17)}</span><div><strong>No real accountant</strong><p>The name, firm, credential and email are illustrative placeholders. No invitation has been sent and no external person has access.</p></div></div>
            <div><span class="disc-ico tone-slate">${icon('lock', 17)}</span><div><strong>No real authentication</strong><p>There is no login, session, password or permission server. The active / revoked status is a switch stored in your browser.</p></div></div>
            <div><span class="disc-ico tone-slate">${icon('shield', 17)}</span><div><strong>No data sharing or export</strong><p>Data stays in this browser on this device. KasMate never sends, syncs or shares your records from this portal.</p></div></div>
            <div><span class="disc-ico tone-slate">${icon('eye', 17)}</span><div><strong>Read-only by design</strong><p>If a live portal were built, this role would only read confirmed summaries and records. Editing and payment actions would remain with the business owner.</p></div></div>
          </div>
        </section>
      </div>`;
    },

    mount(root, state) {
      const revokeBtn = root.querySelector('#acc-revoke');
      if (revokeBtn) revokeBtn.addEventListener('click', async () => {
        const a = state.accountantAccess.accountant;
        const ok = await KM.UI.confirm({
          title: 'Revoke accountant access?', tone: 'danger', icon: 'lock', confirmLabel: 'Revoke access', cancelLabel: 'Keep access',
          message: `<p><strong>${esc(a.name)}</strong> (${esc(a.firm)}) will lose view-only access to all three workspaces in this preview.</p><p>The read-only overview will be hidden immediately. Your records are untouched, and you can restore preview access at any time.</p>`
        });
        if (!ok) return;
        state.accountantAccess.status = 'revoked';
        state.accountantAccess.lastReviewed = KM.DateUtil.today();
        KM.Storage.save(state);
        KM.App.refreshChrome();
        KM.App.refreshView({ animate: false });
        KM.UI.toast(`View-only access for ${a.name} was revoked. The overview is now hidden.`, { type: 'success', title: 'Access revoked' });
      });
      const restore = () => {
        state.accountantAccess.status = 'active';
        state.accountantAccess.lastReviewed = KM.DateUtil.today();
        KM.Storage.save(state);
        KM.App.refreshChrome();
        KM.App.refreshView({ animate: false });
        KM.UI.toast('Preview access restored. This only changes a status saved on this device.', { type: 'info', title: 'Access restored' });
      };
      root.querySelectorAll('#acc-restore, [data-acc-restore]').forEach((b) => b.addEventListener('click', restore));
      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);
      return function cleanup() {};
    }
  };

  /* ================================== Settings =============================== */
  const SettingsView = {
    render(state) {
      const s = state.settings;
      const rules = s.taxRules;
      const us = s.usExport;
      const ch = s.cashHealth;
      const activeC = KM.getCountry(state.app.activeCountry);
      return `<div class="view-stack set-view">
        ${KM.UI.pageHead({
          eyebrow: 'Settings · Local workspace',
          title: 'Tune KasMate to your business.',
          subtitle: 'Everything is stored in this browser and applied immediately to calculations. Nothing is sent to a server. Some values are illustrative and unverified — look for the Illustrative and Unverified labels.',
          actions: `<span class="engine-pill">${icon('save', 16)}<span>Local-only settings</span></span>`
        })}

        <section class="set-grid">
          <form class="card set-card enter-up" id="biz-form" novalidate>
            <div class="card-head"><div><h2 class="card-title">Business profile</h2><p class="card-sub">Shown in the sidebar, invoices and Audit Cards.</p></div><span class="set-ico tone-navy">${icon('building', 18)}</span></div>
            <div class="form-grid form-grid-2">
              <label class="field span-2"><span>Business name <em>*</em></span><input type="text" id="set-biz-name" maxlength="80" value="${esc(s.businessName)}" /></label>
              <label class="field"><span>Owner name <em>*</em></span><input type="text" id="set-owner-name" maxlength="80" value="${esc(s.ownerName)}" /></label>
              <label class="field"><span>Contact email</span><input type="email" id="set-email" maxlength="120" value="${esc(s.email)}" /></label>
            </div>
            <p class="form-error" id="biz-err" hidden></p>
            <div class="set-foot"><span class="set-note">Salutations on the dashboard use the owner’s first name.</span><button type="submit" class="btn btn-primary btn-sm">${icon('check', 15)} Save profile</button></div>
          </form>

          <form class="card set-card enter-up" id="health-form" novalidate>
            <div class="card-head"><div><h2 class="card-title">Cash health thresholds</h2><p class="card-sub">How the Safe / Caution / Critical state is decided.</p></div><span class="set-ico tone-emerald">${icon('shield', 18)}</span></div>
            <div class="form-grid form-grid-3">
              <label class="field"><span>Safe runway (months)</span><input type="number" id="set-safe-runway" min="0.1" step="0.1" value="${esc(ch.safeRunwayMonths)}" /></label>
              <label class="field"><span>Caution floor (months)</span><input type="number" id="set-caution-runway" min="0" step="0.1" value="${esc(ch.cautionRunwayMonths)}" /></label>
              <label class="field"><span>Safe net margin (%)</span><input type="number" id="set-safe-margin" step="0.5" value="${esc(ch.safeNetMarginPct)}" /></label>
            </div>
            <div class="set-explain">
              <p><strong>Critical</strong> if cash ≤ 0, runway is below the caution floor, or margin is negative.</p>
              <p><strong>Caution</strong> if runway is below the safe target or net margin is below the safe margin.</p>
              <p><strong>Safe</strong> otherwise. Runway = available cash ÷ average monthly expenses (last 90 days). Margin uses the dashboard period.</p>
              <p class="set-explain-now">${icon('info', 14)} Currently in ${esc(activeC.name)}: <strong>${esc(KM.getSummary(state, state.app.activeCountry, state.prefs.dashPeriod || '12m').cashHealth.label)}</strong> under these thresholds.</p>
            </div>
            <p class="form-error" id="health-err" hidden></p>
            <div class="set-foot"><span class="set-note">Changes apply to the dashboard, insights and summaries instantly.</span><button type="submit" class="btn btn-primary btn-sm">${icon('check', 15)} Save thresholds</button></div>
          </form>

          <form class="card set-card span-2 reveal-scroll" id="tax-form" novalidate>
            <div class="card-head"><div><h2 class="card-title">Illustrative tax settings</h2><p class="card-sub">Illustrative parameters for the two turnover estimators. US Export uses landed cost and models no income tax.</p></div><span class="demo-tag"><span>UNVERIFIED</span>Values</span></div>
            <div class="form-banner warning">${icon('alert-triangle', 17)}<div><strong>Not verified tax parameters</strong><p>These rates and allowances are illustrative planning values, not official figures. Confirm any real-world rate, threshold or eligibility with a qualified tax professional before relying on them.</p></div></div>
            <div class="tax-config-grid">
              <div class="tax-config-panel">
                <div class="tax-config-head">${KM.UI.flag('ID')}<div><strong>Indonesia</strong><small>MSME turnover · Illustrative 1.0</small></div></div>
                <div class="form-grid form-grid-2">
                  <label class="field"><span>Rate (% above allowance)</span><input type="number" id="set-id-rate" min="0" max="100" step="0.01" value="${+(rules.ID.rate * 100).toFixed(4)}" /></label>
                  <label class="field"><span>Allowance (IDR)</span><input type="number" id="set-id-allow" min="0" step="1" value="${esc(rules.ID.allowance)}" /></label>
                </div>
                <p class="tax-config-preview" id="set-id-preview"></p>
              </div>
              <div class="tax-config-panel">
                <div class="tax-config-head">${KM.UI.flag('IN')}<div><strong>India</strong><small>GST-style turnover · Illustrative 1.0</small></div></div>
                <div class="form-grid form-grid-2">
                  <label class="field"><span>Rate (% above threshold)</span><input type="number" id="set-in-rate" min="0" max="100" step="0.01" value="${+(rules.IN.rate * 100).toFixed(4)}" /></label>
                  <label class="field"><span>Threshold (INR)</span><input type="number" id="set-in-allow" min="0" step="1" value="${esc(rules.IN.allowance)}" /></label>
                </div>
                <p class="tax-config-preview" id="set-in-preview"></p>
              </div>
            </div>
            <p class="form-error" id="tax-err" hidden></p>
            <div class="set-foot"><span class="set-note">Formula: max(0, net taxable revenue − allowance) × rate.</span><button type="submit" class="btn btn-primary btn-sm">${icon('check', 15)} Save illustrative rules</button></div>
          </form>

          <form class="card set-card reveal-scroll" id="us-form-settings" novalidate>
            <div class="card-head"><div><h2 class="card-title">US export defaults</h2><p class="card-sub">Starting values for the landed-cost estimator. FX is illustrative, not live.</p></div><span class="set-ico tone-blue">${icon('truck', 18)}</span></div>
            <div class="form-grid form-grid-2">
              <label class="field"><span>FX rate (IDR per USD)</span><input type="number" id="set-us-fx" min="1" step="1" value="${esc(us.fxRate)}" /></label>
              <label class="field"><span>Duty rate (%)</span><input type="number" id="set-us-duty" min="0" max="100" step="0.01" value="${esc(us.dutyRatePct)}" /></label>
              <label class="field"><span>Freight (USD)</span><input type="number" id="set-us-freight" min="0" step="0.01" value="${esc(us.freight)}" /></label>
              <label class="field"><span>Insurance (USD)</span><input type="number" id="set-us-insurance" min="0" step="0.01" value="${esc(us.insurance)}" /></label>
              <label class="field span-2"><span>Destination costs (USD)</span><input type="number" id="set-us-destination" min="0" step="0.01" value="${esc(us.destinationCosts)}" /></label>
            </div>
            <p class="form-error" id="us-set-err" hidden></p>
            <div class="set-foot"><span class="set-note">Also updates the cost fields of a saved estimator draft.</span><button type="submit" class="btn btn-primary btn-sm">${icon('check', 15)} Save export defaults</button></div>
          </form>

          <section class="card set-card set-data reveal-scroll">
            <div class="card-head"><div><h2 class="card-title">Data &amp; reset controls</h2><p class="card-sub">Your data lives only in this browser.</p></div><span class="set-ico tone-slate">${icon('layers', 18)}</span></div>
            <div class="data-facts">
              <div><small>SAVED ON THIS DEVICE</small><span>Your books stay in this browser</span></div>
              <div><small>RECORDS</small><span>${state.transactions.length} transactions · ${state.invoices.length} invoices</span></div>
              <div><small>DATA</small><span>Sample data · · version ${esc(state.schemaVersion)}</span></div>
            </div>
            <div class="data-actions">
              <div><strong>Return to welcome screen</strong><p>Hides the workspace without deleting anything. Re-enter to continue where you left off.</p></div>
              <button type="button" class="btn btn-secondary btn-sm" id="set-signout">${icon('logout', 15)} Sign out</button>
            </div>
            <div class="data-actions is-danger">
              <div><strong>Reset to sample data</strong><p>Restores the original sample dataset, default settings and Indonesia workspace. Deletes every change you made in this browser.</p></div>
              <button type="button" class="btn btn-danger btn-sm" id="set-reset">${icon('refresh', 15)} Reset to sample data</button>
            </div>
            <p class="set-foot-note">${icon('info', 14)} Illustrative and unverified values are labelled throughout. KasMate is a local-first bookkeeping aid — not a bank, accounting system of record, or tax filing tool.</p>
          </section>
        </section>
      </div>`;
    },

    mount(root, state) {
      const $ = (id) => root.querySelector('#' + id);
      const showErr = (id, msg) => { const el = $(id); if (!el) return; el.textContent = msg; el.hidden = false; };
      const hideErr = (...ids) => ids.forEach((id) => { const el = $(id); if (el) el.hidden = true; });
      const showNum = (v, country) => KM.Format.money(v, country);

      /* Live previews for illustrative tax rules */
      const updatePreviews = () => {
        const idRate = Number($('set-id-rate').value), idAllow = Number($('set-id-allow').value);
        const inRate = Number($('set-in-rate').value), inAllow = Number($('set-in-allow').value);
        const p1 = $('set-id-preview'), p2 = $('set-in-preview');
        if (p1) p1.innerHTML = Number.isFinite(idRate) && Number.isFinite(idAllow) && idRate >= 0 && idAllow >= 0
          ? `Preview: max(0, taxable revenue − ${esc(showNum(idAllow, 'ID'))}) × ${esc(String(+idRate.toFixed(4)))}%`
          : 'Enter a valid rate and allowance.';
        if (p2) p2.innerHTML = Number.isFinite(inRate) && Number.isFinite(inAllow) && inRate >= 0 && inAllow >= 0
          ? `Preview: max(0, taxable revenue − ${esc(showNum(inAllow, 'IN'))}) × ${esc(String(+inRate.toFixed(4)))}%`
          : 'Enter a valid rate and threshold.';
      };
      ['set-id-rate', 'set-id-allow', 'set-in-rate', 'set-in-allow'].forEach((id) => { const el = $(id); if (el) el.addEventListener('input', updatePreviews); });
      updatePreviews();

      /* Business profile */
      $('biz-form').addEventListener('submit', (e) => {
        e.preventDefault(); hideErr('biz-err');
        const name = $('set-biz-name').value.trim();
        const owner = $('set-owner-name').value.trim();
        const email = $('set-email').value.trim();
        if (!name) return showErr('biz-err', 'Business name is required.');
        if (!owner) return showErr('biz-err', 'Owner name is required.');
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr('biz-err', 'Enter a valid email address, or leave it blank.');
        state.settings.businessName = name.slice(0, 80);
        state.settings.ownerName = owner.slice(0, 80);
        state.settings.email = email.slice(0, 120);
        KM.Storage.save(state);
        toastSaved('Business profile updated across the workspace.');
      });

      /* Cash health thresholds */
      $('health-form').addEventListener('submit', (e) => {
        e.preventDefault(); hideErr('health-err');
        const safe = Number($('set-safe-runway').value), caution = Number($('set-caution-runway').value), margin = Number($('set-safe-margin').value);
        if (!Number.isFinite(safe) || safe <= 0) return showErr('health-err', 'Safe runway target must be greater than 0 months.');
        if (!Number.isFinite(caution) || caution < 0) return showErr('health-err', 'Caution floor must be zero or more months.');
        if (caution > safe) return showErr('health-err', 'Caution floor cannot be higher than the safe runway target.');
        if (!Number.isFinite(margin) || margin < -100 || margin > 100) return showErr('health-err', 'Safe net margin should be between −100% and 100%.');
        state.settings.cashHealth = { safeRunwayMonths: safe, cautionRunwayMonths: caution, safeNetMarginPct: margin };
        KM.Storage.save(state);
        toastSaved('Cash health thresholds updated.');
      });

      /* Illustrative tax rules */
      $('tax-form').addEventListener('submit', (e) => {
        e.preventDefault(); hideErr('tax-err');
        const idRate = Number($('set-id-rate').value), idAllow = Number($('set-id-allow').value);
        const inRate = Number($('set-in-rate').value), inAllow = Number($('set-in-allow').value);
        if (!Number.isFinite(idRate) || idRate < 0 || idRate > 100) return showErr('tax-err', 'Indonesia rate must be between 0% and 100%.');
        if (!Number.isFinite(inRate) || inRate < 0 || inRate > 100) return showErr('tax-err', 'India rate must be between 0% and 100%.');
        if (!Number.isFinite(idAllow) || idAllow < 0) return showErr('tax-err', 'Indonesia allowance must be zero or more.');
        if (!Number.isFinite(inAllow) || inAllow < 0) return showErr('tax-err', 'India threshold must be zero or more.');
        state.settings.taxRules = {
          ID: { rate: Math.round(idRate * 100) / 10000, allowance: Math.round(idAllow) },
          IN: { rate: Math.round(inRate * 100) / 10000, allowance: Math.round(inAllow) }
        };
        KM.Storage.save(state);
        toastSaved('Illustrative tax rules saved. Estimates across the workspace were recalculated.');
      });

      /* US export defaults */
      $('us-form-settings').addEventListener('submit', (e) => {
        e.preventDefault(); hideErr('us-set-err');
        const fx = Number($('set-us-fx').value), duty = Number($('set-us-duty').value), freight = Number($('set-us-freight').value), insurance = Number($('set-us-insurance').value), dest = Number($('set-us-destination').value);
        if (!Number.isFinite(fx) || fx < 1) return showErr('us-set-err', 'FX rate must be at least 1 IDR per USD.');
        if (!Number.isFinite(duty) || duty < 0 || duty > 100) return showErr('us-set-err', 'Duty rate must be between 0% and 100%.');
        if (!Number.isFinite(freight) || freight < 0) return showErr('us-set-err', 'Freight must be zero or more.');
        if (!Number.isFinite(insurance) || insurance < 0) return showErr('us-set-err', 'Insurance must be zero or more.');
        if (!Number.isFinite(dest) || dest < 0) return showErr('us-set-err', 'Destination costs must be zero or more.');
        state.settings.usExport = { fxRate: fx, freight, insurance, destinationCosts: dest, dutyRatePct: duty };
        if (state.prefs.usDraft && typeof state.prefs.usDraft === 'object') {
          Object.assign(state.prefs.usDraft, { fxRate: fx, freight, insurance, destinationCosts: dest, dutyRatePct: duty });
        }
        KM.Storage.save(state);
        toastSaved('US export defaults saved. The estimator uses them for new drafts and updated costs.');
      });

      /* Data controls */
      $('set-signout').addEventListener('click', () => { KM.App.signOut(); });
      $('set-reset').addEventListener('click', async () => {
        const ok = await KM.UI.confirm({
          title: 'Reset all sample data?', tone: 'danger', icon: 'refresh', confirmLabel: 'Reset to sample data', cancelLabel: 'Keep my data',
          message: `<p>This restores the original sample dataset for all three countries: transactions, invoices, settings, illustrative tax rules, cash-health thresholds and accountant access.</p><p class="confirm-warn">${icon('alert-triangle', 15)} Every transaction, invoice, setting change and pending item you created in this browser will be permanently removed.</p>`
        });
        if (!ok) return;
        KM.App.resetDemo();
      });

      KM.Motion.enterView(root);
      KM.Motion.observeReveals(root);
      return function cleanup() {};
    }
  };

  KM.Views.accountant = AccountantView;
  KM.Views.settings = SettingsView;
})();
