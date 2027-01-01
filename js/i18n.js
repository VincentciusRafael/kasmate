/* KasMate — EN/ID language flip. English is the source copy; this file swaps known
 * interface phrases to Indonesian without touching numbers, currency codes or records. */
(function () {
  'use strict';
  const KM = (window.KasMate = window.KasMate || {});
  const KEY = 'kasmate.lang';

  const ID = {
    /* Landing / welcome */
    'Business finance, simplified.': 'Keuangan bisnis, jadi mudah.',
    'Record transactions from plain text or receipt photos, verify every number, and keep your books audit-ready.': 'Catat transaksi dari catatan biasa atau foto struk, cek tiap angka, dan siapkan pembukuan rapi.',
    'Smart receipt & text entry': 'Catat struk & teks otomatis',
    'Itemized extraction with line-level verification': 'Rincian item dengan pengecekan per baris',
    'Multi-country tax estimates': 'Estimasi pajak multi-negara',
    'Traceable Audit Cards': 'Kartu Audit yang bisa dilacak',
    'Every calculation shows its inputs and rule': 'Setiap hitungan menampilkan angka dan aturannya',
    'Private & local-first': 'Privat & tersimpan di perangkat',
    'Stored securely in this browser on your device': 'Disimpan aman di browser perangkat ini',
    'Local workspace · No cloud required': 'Ruang kerja lokal · Tanpa cloud',
    'Welcome back': 'Selamat datang kembali',
    'Sign in to continue to your KasMate workspace.': 'Masuk untuk melanjutkan ke ruang kerja KasMate Anda.',
    'Sign in': 'Masuk',
    'Create account': 'Buat akun',
    'Email address': 'Alamat email',
    'Password': 'Kata sandi',
    'Workspace': 'Ruang kerja',
    'Starting country': 'Negara awal',
    'Keep me signed in on this device': 'Tetap masuk di perangkat ini',
    'Sign in to workspace': 'Masuk ke ruang kerja',
    'Demo Workspace': 'Coba Ruang Kerja Demo',
    'Create your account': 'Buat akun Anda',
    'Set up your local KasMate workspace in seconds.': 'Siapkan ruang kerja KasMate di perangkat ini dalam hitungan detik.',
    'Full name': 'Nama lengkap',
    'Business name': 'Nama usaha',
    'Create workspace': 'Buat ruang kerja',
    'All financial data stays privately in your browser’s local storage. No external server receives your records.': 'Semua data keuangan tersimpan privat di browser perangkat ini. Catatan Anda tidak dikirim ke server eksternal.',
    'Toggle dark mode': 'Ganti mode gelap',
    'Toggle theme': 'Ganti tema',

    /* Navigation & chrome */
    'Dashboard': 'Dasbor',
    'Record Sale or Expense': 'Catat Transaksi',
    'Cashbook': 'Buku Kas',
    'Tax Estimator': 'Estimasi Pajak',
    'Invoices': 'Faktur',
    'Accountant Portal': 'Portal Akuntan',
    'Settings': 'Pengaturan',
    'Workspace': 'Ruang kerja',
    'Planning & trust': 'Rencana & kepercayaan',
    'System': 'Sistem',
    'Home': 'Beranda',
    'More': 'Lainnya',
    'On this device': 'Di perangkat ini',
    'LOCAL': 'LOKAL',
    'Your data stays in this browser. No server, bank feed or real AI is connected.': 'Buku Anda tersimpan di perangkat ini. Smart Draft membaca catatan & struk saat online; tidak ada yang disimpan tanpa persetujuan Anda.',
    'Owner': 'Pemilik',
    'Accountant portal': 'Portal akuntan',
    'Settings': 'Pengaturan',
    'Return to welcome': 'Kembali ke halaman awal',
    'Reset sample data': 'Atur ulang data contoh',
    'Notifications': 'Notifikasi',
    'Mark all read': 'Tandai sudah dibaca',
    'All caught up': 'Semua sudah dibaca',
    'Today': 'Hari ini',
    'Country workspace': 'Ruang kerja negara',
    'Each workspace keeps its own currency': 'Tiap ruang kerja punya mata uang sendiri',
    'Figures are never converted or mixed between countries.': 'Angka tidak pernah dikonversi atau dicampur antarnegara.',
    'Derived live from pending entries, invoices and date checks.': 'Disusun otomatis dari entri yang perlu dicek, faktur, dan tanggal jatuh tempo.',
    'Create and track customer invoices': 'Buat dan pantau faktur pelanggan',
    'Estimate tax and plan export costs': 'Estimasi pajak dan rencana biaya ekspor',
    'View-only access for your accountant': 'Akses lihat saja untuk akuntan Anda',
    'Business details, tax rules and data': 'Detail usaha, aturan pajak, dan data',
    'Stored on this device. Country workspace:': 'Tersimpan di perangkat ini. Ruang kerja negara:',
    'Indonesia': 'Indonesia',
    'India': 'India',
    'US Export': 'Ekspor AS',
    'MSME Final Tax': 'PPh Final UMKM',
    'GST & small-business thresholds': 'GST & ambang usaha kecil',
    'Export readiness': 'Kesiapan ekspor',

    /* Smart Entry / Record Sale or Expense */
    'Tell us what happened. We’ll do the books.': 'Ceritakan yang terjadi. Sisanya kami catat.',
    'Describe a sale, expense, owner movement or customer payment in your own words — or scan a receipt photo. KasMate prepares a draft and asks you to confirm before anything is saved to your cashbook.': 'Tulis penjualan, pengeluaran, setoran pemilik, atau pembayaran pelanggan dengan kata-kata sendiri — atau foto struk. KasMate menyiapkan draf dan meminta konfirmasi sebelum dicatat ke buku kas.',
    'Smart Draft Ready': 'Draf Otomatis Siap',
    'How it works': 'Cara kerjanya',
    'You describe it. KasMate drafts it. You confirm it.': 'Anda ceritakan. KasMate buat draf. Anda konfirmasi.',
    'Tell us what happened': 'Ceritakan yang terjadi',
    'Type a note like “Sold 15 iced coffees @20k cash” or scan a receipt photo.': 'Tulis catatan seperti “terjual 15 kopi es @20rb cash” atau foto struk.',
    'Check the draft': 'Cek drafnya',
    'Unclear, missing or important details are flagged in plain words, with the effect on your books explained.': 'Detail yang kurang jelas atau kosong ditandai dengan bahasa sederhana, lengkap dengan efeknya ke pembukuan.',
    'Confirm to save': 'Konfirmasi untuk simpan',
    'Only confirmed records count in summaries, cash health and tax estimates. Nothing is saved before you confirm.': 'Hanya catatan terkonfirmasi yang masuk ringkasan, kesehatan kas, dan estimasi pajak. Belum ada yang disimpan sebelum Anda konfirmasi.',
    'Totals & tax checks are always verified automatically.': 'Hitungan & pajak selalu dicek otomatis.',
    'Needs Your Review': 'Perlu Dicek Sebelum Disimpan',
    'not counted until you confirm': 'belum dihitung sampai Anda konfirmasi',
    'Try an example': 'Coba contoh',
    'Tap an example to load it, then press Prepare draft.': 'Ketuk contoh untuk memuatnya, lalu tekan Siapkan draf.',
    'Type a Sale or Expense': 'Ketik Penjualan atau Pengeluaran',
    'Scan Receipt Photo': 'Foto Struk',
    'Photo': 'Foto',
    'Type': 'Ketik',
    'Try an example': 'Coba contoh',
    'Nothing is saved until you confirm': 'Belum ada yang disimpan sebelum Anda konfirmasi',
    'Prepare draft': 'Siapkan draf',
    'Preparing your draft…': 'Menyiapkan draf…',
    'Drop a receipt photo here': 'Taruh foto struk di sini',
    'or browse files from your device': 'atau pilih file dari perangkat',
    'Browse files': 'Pilih file',
    'Take photo': 'Ambil foto',
    'Supported formats: JPG, PNG, WEBP · Maximum 10 MB': 'Format: JPG, PNG, WEBP · Maksimal 10 MB',
    'Replace': 'Ganti',
    'Camera': 'Kamera',
    'Remove': 'Hapus',
    'Your photo is read on this device and never uploaded. Only the receipt text may be sent for a Smart Draft when online.': 'Foto dibaca di perangkat ini dan tidak pernah diunggah. Hanya teks struk yang dapat dikirim untuk Draf Otomatis saat online.',
    'First scan downloads the on-device reader': 'Pemindaian pertama mengunduh pembaca di perangkat',
    'Scan receipt': 'Baca struk',
    'Read photo': 'Baca foto',
    'Review': 'Cek ulang',
    'Saved': 'Tersimpan',
    'Start over': 'Mulai ulang',
    'Cancel': 'Batal',
    'Edit details': 'Ubah detail',
    'Confirm & save': 'Konfirmasi & simpan',
    'Transaction details': 'Detail transaksi',
    'Transaction type': 'Jenis transaksi',
    'Category': 'Kategori',
    'Country / currency': 'Negara / mata uang',
    'Item / description': 'Item / keterangan',
    'Quantity': 'Jumlah',
    'Unit price': 'Harga satuan',
    'Total amount': 'Total',
    'Payment method': 'Cara bayar',
    'Date': 'Tanggal',
    'Taxable sales': 'Penjualan kena pajak',
    'Customer': 'Pelanggan',
    'Confirmation status': 'Status konfirmasi',
    'Needs confirmation': 'Perlu konfirmasi',
    'Ready to confirm': 'Siap dikonfirmasi',
    'Not found': 'Tidak ditemukan',
    'Not provided': 'Tidak disebutkan',
    'Yes — included in tax estimate': 'Ya — masuk estimasi pajak',
    'No — excluded from taxable sales': 'Tidak — di luar penjualan kena pajak',
    'No — outside the tax base': 'Tidak — di luar dasar pajak',
    'ORIGINAL INPUT': 'CATATAN ASLI',
    'What KasMate assumed': 'Yang KasMate asumsikan',
    'Offline mode — saved using quick built-in checks': 'Mode offline — dicatat dengan cek cepat',
    'PLEASE REVIEW BEFORE SAVING': 'CEK DULU SEBELUM DISIMPAN',
    'PLEASE CORRECT THIS INFORMATION': 'PERBAIKI DULU DATA INI',
    'Please review before saving to your cashbook': 'Cek dulu sebelum disimpan ke buku kas',
    'Please correct this information before saving': 'Perbaiki dulu data ini sebelum disimpan',
    'SUGGESTED RECORDING': 'SARAN PENCATATAN',
    'TYPE': 'JENIS',
    'EFFECT ON YOUR BOOKS · IF CONFIRMED': 'EFEK KE PEMBUKUAN · JIKA DIKONFIRMASI',
    'Cash': 'Kas',
    'Revenue': 'Pendapatan',
    'Expenses': 'Pengeluaran',
    'Taxable sales': 'Penjualan kena pajak',
    'Receivables': 'Piutang',
    'No change': 'Tidak berubah',
    'Everything looks clear — ready for your confirmation': 'Semua sudah jelas — siap Anda konfirmasi',
    'Every essential field was filled in. You still decide before anything is saved to your cashbook.': 'Semua isian penting sudah terisi. Anda tetap yang memutuskan sebelum dicatat ke buku kas.',
    'Please correct the highlighted item in Edit details before saving.': 'Perbaiki item yang ditandai di Ubah detail sebelum menyimpan.',
    'Nothing is saved until you confirm.': 'Belum ada yang disimpan sebelum Anda konfirmasi.',
    'Saved to cashbook': 'Tersimpan di buku kas',
    'All clear': 'Semua beres',
    'Review': 'Cek',
    'Recording your sale or expense': 'Catat penjualan atau pengeluaran',
    'Cashbook': 'Buku Kas',
    'View in cashbook': 'Lihat di buku kas',
    'Record another': 'Catat lagi',
    'Back to dashboard': 'Kembali ke dasbor',

    /* Review / OCR helper copy */
    'Please review the information below.': 'Cek dulu informasi di bawah ini.',
    'Reading a receipt can misread amounts, dates or item names.': 'Membaca struk bisa keliru pada nominal, tanggal, atau nama item.',
    'Reading your receipt': 'Membaca struk Anda',
    'Text is read on your device — your photo never leaves it.': 'Teks dibaca di perangkat ini — foto tidak pernah keluar dari perangkat.',
    'Understanding your transaction': 'Memahami transaksi Anda',
    'Smart Draft sorts the items, totals, dates and currency.': 'Draf Otomatis merapikan item, total, tanggal, dan mata uang.',
    'Preparing transaction details': 'Menyiapkan detail transaksi',
    'We build an editable preview so you can check everything before saving.': 'Kami membuat pratinjau yang bisa diubah agar Anda bisa cek semuanya sebelum menyimpan.',
    'Read on your device': 'Dibaca di perangkat ini',
    'First scan downloads the on-device reader.': 'Pemindaian pertama mengunduh pembaca di perangkat.',
    'Information status': 'Status informasi',
    'Clear': 'Jelas',
    'Check': 'Cek',
    'Missing': 'Kosong',
    'Read successfully': 'Berhasil dibaca',
    'Check a few details': 'Cek beberapa detail',
    'Please review and correct': 'Mohon dicek dan diperbaiki',
    'Merchant / supplier': 'Toko / pemasok',
    'Description': 'Keterangan',
    'Line items': 'Rincian item',
    'Subtotal': 'Subtotal',
    'Discount': 'Diskon',
    'Grand total': 'Total akhir',
    'Original receipt text': 'Teks struk asli',
    'Read from image — please review': 'Dibaca dari foto — mohon dicek',
    'Edited by you': 'Diubah oleh Anda',
    'Item': 'Item',
    'Qty': 'Jml',
    'Line total': 'Total baris',
    'Status': 'Status',
    'Verified': 'Terverifikasi',
    'Needs review': 'Perlu dicek',
    'Missing information': 'Informasi kosong',

    /* Tax estimator */
    'Know your tax pocket before it’s due.': 'Siapkan uang pajak sebelum jatuh tempo.',
    'Period': 'Periode',
    'Edit illustrative rule': 'Ubah aturan ilustratif',
    'Open Audit Card': 'Buka Kartu Audit',
    'Recorded sales': 'Penjualan tercatat',
    'Taxable revenue': 'Pendapatan kena pajak',
    'Estimated tax · tax pocket': 'Estimasi pajak · uang pajak',
    'Remaining allowance': 'Sisa batas bebas pajak',
    'How this estimate is calculated': 'Cara estimasi ini dihitung',
    'Unverified rule': 'Aturan ilustratif',
    'FORMULA': 'RUMUS',
    'View Audit Card': 'Lihat Kartu Audit',
    'Tax pocket': 'Uang pajak',
    'Open full Audit Card': 'Buka Kartu Audit lengkap',
    'Excluded from taxable sales': 'Tidak masuk penjualan kena pajak',
    'Owner deposits': 'Setoran pemilik',
    'Personal withdrawals': 'Penarikan pribadi',
    'Customer debt collections': 'Pembayaran utang pelanggan',
    'Non-taxable sales': 'Penjualan tidak kena pajak',
    'Refunds (total)': 'Refund (total)',
    'Business expenses': 'Pengeluaran usaha',
    'Tax Readiness Score': 'Skor Kesiapan Pajak',
    'Tax Readiness': 'Kesiapan Pajak',
    'Shipment inputs': 'Data pengiriman',
    'Landed cost breakdown': 'Rincian biaya sampai tujuan',
    'Total landed cost': 'Total biaya sampai tujuan',
    'Landed cost per unit': 'Biaya per unit sampai tujuan',
    'US market readiness checklist': 'Daftar kesiapan pasar AS',

    /* Invoices */
    'Create invoice': 'Buat faktur',
    'Create and track customer invoices': 'Buat dan pantau faktur pelanggan',
    'Customer / business name': 'Nama pelanggan / usaha',
    'Email (optional)': 'Email (opsional)',
    'Phone (optional)': 'Telepon (opsional)',
    'Invoice number (optional)': 'Nomor faktur (opsional)',
    'Address (optional)': 'Alamat (opsional)',
    'Invoice date': 'Tanggal faktur',
    'Due date': 'Jatuh tempo',
    'Line items': 'Rincian item',
    'Add item': 'Tambah item',
    'Invoice total': 'Total faktur',
    'Taxable sale': 'Penjualan kena pajak',
    'Notes (optional)': 'Catatan (opsional)',
    'Item or service description': 'Nama barang atau jasa',
    'Street, city': 'Jalan, kota',
    'Notes': 'Catatan',
    'Unpaid': 'Belum dibayar',
    'Paid': 'Lunas',
    'Overdue': 'Terlambat',
    'No invoices yet': 'Belum ada faktur',
    'Taxable': 'Kena pajak',
    'Non-taxable': 'Tidak kena pajak',

    /* Cashbook / dashboard common */
    'Search transactions': 'Cari transaksi',
    'Search description, ID, customer, category.': 'Cari keterangan, ID, pelanggan, kategori.',
    'Subcategory (optional)': 'Subkategori (opsional)',
    'Add transaction': 'Tambah transaksi',
    'Add transaction manually': 'Tambah transaksi manual',
    'No transactions yet': 'Belum ada transaksi',
    'No transactions found': 'Transaksi tidak ditemukan',
    'Financial insights': 'Wawasan keuangan',
    'Based on your books - no generic advice.': 'Berdasarkan pembukuan Anda - bukan saran umum.',
    'Cash Health': 'Kesehatan Kas',
    'Safe': 'Aman',
    'Caution': 'Waspada',
    'Critical': 'Kritis',
    'Confirmed': 'Terkonfirmasi',
    'Outside tax base': 'Di luar dasar pajak',
    'ORIGINAL SMART ENTRY INPUT': 'CATATAN ASLI',
    'Cash health thresholds': 'Batas kesehatan kas',
    'Fixed rules behind the Safe / Caution / Critical state.': 'Aturan di balik status Aman / Waspada / Kritis.',

    /* PWA / status */
    'Offline — your books still work. New notes use quick built-in checks until you are back online.': 'Offline — pembukuan tetap jalan. Catatan baru memakai cek cepat sampai kembali online.',
    'Install KasMate': 'Pasang KasMate',
    'Install app': 'Pasang aplikasi',
    'Install KasMate on this device for quick access, even offline.': 'Pasang KasMate di perangkat ini agar cepat dibuka, bahkan saat offline.',
    'Not now': 'Nanti saja',
    'Dismiss notification': 'Tutup notifikasi',
    'Close dialog': 'Tutup dialog',
    'Close menu': 'Tutup menu',
    'Close': 'Tutup',
    'Confirm': 'Konfirmasi',
    'Save changes': 'Simpan perubahan',
    'Back': 'Kembali',
    'Next': 'Lanjut',
    'Done': 'Selesai',
    'Something went wrong': 'Ada yang tidak beres',
    'Please check': 'Mohon dicek',
    'Note': 'Info',
    'Edit': 'Ubah',
    'Delete': 'Hapus',
    'Search': 'Cari',
    'Filter': 'Filter',
    'All': 'Semua',
    'period': 'periode',
    'Record': 'Catat',
    'Record Sale or Expense': 'Catat Transaksi',
    'Use Record Sale or Expense or add a transaction manually to begin.': 'Pakai Catat Transaksi atau tambah transaksi manual untuk mulai.',
    'Record Sale or Expense · in your own words': 'Catat Transaksi · dengan kata-kata sendiri',
    'Describe a transaction': 'Ceritakan transaksi',
    'Automatic': 'Otomatis',
    'Awaiting confirmation': 'Menunggu konfirmasi',
    'Needs your review': 'Perlu dicek',
    'Install app': 'Pasang aplikasi',
    'Install KasMate on this device': 'Pasang KasMate di perangkat ini',
    'from your saved records': 'dari catatan tersimpan',
    'Tax readiness': 'Kesiapan pajak',
    'out of 100': 'dari 100',
    'How the Safe / Caution / Critical state is decided.': 'Cara status Aman / Waspada / Kritis ditentukan.',
    'ORIGINAL NOTE': 'CATATAN ASLI',
    'PENDING CONFIRMATIONS': 'PERLU DICEK',
    'Cash health': 'Kesehatan kas',
    'Computed from real cash, runway and margin.': 'Dihitung dari kas nyata, ketahanan kas, dan margin.',
    'Recent transactions': 'Transaksi terbaru',
    'Quick actions': 'Aksi cepat',
    'Add manually': 'Tambah manual',
    'Simple cashbook form': 'Form buku kas sederhana',
    'Paid invoices post to cashbook': 'Faktur lunas masuk ke buku kas',
    'Tax estimator': 'Estimasi pajak',
    'Export landed cost': 'Biaya ekspor sampai tujuan',
    'View estimate & Audit Card': 'Lihat estimasi & Kartu Audit',
    'Describe a transaction': 'Ceritakan transaksi',
    'Add transaction manually': 'Tambah transaksi manual',
    'Save only': 'Simpan saja',
    'View all': 'Lihat semua',
    'Delete invoice': 'Hapus faktur',
    'Mark as paid': 'Tandai lunas',
    'Mark as unpaid': 'Tandai belum dibayar',
    'New invoice': 'Faktur baru',
    'Invoice': 'Faktur',
    'Nothing here yet': 'Belum ada isi',
    'No results': 'Tidak ada hasil',
    'Owner deposit': 'Setoran pemilik',
    'Owner withdrawal': 'Penarikan pemilik',
    'Customer debt repayment': 'Pembayaran utang pelanggan',
    'Customer debt collection': 'Penagihan utang pelanggan',
    'Business expense': 'Pengeluaran usaha',
    'Sale': 'Penjualan',
    'Refund': 'Refund',
    'Other': 'Lainnya',
    'Retail sales': 'Penjualan eceran',
    'Wholesale': 'Grosir',
    'Export sales': 'Penjualan ekspor',
    'Receivable collection': 'Penagihan piutang',
    'Unclassified': 'Belum dikelompokkan',
    'Monthly': 'Bulanan',
    'Weekly': 'Mingguan',
    'This month': 'Bulan ini',
    'Last 30 days': '30 hari terakhir',
    'Last 90 days': '90 hari terakhir',
    'Last 12 months': '12 bulan terakhir',
    'All time': 'Semua waktu',
    'How is this calculated?': 'Bagaimana ini dihitung?',
    'View-only': 'Hanya lihat',
    'View only': 'Hanya lihat',
    'Account menu': 'Menu akun',
    'Notifications': 'Notifikasi',
    'Sign out': 'Keluar',
    'Enter a valid email address to sign in.': 'Masukkan alamat email yang valid untuk masuk.',
    'Enter a valid email address.': 'Masukkan alamat email yang valid.',
    'Please enter your full name.': 'Masukkan nama lengkap Anda.',
    'Please enter your business name.': 'Masukkan nama usaha Anda.',
    'Password must be at least 6 characters.': 'Kata sandi minimal 6 karakter.',
    'Hide password': 'Sembunyikan kata sandi',
    'Show password': 'Tampilkan kata sandi',
    'Unread': 'Belum dibaca',
    'Primary navigation': 'Navigasi utama',
    'Expand sidebar': 'Buka sidebar',
    'Collapse sidebar': 'Tutup sidebar',
    'Switch to light mode': 'Ganti ke mode terang',
    'Switch to dark mode': 'Ganti ke mode gelap',
    'Months of runway': 'Bulan ketahanan kas',
    'Total business revenue': 'Total pendapatan usaha',
    'Total expenses': 'Total pengeluaran',
    'Net profit': 'Laba bersih',
    'Available business cash': 'Kas usaha tersedia',
    'Profitable': 'Untung',
    'Loss': 'Rugi',
    'Monthly': 'Bulanan',
    'Weekly': 'Mingguan',
    'Recorded sales': 'Penjualan tercatat',
    'Remaining allowance': 'Sisa batas bebas pajak',
    'Tax Readiness Score': 'Skor Kesiapan Pajak',
    'Please review before saving': 'Cek dulu sebelum disimpan',
    'Please correct this information before saving': 'Perbaiki dulu data ini sebelum disimpan',
    'Waiting for your confirmation': 'Menunggu konfirmasi Anda',
    'Cashbook updated': 'Buku kas diperbarui',
    'Saved as pending': 'Disimpan sebagai perlu dicek',
    'Done': 'Selesai',
    'Note': 'Info',
    'Copied': 'Disalin',
    'Copy manually': 'Salin manual',
    'Rule saved': 'Aturan disimpan',
    'Sample data restored': 'Data contoh dipulihkan'
  };

  // Dynamic phrases with numbers or names that exact lookup cannot catch.
  const PATTERNS = [
    [/^(\d+(?:[.,]\d+)?)% of allowance used$/, (m) => `${m[1]}% batas terpakai`],
    [/^(\d+) items? need your review$/, (m) => `${m[1]} catatan perlu dicek`],
    [/^(\d+) transactions? waiting for your confirmation$/, (m) => `${m[1]} transaksi menunggu konfirmasi Anda`],
    [/^(\d+) items? awaiting confirmation$/, (m) => `${m[1]} catatan perlu dicek`],
    [/^(\d+) pending items? in this workspace (?:is|are) excluded until confirmed\.?$/, (m) => `${m[1]} catatan belum dicek di ruang kerja ini tidak dihitung sampai dikonfirmasi.`],
    [/^(.+) · not counted until you confirm$/, (m) => `${m[1]} · belum dihitung sampai Anda konfirmasi`],
    [/^(.+) · (\d+) entries$/, (m) => `${m[1]} · ${m[2]} entri`],
    [/^Only confirmed sales in (.+)$/, (m) => `Hanya penjualan terkonfirmasi di ${m[1]}`],
    [/^Sample data · version (.+)$/, (m) => `Data contoh · versi ${m[1]}`],
    [/^(\d+) months? of runway$/, (m) => `${m[1]} bulan ketahanan kas`]
  ];

  const textOrigin = new WeakMap();
  const textShown = new WeakMap();
  const attrOrigin = new WeakMap();
  const attrShown = new WeakMap();
  const trackedText = new Set();
  const trackedAttr = new Set();
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  let observer = null;
  let scheduled = false;

  function readLang() {
    try { return localStorage.getItem(KEY) === 'id' ? 'id' : 'en'; } catch (_) { return 'en'; }
  }
  let lang = readLang();

  function lookup(base) {
    const key = String(base || '').replace(/\s+/g, ' ').trim();
    if (!key) return null;
    const hit = ID[key];
    if (typeof hit === 'string') return hit;
    for (const [re, fn] of PATTERNS) {
      const m = re.exec(key);
      if (m) return fn(m);
    }
    return null;
  }
  function swap(base) {
    const hit = lookup(base);
    if (hit === null) return base;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(base);
    return m ? m[1] + hit + m[3] : hit;
  }
  function skipped(el) {
    return !el || SKIP_TAGS.has(el.tagName) || el.closest('.notranslate, [data-no-i18n], [contenteditable="true"]');
  }

  function apply(root) {
    if (lang !== 'id' || !root) return;
    const scope = root.nodeType === 1 ? root : document.body;
    if (scope.closest && skipped(scope)) return;
    // Text nodes
    if (scope.nodeType === 3) { translateText(scope); }
    else {
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, null);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(translateText);
    }
    // Attribute nodes on elements
    if (scope.querySelectorAll) {
      const all = [scope].concat(Array.from(scope.querySelectorAll('[placeholder],[title],[aria-label]')));
      all.forEach((el) => {
        if (el.nodeType !== 1 || skipped(el)) return;
        ATTRS.forEach((attr) => {
          const cur = el.getAttribute(attr);
          if (cur === null) return;
          let map = attrOrigin.get(el);
          let shownMap = attrShown.get(el);
          let base = map && map[attr];
          if (base === undefined || (shownMap && shownMap[attr] !== cur)) {
            if (!map) { map = {}; attrOrigin.set(el, map); }
            base = cur; map[attr] = base;
          }
          const next = swap(base);
          if (!shownMap) { shownMap = {}; attrShown.set(el, shownMap); }
          shownMap[attr] = next;
          trackedAttr.add(el);
          if (next !== cur) el.setAttribute(attr, next);
        });
      });
    }
  }

  function translateText(node) {
    const parent = node.parentElement;
    if (!parent || skipped(parent)) return;
    const cur = node.nodeValue;
    if (!cur || !cur.trim()) return;
    let base = textOrigin.get(node);
    if (base === undefined || textShown.get(node) !== cur) { base = cur; textOrigin.set(node, base); }
    const next = swap(base);
    textShown.set(node, next);
    if (next !== cur) node.nodeValue = next;
    if (next !== base) trackedText.add(node);
  }

  function restoreEnglish(root) {
    trackedText.forEach((node) => {
      if (!node.isConnected) { trackedText.delete(node); return; }
      if (root && !root.contains(node)) return;
      const base = textOrigin.get(node);
      if (base !== undefined) node.nodeValue = base;
      trackedText.delete(node);
    });
    trackedAttr.forEach((el) => {
      if (!el.isConnected) { trackedAttr.delete(el); return; }
      if (root && !root.contains(el)) return;
      const map = attrOrigin.get(el);
      const shown = attrShown.get(el);
      if (map && shown) ATTRS.forEach((attr) => { if (map[attr] !== undefined && shown[attr] === el.getAttribute(attr)) el.setAttribute(attr, map[attr]); });
      trackedAttr.delete(el);
    });
  }

  function scheduleApply(root) {
    if (lang !== 'id' || scheduled) return;
    scheduled = true;
    const run = () => { scheduled = false; apply(root && root.isConnected ? root : document.body); };
    Promise.resolve().then(run);
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== 'function') return;
    observer = new MutationObserver((mutations) => {
      if (lang !== 'id') return;
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => { if (n.nodeType === 1 || n.nodeType === 3) apply(n); });
        } else if (m.type === 'characterData') {
          apply(m.target);
        } else if (m.type === 'attributes' && m.target.nodeType === 1) {
          apply(m.target);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function setLang(next) {
    const target = next === 'id' ? 'id' : 'en';
    if (target === lang) return;
    lang = target;
    try { localStorage.setItem(KEY, lang); } catch (_) { /* ignore */ }
    document.documentElement.lang = lang === 'id' ? 'id' : 'en';
    try { window.dispatchEvent(new CustomEvent('kasmate:lang', { detail: { lang } })); } catch (_) { /* ignore */ }
    if (KM.App && typeof KM.App.onLanguageChange === 'function') { KM.App.onLanguageChange(); return; }
    if (lang === 'en') restoreEnglish(); else { startObserver(); apply(document.body); }
  }

  function toggleHtml() {
    return `<div class="lang-toggle" role="group" aria-label="Language / Bahasa" data-no-i18n>
      <button type="button" class="${lang === 'en' ? 'is-active' : ''}" data-set-lang="en" aria-pressed="${lang === 'en'}">EN</button>
      <button type="button" class="${lang === 'id' ? 'is-active' : ''}" data-set-lang="id" aria-pressed="${lang === 'id'}">ID</button>
    </div>`;
  }

  function bindToggle(root) {
    if (!root) return;
    root.querySelectorAll('[data-set-lang]').forEach((btn) => {
      if (btn.dataset.langBound === '1') return;
      btn.dataset.langBound = '1';
      btn.addEventListener('click', (e) => { e.stopPropagation(); setLang(btn.getAttribute('data-set-lang')); });
    });
  }

  function t(key) { return lang === 'id' && ID[key] ? ID[key] : key; }
  function refreshToggle() {
    document.querySelectorAll('.lang-toggle [data-set-lang]').forEach((btn) => {
      const on = btn.getAttribute('data-set-lang') === lang;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  KM.I18n = { getLang: () => lang, setLang, t, apply, restoreEnglish, startObserver, toggleHtml, bindToggle, refreshToggle, scheduleApply };
})();
