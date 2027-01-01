/* KasMate — Image receipt OCR + structured receipt extraction adapter
 * Tesseract.js reads the document locally in the browser. KM.ReceiptParser
 * turns that text (and word/line confidence) into a structured receipt and an
 * editable draft. No external AI model is used and no image leaves the device.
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
  const TESSERACT_VERSION = '5.1.1';
  const TESSERACT_CORE_VERSION = '5.1.1';
  const TESSERACT_URLS = [
    'https://cdn.jsdelivr.net/npm/tesseract.js@' + TESSERACT_VERSION + '/dist/tesseract.min.js',
    'https://unpkg.com/tesseract.js@' + TESSERACT_VERSION + '/dist/tesseract.min.js'
  ];
  const SCRIPT_LOAD_TIMEOUT_MS = 15000;
  const OCR_PROBE_TIMEOUT_MS = 8000;
  const OCR_IDLE_TIMEOUT_MS = 40000;
  const OCR_TOTAL_TIMEOUT_MS = 180000;
  const OCR_FAILED_MESSAGE = 'We could not read text from this image. Check your connection and try again, or enter the transaction manually.';
  const OCR_UNAVAILABLE_MESSAGE = 'The receipt reader could not be loaded. Check your internet connection and try again — or enter the transaction manually.';
  const OCR_TIMEOUT_MESSAGE = 'Reading this receipt took too long. Check your connection and try again, or enter the transaction manually.';
  /* Tesseract.js resolves its worker, core and language files from jsDelivr
   * unless explicit paths are given. We pass every path ourselves and walk a
   * short list of mirrors so a single blocked CDN never breaks receipt reading. */
  const OCR_MIRRORS = [
    {
      id: 'jsdelivr',
      workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@' + TESSERACT_VERSION + '/dist/worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@' + TESSERACT_CORE_VERSION,
      langPath: 'https://tessdata.projectnaptha.com/4.0.0'
    },
    {
      id: 'unpkg',
      workerPath: 'https://unpkg.com/tesseract.js@' + TESSERACT_VERSION + '/dist/worker.min.js',
      corePath: 'https://unpkg.com/tesseract.js-core@' + TESSERACT_CORE_VERSION,
      langPath: 'https://tessdata.projectnaptha.com/4.0.0'
    },
    {
      id: 'jsdelivr-data',
      workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@' + TESSERACT_VERSION + '/dist/worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@' + TESSERACT_CORE_VERSION,
      langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0'
    },
    {
      id: 'unpkg-data',
      workerPath: 'https://unpkg.com/tesseract.js@' + TESSERACT_VERSION + '/dist/worker.min.js',
      corePath: 'https://unpkg.com/tesseract.js-core@' + TESSERACT_CORE_VERSION,
      langPath: 'https://unpkg.com/@tesseract.js-data/eng/4.0.0'
    }
  ];
  const PAY_WORD = { cash: 'cash', qris: 'qris', upi: 'upi', bank_transfer: 'bank transfer', card: 'card', credit: 'credit', other: '' };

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

  function ocrError(message, code) {
    const e = new Error(message);
    e.userMessage = message;
    e.code = code || 'OCR_FAILED';
    return e;
  }

  function hasTesseractApi() {
    return Boolean(window.Tesseract && (typeof window.Tesseract.createWorker === 'function' || typeof window.Tesseract.recognize === 'function'));
  }

  function loadScript(url) {
    return new Promise((resolve, reject) => {
      let existing = null;
      try { existing = document.querySelector(`script[data-kas-ocr="${url}"]`); } catch (_) { existing = null; }
      if (existing && existing.dataset.loaded === '1') { resolve(); return; }
      if (existing) { try { existing.remove(); } catch (_) { /* ignore */ } }
      const s = document.createElement('script');
      let settled = false;
      const finish = (ok, err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        s.onload = null;
        s.onerror = null;
        if (ok) { s.dataset.loaded = '1'; resolve(); }
        else { try { s.remove(); } catch (_) { /* ignore */ } reject(err); }
      };
      const timer = setTimeout(() => finish(false, new Error('Timed out loading ' + url)), SCRIPT_LOAD_TIMEOUT_MS);
      s.src = url;
      s.async = true;
      s.dataset.kasOcr = url;
      s.onload = () => finish(true);
      s.onerror = () => finish(false, new Error('Failed to load ' + url));
      document.head.appendChild(s);
    });
  }

  function ensureTesseract() {
    if (hasTesseractApi()) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = (async () => {
      let lastErr = null;
      for (const url of TESSERACT_URLS) {
        try {
          await loadScript(url);
          if (hasTesseractApi()) return window.Tesseract;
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

  function isOcrCancelled(handlers) {
    try { return Boolean(handlers && typeof handlers.isCancelled === 'function' && handlers.isCancelled()); }
    catch (_) { return false; }
  }

  function notifyOcrProgress(handlers, message) {
    if (!handlers || typeof handlers.onProgress !== 'function') return;
    try { handlers.onProgress(message || {}); } catch (_) { /* progress UI must never break OCR */ }
  }

  function shapeOcrResult(data) {
    data = data || {};
    return Object.assign({
      text: String(data.text || ''),
      confidence: Math.max(0, Math.min(100, Number(data.confidence) || 0))
    }, extractOcrConfidence(data));
  }

  function terminateWorker(worker) {
    if (!worker) return Promise.resolve();
    try {
      const p = worker.terminate();
      return p && typeof p.then === 'function' ? p.catch(() => {}) : Promise.resolve();
    } catch (_) { return Promise.resolve(); }
  }

  /* A failed core or language fetch inside a Tesseract worker can reject
   * without settling createWorker's promise, which used to leave the UI stuck
   * on "loading". We probe each mirror's three files first (HEAD requests, a
   * few KB) and skip unreachable mirrors before a worker is ever spawned. */
  function probeOcrAsset(url) {
    if (typeof fetch !== 'function') return Promise.resolve(true);
    const attempt = (mode) => {
      let ctrl = null;
      try { ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null; } catch (_) { ctrl = null; }
      let timer = null;
      if (ctrl) timer = setTimeout(() => { try { ctrl.abort(); } catch (_) { /* ignore */ } }, OCR_PROBE_TIMEOUT_MS);
      const opts = { method: 'HEAD', mode, cache: 'no-store' };
      if (ctrl) opts.signal = ctrl.signal;
      let req;
      try { req = fetch(url, opts); } catch (_) { req = Promise.reject(new Error('fetch failed')); }
      return Promise.resolve(req).then((res) => {
        clearTimeout(timer);
        if (mode === 'no-cors') return true;
        return Boolean(res && (res.ok || res.type === 'opaque'));
      }, () => {
        clearTimeout(timer);
        return null;
      });
    };
    return attempt('cors').then((ok) => {
      if (ok === true) return true;
      if (ok === false) return false; // server answered, e.g. 404
      return attempt('no-cors').then((fallback) => fallback === true);
    });
  }

  function probeOcrMirror(mirror) {
    const trim = (s) => String(s || '').replace(/\/+$/, '');
    const coreFile = trim(mirror.corePath) + '/tesseract-core-simd-lstm.wasm.js';
    const langFile = trim(mirror.langPath) + '/eng.traineddata.gz';
    return Promise.all([
      probeOcrAsset(mirror.workerPath),
      probeOcrAsset(coreFile),
      probeOcrAsset(langFile)
    ]).then((r) => r.every(Boolean)).catch(() => false);
  }

  /* Extract Tesseract.js word and line confidence data where available.
   * v5 returns data.blocks[].paragraphs[].lines[].words[]; v4 returns data.lines
   * and data.words. All are reduced to a compact, deterministic map. */
  function extractOcrConfidence(data) {
    const lines = [];
    const wordMap = {};
    const addWord = (text, confidence) => {
      const key = KM.ReceiptParser.normalizeText(String(text || '')).toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (!key || !Number.isFinite(confidence) || confidence < 0) return;
      if (!wordMap[key]) wordMap[key] = [];
      wordMap[key].push(confidence);
    };
    const addLine = (text, confidence, words) => {
      const t = String(text || '').trim();
      if (!t) return;
      const wordList = Array.isArray(words) ? words.map((w) => {
        const bbox = w && w.bbox && Number.isFinite(Number(w.bbox.x0)) && Number.isFinite(Number(w.bbox.x1))
          ? { x0: Number(w.bbox.x0), y0: Number(w.bbox.y0) || 0, x1: Number(w.bbox.x1), y1: Number(w.bbox.y1) || 0 }
          : null;
        return { text: String(w && w.text || '').trim(), confidence: Number(w && w.confidence), bbox };
      }).filter((w) => w.text) : [];
      lines.push({
        text: t,
        confidence: Number.isFinite(confidence) && confidence >= 0 ? confidence : null,
        words: wordList
      });
      wordList.forEach((w) => addWord(w.text, w.confidence));
    };
    if (Array.isArray(data && data.blocks)) {
      data.blocks.forEach((block) => {
        (block.paragraphs || []).forEach((p) => {
          (p.lines || []).forEach((l) => addLine(l.text, l.confidence, l.words || []));
        });
      });
    }
    if (!lines.length && Array.isArray(data && data.lines)) {
      data.lines.forEach((l) => addLine(l.text, l.confidence, l.words || []));
    }
    if (Array.isArray(data && data.words) && !Object.keys(wordMap).length) {
      data.words.forEach((w) => addWord(w.text, Number(w.confidence)));
    }
    const confidences = Object.values(wordMap).reduce((all, arr) => all.concat(arr), []);
    return {
      lines,
      wordMap,
      wordDataAvailable: Object.keys(wordMap).length > 0,
      wordAverage: confidences.length ? round2(confidences.reduce((a, b) => a + b, 0) / confidences.length) : null
    };
  }

  function normalizeOcrConfidence(result) {
    if (!result) return { overall: null, lines: [], wordMap: {}, wordDataAvailable: false };
    if (result.wordMap || result.lines) {
      return {
        overall: Number.isFinite(Number(result.confidence)) ? Number(result.confidence) : null,
        lines: result.lines || [],
        wordMap: result.wordMap || {},
        wordDataAvailable: result.wordDataAvailable === true || Object.keys(result.wordMap || {}).length > 0
      };
    }
    if (result.blocks || result.words || result.tesseractData) {
      const out = extractOcrConfidence(result.tesseractData || result);
      out.overall = Number.isFinite(Number(result.confidence)) ? Number(result.confidence) : null;
      return out;
    }
    return { overall: Number.isFinite(Number(result.confidence)) ? Number(result.confidence) : null, lines: [], wordMap: {}, wordDataAvailable: false };
  }

  /* Run OCR on a File/Blob/object URL. Images never leave the browser.
   * Each mirror attempt has an inactivity timer and a hard cap; the worker is
   * always terminated on success, failure, timeout or cancellation. */
  async function recognizeImage(source, handlers) {
    handlers = handlers || {};
    let T;
    try {
      T = await ensureTesseract();
    } catch (err) {
      throw ocrError(OCR_UNAVAILABLE_MESSAGE, 'OCR_UNAVAILABLE');
    }
    if (isOcrCancelled(handlers)) throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
    const register = (w) => { if (handlers.registerWorker) { try { handlers.registerWorker(w); } catch (_) { /* ignore */ } } };

    if (typeof T.createWorker !== 'function') {
      // Legacy fallback (Tesseract.js v4-style API without createWorker)
      let legacyTimer = null;
      const legacyTimeout = new Promise((_, reject) => {
        legacyTimer = setTimeout(() => reject(ocrError('OCR timed out', 'OCR_TIMEOUT')), OCR_TOTAL_TIMEOUT_MS);
      });
      try {
        const logger = (m) => notifyOcrProgress(handlers, m);
        const res = await Promise.race([Promise.resolve(T.recognize(source, 'eng', { logger })), legacyTimeout]);
        clearTimeout(legacyTimer);
        return shapeOcrResult(res && res.data);
      } catch (err) {
        clearTimeout(legacyTimer);
        if (isOcrCancelled(handlers) || (err && err.code === 'OCR_CANCELLED')) throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
        if (err && err.code === 'OCR_TIMEOUT') {
          console.warn('[KasMate] Legacy OCR timed out');
          throw ocrError(OCR_TIMEOUT_MESSAGE, 'OCR_TIMEOUT');
        }
        console.warn('[KasMate] OCR failed', err);
        throw ocrError(OCR_FAILED_MESSAGE, 'OCR_FAILED');
      }
    }

    let loadFailed = false;
    let tried = 0;
    for (let i = 0; i < OCR_MIRRORS.length; i++) {
      if (isOcrCancelled(handlers)) throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
      const mirror = OCR_MIRRORS[i];
      const reachable = await probeOcrMirror(mirror);
      if (isOcrCancelled(handlers)) throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
      if (!reachable) {
        console.warn('[KasMate] OCR mirror unreachable, skipping', mirror.id);
        loadFailed = true;
        continue;
      }
      if (tried > 0) notifyOcrProgress(handlers, { status: 'kas-mirror', progress: 0, attempt: tried + 1 });
      tried += 1;
      let worker = null;
      let phase = 'load';
      let timedOut = false;
      let idleTimer = null;
      let totalTimer = null;
      let rejectOnTimeout = null;
      const timeoutPromise = new Promise((_, reject) => { rejectOnTimeout = reject; });
      // Prevent unhandled rejections from the loser of a timeout race.
      timeoutPromise.catch(() => {});
      const stopTimers = () => { clearTimeout(idleTimer); clearTimeout(totalTimer); idleTimer = null; totalTimer = null; };
      const bumpIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          timedOut = true;
          rejectOnTimeout(ocrError('OCR timed out', 'OCR_TIMEOUT'));
        }, OCR_IDLE_TIMEOUT_MS);
      };
      totalTimer = setTimeout(() => {
        timedOut = true;
        rejectOnTimeout(ocrError('OCR timed out', 'OCR_TIMEOUT'));
      }, OCR_TOTAL_TIMEOUT_MS);
      const logger = (m) => {
        bumpIdle();
        if (m && /recognizing/i.test(String(m.status || ''))) phase = 'recognize';
        notifyOcrProgress(handlers, m || {});
      };
      try {
        bumpIdle();
        const createPromise = Promise.resolve(T.createWorker('eng', 1, {
          logger,
          workerPath: mirror.workerPath,
          corePath: mirror.corePath,
          langPath: mirror.langPath,
          workerBlobURL: true,
          cacheMethod: 'write'
        }));
        // If the attempt times out while the worker is still starting, close the late worker.
        createPromise.then((late) => { if (timedOut || isOcrCancelled(handlers)) terminateWorker(late); }, () => {});
        worker = await Promise.race([createPromise, timeoutPromise]);
        register(worker);
        if (isOcrCancelled(handlers)) throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
        phase = 'recognize';
        const res = await Promise.race([Promise.resolve(worker.recognize(source)), timeoutPromise]);
        stopTimers();
        const done = worker;
        worker = null;
        register(null);
        await terminateWorker(done);
        return shapeOcrResult(res && res.data);
      } catch (err) {
        stopTimers();
        const failed = worker;
        worker = null;
        register(null);
        await terminateWorker(failed);
        if (isOcrCancelled(handlers) || (err && err.code === 'OCR_CANCELLED')) {
          throw ocrError('OCR cancelled.', 'OCR_CANCELLED');
        }
        if (timedOut || (err && err.code === 'OCR_TIMEOUT')) {
          console.warn('[KasMate] OCR timed out using mirror', mirror.id, 'during', phase);
          if (phase === 'load') {
            // A mirror can pass its probe and still stall while loading; try the next one.
            loadFailed = true;
            continue;
          }
          throw ocrError(OCR_TIMEOUT_MESSAGE, 'OCR_TIMEOUT');
        }
        console.warn('[KasMate] OCR attempt failed', mirror.id, 'during', phase, err);
        if (phase === 'recognize') {
          // The reader and language data loaded fine; the failure is specific to
          // this image/recognition run, so another mirror would not help.
          throw ocrError(OCR_FAILED_MESSAGE, 'OCR_FAILED');
        }
        loadFailed = true;
      }
    }
    if (loadFailed) throw ocrError(OCR_UNAVAILABLE_MESSAGE, 'OCR_UNAVAILABLE');
    throw ocrError(OCR_FAILED_MESSAGE, 'OCR_FAILED');
  }

  /* ------------------------------ Text cleaning ----------------------------- */
  function cleanOcrText(raw) { return KM.ReceiptParser.normalizeText(raw); }

  /* -------------------------- Analysis (delegated) -------------------------- */
  function summarizeItems(items) {
    if (!items || !items.length) return '';
    const names = [];
    items.forEach((it) => {
      const name = it.name || it.description;
      if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    });
    if (!names.length) return '';
    const shown = names.slice(0, 3).join(', ');
    return names.length > 3 ? `${shown} +${names.length - 3} more` : shown;
  }

  function buildCanonicalInput(extraction, total, currencyCode, paymentWord) {
    const descParts = [];
    if (extraction.merchant && extraction.merchant.value) descParts.push(extraction.merchant.value);
    const itemSummary = summarizeItems(extraction.items);
    if (itemSummary) descParts.push(itemSummary);
    const safeDesc = KM.ReceiptParser.normalizeText(descParts.join(' ')).replace(/\d[\d.,]*/g, ' ').replace(/\s+/g, ' ').slice(0, 110).trim();
    const amt = total !== null && total !== undefined ? `${currencyCode} ${Number.isInteger(total) ? String(total) : String(round2(total))}` : '';
    const pay = paymentWord ? ` ${paymentWord}` : '';
    const type = extraction.typeGuess ? extraction.typeGuess.value : 'other';
    if (type === 'income') return `sold ${safeDesc || 'receipt items'}${amt ? ' ' + amt : ''}${pay}`;
    if (type === 'expense') return `paid${amt ? ' ' + amt : ''} for ${safeDesc || 'receipt items'}${pay}`;
    if (type === 'refund') return `refund${amt ? ' ' + amt : ''} for ${safeDesc || 'receipt items'}${pay}`;
    return `receipt${safeDesc ? ' ' + safeDesc : ''}${amt ? ' ' + amt : ''}${pay}`;
  }

  function analyzeText(cleanText, opts) {
    opts = opts || {};
    const country = KM.COUNTRIES[opts.country] ? opts.country : 'ID';
    const workspaceCurrency = KM.getCountry(country).currency;
    const receipt = KM.ReceiptParser.parse(cleanText, {
      country,
      state: opts.state || null,
      ocrMeta: opts.ocrMeta || {}
    });
    const currencies = receipt.currencies;
    const foreign = currencies.filter((c) => c !== workspaceCurrency);
    let currency;
    if (!currencies.length) {
      currency = { value: null, status: 'verify', note: `No currency symbol or code was found — ${workspaceCurrency} is assumed from the active workspace.`, all: [], foreign: [] };
    } else if (!foreign.length) {
      currency = { value: workspaceCurrency, status: 'ok', note: `Currency matches the ${workspaceCurrency} workspace.`, all: currencies, foreign: [] };
    } else {
      const chosen = foreign[0];
      currency = { value: chosen, status: 'missing', note: `The receipt shows ${chosen}, but the active workspace uses ${workspaceCurrency}. KasMate never converts currencies automatically.`, all: currencies, foreign, supported: SUPPORTED_CURRENCIES.includes(chosen) };
    }
    const cls = receipt.classification;
    const typeGuess = {
      value: cls.type,
      status: cls.needsUserChoice ? 'missing' : 'verify',
      note: cls.reason,
      cue: cls.evidence.join('; '),
      candidate: cls.candidate,
      needsUserChoice: cls.needsUserChoice
    };
    const fields = Object.fromEntries(Object.entries(receipt.confidence.fields).map(([k, v]) => [k, v.status]));
    fields.merchant = receipt.merchant.status;
    fields.date = receipt.date.value ? receipt.date.status : 'verify';
    fields.total = currency.foreign.length ? 'missing' : receipt.total.status || 'missing';
    fields.currency = currency.status;
    fields.type = typeGuess.status;
    fields.payment = receipt.payment.value ? receipt.payment.status : 'verify';
    fields.description = (receipt.merchant.value || receipt.items.length) ? 'ok' : 'verify';

    return {
      cleanText: receipt.cleanText,
      country,
      workspaceCurrency,
      merchant: receipt.merchant,
      date: receipt.date,
      items: receipt.items,
      totals: {
        total: receipt.total,
        subtotal: receipt.subtotal ? receipt.subtotal.value : null,
        taxes: receipt.taxes,
        tax: receipt.tax,
        discounts: (receipt.discountLines || []).map((d) => d.value),
        discount: receipt.discount,
        candidates: receipt.total.candidates || []
      },
      subtotal: receipt.subtotal ? receipt.subtotal.value : null,
      tax: receipt.tax,
      taxes: receipt.taxes,
      discount: receipt.discount,
      total: receipt.total,
      currency,
      currencies,
      payment: receipt.payment,
      typeGuess,
      classification: cls,
      validation: receipt.validation,
      fieldConfidence: receipt.confidence,
      uncertainFields: receipt.confidence.uncertainFields,
      fields,
      receipt
    };
  }

  /* --------------------------- Draft construction --------------------------- */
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
      case 'income': return `Save as Sales · ${d.taxable ? 'taxable' : 'non-taxable'} · ${pm}`;
      case 'expense': return `Save as Business Expense · ${d.subcategory || 'Other'} · not counted in taxable sales`;
      case 'owner_deposit': return 'Save as Owner Deposit (equity) · not revenue · not in taxable sales';
      case 'owner_withdrawal': return 'Save as Personal Withdrawal · not a business expense · not in taxable sales';
      case 'debt_payment': return d.appliedCredit ? `Apply to open credit sale ${d.appliedCredit.id} (${KM.DateUtil.format(d.appliedCredit.date)}) · not revenue` : 'Link to an open credit sale · not revenue';
      case 'refund': return `Save as Refund · reduces revenue and cash · ${d.taxable ? 'reduces taxable sales' : 'non-taxable'}`;
      default: return 'Choose the correct transaction type in Edit before saving';
    }
  }

  function guessSubcategory(items, type) {
    if (type !== 'expense') return null;
    const s = String(summarizeItems(items) || '').toLowerCase();
    for (const [sub, keys] of Object.entries(KM.EXPENSE_SUBCATEGORIES || {})) {
      if (sub === 'Other') continue;
      if (keys.some((k) => s.includes(k))) return sub;
    }
    return 'Other';
  }

  function buildDraft(ocrResult, opts) {
    opts = opts || {};
    const country = KM.COUNTRIES[opts.country] ? opts.country : 'ID';
    const c = KM.getCountry(country);
    const rawText = String(ocrResult && ocrResult.text || '');
    const cleanText = cleanOcrText(rawText);
    const ocrMeta = normalizeOcrConfidence(ocrResult);
    const confidence = Math.max(0, Math.min(100, Number(ocrResult && ocrResult.confidence) || 0));
    ocrMeta.overall = confidence;
    const extraction = analyzeText(cleanText, { country, state: opts.state || null, ocrMeta });
    const items = extraction.items || [];
    const total = extraction.total.value;
    const type = extraction.typeGuess.value;
    const today = KM.DateUtil.today();

    /* The receipt parser is independent of KM.Parser: no canonical verb phrase
     * is needed to classify a structured document. */
    const draft = {
      rawInput: `Receipt image · ${String(opts.fileName || 'uploaded image').slice(0, 80)}`,
      parser: 'Receipt reader',
      parserVersion: KM.ReceiptParser.version,
      adapter: 'image-ocr',
      origin: 'image',
      country,
      currency: c.currency,
      date: extraction.date.value || today,
      dateRaw: extraction.date.raw || null,
      type,
      category: KM.CATEGORY_BY_TYPE[type] || 'Other Transactions',
      description: '',
      item: summarizeItems(items) || (extraction.merchant.value || ''),
      quantity: null,
      unit: null,
      unitPrice: null,
      total,
      taxable: (type === 'income' || type === 'refund') ? country !== 'US' : false,
      customer: (type === 'owner_deposit' || type === 'owner_withdrawal') ? 'Owner' : null,
      relatedTransactionId: null,
      appliedCredit: null,
      incoterm: null,
      subcategory: type === 'income' ? 'Retail sales' : guessSubcategory(items, type),
      needsConfirmation: true,
      confirmationReasons: [],
      blockingIssues: [],
      assumptions: [],
      issues: [],
      missing: [],
      currencyMismatch: false,
      duplicateOf: null,
      canConfirm: false,
      impact: null,
      merchant: extraction.merchant.value || null,
      receiptItems: items,
      subtotal: extraction.subtotal,
      discount: extraction.discount,
      tax: extraction.tax,
      validation: extraction.validation,
      classification: extraction.classification
    };

    /* Quantity & unit price: preserve every line item and never overwrite the
     * grand total with a single item's qty × unit price. */
    const unitPrices = items.map((it) => it.unitPrice);
    const uniquePrices = Array.from(new Set(unitPrices));
    const totalUnits = items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
    if (items.length === 1) {
      const it = items[0];
      if (it.quantity > 0 && it.unitPrice !== null && total !== null && approx(it.quantity * it.unitPrice, total)) {
        draft.quantity = it.quantity;
        draft.unitPrice = it.unitPrice;
        draft.receiptQtyVerified = true;
      } else {
        draft.quantity = it.quantity > 0 ? it.quantity : null;
        draft.unitPrice = null;
      }
    } else if (items.length > 1) {
      draft.quantity = totalUnits > 0 ? totalUnits : null;
      if (uniquePrices.length === 1 && uniquePrices[0] !== null && total !== null && approx(totalUnits * uniquePrices[0], total)) {
        draft.unitPrice = uniquePrices[0];
        draft.receiptQtyVerified = true;
      } else {
        draft.unitPrice = null;
      }
    }

    /* Description */
    const labelParts = [];
    if (extraction.merchant.value) labelParts.push(extraction.merchant.value);
    const itemSummary = summarizeItems(items);
    if (itemSummary) labelParts.push(itemSummary);
    const label = titleFirst(labelParts.join(' — ').replace(/\s+/g, ' ').trim());
    if (type === 'expense') draft.description = label || 'Receipt expense';
    else if (type === 'income') draft.description = label || draft.description || 'Receipt sale';
    else if (type === 'refund') draft.description = `Refund — ${label || 'receipt'}`;
    else if (type === 'owner_deposit') draft.description = 'Owner deposit — business cash';
    else if (type === 'owner_withdrawal') draft.description = 'Owner withdrawal — personal use';
    else draft.description = label || 'Receipt';
    draft.description = draft.description.slice(0, 220);

    /* Payment method */
    let paymentCoerced = false;
    if (extraction.payment.value) {
      draft.paymentMethod = extraction.payment.value;
      draft.paymentMethodAssumed = false;
    } else {
      draft.paymentMethod = c.defaultPayment;
      draft.paymentMethodAssumed = true;
    }
    if (draft.paymentMethod === 'credit' && type !== 'income') {
      draft.paymentMethod = c.defaultPayment;
      draft.paymentMethodAssumed = true;
      paymentCoerced = true;
      const assumedLabel = KM.PAYMENT_METHODS[draft.paymentMethod] ? KM.PAYMENT_METHODS[draft.paymentMethod].label : draft.paymentMethod;
      draft.assumptions.push(`“Credit” wording was read on the image, but this receipt is not an income sale — ${assumedLabel} assumed. Edit the payment method if needed.`);
    }

    /* Currency mismatch protection (never convert silently) */
    if (extraction.currency.foreign && extraction.currency.foreign.length) {
      const foreign = extraction.currency.foreign[0];
      draft.currencyMismatch = true;
      draft.currency = foreign;
    }

    const addReason = (code, title, message, blocking) => {
      if (draft.confirmationReasons.some((r) => r.code === code)) return;
      draft.confirmationReasons.push({ code, title, message, blocking: Boolean(blocking) });
      if (blocking && !draft.blockingIssues.some((b) => b.message === message)) draft.blockingIssues.push({ field: code, message });
    };
    const addIssue = (field, message) => { if (!draft.issues.some((i) => i.field === field && i.message === message)) draft.issues.push({ field, message, severity: 'error' }); };
    const addAssumption = (msg) => { if (!draft.assumptions.includes(msg)) draft.assumptions.push(msg); };

    if (!cleanText) {
      addReason('ocr_no_text', 'No readable text found', 'No text could be read from this image. Use Edit details to enter the transaction manually, or go back and upload a clearer photo.', true);
      addIssue('image', 'No text was found in the uploaded image.');
    } else if (confidence < 50) {
      addReason('low_ocr_confidence', 'Low reading accuracy', `Reading accuracy is low (${Math.round(confidence)}%). Check and correct every field in Edit details before saving.`, true);
      addIssue('image', `Reading accuracy is low (${Math.round(confidence)}%).`);
    }

    /* Classification: suggested type or explicit user choice */
    if (extraction.classification.needsUserChoice) {
      addReason('unknown_type', 'Transaction type could not be determined', `${extraction.classification.reason} Choose the transaction type in Edit details before saving.`, true);
      addIssue('type', extraction.classification.reason);
    } else {
      addReason('image_type_inferred', `Suggested type: ${KM.UI ? KM.UI.typeLabel(type) : type}`, `${extraction.classification.reason}${extraction.classification.evidence.length ? ` Evidence: ${extraction.classification.evidence.join('; ')}.` : ''}`, false);
    }
    const criticalUncertain = extraction.uncertainFields.filter((f) => ['merchant', 'date', 'items', 'quantity', 'unitPrice', 'subtotal', 'tax', 'total', 'payment', 'currency'].includes(f));
    if (criticalUncertain.length) {
      addReason('field_confidence_review', 'Some details need a quick check', `Reading accuracy is ${Math.round(confidence)}%. Check these details against the receipt: ${criticalUncertain.join(', ')}.`, false);
    }
    if (extraction.validation.discrepancies.length) {
      const msg = extraction.validation.discrepancies.map((d) => d.message).join(' ');
      addReason('arithmetic_mismatch', 'Receipt totals do not match', `${msg} Nothing was changed automatically. Edit the amount or tick “I checked the receipt totals myself” in Edit details before saving.`, true);
      addIssue('total', msg);
    }
    if (extraction.validation.taxIncludedInTotal) {
      addReason('tax_already_included', 'Total already includes tax', `The grand total (${KM.Format.money(total, country)}) already includes the ${KM.Format.money(extraction.tax, country)} tax line. Tax is recorded once — it is not added again.`, false);
    }
    if (total === null) {
      addReason('missing_total', 'Total amount is missing', 'No total could be read from this receipt. Edit details to enter the total before saving.', true);
      addAssumption('No total was found — enter the amount from the receipt in Edit details.');
    } else if (extraction.total.ambiguous) {
      addReason('ambiguous_total', 'Multiple possible totals found', `Several possible totals were found (${extraction.total.candidates.join(', ')}). Edit the total amount so it matches the receipt.`, true);
      addIssue('total', 'Several possible totals were found on the receipt.');
    } else if (extraction.total.inferred) {
      addReason('inferred_total', 'Total was inferred, not printed', `${extraction.total.note} Verify or edit the total in Edit details before saving.`, true);
      addIssue('total', extraction.total.note);
    } else if (extraction.total.status === 'verify') {
      addReason('total_needs_verification', 'Total amount needs verification', extraction.total.note || 'The total was flagged for verification — check it against the receipt.', false);
    }
    if (!extraction.date.value) {
      addAssumption('No date was found on the receipt — today’s date was used. Edit the date if the receipt is dated differently.');
    }
    if (items.length > 1) {
      addAssumption(`${items.length} line items were found. The grand total is recorded once (tax included); line items are listed below for review.`);
    } else if (!items.length) {
      addAssumption('No individual line items were found. The receipt total is used directly.');
    }
    if (draft.currencyMismatch) {
      const foreign = draft.currency;
      addReason('currency_mismatch', 'Currency does not match', `The receipt shows ${foreign}, but the active ${c.name} workspace uses ${c.currency}. KasMate never converts or mixes currencies automatically. Switch the country workspace or edit the amount in ${c.currency}.`, true);
      addIssue('currency', `The receipt shows ${foreign}; the active workspace currency is ${c.currency}.`);
    }
    if (type === 'income' && draft.quantity === null && total !== null) {
      addReason('missing_quantity_info', 'Quantity not stated', 'A total was found without a quantity or unit price. Confirm that the total is correct, or edit to add the quantity breakdown.', false);
    }
    addReason('image_ocr', 'Read from a receipt image', 'The text was read on your device and checked with clear rules. Receipt reading can misread amounts, dates or item names — please review every field before confirming.', false);

    /* Field-level statuses for the UI */
    const fields = Object.assign({}, extraction.fields, {
      quantity: draft.quantity !== null ? 'ok' : (items.length ? 'verify' : 'missing'),
      unitPrice: draft.unitPrice !== null || (items.length > 1 && draft.quantity !== null) ? 'ok' : (items.length ? 'verify' : 'missing'),
      total: total !== null ? extraction.total.status : 'missing',
      type: type === 'other' ? 'missing' : (extraction.classification.candidate ? 'verify' : 'ok'),
      description: draft.description && draft.description.length >= 3 ? 'ok' : 'verify',
      currency: draft.currencyMismatch ? 'missing' : extraction.currency.status,
      payment: (extraction.payment.value && !paymentCoerced) ? extraction.payment.status : 'verify',
      subtotal: extraction.fields.subtotal,
      tax: extraction.fields.tax,
      discount: extraction.fields.discount
    });
    if (confidence < 50) {
      ['merchant', 'date', 'items', 'quantity', 'unitPrice', 'subtotal', 'tax', 'total', 'currency', 'payment', 'type', 'description'].forEach((f) => {
        if (fields[f] && fields[f] !== 'n/a' && fields[f] !== 'missing') fields[f] = 'verify';
      });
    }
    draft.extraction = Object.assign({}, extraction, {
      fields,
      uncertainFields: extraction.uncertainFields,
      fieldConfidence: extraction.fieldConfidence,
      fileName: String(opts.fileName || 'receipt image').slice(0, 120),
      fileSize: opts.fileSize || null,
      confidence,
      rawText,
      reviewed: false
    });
    draft.missing = [];
    if (type === 'income') { if (draft.quantity === null) draft.missing.push('quantity'); if (draft.unitPrice === null) draft.missing.push('unitPrice'); }
    if (total === null) draft.missing.push('total');
    if (type === 'other') draft.missing.push('type');

    /* Re-run duplicate detection on the final draft */
    if (type !== 'other' && total !== null && total > 0) {
      const dup = opts.state ? KM.Transactions.findDuplicate(opts.state, {
        country, type, date: draft.date, description: draft.description, total, quantity: draft.quantity
      }) : null;
      draft.duplicateOf = dup ? dup.id : null;
      if (dup) {
        const dupMsg = `This looks identical to ${dup.id} (${dup.description}, ${KM.Format.money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Duplicate records distort your cashbook and tax estimate. Edit the details (for example, the date or description) if this is a separate transaction.`;
        addReason('duplicate', 'Possible duplicate transaction', dupMsg, true);
        addIssue('duplicate', `Possible duplicate of ${dup.id}.`);
      }
    }

    draft.impact = computeImpact(draft);
    draft.suggestion = suggestionFor(draft);
    draft.needsConfirmation = true;
    draft.canConfirm = !draft.blockingIssues.length && total !== null && total > 0 && type !== 'other';
    return draft;
  }

  /* Re-validate arithmetic after the user edits the total or other amounts. */
  function revalidateAmounts(draft, patch) {
    const ext = draft.extraction || {};
    const overrides = {
      subtotal: patch && patch.subtotal !== undefined ? patch.subtotal : draft.subtotal,
      discount: patch && patch.discount !== undefined ? patch.discount : draft.discount,
      tax: patch && patch.tax !== undefined ? patch.tax : draft.tax,
      total: patch && patch.total !== undefined ? patch.total : draft.total
    };
    const receipt = {
      items: (ext.items || []).map((it) => ({
        name: it.name || it.description, quantity: it.quantity, unitPrice: it.unitPrice, lineTotal: it.lineTotal
      }))
    };
    return KM.ReceiptParser.validate(receipt, overrides);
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
    extractOcrConfidence,
    cleanOcrText,
    analyzeText,
    buildDraft,
    revalidateAmounts,
    helpers: {
      detectCurrencies: KM.ReceiptParser.detectCurrencies,
      detectDate: KM.ReceiptParser.detectDate,
      detectMerchant: KM.ReceiptParser.detectMerchant,
      findTotals: (text) => { const e = analyzeText(text); return e.totals; },
      extractItems: KM.ReceiptParser.extractItems,
      detectTypeCue: (text, opts) => analyzeText(text, opts).typeGuess,
      detectPaymentHint: KM.ReceiptParser.detectPaymentHint,
      buildCanonicalInput,
      summarizeItems,
      cleanOcrText
    }
  };
})();
