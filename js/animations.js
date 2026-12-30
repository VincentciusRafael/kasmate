/* KasMate — centralized motion system (purposeful, subtle, reduced-motion aware) */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {} };

  const Motion = {
    config: {
      fast: 150,
      normal: 220,
      slow: 420,
      count: 600,
      easing: {
        standard: 'cubic-bezier(0.22, 1, 0.36, 1)',
        smooth: 'cubic-bezier(0.4, 0, 0.2, 1)'
      }
    },
    reduced: mq.matches,
    _listeners: [],
    onChange(fn) { this._listeners.push(fn); },
    isReduced() { return Boolean(mq.matches); },
    duration(ms) { return mq.matches ? 0 : ms; },
    easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); },
    fmt(value, opts) {
      opts = opts || {};
      const country = opts.country || 'ID';
      if (opts.compact) return KM.Format.moneyCompact(value, country);
      return KM.Format.money(value, country, { decimals: opts.decimals, sign: opts.sign, abs: opts.abs });
    },
    /**
     * Controlled count-up for financial figures.
     * Skips animation when the target has not changed; always ends on the exact value.
     */
    countTo(el, value, opts) {
      if (!el) return;
      opts = opts || {};
      const target = Number(value) || 0;
      const previous = el.dataset.motionValue === undefined ? (opts.from !== undefined ? Number(opts.from) : 0) : Number(el.dataset.motionValue);
      const fmtOpts = Object.assign({}, opts);
      const key = `${target}|${opts.country}|${opts.compact ? 1 : 0}|${opts.sign ? 1 : 0}|${opts.abs ? 1 : 0}`;
      if (el.dataset.motionKey === key && el.dataset.motionValue !== undefined) return;
      const finalText = Motion.fmt(target, fmtOpts);
      el.dataset.motionValue = String(target);
      el.dataset.motionKey = key;
      if (el._motionRaf) cancelAnimationFrame(el._motionRaf);
      if (mq.matches || opts.animate === false || target === previous || opts.from === undefined && previous === 0 && target === 0) {
        el.textContent = finalText;
        el.dataset.motionDone = '1';
        return;
      }
      const duration = opts.duration || Motion.config.count;
      const start = performance.now();
      el.dataset.motionDone = '0';
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const v = previous + (target - previous) * Motion.easeOutCubic(t);
        if (t >= 1) {
          el.textContent = finalText;
          el.dataset.motionDone = '1';
          el._motionRaf = null;
        } else {
          el.textContent = Motion.fmt(v, fmtOpts);
          el._motionRaf = requestAnimationFrame(step);
        }
      };
      el._motionRaf = requestAnimationFrame(step);
    },
    /** Mark elements for a short staggered entrance; the CSS handles visibility if JS fails. */
    enterView(root) {
      if (!root) return;
      const items = root.querySelectorAll('.enter-up');
      items.forEach((el, i) => {
        el.style.setProperty('--enter-i', String(Math.min(i, 10)));
        el.classList.remove('is-entered');
      });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          root.classList.add('view-ready');
          items.forEach((el) => el.classList.add('is-entered'));
        });
      });
    },
    /**
     * Selective reveal for below-the-fold content. Uses one shared
     * IntersectionObserver, fades + rises with a subtle sibling stagger, never
     * replays, and reveals immediately when reduced motion is requested.
     * Without JS the `.view-ready` class is never added, so content stays visible.
     */
    observeReveals(root) {
      const scope = root || document;
      const els = Array.from(scope.querySelectorAll('.reveal-scroll:not(.is-visible)')).filter((el) => el.dataset.revealBound !== '1');
      if (!els.length) return;
      const revealAll = () => els.forEach((el) => { el.dataset.revealBound = '1'; el.classList.add('is-visible'); });
      if (mq.matches || !('IntersectionObserver' in window)) { revealAll(); return; }
      if (!this._revealIO) {
        this._revealIO = new IntersectionObserver((entries, io) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          });
        }, { threshold: 0.06, rootMargin: '0px 0px -5% 0px' });
      }
      const io = this._revealIO;
      els.forEach((el) => {
        el.dataset.revealBound = '1';
        const parent = el.parentElement;
        if (parent) {
          const group = Array.from(parent.children).filter((c) => c.classList && c.classList.contains('reveal-scroll'));
          const idx = group.indexOf(el);
          if (idx >= 0) el.style.setProperty('--reveal-i', String(Math.min(idx, 5)));
        }
        io.observe(el);
      });
    },
    /**
     * Cursor spotlight for selected cards. Uses one delegated pointer listener
     * and rAF throttling, injects a CSS-variable driven layer inside the card,
     * and stays completely static on touch devices or with reduced motion.
     */
    initSpotlight() {
      if (this._spotlightBound) return;
      this._spotlightBound = true;
      const fine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };
      if (!fine.matches || !window.PointerEvent) return;
      const ensureLayer = (card) => {
        for (let i = 0; i < card.children.length; i++) {
          if (card.children[i].classList && card.children[i].classList.contains('spot-layer')) return card.children[i];
        }
        const layer = document.createElement('span');
        layer.className = 'spot-layer';
        layer.setAttribute('aria-hidden', 'true');
        card.insertBefore(layer, card.firstChild);
        return layer;
      };
      const apply = this.rafThrottle((card, x, y) => {
        if (!card || !card.isConnected || mq.matches) return;
        const layer = ensureLayer(card);
        const r = card.getBoundingClientRect();
        layer.style.setProperty('--sx', (x - r.left).toFixed(1) + 'px');
        layer.style.setProperty('--sy', (y - r.top).toFixed(1) + 'px');
        card.style.setProperty('--spot-o', '1');
      });
      document.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || mq.matches) return;
        const card = e.target instanceof Element ? e.target.closest('[data-spotlight]') : null;
        if (!card) return;
        apply(card, e.clientX, e.clientY);
      }, { passive: true });
      const clear = (e) => {
        if (e.pointerType === 'touch') return;
        const card = e.target instanceof Element ? e.target.closest('[data-spotlight]') : null;
        if (!card) return;
        if (e.type === 'pointerout' && e.relatedTarget instanceof Node && card.contains(e.relatedTarget)) return;
        card.style.setProperty('--spot-o', '0');
      };
      document.addEventListener('pointerout', clear, { passive: true });
      document.addEventListener('pointercancel', clear, { passive: true });
    },
    rafThrottle(fn) {
      let queued = false; let lastArgs;
      return function (...args) {
        lastArgs = args;
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; fn.apply(this, lastArgs); });
      };
    }
  };

  if (mq.addEventListener) {
    mq.addEventListener('change', () => {
      Motion.reduced = mq.matches;
      document.documentElement.classList.toggle('reduce-motion', mq.matches);
      Motion._listeners.forEach((fn) => { try { fn(mq.matches); } catch (_) { /* ignore */ } });
    });
  }
  document.documentElement.classList.toggle('reduce-motion', mq.matches);
  KM.Motion = Motion;
  Motion.initSpotlight();
})();
