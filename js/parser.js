/* KasMate — Smart Entry parser (fixed local rules, rule-based extraction)
 * No external AI model is connected. The `adapters` map is the seam where a future
 * model adapter (e.g. Adaption Labs) could return the same structured draft shape.
 */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  const CURRENCY_WORDS = {
    idr: 'IDR', rp: 'IDR', rupiah: 'IDR',
    inr: 'INR', rs: 'INR', rupee: 'INR', rupees: 'INR', '₹': 'INR',
    usd: 'USD', dollar: 'USD', dollars: 'USD', '$': 'USD'
  };
  const MULTIPLIERS = {
    k: 1e3, rb: 1e3, ribu: 1e3, thousand: 1e3,
    jt: 1e6, juta: 1e6, million: 1e6, m: 1e6,
    lakh: 1e5, lakhs: 1e5, lac: 1e5, crore: 1e7, crores: 1e7, cr: 1e7
  };
  const UNITS = ['cups', 'cup', 'bags', 'bag', 'pcs', 'pc', 'pieces', 'piece', 'packs', 'pack', 'boxes', 'box', 'bottles', 'bottle', 'kg', 'g', 'grams', 'gram', 'liters', 'liter', 'litre', 'ml', 'units', 'unit', 'portions', 'portion', 'plates', 'plate', 'servings', 'serving', 'glasses', 'glass', 'gelas', 'porsi', 'bungkus', 'kotak', 'botol', 'lusin', 'dozen', 'trays', 'tray', 'cans', 'can', 'jars', 'jar', 'kilograms', 'kilogram', 'cups', 'packets', 'packet', 'sacks', 'sack'];
  const GENERIC_ITEMS = ['stuff', 'things', 'something', 'anything', 'misc', 'miscellaneous', 'barang', 'barang barang', 'transaksi', 'transaction', 'item', 'items', 'random', 'expense', 'sale', 'sales', 'pengeluaran', 'pembelian'];
  const PAYMENT_WORDS = ['cash', 'tunai', 'qris', 'upi', 'gpay', 'card', 'debit', 'transfer', 'bank', 'bca', 'bri', 'mandiri', 'bsi', 'neft', 'imps', 'udhar', 'udhaar', 'credit', 'tempo', 'kredit', 'net 30', 'pay later'];

  const AMOUNT_RE = /(?:(rp\.?|idr|inr|usd|rs\.?|₹|\$)\s*)?(\d[\d.,]*)\s*(k|rb|ribu|thousand|jt|juta|million|lakhs?|lac|crore|cr|m|rupiah|dollars?|rupees?|rs\.?|rp\.?|idr|inr|usd)?(?![a-z])/gi;
  const UNIT_PRICE_RE = /(?:@\s*|\b(?:at|harga|price(?:\s+of)?)\s+)(?:(rp\.?|idr|inr|usd|rs\.?|₹|\$)\s*)?(\d[\d.,]*)\s*(k|rb|ribu|thousand|jt|juta|million|lakhs?|lac|crore|cr|m)?\s*(rp\.?|idr|inr|usd|rs\.?)?(?![a-z])/i;

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function titleFirst(s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function titleCase(s) { return String(s || '').trim().split(/\s+/).map((w) => w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w).join(' '); }
  function customerKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function currFromToken(tok) {
    if (!tok) return null;
    const k = String(tok).toLowerCase().replace(/\.$/, '');
    return CURRENCY_WORDS[k] || null;
  }
  function multFromToken(tok) {
    if (!tok) return 1;
    return MULTIPLIERS[String(tok).toLowerCase().replace(/\.$/, '')] || 1;
  }
  function currencyFromSuffix(suffix) {
    if (!suffix) return null;
    const s = String(suffix).toLowerCase().replace(/\.$/, '');
    if (CURRENCY_WORDS[s]) return CURRENCY_WORDS[s];
    return null;
  }

  /* Parse a localized numeric token, e.g. 20k, 150 ribu, 1,5 juta, 20.000, 1,25,000, 3,000.50 */
  function parseNumber(token, suffix, countryCode, kind) {
    if (!token) return null;
    const mult = kind === 'qty' ? 1 : multFromToken(suffix);
    let s = String(token).replace(/\s/g, '');
    if (!s) return null;
    let value;
    const hasDot = s.includes('.'); const hasComma = s.includes(',');
    if (hasDot && hasComma) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) { s = s.replace(/\./g, '').replace(',', '.'); }
      else { s = s.replace(/,/g, ''); }
      value = parseFloat(s);
    } else if (hasComma) {
      const parts = s.split(',');
      if (kind === 'qty') value = parseFloat(s.replace(',', '.'));
      else if (parts.length > 2) value = parseFloat(parts.join(''));
      else if (parts[1].length === 3 && (mult === 1 || parts[0].length > 1)) value = parseFloat(parts.join(''));
      else value = parseFloat(s.replace(',', '.'));
    } else if (hasDot) {
      const parts = s.split('.');
      if (kind === 'qty') value = parseFloat(s);
      else if (parts.length > 2) value = parseFloat(parts.join(''));
      else if (parts[1].length === 3 && mult === 1) value = parseFloat(parts.join(''));
      else value = parseFloat(s);
    } else {
      value = parseFloat(s);
    }
    if (!Number.isFinite(value)) return null;
    return value * mult;
  }

  function findAllAmounts(text) {
    const out = [];
    const re = new RegExp(AMOUNT_RE.source, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      const suffix = m[3] || '';
      const prefix = m[1] || '';
      const curr = currFromToken(prefix) || currencyFromSuffix(suffix);
      out.push({ raw: m[0], num: m[2], suffix, prefix, currency: curr, start: m.index, end: m.index + m[0].length, value: parseNumber(m[2], suffix, null, 'money') });
      if (m[0].length === 0) re.lastIndex++;
    }
    return out.filter((a) => a.value !== null && Number.isFinite(a.value));
  }

  function overlaps(aStart, aEnd, bStart, bEnd) { return aStart < bEnd && aEnd > bStart; }

  function parseUnitPrice(text) {
    const CUR_PRE = '(rp\\.?|idr|inr|usd|rs\\.?|₹|\\$)';
    const NUM = '(\\d[\\d.,]*)';
    const SUF = '(k|rb|ribu|thousand|jt|juta|million|lakhs?|lac|crore|cr|m|rupiah|dollars?|rupees?|rs\\.?|rp\\.?|idr|inr|usd)?';
    const patterns = [
      // "3 x 25k" / "3x Rp 25.000" — quantity times price
      new RegExp('\\b\\d+(?:[.,]\\d+)?\\s*[x×]\\s*' + CUR_PRE + '?\\s*' + NUM + '\\s*' + SUF + '\\s*(?:' + CUR_PRE + ')?(?![a-z])', 'i'),
      // "@20k", "at 20k", "harga 20k", "price of 20k", "price 20k"
      new RegExp('(?:@\\s*|\\b(?:at|harga|price(?:\\s+of)?)\\s+)' + CUR_PRE + '?\\s*' + NUM + '\\s*' + SUF + '\\s*(?:' + CUR_PRE + ')?(?![a-z])', 'i'),
      // "20 rs each", "25k apiece", "20k per bag", "20k/piece"
      new RegExp(CUR_PRE + '?\\s*' + NUM + '\\s*' + SUF + '\\s*(?:' + CUR_PRE + ')?\\s*(?:each|apiece|a\\s+piece|per\\s+(?:unit|piece|pack|bag|cup|packet|box|bottle|item|kg)|\\/\\s*(?:unit|piece|kg|pack|bag|cup|item))\\b', 'i')
    ];
    for (const re of patterns) {
      const m = re.exec(text);
      if (!m) continue;
      const prefix = m[1] || '';
      const suffix = m[3] || '';
      const tailCurr = m[4] || '';
      const currency = currFromToken(prefix) || currencyFromSuffix(suffix) || currFromToken(tailCurr);
      const value = parseNumber(m[2], suffix, null, 'money');
      if (value === null || !Number.isFinite(value)) continue;
      return { raw: m[0].trim(), value, currency, start: m.index, end: m.index + m[0].length };
    }
    return null;
  }

  function extractQty(text, type, hasUnitPrice) {
    let m;
    const triggerRe = /\b(sold|sell|selling|jual|terjual|menjual|ship|shipped|shipping|export|exported|ekspor|kirim|kirimkan|bought|buy|beli|membeli|purchase|purchased|ordered|order)\s+(\d+(?:[.,]\d+)?)\s*(x|×)?\s*([a-zA-Z]+)?/i;
    m = triggerRe.exec(text);
    if (m) {
      const unitWord = m[4] ? m[4].toLowerCase() : '';
      const unit = UNITS.includes(unitWord) ? unitWord : null;
      const qtyStart = m.index + m[0].indexOf(m[2]);
      return { quantity: parseNumber(m[2], null, null, 'qty'), unit, start: qtyStart, end: qtyStart + m[2].length, unitWord: unit ? unitWord : '', trigger: m[1].toLowerCase(), rawUnitWord: m[4] || '' };
    }
    // "3 x kopi" or "3 x 25k" style
    m = /\b(\d+(?:[.,]\d+)?)\s*(x|×)\s*(?=(?:rp\.?|idr|inr|usd|rs\.?|₹|\$)?\s*\d|[a-zA-Z])/i.exec(text);
    if (m) {
      const qtyStart = m.index;
      return { quantity: parseNumber(m[1], null, null, 'qty'), unit: null, start: qtyStart, end: m.index + m[0].length, unitWord: '', trigger: '' };
    }
    if (type === 'income' && hasUnitPrice) {
      m = /^\s*(\d+(?:[.,]\d+)?)\s+[a-zA-Z]/.exec(text);
      if (m) return { quantity: parseNumber(m[1], null, null, 'qty'), unit: null, start: m.index, end: m[0].length, unitWord: '', trigger: '', rawUnitWord: '' };
    }
    return null;
  }

  function detectPayment(text) {
    const t = ' ' + text.toLowerCase().replace(/\b(business cash|kas usaha|uang usaha|kas toko|business account)\b/g, ' ') + ' ';
    if (/\bqris\b|\bqr code\b/.test(t)) return 'qris';
    if (/\bupi\b|\bgpay\b|\bgoogle pay\b|\bphonepe\b|\bpaytm\b/.test(t)) return 'upi';
    if (/\bbank transfer\b|\btransfer bank\b|\bvia transfer\b|\bby transfer\b|\bthrough (?:the )?bank\b|\bneft\b|\bimps\b|\brtgs\b|\bwire transfer\b|\b(?:bca|bri|mandiri|bsi)\b|\btransfer\b/.test(t)) return 'bank_transfer';
    if (/\bdebit card\b|\bcredit card\b|\bcard\b|\bkartu debit\b|\bkartu kredit\b/.test(t)) return 'card';
    if (/\bcash\b|\btunai\b/.test(t)) return 'cash';
    if (/\budhar\b|\budhaar\b|\bon credit\b|\bby credit\b|\bcredit sale\b|\btempo\b|\bkredit\b|\bpay later\b|\bnet 30\b/.test(t)) return 'credit';
    return null;
  }

  function detectExplicitCurrencies(text) {
    const set = new Set();
    const t = String(text || '');
    if (/\busd\b|\bdollars?\b|\$/i.test(t)) set.add('USD');
    if (/\bidr\b|\brupiah\b|\brp\.?\s*\d/i.test(t)) set.add('IDR');
    if (/\binr\b|\brupees?\b|₹/i.test(t) || /(?:^|\s)rs\.?(?=\s*\d|\s*$)/i.test(t) || /\d\s*rs\.?(?=\s|$)/i.test(t)) set.add('INR');
    return set;
  }

  function cleanPhrase(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/\b(via|by|with|using|pakai|lewat|through)\s+(cash|tunai|qris|transfer|bank transfer|upi|card|debit|credit|kredit)\b.*$/i, '');
    s = s.replace(/\b(cash|tunai|qris|bank transfer|via transfer|by transfer|upi|udhar|udhaar|on credit|fob|cif|ddp)\b/gi, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '');
    s = s.replace(/^(?:of|some|the|a|an|for|untuk|to|ke|at|di|dari)\b\s*/i, '');
    s = s.replace(/\b(?:at|for|to|ke|untuk|sebesar|senilai|rp\.?|idr|inr|usd|rs\.?|fob|cif|ddp)\s*$/i, '');
    s = s.replace(/[\s,.;:\-–—]+$/g, '').replace(/^[\s,.;:\-–—]+/g, '');
    return s.trim();
  }

  function stripQuantitiesFromString(s) {
    // Remove currency/amount tokens from a free-text helper string.
    return s.replace(/(?:(rp\.?|idr|inr|usd|rs\.?|₹|\$)\s*)?\d[\d.,]*\s*(k|rb|ribu|thousand|jt|juta|million|lakhs?|lac|crore|cr|m|rupiah|dollars?|rupees?|rs\.?|rp\.?|idr|inr|usd)?/gi, ' ');
  }

  function cutAtFirst(s, regexes) {
    let best = s.length;
    regexes.forEach((re) => { const m = re.exec(s); if (m && m.index < best) best = m.index; });
    return s.slice(0, best);
  }

  function extractSalesItem(raw, qtyInfo) {
    let s = raw;
    const trig = /\b(sold|sell|selling|sale of|jual|terjual|menjual|ship|shipped|shipping|export|exported|ekspor|kirim|kirimkan)\b/i.exec(s);
    if (trig) s = s.slice(trig.index + trig[0].length);
    // Strip the leading quantity + optional unit word
    s = s.replace(/^\s*\d+(?:[.,]\d+)?\s*(?:x|×)?\s*/i, '');
    if (qtyInfo && qtyInfo.unitWord) {
      const reUnit = new RegExp('^\\s*' + qtyInfo.unitWord.replace(/[^a-z]/gi, '') + '\\b\\s*', 'i');
      s = s.replace(reUnit, '');
    }
    const cutters = [
      /\s+@/, /\s+to\s+/i, /\s+for\s+/i, /\s+ke\s+/i, /\s+untuk\s+/i, /\s+sebesar\s+/i, /\s+senilai\s+/i,
      /\s+(?:rp|idr|inr|usd|rs)\.?\s*\d/i, /[₹$]\s*\d/,
      /\s+\d[\d.,]*\s*(?:k|rb|ribu|jt|juta|thousand|million|rs|usd|idr|rp|dollars?)\b/i,
      /\s+(?:via|by|with|using|pakai|lewat)\s+/i,
      /\s+(?:cash|tunai|qris|udhar|udhaar|on credit|net 30|fob|cif|ddp)\b/i
    ];
    s = cutAtFirst(s, cutters);
    s = cleanPhrase(s);
    if (!s) return 'Sale';
    return s;
  }

  function extractExpenseItem(raw, qtyInfo) {
    // "paid 1200 rs for packaging pouches" → purpose after for/untuk
    let forMatch = /\b(?:for|untuk)\s+(.+)$/i.exec(raw);
    if (forMatch && /\b(paid|pay|spent|spend|bayar|membayar)\b/i.test(raw)) {
      let f = cleanPhrase(cutAtFirst(forMatch[1], [/\s+(?:via|by|with|using|pakai|lewat)\s+/i, /\s+\d[\d.,]*\s*(?:k|rb|ribu|jt|juta|rs|usd|idr|rp)\b/i]));
      if (f) return f;
    }
    let s = raw;
    const trig = /\b(beli|membeli|bayar|membayar|belanja|spent|spend|paid|pay|bought|buy|purchased|purchase|restock|kulakan|expense(?:\s+on|\s+for)?|biaya)\b/i.exec(s);
    if (trig) s = s.slice(trig.index + trig[0].length);
    s = s.replace(/^\s*\d+(?:[.,]\d+)?\s*(?:x|×)?\s*/i, '');
    if (qtyInfo && qtyInfo.unitWord) {
      s = s.replace(new RegExp('^\\s*' + qtyInfo.unitWord.replace(/[^a-z]/gi, '') + '\\b\\s*', 'i'), '');
    }
    // Remove "for 500k" tail if present
    const amounts = findAllAmounts(s);
    let cut = s.length;
    if (amounts.length) cut = Math.min(cut, amounts[0].start);
    const tailCut = /\s+(?:for|sebesar|senilai|via|by|with|using|pakai|lewat|cash|tunai|qris|udhar)\b/i.exec(s);
    if (tailCut) cut = Math.min(cut, tailCut.index);
    s = s.slice(0, cut);
    // Remove any remaining numeric qty unit fragments (e.g. "kopi 2 kg")
    s = s.replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|grams?|liters?|litres?|ml|cups?|pcs|pieces?|packs?|boxes?|bags?|units?)\b/gi, ' ');
    s = cleanPhrase(s);
    // If item still contains a trailing "for ..." clause, trim it.
    s = s.replace(/\s+(?:for|untuk)\s+.*$/i, '').trim();
    if (!s) return 'Business expense';
    return s;
  }

  function extractRefundItem(raw) {
    const forMatch = /\b(?:for|untuk)\s+(.+)$/i.exec(raw);
    if (forMatch) {
      const f = cleanPhrase(cutAtFirst(forMatch[1], [/\s+(?:via|by|with|using|pakai|lewat)\s+/i, /\s+\d[\d.,]*\s*(?:k|rb|ribu|jt|juta|rs|usd|idr|rp)\b/i]));
      if (f) return f;
    }
    let s = raw.replace(/\b(refund(?:ed)?|refund request|money back|kembalikan dana|pengembalian dana|retur|balikin|balik dana)\b/gi, ' ');
    s = stripQuantitiesFromString(s);
    s = s.replace(/\b(to|ke|dari|from)\s+(the\s+)?(customer|pelanggan|buyer)\b/gi, ' ');
    s = cleanPhrase(s);
    if (/^(customer|pelanggan|buyer|one|a|an)$/i.test(s)) s = '';
    return s || 'customer refund';
  }

  function smartName(name) {
    const s = String(name || '').trim().replace(/\s+/g, ' ');
    if (!s) return '';
    // Keep mixed-case names as typed (e.g. "Pacific Foods LLC"); capitalise all-lower input.
    if (/[A-Z]/.test(s) && /[a-z]/.test(s)) return s;
    return titleCase(s);
  }

  function extractCustomer(raw) {
    let m = /^\s*([A-Za-z][A-Za-z .'&-]{1,42}?)\s+(?:has\s+)?(?:paid|pay|repaid|settled|cleared|returned)\b/i.exec(raw);
    if (m) {
      let name = m[1].trim();
      if (/^(i|we|please|kindly|customer|client|received|got|a|the|he|she|they|someone)$/i.test(name)) return '';
      return smartName(name);
    }
    m = /\bfrom\s+([A-Za-z][A-Za-z .'&-]{1,42}?)(?=\s+(?:for|against|towards|on|via|by|in|as|of|paid|settled)\b|[,.]|$)/i.exec(raw);
    if (m) {
      const name = m[1].trim();
      if (!/^(the\s+)?(customer|client|buyer|bank|account)$/i.test(name)) return smartName(name);
    }
    return '';
  }

  function guessExpenseSubcategory(item) {
    const s = String(item || '').toLowerCase();
    for (const [sub, keys] of Object.entries(KM.EXPENSE_SUBCATEGORIES)) {
      if (sub === 'Other') continue;
      if (keys.some((k) => s.includes(k))) return sub;
    }
    return 'Other';
  }

  function openCreditSales(state, country, customer) {
    if (!state || !Array.isArray(state.transactions)) return [];
    const credits = state.transactions.filter((t) => t.country === country && t.status === 'confirmed' && t.type === 'income' && t.paymentMethod === 'credit');
    const payments = state.transactions.filter((t) => t.country === country && t.status === 'confirmed' && t.type === 'debt_payment');
    const key = customerKey(customer);
    return credits.map((c) => {
      const paid = payments.filter((p) => p.relatedTransactionId === c.id || (!p.relatedTransactionId && customerKey(p.customer) === customerKey(c.customer))).reduce((s, p) => s + p.total, 0);
      return { tx: c, outstanding: round2(c.total - paid), customerKey: customerKey(c.customer) };
    }).filter((c) => c.outstanding > 0.005 && (!key || c.customerKey === key))
      .sort((a, b) => a.tx.date.localeCompare(b.tx.date));
  }

  /* ---------------------------------- Parser --------------------------------- */
  function parseLocal(rawInput, ctx) {
    ctx = ctx || {};
    const raw = String(rawInput === undefined || rawInput === null ? '' : rawInput).trim();
    const country = KM.COUNTRIES[ctx.country] ? ctx.country : 'ID';
    const c = KM.getCountry(country);
    const state = ctx.state || null;
    const date = ctx.date || KM.DateUtil.today();
    const lower = raw.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ');
    const result = {
      rawInput: raw, parser: 'Local rules', parserVersion: '1.0.0', adapter: 'local-rules',
      country, currency: c.currency, date,
      type: 'other', category: 'Other Transactions', description: '', item: '',
      quantity: null, unit: null, unitPrice: null, total: null, paymentMethod: c.defaultPayment, paymentMethodAssumed: false,
      taxable: false, customer: null, relatedTransactionId: null, appliedCredit: null, incoterm: null, subcategory: null,
      needsConfirmation: false, confirmationReasons: [], blockingIssues: [], assumptions: [], issues: [], missing: [],
      currencyMismatch: false, duplicateOf: null, canConfirm: false, impact: null
    };
    if (!raw) {
      result.blockingIssues.push({ field: 'input', message: 'Enter a transaction description first.' });
      result.issues.push({ field: 'input', message: 'Enter a transaction description first.', severity: 'error' });
      return result;
    }

    const addReason = (code, title, message, blocking) => {
      result.confirmationReasons.push({ code, title, message, blocking: Boolean(blocking) });
      if (blocking) {
        if (!result.blockingIssues.some((b) => b.message === message)) result.blockingIssues.push({ field: code, message });
        result.needsConfirmation = true;
      } else {
        result.needsConfirmation = true;
      }
    };
    const addIssue = (field, message, severity) => {
      result.issues.push({ field, message, severity: severity || 'warning' });
    };
    const addAssumption = (msg) => { if (!result.assumptions.includes(msg)) result.assumptions.push(msg); };

    const incotermMatch = /\b(FOB|CIF|DDP)\b/i.exec(raw);
    const incoterm = incotermMatch ? incotermMatch[1].toUpperCase() : null;
    result.incoterm = incoterm;

    const explicitCurrencies = detectExplicitCurrencies(raw);
    const hasOwnerCashPhrase = /\bbusiness cash\b/i.test(raw);

    /* ---- 1. Detect transaction type from deterministic cues ---- */
    let type = 'other';
    const isWithdrawal =
      /\b(owner|pemilik)\b[^.]*\b(withdrew|withdraw|withdrawn|drawing|draw|took|cash out|prive)\b/i.test(raw) ||
      /\b(owner|pemilik)\b[^.]*\b(personal|pribadi|pribadinya)\b/i.test(raw) ||
      /\b(ambil|menarik|tarik|pakai|gunakan)\b[^.]*\b(uang usaha|kas usaha|uang toko|kas toko|modal usaha)\b/i.test(raw) ||
      /\b(kebutuhan pribadi|keperluan pribadi|personal use|personal expense|for personal)\b/i.test(raw) ||
      /\bprive\b/i.test(raw);
    const isDeposit =
      /\b(owner|pemilik)\b[^.]*\b(added|add|deposited|deposit|injected|inject|topped up|top up|put in|setor|menyetor|tambah|menambah)\b/i.test(raw) ||
      /\b(tambah|setor|menyetor|menambah)\s+modal\b/i.test(raw) ||
      /\b(modal usaha|capital)\b[^.]*\b(added|injected|deposited|masuk)\b/i.test(raw) ||
      /\badded\b[^.]*\b(capital|modal|business cash|kas usaha)\b/i.test(raw) ||
      (/\b(added|injected|deposited)\b/i.test(raw) && /\b(business cash|kas usaha|modal)\b/i.test(lower));
    const payCue = /\b(paid|pay|pays|paying|repaid|repay|settled|settle|cleared|clear|bayar|dibayar|lunas|melunasi|pelunasan|cicilan|angsuran)\b/i.test(raw);
    const receiveCue = /\b(received|receive|terima|menerima|diterima|collected|collection|got)\b/i.test(raw);
    const debtWord = /\b(debt|debts|loan|outstanding|receivable|receivables|balance|utang|hutang|piutang|iou)\b/i.test(raw);
    const isDebt =
      (/\b(udhar|udhaar|udhaari|udhari)\b/i.test(raw) && (payCue || receiveCue || /\b(against|towards|collection|collected)\b/i.test(raw))) ||
      /\b(paid off|paid back|repaid|debt repayment|loan repayment|pelunasan|bayar utang|bayar piutang|bayar hutang|cicilan utang|angsuran utang|lunas utang)\b/i.test(raw) ||
      (payCue && debtWord) ||
      (receiveCue && /\bfrom\b/i.test(raw) && (debtWord || /\b(against|towards|outstanding|invoice|bill)\b/i.test(raw)));
    const isRefund = /\b(refund(?:ed)?|refund request|money back|kembalikan dana|pengembalian dana|retur|balikin|balik dana)\b/i.test(raw);
    const EXPENSE_VERB_RE = /\b(beli|membeli|bayar|membayar|belanja|pengeluaran|biaya|spent|spend|paid|pay|bought|buy|purchased|purchase|expense|restock|kulakan)\b/i;
    const SALE_VERB_RE = /\b(sold|sell|selling|sale|jual|terjual|menjual|penjualan|omzet|ship|shipped|shipping|export|exported|ekspor|kirim|kirimkan)\b/i;
    const isExpenseVerb = EXPENSE_VERB_RE.test(raw);
    const isSaleVerb = SALE_VERB_RE.test(raw);

    if (isWithdrawal) type = 'owner_withdrawal';
    else if (isDeposit) type = 'owner_deposit';
    else if (isDebt) type = 'debt_payment';
    else if (isRefund) type = 'refund';
    else if (isSaleVerb && isExpenseVerb) {
      // Both kinds of verbs appear (e.g. "paid 120 dollars for export packaging" vs
      // "sold 10 cups coffee, paid cash"). Whichever verb comes first decides the direction.
      const sIdx = raw.search(SALE_VERB_RE), eIdx = raw.search(EXPENSE_VERB_RE);
      type = sIdx <= eIdx ? 'income' : 'expense';
    } else if (isSaleVerb) type = 'income';
    else if (isExpenseVerb) {
      if (/\b(customer|client|buyer)\s+(paid|transferred|sent)\b/i.test(raw) && !/\bfor\b/i.test(raw)) type = 'other';
      else type = 'expense';
    }

    /* ---- 2. Extract price / quantity / amount ---- */
    const parsedUnit = parseUnitPrice(raw);
    if (parsedUnit) result.unitPrice = parsedUnit.value;
    if (incoterm) result.incoterm = incoterm;

    const qtyInfo = extractQty(raw, type, Boolean(parsedUnit));
    if (qtyInfo && qtyInfo.quantity !== null && Number.isFinite(qtyInfo.quantity)) {
      result.quantity = qtyInfo.quantity;
      result.unit = qtyInfo.unit || null;
    }

    const amounts = findAllAmounts(raw);
    const totalCands = amounts.filter((a) => {
      if (parsedUnit && overlaps(a.start, a.end, parsedUnit.start, parsedUnit.end)) return false;
      if (qtyInfo && overlaps(a.start, a.end, qtyInfo.start, qtyInfo.end)) return false;
      return a.value > 0;
    }).sort((a, b) => b.value - a.value);
    const totalCand = totalCands[0] || null;
    let statedTotal = totalCand ? round2(totalCand.value) : null;
    let unitInfo = parsedUnit;

    // "terjual 10 kopi susu 25 ribu" / "beli 3 kopi 25k": a single trailing amount after a
    // count quantity with no "for/total" cue is read as the unit price (qty × price).
    // Measure units (kg, liters) or explicit total cues ("for 300k") stay totals.
    if (!parsedUnit && (type === 'income' || type === 'expense') && qtyInfo && qtyInfo.quantity !== null && qtyInfo.quantity > 1 && totalCands.length > 0) {
      const nonQtyAmounts = amounts.filter((a) => a.value > 0 && !(qtyInfo && overlaps(a.start, a.end, qtyInfo.start, qtyInfo.end)));
      if (nonQtyAmounts.length === 1 && nonQtyAmounts[0] === totalCand && totalCand.start > qtyInfo.start) {
        const before = raw.slice(Math.max(0, totalCand.start - 18), totalCand.start).toLowerCase();
        const measureUnit = Boolean(qtyInfo.unit && ['kg', 'g', 'grams', 'gram', 'kilograms', 'kilogram', 'liters', 'liter', 'litre', 'ml'].includes(qtyInfo.unit));
        const totalCue = /\b(for|total|totaling|totalled|worth|altogether|sebesar|senilai|totalnya|habis|semua|all|costing|cost)\s*$/i.test(before) || /=\s*$/.test(before);
        if (!measureUnit && !totalCue) {
          unitInfo = { raw: totalCand.raw, value: round2(totalCand.value), currency: totalCand.currency, start: totalCand.start, end: totalCand.end, inferred: true };
          statedTotal = null;
          addAssumption('The single amount after the quantity was read as the unit price, so total = quantity × unit price. Edit the values if it was meant as the total.');
        }
      }
    }

    // Currency tokens used by unit price and total
    const usedCurrencies = new Set(explicitCurrencies);
    if (unitInfo && unitInfo.currency) usedCurrencies.add(unitInfo.currency);
    if (!unitInfo || !unitInfo.inferred) { if (totalCand && totalCand.currency) usedCurrencies.add(totalCand.currency); }
    const foreign = Array.from(usedCurrencies).filter((x) => x !== c.currency);
    if (foreign.length) {
      result.currencyMismatch = true;
      result.currency = foreign[0];
      addReason('currency_mismatch', 'Currency does not match', `The amount is in ${foreign[0]}, but the active ${c.name} workspace uses ${c.currency}. KasMate never converts or mixes currencies automatically. Switch the country workspace or enter the amount in ${c.currency}.`, true);
      addIssue('currency', `The amount is in ${foreign[0]}; the active workspace currency is ${c.currency}.`, 'error');
    }

    let unitPrice = unitInfo ? unitInfo.value : result.unitPrice;
    let qty = result.quantity;
    let total = null;
    let priceMismatch = false;

    if (type === 'income' || type === 'expense') {
      if (qty !== null && unitPrice !== null && qty > 0) {
        const computed = round2(qty * unitPrice);
        if (statedTotal !== null && Math.abs(statedTotal - computed) > 0.01) {
          priceMismatch = true;
          total = statedTotal;
          addIssue('total', `Stated total ${KM.Format.money(statedTotal, country)} does not match quantity × unit price (${KM.Format.money(computed, country)}).`, 'error');
          addReason('price_mismatch', 'Total does not match quantity × unit price', `The stated total (${KM.Format.money(statedTotal, country)}) differs from ${qty} × ${KM.Format.money(unitPrice, country)} = ${KM.Format.money(computed, country)}. Edit the values before saving.`, true);
        } else {
          total = computed;
        }
      } else if (statedTotal !== null) {
        total = statedTotal;
        if (qty !== null && qty > 0 && unitPrice === null) {
          unitPrice = round2(total / qty);
          addAssumption('Unit price was derived from total ÷ quantity.');
        }
      } else if (unitPrice !== null && qty === null) {
        total = null;
        addIssue('quantity', 'Quantity is missing, so the total cannot be calculated from the unit price.', 'error');
        addReason('missing_quantity', 'Quantity is missing', `A unit price of ${KM.Format.money(unitPrice, country)} was found, but no quantity. Add a quantity so KasMate can work out the total (unit price × quantity).`, true);
      } else if (qty !== null && unitPrice !== null && statedTotal === null) {
        total = round2(qty * unitPrice);
      }
      if (type === 'income' && qty === null && total !== null) {
        addReason('missing_quantity_info', 'Quantity not stated', 'A total was found without a quantity or unit price. Confirm that the total is correct, or edit to add the quantity breakdown.', false);
      }
      if (total === null && !priceMismatch) {
        if (!result.blockingIssues.some((b) => b.field === 'total' || b.field === 'quantity')) {
          addReason('missing_price', 'Price or total is missing', 'No price or total amount was found. Use Edit details to add the amount before saving.', true);
          addIssue('total', 'No price or total amount was found.', 'error');
        }
      }
    } else if (type === 'owner_deposit' || type === 'owner_withdrawal' || type === 'debt_payment' || type === 'refund') {
      if (statedTotal !== null) total = statedTotal;
      else {
        addReason('missing_amount', 'Amount is missing', 'No amount was found in the description. Use Edit details to add the amount before saving.', true);
        addIssue('total', 'No amount was found.', 'error');
      }
    } else {
      if (statedTotal !== null) total = statedTotal;
      addReason('unknown_type', 'Transaction type could not be determined', 'KasMate could not reliably tell whether this is a sale, expense, owner movement, or debt collection. Edit and choose the transaction type before saving.', true);
      addIssue('type', 'Transaction type could not be identified — choose one in Edit details.', 'error');
    }

    result.total = total;
    result.unitPrice = unitPrice;
    result.quantity = qty;

    /* ---- 3. Description & item extraction ---- */
    let item = '';
    if (type === 'income') item = extractSalesItem(raw, qtyInfo);
    else if (type === 'expense') item = extractExpenseItem(raw, qtyInfo);
    else if (type === 'refund') item = extractRefundItem(raw);
    else if (type === 'owner_deposit' || type === 'owner_withdrawal') item = '';
    else if (type === 'debt_payment') item = '';
    else item = cleanPhrase(stripQuantitiesFromString(raw));
    result.item = item;

    /* ---- 4. Payment method (detect, otherwise explicitly surface assumption) ---- */
    const pm = detectPayment(raw);
    let paymentMethod = pm;
    let paymentAssumed = false;
    if (!paymentMethod) {
      paymentAssumed = true;
      if (type === 'owner_deposit' || type === 'owner_withdrawal') paymentMethod = 'bank_transfer';
      else paymentMethod = c.defaultPayment;
      addAssumption(`Payment method was not stated — ${KM.PAYMENT_METHODS[paymentMethod].label} assumed. Edit if needed.`);
    }
    if (type === 'debt_payment' && paymentMethod === 'credit') {
      paymentMethod = c.defaultPayment;
      paymentAssumed = true;
      addAssumption(`Payment method was not clearly stated — ${KM.PAYMENT_METHODS[paymentMethod].label} assumed.`);
    }
    result.paymentMethod = paymentMethod;
    result.paymentMethodAssumed = paymentAssumed;

    /* ---- 5. Type-specific semantics, customer matching & descriptions ---- */
    let description = '';
    if (type === 'income') {
      const upper = /export|ship|ekspor|fob|cif|ddp/i.test(raw) && (country === 'US' || incoterm) ? true : false;
      const qtyLabel = qty !== null ? `${+qty.toFixed(2)}${result.unit ? ' ' + result.unit : ''} ` : '';
      description = upper ? `Export sale — ${qtyLabel}${item}${incoterm ? ` (${incoterm})` : ''}` : (qty !== null ? `Sold ${qtyLabel}${item}` : `Sale — ${item}`);
      description = titleFirst(description.replace(/\s+/g, ' ').trim());
      result.subcategory = upper ? 'Export sales' : 'Retail sales';
      result.taxable = country === 'US' ? false : true;
      if (/\b(non[- ]?taxable|exempt|no tax|tanpa pajak)\b/i.test(raw)) { result.taxable = false; addAssumption('Marked non-taxable based on the wording of your input.'); }
      else if (country === 'US') addAssumption('US export sales are not included in any tax estimate — tax is not modelled in US Export mode.');
      else addAssumption('Marked taxable under the current tax setting — edit if this sale is exempt.');
      if (paymentMethod === 'credit') {
        addReason('credit_sale', 'Credit sale — revenue now, cash later', 'This sale will increase revenue and customer receivables, but not available business cash until it is collected. Track the repayment as a Customer Debt transaction.', false);
        result.subcategory = upper ? 'Export sales' : 'Wholesale';
        // Try to pick up a customer name for credit sales.
        const custM = /\b(?:to|from|for)\s+([A-Za-z][A-Za-z .'&-]{1,36}?)(?:\s+(?:on|via|by|udhar|credit|tempo)\b|[,.]|$)/i.exec(raw);
        if (custM && !/^(us|usa|united states|customer)$/i.test(custM[1].trim())) result.customer = smartName(custM[1].trim());
      }
      if (GENERIC_ITEMS.includes(item.toLowerCase()) || item.length < 2) {
        addReason('ambiguous_description', 'Description is vague', `“${item}” is too generic to identify what was sold. Confirm or edit the description so the sales record is useful later.`, false);
      }
    } else if (type === 'expense') {
      description = titleFirst(item);
      result.subcategory = guessExpenseSubcategory(item);
      result.taxable = false;
      if (country === 'US' || /\bexport\b/i.test(item)) result.subcategory = guessExpenseSubcategory(item) === 'Other' ? 'Logistics' : guessExpenseSubcategory(item);
      if (GENERIC_ITEMS.includes(item.toLowerCase()) || item.length < 2) {
        addReason('ambiguous_description', 'Description is vague', `“${item}” is too generic to know what the business paid for. Confirm or edit the description.`, false);
      }
      if (/\b(personal|pribadi|keluarga|family|liburan|holiday|baju|handphone|hp baru|shopping)\b/i.test(raw)) {
        addReason('possibly_personal', 'Possibly personal, not business', 'This expense mentions a personal-sounding purpose. Confirm it is genuinely business-related, or edit the type to Personal Withdrawal so it is not counted as a business expense.', false);
      }
    } else if (type === 'owner_deposit') {
      description = 'Owner deposit — business cash';
      result.customer = 'Owner';
      result.taxable = false;
      addReason('owner_deposit', 'Owner deposit — equity, not revenue', 'Money added by the owner increases business cash and owner equity. It is never sales revenue or taxable sales. Confirm to record it as an Owner Deposit.', false);
    } else if (type === 'owner_withdrawal') {
      description = 'Owner withdrawal — personal use';
      result.customer = 'Owner';
      result.taxable = false;
      addReason('owner_withdrawal', 'Personal withdrawal — not a business expense', 'Money taken from the business for personal use reduces business cash and owner equity. It is not a business expense and never taxable sales.', false);
    } else if (type === 'refund') {
      description = `Refund — ${item}`;
      result.taxable = country === 'US' ? false : true;
      result.subcategory = 'Refund';
      addReason('refund', 'Refund — reduces revenue, not an expense', `Confirm this refund of ${total !== null ? KM.Format.money(total, country) : 'the stated amount'}. It reduces revenue and cash. ${country === 'US' ? 'US income tax is not modelled in this workspace.' : 'Taxable refunds also reduce taxable revenue.'} Edit “Taxable” if the original sale was non-taxable.`, false);
      addAssumption(country === 'US' ? 'Refund marked non-taxable; US tax is not modelled.' : 'Refund assumed taxable because it relates to sales — edit if the original sale was non-taxable.');
    } else if (type === 'debt_payment') {
      const customer = extractCustomer(raw);
      result.customer = customer || null;
      result.taxable = false;
      result.subcategory = 'Receivable collection';
      const open = openCreditSales(state, country, customer);
      if (!customer) {
        addReason('debt_no_customer', 'Customer name missing', 'A debt repayment must be linked to a customer with an open credit sale. Use Edit details to add the customer, or change the type if this is actually a new sale.', true);
        addIssue('customer', 'Customer name could not be identified for the debt repayment.', 'error');
      } else if (!open.length) {
        addReason('debt_no_open_credit', 'No open credit sale found', `No unpaid credit sale was found for ${customer}. A customer debt repayment can only be recorded against an open credit sale; it must never be treated as new revenue. If the debt was already settled, do not record it again.`, true);
        addIssue('relatedTransactionId', `No open credit sale found for ${customer}.`, 'error');
      } else {
        const target = open.find((o) => total !== null && total <= o.outstanding + 0.005) || open[0];
        result.relatedTransactionId = target.tx.id;
        result.appliedCredit = { id: target.tx.id, description: target.tx.description, date: target.tx.date, total: target.tx.total, outstanding: target.outstanding };
        if (total !== null && total > target.outstanding + 0.005) {
          addReason('debt_exceeds_outstanding', 'Amount exceeds outstanding balance', `${customer}'s open credit sale has ${KM.Format.money(target.outstanding, country)} outstanding, but the input says ${KM.Format.money(total, country)}. Edit the amount or check whether the excess is a new sale.`, true);
          addIssue('total', `Amount exceeds ${customer}'s open balance of ${KM.Format.money(target.outstanding, country)}.`, 'error');
        }
        addReason('debt_payment', 'Customer debt repayment — not new revenue', `This collects an open receivable from ${customer} (${KM.Format.money(target.outstanding, country)} outstanding from ${target.tx.description}). It increases cash and reduces the receivable, but adds nothing to revenue or taxable sales.`, false);
      }
      description = `${/\budhar|udhaar|udhaari|udhari\b/i.test(raw) ? 'Udhar repayment' : 'Customer debt repayment'} — ${customer || 'customer'}`;
    } else {
      description = titleFirst(item || raw.slice(0, 80));
      result.subcategory = 'Unclassified';
    }
    result.type = type;
    result.category = KM.CATEGORY_BY_TYPE[type] || 'Other Transactions';
    result.description = description.slice(0, 220);
    result.taxable = (type === 'income' || type === 'refund') ? Boolean(result.taxable) : false;

    /* ---- 6. General safety checks: vague / duplicate ---- */
    if (type !== 'other' && type !== 'owner_deposit' && type !== 'owner_withdrawal' && type !== 'debt_payment' && (result.description.length < 4 || GENERIC_ITEMS.includes(item.toLowerCase()))) {
      if (!result.confirmationReasons.some((r) => r.code === 'ambiguous_description')) {
        addReason('ambiguous_description', 'Description is vague', 'The description is too generic to be a reliable financial record. Confirm or edit the description.', false);
      }
    }

    if (type !== 'other' && total !== null && total > 0 && !priceMismatch) {
      const candidate = { country, type, date, description: result.description, total, quantity: qty, unitPrice: unitPrice, paymentMethod };
      const dup = state ? KM.Transactions.findDuplicate(state, candidate) : null;
      if (dup) {
        result.duplicateOf = dup.id;
        addReason('duplicate', 'Possible duplicate transaction', `This looks identical to ${dup.id} (${dup.description}, ${KM.Format.money(dup.total, country)}, ${KM.DateUtil.format(dup.date)}). Duplicate records distort your cashbook and tax estimate. Edit the details (for example, the date or description) if this is a separate transaction.`, true);
        addIssue('duplicate', `Possible duplicate of ${dup.id}.`, 'error');
      }
    }

    /* ---- 7. Financial impact preview (computed from the deterministic rules) ---- */
    const t = total || 0;
    const imp = { cash: 0, revenue: 0, expenses: 0, taxableSales: 0, receivables: 0 };
    if (type === 'income') {
      imp.cash = paymentMethod === 'credit' ? 0 : t;
      imp.revenue = t;
      imp.taxableSales = result.taxable ? t : 0;
      if (paymentMethod === 'credit') imp.receivables = t;
    } else if (type === 'expense') {
      imp.cash = -t; imp.expenses = t;
    } else if (type === 'owner_deposit') {
      imp.cash = t;
    } else if (type === 'owner_withdrawal') {
      imp.cash = -t;
    } else if (type === 'debt_payment') {
      imp.cash = t; imp.receivables = -t;
    } else if (type === 'refund') {
      imp.cash = -t; imp.revenue = -t; imp.taxableSales = result.taxable ? -t : 0;
    }
    result.impact = imp;

    /* ---- 8. Suggested interpretation ---- */
    let suggestion = '';
    if (type === 'income') suggestion = `Record as Sales · ${result.taxable ? 'taxable' : 'non-taxable'} · ${KM.PAYMENT_METHODS[paymentMethod].label}`;
    else if (type === 'expense') suggestion = `Record as Business Expense · ${result.subcategory || 'Other'} · non-taxable`;
    else if (type === 'owner_deposit') suggestion = 'Record as Owner Deposit (equity) · not revenue · excluded from taxable sales';
    else if (type === 'owner_withdrawal') suggestion = 'Record as Personal Withdrawal · not a business expense · excluded from taxable sales';
    else if (type === 'debt_payment') suggestion = result.appliedCredit ? `Apply to open credit sale ${result.appliedCredit.id} (${KM.DateUtil.format(result.appliedCredit.date)}) · not revenue` : 'Record as Customer Debt repayment linked to an open credit sale · not revenue';
    else if (type === 'refund') suggestion = `Record as Refund · reduces revenue and cash · ${result.taxable ? 'reduces taxable sales' : 'non-taxable'}`;
    else suggestion = 'Choose the correct transaction type in Edit before saving';
    result.suggestion = suggestion;

    const seenMissing = new Set();
    if (type === 'income') {
      if (qty === null) seenMissing.add('quantity');
      if (unitPrice === null) seenMissing.add('unitPrice');
    }
    if (total === null) seenMissing.add('total');
    if (type === 'debt_payment' && !result.relatedTransactionId) seenMissing.add('relatedCreditSale');
    if (type === 'other') seenMissing.add('type');
    result.missing = Array.from(seenMissing);
    result.needsConfirmation = result.needsConfirmation || result.blockingIssues.length > 0;
    result.canConfirm = !result.blockingIssues.length && total !== null && total > 0 && type !== 'other' && !priceMismatch;
    return result;
  }

  /* Adapter seam: the local rules engine is the only active adapter. */
  const adapters = {
    'local-rules': {
      name: 'Local rules',
      description: 'Plain pattern matching and fixed rules. No external AI model is connected.',
      extract: parseLocal
    }
    // Future: an "adaption-labs" adapter could implement extract(input, ctx) and return the same draft shape.
  };

  KM.Parser = {
    version: '1.0.0',
    activeAdapter: 'local-rules',
    adapters,
    parse(input, ctx) {
      const adapter = adapters[this.activeAdapter] || adapters['local-rules'];
      return adapter.extract(input, ctx || {});
    },
    helpers: { parseNumber, findAllAmounts, openCreditSales, customerKey, detectPayment }
  };
})();
