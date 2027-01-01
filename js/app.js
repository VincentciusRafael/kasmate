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
    'smart-entry': { title: 'Record Sale or Expense', icon: 'sparkles' },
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

  const MORE_IDS = ['invoices', 'tax', 'accountant', 'settings'];
  const MORE_DESC = {
    invoices: 'Create and track customer invoices',
    tax: 'Estimate tax and plan export costs',
    accountant: 'View-only access for your accountant',
    settings: 'Business details, tax rules and data'
  };

  let state = null;
  let currentCleanup = null;
  let dropdownOpen = null;
  let heroHandle = null;
  let moreSheetOpen = false;
  let moreSheetClosing = false;
  let moreSheetPrevFocus = null;
  let moreSheetHistoryPushed = false;
  let moreSheetCloseTimer = null;
  let authEntrancePlayed = false;

  /* ------------------------------- Theme helper ------------------------------ */
  const THEME_KEY = 'kasmate.theme';
  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function syncThemeButtons() {
    const isDark = getTheme() === 'dark';
    const icon = KM.Icons.get(isDark ? 'sun' : 'moon', 18);
    const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    $$('.theme-toggle').forEach((btn) => {
      btn.innerHTML = icon;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('title', label);
    });
  }
  function toggleTheme() {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem(THEME_KEY, next); } catch (_) { /* ignore */ }
    syncThemeButtons();
  }

  /* ------------------------------- Auth screen ------------------------------- */
  function mountHero() { /* Replaced by minimal CSS auth branding panel */ }
  function disposeHero() {
    if (heroHandle) { try { heroHandle.dispose(); } catch (_) { /* ignore */ } heroHandle = null; }
  }

  function setAuthMode(mode) {
    const isReg = mode === 'register';
    const tabLogin = $('#auth-tab-login');
    const tabReg = $('#auth-tab-register');
    const formLogin = $('#auth-form-login');
    const formReg = $('#auth-form-register');
    const heading = $('#auth-heading');
    const sub = $('#auth-subheading');
    if (tabLogin) { tabLogin.classList.toggle('is-active', !isReg); tabLogin.setAttribute('aria-selected', String(!isReg)); }
    if (tabReg) { tabReg.classList.toggle('is-active', isReg); tabReg.setAttribute('aria-selected', String(isReg)); }
    if (formLogin) formLogin.hidden = isReg;
    if (formReg) formReg.hidden = !isReg;
    if (heading) heading.textContent = isReg ? 'Create your account' : 'Welcome back';
    if (sub) sub.textContent = isReg
      ? 'Set up your local KasMate workspace in seconds.'
      : 'Sign in to continue to your KasMate workspace.';
    const le = $('#login-error'); if (le) le.hidden = true;
    const re = $('#reg-error'); if (re) re.hidden = true;
  }

  function initWelcome() {
    const welcome = $('#welcome-screen');
    if (!welcome) return;
    KM.Icons.hydrate(welcome);
    syncThemeButtons();
    const y = $('#welcome-year'); if (y) y.textContent = String(new Date().getFullYear());
    const bs = $('#welcome-business');
    if (bs) {
      const presets = BUSINESS_PRESETS.slice();
      if (!presets.some((p) => p.name === state.settings.businessName)) presets.unshift({ name: state.settings.businessName, note: 'current business' });
      bs.innerHTML = presets.map((p) => `<option value="${esc(p.name)}">${esc(p.name)} · ${esc(p.note)}</option>`).join('');
      bs.value = state.settings.businessName;
    }
    const cs = $('#welcome-country'); if (cs) cs.value = state.app.activeCountry;
    const rcs = $('#reg-country'); if (rcs) rcs.value = state.app.activeCountry;
    const lemail = $('#login-email'); if (lemail && !lemail.value) lemail.value = state.settings.email || 'ayu@kopisenja.example';

    if (welcome.dataset.authBound === '1') return;
    welcome.dataset.authBound = '1';

    const authTheme = $('#auth-theme-toggle');
    if (authTheme) authTheme.addEventListener('click', toggleTheme);
    const authBar = $('.auth-top-bar');
    if (authBar && KM.I18n && !$('.lang-toggle', authBar)) authBar.insertAdjacentHTML('afterbegin', KM.I18n.toggleHtml());
    if (KM.I18n) { KM.I18n.bindToggle(welcome); KM.I18n.refreshToggle(); }

    // One-time initial-load entrance animation for branding + auth card (skipped when launch curtain runs)
    if (!authEntrancePlayed && !welcome.classList.contains('is-hidden') && !document.documentElement.classList.contains('is-launching')) {
      authEntrancePlayed = true;
      const reduced = document.documentElement.classList.contains('reduce-motion') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (!reduced) {
        welcome.classList.add('is-entering');
        setTimeout(() => { welcome.classList.remove('is-entering'); }, 950);
      }
    }

    const demoBtn = $('#auth-demo-enter');
    if (demoBtn) demoBtn.addEventListener('click', () => {
      const err = $('#login-error'); if (err) err.hidden = true;
      demoBtn.classList.add('is-loading');
      demoBtn.disabled = true;
      setTimeout(() => {
        demoBtn.classList.remove('is-loading');
        demoBtn.disabled = false;
        enterWorkspace();
      }, 180);
    });

    const tabLogin = $('#auth-tab-login');
    const tabReg = $('#auth-tab-register');
    if (tabLogin) tabLogin.addEventListener('click', () => setAuthMode('login'));
    if (tabReg) tabReg.addEventListener('click', () => setAuthMode('register'));

    $$('[data-pw-toggle]', welcome).forEach((btn) => {
      btn.innerHTML = KM.Icons.get('eye', 16);
      btn.addEventListener('click', () => {
        const target = $('#' + btn.getAttribute('data-pw-toggle'));
        if (!target) return;
        const show = target.type === 'password';
        target.type = show ? 'text' : 'password';
        btn.innerHTML = KM.Icons.get(show ? 'eye-off' : 'eye', 16);
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    });

    const loginForm = $('#auth-form-login');
    if (loginForm) loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('#login-error');
      const email = ($('#login-email') || {}).value || '';
      if (!email.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
        if (err) { err.textContent = 'Enter a valid email address to sign in.'; err.hidden = false; }
        return;
      }
      if (err) err.hidden = true;
      state.settings.email = email.trim();
      const submitBtn = $('#welcome-enter');
      if (submitBtn) { submitBtn.classList.add('is-loading'); submitBtn.disabled = true; }
      setTimeout(() => {
        if (submitBtn) { submitBtn.classList.remove('is-loading'); submitBtn.disabled = false; }
        enterWorkspace();
      }, 220);
    });

    const regForm = $('#auth-form-register');
    if (regForm) regForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('#reg-error');
      const name = (($('#reg-name') || {}).value || '').trim();
      const biz = (($('#reg-business') || {}).value || '').trim();
      const email = (($('#reg-email') || {}).value || '').trim();
      const pw = (($('#reg-password') || {}).value || '');
      if (!name) { if (err) { err.textContent = 'Please enter your full name.'; err.hidden = false; } return; }
      if (!biz) { if (err) { err.textContent = 'Please enter your business name.'; err.hidden = false; } return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { if (err) { err.textContent = 'Enter a valid email address.'; err.hidden = false; } return; }
      if (pw.length < 6) { if (err) { err.textContent = 'Password must be at least 6 characters.'; err.hidden = false; } return; }
      if (err) err.hidden = true;
      state.settings.ownerName = name;
      state.settings.businessName = biz;
      state.settings.email = email;
      const rc = $('#reg-country');
      if (rc && KM.COUNTRIES[rc.value]) state.app.activeCountry = rc.value;
      const submitBtn = $('#auth-register-submit');
      if (submitBtn) { submitBtn.classList.add('is-loading'); submitBtn.disabled = true; }
      setTimeout(() => {
        if (submitBtn) { submitBtn.classList.remove('is-loading'); submitBtn.disabled = false; }
        enterWorkspace(true);
      }, 220);
    });
  }

  function enterWorkspace(fromRegister) {
    if (!fromRegister) {
      const bs = $('#welcome-business'); const cs = $('#welcome-country');
      if (bs && bs.value) state.settings.businessName = bs.value;
      if (cs && KM.COUNTRIES[cs.value]) state.app.activeCountry = cs.value;
    }
    state.app.entered = true;
    state.app.activeView = 'dashboard';
    KM.Storage.save(state);
    disposeHero();
    const welcome = $('#welcome-screen'); const app = $('#app');
    if (welcome) welcome.classList.add('is-hidden');
    if (app) app.classList.remove('is-hidden');
    document.body.classList.add('in-app');
    dropdownOpen = null; closeDrawer(); closeMoreSheet(true);
    KM.UI.clearToasts();
    refreshChrome();
    renderView({ keepScroll: false });
    const c = KM.getCountry(state.app.activeCountry);
    KM.UI.toast(`${state.settings.businessName} · ${c.name} workspace (${c.currency}). Sample books are ready to explore — you can reset them any time.`, { type: 'info', title: 'Workspace ready' });
  }

  function signOut() {
    if (currentCleanup) { try { currentCleanup(); } catch (_) { /* ignore */ } currentCleanup = null; }
    KM.UI.closeModal(true);
    dropdownOpen = null; closeDrawer(); closeMoreSheet(true);
    KM.UI.clearToasts();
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
    dropdownOpen = null; closeDrawer(); closeMoreSheet(true);
    const welcome = $('#welcome-screen'); const app = $('#app');
    if (welcome) welcome.classList.add('is-hidden');
    if (app) app.classList.remove('is-hidden');
    document.body.classList.add('in-app'); document.body.classList.remove('drawer-open');
    refreshChrome();
    renderView({ keepScroll: false });
    KM.UI.toast('Sample data restored — Indonesia workspace, default settings, and all invoices and pending items reset.', { type: 'success', title: 'Sample data restored' });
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
          <span class="demo-tag local-tag"><span>LOCAL</span>On this device</span>
          <p>Your books stay in this browser. Smart Draft reads notes and receipt text when online — nothing is saved until you confirm.</p>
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
      <div class="topbar-title">
        <span class="topbar-eyebrow">${esc(state.settings.businessName)} · ${esc(c.name)} workspace</span>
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
            <div class="dp-head"><span class="dp-kicker">Country workspace</span><span class="dp-note">Each workspace keeps its own currency</span></div>
            <div class="dp-list">${countryItems}</div>
            <div class="dp-foot">${KM.Icons.get('info', 13)} Figures are never converted or mixed between countries.</div>
          </div>` : ''}
        </div>
        ${KM.I18n ? KM.I18n.toggleHtml() : ''}
        <button type="button" class="icon-btn topbar-icon theme-toggle" id="topbar-theme-toggle" aria-label="Toggle dark mode" title="Toggle theme">${KM.Icons.get(getTheme() === 'dark' ? 'sun' : 'moon', 18)}</button>
        <div class="dropdown dropdown-notif ${dropdownOpen === 'notifications' ? 'is-open' : ''}">
          <button type="button" class="icon-btn topbar-icon" data-dropdown-toggle="notifications" aria-haspopup="menu" aria-expanded="${dropdownOpen === 'notifications'}" aria-label="Notifications${notifCount ? `, ${notifCount} unread` : ', none unread'}" data-focus="toggle-notifications">
            ${KM.Icons.get('bell', 19)}${notifCount ? `<span class="icon-badge">${notifCount > 9 ? '9+' : notifCount}</span>` : ''}
          </button>
          ${dropdownOpen === 'notifications' ? `<div class="dropdown-panel notif-panel" role="menu" aria-label="Notifications">
            <div class="dp-head"><strong>Notifications</strong>${unread.length ? `<button type="button" class="link-btn" data-mark-all-read data-focus="mark-all">Mark all read</button>` : '<span class="dp-head-note">All caught up</span>'}</div>
            <div class="notif-list">${notifItems}</div>
            <div class="dp-foot">${KM.Icons.get('info', 13)} Derived live from pending entries, invoices and date checks.</div>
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
              <div><strong>${esc(state.settings.ownerName)}</strong><small>${esc(state.settings.email)}</small><em>Owner · ${esc(c.name)} workspace</em></div>
            </div>
            <div class="dp-divider"></div>
            <button type="button" class="dropdown-item" data-profile-action="accountant" role="menuitem" data-focus="profile-accountant">${KM.Icons.get('users', 17)}<span>Accountant portal</span><em class="di-tag">View only</em></button>
            <button type="button" class="dropdown-item" data-profile-action="settings" role="menuitem" data-focus="profile-settings">${KM.Icons.get('settings', 17)}<span>Settings</span></button>
            <div class="dp-divider"></div>
            <button type="button" class="dropdown-item" data-profile-action="signout" role="menuitem" data-focus="profile-signout">${KM.Icons.get('logout', 17)}<span>Return to welcome</span></button>
            <button type="button" class="dropdown-item danger" data-profile-action="reset" role="menuitem" data-focus="profile-reset">${KM.Icons.get('refresh', 17)}<span>Reset sample data</span></button>
          </div>` : ''}
        </div>
      </div>`;

    /* Bind topbar controls */
    if (KM.I18n) KM.I18n.bindToggle(el);
    const topTheme = $('#topbar-theme-toggle');
    if (topTheme) topTheme.addEventListener('click', toggleTheme);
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
        title: 'Reset all data?', tone: 'danger', icon: 'refresh', confirmLabel: 'Reset data', cancelLabel: 'Keep my data',
        message: `<p>This restores the original sample books for all three countries: transactions, invoices, settings, illustrative tax rules, cash-health thresholds and accountant access.</p><p class="confirm-warn">${KM.Icons.get('alert-triangle', 15)} Every transaction, invoice, setting change and pending item you created in this browser will be permanently removed.</p>`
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
    const viewTitle = (VIEW_META[viewId] || {}).title || 'Dashboard';
    document.title = `${KM.I18n ? KM.I18n.t(viewTitle) : viewTitle} · KasMate`;
    if (KM.I18n) KM.I18n.apply(root);
    window.scrollTo(0, opts.keepScroll ? keepY : 0);
  }

  function refreshChrome() {
    renderSidebar();
    renderTopbar();
    renderMobileNav();
    if (moreSheetOpen) renderMoreSheet();
    if (KM.I18n) { KM.I18n.refreshToggle(); KM.I18n.apply(document.body); }
  }

  function onLanguageChange() {
    if (KM.I18n) KM.I18n.restoreEnglish();
    const inApp = state && state.app && state.app.entered;
    if (inApp) {
      refreshChrome();
      renderView({ keepScroll: true });
      document.title = `${KM.I18n.t((VIEW_META[state.app.activeView] || {}).title || 'Dashboard')} · KasMate`;
    } else {
      if (KM.I18n) KM.I18n.refreshToggle();
      initWelcome();
    }
    if (KM.I18n && KM.I18n.getLang() === 'id') {
      KM.I18n.startObserver();
      KM.I18n.apply(document.body);
      KM.I18n.refreshToggle();
    }
  }

  function navigate(view, opts) {
    opts = opts || {};
    if (!KM.Views[view]) view = 'dashboard';
    closeDrawer();
    if (moreSheetOpen) closeMoreSheet(true);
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
    KM.UI.toast(`Now viewing the ${c.name} workspace · ${c.currency}. Each country keeps separate records in its own currency — nothing is converted or mixed.`, { type: 'info', title: 'Country workspace switched' });
  }

  function refreshView(opts) {
    opts = opts || {};
    if (opts.animate === false) dropdownOpen = null;
    renderView({ keepScroll: true });
  }

  function openReviewModal(id, opts) {
    if (KM.Views.cashbook && KM.Views.cashbook.openReviewModal) KM.Views.cashbook.openReviewModal(id, Object.assign({ refresh: true }, opts || {}));
  }

  /* ------------------------------ Mobile navigation -------------------------- */
  function renderMobileNav() {
    const el = $('#mobile-nav'); if (!el) return;
    const active = state.app.activeView;
    const country = state.app.activeCountry;
    const pending = KM.Transactions.getPending(state, country).length;
    const overdue = KM.invoiceStats(state, country).overdueCount;
    const moreActive = MORE_IDS.includes(active);
    const moreBadge = overdue > 0 ? `<span class="mnav-dot mnav-dot-rose" aria-hidden="true"></span>` : '';
    const entryBadge = pending > 0 ? `<span class="mnav-count" aria-label="${pending} pending">${pending > 9 ? '9+' : pending}</span>` : '';
    el.innerHTML = `
      <div class="mobile-nav-inner">
        <button type="button" class="mnav-item ${active === 'dashboard' ? 'is-active' : ''}" data-mnav="dashboard" ${active === 'dashboard' ? 'aria-current="page"' : ''}>
          <span class="mnav-ico">${KM.Icons.get('dashboard', 21)}</span><span class="mnav-label">Home</span>
        </button>
        <button type="button" class="mnav-item mnav-entry ${active === 'smart-entry' ? 'is-active' : ''}" data-mnav="smart-entry" ${active === 'smart-entry' ? 'aria-current="page"' : ''}>
          <span class="mnav-entry-orb">${KM.Icons.get('sparkles', 22)}${entryBadge}</span><span class="mnav-label">Record</span>
        </button>
        <button type="button" class="mnav-item ${active === 'cashbook' ? 'is-active' : ''}" data-mnav="cashbook" ${active === 'cashbook' ? 'aria-current="page"' : ''}>
          <span class="mnav-ico">${KM.Icons.get('book', 21)}</span><span class="mnav-label">Cashbook</span>
        </button>
        <button type="button" class="mnav-item ${moreActive || moreSheetOpen ? 'is-active' : ''}" data-mnav="more" aria-haspopup="dialog" aria-expanded="${moreSheetOpen}" aria-controls="more-sheet">
          <span class="mnav-ico">${KM.Icons.get('grid', 21)}${moreBadge}</span><span class="mnav-label">More</span>
        </button>
      </div>`;
    el.querySelectorAll('[data-mnav]').forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-mnav');
      if (id === 'more') { openMoreSheet(); return; }
      navigate(id);
    }));
  }

  function renderMoreSheet() {
    const root = $('#more-sheet-root'); if (!root) return;
    if (!moreSheetOpen) { root.innerHTML = ''; return; }
    const active = state.app.activeView;
    const c = KM.getCountry(state.app.activeCountry);
    const items = MORE_IDS.map((id) => {
      const m = VIEW_META[id];
      const isActive = active === id;
      return `<button type="button" class="more-item ${isActive ? 'is-active' : ''}" data-more-nav="${id}" ${isActive ? 'aria-current="page"' : ''}>
        <span class="more-ico">${KM.Icons.get(m.icon, 20)}</span>
        <span class="more-copy"><strong>${esc(m.title)}</strong><small>${esc(MORE_DESC[id])}</small></span>
        <span class="more-chev">${isActive ? KM.Icons.get('check', 17) : KM.Icons.get('chevron-right', 17)}</span>
      </button>`;
    }).join('');
    root.innerHTML = `
      <div class="more-sheet-backdrop" data-more-close></div>
      <section id="more-sheet" class="more-sheet" role="dialog" aria-modal="true" aria-labelledby="more-sheet-title" tabindex="-1">
        <div class="more-grab-zone" data-more-drag aria-hidden="true"><span class="more-grab"></span></div>
        <div class="more-head" data-more-drag>
          <div><span class="more-kicker">${esc(state.settings.businessName)} · ${esc(c.currency)}</span><h2 id="more-sheet-title">More</h2></div>
          <button type="button" class="icon-btn more-close" data-more-close aria-label="Close menu">${KM.Icons.get('x', 18)}</button>
        </div>
        <div class="more-list">${items}</div>
        <div class="more-foot">${KM.Icons.get('lock', 13)}<span>Stored on this device. Country workspace: ${esc(c.name)} (${esc(c.currency)}).</span></div>
      </section>`;
    root.querySelectorAll('[data-more-close]').forEach((n) => n.addEventListener('click', () => closeMoreSheet()));
    root.querySelectorAll('[data-more-nav]').forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-more-nav');
      closeMoreSheet(true);
      navigate(id);
    }));
    bindMoreSheetDrag($('#more-sheet'));
  }

  function bindMoreSheetDrag(sheet) {
    if (!sheet) return;
    let startY = 0;
    let currentY = 0;
    let startTime = 0;
    let dragging = false;
    let fromHandle = false;

    const onStart = (e) => {
      if (moreSheetClosing || !moreSheetOpen) return;
      if (e.touches && e.touches.length !== 1) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target && target.closest('.more-close')) return;
      fromHandle = Boolean(target && target.closest('[data-more-drag]'));
      if (!fromHandle && sheet.scrollTop > 0) return;
      startY = e.touches ? e.touches[0].clientY : e.clientY;
      currentY = 0;
      startTime = Date.now();
      dragging = true;
    };

    const onMove = (e) => {
      if (!dragging) return;
      const y = e.touches ? e.touches[0].clientY : e.clientY;
      const dy = y - startY;
      if (dy <= 0) {
        currentY = 0;
        sheet.style.transform = '';
        sheet.classList.remove('is-dragging');
        if (!fromHandle) dragging = false;
        return;
      }
      if (!fromHandle && sheet.scrollTop > 0) { dragging = false; return; }
      currentY = dy;
      sheet.classList.add('is-dragging');
      sheet.style.transform = `translateY(${dy}px)`;
      const backdrop = $('#more-sheet-root .more-sheet-backdrop');
      if (backdrop) backdrop.style.opacity = String(Math.max(0.2, 1 - dy / 360));
      if (e.cancelable) e.preventDefault();
    };

    const onEnd = () => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('is-dragging');
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = currentY / elapsed;
      const shouldClose = currentY >= 92 || (currentY >= 42 && velocity >= 0.48);
      const backdrop = $('#more-sheet-root .more-sheet-backdrop');
      if (shouldClose) {
        closeMoreSheet();
      } else {
        sheet.style.transform = '';
        if (backdrop) backdrop.style.opacity = '';
      }
      currentY = 0;
    };

    sheet.addEventListener('touchstart', onStart, { passive: true });
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd, { passive: true });
    sheet.addEventListener('touchcancel', onEnd, { passive: true });
  }

  function openMoreSheet() {
    if (moreSheetOpen) return;
    if (moreSheetCloseTimer) { clearTimeout(moreSheetCloseTimer); moreSheetCloseTimer = null; }
    moreSheetClosing = false;
    moreSheetPrevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    moreSheetOpen = true;
    closeDropdown();
    try {
      if (window.history && typeof window.history.pushState === 'function') {
        window.history.pushState({ kmMoreSheet: true }, '');
        moreSheetHistoryPushed = true;
      }
    } catch (_) { moreSheetHistoryPushed = false; }
    renderMoreSheet();
    renderMobileNav();
    document.body.classList.add('sheet-open');
    const sheet = $('#more-sheet');
    if (sheet) { try { sheet.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
  }

  function closeMoreSheet(immediate, fromPopState) {
    if (moreSheetCloseTimer) { clearTimeout(moreSheetCloseTimer); moreSheetCloseTimer = null; }
    const wasOpen = moreSheetOpen;
    if (!wasOpen && !moreSheetClosing) {
      document.body.classList.remove('sheet-open');
      return;
    }
    const shouldPopHistory = moreSheetHistoryPushed && !fromPopState;
    moreSheetHistoryPushed = false;
    moreSheetOpen = false;
    document.body.classList.remove('sheet-open');

    const finish = () => {
      moreSheetClosing = false;
      renderMoreSheet();
      if (!immediate) {
        renderMobileNav();
        if (wasOpen) {
          const target = (moreSheetPrevFocus && document.contains(moreSheetPrevFocus))
            ? moreSheetPrevFocus
            : $('#mobile-nav [data-mnav="more"]');
          if (target) { try { target.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
        }
      }
      moreSheetPrevFocus = null;
    };

    if (shouldPopHistory) {
      try {
        if (window.history && window.history.state && window.history.state.kmMoreSheet) {
          window.history.back();
        }
      } catch (_) { /* ignore */ }
    }

    const sheet = $('#more-sheet');
    const reduced = document.documentElement.classList.contains('reduce-motion') ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (immediate || !sheet || reduced) {
      finish();
      return;
    }
    moreSheetClosing = true;
    sheet.classList.add('is-closing');
    const backdrop = $('#more-sheet-root .more-sheet-backdrop');
    if (backdrop) backdrop.classList.add('is-closing');
    renderMobileNav();
    moreSheetCloseTimer = setTimeout(() => {
      moreSheetCloseTimer = null;
      finish();
    }, 200);
  }

  /* -------------------------------- Global init ------------------------------ */
  function bindGlobal() {
    const overlay = $('#sidebar-overlay');
    if (overlay) overlay.addEventListener('click', closeDrawer);

    window.addEventListener('popstate', () => {
      if (moreSheetOpen) closeMoreSheet(false, true);
    });

    document.addEventListener('click', (e) => {
      if (!dropdownOpen) return;
      if (!(e.target instanceof Element)) { closeDropdown(); return; }
      const inside = e.target.closest('.dropdown') || e.target.closest('[data-modal-close]');
      if (!inside) { dropdownOpen = null; renderTopbar(); }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && moreSheetOpen) {
        const sheet = $('#more-sheet'); if (!sheet) return;
        const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', sheet)
          .filter((n) => !n.disabled && n.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0]; const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        return;
      }
      if (e.key !== 'Escape') return;
      if (moreSheetOpen) { closeMoreSheet(); return; }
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

    /* Hide the bottom navigation while an on-screen keyboard is open so it
       never crowds or covers the field being typed in. */
    const isEditable = (node) => {
      if (!(node instanceof Element)) return false;
      if (node.isContentEditable) return true;
      const tag = node.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };
    const updateKeyboardState = () => {
      if (window.innerWidth > 767) { document.body.classList.remove('kb-open'); return; }
      const vv = window.visualViewport;
      const shrunk = vv ? (window.innerHeight - vv.height > 150) : false;
      const editing = isEditable(document.activeElement);
      document.body.classList.toggle('kb-open', shrunk || editing);
    };
    if (window.visualViewport) window.visualViewport.addEventListener('resize', updateKeyboardState);
    window.addEventListener('resize', updateKeyboardState);
    document.addEventListener('focusin', updateKeyboardState);
    document.addEventListener('focusout', () => { setTimeout(updateKeyboardState, 60); });
    updateKeyboardState();

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1024) closeDrawer();
      if (moreSheetOpen && window.innerWidth > 767) closeMoreSheet(true);
    });

    window.addEventListener('pagehide', () => {
      if (currentCleanup) { try { currentCleanup(); } catch (_) { /* ignore */ } }
      disposeHero();
    });
  }

  let launchCurtainPlayed = false;
  function runLaunchCurtain() {
    const curtain = $('#launch-curtain');
    if (launchCurtainPlayed) {
      if (curtain) curtain.remove();
      document.documentElement.classList.remove('is-launching', 'is-revealing');
      return;
    }
    launchCurtainPlayed = true;
    const reduced = document.documentElement.classList.contains('reduce-motion') ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!curtain || reduced) {
      if (curtain) curtain.remove();
      document.documentElement.classList.remove('is-launching', 'is-revealing');
      return;
    }
    // Branding reveal (~660ms) + brief hold (~400ms) -> slide curtain up (~700ms)
    setTimeout(() => {
      document.documentElement.classList.add('is-revealing');
      curtain.classList.add('is-lifting');
      authEntrancePlayed = true;
    }, 1060);
    // Clean up DOM and classes after full sequence (~1.9s total)
    setTimeout(() => {
      curtain.remove();
      document.documentElement.classList.remove('is-launching', 'is-revealing');
    }, 1900);
  }

  function init() {
    state = KM.state = KM.Storage.load();
    const app = $('#app'); const welcome = $('#welcome-screen');
    if (KM.I18n) document.documentElement.lang = KM.I18n.getLang() === 'id' ? 'id' : 'en';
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
    runLaunchCurtain();
  }

  KM.App = {
    navigate, refresh: () => { refreshChrome(); renderView({ keepScroll: true }); }, refreshView, refreshChrome, setCountry,
    toast: (msg, opts) => KM.UI.toast(msg, opts), openReviewModal,
    openTransactionDetail: (id, opts) => KM.Views.cashbook.openDetailModal(id, opts),
    signOut, resetDemo, getState: () => state, closeDropdown, openMoreSheet, closeMoreSheet, onLanguageChange
  };

  init();
})();
