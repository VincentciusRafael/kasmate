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
    /** Selective reveal for below-the-fold content. Never hides content permanently. */
    observeReveals(root) {
      const els = (root || document).querySelectorAll('.reveal-scroll:not(.is-visible)');
      if (!els.length) return;
      if (mq.matches || !('IntersectionObserver' in window)) {
        els.forEach((el) => el.classList.add('is-visible'));
        return;
      }
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
      els.forEach((el) => io.observe(el));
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
})();
