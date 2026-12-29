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
  const TESSERACT_URLS = [
    'https://cdn.jsdelivr.net/npm/tesseract.js@' + TESSERACT_VERSION + '/dist/tesseract.min.js',
    'https://unpkg.com/tesseract.js@' + TESSERACT_VERSION + '/dist/tesseract.min.js'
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

  /* Run OCR on a File/Blob/object URL. Images never leave the browser. */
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
        return Object.assign({
          text: String(data.text || ''),
          confidence: Math.max(0, Math.min(100, Number(data.confidence) || 0))
        }, extractOcrConfidence(data));
      }
      // Legacy fallback (Tesseract.js v4-style API)
      const res = await T.recognize(source, 'eng', { logger });
      const data = (res && res.data) || {};
      return Object.assign({
        text: String(data.text || ''),
        confidence: Math.max(0, Math.min(100, Number(data.confidence) || 0))
      }, extractOcrConfidence(data));
    } catch (err) {
      if (worker) { try { await worker.terminate(); } catch (_) { /* ignore */ } }
      if (handlers.registerWorker) handlers.registerWorker(null);
      if (err && err.code === 'OCR_CANCELLED') throw err;
      console.warn('[KasMate] OCR failed', err);
      throw ocrError('Text recognition failed while processing this image. Check your connection (the OCR engine loads from a CDN on first use), then try again or enter the transaction manually.', 'OCR_FAILED');
    }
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
      currency = { value: null, status: 'verify', note: `No currency symbol or code was recognised — ${workspaceCurrency} is assumed from the active workspace.`, all: [], foreign: [] };
    } else if (!foreign.length) {
      currency = { value: workspaceCurrency, status: 'ok', note: `Currency matches the ${workspaceCurrency} workspace.`, all: currencies, foreign: [] };
    } else {
      const chosen = foreign[0];
      currency = { value: chosen, status: 'missing', note: `Detected ${chosen}, but the active workspace uses ${workspaceCurrency}. KasMate never converts currencies silently.`, all: currencies, foreign, supported: SUPPORTED_CURRENCIES.includes(chosen) };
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
      case 'income': return `Record as Sales candidate · ${d.taxable ? 'taxable' : 'non-taxable'} · ${pm}`;
      case 'expense': return `Record as Business Expense candidate · ${d.subcategory || 'Other'} · outside taxable sales`;
      case 'owner_deposit': return 'Record as Owner Deposit candidate (equity) · not revenue · excluded from taxable sales';
      case 'owner_withdrawal': return 'Record as Personal Withdrawal candidate · not a business expense · excluded from taxable sales';
      case 'debt_payment': return d.appliedCredit ? `Apply to open credit sale ${d.appliedCredit.id} (${KM.DateUtil.format(d.appliedCredit.date)}) · not revenue` : 'Link to an open credit sale · not revenue';
      case 'refund': return `Record as Refund candidate · reduces revenue and cash · ${d.taxable ? 'reduces taxable sales' : 'non-taxable'}`;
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
      parser: 'Tesseract.js OCR + dedicated receipt parser',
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
      draft.assumptions.push(`“Credit” wording was read on the image, but this draft is not an income sale — ${assumedLabel} assumed. Edit the payment method if needed.`);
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
      addIssue('image', 'No text was recognised in the uploaded image.');
    } else if (confidence < 50) {
      addReason('low_ocr_confidence', 'Low OCR confidence', `Text recognition confidence is low (${Math.round(confidence)}%). Check and correct every field in Edit details before saving.`, true);
      addIssue('image', `OCR confidence is low (${Math.round(confidence)}%).`);
    }

    /* Classification: candidate or explicit user choice */
    if (extraction.classification.needsUserChoice) {
      addReason('unknown_type', 'Transaction type could not be determined', `${extraction.classification.reason} Choose the transaction type in Edit details before saving.`, true);
      addIssue('type', extraction.classification.reason);
    } else {
      addReason('image_type_inferred', `Transaction type: ${KM.UI ? KM.UI.typeLabel(type) : type} candidate`, `${extraction.classification.reason}${extraction.classification.evidence.length ? ` Evidence: ${extraction.classification.evidence.join('; ')}.` : ''}`, false);
    }
    const criticalUncertain = extraction.uncertainFields.filter((f) => ['merchant', 'date', 'items', 'quantity', 'unitPrice', 'subtotal', 'tax', 'total', 'payment', 'currency'].includes(f));
    if (criticalUncertain.length) {
      addReason('field_confidence_review', 'Fields need manual verification', `OCR confidence is ${Math.round(confidence)}%. Check these fields against the receipt: ${criticalUncertain.join(', ')}.`, false);
    }
    if (extraction.validation.discrepancies.length) {
      const msg = extraction.validation.discrepancies.map((d) => d.message).join(' ');
      addReason('arithmetic_mismatch', 'Receipt calculations do not match', `${msg} Values were not altered. Edit the amount or check “I manually verified the receipt” in Edit details before saving.`, true);
      addIssue('total', msg);
    }
    if (extraction.validation.taxIncludedInTotal) {
      addReason('tax_already_included', 'Total already includes tax', `The grand total (${KM.Format.money(total, country)}) already includes the ${KM.Format.money(extraction.tax, country)} tax line. Tax is recorded once — it is not added again.`, false);
    }
    if (total === null) {
      addReason('missing_total', 'Total amount is missing', 'No total could be read from this receipt. Edit details to enter the total before saving.', true);
      addAssumption('No total was recognised — enter the amount from the receipt in Edit details.');
    } else if (extraction.total.ambiguous) {
      addReason('ambiguous_total', 'Multiple possible totals found', `Several total candidates were detected (${extraction.total.candidates.join(', ')}). Edit the total amount so it matches the receipt.`, true);
      addIssue('total', 'Multiple total candidates were detected on the image.');
    } else if (extraction.total.inferred) {
      addReason('inferred_total', 'Total was inferred, not printed', `${extraction.total.note} Verify or edit the total in Edit details before saving.`, true);
      addIssue('total', extraction.total.note);
    } else if (extraction.total.status === 'verify') {
      addReason('total_needs_verification', 'Total amount needs verification', extraction.total.note || 'The total was flagged for verification — check it against the receipt.', false);
    }
    if (!extraction.date.value) {
      addAssumption('No date was recognised on the image — today’s date was used. Edit the date if the receipt is dated differently.');
    }
    if (items.length > 1) {
      addAssumption(`${items.length} line items were recognised. The grand total is recorded once (tax included); line items are listed below for review.`);
    } else if (!items.length) {
      addAssumption('No individual line items were recognised. The receipt total is used directly.');
    }
    if (draft.currencyMismatch) {
      const foreign = draft.currency;
      addReason('currency_mismatch', 'Currency mismatch', `Detected ${foreign} but the active ${c.name} workspace uses ${c.currency}. KasMate never converts or mixes currencies silently. Switch the country workspace or edit the amount in ${c.currency}.`, true);
      addIssue('currency', `Detected ${foreign} in the image; active workspace currency is ${c.currency}.`);
    }
    if (type === 'income' && draft.quantity === null && total !== null) {
      addReason('missing_quantity_info', 'Quantity not stated', 'A total was found without a quantity or unit price. Confirm that the total is correct, or edit to add the quantity breakdown.', false);
    }
    addReason('image_ocr', 'Extracted from a receipt image', 'Tesseract.js OCR recognised the text in your image and the dedicated receipt parser normalised and validated it locally. OCR may misread amounts, dates or item descriptions — review every field before confirming.', false);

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
        const dupMsg = `This looks identical to ${dup.id} (${dup.description}, ${KM.Format.money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Duplicate records distort your cashbook and tax estimate. Edit the draft (for example, the date or description) if this is a separate transaction.`;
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
