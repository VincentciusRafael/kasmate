/* KasMate — PWA glue: service worker registration, offline notice, install button. */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  const INSTALL_TEXT = 'Install app';
  const INSTALL_ARIA = 'Install KasMate on this device';
  const OFFLINE_TEXT = 'Offline — your books still work. New notes use quick built-in checks until you are back online.';
  let deferredPrompt = null;

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  function syncInstallButtons() {
    const show = Boolean(deferredPrompt) && !isStandalone();
    document.querySelectorAll('[data-pwa-install]').forEach((btn) => { btn.hidden = !show; });
  }

  function makeInstallButton(cls) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls;
    btn.setAttribute('data-pwa-install', '');
    btn.hidden = true;
    btn.innerHTML = `${KM.Icons ? KM.Icons.get('download', 16) : ''}<span class="pwa-install-label">${KM.I18n ? KM.I18n.t(INSTALL_TEXT) : INSTALL_TEXT}</span>`;
    btn.setAttribute('aria-label', INSTALL_ARIA);
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!deferredPrompt) return;
      const prompt = deferredPrompt;
      deferredPrompt = null;
      prompt.prompt();
      try { await prompt.userChoice; } catch (_) { /* ignore */ }
      syncInstallButtons();
    });
    return btn;
  }

  function ensureLandingInstallButton() {
    const bar = document.querySelector('.auth-top-bar');
    if (!bar || bar.querySelector('[data-pwa-install]')) return;
    bar.appendChild(makeInstallButton('btn btn-secondary btn-sm pwa-install-btn'));
    syncInstallButtons();
  }

  function initOfflineBar() {
    const bar = document.createElement('div');
    bar.className = 'pwa-offline-bar';
    bar.setAttribute('role', 'status');
    bar.hidden = true;
    bar.textContent = OFFLINE_TEXT;
    document.body.appendChild(bar);
    const sync = () => {
      bar.hidden = navigator.onLine !== false;
      bar.textContent = KM.I18n && KM.I18n.getLang && KM.I18n.getLang() === 'id'
        ? 'Offline — pembukuan tetap jalan. Catatan baru memakai cek cepat sampai kembali online.'
        : OFFLINE_TEXT;
    };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    window.addEventListener('kasmate:lang', sync);
    sync();
  }

  function init() {
    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => { /* offline shell unavailable; app still works */ });
      });
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      ensureLandingInstallButton();
      syncInstallButtons();
    });
    window.addEventListener('appinstalled', () => { deferredPrompt = null; syncInstallButtons(); });
    initOfflineBar();
    ensureLandingInstallButton();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  KM.PWA = { syncInstallButtons, isStandalone };
})();
