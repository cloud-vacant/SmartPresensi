/**
 * Kode.js — Konfigurasi Global, Skema Database & Entry Point Web App
 * Sistem: PresensiPintar-GAS (Fase 3 — SaaS Multi-Tenante)
 *
 * Berisi:
 *  1. APP_CONFIG (termasuk blok SAAS), SHEET_SCHEMAS (termasuk TENANTS), DEFAULT_SETTINGS
 *  2. Helper umum (apiResponse, hashPin, generateId, normalisasi tanggal/jam)
 *  3. doGet → redirect ke frontend utama (GitHub Pages)
 *  4. doPost → router API tenant-aware:
 *       - aksi publik dengan payload.tenant  → konteks = spreadsheet sekolah tsb
 *       - aksi login                          → tenant diverifikasi & status dicek
 *       - aksi bersesi                        → tenant diambil dari SESI (otoritatif)
 *       - aksi portal SaaS                    → dilindungi MASTER_API_KEY
 *       - aksi panel superadmin (Fase 5)      → sesi peran SUPERADMIN
 *       - notifikasi Midtrans (Fase 6)        → webhook gateway (Gateway.js),
 *         body JSON mentah tanpa {action,payload} — signature diverifikasi di
 *         dalam gatewayNotification_()
 */

const APP_CONFIG = {
  APP_NAME: 'PresensiPintar',
  VERSION: '3.0.0',
  // Frontend utama (GitHub Pages + custom domain via CNAME)
  PAGES_URL: 'https://vacant.web.id',
  CACHE_TTL_SECONDS: 300,      // 5 menit cache SETTINGS & master data
  LOCK_TIMEOUT_MS: 10000,      // 10 detik lock anti-bentrok scan bersamaan
  DEFAULT_TZ: 'Asia/Jakarta',
  SESSION_TTL_SECONDS: 21600,  // sesi login 6 jam (maks CacheService), sliding

  /* ---- SaaS Onboarding Portal (BARU Fase 3) ---- */
  SAAS: {
    TRIAL_DAYS: 30,            // lama masa uji coba gratis
    MAX_TENANTS: 100,          // kuota tenant aktif (guard anti penyalahgunaan)
    // Kunci super-admin portal (aksi listTenants / setTenantStatus / extendTenantTrial).
    // GANTI dengan string acak panjang (mis. 32 karakter) sebelum deploy.
    // Kosong = seluruh aksi panel portal terkunci (mode aman).
    MASTER_API_KEY: '',
    // Paket harga yang tampil di portal (ubah sesuai strategi bisnis Anda).
    PLANS: [
      { id: 'TRIAL', name: 'Uji Coba', price: 'Gratis', period: '30 hari', highlight: false,
        features: ['Semua fitur inti', 'Siswa & guru tak terbatas', '1 sekolah', 'Bantuan via WhatsApp'] },
      { id: 'PRO', name: 'Sekolah', price: 'Rp 99.000', period: 'per bulan', highlight: true,
        features: ['Semua fitur TRIAL', 'WA otomatis ke orang tua', 'Laporan & ekspor CSV', 'Dukungan prioritas'] },
      { id: 'GROUP', name: 'Yayasan', price: 'Rp 499.000', period: 'per bulan', highlight: false,
        features: ['Hingga 10 sekolah', 'Dashboard gabungan (roadmap)', 'Manajer akun khusus', 'SLA dukungan 1×24 jam'] }
    ]
  }
};

/**
 * Skema baku seluruh tab Google Sheets (Row 1 Header).
 * BARU Fase 3: TENANTS — registry SaaS di spreadsheet MASTER (bukan per sekolah).
 * Semua tab lain hidup di spreadsheet masing-masing tenant.
 */
const SHEET_SCHEMAS = {
  TENANTS: [
    'tenant_id', 'slug', 'school_name', 'plan', 'status',
    'trial_ends_at', 'activated_at', 'spreadsheet_id',
    'admin_username', 'contact_wa', 'student_count', 'created_at', 'notes',
    // Baru Fase 4: akhir masa paket berbayar (yyyy-MM-dd). Ditambahkan di
    // ujung kanan agar aman untuk sheet lama (migrasi setupDatabase).
    'plan_ends_at'
  ],
  SETTINGS: ['key', 'value', 'description'],
  USERS: ['user_id', 'username', 'pin_hash', 'full_name', 'role', 'assigned_class', 'is_active'],
  CLASSES: ['class_id', 'class_name', 'homeroom_teacher_id', 'total_students'],
  STUDENTS: ['nis', 'full_name', 'class_id', 'parent_name', 'parent_wa', 'qr_token', 'is_active'],
  ATTENDANCE_LOGS: [
    'log_id', 'date', 'nis', 'class_id',
    'check_in_time', 'check_in_status', 'in_class_status',
    'check_out_time', 'recorded_by', 'updated_at', 'last_edited_by'
  ],
  LEAVE_REQUESTS: [
    'request_id', 'date', 'nis', 'class_id',
    'type', 'reason', 'attachment_url',
    'status', 'reviewed_by', 'reviewed_at'
  ],
  NOTIFICATION_LOGS: [
    'notif_id', 'timestamp', 'nis', 'parent_wa',
    'event_type', 'message_body', 'delivery_status'
  ]
};

/**
 * Nilai default SETTINGS. Baris baru otomatis ditambahkan oleh
 * setupDatabase() tanpa menimpa nilai lama yang sudah diubah Admin.
 */
const DEFAULT_SETTINGS = [
  ['nama_sekolah', 'SMA Negeri 1 Contoh', 'Nama sekolah yang tampil di UI dan laporan'],
  ['logo_url', '', 'URL logo sekolah (opsional)'],
  ['theme_color', '#0f766e', 'Warna aksen utama (Hex)'],
  ['jam_masuk', '07:00', 'Jam masuk standar (HH:mm)'],
  ['batas_terlambat_menit', '15', 'Toleransi keterlambatan dalam menit'],
  ['jam_pulang', '15:00', 'Jam pulang standar (HH:mm)'],
  ['alpa_warning_threshold', '3', 'Jumlah alpa berulang untuk memicu peringatan Wali Kelas'],
  ['wa_webhook_url', '', 'Endpoint API WhatsApp gateway (kosongkan jika mode manual wa.me)'],
  ['wa_api_key', '', 'Token/API Key gateway WhatsApp (opsional)'],
  ['tz', 'Asia/Jakarta', 'Zona waktu sekolah'],
  // --- Baru Fase 2 ---
  ['auto_wa_enabled', 'false', 'Kirim otomatis WA peringatan alpa setiap hari (true/false)'],
  ['auto_wa_jam_kirim', '08:00', 'Jam pengiriman otomatis WA alpa (HH:mm)']
];

/**
 * Format respons API seragam untuk Frontend SPA.
 * code dipakai frontend untuk reaksi khusus (mis. AUTH_EXPIRED → auto logout).
 */
function apiResponse(success, message, data = null, code = '') {
  return {
    success: Boolean(success),
    message: String(message || ''),
    data: data,
    code: String(code || ''),
    timestamp: new Date().toISOString()
  };
}

/**
 * Hash SHA-256 untuk PIN Guru/Admin (tanpa salt — ganti PIN default segera).
 */
function hashPin(plainPin) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(plainPin || '').trim(),
    Utilities.Charset.UTF_8
  );
  return raw.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

/**
 * Generate ID unik pendek dengan prefix (contoh: LOG-20261222-A1B2)
 */
function generateId(prefix) {
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const ts = Utilities.formatDate(new Date(), APP_CONFIG.DEFAULT_TZ, 'yyyyMMddHHmmss');
  return `${prefix}-${ts}-${rand}`;
}

/* ============================================================
 * doGet — Web App GAS hanya pintu masuk → redirect ke Pages
 * (UI utama dikembangkan di GitHub Pages, lihat APP_CONFIG.PAGES_URL)
 * ============================================================ */
function doGet() {
  const url = APP_CONFIG.PAGES_URL;
  const html =
    '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8">' +
    '<meta http-equiv="refresh" content="0;url=' + url + '">' +
    '<title>PresensiPintar</title></head>' +
    '<body style="font-family:sans-serif;text-align:center;padding-top:60px;">' +
    '<p>Mengalihkan ke aplikasi utama…</p>' +
    '<p><a href="' + url + '" style="color:#0f766e;font-weight:700;">Klik di sini bila tidak terbuka otomatis</a></p>' +
    '<script>window.top.location.href = "' + url + '";</' + 'script>' +
    '</body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('PresensiPintar');
}

/* ============================================================
 * doPost — Router API + Gerbang Keamanan Sesi (tenant-aware)
 * ============================================================ */

/** Aksi publik yang menerima payload.tenant untuk memilih konteks sekolah. */
const PUBLIC_TENANT_ACTIONS_ = { getBootstrapData: true, loginWithPin: true };

function doPost(e) {
  try {
    const body = JSON.parse(((e && e.postData && e.postData.contents) || '{}'));
    const action = String(body.action || '');
    const payload = body.payload || {};

    // 0. Fase 6: notifikasi payment gateway Midtrans — dikirim server Midtrans
    //    (JSON mentah TANPA kontrak {action,payload}). Verifikasi signature
    //    SHA-512 + tagihan lunas + aktivasi otomatis ditangani Gateway.js.
    if (!action && body.order_id && body.transaction_status && (body.signature_key || body.status_code)) {
      return jsonOutput_(gatewayNotification_(body));
    }

    // 1. Cek apakah aksi dikenal & tentukan izin perannya
    const perm = ACTION_PERMISSIONS[action];
    if (!perm) {
      return jsonOutput_(apiResponse(false, `Action "${action}" tidak dikenali.`, null, 'UNKNOWN_ACTION'));
    }

    // 2. Aksi publik ber-tenant: arahkan konteks ke spreadsheet sekolah
    //    (portal SaaS — createTenant/checkSlug — tidak memakai payload.tenant)
    if (perm.roles === null && PUBLIC_TENANT_ACTIONS_[action] && payload.tenant) {
      const reg = resolveTenantBySlug_(payload.tenant);
      if (!reg) {
        return jsonOutput_(
          apiResponse(false, `Sekolah "${payload.tenant}" tidak ditemukan. Periksa kembali tautan Anda.`, null, 'TENANT_NOT_FOUND')
        );
      }
      // Login diblok bila trial lewat / suspended — agar pesannya jelas sejak awal
      if (action === 'loginWithPin') {
        const blocked = ensureTenantAllowed_(reg, action);
        if (blocked) return jsonOutput_(blocked);
      }
      const ctxErr = applyTenantContext_(reg);
      if (ctxErr) return jsonOutput_(ctxErr);
    }

    // 3. Validasi sesi (kecuali aksi publik) + cek peran
    //    Untuk sesi tenant: slug diambil dari SESI (otoritatif), bukan input klien.
    let session = null;
    if (perm.roles !== null) {
      session = validateSession_(payload.token);
      if (!session) {
        return jsonOutput_(
          apiResponse(false, 'Sesi berakhir atau tidak valid. Silakan login kembali.', null, 'AUTH_EXPIRED')
        );
      }
      if (session.tenant_slug) {
        const reg = resolveTenantBySlug_(session.tenant_slug);
        if (!reg || !reg.spreadsheet_id) {
          return jsonOutput_(
            apiResponse(false, 'Data sekolah tidak ditemukan. Hubungi penyedia layanan.', null, 'AUTH_EXPIRED')
          );
        }
        const blocked = ensureTenantAllowed_(reg, action);
        if (blocked) return jsonOutput_(blocked);
        const ctxErr = applyTenantContext_(reg);
        if (ctxErr) return jsonOutput_(ctxErr);
      }
      if (perm.roles.length > 0 && perm.roles.indexOf(session.role) === -1) {
        return jsonOutput_(
          apiResponse(false, `Peran Anda (${roleLabel_(session.role)}) tidak diizinkan mengakses aksi ini.`, null, 'FORBIDDEN')
        );
      }
    }

    // 4. Eksekusi aksi (scope kelas WALI_KELAS dipaksa di server)
    let result;
    switch (action) {
      // --- Publik ---
      case 'getBootstrapData':
        result = getBootstrapData();
        break;
      case 'loginWithPin':
        result = loginWithPin(payload.username, payload.pin);
        break;

      // --- Portal SaaS (publik) ---
      case 'getPortalInfo':
        result = getPortalInfo();
        break;
      case 'checkSlugAvailability':
        result = checkSlugAvailability(payload.slug);
        break;
      case 'createTenant':
        result = createTenant(payload);
        break;

      // --- Portal SaaS (MASTER_API_KEY) ---
      case 'listTenants':
        result = listTenants_(payload);
        break;
      case 'setTenantStatus':
        result = setTenantStatus_(payload);
        break;
      case 'extendTenantTrial':
        result = extendTenantTrial_(payload);
        break;

      // --- Sesi ---
      case 'logout':
        invalidateSession_(payload.token);
        result = apiResponse(true, 'Anda telah keluar.');
        break;
      case 'getSessionInfo':
        result = apiResponse(true, 'Sesi aktif', session);
        break;

      // --- Presensi & Dashboard ---
      case 'recordAttendanceByQr':
        result = recordAttendanceByQr(payload.code, payload.mode, session);
        break;
      case 'getTodayDashboardSummary':
        result = getTodayDashboardSummary(enforceClassScope_(session, payload.classId));
        break;
      case 'getAttendanceTrend':
        result = getAttendanceTrend(payload.days, enforceClassScope_(session, payload.classId));
        break;

      // --- Izin & Sakit ---
      case 'submitLeaveRequest':
        result = submitLeaveRequest(payload, session);
        break;
      case 'getLeaveRequests':
        result = getLeaveRequests(enforceClassScope_(session, payload.classId), payload.statusFilter || '');
        break;
      case 'reviewLeaveRequest':
        result = reviewLeaveRequest(payload.requestId, payload.decision, session);
        break;

      // --- Peringatan Alpa & WhatsApp ---
      case 'getRepeatedAbsenceAlerts':
        result = getRepeatedAbsenceAlerts(enforceClassScope_(session, payload.classId));
        break;
      case 'sendWhatsAppNotification':
        result = sendWhatsAppNotification(payload.nis, payload.eventType || 'ALPA_WARNING', payload.messageBody);
        break;

      // --- Laporan ---
      case 'getMonthlyReport':
        result = getMonthlyReport(payload.month, enforceClassScope_(session, payload.classId));
        break;

      // --- Pencarian siswa ringan (autocomplete form izin) ---
      case 'searchStudents':
        result = searchStudents(payload.q || '');
        break;

      // --- Koreksi Presensi (Admin & Wali Kelas) ---
      case 'getAttendanceLogs':
        result = getAttendanceLogs(payload.date, enforceClassScope_(session, payload.classId), session);
        break;
      case 'updateAttendanceLog':
        result = updateAttendanceLog(payload, session);
        break;
      case 'deleteAttendanceLog':
        result = deleteAttendanceLog(payload.logId, session);
        break;

      // --- Panel Admin ---
      case 'getStudents':
        result = getStudents(payload.q || '', enforceClassScope_(session, payload.classId), session);
        break;
      case 'saveStudent':
        result = saveStudent(payload, session);
        break;
      case 'deleteStudent':
        result = deleteStudent(payload.nis, session);
        break;
      case 'importStudents':
        result = importStudents(payload.text || '', session);
        break;
      case 'getClasses':
        result = getClasses();
        break;
      case 'saveClass':
        result = saveClass(payload, session);
        break;
      case 'deleteClass':
        result = deleteClass(payload.classId, session);
        break;
      case 'getUsers':
        result = getUsers();
        break;
      case 'saveUser':
        result = saveUser(payload, session);
        break;
      case 'deleteUser':
        result = deleteUser(payload.userId, session);
        break;
      case 'getAllSettings':
        result = getAllSettings();
        break;
      case 'saveSettings':
        result = saveSettings(payload.entries || {});
        break;
      case 'getAutoWaStatus':
        result = getAutoWaStatus();
        break;
      // --- Fase 4: Billing, Tagihan & Aktivasi (lihat Fase4.js) ---
      case 'getBillingInfo':
        result = getBillingInfo_(payload);
        break;
      case 'createInvoice':
        result = createInvoice_(payload);
        break;
      case 'activateWithCode':
        result = activateWithCode_(payload);
        break;

      // --- Fase 5: Panel SuperAdmin (lihat SuperAdmin.js) ---
      // Login publik → sesi SUPERADMIN; aksi sa* sudah dijaga router
      // lewat ACTION_PERMISSIONS roles ['SUPERADMIN'].
      case 'superAdminLogin':
        result = superAdminLogin_(payload);
        break;
      case 'saGetDashboard':
        result = saGetDashboard_(payload);
        break;
      case 'saListTenants':
        result = saListTenants_(payload);
        break;
      case 'saSaveTenantStatus':
        result = saSaveTenantStatus_(payload);
        break;
      case 'saExtendTrial':
        result = saExtendTrial_(payload);
        break;
      case 'saListInvoices':
        result = saListInvoices_(payload);
        break;
      case 'saSetInvoiceStatus':
        result = saSetInvoiceStatus_(payload);
        break;
      case 'saGenerateActivationCode':
        result = saGenerateActivationCode_(payload);
        break;
      case 'saDirectActivate':
        result = saDirectActivate_(payload);
        break;
      case 'saListActivationCodes':
        result = saListActivationCodes_(payload);
        break;
      case 'saGetHealth':
        result = saGetHealth_(payload);
        break;

      // --- Fase 6: Payment Gateway (lihat Gateway.js) ---
      case 'saSyncGatewayInvoices':
        result = saSyncGatewayInvoices_(payload);
        break;

      default:
        result = apiResponse(false, `Action "${action}" tidak dikenali.`, null, 'UNKNOWN_ACTION');
    }
    return jsonOutput_(result);
  } catch (err) {
    return jsonOutput_(apiResponse(false, 'API Error: ' + (err && err.message ? err.message : String(err))));
  } finally {
    // Lepaskan konteks tenant di akhir request (anti bocor antar-request)
    clearTenantContext_();
  }
}

/**
 * Bungkus objek menjadi respons JSON ContentService.
 */
function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Helper menyisipkan file HTML modular (dipertahankan untuk kompatibilitas lama).
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Konfigurasi awal untuk UI — aman untuk publik (tanpa API key dsb.).
 * Mode tenant: menyertakan identitas + status langganan sekolah aktif.
 */
function getBootstrapData() {
  try {
    const settings = getSettings();
    const classes = getSheetObjects('CLASSES').map(c => ({
      class_id: c.class_id,
      class_name: c.class_name,
      total_students: c.total_students
    }));

    const t = currentTenant_();
    const tenantInfo = t ? {
      tenant_slug: String(t.slug || ''),
      tenant_status: String(t.status || 'TRIAL'),
      trial_ends_at: String(t.trial_ends_at || ''),
      trial_days_left: tenantTrialDaysLeft_(t)
    } : {};

    return apiResponse(true, 'Konfigurasi dimuat', Object.assign({
      school_name: settings.nama_sekolah || 'Sekolah Anda',
      logo_url: settings.logo_url || '',
      theme_color: settings.theme_color || '#0f766e',
      jam_masuk: settings.jam_masuk || '07:00',
      jam_pulang: settings.jam_pulang || '15:00',
      app_version: APP_CONFIG.VERSION,
      classes: classes
    }, tenantInfo));
  } catch (err) {
    console.error('getBootstrapData error:', err);
    return apiResponse(false, 'Gagal memuat konfigurasi sekolah: ' + err.message);
  }
}

/**
 * Autentikasi Username & PIN — sukses membuat sesi token (6 jam, sliding).
 * Mode tenant: konteks sekolah sudah dipasang router (payload.tenant),
 * sehingga USERS dibaca dari spreadsheet tenant & sesi membawa identitasnya.
 * CATATAN: ganti PIN default lewat Panel Admin segera setelah deploy.
 */
function loginWithPin(username, plainPin) {
  try {
    const u = String(username || '').trim().toLowerCase();
    const p = String(plainPin || '').trim();

    if (!u || !p) {
      return apiResponse(false, 'Username dan PIN wajib diisi.');
    }

    const users = getSheetObjects('USERS');
    const hashed = hashPin(p);

    const found = users.find(
      row =>
        String(row.username || '').trim().toLowerCase() === u &&
        String(row.pin_hash || '').trim() === hashed &&
        String(row.is_active).toLowerCase() !== 'false'
    );

    if (!found) {
      return apiResponse(false, 'Username atau PIN tidak sesuai, atau akun tidak aktif.');
    }

    const sessionUser = {
      user_id: found.user_id,
      username: found.username,
      full_name: found.full_name,
      role: found.role,
      role_label: roleLabel_(found.role),
      assigned_class: found.assigned_class || ''
    };

    const t = currentTenant_();
    const created = createSession_(sessionUser, t ? { tenant_id: t.tenant_id, slug: t.slug } : null);

    return apiResponse(true, `Selamat datang, ${sessionUser.full_name}!`, {
      user: sessionUser,
      token: created.token,
      expires_in: APP_CONFIG.SESSION_TTL_SECONDS
    });
  } catch (err) {
    console.error('loginWithPin error:', err);
    return apiResponse(false, 'Terjadi kesalahan saat login. Silakan coba lagi.');
  }
}

/* ============================================================
 * Helper tanggal & jam
 * ============================================================ */

/**
 * Normalisasi nilai apapun dari Google Sheets menjadi 'YYYY-MM-DD'.
 */
function normalizeDateStr(val, tz = APP_CONFIG.DEFAULT_TZ) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  }
  return s.slice(0, 10);
}

/**
 * 'YYYY-MM-DD' → format Indonesia, contoh: '17 Des 2026'
 */
function formatTanggalIndo(dateStr) {
  const norm = normalizeDateStr(dateStr);
  const parts = norm.split('-');
  if (parts.length !== 3) return dateStr;
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${parseInt(parts[2], 10)} ${bulan[parseInt(parts[1], 10) - 1] || parts[1]} ${parts[0]}`;
}

/**
 * Objek Date Sheets / string jam → 'HH:mm:ss' sesuai zona waktu sekolah.
 */
function normalizeTimeStr(val, tz = APP_CONFIG.DEFAULT_TZ) {
  if (!val) return '-';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'HH:mm:ss');
  }
  const s = String(val).trim();
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) return s;
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return Utilities.formatDate(d, tz, 'HH:mm:ss');
  }
  return s;
}

/**
 * Normalisasi input jam manual dari UI ('7:5', '07:15', '07:15:30') → 'HH:mm:ss'.
 * @returns {string} jam baku, '' bila kosong, atau null bila format tidak valid.
 */
function normalizeManualTime_(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  if (parseInt(m[1], 10) > 23 || parseInt(m[2], 10) > 59) return null;
  const sec = m[3] || '00';
  if (parseInt(sec, 10) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}:${sec}`;
}
