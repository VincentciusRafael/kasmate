/* KasMate — application shell: state, welcome, routing, sidebar, topbar, dropdowns */
(function () {
  'use strict';
  const KM = window.KasMate;
  if (!KM) { console.error('[KasMate] Core modules did not load.'); return; }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => KM.UI.esc(s);

  const VIEW_META = {
    'dashboard': { title: 'Dashboard', icon: 'dashboard' },
    'smart-entry': { title: 'Smart Entry', icon: 'sparkles' },
    'cashbook': { title: 'Cashbook', icon: 'book' },
    'tax': { title: 'Tax Estimator', icon: 'calculator' },
    'invoices': { title: 'Invoices', icon: 'receipt' },
    'accountant': { title: 'Accountant Portal', icon: 'users' },
    'settings': { title: 'Settings', icon: 'settings' }
  };
  const NAV_SECTIONS = [
    { label: 'Workspace', ids: ['dashboard', 'smart-entry', 'cashbook', 'invoices'] },
    { label: 'Planning & trust', ids: ['tax', 'accountant'] },
    { label: 'System', ids: ['settings'] }
  ];
  const BUSINESS_PRESETS = [
    { name: 'Kopi Senja Nusantara', note: 'café & retail' },
    { name: 'Nusantara Bites Co.', note: 'packaged foods' },
    { name: 'Senja Retail Group', note: 'multi-outlet retail' }
  ];
  const BRAND_SVG = `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#10B981"/><path d="M10.5 8.5v15M10.5 16l8.2-7.5M10.5 16l9 7.5" stroke="#06241B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="23.4" cy="9.4" r="2.1" fill="#A7F3D0"/></svg>`;

  let state = null;
  let currentCleanup = null;
  let dropdownOpen = null;
  let heroHandle = null;

  /* ------------------------------- Welcome hero ------------------------------ */
  function mountHero() {
    const welcome = $('#welcome-screen');
    if (!welcome || welcome.classList.contains('is-hidden')) return;
    const canvas = $('#hero-canvas');
    const stage = $('.welcome-stage');
    const fb = $('#hero-fallback');
    if (fb && fb.dataset.ready !== '1') {
      fb.dataset.ready = '1';
      fb.innerHTML = `<div class="hf-glow"></div><div class="hf-ring hf-ring-1"></div><div class="hf-ring hf-ring-2"></div><div class="hf-ring hf-ring-3"></div><div class="hf-core"><span></span></div><span class="hf-gem hf-gem-1"></span><span class="hf-gem hf-gem-2"></span><span class="hf-coin hf-coin-1"></span><span class="hf-coin hf-coin-2"></span><span class="hf-coin hf-coin-3"></span><span class="hf-pebble"></span>`;
    }
    if (heroHandle) { try { heroHandle.dispose(); } catch (_) { /* ignore */ } heroHandle = null; }
    let handle = null;
    try { handle = KM.ThreeScene.mountHero(canvas); } catch (err) { console.warn('[KasMate] Hero mount error', err); }
    if (handle) {
      heroHandle = handle;
      if (stage) { stage.classList.add('hero-3d'); stage.classList.remove('hero-no-webgl'); }
      if (canvas) canvas.style.display = '';
    } else {
      if (stage) { stage.classList.remove('hero-3d'); stage.classList.add('hero-no-webgl'); }
      if (canvas) canvas.style.display = 'none';
    }
  }
  function disposeHero() {
    if (heroHandle) { try { heroHandle.dispose(); } catch (_) { /* ignore */ } heroHandle = null; }
  }

  function initWelcome() {
    const welcome = $('#welcome-screen');
    if (!welcome) return;
    KM.Icons.hydrate(welcome);
    const y = $('#welcome-year'); if (y) y.textContent = String(new Date().getFullYear());
    const bs = $('#welcome-business');
    if (bs) {
      const presets = BUSINESS_PRESETS.slice();
      if (!presets.some((p) => p.name === state.settings.businessName)) presets.unshift({ name: state.settings.businessName, note: 'current business' });
      bs.innerHTML = presets.map((p) => `<option value="${esc(p.name)}">${esc(p.name)} · ${esc(p.note)}</option>`).join('');
      bs.value = state.settings.businessName;
    }
    const cs = $('#welcome-country');
    if (cs) cs.value = state.app.activeCountry;
    const btn = $('#welcome-enter');
    if (btn && btn.dataset.bound !== '1') { btn.dataset.bound = '1'; btn.addEventListener('click', enterWorkspace); }
  }

  function enterWorkspace() {
    const bs = $('#welcome-business'); const cs = $('#welcome-country');
    if (bs && bs.value) state.settings.businessName = bs.value;
    if (cs && KM.COUNTRIES[cs.value]) state.app.activeCountry = cs.value;
    state.app.entered = true;
    state.app.activeView = 'dashboard';
    KM.Storage.save(state);
    disposeHero();
    const welcome = $('#welcome-screen'); const app = $('#app');
    if (welcome) welcome.classList.add('is-hidden');
    if (app) app.classList.remove('is-hidden');
    document.body.classList.add('in-app');
    dropdownOpen = null; closeDrawer();
    refreshChrome();
    renderView({ keepScroll: false });
    const c = KM.getCountry(state.app.activeCountry);
    KM.UI.toast(`${state.settings.businessName} · ${c.name} workspace (${c.currency}). Sample books are pre-loaded for the demo.`, { type: 'info', title: 'Demo workspace ready' });
  }

  function signOut() {
    if (currentCleanup) { try { currentCleanup(); } catch (_) { /* ignore */ } currentCleanup = null; }
    KM.UI.closeModal(true);
    dropdownOpen = null; closeDrawer();
    state.app.entered = false;
    KM.Storage.save(state);
    const vr = $('#view-root'); if (vr) vr.innerHTML = '';
    const app = $('#app'); const welcome = $('#welcome-screen');
    if (app) { app.classList.remove('sidebar-open'); app.classList.add('is-hidden'); }
    document.body.classList.remove('in-app', 'drawer-open');
    if (welcome) welcome.classList.remove('is-hidden');
    initWelcome();
    mountHero();
    window.scrollTo(0, 0);
  }

  function resetDemo() {
    KM.UI.closeModal(true);
    const fresh = KM.Storage.reset();
    state = KM.state = fresh;
    dropdownOpen = null; closeDrawer();
    const welcome = $('#welcome-screen'); const app = $('#app');
    if (welcome) welcome.classList.add('is-hidden');
    if (app) app.classList.remove('is-hidden');
    document.body.classList.add('in-app'); document.body.classList.remove('drawer-open');
    refreshChrome();
    renderView({ keepScroll: false });
    KM.UI.toast('Seed dataset restored — Indonesia workspace, default settings, and all invoices and pending items reset.', { type: 'success', title: 'Demo data reset' });
  }

  /* --------------------------------- Drawer ---------------------------------- */
  function openDrawer() {
    const app = $('#app'); const ov = $('#sidebar-overlay');
    if (!app) return;
    app.classList.add('sidebar-open');
    if (ov) ov.hidden = false;
    document.body.classList.add('drawer-open');
  }
  function closeDrawer() {
    const app = $('#app'); const ov = $('#sidebar-overlay');
    if (app) app.classList.remove('sidebar-open');
    if (ov) ov.hidden = true;
    document.body.classList.remove('drawer-open');
  }

  /* --------------------------------- Sidebar --------------------------------- */
  function renderSidebar() {
    const el = $('#sidebar'); if (!el) return;
    const app = $('#app');
    const collapsed = Boolean(state.prefs.sidebarCollapsed);
    if (app) app.classList.toggle('sidebar-collapsed', collapsed);
    const country = state.app.activeCountry;
    const c = KM.getCountry(country);
    const active = state.app.activeView;
    const pending = KM.Transactions.getPending(state, country).length;
    const overdue = KM.invoiceStats(state, country).overdueCount;
    const badgeFor = (id) => {
      if (id === 'smart-entry' && pending > 0) return `<span class="nav-badge nav-badge-amber" title="${pending} pending confirmation${pending === 1 ? '' : 's'}">${pending}</span>`;
      if (id === 'invoices' && overdue > 0) return `<span class="nav-badge nav-badge-rose" title="${overdue} overdue invoice${overdue === 1 ? '' : 's'}">${overdue}</span>`;
      return '';
    };
    const navHtml = NAV_SECTIONS.map((sec) => `<div class="nav-section">
        <span class="sidebar-section-label">${esc(sec.label)}</span>
        ${sec.ids.map((id) => {
          const m = VIEW_META[id];
          return `<button type="button" class="nav-item ${active === id ? 'is-active' : ''}" data-nav="${id}" title="${esc(m.title)}" ${active === id ? 'aria-current="page"' : ''}>
            <span class="nav-ico">${KM.Icons.get(m.icon, 19)}</span><span class="nav-label">${esc(m.title)}</span>${badgeFor(id)}
          </button>`;
        }).join('')}
      </div>`).join('');

    el.innerHTML = `
      <div class="sidebar-head">
        <button type="button" class="sidebar-brand" data-brand-home aria-label="KasMate — go to dashboard">
          <span class="brand-mark">${BRAND_SVG}</span>
          <span class="brand-word">KasMate</span>
        </button>
        <button type="button" class="icon-btn sidebar-collapse" id="sidebar-collapse" aria-label="${collapsed ? 'Expand sidebar' : 'Collapse sidebar'}" title="${collapsed ? 'Expand sidebar' : 'Collapse sidebar'}">${KM.Icons.get('panel-left', 18)}</button>
      </div>
      <div class="sidebar-workspace" title="${esc(state.settings.businessName)}">
        <span class="ws-avatar">${esc(KM.Format.initials(state.settings.businessName))}</span>
        <div class="ws-copy"><strong>${esc(state.settings.businessName)}</strong><small>${KM.UI.flag(country)} ${esc(c.name)} · ${esc(c.currency)}</small></div>
      </div>
      <nav class="sidebar-nav" aria-label="Primary navigation">${navHtml}</nav>
      <div class="sidebar-foot">
        <div class="sidebar-demo">
          <span class="demo-tag"><span>DEMO</span>Prototype</span>
          <p>Data stays in this browser. No server, bank feed or real AI is connected.</p>
        </div>
      </div>`;
    el.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => navigate(b.dataset.nav)));
    const brand = el.querySelector('[data-brand-home]');
    if (brand) brand.addEventListener('click', () => navigate('dashboard'));
    const collapseBtn = el.querySelector('#sidebar-collapse');
    if (collapseBtn) collapseBtn.addEventListener('click', () => {
      state.prefs.sidebarCollapsed = !state.prefs.sidebarCollapsed;
      KM.Storage.save(state);
      refreshChrome();
      const again = $('#sidebar-collapse'); if (again) again.focus({ preventScroll: true });
    });
  }

  /* --------------------------------- Topbar ---------------------------------- */
  function toggleDropdown(name) {
    dropdownOpen = dropdownOpen === name ? null : name;
    renderTopbar();
  }
  function closeDropdown() {
    if (!dropdownOpen) return;
    dropdownOpen = null;
    renderTopbar();
  }

  function renderTopbar() {
    const el = $('#topbar'); if (!el) return;
    const activeEl = document.activeElement;
    const focusKey = activeEl && activeEl.getAttribute ? activeEl.getAttribute('data-focus') : null;
    const country = state.app.activeCountry;
    const c = KM.getCountry(country);
    const viewId = state.app.activeView;
    const meta = VIEW_META[viewId] || VIEW_META.dashboard;
    const notifs = KM.getNotifications(state);
    const read = state.prefs.readNotifications || [];
    const unread = notifs.filter((n) => !read.includes(n.id));
    const today = KM.DateUtil.today();
    const notifCount = unread.length;

    const countryItems = Object.values(KM.COUNTRIES).map((x) => `<button type="button" class="dropdown-item country-item ${x.code === country ? 'is-active' : ''}" data-pick-country="${x.code}" role="option" aria-selected="${x.code === country}" data-focus="country-${x.code}">
        ${KM.UI.flag(x.code)}
        <span class="ci-copy"><strong>${esc(x.name)}</strong><small>${esc(x.focus)}</small></span>
        <em class="ci-currency">${esc(x.currency)}</em>
        ${x.code === country ? `<span class="ci-check">${KM.Icons.get('check', 15)}</span>` : ''}
      </button>`).join('');

    const notifItems = notifs.map((n) => {
      const isUnread = !read.includes(n.id);
      return `<button type="button" class="notif-item tone-${n.tone} ${isUnread ? 'is-unread' : ''}" data-notif-id="${esc(n.id)}" data-focus="notif-${esc(n.id)}" role="menuitem">
        <span class="notif-ico">${KM.Icons.get(n.icon, 17)}</span>
        <span class="notif-copy"><strong>${esc(n.title)}</strong><small>${esc(n.body)}</small><em>${n.time === today ? 'Today' : KM.DateUtil.formatShort(n.time)}</em></span>
        ${isUnread ? '<i class="unread-dot" title="Unread"></i>' : ''}
      </button>`;
    }).join('');

    el.innerHTML = `
      <button type="button" class="icon-btn topbar-menu" id="mobile-menu-btn" aria-label="Open navigation" data-focus="mobile-menu">${KM.Icons.get('menu', 20)}</button>
      <div class="topbar-title">
        <span class="topbar-eyebrow">${esc(state.settings.businessName)} · Demo workspace</span>
        <h1 id="topbar-page">${esc(meta.title)}</h1>
      </div>
      <div class="topbar-right">
        <div class="dropdown dropdown-country ${dropdownOpen === 'country' ? 'is-open' : ''}">
          <button type="button" class="country-switch" data-dropdown-toggle="country" aria-haspopup="listbox" aria-expanded="${dropdownOpen === 'country'}" aria-label="Country workspace: ${esc(c.name)} (${esc(c.currency)}). Switch country" data-focus="toggle-country">
            ${KM.UI.flag(country)}
            <span class="cs-copy"><span class="cs-name">${esc(c.name)}</span><em>${esc(c.currency)}</em></span>
            ${KM.Icons.get('chevron-down', 15, 'cs-chev')}
          </button>
          ${dropdownOpen === 'country' ? `<div class="dropdown-panel country-menu" role="listbox" aria-label="Country workspaces">
            <div class="dp-head"><span class="dp-kicker">Country workspace</span><span class="dp-note">Each ledger keeps its own currency</span></div>
            <div class="dp-list">${countryItems}</div>
            <div class="dp-foot">${KM.Icons.get('info', 13)} Figures are never converted or mixed between countries.</div>
          </div>` : ''}
        </div>
        <div class="dropdown dropdown-notif ${dropdownOpen === 'notifications' ? 'is-open' : ''}">
          <button type="button" class="icon-btn topbar-icon" data-dropdown-toggle="notifications" aria-haspopup="menu" aria-expanded="${dropdownOpen === 'notifications'}" aria-label="Notifications${notifCount ? `, ${notifCount} unread` : ', none unread'}" data-focus="toggle-notifications">
            ${KM.Icons.get('bell', 19)}${notifCount ? `<span class="icon-badge">${notifCount > 9 ? '9+' : notifCount}</span>` : ''}
          </button>
          ${dropdownOpen === 'notifications' ? `<div class="dropdown-panel notif-panel" role="menu" aria-label="Notifications">
            <div class="dp-head"><strong>Notifications</strong>${unread.length ? `<button type="button" class="link-btn" data-mark-all-read data-focus="mark-all">Mark all read</button>` : '<span class="dp-head-note">All caught up</span>'}</div>
            <div class="notif-list">${notifItems}</div>
            <div class="dp-foot">${KM.Icons.get('info', 13)} Derived live from pending entries and invoices. Simulated demo alerts.</div>
          </div>` : ''}
        </div>
        <div class="dropdown dropdown-profile ${dropdownOpen === 'profile' ? 'is-open' : ''}">
          <button type="button" class="profile-btn" data-dropdown-toggle="profile" aria-haspopup="menu" aria-expanded="${dropdownOpen === 'profile'}" aria-label="Account menu for ${esc(state.settings.ownerName)}" data-focus="toggle-profile">
            <span class="avatar">${esc(KM.Format.initials(state.settings.ownerName))}</span>
            <span class="profile-copy"><strong>${esc(state.settings.ownerName)}</strong><small>Owner</small></span>
            ${KM.Icons.get('chevron-down', 15, 'cs-chev')}
          </button>
          ${dropdownOpen === 'profile' ? `<div class="dropdown-panel profile-panel" role="menu" aria-label="Account menu">
            <div class="pp-head">
              <span class="avatar avatar-lg">${esc(KM.Format.initials(state.settings.ownerName))}</span>
              <div><strong>${esc(state.settings.ownerName)}</strong><small>${esc(state.settings.email)}</small><em>Owner · demo workspace</em></div>
            </div>
            <div class="dp-divider"></div>
            <button type="button" class="dropdown-item" data-profile-action="accountant" role="menuitem" data-focus="profile-accountant">${KM.Icons.get('users', 17)}<span>Accountant portal</span><em class="di-tag">Demo</em></button>
            <button type="button" class="dropdown-item" data-profile-action="settings" role="menuitem" data-focus="profile-settings">${KM.Icons.get('settings', 17)}<span>Settings</span></button>
            <div class="dp-divider"></div>
            <button type="button" class="dropdown-item" data-profile-action="signout" role="menuitem" data-focus="profile-signout">${KM.Icons.get('logout', 17)}<span>Return to welcome</span></button>
            <button type="button" class="dropdown-item danger" data-profile-action="reset" role="menuitem" data-focus="profile-reset">${KM.Icons.get('refresh', 17)}<span>Reset demo data</span></button>
          </div>` : ''}
        </div>
      </div>`;

    /* Bind topbar controls */
    const menuBtn = el.querySelector('#mobile-menu-btn');
    if (menuBtn) menuBtn.addEventListener('click', openDrawer);
    el.querySelectorAll('[data-dropdown-toggle]').forEach((btn) => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const name = btn.getAttribute('data-dropdown-toggle');
      const keyboard = e.detail === 0;
      toggleDropdown(name);
      if (keyboard && dropdownOpen === name) {
        const first = el.querySelector('.dropdown-panel button');
        if (first) first.focus({ preventScroll: true });
      }
    }));
    el.querySelectorAll('[data-pick-country]').forEach((btn) => btn.addEventListener('click', (e) => { e.stopPropagation(); setCountry(btn.getAttribute('data-pick-country')); }));
    el.querySelectorAll('[data-notif-id]').forEach((btn) => btn.addEventListener('click', (e) => { e.stopPropagation(); handleNotification(btn.getAttribute('data-notif-id')); }));
    const markAll = el.querySelector('[data-mark-all-read]');
    if (markAll) markAll.addEventListener('click', (e) => {
      e.stopPropagation();
      const ids = KM.getNotifications(state).map((n) => n.id);
      const list = state.prefs.readNotifications || [];
      ids.forEach((id) => { if (!list.includes(id)) list.push(id); });
      state.prefs.readNotifications = list;
      KM.Storage.save(state);
      renderTopbar();
    });
    el.querySelectorAll('[data-profile-action]').forEach((btn) => btn.addEventListener('click', (e) => { e.stopPropagation(); handleProfileAction(btn.getAttribute('data-profile-action')); }));

    if (focusKey) {
      let sel;
      try { sel = `[data-focus="${(window.CSS && CSS.escape) ? CSS.escape(focusKey) : focusKey.replace(/"/g, '\\"')}"]`; } catch (_) { sel = null; }
      if (sel) { const again = el.querySelector(sel); if (again) { try { again.focus({ preventScroll: true }); } catch (_) { /* ignore */ } } }
    }
  }

  function handleNotification(id) {
    const item = KM.getNotifications(state).find((n) => n.id === id);
    if (!item) return;
    const read = state.prefs.readNotifications || [];
    if (!read.includes(id)) { read.push(id); state.prefs.readNotifications = read; KM.Storage.save(state); }
    if (item.action === 'review') {
      closeDropdown();
      openReviewModal(item.txId, { refresh: true });
    } else if (item.action === 'invoices') {
      closeDropdown();
      if (item.country && state.app.activeCountry !== item.country) setCountry(item.country);
      navigate('invoices');
    } else {
      closeDropdown();
      navigate('tax');
    }
  }

  function handleProfileAction(action) {
    if (action === 'accountant') { navigate('accountant'); return; }
    if (action === 'settings') { navigate('settings'); return; }
    if (action === 'signout') { signOut(); return; }
    if (action === 'reset') {
      dropdownOpen = null; renderTopbar();
      KM.UI.confirm({
        title: 'Reset all demo data?', tone: 'danger', icon: 'refresh', confirmLabel: 'Reset demo data', cancelLabel: 'Keep my data',
        message: `<p>This restores the original seed dataset for all three countries: transactions, invoices, settings, tax demo rules, cash-health thresholds and accountant access.</p><p class="confirm-warn">${KM.Icons.get('alert-triangle', 15)} Every transaction, invoice, setting change and pending item you created in this browser will be permanently removed.</p>`
      }).then((ok) => { if (ok) resetDemo(); });
    }
  }

  /* --------------------------------- Router ---------------------------------- */
  function renderView(opts) {
    opts = opts || {};
    const root = $('#view-root'); if (!root) return;
    const keepY = opts.keepScroll ? window.scrollY : 0;
    if (currentCleanup) { try { currentCleanup(); } catch (err) { console.warn('[KasMate] View cleanup failed', err); } currentCleanup = null; }
    if (!KM.Views[state.app.activeView]) state.app.activeView = 'dashboard';
    const viewId = state.app.activeView;
    const view = KM.Views[viewId];
    let html;
    try {
      html = view.render(state);
    } catch (err) {
      console.error('[KasMate] View render failed:', viewId, err);
      html = `<div class="view-stack"><div class="card error-card"><span class="empty-ico">${KM.Icons.get('alert-triangle', 24)}</span><h2>This view could not be rendered</h2><p>${esc(err && err.message ? err.message : 'Unexpected error')}. Your saved data has not been changed.</p><button type="button" class="btn btn-primary btn-sm" onclick="location.reload()">Reload app</button></div></div>`;
    }
    root.innerHTML = html;
    KM.Icons.hydrate(root);
    try {
      const cleanup = view.mount ? view.mount(root, state) : null;
      if (typeof cleanup === 'function') currentCleanup = cleanup;
    } catch (err) {
      console.error('[KasMate] View mount failed:', viewId, err);
      KM.UI.toast('Part of this view failed to initialise. Reloading the page usually resolves it.', { type: 'error' });
    }
    document.title = `${(VIEW_META[viewId] || {}).title || 'Dashboard'} · KasMate`;
    window.scrollTo(0, opts.keepScroll ? keepY : 0);
  }

  function refreshChrome() {
    renderSidebar();
    renderTopbar();
  }

  function navigate(view, opts) {
    opts = opts || {};
    if (!KM.Views[view]) view = 'dashboard';
    closeDrawer();
    dropdownOpen = null;
    if (state.app.activeView === view && !opts.reload) {
      refreshChrome();
      window.scrollTo(0, 0);
      return;
    }
    state.app.activeView = view;
    KM.Storage.save(state);
    refreshChrome();
    renderView({ keepScroll: false });
  }

  function setCountry(code) {
    if (!KM.COUNTRIES[code]) return;
    if (code === state.app.activeCountry) { closeDropdown(); return; }
    state.app.activeCountry = code;
    KM.Storage.save(state);
    dropdownOpen = null;
    const c = KM.getCountry(code);
    refreshChrome();
    renderView({ keepScroll: false });
    KM.UI.toast(`Now viewing the ${c.name} workspace · ${c.currency}. Each country keeps a separate ledger in its own currency — nothing is converted or mixed.`, { type: 'info', title: 'Country workspace switched' });
  }

  function refreshView(opts) {
    opts = opts || {};
    if (opts.animate === false) dropdownOpen = null;
    renderView({ keepScroll: true });
  }

  function openReviewModal(id, opts) {
    if (KM.Views.cashbook && KM.Views.cashbook.openReviewModal) KM.Views.cashbook.openReviewModal(id, Object.assign({ refresh: true }, opts || {}));
  }

  /* -------------------------------- Global init ------------------------------ */
  function bindGlobal() {
    const overlay = $('#sidebar-overlay');
    if (overlay) overlay.addEventListener('click', closeDrawer);

    document.addEventListener('click', (e) => {
      if (!dropdownOpen) return;
      if (!(e.target instanceof Element)) { closeDropdown(); return; }
      const inside = e.target.closest('.dropdown') || e.target.closest('[data-modal-close]');
      if (!inside) { dropdownOpen = null; renderTopbar(); }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (dropdownOpen) {
        const was = dropdownOpen; dropdownOpen = null; renderTopbar();
        const map = { country: 'toggle-country', notifications: 'toggle-notifications', profile: 'toggle-profile' };
        const t = $(`#topbar [data-focus="${map[was] || ''}"]`);
        if (t) t.focus({ preventScroll: true });
        return;
      }
      const app = $('#app');
      if (app && app.classList.contains('sidebar-open')) closeDrawer();
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1024) closeDrawer();
    });

    window.addEventListener('pagehide', () => {
      if (currentCleanup) { try { currentCleanup(); } catch (_) { /* ignore */ } }
      disposeHero();
    });
  }

  function init() {
    state = KM.state = KM.Storage.load();
    const app = $('#app'); const welcome = $('#welcome-screen');
    initWelcome();
    bindGlobal();
    if (state.app.entered) {
      if (welcome) welcome.classList.add('is-hidden');
      if (app) app.classList.remove('is-hidden');
      document.body.classList.add('in-app');
      if (!KM.Views[state.app.activeView]) state.app.activeView = 'dashboard';
      refreshChrome();
      renderView({ keepScroll: false });
    } else {
      if (welcome) welcome.classList.remove('is-hidden');
      if (app) app.classList.add('is-hidden');
      document.body.classList.remove('in-app');
      mountHero();
    }
  }

  KM.App = {
    navigate, refresh: () => { refreshChrome(); renderView({ keepScroll: true }); }, refreshView, refreshChrome, setCountry,
    toast: (msg, opts) => KM.UI.toast(msg, opts), openReviewModal,
    openTransactionDetail: (id, opts) => KM.Views.cashbook.openDetailModal(id, opts),
    signOut, resetDemo, getState: () => state, closeDropdown
  };

  init();
})();
