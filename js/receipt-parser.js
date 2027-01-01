/* KasMate — Dedicated receipt parser (deterministic, local-only)
 * Separates structured document understanding from the natural-language
 * transaction parser in js/parser.js. Tesseract.js only supplies raw text and
 * word/line confidence; every field below is derived with fixed rules.
 */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});

  const VERSION = '1.0.0';
  const LOW_WORD_CONFIDENCE = 65;
  const LOW_OVERALL_CONFIDENCE = 50;
  const LOW_UNLABELLED_CONFIDENCE = 70;
  const CURRENCY_PREFIX = '(?:rp\\.?|idr|inr|usd|rs\\.?|₹|\\$)';
  const MONEY_RE = new RegExp(
    '(?:' + CURRENCY_PREFIX + '\\s*)?' +
    '(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?|\\d[\\d.,]*)' +
    '\\s*(k|rb|ribu|thousand|jt|juta|million|rupiah|rupees?|dollars?|rp\\.?|idr|inr|usd|rs\\.?)?(?![A-Za-z0-9])',
    'gi'
  );
  const MULTIPLIERS = { k: 1e3, rb: 1e3, ribu: 1e3, thousand: 1e3, jt: 1e6, juta: 1e6, million: 1e6 };

  const MONTHS = {
    jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2, mar: 3, march: 3, maret: 3,
    apr: 4, april: 4, mei: 5, may: 5, jun: 6, june: 6, juni: 6, jul: 7, july: 7, juli: 7,
    aug: 8, august: 8, agustus: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, october: 10, oktober: 10,
    nov: 11, november: 11, nop: 11, nopember: 11, dec: 12, december: 12, des: 12, desember: 12
  };

  const RE_SUBTOTAL = /\b(?:sub[\s-]*total|subtotal|jumlah\s+(?:sebelum|item|barang)|dpp)\b/i;
  const RE_TAX = /\b(?:tax|pajak|ppn|gst|vat|pb\s*1|service\s+charge|biaya\s+layanan|service\s+tax)\b/i;
  const RE_INCL_TAX = /\b(?:incl\.?|including|termasuk|sudah\s+termasuk|include\s+tax)\s*(?:tax|pajak|ppn|gst|vat)\b/i;
  const RE_DISCOUNT = /\b(?:discount|diskon|potongan|voucher|promo|hemat)\b/i;
  const RE_TOTAL_STRONG = /\b(?:grand[\s-]*total|total\s*(?:amount|due|bayar|belanja|harga|tagihan|pembayaran|keseluruhan|akhir|net|price)|amount\s+due|balance\s+due|total\s+to\s+pay|jumlah\s*(?:bayar|total|tagihan|harga|yang\s+harus\s+dibayar)|net[\s-]*total|nett[\s-]*total|total\s+akhir|total\s+pembayaran|total\s+tagihan|total\s+keseluruhan)\b/i;
  const RE_TOTAL_PLAIN = /^\s*(?:total|jumlah|tagihan|amount)\b/i;
  const RE_TOTAL_QTY = /\btotal\s*(?:qty|quantity|items?|pcs|unit|barang)\b/i;
  const RE_CHANGE = /\b(?:change|kembalian|uang\s+kembali|kembali\s+uang)\b/i;
  const RE_PAYMENT_LINE = /\b(?:cash|tunai[li1]?|tender(?:ed)?|payment|pembayaran|bayar|qris|debit|credit\s*card|credit|kartu|card|transfer|bank|gopay|go-pay|ovo|dana|shopeepay|shopee\s*pay|linkaja|link\s*aja|visa|mastercard|upi|gpay|phonepe|paytm|ewallet|e-wallet)\b/i;
  const RE_ADDRESS_LINE = /\b(?:j[l1i!|]\.?(?=\s+[a-z0-9])|jalan|street|avenue|ave\.?|blvd\.?|boulevard|road|rd\.?|alamat|address|rt\.?\s*\d|rw\.?\s*\d|kel\.?\s+[a-z]|kec\.?\s+[a-z]|kode\s*pos|postal\s*code|zip\s*code|gedung|ruko|komp\.?|suite|floor|lt\.?\s*\d)\b/i;
  const RE_PHONE_LINE = /\b(?:telp?\.?|telpon|telepon|phone|fax|whatsapp|wa\s*[:\-+]|hp\s*[:\-+]|call\s*[:\-+]|hub\.?\s*[:\-+])\b|\+?\d{2,4}[-.\s]?\d{3,4}[-.\s]?\d{3,4}(?:[-.\s]?\d{1,4})?/i;
  const RE_REF_LINE = /\b(?:transaksi|transaction|trx|txn|referensi|reference|no\.?\s*(?:transaksi|transaction|trx|txn|nota|struk|receipt|invoice|inv|order|ref|referensi|faktur|kwitansi|bill|meja|table|antrian|queue|id)|invoice\s*(?:no|number|id|#)|inv[\/\s-]|receipt\s*(?:no|number|id|#)|order\s*(?:no|number|id|#)|ref(?:erensi|erence)?\s*[:#\-]|table\s*(?:no|#|:)?\s*\d|meja\s*(?:no|#|:)?\s*\d|kasir|cashier|operator|server|waiter|customer|pelanggan|bill\s*to|ship\s*to|npwp|gstin|member\s*(?:id|no|#|:)|poin\b|points?\b)\b/i;
  const RE_TABLE_HEADER = /\b(?:item|items|produk|product|menu|barang|description|deskripsi|nama\s+barang|nama\s+item)\b.*\b(?:qty|quantity|jml|jumlah|harga|price|unit|subtotal|total|amount)\b|\b(?:qty|quantity|jml)\b.*\b(?:item|produk|product|menu|harga|price|total|amount)\b/i;
  const RE_DATE_TIME_ONLY = /^\s*(?:date|tanggal|tgl\.?|issued|invoice\s+date|receipt\s+date|waktu|time|jam|transaction\s+date)?\s*[:\-]?\s*(?:\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2}|\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4}|\d{1,2}[\s-]+[A-Za-z]{3,9}[\s,.-]+\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)?\s*$/i;
  const RE_META_LINE = /\b(?:telp|telpon|phone|whatsapp|wa\s*:|invoice\s*(?:no|number|#)|inv[\/\s-]|no\.?\s*(?:nota|struk|receipt|invoice)|ref\b|npwp|gstin|table|meja|order\s*(?:no|#)|member|poin|point|date|tanggal|tgl\b|kasir|cashier|jl\.?|j1\.?|jalan|street|address|alamat|terima\s+kasih|thank\s+you)\b/i;
  const RE_HARD_META = /\b(?:telp|telpon|phone|whatsapp|wa\s*:|npwp|gstin|jl\.?|j1\.?|jalan|address|alamat|invoice\s*(?:no|number|#)|no\.?\s*(?:nota|struk|receipt|invoice|transaksi|transaction|trx|txn)|transaksi|transaction|trx|txn)\b/i;
  const RE_ITEM_REJECT = /^(?:receipt|struk|nota|invoice|faktur|tax\s+invoice|sales\s+receipt|purchase\s+receipt|payment\s+receipt|bukti\s+setor|bukti\s+penarikan|setoran\s+modal|penarikan\s+pribadi|owner|pemilik|prive|sub[\s-]*total|subtotal|grand\s*total|total|jumlah|pajak|tax|ppn|gst|vat|diskon|discount|change|kembalian|cash|tunai[li1]?|tender(?:ed)?|paid|bayar|qris|date|tanggal|tgl|waktu|time|telp|phone|fax|whatsapp|npwp|gstin|j[l1i!|]\.?|jalan|street|address|alamat|transaksi|transaction|trx|txn|ref(?:erensi|erence)?|order|table|meja|kasir|cashier|customer|pelanggan|operator|member|poin|thank\s+you|terima\s+kasih)\b/i;

  const RE_SALES = /\b(?:sales?\s+receipt|sales?\s+invoice|nota\s+penjualan|struk\s+penjualan|bukti\s+penjualan|penjualan|terjual|menjual|jual|sold|customer\s+receipt|bill\s+to|diterima\s+dari|pembayaran\s+diterima|uang\s+masuk|received\s+from)\b/i;
  const RE_PURCHASE = /\b(?:purchase\s+(?:receipt|order|invoice)|struk\s+pembelian|nota\s+pembelian|bukti\s+pembelian|supplier\s+invoice|supplier|vendor|paid\s+to|pembayaran\s+kepada|bayar\s+kepada|tagihan\s+dari|pembelian|membeli|beli|belanja|pengeluaran|expense|biaya|purchase)\b/i;
  const RE_REFUND = /\b(?:refund(?:ed)?|pengembalian\s+dana|retur|kembalikan\s+dana|money\s+back)\b/i;
  const RE_OWNER_DEPOSIT = /\b(?:setoran\s+modal|setor\s+modal|tambah\s+modal|penambahan\s+modal|modal\s+usaha|owner(?:\s+'s)?\s+(?:capital\s+deposit|deposit|added\s+(?:funds|money|capital))|pemilik\s+(?:menyetor|menambah|setor|tambah)|owner\s+deposit)\b/i;
  const RE_OWNER_WITHDRAWAL = /\b(?:penarikan\s+(?:pribadi|prive|pemilik)|prive|tarik\s+uang\s+(?:usaha|toko)|ambil\s+uang\s+(?:usaha|toko)|owner\s+(?:withdrawal|withdrew|took)|pemilik\s+(?:menarik|mengambil)|personal\s+withdrawal|untuk\s+kebutuhan\s+pribadi)\b/i;

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function approx(a, b, tolerance) {
    if (a === null || a === undefined || b === null || b === undefined) return false;
    const tol = tolerance !== undefined ? tolerance : Math.max(0.01, Math.abs(Number(b)) * 0.0002);
    return Math.abs(Number(a) - Number(b)) <= tol;
  }
  function titleFirst(s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function normKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function pad(n) { return ' '.repeat(Math.max(0, Number(n) || 0)); }

  /* ---------------------------- Text normalisation --------------------------- */
  function normalizeText(raw) {
    let t = String(raw === undefined || raw === null ? '' : raw);
    t = t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u00A0\u200B-\u200F]/g, ' ');
    t = t.replace(/[ \t]+/g, ' ');
    const out = [];
    let blank = 0;
    t.split('\n').forEach((l) => {
      const line = l.trim().replace(/^[*•\-–—]+|[*•\-–—]+$/g, '').replace(/\s+/g, ' ').trim();
      if (!line) { blank += 1; if (blank <= 1 && out.length) out.push(''); return; }
      blank = 0;
      out.push(line);
    });
    return out.join('\n').trim();
  }

  /* Blank out non-money numeric tokens (dates, times, percentages, document
   * numbers, phone numbers) while preserving string offsets for field mapping. */
  function maskNonMoney(line) {
    let s = String(line || '');
    const mask = (re) => { s = s.replace(re, (m) => ' '.repeat(m.length)); };
    mask(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g);
    mask(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g);
    mask(/(?:\+\d{1,3}[-.\s]?)?(?:\(\d{2,4}\)[-.\s]?|\d{2,4}[-.\s])\d{3,4}[-.\s]\d{3,4}(?:[-.\s]?\d{1,4})?/g);
    mask(/\b\d+(?:[.,]\d+)?\s*%/g);
    mask(/\b(?:no\.?|number|inv(?:oice)?|order|ref(?:erensi|erence)?|transaksi|transaction|trx|txn|struk|nota|receipt|member|table|meja)\s*[:#\-]?\s*(?=[A-Z0-9-]*\d)[A-Z0-9-]{2,}/gi);
    return s;
  }

  /* Parse localized numbers: 20.000, 20,000, 1.250.000, 1,25,000, 20.000,00,
   * 20k, 150 ribu, $12.50, 3,000.50 */
  function parseMoney(raw, suffix) {
    if (raw === undefined || raw === null) return null;
    let s = String(raw).replace(new RegExp('^' + CURRENCY_PREFIX + '\\s*', 'i'), '')
      .replace(/\s+/g, '').replace(/[^\d.,]/g, '');
    if (!s) return null;
    const mult = MULTIPLIERS[String(suffix || '').toLowerCase().replace(/\.$/, '')] || 1;
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    let value;
    if (lastDot >= 0 && lastComma >= 0) {
      if (lastComma > lastDot && s.length - lastComma - 1 <= 2) {
        value = parseFloat(s.replace(/\./g, '').replace(',', '.'));
      } else if (lastDot > lastComma && s.length - lastDot - 1 <= 2) {
        value = parseFloat(s.replace(/,/g, ''));
      } else {
        value = parseFloat(s.replace(/[.,]/g, ''));
      }
    } else if (lastComma >= 0) {
      const parts = s.split(',');
      const grouped = parts.length > 2 || (parts.length === 2 && parts[1].length === 3);
      value = grouped ? parseFloat(parts.join('')) : parseFloat(s.replace(',', '.'));
    } else if (lastDot >= 0) {
      const parts = s.split('.');
      const grouped = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && mult === 1);
      value = grouped ? parseFloat(parts.join('')) : parseFloat(s);
    } else {
      value = parseFloat(s);
    }
    if (!Number.isFinite(value)) return null;
    return round2(value * mult);
  }

  function findAmounts(line) {
    const masked = maskNonMoney(line);
    const out = [];
    // Detect OCR-split thousand groups like "Rp25 000" or "Rp6 600" without
    // altering the original line string.
    const normalizedForMoney = masked.replace(
      new RegExp('(' + CURRENCY_PREFIX + '\\s*)(\\d{1,3})\\s+(\\d{3})(?!\\d)', 'gi'),
      (m, pre, a, b) => `${pre}${a}.${b}`
    );
    const re = new RegExp(MONEY_RE.source, 'gi');
    let m;
    while ((m = re.exec(normalizedForMoney)) !== null) {
      const value = parseMoney(m[1], m[2]);
      if (value === null || !Number.isFinite(value) || value <= 0) continue;
      const prefixEnd = Math.max(0, m[0].length - m[1].length - (m[2] ? m[2].length : 0));
      const prefix = m[0].slice(0, prefixEnd).trim();
      const curMatch = /(rp\.?|idr|inr|usd|rs\.?|₹|\$)/i.exec(prefix + ' ' + (m[2] || ''));
      const currency = curMatch ? currencyCode(curMatch[1]) : null;
      const hasCurrency = Boolean(currency);
      const hasSeparator = /[.,]/.test(m[1]);
      const isSmallInt = !hasCurrency && !hasSeparator && !m[2] && /^\d{1,3}$/.test(m[1]) && value > 0 && value <= 999;
      out.push({
        raw: line.slice(m.index, m.index + m[0].length).trim(),
        value,
        currency,
        hasCurrency,
        hasSeparator,
        isSmallInt,
        start: m.index,
        end: m.index + m[0].length
      });
    }
    return out;
  }

  function currencyCode(token) {
    const k = String(token || '').toLowerCase().replace(/\.$/, '');
    if (k === 'rp' || k === 'idr' || k === 'rupiah') return 'IDR';
    if (k === 'inr' || k === 'rs' || k === 'rupee' || k === 'rupees' || k === '₹') return 'INR';
    if (k === 'usd' || k === 'dollar' || k === 'dollars' || k === '$') return 'USD';
    return null;
  }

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

  /* --------------------------------- Dates ---------------------------------- */
  const currentYear = new Date().getFullYear();
  function validYmd(y, m, d) {
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return false;
    if (y < 1990 || y > currentYear + 1) return false;
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function isoOf(y, m, d) { return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  function expandYear(raw) {
    const n = Number(raw);
    if (String(raw).length === 4) return n;
    return n <= currentYear % 100 + 1 ? 2000 + n : 1900 + n;
  }
  function findDatesInString(s, country) {
    const out = [];
    const push = (iso, raw, ambiguous, note) => {
      if (iso && !out.some((x) => x.iso === iso && x.raw === raw)) out.push({ iso, raw, ambiguous: Boolean(ambiguous), note: note || '' });
    };
    let m;
    const reIso = /\b(19\d{2}|20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/g;
    while ((m = reIso.exec(s)) !== null) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (validYmd(y, mo, d)) push(isoOf(y, mo, d), m[0], false, '');
    }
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
    const lines = String(cleanText || '').split('\n');
    const labelRe = /^\s*(?:date|tanggal|tgl\.?|issued|invoice\s+date|receipt\s+date|waktu|transaction\s+date)\b\s*[:\-]?\s*(.+)$/i;
    const labelled = [];
    lines.forEach((line) => {
      const m = labelRe.exec(line);
      if (m) findDatesInString(m[1], country).forEach((d) => labelled.push(d));
    });
    const pool = labelled.length ? labelled : findDatesInString(cleanText, country);
    if (!pool.length) {
      return { value: null, raw: null, status: 'missing', note: 'No date was recognised on the image — today’s date is used as a placeholder. Verify or edit it.', candidates: [] };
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

  /* -------------------------------- Merchant -------------------------------- */
  const MERCHANT_SKIP = /\b(receipt|struk|nota|invoice|faktur|tax\s+invoice|tanggal|date|time|waktu|kasir|cashier|telp|telpon|phone|whatsapp|wa\b|jl\.?|jalan|street|st\.?|road|rd\.?|no\.?|table|meja|order|member|npwp|gstin|bill\s+to|ship\s+to|customer|thank\s+you|terima\s+kasih|www\.|http|email|@|total|subtotal|sub\s*total|grand\s+total|tunai|cash|change|kembalian|qris|debit|credit|card|bank|transfer|po\s*#|ref\b|harga|jumlah|pajak|tax|diskon|discount|items?|qty|quantity|halaman|page)\b/i;
  const MERCHANT_LABEL = /^\s*(?:merchant|supplier|vendor|store|shop|toko|penjual|seller|sold\s+by|issued\s+by|dari|from|nama\s+toko|nama\s+usaha|warung|restaurant|resto)\s*[:\-]\s*(.+)$/i;
  const MERCHANT_HARD_SKIP = /^\s*(?:receipt|struk|nota|invoice|faktur|tax\s+invoice|sales\s+receipt|purchase\s+receipt|payment\s+receipt|bukti|owner|pemilik|setoran|penarikan|prive|tanggal|tgl\.?|date|waktu|time|jam|kasir|cashier|telp\.?|telpon|phone|whatsapp|wa\s*:|jl\.?|jalan|address|alamat|npwp|gstin|table|meja|order|no\.?\s*(?:nota|struk|invoice|receipt)|ref\b|po\s*#|member|poin|point|customer|bill\s+to|ship\s+to|www\.|https?:|@)/i;
  const MERCHANT_META_ANYWHERE = /\b(?:tanggal|tgl\.?|telp\.?|telpon|phone|whatsapp|npwp|gstin|invoice\s*(?:no|number)|no\.?\s*(?:nota|struk|invoice|receipt))\b/i;

  function looksLikeMerchantLine(line) {
    if (!line || line.length < 2 || line.length > 72) return false;
    const letters = (line.match(/[A-Za-z]/g) || []).length;
    const digits = (line.match(/\d/g) || []).length;
    if (letters < 2 || letters < digits) return false;
    if (MERCHANT_HARD_SKIP.test(line) || MERCHANT_META_ANYWHERE.test(line)) return false;
    if (MERCHANT_SKIP.test(line) && letters <= 12) return false;
    if (/^[\d\s.,:\/-]+$/.test(line) || /[@]/.test(line) || /^https?:/i.test(line)) return false;
    return true;
  }
  function cleanMerchantName(s) {
    return String(s || '').replace(/\s+/g, ' ').replace(/^[\s:;,\-–—]+|[\s:;,\-–—]+$/g, '').slice(0, 80);
  }
  function detectMerchant(cleanText) {
    const lines = String(cleanText || '').split('\n').map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < Math.min(lines.length, 16); i++) {
      const m = MERCHANT_LABEL.exec(lines[i]);
      if (m) {
        const name = cleanMerchantName(m[1]);
        if (name && looksLikeMerchantLine(name)) return { value: name, raw: lines[i], lineIndex: i, status: 'ok', note: 'Read from a labelled merchant/supplier field.' };
      }
    }
    for (let i = 0; i < Math.min(lines.length, 8); i++) {
      const line = lines[i];
      if (!looksLikeMerchantLine(line)) continue;
      if (/\d{4,}/.test(line) && /\d[\d.,]{3,}/.test(line)) continue;
      const name = cleanMerchantName(line);
      if (!name) continue;
      return {
        value: name, raw: line, lineIndex: i,
        status: i < 4 ? 'ok' : 'verify',
        note: i < 4 ? 'Taken from the top of the document.' : 'Taken from the top of the receipt — please check this is the merchant/supplier.'
      };
    }
    return { value: null, raw: null, lineIndex: null, status: 'missing', note: 'No merchant or supplier name could be identified.' };
  }

  /* ------------------------------ Line classes ------------------------------ */
  function isMetadataLine(line, amounts) {
    if (RE_TABLE_HEADER.test(line)) return true;
    if (RE_DATE_TIME_ONLY.test(line)) return true;
    if (RE_ADDRESS_LINE.test(line)) return true;
    if (RE_REF_LINE.test(line)) return true;
    if (RE_HARD_META.test(line)) return true;
    if (RE_PHONE_LINE.test(line) && !(amounts && amounts.some((a) => a.hasCurrency))) return true;
    if (RE_META_LINE.test(line) && !(amounts && amounts.length)) return true;
    return false;
  }

  function classifyLine(line, amounts) {
    if (RE_CHANGE.test(line)) return 'change';
    if (RE_TOTAL_QTY.test(line) && !amounts.some((a) => a.currency)) return 'qty';
    if (RE_SUBTOTAL.test(line)) return 'subtotal';
    if (RE_TOTAL_STRONG.test(line)) return 'total-strong';
    if (RE_INCL_TAX.test(line)) return 'total-strong';
    if (RE_TAX.test(line)) return 'tax';
    if (RE_DISCOUNT.test(line)) return 'discount';
    if (RE_TOTAL_PLAIN.test(line)) return 'total-plain';
    if (RE_PAYMENT_LINE.test(line)) return 'payment';
    if (isMetadataLine(line, amounts)) return 'meta';
    return 'item';
  }

  /* --------------------------- Item row extraction -------------------------- */
  function cleanItemName(s) {
    return String(s || '')
      .replace(/[=*•]/g, ' ')
      .replace(/^[\s\-–—:;,.]+|[\s\-–—:;,.]+$/g, '')
      .replace(new RegExp('(?:^|\\s)' + CURRENCY_PREFIX + '\\s*$', 'i'), '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  let itemSeq = 0;
  function nextItemId(lineIndex) {
    itemSeq += 1;
    return `ri-${lineIndex !== null && lineIndex !== undefined ? lineIndex : 'm'}-${itemSeq}`;
  }

  function extractionStatusFrom(status, qty, unitPrice, lineTotal) {
    if (qty === null || qty === undefined || unitPrice === null || unitPrice === undefined || lineTotal === null || lineTotal === undefined) return 'missing';
    if (status === 'verify' || status === 'needs_review') return 'needs_review';
    return 'verified';
  }

  function serializeItem(it, idx) {
    const meta = (it && it._meta) || {};
    const qty = it && it.quantity !== null && it.quantity !== undefined && it.quantity !== '' ? Number(it.quantity) : null;
    const unitPrice = it && it.unitPrice !== null && it.unitPrice !== undefined && it.unitPrice !== '' ? Number(it.unitPrice) : null;
    const lineTotal = it && it.lineTotal !== null && it.lineTotal !== undefined && it.lineTotal !== '' ? Number(it.lineTotal) : null;
    const rawStatus = it && it.extractionStatus ? it.extractionStatus : (meta.status || 'ok');
    return {
      id: (it && it.id) || nextItemId(idx),
      name: String(it && (it.name || it.description) || '').trim().slice(0, 120),
      quantity: Number.isFinite(qty) ? qty : null,
      unitPrice: Number.isFinite(unitPrice) ? round2(unitPrice) : null,
      lineTotal: Number.isFinite(lineTotal) ? round2(lineTotal) : null,
      extractionStatus: extractionStatusFrom(rawStatus, qty, unitPrice, lineTotal),
      rawText: String((it && it.rawText) || meta.raw || '').slice(0, 220),
      manuallyVerified: Boolean(it && it.manuallyVerified)
    };
  }

  function makeItem(data) {
    const item = { name: data.name, quantity: data.quantity, unitPrice: data.unitPrice, lineTotal: data.lineTotal };
    const status = data.status || 'ok';
    const exStatus = data.extractionStatus || extractionStatusFrom(status, data.quantity, data.unitPrice, data.lineTotal);
    const meta = {
      raw: data.raw || '',
      lineIndex: data.lineIndex,
      explicitQty: Boolean(data.explicitQty),
      consistent: data.consistent !== false,
      currency: data.currency || null,
      status,
      note: data.note || ''
    };
    Object.defineProperty(item, '_meta', { value: meta, enumerable: false, configurable: true });
    Object.defineProperty(item, 'id', { value: data.id || nextItemId(data.lineIndex), enumerable: false, configurable: true, writable: true });
    Object.defineProperty(item, 'rawText', { value: data.rawText || data.raw || '', enumerable: false, configurable: true, writable: true });
    Object.defineProperty(item, 'manuallyVerified', { value: Boolean(data.manuallyVerified), enumerable: false, configurable: true, writable: true });
    Object.defineProperty(item, 'extractionStatus', {
      get() { return this.manuallyVerified ? 'verified' : extractionStatusFrom(meta.status, this.quantity, this.unitPrice, this.lineTotal); },
      enumerable: false, configurable: true
    });
    void exStatus;
    return item;
  }

  /* Locate a quantity marker and blank it out so its number is not read as a price. */
  function findQtyMarker(line) {
    const re = /\b(\d{1,4}(?:[.,]\d+)?)\s*([x×@])\s*/gi;
    let m;
    while ((m = re.exec(line)) !== null) {
      const qty = parseMoney(m[1], '');
      if (qty === null || qty <= 0 || qty > 9999) continue;
      return { qty, start: m.index, end: m.index + m[0].length, explicit: true, raw: m[0].trim() };
    }
    // "1 Iced Coffee Latte 20,000" — leading integer before a word, no x/@ marker.
    const lead = /^\s*(\d{1,3})\s+(?=[A-Za-z])/.exec(line);
    if (lead) {
      const qty = Number(lead[1]);
      if (qty > 0 && qty <= 999 && findAmounts(line).length) {
        return { qty, start: lead.index, end: lead.index + lead[0].length, explicit: false, raw: lead[1] };
      }
    }
    return null;
  }

  /* Detect a standalone numeric quantity token sitting between the item name
   * and separate price columns (e.g. "Iced Coffee Latte  1  Rp20.000  Rp20.000"). */
  function isStandaloneQtyToken(tok, priceTokens) {
    if (!tok || !tok.isSmallInt) return false;
    if (!priceTokens || !priceTokens.length) return false;
    return priceTokens.every((p) => p.hasCurrency || p.hasSeparator || p.value >= Math.max(100, tok.value * 10));
  }

  function parseItemLine(line, lineIndex, opts) {
    opts = opts || {};
    const masked = maskNonMoney(line);
    const qtyMarker = findQtyMarker(masked);
    const allAmounts = findAmounts(line);
    let amounts = allAmounts.filter((a) => !(qtyMarker && a.start >= qtyMarker.start && a.end <= qtyMarker.end));
    if (!amounts.length) return null;

    let qty = qtyMarker ? qtyMarker.qty : 1;
    let explicitQty = Boolean(qtyMarker && qtyMarker.explicit);
    let qtyToken = null;
    // Standalone quantity column when no explicit x/@ marker was found.
    if (!qtyMarker && amounts.length >= 3 && isStandaloneQtyToken(amounts[0], amounts.slice(1))) {
      qtyToken = amounts[0];
      qty = qtyToken.value;
      explicitQty = true;
      amounts = amounts.slice(1);
    } else if (!qtyMarker && amounts.length === 2 && isStandaloneQtyToken(amounts[0], [amounts[1]])) {
      qtyToken = amounts[0];
      qty = qtyToken.value;
      explicitQty = true;
      amounts = amounts.slice(1);
    }

    let nameSource = masked;
    const cuts = [];
    if (qtyMarker) cuts.push({ start: qtyMarker.start, end: qtyMarker.end });
    if (qtyToken) cuts.push({ start: qtyToken.start, end: qtyToken.end });
    amounts.forEach((a) => cuts.push({ start: a.start, end: a.end }));
    cuts.sort((a, b) => a.start - b.start);
    cuts.forEach((c) => { nameSource = nameSource.slice(0, c.start) + pad(c.end - c.start) + nameSource.slice(c.end); });
    const name = cleanItemName(nameSource);
    if (name.length < 2 || !/[A-Za-z]/.test(name) || RE_ITEM_REJECT.test(name)) return null;

    let unitPrice = null;
    let lineTotal = null;
    let consistent = true;
    let note = '';

    if (amounts.length === 1) {
      const a = amounts[0];
      if (qtyMarker && qtyMarker.explicit) {
        // "Iced Coffee Latte: 1 × Rp20,000" — single price is the unit price.
        unitPrice = a.value;
        lineTotal = round2(qty * a.value);
      } else if (qtyToken) {
        // "Iced Coffee Latte  1  Rp20.000" — standalone qty + single printed price.
        unitPrice = a.value;
        lineTotal = round2(qty * a.value);
      } else {
        // "Iced Coffee Latte Rp20,000" — single printed amount is the line total.
        unitPrice = a.value;
        lineTotal = a.value;
        if (a.isSmallInt && a.value <= 99) {
          consistent = false;
          note = `Suspicious unformatted price (${a.value}) — verify this is not a quantity column or a cut-off amount read from the image.`;
        } else if (!qtyMarker) {
          note = 'Quantity assumed to be 1.';
        }
      }
    } else {
      const a = amounts[0];
      const b = amounts[amounts.length - 1];
      if (approx(qty * a.value, b.value)) { unitPrice = a.value; lineTotal = b.value; }
      else if (approx(qty * b.value, a.value)) { unitPrice = b.value; lineTotal = a.value; }
      else {
        // Preserve printed values verbatim; never silently alter them to balance.
        unitPrice = a.value;
        lineTotal = b.value;
        consistent = false;
        note = `“${name}”: printed unit price (${unitPrice}) and line total (${lineTotal}) do not match quantity (${qty}) × unit price.`;
      }
      if (!explicitQty && !qtyMarker) note = note || 'Quantity was not printed; line total used with quantity 1.';
    }
    if (unitPrice === null || lineTotal === null || unitPrice < 0 || lineTotal < 0) return null;
    const currency = amounts.find((a) => a.currency) ? amounts.find((a) => a.currency).currency : null;
    return makeItem({
      name, quantity: qty, unitPrice, lineTotal, raw: line, lineIndex,
      explicitQty, consistent, currency, status: consistent ? 'ok' : 'verify', note
    });
  }

  /* Use Tesseract.js word bounding boxes to reconstruct horizontal columns
   * without flattening OCR lines into a single undifferentiated string. */
  function reconstructBboxLines(ocrLines) {
    if (!Array.isArray(ocrLines) || !ocrLines.length) return [];
    const out = [];
    ocrLines.forEach((line, idx) => {
      const words = Array.isArray(line && line.words) ? line.words.filter((w) => w && w.text && w.bbox) : [];
      if (!words.length) return;
      const sorted = words.slice().sort((a, b) => a.bbox.x0 - b.bbox.x0);
      const heights = sorted.map((w) => Math.max(1, (w.bbox.y1 || 0) - (w.bbox.y0 || 0)));
      const avgH = heights.reduce((a, b) => a + b, 0) / heights.length;
      const gapThresh = Math.max(12, avgH * 0.9);
      let text = sorted[0].text;
      for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i].bbox.x0 - sorted[i - 1].bbox.x1;
        text += (gap >= gapThresh ? '    ' : ' ') + sorted[i].text;
      }
      out.push({ text: text.trim(), rawLine: line, lineIndex: idx, words: sorted });
    });
    return out;
  }

  function scoreItemStrategy(items, printedSubtotal) {
    if (!items || !items.length) return -1;
    let score = items.length * 2;
    let sum = 0;
    items.forEach((it) => {
      const m = it._meta || {};
      if (m.consistent !== false) score += 2;
      if (m.explicitQty) score += 1;
      if (Number.isFinite(Number(it.lineTotal))) sum += Number(it.lineTotal);
    });
    if (printedSubtotal !== null && printedSubtotal !== undefined && approx(sum, printedSubtotal)) {
      score += 10;
    }
    return score;
  }

  function extractItems(cleanText, opts) {
    opts = opts || {};
    const printedSubtotal = opts.printedSubtotal !== undefined ? opts.printedSubtotal : null;
    const bboxLines = reconstructBboxLines(opts.ocrLines);
    const bboxItems = [];
    if (bboxLines.length) {
      for (let i = 0; i < bboxLines.length; i++) {
        const line = bboxLines[i].text;
        if (!line) continue;
        const amounts = findAmounts(line);
        const kind = classifyLine(line, amounts);
        if (kind !== 'item' || !amounts.length) continue;
        const item = parseItemLine(line, bboxLines[i].lineIndex, { fromBbox: true });
        if (item) bboxItems.push(item);
      }
    }

    const lines = String(cleanText || '').split('\n');
    const textItems = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const amounts = findAmounts(line);
      const kind = classifyLine(line, amounts);
      if (kind !== 'item' || !amounts.length) continue;
      const item = parseItemLine(line, i);
      if (item) textItems.push(item);
    }
    // Compare independent extraction strategies instead of blindly preferring bbox.
    let items = textItems;
    if (bboxItems.length) {
      const sBbox = scoreItemStrategy(bboxItems, printedSubtotal);
      const sText = scoreItemStrategy(textItems, printedSubtotal);
      items = sBbox >= sText ? bboxItems : textItems;
    }
    // Conservative fallback for OCR that splits an item name and its amount onto two lines.
    if (!items.length) {
      for (let i = 0; i < lines.length - 1; i++) {
        const nameLine = lines[i].trim();
        const amtLine = lines[i + 1].trim();
        if (!nameLine || isMetadataLine(nameLine, []) || RE_ITEM_REJECT.test(nameLine) || findAmounts(nameLine).length) continue;
        if (!/[A-Za-z]{2,}/.test(nameLine) || nameLine.length > 60) continue;
        const amts = findAmounts(amtLine);
        if (amts.length !== 1 || classifyLine(amtLine, amts) !== 'item') continue;
        const name = cleanItemName(nameLine);
        if (!name || RE_ITEM_REJECT.test(name)) continue;
        items.push(makeItem({
          name, quantity: 1, unitPrice: amts[0].value, lineTotal: amts[0].value,
          raw: `${nameLine} / ${amtLine}`, lineIndex: i,
          explicitQty: false, consistent: true, currency: amts[0].currency,
          status: 'verify', note: 'Item name and price appeared on separate lines — please check the pairing.'
        }));
        i += 1;
      }
    }
    return items;
  }

  /* -------------------------- Summary field extraction ---------------------- */
  function pickAmount(line) {
    const amounts = findAmounts(line);
    if (!amounts.length) return null;
    return amounts.reduce((best, a) => (!best || a.value > best.value ? a : best), null);
  }

  function detectPaymentHint(cleanText) {
    const t = String(cleanText || '');
    const lower = t.toLowerCase().replace(/\b(business cash|kas usaha|uang usaha|kas toko|business account)\b/g, ' ');
    if (/\bqris\b|\bqr\s*code\b/.test(lower)) return { value: 'qris', status: 'ok', note: 'Detected from payment wording on the document.', raw: 'QRIS' };
    if (/\bupi\b|\bgpay\b|\bgoogle\s*pay\b|\bphonepe\b|\bpaytm\b/.test(lower)) return { value: 'upi', status: 'ok', note: 'Detected from payment wording on the document.', raw: (lower.match(/\b(upi|gpay|google pay|phonepe|paytm)\b/) || [])[0] };
    if (/\bbank\s+transfer\b|\btransfer\s+bank\b|\bvia\s+transfer\b|\bby\s+transfer\b|\bneft\b|\bimps\b|\brtgs\b|\bwire\s+transfer\b|\b(?:bca|bri|mandiri|bsi|permata|cimb|danamon|jago|seabank|virtual\s+account|m-?banking)\b|\btransfer\b/.test(lower)) {
      return { value: 'bank_transfer', status: 'ok', note: 'Detected from payment wording on the document.', raw: (lower.match(/\b(bank transfer|transfer|bca|bri|mandiri|bsi|virtual account)\b/) || [])[0] };
    }
    if (/\bdebit\s+card\b|\bcredit\s+card\b|\bcard\b|\bkartu\s+(?:debit|kredit)\b|\bvisa\b|\bmastercard\b/.test(lower)) return { value: 'card', status: 'ok', note: 'Detected from payment wording on the document.', raw: (lower.match(/\b(debit card|credit card|card|visa|mastercard)\b/) || [])[0] };
    if (/\bcash\b|\btunai\b/.test(lower)) return { value: 'cash', status: 'ok', note: 'Detected from payment wording on the document.', raw: (lower.match(/\b(cash|tunai)\b/) || [])[0] };
    if (/\b(gopay|go-pay|ovo|dana|shopeepay|shopee\s*pay|linkaja|link\s*aja|ewallet|e-wallet)\b/i.test(t)) {
      return { value: 'other', status: 'verify', note: 'E-wallet payment wording detected — recorded as “Other”; verify the payment method.', raw: (lower.match(/\b(gopay|go-pay|ovo|dana|shopeepay|linkaja|e-wallet)\b/) || [])[0] };
    }
    if (/\budhar\b|\budhaar\b|\bon\s+credit\b|\btempo\b|\bkredit\b|\bpay\s+later\b|\bnet\s*30\b/.test(lower)) {
      return { value: 'credit', status: 'verify', note: '“Credit” was read on the document — confirm whether this was a card payment or an unpaid credit sale.', raw: (lower.match(/\b(udhar|on credit|tempo|kredit|pay later)\b/) || [])[0] };
    }
    return { value: null, status: 'verify', note: 'Payment method was not visible on the receipt — the workspace default will be used.', raw: null };
  }

  function extractSummary(cleanText, country) {
    const lines = String(cleanText || '').split('\n').map((l) => l.trim()).filter(Boolean);
    const subtotals = [];
    const taxes = [];
    const discounts = [];
    const totals = [];
    let payment = { value: null, status: 'verify', note: '', raw: null };
    let taxInclusiveLabel = false;
    lines.forEach((line, idx) => {
      const amounts = findAmounts(line);
      const best = pickAmount(line);
      const kind = classifyLine(line, amounts);
      if (kind === 'total-strong' && RE_INCL_TAX.test(line)) taxInclusiveLabel = true;
      if (best) {
        if (kind === 'subtotal') subtotals.push({ value: best.value, currency: best.currency, line, idx, raw: best.raw });
        else if (kind === 'tax') taxes.push({ value: best.value, currency: best.currency, line, idx, raw: best.raw });
        else if (kind === 'discount') discounts.push({ value: best.value, currency: best.currency, line, idx, raw: best.raw });
        else if (kind === 'total-strong' || kind === 'total-plain') totals.push({ value: best.value, currency: best.currency, line, idx, raw: best.raw, strong: kind === 'total-strong' });
      }
      const pay = detectPaymentHint(line);
      if (pay.value && !payment.value) payment = Object.assign({}, pay, { line, idx });
    });
    const overallPayment = detectPaymentHint(cleanText);
    if (overallPayment.value) payment = Object.assign({}, overallPayment, { line: payment.line || null, idx: payment.idx });

    const subtotal = subtotals.length ? subtotals[subtotals.length - 1] : null;
    const discount = discounts.length ? round2(discounts.reduce((s, d) => s + d.value, 0)) : null;
    const tax = taxes.length ? round2(taxes.reduce((s, t) => s + t.value, 0)) : null;
    const taxLines = taxes;
    const discountLines = discounts;
    const subtotalLine = subtotal;

    let total = null;
    let status = 'missing';
    let note = '';
    let ambiguous = false;
    let candidates = [];
    let inferred = false;
    const strong = totals.filter((t) => t.strong);
    const pool = strong.length ? strong : totals;
    if (pool.length) {
      candidates = Array.from(new Set(pool.map((t) => round2(t.value))));
      const chosen = pool[pool.length - 1];
      total = round2(chosen.value);
      if (candidates.length > 1) {
        ambiguous = true; status = 'verify';
        note = `Multiple possible totals were found (${candidates.join(', ')}); the last one was used. Verify the amount.`;
      } else {
        status = 'ok'; note = 'Read from a labelled total line.';
      }
      if (subtotal && total < subtotal.value - 0.01) {
        status = 'verify';
        note = 'The labelled total is lower than the detected subtotal — verify the amount.';
      }
    } else if (subtotal || tax !== null || discount !== null) {
      // Compute an explicit candidate instead of silently inventing a value.
      total = round2((subtotal ? subtotal.value : 0) - (discount || 0) + (tax || 0));
      inferred = true; status = 'verify';
      note = 'No total label was recognised — a candidate was calculated from subtotal, discount and tax. Verify against the document.';
    } else {
      const generic = [];
      lines.forEach((line, idx) => {
        const amounts = findAmounts(line);
        const kind = classifyLine(line, amounts);
        const best = pickAmount(line);
        if (best && (kind === 'item' || kind === 'payment') && !RE_META_LINE.test(line)) {
          generic.push({ value: best.value, line, idx, raw: best.raw });
        }
      });
      if (generic.length) {
        const best = generic.reduce((a, b) => (b.value > a.value ? b : a));
        total = round2(best.value);
        inferred = true; status = 'verify';
        note = 'No total label was recognised — the largest item amount was used as a candidate. Verify the amount.';
        candidates = Array.from(new Set(generic.map((g) => round2(g.value)))).sort((a, b) => b - a).slice(0, 4);
      }
    }
    const date = detectDate(cleanText, country);
    const merchant = detectMerchant(cleanText);
    const currencies = detectCurrencies(cleanText);
    return {
      subtotal, discount, tax, taxes: taxLines, discountLines, subtotalLine,
      total: { value: total, status, note, ambiguous, inferred, candidates, line: (pool.length ? pool[pool.length - 1] : null) },
      taxInclusiveLabel,
      payment, date, merchant, currencies
    };
  }

  /* ------------------------- Deterministic classification ------------------- */
  function matchesBusiness(merchant, businessName) {
    const a = normKey(merchant);
    const b = normKey(businessName);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
  }

  function classify(receipt, opts) {
    opts = opts || {};
    const t = String(receipt.cleanText || '');
    const businessName = (opts.state && opts.state.settings && opts.state.settings.businessName) || opts.businessName || '';
    const merchant = receipt.merchant && receipt.merchant.value ? receipt.merchant.value : '';
    const evidence = [];
    let income = 0, expense = 0, ownerDeposit = 0, ownerWithdrawal = 0, refund = 0;

    if (RE_REFUND.test(t)) {
      refund += 5;
      evidence.push('Refund / return wording on the document');
    }
    const itemized = receipt.items.length > 0 && receipt.total.value !== null;
    const hasReceiptStructure = itemized && receipt.subtotal !== null;
    if (RE_OWNER_DEPOSIT.test(t) && !hasReceiptStructure) {
      ownerDeposit += 5;
      evidence.push('Explicit owner capital / deposit wording');
    }
    if (RE_OWNER_WITHDRAWAL.test(t) && !hasReceiptStructure) {
      ownerWithdrawal += 5;
      evidence.push('Explicit owner personal withdrawal / prive wording');
    }
    if (RE_SALES.test(t)) { income += 4; evidence.push('Sales wording on the document'); }
    if (RE_PURCHASE.test(t)) { expense += 4; evidence.push('Purchase or supplier wording on the document'); }
    if (businessName && merchant && matchesBusiness(merchant, businessName)) {
      income += 5;
      evidence.push(`Merchant matches your business profile (“${businessName}”)`);
    }
    if (/\b(?:customer|bill\s+to|diterima\s+dari|pembeli|buyer)\b/i.test(t)) {
      income += 2;
      evidence.push('Customer / addressee wording');
    }
    if (/\b(?:supplier|vendor|dibayar\s+kepada|pembayaran\s+kepada|tagihan\s+dari)\b/i.test(t)) {
      expense += 2;
      evidence.push('Supplier / payee wording');
    }
    if (itemized && merchant && !income && !expense && !ownerDeposit && !ownerWithdrawal && !refund) {
      expense += 2;
      evidence.push('Itemised purchase receipt from a third-party merchant');
    }
    // A receipt issued by the business (sales wording + own business name) is income,
    // not an expense, even though it has the same itemised structure.
    const scores = { income, expense, owner_deposit: ownerDeposit, owner_withdrawal: ownerWithdrawal, refund };
    const sorted = Object.keys(scores).sort((a, b) => scores[b] - scores[a]);
    const best = sorted[0];
    const bestScore = scores[best];
    const runnerUpScore = scores[sorted[1]];

    if (bestScore < 2 || (runnerUpScore >= 2 && bestScore <= runnerUpScore)) {
      return {
        type: 'other', status: 'ambiguous', candidate: false, needsUserChoice: true,
        reason: income && expense
          ? 'Both sales and purchase wording were found — choose the correct transaction direction.'
          : 'Transaction direction could not be determined from the receipt — choose Sale or Business expense in Edit details.',
        evidence, scores
      };
    }
    let reason;
    if (best === 'expense') reason = 'Purchase receipt candidate — verify this was a business purchase, or choose another type in Edit details.';
    else if (best === 'income') reason = 'Sales receipt candidate — verify this was issued by your business, or choose another type in Edit details.';
    else if (best === 'owner_deposit') reason = 'Owner deposit candidate — supported by owner capital wording; confirm it is equity, not revenue.';
    else if (best === 'owner_withdrawal') reason = 'Personal withdrawal candidate — supported by owner withdrawal wording; confirm it is drawings, not a business expense.';
    else reason = 'Refund candidate — verify this reduces revenue rather than recording an expense.';
    return { type: best, status: 'candidate', candidate: true, needsUserChoice: false, reason, evidence, scores };
  }

  /* -------------------------- Anomaly detection ----------------------------- */
  function medianOf(nums) {
    if (!nums.length) return null;
    const s = nums.slice().sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  /* Flag suspicious OCR values (e.g. price Rp1 next to Rp20.000 & Rp15.000 on
   * a Rp60.000 subtotal) WITHOUT modifying any extracted financial value. */
  function detectAnomalies(items, subtotal, itemLineSum) {
    const anomalies = [];
    if (!items || !items.length) return anomalies;
    const mismatchDiff = (subtotal !== null && itemLineSum !== null && !approx(itemLineSum, subtotal))
      ? round2(subtotal - itemLineSum)
      : null;

    items.forEach((it, idx) => {
      const price = Number(it.unitPrice);
      const lineTotal = Number(it.lineTotal);
      const qty = Number(it.quantity) || 1;
      const peers = items.filter((_, j) => j !== idx).map((p) => Number(p.unitPrice)).filter((v) => Number.isFinite(v) && v > 0);
      const peerMedian = medianOf(peers);
      const isOutlier = (peerMedian !== null && peerMedian >= 1000 && price > 0 && price <= peerMedian * 0.05) ||
        (items.length === 1 && subtotal !== null && subtotal >= 1000 && price > 0 && price < 100);
      const isTinyUnformatted = it._meta && !it._meta.consistent && price <= 99;
      if (!isOutlier && !isTinyUnformatted) return;

      const expectedAround = (mismatchDiff !== null && mismatchDiff > 0) ? round2(lineTotal + mismatchDiff) : null;
      const expectedUnit = expectedAround !== null && qty > 0 ? round2(expectedAround / qty) : null;
      const msg = expectedAround !== null
        ? `Possible misread price for “${it.name}”: found ${price} (line total ${lineTotal}), expected around ${expectedUnit} based on subtotal ${subtotal}. Please review this field.`
        : `Possible misread price for “${it.name}”: found ${price} is unusually small compared to other items. Please review this field.`;
      anomalies.push({
        code: 'ocr_price_outlier',
        field: `item_${idx}`,
        itemName: it.name,
        detectedPrice: price,
        detectedLineTotal: lineTotal,
        expectedAround: expectedUnit,
        expectedLineTotal: expectedAround,
        severity: 'error',
        message: msg
      });
      if (it._meta) {
        it._meta.status = 'verify';
        it._meta.anomaly = true;
        it._meta.expectedAround = expectedUnit;
        it._meta.note = msg;
      }
    });
    return anomalies;
  }

  /* ---------------------------- Arithmetic validation ----------------------- */
  function validate(receipt, overrides) {
    const o = overrides || {};
    const items = receipt.items || [];
    const itemLineSum = items.length
      ? round2(items.reduce((s, it) => s + (it.lineTotal !== null && it.lineTotal !== undefined ? Number(it.lineTotal) : Number(it.quantity || 0) * Number(it.unitPrice || 0)), 0))
      : null;
    const subtotal = o.subtotal !== undefined ? o.subtotal : (receipt.subtotal ? receipt.subtotal.value : null);
    const discount = o.discount !== undefined ? o.discount : (receipt.discount !== null ? receipt.discount : 0);
    const tax = o.tax !== undefined ? o.tax : (receipt.tax !== null ? receipt.tax : 0);
    const total = o.total !== undefined ? o.total : (receipt.total ? receipt.total.value : null);
    const discrepancies = [];
    const expectedTotal = subtotal !== null ? round2(subtotal - (discount || 0) + (tax || 0)) : (itemLineSum !== null ? round2(itemLineSum - (discount || 0) + (tax || 0)) : null);
    const anomalies = detectAnomalies(items, subtotal, itemLineSum);

    items.forEach((it, idx) => {
      if (it.lineTotal !== null && !approx(Number(it.quantity) * Number(it.unitPrice), it.lineTotal)) {
        discrepancies.push({
          code: 'item_arithmetic', field: `item_${idx}`, severity: 'error',
          message: `“${it.name}”: ${it.quantity} × ${it.unitPrice} does not equal the printed line total ${it.lineTotal}.`
        });
      }
    });
    anomalies.forEach((a) => {
      discrepancies.push({
        code: a.code, field: a.field, severity: 'error', message: a.message
      });
    });
    if (subtotal !== null && itemLineSum !== null && !approx(itemLineSum, subtotal)) {
      discrepancies.push({
        code: 'line_sum_subtotal', field: 'subtotal', severity: 'error',
        message: `Line items add up to ${itemLineSum}, but the printed subtotal is ${subtotal}.`
      });
    }
    if (total !== null && expectedTotal !== null && !approx(total, expectedTotal)) {
      discrepancies.push({
        code: 'total_arithmetic', field: 'total', severity: 'error',
        message: `Subtotal − discount + tax = ${expectedTotal}, but the printed grand total is ${total}.`
      });
    }
    const taxIncludedInTotal = total !== null && tax > 0 && subtotal !== null &&
      approx(total, round2(subtotal - (discount || 0)), undefined) === false && approx(total, expectedTotal);
    return {
      ok: discrepancies.length === 0,
      needsManualVerification: discrepancies.length > 0,
      itemLineSum, subtotal, discount: discount || 0, tax: tax || 0, total, expectedTotal,
      taxIncludedInTotal,
      taxCountedTwice: false,
      anomalies,
      discrepancies
    };
  }

  /* --------------------------- Field-level confidence ----------------------- */
  function tokensOf(s) {
    return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}.,]+/gu, ' ').split(/\s+/).filter(Boolean);
  }
  function tokenKey(s) {
    return String(s || '').toLowerCase().replace(/^rp\.?|^idr|^inr|^usd|^rs\.?|[₹$,.:;]/g, '').replace(/\s+/g, ' ').trim();
  }

  function assessConfidence(receipt, ocrMeta) {
    const meta = ocrMeta || {};
    const wordMap = meta.wordMap || {};
    const overall = Number.isFinite(Number(meta.overall)) ? Number(meta.overall) : null;
    const hasWordData = meta.wordDataAvailable === true || Object.keys(wordMap).length > 0;
    const fields = {};
    const uncertainFields = [];
    const lowTokens = [];

    const lookupConf = (key) => {
      if (wordMap[key] && wordMap[key].length) return wordMap[key];
      const digits = key.replace(/\D/g, '');
      if (digits.length >= 2) {
        for (const [wk, wvals] of Object.entries(wordMap)) {
          if (wvals && wvals.length && wk.replace(/\D/g, '') === digits && !/[a-z]/.test(wk.replace(/^(?:rp|rs|idr|inr|usd)/, ''))) {
            return wvals;
          }
        }
      }
      return null;
    };

    const scoreText = (text) => {
      if (!hasWordData || !text) return { min: null, low: [] };
      let min = null;
      const low = [];
      tokensOf(text).forEach((tok) => {
        const key = tokenKey(tok);
        if (!key || key.length < 2) return;
        const confs = lookupConf(key);
        if (!confs || !confs.length) return;
        const c = Math.min.apply(null, confs);
        min = min === null ? c : Math.min(min, c);
        if (c < LOW_WORD_CONFIDENCE) low.push(`${tok} (${Math.round(c)}%)`);
      });
      return { min, low };
    };

    const setField = (field, status, note, text) => {
      const s = scoreText(text);
      let final = status;
      if (final === 'ok' && s.low.length) {
        final = 'verify';
        note = note ? `${note} Unclear text near: ${s.low.join(', ')}.` : `Unclear text near: ${s.low.join(', ')}.`;
        lowTokens.push(...s.low);
      }
      if (final === 'ok' && overall !== null && overall < LOW_UNLABELLED_CONFIDENCE && !hasWordData) {
        final = 'verify';
        note = note ? `${note} Reading accuracy is ${Math.round(overall)}%.` : `Reading accuracy is ${Math.round(overall)}%; please check this field.`;
      }
      fields[field] = { status: final, note: note || '', minWordConfidence: s.min };
      if (final === 'verify' || final === 'missing') uncertainFields.push(field);
    };

    const m = receipt.merchant || {};
    setField('merchant', m.value ? m.status || 'ok' : 'missing', m.note, m.raw || m.value);
    const d = receipt.date || {};
    setField('date', d.value ? d.status || 'ok' : 'missing', d.note, d.raw || d.value);

    const items = receipt.items || [];
    items.forEach((it) => {
      if (!it._meta) return;
      const fc = {
        name: scoreText(it.name),
        quantity: scoreText(String(it.quantity)),
        unitPrice: scoreText(String(it.unitPrice)),
        lineTotal: scoreText(String(it.lineTotal))
      };
      it._meta.fieldConfidence = fc;
      if (hasWordData && Object.values(fc).some((s) => s.low.length)) {
        it._meta.status = 'verify';
        const lowList = Object.values(fc).reduce((all, s) => all.concat(s.low), []);
        if (!it._meta.note) it._meta.note = `Unclear text near: ${lowList.join(', ')}.`;
      }
    });
    const itemStatus = !items.length ? 'missing'
      : items.some((it) => it._meta && it._meta.status === 'verify') ? 'verify' : 'ok';
    const itemNotes = items.filter((it) => it._meta && it._meta.note).map((it) => it._meta.note);
    setField('items', itemStatus, itemNotes[0] || '', items.map((it) => `${it.name} ${it.quantity} ${it.unitPrice} ${it.lineTotal}`).join(' '));
    setField('quantity', items.length ? (items.some((it) => !it._meta || !it._meta.explicitQty) ? 'verify' : 'ok') : 'missing',
      items.length ? (items.some((it) => !it._meta || !it._meta.explicitQty) ? 'Some item quantities were not printed.' : '') : '',
      items.map((it) => it.quantity).join(' '));
    setField('unitPrice', items.length ? (items.some((it) => it.unitPrice === null) ? 'verify' : 'ok') : 'missing', '',
      items.map((it) => it.unitPrice).join(' '));

    const sub = receipt.subtotal;
    const hasLineItems = items.length > 0;
    const subStatus = sub ? sub.status || 'ok' : (hasLineItems ? 'verify' : 'n/a');
    setField('subtotal', subStatus, sub ? '' : 'No subtotal line was found — please check the itemised total.', sub ? `${sub.raw} ${sub.line}` : '');
    setField('discount', receipt.discount !== null && receipt.discount !== undefined ? 'ok' : 'n/a', '',
      (receipt.discountLines || []).map((x) => x.raw).join(' '));
    const taxExpected = receipt.validation && receipt.validation.discrepancies.some((d) => d.code === 'total_arithmetic');
    setField('tax', receipt.tax !== null && receipt.tax !== undefined ? 'ok' : (taxExpected ? 'verify' : 'n/a'),
      receipt.taxes && receipt.taxes.length ? '' : (taxExpected ? 'A tax or discount adjustment may be missing.' : 'No separate tax line was found.'),
      (receipt.taxes || []).map((x) => `${x.raw} ${x.line}`).join(' '));
    const tot = receipt.total || {};
    setField('total', tot.value !== null && tot.value !== undefined ? (tot.status || 'ok') : 'missing', tot.note || '',
      tot.line ? `${tot.line.raw} ${tot.line.line}` : '');

    const curr = receipt.currencies && receipt.currencies.length ? 'ok' : 'verify';
    setField('currency', curr, curr === 'verify' ? 'No currency symbol or code was found.' : '', receipt.currencies && receipt.currencies.join(' '));
    const pay = receipt.payment || {};
    setField('payment', pay.value ? pay.status || 'ok' : 'verify', pay.note || '', pay.raw || (pay.line || ''));
    const cls = receipt.classification || {};
    setField('type', cls.needsUserChoice ? 'missing' : (cls.candidate ? 'verify' : 'ok'), cls.reason || '', '');
    setField('description', (m.value || items.length) ? 'ok' : 'verify', '', m.raw);

    if (!hasWordData && overall !== null && overall < LOW_OVERALL_CONFIDENCE) {
      Object.keys(fields).forEach((f) => {
        if (fields[f].status === 'ok') {
          fields[f].status = 'verify';
          fields[f].note = `Reading accuracy is ${Math.round(overall)}% — please check this field.`;
          if (!uncertainFields.includes(f)) uncertainFields.push(f);
        }
      });
    }
    return { overall, hasWordData, fields, uncertainFields, lowTokens };
  }

  /* ------------------------------- Orchestration ---------------------------- */
  function parse(text, opts) {
    opts = opts || {};
    const country = KM.COUNTRIES[opts.country] ? opts.country : 'ID';
    const cleanText = normalizeText(text);
    const summary = extractSummary(cleanText, country);
    const items = extractItems(cleanText, {
      ocrLines: (opts.ocrMeta && opts.ocrMeta.lines) || [],
      printedSubtotal: summary.subtotal ? summary.subtotal.value : null
    });
    const receipt = {
      cleanText,
      country,
      workspaceCurrency: KM.getCountry(country).currency,
      items,
      merchant: summary.merchant,
      date: summary.date,
      subtotal: summary.subtotal,
      discount: summary.discount,
      tax: summary.tax,
      taxes: summary.taxes,
      discountLines: summary.discountLines,
      subtotalLine: summary.subtotalLine,
      total: summary.total,
      payment: summary.payment,
      currencies: summary.currencies,
      taxInclusiveLabel: summary.taxInclusiveLabel
    };
    receipt.classification = classify(receipt, opts);
    receipt.validation = validate(receipt);
    receipt.confidence = assessConfidence(receipt, opts.ocrMeta || {});
    receipt.fields = Object.fromEntries(Object.entries(receipt.confidence.fields).map(([k, v]) => [k, v.status]));
    if (opts.debug || KM.DEBUG_OCR) {
      const trace = {
        rawText: String(text || ''),
        normalizedText: cleanText,
        lines: cleanText.split('\n').map((line, lineIndex) => {
          const amounts = findAmounts(line);
          return {
            lineIndex,
            raw: line,
            masked: maskNonMoney(line),
            classification: classifyLine(line, amounts),
            tokens: amounts.map((a) => ({ raw: a.raw, value: a.value, currency: a.currency, hasCurrency: a.hasCurrency, hasSeparator: a.hasSeparator, isSmallInt: a.isSmallInt }))
          };
        }),
        items: items.map((it) => ({
          name: it.name, quantity: it.quantity, unitPrice: it.unitPrice, lineTotal: it.lineTotal,
          status: it._meta && it._meta.status, anomaly: Boolean(it._meta && it._meta.anomaly),
          expectedAround: it._meta && it._meta.expectedAround
        })),
        subtotal: receipt.subtotal ? receipt.subtotal.value : null,
        tax: receipt.tax,
        discount: receipt.discount,
        total: receipt.total ? receipt.total.value : null,
        anomalies: receipt.validation.anomalies,
        validationOk: receipt.validation.ok
      };
      Object.defineProperty(receipt, 'debugTrace', { value: trace, enumerable: false, configurable: true });
      if (opts.debugLog !== false && typeof console !== 'undefined' && console.debug) {
        console.debug('[KasMate OCR Trace]', trace);
      }
    }
    return receipt;
  }

  KM.ReceiptParser = {
    version: VERSION,
    normalizeText,
    parseMoney,
    findAmounts,
    extractItems,
    extractSummary,
    detectCurrencies,
    detectDate,
    detectMerchant,
    detectPaymentHint,
    classify,
    validate,
    assessConfidence,
    serializeItem,
    parse
  };
})();
