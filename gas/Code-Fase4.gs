/**
 * =====================================================================
 * PresensiPintar Cloud — BACKEND FASE 4 (Pembayaran, Tagihan, Aktivasi)
 * File tambahan untuk project Google Apps Script Anda.
 * ---------------------------------------------------------------------
 * CARA PASANG (5 langkah):
 *
 * 1) Buka https://script.google.com -> project PresensiPintar Anda.
 * 2) Tambah file baru: klik "+" di sebelah panel Files -> Script ->
 *    beri nama "Code-Fase4" -> tempel SELURUH isi file ini -> simpan.
 * 3) Ubah BILLING_CONFIG di bawah:
 *      - CODE_SECRET   : ganti dengan string acak panjang milik Anda.
 *      - OWNER_WA      : nomor WA penyedia untuk konfirmasi pembayaran.
 *      - BANK_ACCOUNTS : rekening tujuan transfer (boleh lebih dari satu).
 *    Setelah itu jalankan fungsi testBillingSetup() dari editor
 *    (pilih fungsi di dropdown -> Run) dan lihat Execution log.
 * 4) Buka file Code.gs utama Anda -> di dalam doPost, cari bagian yang
 *    mengembalikan pesan "Action ... tidak dikenali", lalu tambahkan
 *    TIGA BARIS ini tepat SEBELUM baris default tersebut:
 *
 *      if (action === 'getBillingInfo')   return billJson_(getBillingInfo_(body.payload));
 *      if (action === 'createInvoice')    return billJson_(createInvoice_(body.payload));
 *      if (action === 'activateWithCode') return billJson_(activateWithCode_(body.payload));
 *
 *    Sesuaikan penulisan variabel `action` dan `body.payload` dengan
 *    yang dipakai doPost Anda (misal: req.action / data.payload).
 * 5) DEPLOY ULANG — LANGKAH PALING PENTING: menu Deploy ->
 *    Manage deployments -> ikon pensil (Edit) -> Version: "New version"
 *    -> Deploy. URL Web App TIDAK berubah, jadi file HTML di GitHub
 *    tidak perlu diubah sama sekali. (Bila hanya menekan Deploy baru,
 *    Anda dapat URL baru dan error "tidak dikenali" tetap muncul.)
 *
 * ALUR LENGKAP SETELAH TERPASANG:
 *   - Sekolah buka pembayaran.html -> pilih paket & durasi -> buat
 *     tagihan (dicatat PENDING + kode unik 3 digit terakhir nominal).
 *   - Sekolah transfer tepat sesuai nominal lalu klik
 *     "Konfirmasi via WhatsApp" ke nomor penyedia Anda.
 *   - Anda verifikasi transfer, lalu jalankan di editor Apps Script:
 *         generateActivationCode('slug-sekolah', 'PRO', 3)
 *     Kode (mis. PRO-3M-1A2B3C4D) dikirim ke WA sekolah.
 *   - Sekolah input kode di aktivasi.html -> paket langsung aktif,
 *     tagihan PENDING terbaru otomatis ditandai LUNAS.
 *
 * Catatan mode demo: bila suatu saat ingin halaman pembayaran /
 * tagihan / aktivasi berjalan tanpa backend, cukup kosongkan
 * API_URL di ketiga file HTML tersebut (data jadi mock browser).
 * =====================================================================
 */

/* ============================ KONFIGURASI ============================ */

var BILLING_CONFIG = {
  // ID spreadsheet master. Kosongkan ('') bila project Apps Script Anda
  // terikat langsung (bound) ke spreadsheet master. Isi bila project
  // berdiri sendiri (standalone) agar data tenant bisa ditemukan.
  MASTER_SPREADSHEET_ID: '',

  // Nama sheet registry tenant. Kosongkan ('') untuk deteksi otomatis:
  // file ini akan mencari sheet yang punya kolom header "slug".
  REGISTRY_SHEET_NAME: '',

  // Nama sheet penyimpanan tagihan (dibuat otomatis bila belum ada).
  INVOICE_SHEET_NAME: 'Invoices',

  // RAHASIA tanda tangan kode aktivasi. WAJIB DIGANTI dengan string
  // acak panjang (32-64 karakter) milik Anda sendiri. Kode aktivasi
  // dibuat lewat generateActivationCode() di bagian paling bawah.
  CODE_SECRET: 'GANTI-DENGAN-STRING-RAHASIA-ACAK-PANJANG-MILIK-ANDA-2026',

  // Data penyedia layanan — tampil di halaman pembayaran & tagihan.
  OWNER_WA: '6281234567890',
  OWNER_NAME: 'Penyedia PresensiPintar',
  BANK_ACCOUNTS: [
    { bank: 'BCA', number: '1234567890', name: 'Nama Pemilik Rekening' }
  ],

  // Link pembayaran online per paket (Midtrans/Xendit). Kosongkan ('')
  // bila belum dipakai — pilihan "Link Pembayaran" otomatis tampil
  // "Belum tersedia" di halaman pembayaran.
  GATEWAY_LINKS: { PRO: '', GROUP: '' },

  // 1 bulan langganan dihitung 30 hari (konsisten dengan mode demo).
  DAYS_PER_MONTH: 30
};

/* Paket harga cadangan — dipakai bila APP_CONFIG.SAAS.PLANS tidak ada
 * di project Anda. Bila backend Anda sudah punya APP_CONFIG.SAAS.PLANS,
 * konfigurasi itu otomatis dipakai; harga teks seperti "Rp 15.000"
 * juga otomatis diparse menjadi angka bila price_num tidak ada. */
var BILLING_PLANS = [
  { id: 'TRIAL', name: 'Uji Coba', price: 'Gratis', period: '30 hari', price_num: 0, highlight: false,
    features: ['Semua fitur inti', 'Siswa & guru tak terbatas', '1 sekolah', 'Bantuan via WhatsApp'] },
  { id: 'PRO', name: 'Sekolah', price: 'Rp 15.000', period: 'per bulan', price_num: 15000, highlight: true,
    features: ['Semua fitur TRIAL', 'WA otomatis ke orang tua', 'Laporan & ekspor CSV', 'Dukungan prioritas'] },
  { id: 'GROUP', name: 'Yayasan', price: 'Rp 150.000', period: 'per bulan', price_num: 150000, highlight: false,
    features: ['Hingga 10 sekolah', 'Dashboard gabungan (roadmap)', 'Manajer akun khusus', 'SLA dukungan 1×24 jam'] }
];

var BILLING_SLUG_RE = /^[a-z0-9][a-z0-9-]{2,29}$/;
var BILLING_CODE_RE = /^[A-Z0-9]+-\d{1,2}M-[0-9A-F]{8}$/;

/* ===================== AMPLOP RESPONS & UTIL ===================== */

function billStamp_(o) {
  o.timestamp = new Date().toISOString();
  return o;
}
function billOk(msg, data) {
  return billStamp_({ success: true, message: msg, data: data || null, code: null });
}
function billErr(msg, code) {
  return billStamp_({ success: false, message: msg, data: null, code: code || 'ERROR' });
}
/* Output JSON siap kirim — dipakai oleh 3 baris routing di doPost. */
function billJson_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function billTz_() {
  try { return Session.getScriptTimeZone() || 'Asia/Jakarta'; }
  catch (e) { return 'Asia/Jakarta'; }
}
function billTodayStr_() { return Utilities.formatDate(new Date(), billTz_(), 'yyyy-MM-dd'); }
function billFmtDate_(d) { return Utilities.formatDate(d, billTz_(), 'yyyy-MM-dd'); }
function billAddDays_(isoDate, days) {
  var p = String(isoDate || '').split('-');
  var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  d.setDate(d.getDate() + days);
  return billFmtDate_(d);
}
function billDaysBetween_(fromIso, toIso) {
  function n(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }
  return Math.round((n(toIso) - n(fromIso)) / 86400000);
}
function billRp_(n) {
  return 'Rp ' + String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/* ===================== SPREADSHEET & SHEET ===================== */

function billSS_() {
  if (BILLING_CONFIG.MASTER_SPREADSHEET_ID) {
    try { return SpreadsheetApp.openById(BILLING_CONFIG.MASTER_SPREADSHEET_ID); }
    catch (e) { return null; }
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/* Cari sheet registry tenant: dari konfigurasi, atau otomatis dari
 * sheet mana pun yang baris header-nya memuat kolom "slug". */
function billRegistrySheet_() {
  var ss = billSS_();
  if (!ss) return null;
  if (BILLING_CONFIG.REGISTRY_SHEET_NAME) return ss.getSheetByName(BILLING_CONFIG.REGISTRY_SHEET_NAME);
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var last = sheets[i].getLastColumn();
    if (last < 1) continue;
    var header = sheets[i].getRange(1, 1, 1, last).getValues()[0];
    for (var j = 0; j < header.length; j++) {
      if (String(header[j] || '').trim().toLowerCase() === 'slug') return sheets[i];
    }
  }
  return null;
}

function billHeaderMap_(sheet) {
  var last = sheet.getLastColumn();
  var map = {};
  if (last < 1) return map;
  var header = sheet.getRange(1, 1, 1, last).getValues()[0];
  for (var i = 0; i < header.length; i++) {
    var k = String(header[i] || '').trim().toLowerCase();
    if (k && !map[k]) map[k] = i + 1;
  }
  return map;
}

/* Pastikan kolom dengan nama tertentu ada; buat di ujung kanan bila belum.
 * Mengembalikan nomor kolom (1-based). */
function billEnsureColumn_(sheet, name) {
  var map = billHeaderMap_(sheet);
  var k = name.toLowerCase();
  if (map[k]) return map[k];
  var col = Math.max(sheet.getLastColumn(), 1) + 1;
  sheet.getRange(1, col).setValue(name);
  return col;
}

function billResolveCol_(map, candidates) {
  for (var i = 0; i < candidates.length; i++) {
    var c = map[String(candidates[i]).toLowerCase()];
    if (c) return c;
  }
  return 0;
}

function billCellValue_(sheet, row, col) {
  if (!col) return '';
  var v = sheet.getRange(row, col).getValue();
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return billFmtDate_(v);
  return String(v).trim();
}

function billFindTenantRow_(registry, slug) {
  var map = billHeaderMap_(registry);
  var col = map['slug'];
  if (!col) return -1;
  var lastRow = registry.getLastRow();
  if (lastRow < 2) return -1;
  var vals = registry.getRange(2, col, lastRow - 1, 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim().toLowerCase() === slug) return i + 2;
  }
  return -1;
}

/* Kolom-kolom registry yang relevan untuk billing. Kolom "plan" dan
 * "plan_ends_at" dibuat otomatis pada pemanggilan pertama. */
function billTenantCols_(registry) {
  var map = billHeaderMap_(registry);
  return {
    slug: map['slug'] || 0,
    school: billResolveCol_(map, ['school_name', 'nama_sekolah', 'sekolah', 'name', 'nama']),
    trialEnd: billResolveCol_(map, ['trial_ends_at', 'trial_end_date', 'trial_ends', 'trial_end']),
    status: billResolveCol_(map, ['status', 'tenant_status']),
    plan: billEnsureColumn_(registry, 'plan'),
    planEnd: billEnsureColumn_(registry, 'plan_ends_at')
  };
}

/* Baca status langganan satu tenant. Status ditentukan dari tanggal:
 * plan_ends_at >= hari ini  -> ACTIVE
 * trial_ends_at >= hari ini -> TRIAL
 * selain itu                -> EXPIRED */
function billReadTenant_(registry, row, slug, cols) {
  var today = billTodayStr_();
  var schoolName = cols.school ? billCellValue_(registry, row, cols.school) : '';
  if (!schoolName) schoolName = slug;
  var trialEnd = cols.trialEnd ? billCellValue_(registry, row, cols.trialEnd) : '';
  var plan = billCellValue_(registry, row, cols.plan) || 'TRIAL';
  var planEnd = billCellValue_(registry, row, cols.planEnd);

  var state, endsAt, daysLeft, shownPlan;
  if (planEnd && planEnd >= today) {
    state = 'ACTIVE'; endsAt = planEnd; daysLeft = billDaysBetween_(today, planEnd); shownPlan = plan;
  } else if (trialEnd && trialEnd >= today) {
    state = 'TRIAL'; endsAt = trialEnd; daysLeft = billDaysBetween_(today, trialEnd); shownPlan = 'TRIAL';
  } else if (planEnd || trialEnd) {
    state = 'EXPIRED'; endsAt = planEnd || trialEnd; daysLeft = billDaysBetween_(today, endsAt); shownPlan = plan || 'TRIAL';
  } else {
    // Data lama tanpa tanggal sama sekali — perlakukan sebagai trial baru.
    state = 'TRIAL'; endsAt = billAddDays_(today, BILLING_CONFIG.DAYS_PER_MONTH * 1); daysLeft = BILLING_CONFIG.DAYS_PER_MONTH; shownPlan = 'TRIAL';
  }
  return {
    slug: slug,
    school_name: schoolName,
    plan: shownPlan,
    status: state,
    state: state,
    days_left: daysLeft,
    ends_at: endsAt,
    plan_ends_at: state === 'ACTIVE' ? planEnd : '',
    trial_ends_at: trialEnd || ''
  };
}

/* ===================== SHEET TAGIHAN ===================== */

function billInvoiceSheet_() {
  var ss = billSS_();
  if (!ss) return null;
  var sh = ss.getSheetByName(BILLING_CONFIG.INVOICE_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(BILLING_CONFIG.INVOICE_SHEET_NAME);
    sh.getRange(1, 1, 1, 12).setValues([[
      'invoice_id', 'tenant_slug', 'school_name', 'plan', 'cycles',
      'amount', 'unique_code', 'method', 'status', 'created_at', 'paid_at', 'notes'
    ]]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function billListInvoices_(slug) {
  var sh = billInvoiceSheet_();
  if (!sh) return [];
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  var map = billHeaderMap_(sh);
  var rows = sh.getRange(2, 1, lastRow - 1, sh.getLastColumn()).getValues();
  var out = [];
  for (var i = rows.length - 1; i >= 0; i--) { // terbaru di atas
    var r = rows[i];
    if (String(r[map['tenant_slug'] - 1] || '').trim().toLowerCase() !== slug) continue;
    out.push({
      invoice_id: String(r[map['invoice_id'] - 1] || ''),
      tenant_slug: slug,
      school_name: String(r[map['school_name'] - 1] || ''),
      plan: String(r[map['plan'] - 1] || ''),
      cycles: parseInt(r[map['cycles'] - 1], 10) || 1,
      amount: Number(r[map['amount'] - 1]) || 0,
      unique_code: parseInt(r[map['unique_code'] - 1], 10) || 0,
      method: String(r[map['method'] - 1] || 'TRANSFER'),
      status: String(r[map['status'] - 1] || 'PENDING'),
      created_at: billSafeDateCell_(r[map['created_at'] - 1])
    });
  }
  return out;
}

function billSafeDateCell_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return billFmtDate_(v);
  return String(v || '');
}

/* Tandai tagihan PENDING terbaru milik slug sebagai PAID. */
function billMarkInvoicePaid_(slug) {
  var sh = billInvoiceSheet_();
  if (!sh) return;
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  var map = billHeaderMap_(sh);
  var rows = sh.getRange(2, 1, lastRow - 1, sh.getLastColumn()).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][map['tenant_slug'] - 1] || '').trim().toLowerCase() === slug &&
        String(rows[i][map['status'] - 1] || '').trim() === 'PENDING') {
      sh.getRange(i + 2, map['status']).setValue('PAID');
      if (map['paid_at']) sh.getRange(i + 2, map['paid_at']).setValue(billTodayStr_());
      return;
    }
  }
}

/* ===================== PAKET & INFO PEMBAYARAN ===================== */

function billParseRupiah_(s) {
  var digits = String(s || '').replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

/* Paket terpadu: pakai APP_CONFIG.SAAS.PLANS bila ada, selain itu
 * BILLING_PLANS. price_num dijamin terisi (parse dari harga teks). */
function billingPlansNormalized_() {
  var src = BILLING_PLANS;
  try {
    if (typeof APP_CONFIG !== 'undefined' && APP_CONFIG && APP_CONFIG.SAAS &&
        APP_CONFIG.SAAS.PLANS && APP_CONFIG.SAAS.PLANS.length) {
      src = APP_CONFIG.SAAS.PLANS;
    }
  } catch (e) { /* pakai cadangan */ }
  return (src || []).map(function (pl) {
    var out = {
      id: pl.id, name: pl.name, price: pl.price, period: pl.period,
      price_num: (typeof pl.price_num === 'number') ? pl.price_num : billParseRupiah_(pl.price),
      highlight: !!pl.highlight,
      features: pl.features || []
    };
    return out;
  });
}

function paymentInfo_() {
  return {
    owner_wa: String(BILLING_CONFIG.OWNER_WA || '').replace(/\D/g, ''),
    owner_name: BILLING_CONFIG.OWNER_NAME,
    bank_accounts: (BILLING_CONFIG.BANK_ACCOUNTS || []).map(function (b) {
      return { bank: b.bank, number: String(b.number || ''), name: b.name || '' };
    }),
    gateway_links: BILLING_CONFIG.GATEWAY_LINKS || {}
  };
}

/* ===================== AKSI 1: getBillingInfo ===================== */

function getBillingInfo_(p) {
  var slug = String((p && p.tenant) || '').trim().toLowerCase();
  if (!BILLING_SLUG_RE.test(slug)) return billErr('Slug tidak valid (huruf kecil/angka/tanda hubung, 3-30 karakter).', 'VALIDATION_ERROR');

  var registry = billRegistrySheet_();
  if (!registry) {
    return billErr('Sheet registry tenant tidak ditemukan. Isi BILLING_CONFIG.REGISTRY_SHEET_NAME atau MASTER_SPREADSHEET_ID di Code-Fase4.gs.', 'SETUP_ERROR');
  }
  var row = billFindTenantRow_(registry, slug);
  if (row < 0) return billErr('Sekolah "' + slug + '" tidak ditemukan. Periksa kembali slug portal Anda.', 'TENANT_NOT_FOUND');

  var cols = billTenantCols_(registry);
  var sub = billReadTenant_(registry, row, slug, cols);
  return billOk('Informasi langganan dimuat.', {
    subscription: sub,
    invoices: billListInvoices_(slug),
    plans: billingPlansNormalized_(),
    payment_info: paymentInfo_()
  });
}

/* ===================== AKSI 2: createInvoice ===================== */

function createInvoice_(p) {
  var slug = String((p && p.tenant) || '').trim().toLowerCase();
  if (!BILLING_SLUG_RE.test(slug)) return billErr('Slug tidak valid.', 'VALIDATION_ERROR');

  var registry = billRegistrySheet_();
  if (!registry) return billErr('Sheet registry tenant tidak ditemukan (lihat BILLING_CONFIG di Code-Fase4.gs).', 'SETUP_ERROR');
  var row = billFindTenantRow_(registry, slug);
  if (row < 0) return billErr('Sekolah "' + slug + '" tidak ditemukan.', 'TENANT_NOT_FOUND');
  var cols = billTenantCols_(registry);
  var sub = billReadTenant_(registry, row, slug, cols);

  var plans = billingPlansNormalized_();
  var plan = null;
  for (var i = 0; i < plans.length; i++) {
    if (plans[i].id === String(p.plan || '').toUpperCase() && plans[i].id !== 'TRIAL') { plan = plans[i]; break; }
  }
  if (!plan) return billErr('Paket tidak dikenal atau tidak dijual. Pilih PRO / GROUP.', 'VALIDATION_ERROR');
  if (!plan.price_num || plan.price_num <= 0) {
    return billErr('Harga paket ' + plan.id + ' belum dikonfigurasi di backend (APP_CONFIG.SAAS.PLANS / BILLING_PLANS).', 'SETUP_ERROR');
  }

  var cycles = parseInt(p.cycles, 10);
  if (!cycles || cycles < 1 || cycles > 12) return billErr('Durasi berlangganan 1-12 bulan.', 'VALIDATION_ERROR');

  var method = (p.method === 'GATEWAY') ? 'GATEWAY' : 'TRANSFER';
  var gwUrl = '';
  if (method === 'GATEWAY') {
    gwUrl = String((BILLING_CONFIG.GATEWAY_LINKS || {})[plan.id] || '').trim();
    if (!gwUrl) return billErr('Link pembayaran belum tersedia untuk paket ini — gunakan Transfer Manual.', 'GATEWAY_UNAVAILABLE');
  }

  var uniq = 100 + Math.floor(Math.random() * 900);
  var amount = plan.price_num * cycles + uniq;
  var invoiceId = 'INV-' + Utilities.formatDate(new Date(), billTz_(), 'yyyyMMdd') + '-' +
    ('0000' + Math.floor(Math.random() * 10000)).slice(-4);
  var today = billTodayStr_();

  var sh = billInvoiceSheet_();
  if (!sh) return billErr('Spreadsheet master tidak dapat dibuka. Isi BILLING_CONFIG.MASTER_SPREADSHEET_ID.', 'SETUP_ERROR');
  sh.appendRow([invoiceId, slug, sub.school_name, plan.id, cycles, amount, uniq, method, 'PENDING', today, '', '']);

  var waText = 'Konfirmasi pembayaran tagihan ' + invoiceId + ' (' + sub.school_name + ', slug: ' + slug +
    ') — nominal ' + billRp_(amount) + ' (kode unik ' + uniq + '). Mohon diverifikasi, terima kasih.';
  var waUrl = 'https://wa.me/' + String(BILLING_CONFIG.OWNER_WA || '').replace(/\D/g, '') +
    '?text=' + encodeURIComponent(waText);

  var invoice = {
    invoice_id: invoiceId, tenant_slug: slug, school_name: sub.school_name,
    plan: plan.id, cycles: cycles, amount: amount, unique_code: uniq,
    method: method, status: 'PENDING', created_at: today
  };
  return billOk('Tagihan ' + invoiceId + ' berhasil dibuat.', {
    invoice: invoice,
    payment_info: paymentInfo_(),
    gateway_url: gwUrl,
    confirm_wa_url: waUrl
  });
}

/* ===================== AKSI 3: activateWithCode ===================== */

/* Tanda tangan 8 karakter heksadesimal dari HMAC(secret, slug|plan|bulan).
 * Kode bersifat khusus per sekolah tanpa perlu menyimpannya di sheet. */
function billHmacHex_(s) {
  var bytes = Utilities.computeHmacSha256Signature(String(s), String(BILLING_CONFIG.CODE_SECRET));
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    hex += ('0' + (bytes[i] & 0xFF).toString(16)).slice(-2);
  }
  return hex.toUpperCase();
}

function activateWithCode_(p) {
  var slug = String((p && p.tenant) || '').trim().toLowerCase();
  var code = String((p && p.code) || '').trim().toUpperCase();
  if (!BILLING_SLUG_RE.test(slug)) return billErr('Slug tidak valid.', 'VALIDATION_ERROR');
  if (!BILLING_CODE_RE.test(code)) return billErr('Format kode salah. Contoh: PRO-3M-1A2B3C4D', 'CODE_INVALID');
  if (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0) {
    return billErr('CODE_SECRET di Code-Fase4.gs belum diganti — kode aktivasi belum bisa divalidasi. Ganti dulu lalu deploy ulang.', 'SETUP_ERROR');
  }

  var m = /^([A-Z0-9]+)-(\d{1,2})M-([0-9A-F]{8})$/.exec(code);
  var planId = m[1];
  var months = Math.min(12, Math.max(1, parseInt(m[2], 10)));

  var plans = billingPlansNormalized_();
  var plan = null;
  for (var i = 0; i < plans.length; i++) {
    if (plans[i].id === planId && plans[i].id !== 'TRIAL') { plan = plans[i]; break; }
  }
  if (!plan) return billErr('Paket pada kode ("' + planId + '") tidak dikenal.', 'CODE_INVALID');

  var expect = billHmacHex_(slug + '|' + planId + '|' + months).substring(0, 8);
  if (m[3] !== expect) {
    return billErr('Kode tidak cocok untuk sekolah "' + slug + '". Pastikan slug portal dan kode persis seperti yang dikirim penyedia.', 'CODE_INVALID');
  }

  var registry = billRegistrySheet_();
  if (!registry) return billErr('Sheet registry tenant tidak ditemukan (lihat BILLING_CONFIG di Code-Fase4.gs).', 'SETUP_ERROR');
  var row = billFindTenantRow_(registry, slug);
  if (row < 0) return billErr('Sekolah "' + slug + '" tidak ditemukan.', 'TENANT_NOT_FOUND');

  var cols = billTenantCols_(registry);
  var today = billTodayStr_();
  var current = billCellValue_(registry, row, cols.planEnd);
  // Tumpuk masa aktif: bila masih aktif, masa baru mulai setelah masa kini.
  var start = (current && current >= today) ? current : today;
  var newEnd = billAddDays_(start, months * BILLING_CONFIG.DAYS_PER_MONTH);

  registry.getRange(row, cols.plan).setValue(planId);
  registry.getRange(row, cols.planEnd).setValue(newEnd);

  // Angkat status tenant bila kolom status/tenant_status ada dan nilainya
  // TRIAL atau EXPIRED. Nilai SUSPENDED tidak disentuh (keputusan penyedia).
  if (cols.status) {
    var st = billCellValue_(registry, row, cols.status).toUpperCase();
    if (st === 'TRIAL' || st === 'EXPIRED') registry.getRange(row, cols.status).setValue('ACTIVE');
  }

  billMarkInvoicePaid_(slug);

  var sub = billReadTenant_(registry, row, slug, cols);
  return billOk('Aktivasi berhasil! Paket ' + planId + ' aktif hingga ' + newEnd + '.', {
    subscription: sub
  });
}

/* ============ FUNGSI EDITOR UNTUK PENYEDIA (tanpa lewat web) ============ */

/* Buat kode aktivasi untuk satu sekolah. Jalankan dari editor Apps
 * Script (pilih fungsi ini -> Run), contoh argumen di baris fungsi:
 *   generateActivationCode('sma5bdg', 'PRO', 3)
 * Kode tampil di Execution log / hasil return. Kirim ke WA sekolah. */
function generateActivationCode(slug, planId, months) {
  slug = String(slug || '').trim().toLowerCase();
  planId = String(planId || 'PRO').trim().toUpperCase();
  months = Math.min(12, Math.max(1, parseInt(months || 3, 10)));
  if (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0) {
    Logger.log('GAGAL: ganti dulu BILLING_CONFIG.CODE_SECRET di Code-Fase4.gs, simpan, lalu jalankan lagi.');
    return null;
  }
  var code = planId + '-' + months + 'M-' + billHmacHex_(slug + '|' + planId + '|' + months).substring(0, 8);
  Logger.log('Kode aktivasi untuk "' + slug + '" (paket ' + planId + ', ' + months + ' bulan): ' + code);
  return code;
}

/* Cek cepat seluruh konfigurasi & koneksi data. Jalankan dari editor,
 * lalu baca Execution log. */
function testBillingSetup() {
  var lines = [];
  function line(ok, msg) { lines.push((ok ? '[OK]  ' : '[GANTI/CEK] ') + msg); }

  var ss = billSS_();
  if (!ss) {
    Logger.log('GAGAL: spreadsheet master tidak ditemukan. Isi MASTER_SPREADSHEET_ID di BILLING_CONFIG.');
    return 'GAGAL';
  }
  line(true, 'Spreadsheet master: "' + ss.getName() + '"');

  var registry = billRegistrySheet_();
  if (!registry) {
    Logger.log(lines.join('\n') + '\n[GANTI/CEK] Sheet registry tenant tidak ditemukan. Isi REGISTRY_SHEET_NAME.');
    return 'GAGAL';
  }
  var cols = billTenantCols_(registry); // sekaligus membuat kolom plan & plan_ends_at bila belum ada
  line(true, 'Registry tenant: sheet "' + registry.getName() + '" (' + (registry.getLastRow() - 1) + ' baris data)');
  line(!!cols.school, 'Kolom nama sekolah: ' + (cols.school ? 'ditemukan' : 'tidak ada — nama sekolah akan memakai slug'));
  line(!!cols.trialEnd, 'Kolom tanggal trial: ' + (cols.trialEnd ? 'ditemukan' : 'tidak ada — tenant tanpa paket akan dianggap EXPIRED'));
  line(true, 'Kolom billing "plan" & "plan_ends_at": siap (kolom ' + cols.plan + ' & ' + cols.planEnd + ')');

  var sh = billInvoiceSheet_();
  line(!!sh, 'Sheet tagihan "' + BILLING_CONFIG.INVOICE_SHEET_NAME + '": ' + (sh ? 'siap (' + Math.max(0, sh.getLastRow() - 1) + ' tagihan)' : 'gagal dibuat'));

  line(String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') !== 0, 'CODE_SECRET: ' + (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0 ? 'MASIH DEFAULT — wajib diganti' : 'sudah diganti'));
  line(String(BILLING_CONFIG.OWNER_WA).replace(/\D/g, '') !== '6281234567890', 'OWNER_WA: ' + BILLING_CONFIG.OWNER_WA + ((String(BILLING_CONFIG.OWNER_WA).replace(/\D/g, '') === '6281234567890') ? ' (masih contoh)' : ''));
  line(String((BILLING_CONFIG.BANK_ACCOUNTS[0] || {}).number) !== '1234567890', 'Rekening bank: ' + ((BILLING_CONFIG.BANK_ACCOUNTS[0] || {}).bank + ' ' + (BILLING_CONFIG.BANK_ACCOUNTS[0] || {}).number) + (((BILLING_CONFIG.BANK_ACCOUNTS[0] || {}).number === '1234567890') ? ' (masih contoh)' : ''));

  Logger.log(lines.join('\n'));
  return lines.join('\n');
}
