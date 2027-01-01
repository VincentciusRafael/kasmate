/* KasMate — Chart.js dashboard visualisation with a dependency-free fallback */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  const instances = new Map();

  function destroy(id) {
    if (instances.has(id)) {
      try { instances.get(id).destroy(); } catch (_) { /* ignore */ }
      instances.delete(id);
    }
  }

  function destroyAll() {
    Array.from(instances.keys()).forEach(destroy);
  }

  function buildOptions(country) {
    const reduced = KM.Motion && KM.Motion.isReduced();
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduced ? false : { duration: 620, easing: 'easeOutQuart' },
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8, right: 4, left: 0, bottom: 0 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0B1220', titleColor: '#FFFFFF', bodyColor: '#CBD5E1', footerColor: '#94A3B8',
          titleFont: { family: 'Inter', weight: '600', size: 12 }, bodyFont: { family: 'Inter', size: 12 },
          padding: 12, cornerRadius: 10, boxPadding: 5, usePointStyle: true,
          callbacks: {
            label(ctx) {
              const v = Number(ctx.parsed.y) || 0;
              return ` ${ctx.dataset.label}: ${KM.Format.money(v, country)}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false }, border: { display: false },
          ticks: { color: '#64748B', font: { family: 'Inter', size: 11, weight: '500' }, padding: 8 }
        },
        y: {
          beginAtZero: true, border: { display: false },
          grid: { color: '#EEF2F7', drawTicks: false },
          ticks: {
            color: '#94A3B8', padding: 10, maxTicksLimit: 5,
            font: { family: 'Inter', size: 11 },
            callback: (v) => KM.Format.moneyCompact(v, country)
          }
        }
      }
    };
  }

  function renderFallback(container, series, country, view) {
    if (!container) return;
    let fb = container.querySelector('.chart-fallback');
    if (!fb) {
      fb = document.createElement('div');
      fb.className = 'chart-fallback';
      container.appendChild(fb);
    }
    const max = Math.max(1, ...series.map((d) => Math.max(d.revenue, d.expenses, 0)));
    fb.innerHTML = `<div class="cf-bars" role="img" aria-label="Revenue and expenses, ${view} view">${series.map((d) => `
      <div class="cf-col" title="${d.label} · Revenue ${KM.Format.money(d.revenue, country)} · Expenses ${KM.Format.money(d.expenses, country)}">
        <div class="cf-pair">
          <span class="cf-bar cf-rev" style="height:${Math.max(3, (d.revenue / max) * 100)}%"></span>
          <span class="cf-bar cf-exp" style="height:${Math.max(3, (d.expenses / max) * 100)}%"></span>
        </div>
        <small>${d.label}</small>
      </div>`).join('')}</div>
      <p class="cf-note">Chart.js unavailable — showing a simplified chart.</p>`;
  }

  function dashboard(canvas, state, country, view) {
    if (!canvas) return;
    const id = canvas.id || 'dashboard-chart';
    const series = KM.chartSeries(state, country, view);
    destroy(id);
    const container = canvas.parentElement;
    const existingFb = container && container.querySelector('.chart-fallback');
    if (existingFb) existingFb.remove();
    canvas.style.display = '';
    if (!window.Chart) {
      canvas.style.display = 'none';
      renderFallback(container, series, country, view);
      return { series, engine: 'fallback' };
    }
    try {
      if (window.Chart && Chart.defaults && Chart.defaults.font) Chart.defaults.font.family = 'Inter, sans-serif';
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createLinearGradient(0, 0, 0, 260);
      gradient.addColorStop(0, 'rgba(16, 185, 129, 0.95)');
      gradient.addColorStop(1, 'rgba(16, 185, 129, 0.62)');
      const chart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: series.map((d) => d.label),
          datasets: [
            {
              type: 'bar', label: 'Revenue', data: series.map((d) => d.revenue), backgroundColor: gradient,
              hoverBackgroundColor: '#059669', borderRadius: 7, borderSkipped: 'bottom', barPercentage: 0.56, categoryPercentage: 0.64, order: 3
            },
            {
              type: 'bar', label: 'Expenses', data: series.map((d) => d.expenses), backgroundColor: '#CBD5E1',
              hoverBackgroundColor: '#94A3B8', borderRadius: 7, borderSkipped: 'bottom', barPercentage: 0.56, categoryPercentage: 0.64, order: 2
            },
            {
              type: 'line', label: 'Net profit', data: series.map((d) => d.net), borderColor: '#0B1220', backgroundColor: '#0B1220',
              borderWidth: 2.2, tension: 0.38, pointRadius: 3, pointHoverRadius: 5, pointBackgroundColor: '#FFFFFF',
              pointBorderColor: '#0B1220', pointBorderWidth: 2, order: 1
            }
          ]
        },
        options: buildOptions(country)
      });
      instances.set(id, chart);
      return { series, engine: 'chartjs' };
    } catch (err) {
      console.warn('[KasMate] Chart.js failed; using fallback.', err);
      canvas.style.display = 'none';
      renderFallback(container, series, country, view);
      return { series, engine: 'fallback' };
    }
  }

  KM.Charts = { dashboard, destroy, destroyAll, _instances: instances };
})();
