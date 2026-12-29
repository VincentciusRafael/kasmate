/* KasMate — Image receipt OCR + normalisation adapter
 * Tesseract.js (browser, loaded on demand from a CDN) extracts raw text locally.
 * A deterministic normalisation layer turns that text into an editable draft that
 * flows through the existing KM.Parser classification, Safety Confirmation and
 * duplicate / currency-mismatch protections. No external AI model is used.
 */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  const MAX_BYTES = 10 * 1024 * 1024;
  const ACCEPTED_TYPES = {
    'image/jpeg': { label: 'JPG', exts: ['jpg', 'jpeg'] },
    'image/jpg': { label: 'JPG', exts: ['jpg', 'jpeg'] },
    'image/pjpeg': { label: 'JPG', exts: ['jpg', 'jpeg'] },
    'image/png': { label: 'PNG', exts: ['png'] },
    'image/webp': { label: 'WEBP', exts: ['webp'] }
  };
  const EXT_RE = /\.(jpe?g|png|webp)$/i;
  const SUPPORTED_CURRENCIES = ['IDR', 'INR', 'USD'];
  const CURRENCY_LABEL = { IDR: 'IDR', INR: 'INR', USD: 'USD' };
  const TESSERACT_VERSION = '5.1.1';
  const TESSERACT_URLS = [
    'https://cdn.jsdelivr.net/npm/tesseract.js@' + TESSERACT_VERSION + '/dist/tesseract.min.js',
    'https://unpkg.com/tesseract.js@' + TESSERACT_VERSION + '/dist/tesseract.min.js'
  ];
  const PAY_WORD = { cash: 'cash', qris: 'qris', upi: 'upi', bank_transfer: 'bank transfer', card: 'card', credit: 'credit' };

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function approx(a, b) { return Math.abs(Number(a) - Number(b)) <= Math.max(0.01, Math.abs(Number(b)) * 0.005); }
  function titleFirst(s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  /* ------------------------------- File checks ------------------------------ */
  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function validateFile(file) {
    if (!file) return { ok: false, error: 'Choose an image file first.' };
    const name = String(file.name || 'image');
    const type = String(file.type || '').toLowerCase();
    const extOk = EXT_RE.test(name);
    const typeInfo = ACCEPTED_TYPES[type];
    const typeOk = Boolean(typeInfo) || (!type || type === 'application/octet-stream') && extOk;
    if (!typeOk) {
      const extMatch = /\.([a-z0-9]+)$/i.exec(name);
      const ext = extMatch ? extMatch[1].toUpperCase() : 'this file';
      return { ok: false, error: `Unsupported file type${extMatch ? ` (.${ext.toLowerCase()})` : ''}. Upload a JPG, PNG or WEBP image.` };
    }
    if (!Number.isFinite(Number(file.size)) || Number(file.size) <= 0) {
      return { ok: false, error: 'This file appears to be empty. Choose a valid receipt image.' };
    }
    if (Number(file.size) > MAX_BYTES) {
      return { ok: false, error: `That image is ${formatBytes(file.size)}. Maximum size is 10 MB per image.` };
    }
    return { ok: true, label: typeInfo ? typeInfo.label : 'IMAGE' };
  }

  function fileTypeLabel(file) {
    const type = String(file && file.type || '').toLowerCase();
    if (ACCEPTED_TYPES[type]) return ACCEPTED_TYPES[type].label;
    const m = /\.([a-z0-9]+)$/i.exec(String(file && file.name || ''));
    return m ? m[1].toUpperCase() : 'IMAGE';
  }

  /* --------------------------- Tesseract.js loading ------------------------- */
  let tesseractPromise = null;

  function loadScript(url) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-kas-ocr="${url}"]`);
      if (existing && existing.dataset.loaded === '1') { resolve(); return; }
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.dataset.kasOcr = url;
      s.onload = () => { s.dataset.loaded = '1'; resolve(); };
      s.onerror = () => { try { s.remove(); } catch (_) { /* ignore */ } reject(new Error('Failed to load ' + url)); };
      document.head.appendChild(s);
    });
  }

  function ensureTesseract() {
    if (window.Tesseract && (typeof window.Tesseract.createWorker === 'function' || typeof window.Tesseract.recognize === 'function')) {
      return Promise.resolve(window.Tesseract);
    }
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = (async () => {
      let lastErr = null;
      for (const url of TESSERACT_URLS) {
        try {
          await loadScript(url);
          if (window.Tesseract && (typeof window.Tesseract.createWorker === 'function' || typeof window.Tesseract.recognize === 'function')) return window.Tesseract;
        } catch (err) { lastErr = err; }
      }
      tesseractPromise = null;
      const e = new Error('OCR engine unavailable');
      e.code = 'OCR_UNAVAILABLE';
      e.cause = lastErr;
      throw e;
    })();
    return tesseractPromise;
  }

  function ocrError(message, code) {
    const e = new Error(message);
    e.userMessage = message;
    e.code = code || 'OCR_FAILED';
    return e;
  }

  /* Run OCR on a File/Blob/object URL. Images never leave the browser; only the
   * Tesseract engine + English language data are fetched from the CDN. */
  async function recognizeImage(source, handlers) {
    handlers = handlers || {};
    let T;
    try {
      T = await ensureTesseract();
    } catch (err) {
      throw ocrError('The OCR engine could not be loaded. Tesseract.js and its language data are fetched from a CDN on first use — check your internet connection and try again.', 'OCR_UNAVAILABLE');
    }
    if (handlers.isCancelled && handlers.isCancelled()) throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
    const logger = (m) => { if (typeof handlers.onProgress === 'function') handlers.onProgress(m || {}); };
    let worker = null;
    try {
      if (typeof T.createWorker === 'function') {
        worker = await T.createWorker('eng', 1, { logger });
        if (handlers.registerWorker) handlers.registerWorker(worker);
        if (handlers.isCancelled && handlers.isCancelled()) {
          try { await worker.terminate(); } catch (_) { /* ignore */ }
          throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
        }
        const res = await worker.recognize(source);
        try { await worker.terminate(); } catch (_) { /* ignore */ }
        if (handlers.registerWorker) handlers.registerWorker(null);
        const data = (res && res.data) || {};
        return {
          text: String(data.text || ''),
          confidence: Math.max(0, Math.min(100, Number(data.confidence) || 0))
        };
      }
      // Legacy fallback (Tesseract.js v4-style API)
      const res = await T.recognize(source, 'eng', { logger });
      const data = (res && res.data) || {};
      return {
        text: String(data.text || ''),
        confidence: Math.max(0, Math.min(100, Number(data.confidence) || 0))
      };
    } catch (err) {
      if (worker) { try { await worker.terminate(); } catch (_) { /* ignore */ } }
      if (handlers.registerWorker) handlers.registerWorker(null);
      if (err && err.code === 'OCR_CANCELLED') throw err;
      console.warn('[KasMate] OCR failed', err);
      throw ocrError('Text recognition failed while processing this image. Check your connection (the OCR engine loads from a CDN on first use), then try again or enter the transaction manually.', 'OCR_FAILED');
    }
  }

  /* ------------------------------ Text cleaning ----------------------------- */
  function cleanOcrText(raw) {
    let t = String(raw === undefined || raw === null ? '' : raw);
    t = t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
    t = t.replace(/[ \t]+/g, ' ');
    const lines = t.split('\n').map((l) => l.trim());
    const out = [];
    let blank = 0;
    lines.forEach((l) => {
      if (!l) { blank += 1; if (blank <= 1 && out.length) out.push(''); return; }
      blank = 0; out.push(l);
    });
    return out.join('\n').trim();
  }

  /* ------------------------------- Currencies ------------------------------- */
  function detectCurrencies(text) {
    const t = String(text || '');
    const found = [];
    const add = (code, re) => { if (re.test(t) && !found.includes(code)) found.push(code); };
    add('IDR', /\bidr\b|\brupiah\b|\brp\.?\s*\d/i);
    add('INR', /₹|\binr\b|\brupees?\b|(?:^|[\s(])rs\.?\s*\d|\d\s*rs\.?(?=\s|$)/im);
    add('USD', /\busd\b|\bdollars?\b|\$\s*\d/i);
    add('EUR', /\beur\b|€/i);
    add('GBP', /\bgbp\b|£/i);
    add('JPY', /\bjpy\b|¥/i);
    add('SGD', /\bsgd\b|\bs\$\s*\d/i);
    add('MYR', /\bmyr\b|\brm\s*\d/i);
    add('AUD', /\baud\b/i);
    add('CAD', /\bcad\b/i);
    add('CNY', /\bcny\b|\brmb\b/i);
    add('THB', /\bthb\b|฿/i);
    add('PHP', /\bphp\b|₱/i);
    add('VND', /\bvnd\b|₫/i);
    add('KRW', /\bkrw\b|₩/i);
    add('AED', /\baed\b/i);
    add('SAR', /\bsar\b/i);
    return found;
  }

  function currencyFromSymbols(line) {
    const codes = detectCurrencies(line);
    return codes.length ? codes[0] : null;
  }

  /* -------------------------------- Dates ----------------------------------- */
  const MONTHS = {
    jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2, mar: 3, march: 3, maret: 3,
    apr: 4, april: 4, mei: 5, may: 5, jun: 6, june: 6, juni: 6, jul: 7, july: 7, juli: 7,
    aug: 8, august: 8, agustus: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, october: 10, oktober: 10,
    nov: 11, november: 11, nop: 11, nopember: 11, dec: 12, december: 12, des: 12, desember: 12
  };
  const currentYear = new Date().getFullYear();

  function validYmd(y, m, d) {
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return false;
    if (y < 1990 || y > currentYear + 1) return false;
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function isoOf(y, m, d) {
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function expandYear(raw) {
    const n = Number(raw);
    if (raw.length === 4) return n;
    return n <= currentYear % 100 + 1 ? 2000 + n : 1900 + n;
  }
  function findDatesInString(s, country) {
    const out = [];
    const push = (iso, raw, ambiguous, note) => {
      if (iso && !out.some((x) => x.iso === iso && x.raw === raw)) out.push({ iso, raw, ambiguous: Boolean(ambiguous), note: note || '' });
    };
    let m;
    // ISO / YYYY-MM-DD
    const reIso = /\b(19\d{2}|20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/g;
    while ((m = reIso.exec(s)) !== null) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (validYmd(y, mo, d)) push(isoOf(y, mo, d), m[0], false, '');
    }
    // DD/MM/YYYY or MM/DD/YYYY (also - and .)
    const reNum = /\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/g;
    while ((m = reNum.exec(s)) !== null) {
      if (/^\d{4}/.test(m[0])) continue;
      const a = Number(m[1]), b = Number(m[2]), y = expandYear(m[3]);
      if (a > 31 || b > 31) continue;
      const ambiguous = a <= 12 && b <= 12 && a !== b;
      let d, mo;
      if (a > 12) { d = a; mo = b; }
      else if (b > 12) { d = b; mo = a; }
      else if (ambiguous) { if (country === 'US') { mo = a; d = b; } else { d = a; mo = b; } }
      else { d = a; mo = b; }
      if (validYmd(y, mo, d)) push(isoOf(y, mo, d), m[0], ambiguous, ambiguous ? 'Date format is ambiguous (day/month order assumed from workspace).' : '');
    }
    // DD Mon YYYY / Mon DD, YYYY
    const reText = /\b(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,.-]+(\d{2,4})\b|\b([A-Za-z]{3,9})[\s-]+(\d{1,2})[\s,.-]+(\d{2,4})\b/g;
    while ((m = reText.exec(s)) !== null) {
      let d, monTok, yRaw;
      if (m[1] && m[2] && m[3]) { d = Number(m[1]); monTok = m[2]; yRaw = m[3]; }
      else { monTok = m[4]; d = Number(m[5]); yRaw = m[6]; }
      const mo = MONTHS[String(monTok).toLowerCase()];
      if (!mo) continue;
      const y = expandYear(yRaw);
      if (validYmd(y, mo, d)) push(isoOf(y, mo, d), m[0], false, '');
    }
    return out;
  }

  function detectDate(cleanText, country) {
    const lines = cleanText.split('\n');
    const labelRe = /^\s*(?:date|tanggal|tgl\.?|issued|invoice\s+date|receipt\s+date|waktu|transaction\s+date)\b\s*[:\-]?\s*(.+)$/i;
    const labelled = [];
    lines.forEach((line) => {
      const m = labelRe.exec(line);
      if (m) findDatesInString(m[1], country).forEach((d) => labelled.push(d));
    });
    const pool = labelled.length ? labelled : findDatesInString(cleanText, country);
    if (!pool.length) {
      return { value: null, raw: null, status: 'verify', note: 'No date was recognised on the image — today’s date is used as a placeholder. Verify or edit it.', candidates: [] };
    }
    const first = pool[0];
    const distinct = Array.from(new Set(pool.map((d) => d.iso)));
    let status = 'ok';
    let note = '';
    if (first.ambiguous) { status = 'verify'; note = first.note; }
    if (distinct.length > 1) {
      status = 'verify';
      note = `Multiple dates appear on the document; using ${first.raw}. Verify the transaction date.`;
    }
    return { value: first.iso, raw: first.raw, status, note, candidates: distinct };
  }

  /* ------------------------------- Merchant --------------------------------- */
  const MERCHANT_SKIP = /\b(receipt|struk|nota|invoice|faktur|tax\s+invoice|tanggal|date|time|waktu|kasir|cashier|telp|telpon|phone|whatsapp|wa\b|jl\.?|jalan|street|st\.?|road|rd\.?|no\.?|table|meja|order|member|npwp|gstin|bill\s+to|ship\s+to|customer|thank\s+you|terima\s+kasih|www\.|http|email|@|total|subtotal|sub\s*total|grand\s+total|tunai|cash|change|kembalian|qris|debit|credit|card|bank|transfer|po\s*#|ref\b|harga|jumlah|pajak|tax|diskon|discount|items?|qty|quantity|halaman|page)\b/i;
  const MERCHANT_LABEL = /^\s*(?:merchant|supplier|vendor|store|shop|toko|penjual|seller|sold\s+by|issued\s+by|dari|from|nama\s+toko|nama\s+usaha|warung|restaurant|resto)\s*[:\-]\s*(.+)$/i;

  const MERCHANT_HARD_SKIP = /^\s*(receipt|struk|nota|invoice|faktur|tax\s+invoice|sales\s+receipt|purchase\s+receipt|payment\s+receipt|bukti|tanggal|tgl\.?|date|waktu|time|jam|kasir|cashier|telp\.?|telpon|phone|whatsapp|wa\s*:|jl\.?|jalan|address|alamat|npwp|gstin|table|meja|order|no\.?\s*(?:nota|struk|invoice|receipt)|ref\b|po\s*#|member|poin|point|customer|bill\s+to|ship\s+to|www\.|https?:|@)/i;
  const MERCHANT_META_ANYWHERE = /\b(?:tanggal|tgl\.?|telp\.?|telpon|phone|whatsapp|npwp|gstin|invoice\s*(?:no|number)|no\.?\s*(?:nota|struk|invoice|receipt))\b/i;

  function looksLikeMerchantLine(line) {
    if (!line || line.length < 2 || line.length > 72) return false;
    const letters = (line.match(/[A-Za-z]/g) || []).length;
    const digits = (line.match(/\d/g) || []).length;
    if (letters < 2) return false;
    if (letters < digits) return false;
    if (MERCHANT_HARD_SKIP.test(line) || MERCHANT_META_ANYWHERE.test(line)) return false;
    if (MERCHANT_SKIP.test(line) && letters <= 12) return false;
    if (/^[\d\s.,:\/-]+$/.test(line)) return false;
    if (/[@]/.test(line) || /^https?:/i.test(line)) return false;
    return true;
  }

  function cleanMerchantName(s) {
    return String(s || '').replace(/\s+/g, ' ').replace(/^[\s:;,\-–—]+|[\s:;,\-–—]+$/g, '').slice(0, 80);
  }

  function detectMerchant(cleanText) {
    const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < Math.min(lines.length, 16); i++) {
      const m = MERCHANT_LABEL.exec(lines[i]);
      if (m) {
        const name = cleanMerchantName(m[1]);
        if (name && looksLikeMerchantLine(name)) return { value: name, status: 'ok', note: 'Read from a labelled merchant/supplier field.' };
      }
    }
    for (let i = 0; i < Math.min(lines.length, 8); i++) {
      const line = lines[i];
      if (!looksLikeMerchantLine(line)) continue;
      // Skip a line that is just a date, amount or phone-like string.
      if (/\d{4,}/.test(line) && (/\d[\d.,]{3,}/.test(line))) continue;
      const name = cleanMerchantName(line);
      if (!name) continue;
      return { value: name, status: i < 4 ? 'ok' : 'verify', note: i < 4 ? 'Taken from the top of the document.' : 'Taken from the document header — verify this is the merchant/supplier.' };
    }
    return { value: null, status: 'missing', note: 'No merchant or supplier name could be identified.' };
  }

  /* ------------------------------- Amounts ---------------------------------- */
  function findAmountsInLine(line) {
    const raw = KM.Parser.helpers.findAllAmounts(line);
    return raw.filter((a) => {
      if (!Number.isFinite(a.value) || a.value <= 0) return false;
      const before = a.start > 0 ? line.charAt(a.start - 1) : '';
      const after = a.end < line.length ? line.charAt(a.end) : '';
      if (/[A-Za-z#\/-]/.test(before) || /[A-Za-z\/-]/.test(after)) return false;
      return true;
    });
  }
  function maxAmount(amounts) {
    return amounts.reduce((best, a) => (!best || a.value > best.value ? a : best), null);
  }

  const RE_SUBTOTAL = /\b(sub[\s-]*total|subtotal|jumlah\s+sebelum|dpp)\b/i;
  const RE_TAX = /\b(tax|pajak|ppn|gst|vat|pb\s*1|service\s+charge|biaya\s+layanan|service\s+tax)\b/i;
  const RE_INCL_TAX = /\b(incl\.?|including|termasuk|sudah\s+termasuk|include\s+tax)\s*(tax|pajak|ppn|gst|vat)\b/i;
  const RE_DISCOUNT = /\b(discount|diskon|potongan|voucher|promo|hemat)\b/i;
  const RE_TOTAL_STRONG = /\b(grand\s*total|total\s*(?:amount|due|bayar|belanja|harga|tagihan|pembayaran|keseluruhan|akhir|net|price)|amount\s*due|balance\s*due|total\s+to\s+pay|jumlah\s*(?:bayar|total|tagihan|harga|yang\s+harus\s+dibayar)|net\s+total|nett\s+total|total\s+akhir|total\s+pembayaran|total\s+tagihan)\b/i;
  const RE_TOTAL_PLAIN = /\b(total|jumlah|tagihan|amount)\b/i;
  const RE_TOTAL_QTY = /\btotal\s*(?:qty|quantity|items?|pcs|unit|barang)\b/i;
  const RE_CHANGE = /\b(change|kembalian|kembali|uang\s+kembali)\b/i;
  const RE_PAYMENT_LINE = /\b(cash|tunai|tender(?:ed)?|paid|payment|bayar|pembayaran|qris|debit|credit\s*card|credit|kartu|card|transfer|bank|gopay|ovo|dana|shopeepay|linkaja|visa|mastercard|upi|gpay|phonepe|paytm|ewallet|e-wallet)\b/i;
  const RE_META_LINE = /\b(telp|telpon|phone|whatsapp|wa\s*:|invoice\s*(?:no|number|#)|inv[\/\s-]|no\.?\s*(?:nota|struk|receipt|invoice)|ref\b|npwp|gstin|table|meja|order\s*(?:no|#)|member|poin|point|date|tanggal|tgl\b|kasir|cashier|jl\.?|jalan|street|address|alamat)\b/i;

  function classifyLine(line) {
    if (RE_TOTAL_QTY.test(line) && !/[\$₹]|\brp\.?\s*\d|\bidr\b|\busd\b|\binr\b/i.test(line)) return 'qty';
    if (RE_CHANGE.test(line)) return 'change';
    if (RE_SUBTOTAL.test(line)) return 'subtotal';
    if (RE_TOTAL_STRONG.test(line)) return 'total-strong';
    if (RE_INCL_TAX.test(line)) return 'total-plain';
    if (RE_TAX.test(line)) return 'tax';
    if (RE_DISCOUNT.test(line)) return 'discount';
    if (RE_TOTAL_PLAIN.test(line)) return 'total-plain';
    if (RE_PAYMENT_LINE.test(line)) return 'payment';
    return 'other';
  }

  function findTotals(cleanText) {
    const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);
    const totals = [];
    const subtotals = [];
    const taxes = [];
    const discounts = [];
    const generic = [];
    lines.forEach((line, idx) => {
      const kind = classifyLine(line);
      const amounts = findAmountsInLine(line);
      const best = maxAmount(amounts);
      if (kind === 'subtotal' && best) subtotals.push({ value: best.value, currency: best.currency || currencyFromSymbols(line), line, idx });
      else if (kind === 'tax' && best) taxes.push({ value: best.value, currency: best.currency || currencyFromSymbols(line), line, idx });
      else if (kind === 'discount' && best) discounts.push({ value: best.value, line, idx });
      else if ((kind === 'total-strong' || kind === 'total-plain') && best) {
        totals.push({ value: best.value, currency: best.currency || currencyFromSymbols(line), line, idx, strong: kind === 'total-strong' });
      }
      if (kind === 'other' && !RE_META_LINE.test(line) && best) generic.push({ value: best.value, currency: best.currency || currencyFromSymbols(line), line, idx });
    });
    let subtotal = subtotals.length ? subtotals[subtotals.length - 1].value : null;
    const tax = taxes.length ? round2(taxes.reduce((s, t) => s + t.value, 0)) : null;
    let total = null, status = 'missing', note = '', ambiguous = false, candidates = [];
    if (totals.length) {
      const strong = totals.filter((t) => t.strong);
      const pool = strong.length ? strong : totals;
      const distinct = Array.from(new Set(pool.map((t) => round2(t.value))));
      const chosen = pool[pool.length - 1];
      total = round2(chosen.value);
      candidates = distinct;
      if (distinct.length > 1) {
        ambiguous = true; status = 'verify';
        note = `Multiple possible totals were found (${distinct.join(', ')}); the last one was used. Verify the amount.`;
      } else if (strong.length) {
        status = 'ok'; note = 'Read from a labelled total line.';
      } else {
        status = 'ok'; note = 'Read from a labelled total line.';
      }
      if (subtotal !== null && total < subtotal - 0.01) {
        status = 'verify'; note = 'The labelled total is lower than the detected subtotal — verify the amount.';
      }
    } else if (subtotal !== null) {
      total = subtotal; status = 'verify';
      note = 'No total label was recognised — the detected subtotal was used. Verify the amount.';
    } else if (generic.length) {
      const best = generic.reduce((a, b) => (b.value > a.value ? b : a));
      total = round2(best.value); status = 'verify'; ambiguous = false;
      note = 'No total label was recognised — the largest detected amount was used. Verify the amount.';
      candidates = Array.from(new Set(generic.map((g) => round2(g.value)))).sort((a, b) => b - a).slice(0, 4);
    }
    return {
      total: { value: total, status, note, ambiguous, candidates },
      subtotal, taxes, tax,
      discounts: discounts.map((d) => d.value),
      candidates
    };
  }

  /* -------------------------------- Items ----------------------------------- */
  function parseMoneyToken(tok) {
    const v = KM.Parser.helpers.parseNumber(tok, '', null, 'money');
    return Number.isFinite(v) ? v : null;
  }
  function parseQtyToken(tok) {
    const v = KM.Parser.helpers.parseNumber(tok, '', null, 'qty');
    return Number.isFinite(v) ? v : null;
  }
  const CUR_PAT = '(?:(?:rp\\.?|idr|inr|usd|rs\\.?|₹|\\$)\\s*)?';
  const ITEM_STOP = /\b(sub[\s-]*total|subtotal|grand\s*total|total|tax|pajak|ppn|gst|vat|service|discount|diskon|potongan|change|kembalian|kembali|cash|tunai|qris|debit|credit|card|kartu|transfer|bank|bayar|paid|payment|tender|invoice|receipt|struk|nota|date|tanggal|tgl|telp|phone|kasir|cashier|member|poin|point|npwp|gstin|table|meja|order)\b/i;

  function cleanItemDescription(s) {
    return String(s || '').replace(/\s+/g, ' ').replace(/^[\s\-–—*•.]+|[\s\-–—:;,.]+$/g, '').replace(/\s+(?:rp\.?|idr|inr|usd|rs\.?|₹|\$)\s*$/i, '').trim().slice(0, 80);
  }

  function itemCandidate(desc, qtyTok, priceTok, totalTok, line) {
    const qty = parseQtyToken(qtyTok);
    const unitPrice = parseMoneyToken(priceTok);
    const lineTotal = totalTok ? parseMoneyToken(totalTok) : null;
    if (qty === null || qty <= 0 || qty > 9999) return null;
    if (unitPrice === null || unitPrice < 0) return null;
    if (lineTotal !== null && lineTotal < 0) return null;
    const cleanDesc = cleanItemDescription(desc);
    if (!cleanDesc || cleanDesc.length < 2 || !/[A-Za-z]/.test(cleanDesc)) return null;
    if (ITEM_STOP.test(cleanDesc)) return null;
    const consistent = lineTotal === null ? true : approx(qty * unitPrice, lineTotal);
    return {
      description: cleanDesc,
      quantity: qty,
      unit: null,
      unitPrice,
      lineTotal: lineTotal !== null ? lineTotal : null,
      consistent,
      currency: currencyFromSymbols(line),
      raw: line
    };
  }

  function parseItemLine(line) {
    let m;
    // 2 x Iced Coffee 25,000 50,000 (quantity first, description before prices)
    m = new RegExp('^(\\d{1,3})\\s*[x×]\\s*([A-Za-z][^\\d]{1,60}?)\\s+@?\\s*' + CUR_PAT + '(\\d[\\d.,]*)\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s*$', 'i').exec(line);
    if (m) return itemCandidate(m[2], m[1], m[3], m[4], line);
    // 2 x 25,000 Iced Coffee 50,000 (quantity and price first)
    m = new RegExp('^(\\d{1,3})\\s*[x×]\\s*@?\\s*' + CUR_PAT + '(\\d[\\d.,]*)\\s+([A-Za-z][^\\d]{1,60}?)\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s*$', 'i').exec(line);
    if (m) return itemCandidate(m[3], m[1], m[2], m[4], line);
    // Iced Coffee 2 x 25,000 50,000
    m = new RegExp('^([A-Za-z][^\\d]{1,60}?)\\s+(\\d{1,3})\\s*[x×]\\s*@?\\s*' + CUR_PAT + '(\\d[\\d.,]*)\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s*$', 'i').exec(line);
    if (m) return itemCandidate(m[1], m[2], m[3], m[4], line);
    // Iced Coffee 2 25,000 50,000 (no multiplication sign — require reconciliation)
    m = new RegExp('^([A-Za-z][^\\d]{1,60}?)\\s+(\\d{1,3})\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s*$', 'i').exec(line);
    if (m) {
      const c = itemCandidate(m[1], m[2], m[3], m[4], line);
      return c && c.consistent ? c : null;
    }
    // 2 Iced Coffee 25,000 50,000 (no multiplication sign — require reconciliation)
    m = new RegExp('^(\\d{1,3})\\s+([A-Za-z][^\\d]{1,60}?)\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s+' + CUR_PAT + '(\\d[\\d.,]*)\\s*$', 'i').exec(line);
    if (m) {
      const c = itemCandidate(m[2], m[1], m[3], m[4], line);
      return c && c.consistent ? c : null;
    }
    // 1 x Iced Coffee 25,000 (single price = line total; unit price when qty is 1)
    m = new RegExp('^(\\d{1,3})\\s*[x×]\\s*([A-Za-z][^\\d]{1,60}?)\\s+@?\\s*' + CUR_PAT + '(\\d[\\d.,]*)\\s*$', 'i').exec(line);
    if (m) {
      const q = parseQtyToken(m[1]);
      const p = parseMoneyToken(m[3]);
      if (q === 1 && p !== null && p > 0) return itemCandidate(m[2], m[1], m[3], m[3], line);
    }
    return null;
  }

  function extractItems(cleanText) {
    const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);
    const items = [];
    const seen = new Set();
    lines.forEach((line) => {
      if (RE_META_LINE.test(line)) return;
      const kind = classifyLine(line);
      if (kind !== 'other') return;
      const item = parseItemLine(line);
      if (!item) return;
      const key = `${item.description.toLowerCase()}|${item.quantity}|${item.unitPrice}|${item.lineTotal}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    });
    return items;
  }

  function summarizeItems(items) {
    if (!items || !items.length) return '';
    const names = [];
    items.forEach((it) => {
      const name = it.description;
      if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    });
    if (!names.length) return '';
    const shown = names.slice(0, 3).join(', ');
    return names.length > 3 ? `${shown} +${names.length - 3} more` : shown;
  }

  /* --------------------------- Type & payment cues -------------------------- */
  function detectTypeCue(cleanText) {
    const t = cleanText.toLowerCase();
    const refund = /\b(refund(?:ed)?|pengembalian\s+dana|retur|kembalikan\s+dana)\b/.test(t);
    const incomeStrong = /\b(sales?\s+receipt|sales?\s+invoice|sold|for\s+sale|penjualan|terjual|menjual|jual|nota\s+penjualan)\b/.test(t);
    const incomeWeak = /\b(payment\s+received|pembayaran\s+diterima|uang\s+masuk)\b/.test(t);
    const expenseStrong = /\b(purchase\s+(?:receipt|order|invoice)|supplier\s+invoice|supplier|vendor|paid\s+to|payment\s+to|pembelian|membeli|beli|bayar\s+kepada|pembayaran\s+kepada|tagihan\s+dari)\b/.test(t);
    const expenseWeak = /\b(purchase|expense|pengeluaran|biaya)\b/.test(t);
    if (refund) return { value: 'refund', status: 'verify', note: 'Refund wording detected — verify this is a refund, not an expense.', cue: 'refund' };
    const income = incomeStrong || incomeWeak;
    const expense = expenseStrong || expenseWeak;
    if (income && !expense) return { value: 'income', status: 'verify', note: 'Type inferred from sales wording on the document — verify it.', cue: incomeStrong ? 'sales wording' : 'customer receipt wording' };
    if (expense && !income) return { value: 'expense', status: 'verify', note: 'Type inferred from purchase/supplier wording on the document — verify it.', cue: expenseStrong ? 'purchase/supplier wording' : 'expense wording' };
    if (income && expense) return { value: 'other', status: 'missing', note: 'Both sales and purchase wording were found — choose the correct transaction type.', cue: 'both' };
    return { value: 'other', status: 'missing', note: 'Transaction type could not be determined from the receipt text — choose Sale or Business expense in Edit.', cue: '' };
  }

  function detectPaymentHint(cleanText) {
    const parserPayment = KM.Parser.helpers.detectPayment ? KM.Parser.helpers.detectPayment(cleanText) : null;
    if (parserPayment) {
      if (parserPayment === 'credit' && !/\b(credit\s+sale|udhar|udhaar|tempo|kredit|pay\s+later|net\s+30|on\s+credit)\b/i.test(cleanText)) {
        return { value: 'credit', status: 'verify', note: '“Credit” was read on the document — confirm whether this was a card payment or an unpaid credit sale.' };
      }
      return { value: parserPayment, status: 'ok', note: 'Detected from payment wording on the document.' };
    }
    const t = String(cleanText || '');
    if (/\b(gopay|go-pay|ovo|dana|shopeepay|shopee\s*pay|linkaja|link\s*aja)\b/i.test(t)) {
      return { value: 'other', status: 'verify', note: 'E-wallet payment wording detected — recorded as “Other”; verify the payment method.' };
    }
    if (/\b(permata|cimb|danamon|jago|seabank|virtual\s+account|\bva\b|mobile\s+banking|m-banking|mbanking|kliring|rtgs)\b/i.test(t)) {
      return { value: 'bank_transfer', status: 'ok', note: 'Detected from banking wording on the document.' };
    }
    return { value: null, status: 'verify', note: 'Payment method was not visible on the document — the workspace default will be assumed.' };
  }

  /* ------------------------------- Analysis --------------------------------- */
  function analyzeText(cleanText, opts) {
    opts = opts || {};
    const country = KM.COUNTRIES[opts.country] ? opts.country : 'ID';
    const workspaceCurrency = KM.getCountry(country).currency;
    const merchant = detectMerchant(cleanText);
    const date = detectDate(cleanText, country);
    const totals = findTotals(cleanText);
    const items = extractItems(cleanText);
    const typeGuess = detectTypeCue(cleanText);
    const payment = detectPaymentHint(cleanText);
    const currencies = detectCurrencies(cleanText);
    // Prefer the currency seen on the total line when there are several.
    let primaryCurrency = null;
    if (totals.total.candidates && totals.total.candidates.length && currencies.length) primaryCurrency = currencies[0];
    if (!primaryCurrency && currencies.length) primaryCurrency = currencies[0];
    const foreign = currencies.filter((c) => c !== workspaceCurrency);
    let currency;
    if (!currencies.length) {
      currency = { value: null, status: 'verify', note: `No currency symbol or code was recognised — ${workspaceCurrency} is assumed from the active workspace.`, all: [], foreign: [] };
    } else if (!foreign.length) {
      currency = { value: workspaceCurrency, status: 'ok', note: `Currency matches the ${workspaceCurrency} workspace.`, all: currencies, foreign: [] };
    } else {
      const chosen = foreign[0];
      const supported = SUPPORTED_CURRENCIES.includes(chosen);
      currency = { value: chosen, status: 'missing', note: `Detected ${chosen}, but the active workspace uses ${workspaceCurrency}. KasMate never converts currencies silently.`, all: currencies, foreign, supported };
    }
    const fields = {
      merchant: merchant.status,
      date: date.value ? date.status : 'verify',
      items: items.length ? (items.every((it) => it.consistent) ? 'ok' : 'verify') : 'missing',
      subtotal: totals.subtotal !== null ? 'ok' : 'missing',
      total: totals.total.status,
      currency: currency.status,
      payment: payment.value ? payment.status : 'verify',
      type: typeGuess.status,
      description: (merchant.value || items.length) ? 'ok' : 'verify'
    };
    return {
      cleanText, country, workspaceCurrency,
      merchant, date, items, totals,
      subtotal: totals.subtotal, tax: totals.tax, taxes: totals.taxes,
      total: totals.total,
      currency, currencies,
      payment, typeGuess,
      fields
    };
  }

  /* --------------------------- Draft adapter -------------------------------- */
  function stripNumbers(s) {
    return String(s || '')
      .replace(/(?:rp\.?|idr|inr|usd|rs\.?|₹|\$)\s*\d[\d.,]*/gi, ' ')
      .replace(/\d[\d.,]*/g, ' ')
      .replace(/\b(cash|tunai|qris|upi|bank\s+transfer|transfer|card|debit|credit|kartu|gopay|ovo|dana|shopeepay|linkaja)\b/gi, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function buildCanonicalInput(extraction, total, currencyCode, paymentWord) {
    const descParts = [];
    if (extraction.merchant.value) descParts.push(extraction.merchant.value);
    const itemSummary = summarizeItems(extraction.items);
    if (itemSummary) descParts.push(itemSummary);
    const safeDesc = stripNumbers(descParts.join(' ')).slice(0, 110).trim();
    const amt = total !== null && total !== undefined ? `${currencyCode} ${Number.isInteger(total) ? String(total) : String(round2(total))}` : '';
    const pay = paymentWord ? ` ${paymentWord}` : '';
    const type = extraction.typeGuess.value;
    if (type === 'income') return `sold ${safeDesc || 'receipt items'}${amt ? ' ' + amt : ''}${pay}`;
    if (type === 'expense') return `paid${amt ? ' ' + amt : ''} for ${safeDesc || 'receipt items'}${pay}`;
    if (type === 'refund') return `refund${amt ? ' ' + amt : ''} for ${safeDesc || 'receipt items'}${pay}`;
    return `receipt${safeDesc ? ' ' + safeDesc : ''}${amt ? ' ' + amt : ''}${pay}`;
  }

  function computeImpact(d) {
    const t = Number(d.total) || 0;
    const imp = { cash: 0, revenue: 0, expenses: 0, taxableSales: 0, receivables: 0 };
    if (d.type === 'income') { imp.cash = d.paymentMethod === 'credit' ? 0 : t; imp.revenue = t; imp.taxableSales = d.taxable ? t : 0; if (d.paymentMethod === 'credit') imp.receivables = t; }
    else if (d.type === 'expense') { imp.cash = -t; imp.expenses = t; }
    else if (d.type === 'owner_deposit') imp.cash = t;
    else if (d.type === 'owner_withdrawal') imp.cash = -t;
    else if (d.type === 'debt_payment') { imp.cash = t; imp.receivables = -t; }
    else if (d.type === 'refund') { imp.cash = -t; imp.revenue = -t; imp.taxableSales = d.taxable ? -t : 0; }
    return imp;
  }

  function suggestionFor(d) {
    const pm = KM.PAYMENT_METHODS[d.paymentMethod] ? KM.PAYMENT_METHODS[d.paymentMethod].label : d.paymentMethod;
    switch (d.type) {
      case 'income': return `Record as Sales · ${d.taxable ? 'taxable' : 'non-taxable'} · ${pm}`;
      case 'expense': return `Record as Business Expense · ${d.subcategory || 'Other'} · outside taxable sales`;
      case 'owner_deposit': return 'Record as Owner Deposit (equity) · not revenue · excluded from taxable sales';
      case 'owner_withdrawal': return 'Record as Personal Withdrawal · not a business expense · excluded from taxable sales';
      case 'debt_payment': return d.appliedCredit ? `Apply to open credit sale ${d.appliedCredit.id} (${KM.DateUtil.format(d.appliedCredit.date)}) · not revenue` : 'Link to an open credit sale · not revenue';
      case 'refund': return `Record as Refund · reduces revenue and cash · ${d.taxable ? 'reduces taxable sales' : 'non-taxable'}`;
      default: return 'Choose the correct transaction type in Edit before saving';
    }
  }

  function buildDraft(ocrResult, opts) {
    opts = opts || {};
    const country = KM.COUNTRIES[opts.country] ? opts.country : 'ID';
    const c = KM.getCountry(country);
    const rawText = String(ocrResult && ocrResult.text || '');
    const cleanText = cleanOcrText(rawText);
    const confidence = Math.max(0, Math.min(100, Number(ocrResult && ocrResult.confidence) || 0));
    const extraction = analyzeText(cleanText, { country });

    const total = extraction.total.value;
    let currencyCode = c.currency;
    if (extraction.currency.value && SUPPORTED_CURRENCIES.includes(extraction.currency.value)) currencyCode = extraction.currency.value;
    const paymentWord = extraction.payment.value ? PAY_WORD[extraction.payment.value] || '' : '';
    const canonical = buildCanonicalInput(extraction, total, currencyCode, paymentWord);
    const today = KM.DateUtil.today();
    const draft = KM.Parser.parse(canonical, { country, state: opts.state || null, date: extraction.date.value || today });

    /* --- Attach image metadata (runtime only; never persisted) --- */
    draft.origin = 'image';
    draft.adapter = 'image-ocr';
    draft.parser = 'Tesseract.js OCR + local deterministic rules';
    draft.parserVersion = '1.0.0';
    draft.merchant = extraction.merchant.value || null;
    draft.rawInput = `Receipt image · ${String(opts.fileName || 'uploaded image').slice(0, 80)}`;
    draft.date = extraction.date.value || today;

    const itemSummary = summarizeItems(extraction.items);
    let labelParts = [];
    if (extraction.merchant.value) labelParts.push(extraction.merchant.value);
    if (itemSummary) labelParts.push(itemSummary);
    const label = labelParts.join(' — ');
    let description;
    if (draft.type === 'expense') description = label || 'Receipt expense';
    else if (draft.type === 'income') description = label || draft.description || 'Receipt sale';
    else if (draft.type === 'refund') description = `Refund — ${label || 'receipt'}`;
    else description = label || draft.description || 'Receipt';
    draft.item = itemSummary || extraction.merchant.value || '';
    draft.description = titleFirst(String(description).replace(/\s+/g, ' ').trim()).slice(0, 220);

    /* --- Reconcile quantity / unit price without breaking qty × price rules --- */
    let qtyApplied = false;
    if (extraction.items.length === 1) {
      const it = extraction.items[0];
      if (it.quantity !== null && it.unitPrice !== null && it.quantity > 0 && it.unitPrice >= 0 && it.consistent &&
          total !== null && approx(it.quantity * it.unitPrice, total)) {
        draft.quantity = it.quantity;
        draft.unitPrice = it.unitPrice;
        draft.unit = it.unit || null;
        draft.total = round2(it.quantity * it.unitPrice);
        qtyApplied = true;
        // The parser's "quantity not stated" note no longer applies.
        draft.confirmationReasons = draft.confirmationReasons.filter((r) => r.code !== 'missing_quantity_info');
        draft.issues = draft.issues.filter((i) => i.field !== 'quantity');
      }
    }
    if (!qtyApplied) {
      // Never let a previous parser inference (if any) conflict with the receipt total.
      if (draft.quantity !== null && draft.unitPrice !== null && total !== null && !approx(draft.quantity * draft.unitPrice, total)) {
        draft.quantity = null; draft.unitPrice = null; draft.unit = null;
      }
    }

    /* --- Payment override for e-wallet ("other") or assumptions --- */
    let paymentCoerced = false;
    if (extraction.payment.value && extraction.payment.value === 'other') {
      draft.paymentMethod = 'other';
      draft.paymentMethodAssumed = false;
      draft.assumptions = draft.assumptions.filter((a) => !/^Payment method was not stated/i.test(a));
    } else if (extraction.payment.value) {
      draft.paymentMethod = extraction.payment.value;
      draft.paymentMethodAssumed = false;
      draft.assumptions = draft.assumptions.filter((a) => !/^Payment method was not stated/i.test(a));
    } else {
      draft.paymentMethodAssumed = true;
    }
    // "Credit (unpaid)" only exists for credit sales. For any other draft, keep the workspace
    // default and surface the credit wording as an assumption the user can change in Edit.
    if (draft.paymentMethod === 'credit' && draft.type !== 'income') {
      draft.paymentMethod = c.defaultPayment;
      draft.paymentMethodAssumed = true;
      paymentCoerced = true;
      draft.assumptions = draft.assumptions.filter((a) => !/^Payment method was not stated/i.test(a));
      const assumedLabel = KM.PAYMENT_METHODS[draft.paymentMethod] ? KM.PAYMENT_METHODS[draft.paymentMethod].label : draft.paymentMethod;
      const creditNote = `“Credit” wording was read on the image, but this draft is not an income sale — ${assumedLabel} assumed. Edit the payment method if needed.`;
      if (!draft.assumptions.includes(creditNote)) draft.assumptions.push(creditNote);
    }

    /* --- Currency mismatch protection --- */
    if (extraction.currency.foreign && extraction.currency.foreign.length) {
      const foreign = extraction.currency.foreign[0];
      const hasReason = draft.confirmationReasons.some((r) => r.code === 'currency_mismatch');
      draft.currencyMismatch = true;
      draft.currency = foreign;
      if (!hasReason) {
        const message = `Detected ${foreign} but the active ${c.name} workspace uses ${c.currency}. KasMate never converts or mixes currencies silently. Switch the country workspace or edit the amount in ${c.currency}.`;
        draft.confirmationReasons.push({ code: 'currency_mismatch', title: 'Currency mismatch', message, blocking: true });
        draft.blockingIssues.push({ field: 'currency', message });
        draft.issues.push({ field: 'currency', message: `Detected ${foreign} in the image; active workspace currency is ${c.currency}.`, severity: 'error' });
      }
    }

    /* --- Image-specific safety flags --- */
    const addReason = (code, title, message, blocking) => {
      if (draft.confirmationReasons.some((r) => r.code === code)) return;
      draft.confirmationReasons.push({ code, title, message, blocking: Boolean(blocking) });
      if (blocking) {
        if (!draft.blockingIssues.some((b) => b.message === message)) draft.blockingIssues.push({ field: code, message });
      }
    };
    const addIssue = (field, message) => { if (!draft.issues.some((i) => i.field === field && i.message === message)) draft.issues.push({ field, message, severity: 'error' }); };
    const addAssumption = (msg) => { if (!draft.assumptions.includes(msg)) draft.assumptions.push(msg); };

    if (!cleanText) {
      addReason('ocr_no_text', 'No readable text found', 'No text could be read from this image. Use Edit details to enter the transaction manually, or go back and upload a clearer photo.', true);
      addIssue('image', 'No text was recognised in the uploaded image.');
    } else if (confidence < 50) {
      addReason('low_ocr_confidence', 'Low OCR confidence', `Text recognition confidence is low (${Math.round(confidence)}%). Check and correct every field in Edit details before saving.`, true);
      addIssue('image', `OCR confidence is low (${Math.round(confidence)}%).`);
    }
    if (draft.type !== 'other' && extraction.typeGuess.value !== 'other') {
      addReason('image_type_inferred', 'Transaction type inferred from image text', `KasMate read this as “${KM.UI ? KM.UI.typeLabel(draft.type) : draft.type}” from the document wording. Confirm that matches whether your business sold or bought these items, or edit the type.`, false);
    }
    if (extraction.total.status === 'verify' && extraction.total.value !== null) {
      addReason('total_needs_verification', 'Total amount needs verification', extraction.total.note || 'The total was inferred from the receipt — verify the amount before saving.', false);
    }
    if (extraction.total.ambiguous) {
      addReason('ambiguous_total', 'Multiple possible totals found', `Several total candidates were detected (${extraction.total.candidates.join(', ')}). Edit the total amount so it matches the receipt.`, true);
      addIssue('total', 'Multiple total candidates were detected on the image.');
    }
    if (!extraction.date.value) {
      addAssumption('No date was recognised on the image — today’s date was used. Edit the date if the receipt is dated differently.');
    }
    if (extraction.items.length > 1) {
      addAssumption('Multiple line items were recognised. The transaction uses the receipt total; quantity and unit price are left blank unless you add a single-item breakdown.');
    } else if (!qtyApplied && extraction.items.length === 0) {
      addAssumption('No line items were recognised, so quantity and unit price are left blank. The receipt total is used directly.');
    }
    addReason('image_ocr', 'Extracted from a receipt image', 'Tesseract.js OCR recognised the text in your image and KasMate normalised it locally. OCR may misread amounts, dates or item descriptions — review every field before confirming.', false);

    /* --- Extraction metadata stored on the draft (runtime only) --- */
    const fieldStatus = Object.assign({}, extraction.fields, {
      quantity: draft.quantity !== null && draft.quantity !== undefined ? 'ok' : (extraction.items.length > 0 ? 'verify' : 'missing'),
      unitPrice: draft.unitPrice !== null && draft.unitPrice !== undefined ? 'ok' : (extraction.items.length > 0 ? 'verify' : 'missing'),
      total: extraction.total.value !== null ? extraction.total.status : 'missing',
      type: draft.type === 'other' ? 'missing' : extraction.typeGuess.status,
      description: (extraction.merchant.value || extraction.items.length) ? 'ok' : 'verify',
      currency: extraction.currency.foreign.length ? 'missing' : extraction.currency.status,
      payment: (extraction.payment.value && !paymentCoerced) ? extraction.payment.status : 'verify'
    });
    draft.extraction = Object.assign({}, extraction, {
      fields: fieldStatus,
      fileName: String(opts.fileName || 'receipt image').slice(0, 120),
      fileSize: opts.fileSize || null,
      confidence,
      rawText,
      reviewed: false
    });

    /* --- Final derived fields (same deterministic checks as the parser) --- */
    if (draft.type !== 'income' || draft.quantity === null) {
      // For income with missing qty and a total, keep the parser's non-blocking reminder.
    }
    const missing = [];
    if (draft.type === 'income') {
      if (draft.quantity === null || draft.quantity === undefined) missing.push('quantity');
      if (draft.unitPrice === null || draft.unitPrice === undefined) missing.push('unitPrice');
    }
    if (draft.total === null || draft.total === undefined) missing.push('total');
    if (draft.type === 'other') missing.push('type');
    draft.missing = missing;
    if (draft.type === 'income' && draft.quantity === null && draft.total !== null && !draft.confirmationReasons.some((r) => r.code === 'missing_quantity_info')) {
      draft.confirmationReasons.push({ code: 'missing_quantity_info', title: 'Quantity not stated', message: 'A total was found without a quantity or unit price. Confirm that the total is correct, or edit to add the quantity breakdown.', blocking: false });
    }
    /* --- Re-run duplicate detection on the final description / quantity / date --- */
    if (draft.type !== 'other' && draft.total !== null && draft.total > 0) {
      draft.confirmationReasons = draft.confirmationReasons.filter((r) => r.code !== 'duplicate');
      draft.blockingIssues = draft.blockingIssues.filter((b) => b.field !== 'duplicate');
      draft.issues = draft.issues.filter((i) => i.field !== 'duplicate');
      const dup = opts.state ? KM.Transactions.findDuplicate(opts.state, {
        country, type: draft.type, date: draft.date, description: draft.description,
        total: draft.total, quantity: draft.quantity
      }) : null;
      draft.duplicateOf = dup ? dup.id : null;
      if (dup) {
        const dupMsg = `This looks identical to ${dup.id} (${dup.description}, ${KM.Format.money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Duplicate records distort your cashbook and tax estimate. Edit the draft (for example, the date or description) if this is a separate transaction.`;
        draft.confirmationReasons.push({ code: 'duplicate', title: 'Possible duplicate transaction', message: dupMsg, blocking: true });
        draft.blockingIssues.push({ field: 'duplicate', message: dupMsg });
        draft.issues.push({ field: 'duplicate', message: `Possible duplicate of ${dup.id}.`, severity: 'error' });
      }
    }

    draft.impact = computeImpact(draft);
    draft.suggestion = suggestionFor(draft);
    draft.needsConfirmation = true;
    draft.canConfirm = !draft.blockingIssues.length && draft.total !== null && draft.total > 0 && draft.type !== 'other';
    return draft;
  }

  KM.ImageProcessor = {
    MAX_BYTES,
    ACCEPTED_TYPES,
    TESSERACT_VERSION,
    formatBytes,
    fileTypeLabel,
    validateFile,
    recognizeImage,
    ensureTesseract,
    cleanOcrText,
    analyzeText,
    buildDraft,
    helpers: {
      detectCurrencies, detectDate, detectMerchant, findTotals, extractItems, detectTypeCue, detectPaymentHint,
      buildCanonicalInput, summarizeItems, cleanOcrText
    }
  };
})();
