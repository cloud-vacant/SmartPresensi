/**
 * SecurityService.js — Sesi Token, Izin Aksi per Peran, Scope Kelas & SaaS
 * Sistem: PresensiPintar-GAS (Fase 3 — SaaS Multi-Tenant)
 *
 * Setiap aksi API dipetakan di ACTION_PERMISSIONS:
 *   roles: null  → aksi publik (tanpa login), contoh: loginWithPin, createTenant
 *   roles: []    → semua peran yang sudah login
 *   roles: [...] → hanya peran yang tercantum (ADMIN / WALI_KELAS / GURU)
 *
 * Aksi SaaS portal (listTenants, setTenantStatus, extendTenantTrial) memakai
 * MASTER_API_KEY (lihat APP_CONFIG.SAAS), bukan sesi login.
 * Fase 5: aksi panel superadmin (superAdminLogin + sa*) memakai SESI peran
 * SUPERADMIN (lihat SuperAdmin.js) — bukan MASTER_API_KEY.
 * Fase 6: saSyncGatewayInvoices (sinkron pembayaran Midtrans) juga khusus
 * SUPERADMIN (lihat Gateway.js).
 *
 * Sesi Fase 3 menyertakan identitas tenant — router memakainya untuk mengarahkan
 * request ke spreadsheet sekolah yang benar (sumber kebenaran: SESI, bukan input klien).
 */
const ACTION_PERMISSIONS = {
  // Aksi publik
  getBootstrapData: { roles: null },
  loginWithPin: { roles: null },
  getPortalInfo: { roles: null },
  checkSlugAvailability: { roles: null },
  createTenant: { roles: null },
  // --- Fase 4: Billing, Tagihan & Aktivasi (publik; slug tenant divalidasi
  //     di dalam fungsi Fase4.js — registry & tagihan hidup di MASTER) ---
  getBillingInfo: { roles: null },
  createInvoice: { roles: null },
  activateWithCode: { roles: null },
  // Aksi portal SaaS — dilindungi MASTER_API_KEY (bukan sesi)
  listTenants: { roles: null, masterKey: true },
  setTenantStatus: { roles: null, masterKey: true },
  extendTenantTrial: { roles: null, masterKey: true },
  // --- Fase 5: Panel SuperAdmin (superadmin.html → SuperAdmin.js) ---
  // Login publik → sesi peran SUPERADMIN; aksi sa* khusus SUPERADMIN
  // (token user sekolah biasa otomatis ditolak router).
  superAdminLogin: { roles: null },
  saGetDashboard: { roles: ['SUPERADMIN'] },
  saListTenants: { roles: ['SUPERADMIN'] },
  saSaveTenantStatus: { roles: ['SUPERADMIN'] },
  saExtendTrial: { roles: ['SUPERADMIN'] },
  saListInvoices: { roles: ['SUPERADMIN'] },
  saSetInvoiceStatus: { roles: ['SUPERADMIN'] },
  saGenerateActivationCode: { roles: ['SUPERADMIN'] },
  saDirectActivate: { roles: ['SUPERADMIN'] },
  saListActivationCodes: { roles: ['SUPERADMIN'] },
  saGetHealth: { roles: ['SUPERADMIN'] },
  // --- Fase 6: sinkronisasi status pembayaran gateway (Midtrans) ---
  saSyncGatewayInvoices: { roles: ['SUPERADMIN'] },
  // Aksi untuk semua pengguna yang sudah login (ADMIN / WALI_KELAS / GURU)
  logout: { roles: [] },
  getSessionInfo: { roles: [] },
  recordAttendanceByQr: { roles: [] },
  getTodayDashboardSummary: { roles: [] },
  getAttendanceTrend: { roles: [] },
  submitLeaveRequest: { roles: [] },
  getLeaveRequests: { roles: [] },
  getRepeatedAbsenceAlerts: { roles: [] },
  sendWhatsAppNotification: { roles: [] },
  getMonthlyReport: { roles: [] },
  searchStudents: { roles: [] },
  getClasses: { roles: [] },
  // Verifikasi izin: hanya Admin & Wali Kelas
  reviewLeaveRequest: { roles: ['ADMIN', 'WALI_KELAS'] },
  // Master data siswa: Admin & Wali Kelas (untuk kartu QR / koreksi)
  getStudents: { roles: ['ADMIN', 'WALI_KELAS'] },
  // CRUD siswa / akun / kelas / pengaturan: khusus Admin
  saveStudent: { roles: ['ADMIN'] },
  deleteStudent: { roles: ['ADMIN'] },
  importStudents: { roles: ['ADMIN'] },
  saveClass: { roles: ['ADMIN'] },
  deleteClass: { roles: ['ADMIN'] },
  getUsers: { roles: ['ADMIN'] },
  saveUser: { roles: ['ADMIN'] },
  deleteUser: { roles: ['ADMIN'] },
  getAllSettings: { roles: ['ADMIN'] },
  saveSettings: { roles: ['ADMIN'] },
  getAutoWaStatus: { roles: ['ADMIN'] },
  // Koreksi presensi: Admin & Wali Kelas (wali dibatasi kelasnya sendiri)
  getAttendanceLogs: { roles: ['ADMIN', 'WALI_KELAS'] },
  updateAttendanceLog: { roles: ['ADMIN', 'WALI_KELAS'] },
  deleteAttendanceLog: { roles: ['ADMIN', 'WALI_KELAS'] }
};
/**
 * Membuat sesi baru setelah login berhasil.
 * @param {Object} user - { user_id, username, full_name, role, assigned_class }
 * @param {Object} [tenant] - { tenant_id, slug } opsional (legacy: null/undefined;
 *        sesi SUPERADMIN dibuat dengan tenant null — tanpa konteks sekolah)
 * @returns {{ token: string, session: Object }}
 */
function createSession_(user, tenant) {
  const token = Utilities.getUuid();
  const cache = CacheService.getScriptCache();
  const t = tenant || {};
  const sessionPayload = {
    user_id: String(user.user_id || ''),
    username: String(user.username || ''),
    full_name: String(user.full_name || ''),
    role: String(user.role || 'GURU'),
    assigned_class: String(user.assigned_class || ''),
    tenant_id: String(t.tenant_id || ''),
    tenant_slug: String(t.slug || ''),
    created_at: new Date().toISOString()
  };
  cache.put('SESS_' + token, JSON.stringify(sessionPayload), APP_CONFIG.SESSION_TTL_SECONDS);
  return { token: token, session: sessionPayload };
}
/**
 * Memvalidasi token sesi. Sliding expiry: sesi valid diperpanjang otomatis.
 * @param {string} token
 * @returns {Object|null} objek sesi atau null bila tidak valid / kedaluwarsa
 */
function validateSession_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const cacheKey = 'SESS_' + String(token);
  const raw = cache.get(cacheKey);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    cache.put(cacheKey, raw, APP_CONFIG.SESSION_TTL_SECONDS);
    return session;
  } catch (err) {
    console.error('validateSession_ parse error:', err);
    return null;
  }
}
/**
 * Menghapus sesi (logout).
 */
function invalidateSession_(token) {
  if (token) CacheService.getScriptCache().remove('SESS_' + String(token));
}
/**
 * Gerbang aksi portal SaaS: cocokkan MASTER_API_KEY.
 * MASTER_API_KEY kosong (default) berarti SEMUA aksi portal ditolak —
 * deployer harus mengisinya di APP_CONFIG.SAAS agar panel super-admin aktif.
 */
function requireMasterKey_(payload) {
  const expected = (APP_CONFIG.SAAS && APP_CONFIG.SAAS.MASTER_API_KEY) || '';
  if (!expected) {
    return { ok: false, resp: apiResponse(false, 'Aksi portal nonaktif: MASTER_API_KEY belum dikonfigurasi.', null, 'PORTAL_LOCKED') };
  }
  const given = String((payload && payload.apiKey) || '');
  if (given !== expected) {
    return { ok: false, resp: apiResponse(false, 'MASTER_API_KEY tidak valid.', null, 'FORBIDDEN') };
  }
  return { ok: true };
}
/**
 * Pembatasan scope kelas:
 * - WALI_KELAS selalu dipaksa ke kelasnya sendiri (assigned_class)
 * - ADMIN & GURU boleh melihat semua kelas / memfilter sesuai permintaan
 * @returns {string} classId yang diizinkan untuk dipakai query
 */
function enforceClassScope_(session, requestedClassId) {
  if (session && session.role === 'WALI_KELAS') {
    return String(session.assigned_class || '');
  }
  return String(requestedClassId || '');
}
/**
 * Nama tampilan peran untuk UI.
 */
function roleLabel_(role) {
  const map = { ADMIN: 'Admin', WALI_KELAS: 'Wali Kelas', GURU: 'Guru', SUPERADMIN: 'Super Admin' };
  return map[String(role || '').toUpperCase()] || String(role || '-');
}
