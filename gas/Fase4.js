/**
 * Fase4.js — Billing, Tagihan & Aktivasi Mandiri (PresensiPintar Fase 4)
 * ---------------------------------------------------------------------
 * File INI PENGGANTI Code-Fase4.gs lama (hapus Code-Fase4.gs bila masih ada
 * di project agar tidak ada fungsi ganda).
 *
 * Perbedaan vs Code-Fase4.gs:
 *  - Terintegrasi native arsitektur Fase 3: memakai masterDb_(),
 *    resolveTenantBySlug_(), apiResponse() — tanpa deteksi otomatis sheet.
 *  - Registry = sheet TENANTS di spreadsheet MASTER. Kolom billing
 *    "plan_ends_at" dibuat OTOMATIS di ujung kanan bila belum ada.
 *  - Kode aktivasi format sama (PRO-3M-XXXXXXXX, HMAC) tetapi SEKALI PAKAI
 *    (tercatat di sheet ActivationCodes) — tidak bisa dipakai berulang.
 *  - Rate limit: aktivasi maks 5 percobaan gagal / 10 menit; pembuatan
 *    tagihan maks 5 / 10 menit per sekolah.
 *
 * Kontrak API (dipanggil router Kode.js, sudah sesuai frontend
 * pembayaran.html / tagihan.html / aktivasi.html):
 *   getBillingInfo(payload={tenant})          → data.subscription/invoices/plans/payment_info
 *   createInvoice(payload={tenant,plan,cycles,method}) → data.invoice/payment_info/gateway_url/gateway_auto/confirm_wa_url
 *   activateWithCode(payload={tenant,code})   → data.subscription
 *
 * Fase 6 (Gateway.js): method GATEWAY dengan Midtrans terpasang → transaksi
 * Snap dibuat otomatis saat tagihan dibuat (pembayaran lunas + aktivasi
 * otomatis via notifikasi gateway). Tanpa Midtrans → fallback ke
 * GATEWAY_LINKS statis seperti sebelumnya.
 *
 * LANGKAH PASANG:
 *  1. Ganti isi Fase4 lama di project Apps Script dengan file ini.
 *  2. Isi BILLING_CONFIG di bawah (CODE_SECRET, OWNER_WA, BANK_ACCOUNTS).
 *  3. Pastikan ACTION_PERMISSIONS (SecurityService.js) memuat 3 aksi ini
 *     dengan roles: null, dan case router sudah ada di Kode.js.
 *  4. Deploy ulang: Deploy → Manage deployments → Edit → New version.
 *  5. Jalankan testBillingSetup() dari editor untuk cek konfigurasi.
 */

/* ============================ KONFIGURASI ============================ */

const BILLING_CONFIG = {
  // RAHASIA tanda tangan kode aktivasi — WAJIB DIGANTI dengan string acak
  // panjang (32-64 karakter). Dipakai generateActivationCode() & validasi.
  CODE_SECRET: 'GANTI-DENGAN-STRING-RAHASIA-ACAK-PANJANG-MILIK-ANDA-2026',

  // Data penyedia — tampil di halaman pembayaran & tagihan.
  OWNER_WA: '6281234567890',
  OWNER_NAME: 'Penyedia PresensiPintar',
  BANK_ACCOUNTS: [
    { bank: 'BCA', number: '1234567890', name: 'Nama Pemilik Rekening' }
  ],

  // Link pembayaran online per paket (Midtrans/Xendit). Kosongkan ('') bila
  // belum dipakai — pilihan "Link Pembayaran" otomatis "Belum tersedia".
  GATEWAY_LINKS: { PRO: '', GROUP: '' },

  // 1 bulan langganan dihitung 30 hari.
  DAYS_PER_MONTH: 30,

  INVOICE_SHEET_NAME: 'Invoices',
  ACTIVATION_SHEET_NAME: 'ActivationCodes'
};

const BILLING_SLUG_RE = /^[a-z0-9][a-z0-9-]{2,29}$/;
const BILLING_CODE_RE = /^[A-Z0-9]+-\d{1,2}M-[0-9A-F]{8}$/;

const BILLING_INVOICE_HEADERS = [
  'invoice_id', 'tenant_slug', 'school_name', 'plan', 'cycles',
  'amount', 'unique_code', 'method', 'status', 'created_at', 'paid_at', 'notes'
];

const BILLING_ACTIVATION_HEADERS = [
  'code', 'tenant_slug', 'plan', 'months', 'activated_until', 'used_at'
];

/* ===================== HELPER TANGGAL & FORMAT ===================== */

function billingTodayStr_() {
  return Utilities.formatDate(new Date(), APP_CONFIG.DEFAULT_TZ, 'yyyy-MM-dd');
}

function billingFmtDate_(d) {
  return Utilities.formatDate(d, APP_CONFIG.DEFAULT_TZ, 'yyyy-MM-dd');
}

function billingAddDays_(isoDate, days) {
  const p = String(isoDate || '').split('-');
  const d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  d.setDate(d.getDate() + days);
  return billingFmtDate_(d);
}

function billingDaysBetween_(fromIso, toIso) {
  function n(s) { const p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }
  return Math.round((n(toIso) - n(fromIso)) / 86400000);
}

function billingRp_(n) {
  return 'Rp ' + String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function billingParseRupiah_(s) {
  const digits = String(s || '').replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

function billingSafeDate_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return billingFmtDate_(v);
  return String(v || '');
}

/** Rate limit sederhana via CacheService. @returns true bila melebihi batas. */
function billingRateLimited_(key, max, windowSec) {
  const cache = CacheService.getScriptCache();
  const n = parseInt(cache.get(key) || '0', 10);
  if (n >= max) return true;
  cache.put(key, String(n + 1), windowSec);
  return false;
}

/* ===================== PAKET & INFO PEMBAYARAN ===================== */

/** Paket terpadu: pakai APP_CONFIG.SAAS.PLANS bila ada, selain itu cadangan
 *  bawaan file ini. price_num dijamin terisi (parse dari harga teks). */
function billingPlansNormalized_() {
  const src = (APP_CONFIG && APP_CONFIG.SAAS && APP_CONFIG.SAAS.PLANS && APP_CONFIG.SAAS.PLANS.length)
    ? APP_CONFIG.SAAS.PLANS
    : [];
  return (src || []).map(pl => ({
    id: pl.id,
    name: pl.name,
    price: pl.price,
    period: pl.period,
    price_num: (typeof pl.price_num === 'number') ? pl.price_num : billingParseRupiah_(pl.price),
    highlight: !!pl.highlight,
    features: pl.features || []
  }));
}

function billingPlanById_(planId) {
  const id = String(planId || '').trim().toUpperCase();
  const plans = billingPlansNormalized_();
  for (let i = 0; i < plans.length; i++) {
    if (String(plans[i].id).toUpperCase() === id) return plans[i];
  }
  return null;
}

function billingPaymentInfo_() {
  let gwEnabled = false;
  let gwMode = '';
  try {
    const gw = gwConfig_();
    gwEnabled = !!gw.enabled;
    gwMode = gw.mode || '';
  } catch (err) {
    console.error('billingPaymentInfo_ gateway error:', err);
  }
  return {
    owner_wa: String(BILLING_CONFIG.OWNER_WA || '').replace(/\D/g, ''),
    owner_name: BILLING_CONFIG.OWNER_NAME,
    bank_accounts: (BILLING_CONFIG.BANK_ACCOUNTS || []).map(b => ({
      bank: b.bank,
      number: String(b.number || ''),
      name: b.name || ''
    })),
    gateway_links: BILLING_CONFIG.GATEWAY_LINKS || {},
    gateway_enabled: gwEnabled,
    gateway_mode: gwMode
  };
}

/* ===================== REGISTRY TENANTS (MASTER) ===================== */

/** Pastikan kolom ada di registry; posisi kolom dibaca FISIK dari header
 *  (bukan urutan skema) agar aman terhadap perbedaan urutan sheet. */
function billingRegCol_(columnName) {
  const sh = masterDb_().getSheetByName('TENANTS');
  if (!sh) throw new Error('Registry TENANTS tidak ditemukan. Jalankan setupDatabase().');
  const last = Math.max(sh.getLastColumn(), 1);
  const header = sh.getRange(1, 1, 1, last).getValues()[0].map(h => String(h).trim());
  let idx = header.indexOf(columnName);
  if (idx === -1) {
    sh.getRange(1, last + 1).setValue(columnName);
    Logger.log('Fase4: kolom "' + columnName + '" ditambahkan ke registry TENANTS.');
    idx = last;
  }
  return idx + 1;
}

/** Tulis satu sel registry tenant (baris dari _rowIndex resolveTenantBySlug_). */
function billingSetRegField_(reg, columnName, value) {
  const sh = masterDb_().getSheetByName('TENANTS');
  if (!sh) throw new Error('Registry TENANTS tidak ditemukan. Jalankan setupDatabase().');
  const col = billingRegCol_(columnName);
  sh.getRange(reg._rowIndex, col).setValue(value);
}

/**
 * Baca status langganan satu tenant (bentuk "subscription" untuk frontend):
 * plan_ends_at >= hari ini  → ACTIVE
 * trial_ends_at >= hari ini → TRIAL
 * selain itu                → EXPIRED
 */
function billingReadTenant_(reg) {
  const today = billingTodayStr_();
  const slug = String(reg.slug || '').trim().toLowerCase();
  const schoolName = String(reg.school_name || '').trim() || slug;
  const trialEnd = normalizeDateStr(reg.trial_ends_at);
  const planEnd = normalizeDateStr(reg.plan_ends_at);
  const plan = String(reg.plan || '').trim() || 'TRIAL';

  let state, endsAt, daysLeft, shownPlan;
  if (planEnd && planEnd >= today) {
    state = 'ACTIVE'; endsAt = planEnd; daysLeft = billingDaysBetween_(today, planEnd); shownPlan = plan;
  } else if (trialEnd && trialEnd >= today) {
    state = 'TRIAL'; endsAt = trialEnd; daysLeft = billingDaysBetween_(today, trialEnd); shownPlan = 'TRIAL';
  } else if (planEnd || trialEnd) {
    state = 'EXPIRED'; endsAt = planEnd || trialEnd; daysLeft = billingDaysBetween_(today, endsAt); shownPlan = plan || 'TRIAL';
  } else {
    state = 'TRIAL'; endsAt = billingAddDays_(today, BILLING_CONFIG.DAYS_PER_MONTH);
    daysLeft = BILLING_CONFIG.DAYS_PER_MONTH; shownPlan = 'TRIAL';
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

/* ===================== SHEET TAGIHAN (Invoices) ===================== */

function billingInvoiceSheet_() {
  const ss = masterDb_();
  let sh = ss.getSheetByName(BILLING_CONFIG.INVOICE_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(BILLING_CONFIG.INVOICE_SHEET_NAME);
    sh.getRange(1, 1, 1, BILLING_INVOICE_HEADERS.length).setValues([BILLING_INVOICE_HEADERS]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function billingHeaderMap_(sheet) {
  const last = Math.max(sheet.getLastColumn(), 1);
  const header = sheet.getRange(1, 1, 1, last).getValues()[0];
  const map = {};
  for (let i = 0; i < header.length; i++) {
    const k = String(header[i] || '').trim().toLowerCase();
    if (k && !map[k]) map[k] = i + 1;
  }
  return map;
}

/** Daftar tagihan satu tenant, terbaru lebih dulu. */
function billingListInvoices_(slug) {
  const sh = billingInvoiceSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  const map = billingHeaderMap_(sh);
  const rows = sh.getRange(2, 1, lastRow - 1, Math.max(sh.getLastColumn(), BILLING_INVOICE_HEADERS.length)).getValues();
  const out = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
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
      created_at: billingSafeDate_(r[map['created_at'] - 1])
    });
  }
  return out;
}

/** Tandai tagihan PENDING terbaru milik slug sebagai PAID. */
function billingMarkInvoicePaid_(slug) {
  const sh = billingInvoiceSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  const map = billingHeaderMap_(sh);
  const rows = sh.getRange(2, 1, lastRow - 1, Math.max(sh.getLastColumn(), BILLING_INVOICE_HEADERS.length)).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][map['tenant_slug'] - 1] || '').trim().toLowerCase() === slug &&
        String(rows[i][map['status'] - 1] || '').trim() === 'PENDING') {
      sh.getRange(i + 2, map['status']).setValue('PAID');
      if (map['paid_at']) sh.getRange(i + 2, map['paid_at']).setValue(billingTodayStr_());
      return;
    }
  }
}

/* ===================== SHEET KODE AKTIVASI ===================== */

function billingActivationSheet_() {
  const ss = masterDb_();
  let sh = ss.getSheetByName(BILLING_CONFIG.ACTIVATION_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(BILLING_CONFIG.ACTIVATION_SHEET_NAME);
    sh.getRange(1, 1, 1, BILLING_ACTIVATION_HEADERS.length).setValues([BILLING_ACTIVATION_HEADERS]);
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Kode hanya tercatat saat BERHASIL dipakai → sekali pakai. */
function billingIsCodeUsed_(code) {
  const sh = billingActivationSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return false;
  const map = billingHeaderMap_(sh);
  const col = map['code'];
  if (!col) return false;
  const vals = sh.getRange(2, col, lastRow - 1, 1).getValues();
  const target = String(code).trim().toUpperCase();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim().toUpperCase() === target) return true;
  }
  return false;
}

function billingRecordCodeUse_(code, slug, planId, months, activatedUntil) {
  const sh = billingActivationSheet_();
  const row = BILLING_ACTIVATION_HEADERS.map(h => {
    if (h === 'code') return String(code).trim().toUpperCase();
    if (h === 'tenant_slug') return slug;
    if (h === 'plan') return planId;
    if (h === 'months') return months;
    if (h === 'activated_until') return activatedUntil;
    if (h === 'used_at') return new Date().toISOString();
    return '';
  });
  sh.appendRow(row);
}

/* ===================== AKSI 1: getBillingInfo ===================== */

function getBillingInfo_(payload) {
  const p = payload || {};
  const slug = String(p.tenant || '').trim().toLowerCase();
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid (huruf kecil/angka/tanda hubung, 3-30 karakter).', null, 'VALIDATION_ERROR');
  }
  const reg = resolveTenantBySlug_(slug);
  if (!reg) {
    return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan. Periksa kembali slug portal Anda.', null, 'TENANT_NOT_FOUND');
  }
  return apiResponse(true, 'Informasi langganan dimuat.', {
    subscription: billingReadTenant_(reg),
    invoices: billingListInvoices_(slug),
    plans: billingPlansNormalized_(),
    payment_info: billingPaymentInfo_()
  });
}

/* ===================== AKSI 2: createInvoice ===================== */

function createInvoice_(payload) {
  const p = payload || {};
  const slug = String(p.tenant || '').trim().toLowerCase();
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid.', null, 'VALIDATION_ERROR');
  }

  // Rate limit: maks 5 tagihan baru / 10 menit per sekolah (anti spam sheet).
  if (billingRateLimited_('bill_inv_' + slug, 5, 600)) {
    return apiResponse(false, 'Terlalu banyak tagihan dibuat. Silakan coba lagi dalam 10 menit.', null, 'RATE_LIMITED');
  }

  const reg = resolveTenantBySlug_(slug);
  if (!reg) {
    return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan.', null, 'TENANT_NOT_FOUND');
  }
  const sub = billingReadTenant_(reg);

  const plan = billingPlanById_(p.plan);
  if (!plan || plan.id === 'TRIAL') {
    return apiResponse(false, 'Paket tidak dikenal atau tidak dijual. Pilih PRO / GROUP.', null, 'VALIDATION_ERROR');
  }
  if (!plan.price_num || plan.price_num <= 0) {
    return apiResponse(false, 'Harga paket ' + plan.id + ' belum dikonfigurasi di backend (APP_CONFIG.SAAS.PLANS).', null, 'SETUP_ERROR');
  }

  const cycles = parseInt(p.cycles, 10);
  if (!cycles || cycles < 1 || cycles > 12) {
    return apiResponse(false, 'Durasi berlangganan 1-12 bulan.', null, 'VALIDATION_ERROR');
  }

  const method = (p.method === 'GATEWAY') ? 'GATEWAY' : 'TRANSFER';

  // Fase 6: GATEWAY → Midtrans live bila terpasang; selain itu fallback ke
  // link statis GATEWAY_LINKS (mode lama). Bila dua-duanya kosong → tolak.
  let useLiveGateway = false;
  let gw = null;
  if (method === 'GATEWAY') {
    try { gw = gwConfig_(); } catch (err) { gw = null; }
    if (gw && gw.enabled) {
      useLiveGateway = true;
    } else if (!String((BILLING_CONFIG.GATEWAY_LINKS || {})[plan.id] || '').trim()) {
      return apiResponse(false, 'Pembayaran online belum tersedia — pilih Transfer Manual, atau hubungi penyedia.', null, 'GATEWAY_UNAVAILABLE');
    }
  }

  const uniq = 100 + Math.floor(Math.random() * 900);
  const amount = plan.price_num * cycles + uniq;
  const invoiceId = 'INV-' + Utilities.formatDate(new Date(), APP_CONFIG.DEFAULT_TZ, 'yyyyMMdd') + '-' +
    ('0000' + Math.floor(Math.random() * 10000)).slice(-4);
  const today = billingTodayStr_();

  // Fase 6: transaksi Snap dibuat SEBELUM baris tagihan ditulis — bila gagal,
  // tidak ada baris menggantung (transaksi Midtrans yatim hangus sendiri).
  let gwUrl = '';
  let notes = '';
  if (useLiveGateway) {
    try {
      const snap = gwCreateSnapTransaction_({
        invoice_id: invoiceId,
        amount: amount,
        plan: plan.id,
        cycles: cycles,
        school_name: sub.school_name,
        contact_wa: String(reg.contact_wa || '').replace(/\D/g, '')
      });
      gwUrl = String(snap.redirect_url || '');
      if (!gwUrl) throw new Error('gateway tidak mengembalikan redirect_url');
      notes = 'GATEWAY midtrans mode=' + gw.mode + ' token=' + String(snap.token || '').substring(0, 36);
    } catch (err) {
      return apiResponse(false, 'Gagal membuat tautan pembayaran online — ' +
        (err && err.message ? err.message : String(err)) +
        '. Gunakan Transfer Manual dulu, lalu perbaiki kunci Midtrans (editor: testGatewaySetup()) dan coba lagi.', null, 'GATEWAY_ERROR');
    }
  } else if (method === 'GATEWAY') {
    gwUrl = String((BILLING_CONFIG.GATEWAY_LINKS || {})[plan.id] || '').trim();
  }

  billingInvoiceSheet_().appendRow([
    invoiceId, slug, sub.school_name, plan.id, cycles, amount, uniq, method, 'PENDING', today, '', notes
  ]);

  const waText = 'Konfirmasi pembayaran tagihan ' + invoiceId + ' (' + sub.school_name + ', slug: ' + slug +
    ') — nominal ' + billingRp_(amount) + ' (kode unik ' + uniq + '). Mohon diverifikasi, terima kasih.';
  const waUrl = 'https://wa.me/' + String(BILLING_CONFIG.OWNER_WA || '').replace(/\D/g, '') +
    '?text=' + encodeURIComponent(waText);

  const invoice = {
    invoice_id: invoiceId,
    tenant_slug: slug,
    school_name: sub.school_name,
    plan: plan.id,
    cycles: cycles,
    amount: amount,
    unique_code: uniq,
    method: method,
    status: 'PENDING',
    created_at: today
  };
  const msg = useLiveGateway
    ? 'Tagihan ' + invoiceId + ' dibuat — selesaikan pembayaran online; setelah LUNAS paket aktif OTOMATIS.'
    : 'Tagihan ' + invoiceId + ' berhasil dibuat.';
  return apiResponse(true, msg, {
    invoice: invoice,
    payment_info: billingPaymentInfo_(),
    gateway_url: gwUrl,
    gateway_auto: useLiveGateway,
    confirm_wa_url: waUrl
  }, 'INVOICE_CREATED');
}

/* ===================== AKSI 3: activateWithCode ===================== */

/** Tanda tangan 8 karakter heksadesimal dari HMAC(secret, slug|plan|bulan). */
function billingHmacHex_(s) {
  const bytes = Utilities.computeHmacSha256Signature(String(s), String(BILLING_CONFIG.CODE_SECRET));
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += ('0' + (bytes[i] & 0xFF).toString(16)).slice(-2);
  }
  return hex.toUpperCase();
}

function activateWithCode_(payload) {
  const p = payload || {};
  const slug = String(p.tenant || '').trim().toLowerCase();
  const code = String(p.code || '').trim().toUpperCase();
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid.', null, 'VALIDATION_ERROR');
  }
  if (!BILLING_CODE_RE.test(code)) {
    return apiResponse(false, 'Format kode salah. Contoh: PRO-3M-1A2B3C4D', null, 'CODE_INVALID');
  }
  if (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0) {
    return apiResponse(false, 'CODE_SECRET di Fase4.js belum diganti — kode aktivasi belum bisa divalidasi. Ganti dulu lalu deploy ulang.', null, 'SETUP_ERROR');
  }

  // Rate limit: maks 5 percobaan gagal / 10 menit per sekolah.
  const cache = CacheService.getScriptCache();
  const lockKey = 'bill_act_' + slug;
  const attempts = parseInt(cache.get(lockKey) || '0', 10);
  if (attempts >= 5) {
    return apiResponse(false, 'Terlalu banyak percobaan. Silakan coba lagi dalam 10 menit.', null, 'RATE_LIMITED');
  }

  const m = /^([A-Z0-9]+)-(\d{1,2})M-([0-9A-F]{8})$/.exec(code);
  const planId = m[1];
  const months = Math.min(12, Math.max(1, parseInt(m[2], 10)));

  const plan = billingPlanById_(planId);
  if (!plan || plan.id === 'TRIAL') {
    return apiResponse(false, 'Paket pada kode ("' + planId + '") tidak dikenal.', null, 'CODE_INVALID');
  }

  const expect = billingHmacHex_(slug + '|' + planId + '|' + months).substring(0, 8);
  if (m[3] !== expect) {
    cache.put(lockKey, String(attempts + 1), 600);
    return apiResponse(false, 'Kode tidak cocok untuk sekolah "' + slug + '". Pastikan slug portal dan kode persis seperti yang dikirim penyedia.', null, 'CODE_INVALID');
  }

  try {
    return withScriptLock(() => {
      // Sekali pakai: kode yang sudah tercatat dipakai → tolak.
      if (billingIsCodeUsed_(code)) {
        return apiResponse(false, 'Kode ini sudah pernah dipakai. Minta kode baru dari penyedia bila perlu aktivasi lagi.', null, 'CODE_INVALID');
      }
      const reg = resolveTenantBySlug_(slug);
      if (!reg) {
        return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan.', null, 'TENANT_NOT_FOUND');
      }

      const today = billingTodayStr_();
      const currentPlanEnd = normalizeDateStr(reg.plan_ends_at);
      // Bila masa aktif lama belum habis, masa baru menyusul setelahnya.
      const start = (currentPlanEnd && currentPlanEnd >= today) ? currentPlanEnd : today;
      const newEnd = billingAddDays_(start, months * BILLING_CONFIG.DAYS_PER_MONTH);

      billingSetRegField_(reg, 'plan', planId);
      billingSetRegField_(reg, 'plan_ends_at', newEnd);

      // Angkat status TRIAL/EXPIRED → ACTIVE. SUSPENDED tidak disentuh
      // (keputusan penyedia).
      const st = String(reg.status || '').toUpperCase();
      if (st === 'TRIAL' || st === 'EXPIRED') {
        billingSetRegField_(reg, 'status', 'ACTIVE');
      }

      billingRecordCodeUse_(code, slug, planId, months, newEnd);
      billingMarkInvoicePaid_(slug);

      cache.remove(lockKey);
      const updated = resolveTenantBySlug_(slug);
      return apiResponse(true, 'Aktivasi berhasil! Paket ' + planId + ' aktif hingga ' + newEnd + '.', {
        subscription: billingReadTenant_(updated)
      }, 'ACTIVATED');
    });
  } catch (err) {
    return apiResponse(false, 'Aktivasi gagal: ' + (err && err.message ? err.message : String(err)), null, 'ERROR');
  }
}

/* ============ FUNGSI EDITOR UNTUK PENYEDIA (tanpa lewat web) ============ */

/** Buat kode aktivasi satu sekolah. Jalankan dari editor, contoh:
 *  generateActivationCode('sma5bdg', 'PRO', 3)
 *  Kode tampil di Execution log. Kirim ke WA sekolah.
 *  Catatan: kode SEKALI PAKAI (sekali aktivasi sukses, hangus). */
function generateActivationCode(slug, planId, months) {
  slug = String(slug || '').trim().toLowerCase();
  planId = String(planId || 'PRO').trim().toUpperCase();
  months = Math.min(12, Math.max(1, parseInt(months || 3, 10)));
  if (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0) {
    Logger.log('GAGAL: ganti dulu BILLING_CONFIG.CODE_SECRET di Fase4.js, simpan, lalu jalankan lagi.');
    return null;
  }
  const code = planId + '-' + months + 'M-' + billingHmacHex_(slug + '|' + planId + '|' + months).substring(0, 8);
  Logger.log('Kode aktivasi untuk "' + slug + '" (paket ' + planId + ', ' + months + ' bulan): ' + code);
  Logger.log('Kode berlaku SEKALI pakai. Simpan bukti penerbitan bila perlu.');
  return code;
}

/** Cek cepat seluruh konfigurasi & koneksi data. Jalankan dari editor,
 *  lalu baca Execution log. */
function testBillingSetup() {
  const lines = [];
  const line = (ok, msg) => lines.push((ok ? '[OK]  ' : '[GANTI/CEK] ') + msg);

  line(String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') !== 0,
    'CODE_SECRET: ' + (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0 ? 'MASIH DEFAULT — wajib diganti' : 'sudah diganti'));
  line(String(BILLING_CONFIG.OWNER_WA).replace(/\D/g, '') !== '6281234567890',
    'OWNER_WA: ' + BILLING_CONFIG.OWNER_WA + ((String(BILLING_CONFIG.OWNER_WA).replace(/\D/g, '') === '6281234567890') ? ' (masih contoh)' : ''));
  const bank0 = BILLING_CONFIG.BANK_ACCOUNTS[0] || {};
  line(String(bank0.number) !== '1234567890',
    'Rekening bank: ' + (bank0.bank || '-') + ' ' + (bank0.number || '-') + ((String(bank0.number) === '1234567890') ? ' (masih contoh)' : ''));

  try {
    const reg = resolveTenantBySlug_('___tidakada___'); // sekadar memastikan registry terbaca
    line(true, 'Spreadsheet master & registry TENANTS terbaca (' + getTenantRegistry_().length + ' tenant terdaftar).');
    if (reg) { line(false, 'Seharusnya slug dummy tidak ditemukan.'); }
  } catch (err) {
    line(false, 'Gagal membaca registry TENANTS: ' + err.message);
    Logger.log(lines.join('\n'));
    return lines.join('\n');
  }

  // Pastikan kolom billing registry siap (dibuat otomatis bila belum ada).
  try {
    billingRegCol_('plan');
    billingRegCol_('plan_ends_at');
    line(true, 'Kolom billing registry (plan, plan_ends_at): siap.');
  } catch (err) {
    line(false, 'Kolom billing registry gagal: ' + err.message);
  }

  try {
    const shInv = billingInvoiceSheet_();
    line(true, 'Sheet tagihan "' + BILLING_CONFIG.INVOICE_SHEET_NAME + '": siap (' + Math.max(0, shInv.getLastRow() - 1) + ' tagihan).');
    const shAct = billingActivationSheet_();
    line(true, 'Sheet kode aktivasi "' + BILLING_CONFIG.ACTIVATION_SHEET_NAME + '": siap (' + Math.max(0, shAct.getLastRow() - 1) + ' kode terpakai).');
  } catch (err) {
    line(false, 'Sheet billing gagal dibuat: ' + err.message);
  }

  const plans = billingPlansNormalized_();
  line(plans.length > 0 && plans.some(x => x.price_num > 0),
    'Paket harga: ' + plans.map(x => x.id + '=' + billingRp_(x.price_num)).join(', ') + ' — pastikan minimal satu paket berbayar.');

  Logger.log(lines.join('\n'));
  return lines.join('\n');
}
