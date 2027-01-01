/* KasMate — shared UI primitives: toasts, accessible modals, flags, badges */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  const esc = (s) => String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const TONE_BY_TYPE = {
    income: 'emerald', expense: 'slate', owner_deposit: 'blue', owner_withdrawal: 'violet',
    debt_payment: 'amber', refund: 'rose', other: 'slate'
  };
  const TONE_BY_STATUS = { safe: 'emerald', caution: 'amber', critical: 'rose', paid: 'emerald', unpaid: 'amber', overdue: 'rose' };

  function flag(code, cls) {
    if (code === 'ID') return `<span class="flag flag-id ${cls || ''}" aria-hidden="true"><i></i><i></i></span>`;
    if (code === 'IN') return `<span class="flag flag-in ${cls || ''}" aria-hidden="true"><i></i><i></i><i></i><b></b></span>`;
    if (code === 'US') return `<span class="flag flag-us ${cls || ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></span>`;
    return `<span class="flag ${cls || ''}" aria-hidden="true"></span>`;
  }

  const UI = {
    esc,
    icon(name, size, cls) { return KM.Icons.get(name, size || 20, cls); },
    flag,
    typeTone(type) { return TONE_BY_TYPE[type] || 'slate'; },
    statusTone(status) { return TONE_BY_STATUS[status] || 'slate'; },
    typeLabel(type) { return (KM.TRANSACTION_TYPES[type] && KM.TRANSACTION_TYPES[type].label) || 'Other'; },
    typeIcon(type) { return (KM.TRANSACTION_TYPES[type] && KM.TRANSACTION_TYPES[type].icon) || 'layers'; },
    paymentLabel(pm) { return (KM.PAYMENT_METHODS[pm] && KM.PAYMENT_METHODS[pm].label) || pm || '—'; },
    paymentIcon(pm) { return (KM.PAYMENT_METHODS[pm] && KM.PAYMENT_METHODS[pm].icon) || 'wallet'; },

    /* --------------------------------- Toasts -------------------------------- */
    toast(message, opts) {
      opts = opts || {};
      const type = opts.type || 'success';
      const root = document.getElementById('toast-root');
      if (!root) return;
      const icons = { success: 'check-circle', error: 'alert-circle', warning: 'alert-triangle', info: 'info' };
      const el = document.createElement('div');
      el.className = `toast toast-${type}`;
      el.setAttribute('role', type === 'error' ? 'alert' : 'status');
      el.innerHTML = `<span class="toast-ico">${KM.Icons.get(icons[type] || 'info', 18)}</span>
        <div class="toast-copy"><strong>${esc(opts.title || (type === 'success' ? 'Done' : type === 'error' ? 'Something went wrong' : type === 'warning' ? 'Please check' : 'Note'))}</strong><span>${esc(message)}</span></div>
        <button type="button" class="toast-close" aria-label="Dismiss notification">${KM.Icons.get('x', 14)}</button>`;
      root.appendChild(el);
      while (root.children.length > 4) root.removeChild(root.firstElementChild);
      const remove = () => {
        if (!el.isConnected) return;
        el.classList.add('is-leaving');
        setTimeout(() => el.remove(), 180);
      };
      el.querySelector('.toast-close').addEventListener('click', remove);
      const life = opts.duration || (type === 'error' ? 5200 : 3800);
      const timer = setTimeout(remove, life);
      el.addEventListener('mouseenter', () => clearTimeout(timer), { once: true });
      requestAnimationFrame(() => el.classList.add('is-visible'));
    },
    clearToasts() {
      const root = document.getElementById('toast-root');
      if (root) root.innerHTML = '';
    },

    /* --------------------------------- Modals -------------------------------- */
    _modal: null,
    openModal(opts) {
      opts = opts || {};
      this.closeModal(true);
      const root = document.getElementById('modal-root');
      const prevFocus = document.activeElement;
      const size = opts.size || 'md';
      const titleId = 'modal-title';
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal-panel modal-${size} ${opts.className || ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
          <header class="modal-head">
            <div class="modal-head-copy">
              ${opts.eyebrow ? `<span class="modal-eyebrow">${esc(opts.eyebrow)}</span>` : ''}
              <div class="modal-title-row">
                ${opts.icon ? `<span class="modal-ico tone-${opts.iconTone || 'navy'}">${KM.Icons.get(opts.icon, 19)}</span>` : ''}
                <h2 id="${titleId}">${esc(opts.title || '')}</h2>
              </div>
              ${opts.subtitle ? `<p class="modal-sub">${opts.subtitle}</p>` : ''}
            </div>
            <button type="button" class="icon-btn modal-close" data-modal-close aria-label="Close dialog">${KM.Icons.get('x', 19)}</button>
          </header>
          <div class="modal-body">${opts.body || ''}</div>
          ${opts.footer ? `<footer class="modal-foot">${opts.footer}</footer>` : ''}
        </div>`;
      root.appendChild(backdrop);
      document.body.classList.add('modal-open');
      let closed = false;
      const api = {
        el: backdrop, panel: backdrop.querySelector('.modal-panel'), close: (silent) => this.closeModal(silent, api),
        setBody(html) { backdrop.querySelector('.modal-body').innerHTML = html; },
        setFooter(html) { const f = backdrop.querySelector('.modal-foot'); if (f) f.innerHTML = html; }
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); api.close(); return; }
        if (e.key === 'Tab') {
          const focusables = Array.from(api.panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((el) => !el.disabled && el.offsetParent !== null);
          if (!focusables.length) return;
          const first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      };
      backdrop.addEventListener('mousedown', (e) => {
        if (e.target === backdrop && opts.closeOnBackdrop !== false) api.close();
      });
      backdrop.querySelectorAll('[data-modal-close]').forEach((btn) => btn.addEventListener('click', () => api.close()));
      document.addEventListener('keydown', onKey);
      this._modal = { api, backdrop, onKey, prevFocus, opts };
      requestAnimationFrame(() => {
        backdrop.classList.add('is-open');
        const auto = api.panel.querySelector('[data-autofocus]') || api.panel.querySelector('.modal-close');
        if (auto) { try { auto.focus({ preventScroll: true }); } catch (_) { auto.focus(); } }
      });
      if (typeof opts.onMount === 'function') opts.onMount(api.panel, api);
      return api;
    },
    closeModal(silent, targetApi) {
      const cur = this._modal;
      if (!cur) return;
      if (targetApi && targetApi !== cur.api) return;
      this._modal = null;
      document.removeEventListener('keydown', cur.onKey);
      const { backdrop } = cur;
      backdrop.classList.remove('is-open');
      backdrop.classList.add('is-closing');
      const done = () => {
        backdrop.remove();
        if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('modal-open');
        if (cur.prevFocus && document.contains(cur.prevFocus)) { try { cur.prevFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
        if (typeof cur.opts.onClose === 'function') cur.opts.onClose();
      };
      if (silent || (KM.Motion && KM.Motion.isReduced())) done(); else setTimeout(done, 150);
    },
    confirm(opts) {
      opts = opts || {};
      return new Promise((resolve) => {
        let answered = false;
        const finish = (v) => { if (answered) return; answered = true; resolve(v); };
        const tone = opts.tone || 'primary';
        KM.UI.openModal({
          title: opts.title || 'Are you sure?',
          subtitle: opts.subtitle || '',
          icon: opts.icon || (tone === 'danger' ? 'alert-triangle' : 'info'),
          iconTone: tone === 'danger' ? 'rose' : 'navy',
          size: 'sm',
          body: `<div class="confirm-copy">${opts.message || ''}</div>`,
          footer: `<button type="button" class="btn btn-ghost" data-confirm-cancel>${esc(opts.cancelLabel || 'Cancel')}</button>
                   <button type="button" class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" data-confirm-ok data-autofocus>${esc(opts.confirmLabel || 'Confirm')}</button>`,
          onMount(panel, api) {
            panel.querySelector('[data-confirm-cancel]').addEventListener('click', () => { finish(false); api.close(); });
            panel.querySelector('[data-confirm-ok]').addEventListener('click', () => { finish(true); api.close(); });
          },
          onClose() { finish(false); }
        });
      });
    },

    /* ------------------------------ Small partials --------------------------- */
    countryLabel(code) { const c = KM.getCountry(code); return `${flag(code)}<span>${esc(c.name)}</span>`; },
    txStatusBadge(tx) {
      if (tx.status === 'pending') return `<span class="badge badge-amber"><span class="badge-dot"></span>Needs review</span>`;
      return `<span class="badge badge-emerald"><span class="badge-dot"></span>Confirmed</span>`;
    },
    taxBadge(tx) {
      if (tx.type === 'income' || tx.type === 'refund') {
        return tx.taxable ? `<span class="badge badge-emerald-soft">Taxable</span>` : `<span class="badge badge-slate">Non-taxable</span>`;
      }
      return `<span class="badge badge-slate">Outside tax base</span>`;
    },
    invoiceBadge(inv) {
      if (inv.status === 'paid') return `<span class="badge badge-emerald"><span class="badge-dot"></span>Paid</span>`;
      if (KM.isOverdue(inv)) return `<span class="badge badge-rose"><span class="badge-dot"></span>Overdue</span>`;
      return `<span class="badge badge-amber"><span class="badge-dot"></span>Unpaid</span>`;
    },
    emptyState(icon, title, text, actionHtml) {
      return `<div class="empty-state"><span class="empty-ico">${KM.Icons.get(icon, 24)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHtml || ''}</div>`;
    },
    pageHead(opts) {
      const actions = opts.actions ? `<div class="page-actions">${opts.actions}</div>` : '';
      return `<header class="page-head enter-up">
        <div class="page-head-copy">
          ${opts.eyebrow ? `<div class="page-eyebrow">${opts.eyebrow}</div>` : ''}
          <h1>${esc(opts.title)}</h1>
          ${opts.subtitle ? `<p class="page-sub">${opts.subtitle}</p>` : ''}
        </div>
        ${actions}
      </header>`;
    },
    demoBadge(label) {
      return `<span class="demo-tag"><span>ILLUSTRATIVE</span>${esc(label || 'Unverified')}</span>`;
    },
    kpiMeta(label, value, tone) {
      return `<span class="kpi-meta-item ${tone ? 'tone-' + tone : ''}">${esc(label)} <strong>${esc(value)}</strong></span>`;
    }
  };

  KM.UI = UI;
})();
