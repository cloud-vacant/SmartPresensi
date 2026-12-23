/**
 * SuperAdmin.js — Panel SuperAdmin Penyedia: Login Sesi, Dashboard,
 * Manajemen Sekolah / Tagihan / Kode Aktivasi & Health Check
 * Sistem: PresensiPintar-GAS (Fase 5)
 * ---------------------------------------------------------------------
 * Panel web pendamping: superadmin.html (GitHub Pages → <PAGES_URL>/superadmin.html).
 * Tujuan: pengelolaan & maintenance TANPA membuka editor Apps Script:
 *   - generateActivationCode() lama (editor) → tombol "Buat Kode" di panel
 *   - verifikasi transfer manual              → tombol "Tandai Lunas" pada tagihan
 *   - listTenants / setTenantStatus / extendTenantTrial (aksi MASTER_API_KEY
 *     lama tetap berfungsi)                   → tab Sekolah dengan login sesi
 *
 * MODEL OTORISASI:
 *   - superAdminLogin(username, password) → sesi peran SUPERADMIN
 *     (CacheService 6 jam sliding, TANPA tenant — sama seperti user sekolah).
 *   - Kredensial disimpan di Script Properties (SUPERADMIN_USER / SUPERADMIN_PASS_HASH),
 *     fallback APP_CONFIG.SAAS.SUPERADMIN = { USER, PASS_HASH }.
 *     Belum di-setup → login terkunci (mode aman, kode SA_LOCKED).
 *   - Semua aksi sa* dipetakan roles ['SUPERADMIN'] di SecurityService.js —
 *     token user sekolah biasa (ADMIN/WALI_KELAS/GURU) otomatis ditolak router.
 *   - Brute force dibatasi 8 percobaan gagal / 10 menit.
 *
 * KONTRAK API (dipanggil router Kode.js; payload selalu memuat token sesi):
 *   superAdminLogin(p={username,password})          → data.token / data.expires_in
 *   saGetDashboard(p)                               → data.totals / expiring_soon / recent_activations / plans / payment_info
 *   saListTenants(p={q,status})                     → data.tenants
 *   saSaveTenantStatus(p={slug,status})             → data.subscription
 *   saExtendTrial(p={slug,days})                     → data.subscription
 *   saListInvoices(p={q,status})                    → data.invoices
 *   saSetInvoiceStatus(p={invoice_id,status})       → data.invoice
 *   saGenerateActivationCode(p={slug,plan,months})  → data.code / data.wa_url
 *   saDirectActivate(p={slug,plan,months})           → data.subscription
 *   saListActivationCodes(p)                         → data.codes
 *   saGetHealth(p)                                  → data.checks / data.counts / data.version
 *   saSyncGatewayInvoices(p)                        → data.checked / updated / activated (Fase 6 — Gateway.js)
 *
 * LANGKAH PASANG:
 *   1. Buat file baru di project Apps Script (mis. bernama "SuperAdmin"),
 *      salin seluruh isi file ini.
 *   2. Perbarui Kode.js (case router Fase 5) & SecurityService.js
 *      (ACTION_PERMISSIONS + roleLabel_) dengan versi terbaru dari repo.
 *   3. Jalankan SEKALI dari editor: setupSuperAdmin('usernameAnda', 'passwordKuat8+')
 *      — menulis Script Properties, LANGSUNG AKTIF tanpa deploy ulang.
 *   4. Deploy ulang: Deploy → Manage deployments → ikon pensil →
 *        Version        : New version
 *        Execute as     : Me (akun Anda)
 *        Who has access : ANYONE
 *      WAJIB "Anyone": bila bukan, request panel dihentikan Google di
 *      halaman login (fetch dibalas HTML/redirect, bukan JSON) → login
 *      panel MACET selalu di halaman login. URL /exec tidak berubah.
 *   5. Buka https://<PAGES_URL>/superadmin.html → login.
 */

/* ============================ KONFIGURASI ============================ */

const SA_LOGIN_FAIL_KEY = 'sa_login_fail';
const SA_LOGIN_MAX_ATTEMPTS = 8;   // percobaan gagal / 10 menit (anti brute force)
const SA_TRIAL_MAX_DAYS = 90;      // batas perpanjangan trial per aksi

/**
 * Baca kredensial superadmin: Script Properties dulu (disiapkan lewat
 * setupSuperAdmin()), lalu fallback APP_CONFIG.SAAS.SUPERADMIN.
 * Kosong = login terkunci (mode aman).
 */
function saCredentials_() {
  let user = '';
  let hash = '';
  try {
    const props = PropertiesService.getScriptProperties();
    user = String(props.getProperty('SUPERADMIN_USER') || '').trim();
    hash = String(props.getProperty('SUPERADMIN_PASS_HASH') || '').trim();
  } catch (err) {
    console.error('saCredentials_ ScriptProperties error:', err);
  }
  if (!user || !hash) {
    const cfg = (APP_CONFIG.SAAS && APP_CONFIG.SAAS.SUPERADMIN) || {};
    user = String(cfg.USER || '').trim();
    hash = String(cfg.PASS_HASH || '').trim();
  }
  return { user: user, hash: hash };
}

/* ============================ LOGIN SESI ============================ */

/**
 * Login superadmin → sesi peran SUPERADMIN (tanpa tenant).
 * Publik (roles: null); kredensial kosong = terkunci.
 */
function superAdminLogin_(payload) {
  const p = payload || {};
  const creds = saCredentials_();
  if (!creds.user || !creds.hash) {
    return apiResponse(false, 'Login superadmin belum dikonfigurasi. Jalankan setupSuperAdmin("username", "password") sekali dari editor Apps Script (langsung aktif, tanpa deploy ulang).', null, 'SA_LOCKED');
  }
  const u = String(p.username || '').trim().toLowerCase();
  const pass = String(p.password || '');
  if (!u || !pass) {
    return apiResponse(false, 'Username dan password wajib diisi.', null, 'VALIDATION_ERROR');
  }
  const cache = CacheService.getScriptCache();
  const fails = parseInt(cache.get(SA_LOGIN_FAIL_KEY) || '0', 10);
  if (fails >= SA_LOGIN_MAX_ATTEMPTS) {
    return apiResponse(false, 'Terlalu banyak percobaan login gagal. Coba lagi dalam 10 menit.', null, 'RATE_LIMITED');
  }
  const ok = (u === creds.user.toLowerCase()) && (hashPin(pass) === creds.hash);
  if (!ok) {
    cache.put(SA_LOGIN_FAIL_KEY, String(fails + 1), 600);
    const left = SA_LOGIN_MAX_ATTEMPTS - fails - 1;
    return apiResponse(false, 'Username atau password salah' + (left > 0 ? ' (' + left + ' percobaan tersisa).' : '.'), null, 'SA_INVALID');
  }
  cache.remove(SA_LOGIN_FAIL_KEY);
  const created = createSession_({
    user_id: 'SUPERADMIN',
    username: creds.user,
    full_name: 'Super Admin',
    role: 'SUPERADMIN',
    assigned_class: ''
  }, null);
  return apiResponse(true, 'Selamat datang, Super Admin!', {
    token: created.token,
    role: 'SUPERADMIN',
    expires_in: APP_CONFIG.SESSION_TTL_SECONDS
  }, 'SA_LOGGED_IN');
}

/* ============================ HELPER VIEW TENANT ============================ */

/**
 * Perluas billingReadTenant_ (Fase4) jadi tampilan lengkap untuk panel:
 * menambah registry_status, kontak WA, username admin, dsb.
 * Status efektif: SUSPENDED (registry) menimpa hitungan tanggal.
 */
function saTenantView_(reg) {
  const sub = billingReadTenant_(reg);
  const regStatus = String(reg.status || '').trim().toUpperCase();
  sub.registry_status = regStatus;
  if (regStatus === 'SUSPENDED') {
    sub.state = 'SUSPENDED';
    sub.status = 'SUSPENDED';
    if (!sub.ends_at) sub.ends_at = normalizeDateStr(reg.plan_ends_at || reg.trial_ends_at);
    sub.days_left = billingDaysBetween_(billingTodayStr_(), sub.ends_at || billingTodayStr_());
  }
  sub.admin_username = String(reg.admin_username || '');
  sub.contact_wa = String(reg.contact_wa || '').replace(/\D/g, '');
  sub.student_count = parseInt(reg.student_count, 10) || 0;
  sub.created_at = billingSafeDate_(reg.created_at);
  sub.spreadsheet_id = String(reg.spreadsheet_id || '');
  return sub;
}

/** Daftar semua tenant terurut: Aktif → Trial → Ditangguhkan → Kedaluwarsa (sisanya terdekat). */
function saSortedTenants_() {
  const rank = { ACTIVE: 0, TRIAL: 1, SUSPENDED: 2, EXPIRED: 3 };
  const list = getTenantRegistry_().map(saTenantView_);
  list.sort(function (a, b) {
    const ra = (rank[a.state] !== undefined) ? rank[a.state] : 9;
    const rb = (rank[b.state] !== undefined) ? rank[b.state] : 9;
    if (ra !== rb) return ra - rb;
    return (a.days_left || 0) - (b.days_left || 0);
  });
  return list;
}

/* ============================ AKSI: DASHBOARD ============================ */

function saGetDashboard_(payload) {
  const tenants = saSortedTenants_();
  const invoices = saAllInvoices_();
  const totals = {
    tenants: tenants.length, active: 0, trial: 0, expired: 0, suspended: 0,
    invoices_pending: 0, invoices_paid: 0, invoices_cancelled: 0,
    revenue: 0, pending_amount: 0
  };
  tenants.forEach(function (t) {
    if (t.state === 'ACTIVE') totals.active++;
    else if (t.state === 'TRIAL') totals.trial++;
    else if (t.state === 'SUSPENDED') totals.suspended++;
    else totals.expired++;
  });
  invoices.forEach(function (inv) {
    const st = String(inv.status || '').toUpperCase();
    if (st === 'PAID') { totals.invoices_paid++; totals.revenue += Number(inv.amount) || 0; }
    else if (st === 'PENDING') { totals.invoices_pending++; totals.pending_amount += Number(inv.amount) || 0; }
    else if (st === 'CANCELLED') totals.invoices_cancelled++;
  });
  const expiring = tenants
    .filter(function (t) { return t.state === 'ACTIVE' && typeof t.days_left === 'number' && t.days_left >= 0 && t.days_left <= 14; })
    .slice(0, 8);
  return apiResponse(true, 'Dashboard dimuat.', {
    today: billingTodayStr_(),
    totals: totals,
    expiring_soon: expiring,
    recent_activations: saAllActivationCodes_().slice(0, 6),
    plans: billingPlansNormalized_(),
    payment_info: billingPaymentInfo_()
  });
}

/* ============================ AKSI: SEKOLAH (TENANT) ============================ */

function saListTenants_(payload) {
  const p = payload || {};
  const q = String(p.q || '').trim().toLowerCase();
  const status = String(p.status || '').trim().toUpperCase();
  let list = saSortedTenants_();
  if (status && status !== 'ALL') {
    list = list.filter(function (t) { return t.state === status; });
  }
  if (q) {
    list = list.filter(function (t) {
      return String(t.slug || '').indexOf(q) !== -1 ||
        String(t.school_name || '').toLowerCase().indexOf(q) !== -1 ||
        String(t.admin_username || '').toLowerCase().indexOf(q) !== -1;
    });
  }
  return apiResponse(true, list.length + ' sekolah dimuat.', { tenants: list });
}

/** Tangguhkan (SUSPENDED) / aktifkan kembali (ACTIVE) satu sekolah. */
function saSaveTenantStatus_(payload) {
  const p = payload || {};
  const slug = String(p.slug || '').trim().toLowerCase();
  const status = String(p.status || '').trim().toUpperCase();
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid.', null, 'VALIDATION_ERROR');
  }
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
    return apiResponse(false, 'Status harus ACTIVE atau SUSPENDED.', null, 'VALIDATION_ERROR');
  }
  const reg = resolveTenantBySlug_(slug);
  if (!reg) {
    return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan.', null, 'TENANT_NOT_FOUND');
  }
  return withScriptLock(function () {
    billingSetRegField_(reg, 'status', status);
    const sub = saTenantView_(resolveTenantBySlug_(slug));
    const msg = (status === 'SUSPENDED')
      ? 'Sekolah "' + sub.school_name + '" DITANGGUHKAN — login sekolah diblokir.'
      : 'Sekolah "' + sub.school_name + '" diaktifkan kembali. Status langganan efektif: ' + sub.state + '.';
    return apiResponse(true, msg, { slug: slug, subscription: sub });
  });
}

/** Perpanjang masa uji coba 1-90 hari (menumpuk bila trial masih jalan). */
function saExtendTrial_(payload) {
  const p = payload || {};
  const slug = String(p.slug || '').trim().toLowerCase();
  const days = parseInt(p.days, 10);
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid.', null, 'VALIDATION_ERROR');
  }
  if (!days || days < 1 || days > SA_TRIAL_MAX_DAYS) {
    return apiResponse(false, 'Jumlah hari perpanjangan 1-' + SA_TRIAL_MAX_DAYS + ' hari.', null, 'VALIDATION_ERROR');
  }
  const reg = resolveTenantBySlug_(slug);
  if (!reg) {
    return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan.', null, 'TENANT_NOT_FOUND');
  }
  return withScriptLock(function () {
    const today = billingTodayStr_();
    const current = normalizeDateStr(reg.trial_ends_at);
    const base = (current && current >= today) ? current : today;
    const newEnd = billingAddDays_(base, days);
    billingSetRegField_(reg, 'trial_ends_at', newEnd);
    if (String(reg.status || '').toUpperCase() === 'EXPIRED') {
      billingSetRegField_(reg, 'status', 'TRIAL');
    }
    const sub = saTenantView_(resolveTenantBySlug_(slug));
    return apiResponse(true, 'Masa uji coba "' + sub.school_name + '" diperpanjang ' + days + ' hari (hingga ' + newEnd + ').', { slug: slug, subscription: sub });
  });
}

/* ============================ AKSI: TAGIHAN (INVOICES) ============================ */

/** Baris mentah sheet tagihan → objek invoice untuk panel. */
function saInvoiceFromRow_(r, map) {
  function g(name) { return map[name] ? r[map[name] - 1] : ''; }
  return {
    invoice_id: String(g('invoice_id') || '').trim(),
    tenant_slug: String(g('tenant_slug') || '').trim().toLowerCase(),
    school_name: String(g('school_name') || ''),
    plan: String(g('plan') || ''),
    cycles: parseInt(g('cycles'), 10) || 1,
    amount: Number(g('amount')) || 0,
    unique_code: parseInt(g('unique_code'), 10) || 0,
    method: String(g('method') || 'TRANSFER'),
    status: String(g('status') || 'PENDING'),
    created_at: billingSafeDate_(g('created_at')),
    paid_at: billingSafeDate_(g('paid_at')),
    notes: String(g('notes') || '').trim()
  };
}

/** Semua tagihan lintas sekolah, terbaru lebih dulu. */
function saAllInvoices_() {
  const sh = billingInvoiceSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  const map = billingHeaderMap_(sh);
  if (!map['invoice_id']) return [];
  const rows = sh.getRange(2, 1, lastRow - 1, Math.max(sh.getLastColumn(), BILLING_INVOICE_HEADERS.length)).getValues();
  const out = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!String(rows[i][map['invoice_id'] - 1] || '').trim()) continue;
    out.push(saInvoiceFromRow_(rows[i], map));
  }
  return out;
}

function saListInvoices_(payload) {
  const p = payload || {};
  const q = String(p.q || '').trim().toLowerCase();
  const status = String(p.status || '').trim().toUpperCase();
  let list = saAllInvoices_();
  if (status && status !== 'ALL') {
    list = list.filter(function (inv) { return String(inv.status).toUpperCase() === status; });
  }
  if (q) {
    list = list.filter(function (inv) {
      return inv.tenant_slug.indexOf(q) !== -1 ||
        String(inv.school_name || '').toLowerCase().indexOf(q) !== -1 ||
        inv.invoice_id.toLowerCase().indexOf(q) !== -1;
    });
  }
  return apiResponse(true, list.length + ' tagihan dimuat.', { invoices: list });
}

/**
 * Ubah status SATU tagihan (verifikasi pembayaran / koreksi):
 * PAID (lunas + paid_at), PENDING (kembalikan), CANCELLED (batalkan).
 * Tidak menyentuh masa langganan — gunakan "Buat Kode" / "Aktivasi Langsung"
 * untuk memberlakukan paket.
 */
function saSetInvoiceStatus_(payload) {
  const p = payload || {};
  const invoiceId = String(p.invoice_id || '').trim();
  const status = String(p.status || '').trim().toUpperCase();
  if (!invoiceId) {
    return apiResponse(false, 'invoice_id wajib diisi.', null, 'VALIDATION_ERROR');
  }
  if (['PAID', 'PENDING', 'CANCELLED'].indexOf(status) === -1) {
    return apiResponse(false, 'Status tagihan harus PAID / PENDING / CANCELLED.', null, 'VALIDATION_ERROR');
  }
  return withScriptLock(function () {
    const sh = billingInvoiceSheet_();
    const lastRow = sh.getLastRow();
    if (lastRow < 2) {
      return apiResponse(false, 'Belum ada tagihan.', null, 'NOT_FOUND');
    }
    const map = billingHeaderMap_(sh);
    const colId = map['invoice_id'];
    const colSt = map['status'];
    const colPaid = map['paid_at'];
    if (!colId || !colSt) {
      return apiResponse(false, 'Header sheet tagihan tidak lengkap (invoice_id / status).', null, 'SETUP_ERROR');
    }
    const ids = sh.getRange(2, colId, lastRow - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0] || '').trim() === invoiceId) {
        const row = i + 2;
        sh.getRange(row, colSt).setValue(status);
        if (colPaid) {
          sh.getRange(row, colPaid).setValue(status === 'PAID' ? billingTodayStr_() : '');
        }
        const updated = sh.getRange(row, 1, 1, Math.max(sh.getLastColumn(), BILLING_INVOICE_HEADERS.length)).getValues()[0];
        const inv = saInvoiceFromRow_(updated, map);
        return apiResponse(true, 'Tagihan ' + invoiceId + ' → ' + status + '.', { invoice: inv });
      }
    }
    return apiResponse(false, 'Tagihan "' + invoiceId + '" tidak ditemukan.', null, 'NOT_FOUND');
  });
}

/* ============================ AKSI: KODE AKTIVASI ============================ */

/**
 * Buat kode aktivasi (HMAC sama dengan fungsi editor, format PRO-3M-XXXXXXXX).
 * Kode SEKALI PAKAI — tercatat di sheet ActivationCodes hanya saat berhasil
 * dipakai sekolah. Tidak perlu deploy ulang.
 */
function saGenerateActivationCode_(payload) {
  const p = payload || {};
  const slug = String(p.slug || '').trim().toLowerCase();
  const planId = String(p.plan || '').trim().toUpperCase();
  const months = parseInt(p.months, 10);
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid.', null, 'VALIDATION_ERROR');
  }
  const plan = billingPlanById_(planId);
  if (!plan || plan.id === 'TRIAL') {
    return apiResponse(false, 'Paket tidak dikenal atau tidak dijual (pilih PRO / GROUP).', null, 'VALIDATION_ERROR');
  }
  if (!months || months < 1 || months > 12) {
    return apiResponse(false, 'Durasi 1-12 bulan.', null, 'VALIDATION_ERROR');
  }
  if (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0) {
    return apiResponse(false, 'CODE_SECRET di Fase4.js masih default — ganti dulu, simpan, lalu deploy ulang.', null, 'SETUP_ERROR');
  }
  const reg = resolveTenantBySlug_(slug);
  if (!reg) {
    return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan.', null, 'TENANT_NOT_FOUND');
  }
  const code = plan.id + '-' + months + 'M-' + billingHmacHex_(slug + '|' + plan.id + '|' + months).substring(0, 8);
  const wa = String(reg.contact_wa || '').replace(/\D/g, '');
  let waUrl = '';
  if (wa) {
    const waText = 'Kode aktivasi PresensiPintar untuk ' + (reg.school_name || slug) + ' (slug: ' + slug + '):\n\n' + code +
      '\n\nPaket ' + plan.id + ' (' + plan.name + ') — ' + months + ' bulan.\n' +
      'Masukkan di ' + APP_CONFIG.PAGES_URL + '/aktivasi.html?t=' + slug + '\n' +
      'Kode berlaku SEKALI pakai. Terima kasih.';
    waUrl = 'https://wa.me/' + wa + '?text=' + encodeURIComponent(waText);
  }
  return apiResponse(true, 'Kode aktivasi untuk "' + (reg.school_name || slug) + '" berhasil dibuat.', {
    code: code,
    wa_url: waUrl,
    tenant: { slug: slug, school_name: String(reg.school_name || slug), contact_wa: wa },
    plan: plan.id,
    plan_name: plan.name,
    months: months,
    amount_hint: plan.price_num * months,
    note: 'Kode sekali pakai — hangus setelah aktivasi berhasil.'
  }, 'CODE_CREATED');
}

/**
 * Aktivasi LANGSUNG oleh superadmin (tanpa kode — untuk transfer yang sudah
 * diverifikasi): perpanjang plan_ends_at, catat di ActivationCodes sebagai
 * DIRECT-xxxx, dan lunas-kan tagihan PENDING terbaru sekolah tsb.
 */
function saDirectActivate_(payload) {
  const p = payload || {};
  const slug = String(p.slug || '').trim().toLowerCase();
  const planId = String(p.plan || '').trim().toUpperCase();
  const months = parseInt(p.months, 10);
  if (!BILLING_SLUG_RE.test(slug)) {
    return apiResponse(false, 'Slug tidak valid.', null, 'VALIDATION_ERROR');
  }
  const plan = billingPlanById_(planId);
  if (!plan || plan.id === 'TRIAL') {
    return apiResponse(false, 'Paket tidak dikenal atau tidak dijual (pilih PRO / GROUP).', null, 'VALIDATION_ERROR');
  }
  if (!months || months < 1 || months > 12) {
    return apiResponse(false, 'Durasi 1-12 bulan.', null, 'VALIDATION_ERROR');
  }
  return withScriptLock(function () {
    const reg = resolveTenantBySlug_(slug);
    if (!reg) {
      return apiResponse(false, 'Sekolah "' + slug + '" tidak ditemukan.', null, 'TENANT_NOT_FOUND');
    }
    const today = billingTodayStr_();
    const currentPlanEnd = normalizeDateStr(reg.plan_ends_at);
    const start = (currentPlanEnd && currentPlanEnd >= today) ? currentPlanEnd : today;
    const newEnd = billingAddDays_(start, months * BILLING_CONFIG.DAYS_PER_MONTH);
    billingSetRegField_(reg, 'plan', plan.id);
    billingSetRegField_(reg, 'plan_ends_at', newEnd);
    const st = String(reg.status || '').toUpperCase();
    if (st === 'TRIAL' || st === 'EXPIRED') {
      billingSetRegField_(reg, 'status', 'ACTIVE');
    }
    billingRecordCodeUse_(
      'DIRECT-' + Utilities.formatDate(new Date(), APP_CONFIG.DEFAULT_TZ, 'yyyyMMddHHmmss'),
      slug, plan.id, months, newEnd
    );
    billingMarkInvoicePaid_(slug);
    const sub = saTenantView_(resolveTenantBySlug_(slug));
    return apiResponse(true, 'Aktivasi langsung berhasil — paket ' + plan.id + ' untuk "' + sub.school_name + '" aktif hingga ' + newEnd + '.', { slug: slug, subscription: sub }, 'ACTIVATED');
  });
}

/** Semua riwayat kode terpakai, terbaru lebih dulu. */
function saAllActivationCodes_() {
  const sh = billingActivationSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  const map = billingHeaderMap_(sh);
  const colCode = map['code'];
  if (!colCode) return [];
  const rows = sh.getRange(2, 1, lastRow - 1, Math.max(sh.getLastColumn(), BILLING_ACTIVATION_HEADERS.length)).getValues();
  const out = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const code = String(rows[i][colCode - 1] || '').trim();
    if (!code) continue;
    function g(name) { return map[name] ? rows[i][map[name] - 1] : ''; }
    out.push({
      code: code,
      tenant_slug: String(g('tenant_slug') || '').trim().toLowerCase(),
      plan: String(g('plan') || ''),
      months: parseInt(g('months'), 10) || 0,
      activated_until: billingSafeDate_(g('activated_until')),
      used_at: String(g('used_at') || '')
    });
  }
  return out;
}

function saListActivationCodes_(payload) {
  const list = saAllActivationCodes_();
  return apiResponse(true, list.length + ' riwayat aktivasi dimuat.', { codes: list });
}

/* ============================ AKSI: SISTEM / HEALTH ============================ */

/**
 * Pemeriksaan konfigurasi & kesehatan data — pengganti testBillingSetup()
 * dari editor, ditampilkan di tab "Sistem" panel.
 */
function saGetHealth_(payload) {
  const checks = [];
  function push(ok, label) { checks.push({ ok: !!ok, label: label }); }

  const creds = saCredentials_();
  push(creds.user && creds.hash,
    creds.user
      ? 'Login superadmin: terpasang (user "' + creds.user + '")'
      : 'Login superadmin: BELUM — jalankan setupSuperAdmin(user, pass) dari editor Apps Script');

  push(String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') !== 0,
    'CODE_SECRET (Fase4.js): ' +
    (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0 ? 'MASIH DEFAULT — wajib diganti sebelum menjual kode aktivasi' : 'sudah diganti'));

  const wa = String(BILLING_CONFIG.OWNER_WA || '').replace(/\D/g, '');
  push(!!wa && wa !== '6281234567890',
    'OWNER_WA: ' + (BILLING_CONFIG.OWNER_WA || '-') + ((!wa || wa === '6281234567890') ? ' (masih contoh)' : ''));

  const bank0 = (BILLING_CONFIG.BANK_ACCOUNTS || [])[0] || {};
  push(!!String(bank0.number || '') && String(bank0.number) !== '1234567890',
    'Rekening bank: ' + (bank0.bank || '-') + ' ' + (bank0.number || '-') + (String(bank0.number) === '1234567890' ? ' (masih contoh)' : ''));

  const masterKey = (APP_CONFIG.SAAS && APP_CONFIG.SAAS.MASTER_API_KEY) || '';
  push(true,
    'MASTER_API_KEY: ' + (masterKey
      ? 'terisi (aksi portal lama aktif)'
      : 'kosong — aksi portal lama terkunci (panel ini TIDAK terpengaruh, memakai login sesi)'));

  // Fase 6: payment gateway Midtrans (status kunci + URL notifikasi)
  try {
    gwHealthLines_().forEach(function (h) {
      push(h.ok, h.label);
    });
  } catch (err) {
    push(false, 'Payment gateway: Gateway.js belum terpasang di project Apps Script — salin dari repo (gas/Gateway.js) untuk mengaktifkan pembayaran online.');
  }

  const counts = {
    tenants: 0, active: 0, trial: 0, expired: 0, suspended: 0,
    invoices: 0, invoices_pending: 0, invoices_paid: 0, codes_used: 0
  };
  try {
    billingRegCol_('plan');
    billingRegCol_('plan_ends_at');
    const tenants = saSortedTenants_();
    counts.tenants = tenants.length;
    tenants.forEach(function (t) {
      if (t.state === 'ACTIVE') counts.active++;
      else if (t.state === 'TRIAL') counts.trial++;
      else if (t.state === 'SUSPENDED') counts.suspended++;
      else counts.expired++;
    });
    push(true, 'Registry TENANTS & kolom billing (plan, plan_ends_at): siap (' + counts.tenants + ' sekolah).');

    const invoices = saAllInvoices_();
    counts.invoices = invoices.length;
    invoices.forEach(function (inv) {
      const st = String(inv.status).toUpperCase();
      if (st === 'PAID') counts.invoices_paid++;
      else if (st === 'PENDING') counts.invoices_pending++;
    });
    counts.codes_used = saAllActivationCodes_().length;
    push(true, 'Sheet tagihan & kode aktivasi: terbaca (' + counts.invoices + ' tagihan, ' + counts.codes_used + ' aktivasi tercatat).');
  } catch (err) {
    push(false, 'Gagal membaca data master: ' + (err && err.message ? err.message : String(err)));
  }

  const plans = billingPlansNormalized_();
  push(plans.some(function (x) { return x.price_num > 0; }),
    'Paket harga: ' + (plans.map(function (x) { return x.id + '=' + billingRp_(x.price_num); }).join(', ') || 'belum ada') + ' — minimal satu paket berbayar.');

  return apiResponse(true, 'Pemeriksaan sistem selesai.', {
    checks: checks,
    counts: counts,
    version: APP_CONFIG.VERSION,
    today: billingTodayStr_()
  });
}

/* ============================ FUNGSI EDITOR (sekali jalan) ============================ */

/**
 * Pasang login superadmin — jalankan SEKALI dari editor Apps Script:
 *   setupSuperAdmin('usernameAnda', 'passwordKuatMinimal8')
 * Menulis Script Properties (bukan kode) → LANGSUNG AKTIF untuk web app
 * yang sudah ter-deploy, tanpa perlu deploy ulang. Password hanya disimpan
 * sebagai hash SHA-256 (hashPin) — catat password Anda di tempat aman.
 */
function setupSuperAdmin(username, password) {
  const u = String(username || '').trim();
  const pass = String(password || '');
  if (u.length < 3 || u.length > 30 || !/^[a-zA-Z0-9._-]+$/.test(u)) {
    Logger.log('GAGAL: username 3-30 karakter (hanya huruf/angka/titik/garisbawah/hubung).');
    return null;
  }
  if (pass.length < 8) {
    Logger.log('GAGAL: password minimal 8 karakter.');
    return null;
  }
  PropertiesService.getScriptProperties().setProperties({
    SUPERADMIN_USER: u,
    SUPERADMIN_PASS_HASH: hashPin(pass)
  });
  Logger.log('Login superadmin TERSIMPAN (user: ' + u + ') — langsung aktif, tanpa deploy ulang.');
  Logger.log('Password tersimpan sebagai hash SHA-256. Catat password Anda di tempat aman.');
  return u;
}

/** Cek cepat kesiapan panel dari editor (baca Execution log). */
function testSuperAdminSetup() {
  const creds = saCredentials_();
  const lines = [];
  lines.push((creds.user && creds.hash ? '[OK]  ' : '[CEK] ') +
    'Superadmin: ' + (creds.user || 'BELUM di-setup — jalankan setupSuperAdmin(user, pass)'));
  lines.push((String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') !== 0 ? '[OK]  ' : '[CEK] ') +
    'CODE_SECRET: ' + (String(BILLING_CONFIG.CODE_SECRET).indexOf('GANTI-') === 0 ? 'masih default' : 'sudah diganti'));
  try {
    lines.push('[OK]  Registry TENANTS terbaca (' + getTenantRegistry_().length + ' tenant).');
  } catch (err) {
    lines.push('[CEK] Registry TENANTS: ' + err.message);
  }
  Logger.log(lines.join('\n'));
  return lines.join('\n');
}
