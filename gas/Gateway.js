/**
 * Gateway.js — Integrasi Payment Gateway Midtrans Snap (PresensiPintar Fase 6)
 * ---------------------------------------------------------------------
 * Menghubungkan tagihan (Fase 4) ke pembayaran online NYATA:
 *   - createInvoice(method: 'GATEWAY')  → transaksi Snap dibuat OTOMATIS
 *     (QRIS, Virtual Account, GoPay/OVO/DANA, kartu) — link dibuka sekolah.
 *   - Notifikasi pembayaran Midtrans → webhook doPost() → tagihan LUNAS
 *     OTOMATIS + aktivasi langganan OTOMATIS (tanpa verifikasi manual).
 *   - superadmin.html tombol "⇄ Sinkron Gateway" (aksi saSyncGatewayInvoices)
 *     menarik status pembayaran langsung dari Midtrans bila webhook macet.
 *
 * KONFIGURASI (Script Properties — TANPA deploy ulang saat ganti kunci):
 *   GATEWAY_PROVIDER   : 'MIDTRANS'
 *   MIDTRANS_SERVER_KEY: Server Key dari dashboard Midtrans.
 *                        Awalan 'SB-Mid-server-' → mode SANDBOX otomatis;
 *                        awalan 'Mid-server-'   → mode PRODUCTION.
 *   Pasang lewat editor (sekali jalan):
 *     setupGateway('SB-Mid-server-xxxxxxxxxxxx')   → simpan kunci + panduan
 *     testGatewaySetup()                           → uji koneksi & autentikasi
 *
 * LANGKAH PASANG:
 *   1. Daftar akun di https://midtrans.com (gratis; mode sandbox langsung
 *      jalan untuk uji coba penuh QRIS/VA/e-wallet simulasi).
 *   2. Dashboard Midtrans → Settings → Access Keys → salin SERVER KEY
 *      (rahasia — jangan pernah dibagikan / ditaruh di frontend).
 *   3. Buat file baru di project Apps Script bernama "Gateway", salin isi
 *      file ini. Perbarui juga Kode.js (deteksi notifikasi + router),
 *      SecurityService.js (izin saSyncGatewayInvoices), Fase4.js (createInvoice)
 *      dan SuperAdmin.js versi terbaru dari repo.
 *   4. Jalankan dari editor: setupGateway('SB-Mid-server-Anda') — LANGSUNG
 *      AKTIF untuk deployment lama (Script Properties, tanpa deploy ulang).
 *   5. Deploy ulang agar router/handler ikut terpasang:
 *      Deploy → Manage deployments → Edit (ikon pensil) →
 *        Version  : New version
 *        Execute as: Me (akun Anda)
 *        Who has access: ANYONE  ← WAJIB (Midtrans kirim notifikasi anonim;
 *                                  panel superadmin juga butuh ini — bila
 *                                  login panel macet, cek pengaturan ini).
 *      → Deploy (URL /exec TIDAK berubah).
 *   6. Dashboard Midtrans → Settings → Configuration →
 *      "Payment Notification URL" → tempel URL Web App Anda:
 *        https://script.google.com/macros/s/…/exec
 *      (URL persis ini tercetak saat setupGateway() / tab Sistem panel).
 *
 * ALUR PEMBAYARAN (gateway aktif):
 *   sekolah: pembayaran.html pilih "Pembayaran Online" → createInvoice
 *     → backend tulis baris tagihan PENDING → panggil Snap API
 *     → frontend diarahkan ke redirect_url (halaman bayar Midtrans)
 *   sekolah bayar (QRIS/VA/e-wallet) → Midtrans POST notifikasi ke /exec
 *     → gatewayNotification_() verifikasi SHA-512 signature
 *     → tagihan PAID + paket diperpanjang OTOMATIS (baris ActivationCodes
 *       dicatat sebagai GW-<invoice_id>) → sekolah langsung aktif.
 *
 * KEAMANAN:
 *   - Setiap notifikasi diverifikasi signature_key = SHA512(
 *     order_id + status_code + gross_amount + ServerKey) — ditolak bila
 *     tidak cocok. Pemrosesan idempoten (notifikasi ulang tidak menggandakan
 *     perpanjangan; tagihan PAID tidak diaktifkan dua kali).
 *   - Status "capture" kartu hanya lunas bila fraud_status = accept.
 *   - Suspen (SUSPENDED) tidak diangkat otomatis — pembayaran tetap
 *     tercatat, penyedia mengaktifkan lewat panel setelah review.
 */

/* ============================ KONFIGURASI ============================ */

/** Baca konfigurasi gateway dari Script Properties (aman dipanggil dari
 *  mana pun — tidak pernah melempar error). */
function gwConfig_() {
  const out = {
    enabled: false, provider: '', serverKey: '',
    mode: '', snapBase: '', apiBase: ''
  };
  try {
    const props = PropertiesService.getScriptProperties();
    out.provider = String(props.getProperty('GATEWAY_PROVIDER') || '').trim().toUpperCase();
    out.serverKey = String(props.getProperty('MIDTRANS_SERVER_KEY') || '').trim();
  } catch (err) {
    console.error('gwConfig_ ScriptProperties error:', err);
  }
  if (out.provider === 'MIDTRANS' && out.serverKey) {
    out.enabled = true;
    const sandbox = out.serverKey.indexOf('SB-Mid') === 0;
    out.mode = sandbox ? 'SANDBOX' : 'PRODUCTION';
    out.snapBase = sandbox ? 'https://app.sandbox.midtrans.com' : 'https://app.midtrans.com';
    out.apiBase = sandbox ? 'https://api.sandbox.midtrans.com' : 'https://api.midtrans.com';
  }
  return out;
}

/** Header Authorization Basic standar Midtrans (ServerKey sebagai user). */
function gwAuthHeader_(serverKey) {
  return 'Basic ' + Utilities.base64Encode(String(serverKey || '') + ':');
}

/** SHA-512 heksadesimal (dipakai verifikasi signature Midtrans). */
function gwSha512Hex_(s) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_512,
    String(s || ''),
    Utilities.Charset.UTF_8
  );
  return raw.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

/* ==================== PEMBUATAN TRANSAKSI (Snap API) ==================== */

/**
 * Buat transaksi Snap untuk satu tagihan.
 * @param {Object} inv { invoice_id, amount, plan, cycles, school_name, contact_wa }
 * @returns {{ token: string, redirect_url: string }}
 * @throws {Error} bila gagal (pesan berisi HTTP code + error Midtrans + diagnosis)
 */
function gwCreateSnapTransaction_(inv) {
  const cfg = gwConfig_();
  if (!cfg.enabled) throw new Error('gateway belum dikonfigurasi');

  const itemName = ('Langganan PresensiPintar ' + inv.plan + ' (' + inv.cycles + ' bln) - ' + inv.school_name).substring(0, 50);
  const payload = {
    transaction_details: {
      order_id: String(inv.invoice_id),
      gross_amount: Number(inv.amount) || 0
    },
    item_details: [{
      id: ('SUB-' + inv.plan + '-' + inv.cycles + 'M').substring(0, 50),
      price: Number(inv.amount) || 0,
      quantity: 1,
      name: itemName
    }],
    customer_details: {
      first_name: String(inv.school_name || 'Sekolah').substring(0, 50)
    }
  };
  const wa = String(inv.contact_wa || '').replace(/\D/g, '');
  if (wa) payload.customer_details.phone = wa;

  const res = UrlFetchApp.fetch(cfg.snapBase + '/snap/v1/transactions', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'Accept': 'application/json',
      'Authorization': gwAuthHeader_(cfg.serverKey)
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  const rawText = String(res.getContentText() || '');
  let body = null;
  try { body = JSON.parse(rawText); } catch (err) { body = null; }

  if ((code === 200 || code === 201) && body && body.redirect_url) {
    return { token: String(body.token || ''), redirect_url: String(body.redirect_url) };
  }
  throw new Error(gwHttpErrorMessage_(code, body, rawText));
}

/**
 * Susun pesan error informatif dari respons HTTP Midtrans.
 * Midtrans kini juga memakai format {"error":"Unauthorized"} (field `error`)
 * selain format lama error_messages[] / status_message — semuanya dibaca,
 * plus potongan body mentah bila formatnya tidak dikenal (mis. HTML WAF).
 * Ditambah diagnosis spesifik untuk 401 (kunci salah) & 403 (tanpa izin).
 */
function gwHttpErrorMessage_(code, body, rawText) {
  let detail = '';
  if (body) {
    if (body.error_messages && body.error_messages.length) detail = body.error_messages.join('; ');
    else if (body.status_message) detail = String(body.status_message);
    else if (body.error) detail = String(body.error);
  }
  if (!detail) {
    detail = rawText ? rawText.replace(/\s+/g, ' ').substring(0, 180) : 'tanpa isi respons';
  }
  let hint = '';
  if (code === 401) {
    hint = ' — Server Key ditolak: pastikan memakai SERVER KEY (bukan Client Key) dan awalan sesuai endpoint (SB-Mid-server-… = sandbox, Mid-server-… = produksi; jangan tertukar).';
  } else if (code === 403) {
    hint = ' — Kunci/akun Midtrans tidak punya izin untuk API ini. Buka dashboard Midtrans → Settings → Access Keys: beri kunci izin penuh (Snap/Core API = Write) atau pakai Server Key utama bawaan. Untuk akun produksi baru: selesaikan aktivasi (Go Live) dulu — akun yang belum aktif/ditangguhkan ditolak dengan 403.';
  }
  return 'HTTP ' + code + ' (' + detail + ')' + hint;
}

/** Ambil status transaksi dari Midtrans (GET /v2/{order_id}/status). */
function gwFetchStatus_(orderId) {
  const cfg = gwConfig_();
  const url = cfg.apiBase + '/v2/' + encodeURIComponent(orderId) + '/status';
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'Accept': 'application/json',
      'Authorization': gwAuthHeader_(cfg.serverKey)
    },
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  const rawText = String(res.getContentText() || '');
  let body = null;
  try { body = JSON.parse(rawText); } catch (err) { body = null; }
  return { httpCode: code, body: body, rawText: rawText };
}

/* ==================== MUTASI TAGIHAN (baris spesifik) ==================== */

/** Cari baris tagihan berdasar invoice_id (= order_id Midtrans).
 *  @returns {{ row:number, map:Object, values:Array, invoice:Object }|null} */
function gwFindInvoiceRowById_(invoiceId) {
  const sh = billingInvoiceSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return null;
  const map = billingHeaderMap_(sh);
  const colId = map['invoice_id'];
  if (!colId) return null;
  const ids = sh.getRange(2, colId, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === String(invoiceId).trim()) {
      const row = i + 2;
      const values = sh.getRange(row, 1, 1, Math.max(sh.getLastColumn(), BILLING_INVOICE_HEADERS.length)).getValues()[0];
      return { row: row, map: map, values: values, invoice: saInvoiceFromRow_(values, map) };
    }
  }
  return null;
}

/** Tulis status baris tagihan spesifik + paid_at + catatan (di-append). */
function gwSetInvoiceRowStatus_(found, status, note) {
  const sh = billingInvoiceSheet_();
  const map = found.map;
  sh.getRange(found.row, map['status']).setValue(status);
  if (map['paid_at']) {
    sh.getRange(found.row, map['paid_at']).setValue(status === 'PAID' ? billingTodayStr_() : '');
  }
  if (note && map['notes']) {
    const prev = String(found.values[map['notes'] - 1] || '').trim();
    sh.getRange(found.row, map['notes']).setValue(prev ? (prev + ' | ' + note) : note);
  }
}

/**
 * Aktivasi otomatis setelah tagihan gateway LUNAS — logika sama dengan
 * saDirectActivate_ (SuperAdmin.js) tapi dipicu dari data tagihan.
 * @returns {{ activated: boolean, message: string }}
 */
function gwAutoActivate_(invoice) {
  const slug = String(invoice.tenant_slug || '').trim().toLowerCase();
  const planId = String(invoice.plan || '').trim().toUpperCase();
  const months = Math.min(12, Math.max(1, parseInt(invoice.cycles, 10) || 1));

  const reg = resolveTenantBySlug_(slug);
  if (!reg) {
    return { activated: false, message: 'Sekolah "' + slug + '" tidak ditemukan — perlu aktivasi manual.' };
  }
  const plan = billingPlanById_(planId);
  if (!plan || plan.id === 'TRIAL') {
    return { activated: false, message: 'Paket "' + planId + '" tidak dikenal di konfigurasi — tandai lunas manual & beri paket lewat panel.' };
  }

  const today = billingTodayStr_();
  const currentPlanEnd = normalizeDateStr(reg.plan_ends_at);
  const start = (currentPlanEnd && currentPlanEnd >= today) ? currentPlanEnd : today;
  const newEnd = billingAddDays_(start, months * BILLING_CONFIG.DAYS_PER_MONTH);

  billingSetRegField_(reg, 'plan', planId);
  billingSetRegField_(reg, 'plan_ends_at', newEnd);

  const st = String(reg.status || '').toUpperCase();
  let statusNote = '';
  if (st === 'TRIAL' || st === 'EXPIRED') {
    billingSetRegField_(reg, 'status', 'ACTIVE');
  } else if (st === 'SUSPENDED') {
    statusNote = ' Catatan: sekolah sedang DITANGGUHKAN — aktifkan lewat panel (tab Sekolah) setelah review.';
  }

  billingRecordCodeUse_('GW-' + String(invoice.invoice_id || ''), slug, planId, months, newEnd);
  return { activated: true, message: 'Paket ' + planId + ' (' + months + ' bulan) aktif hingga ' + newEnd + '.' + statusNote };
}

/**
 * Terapkan satu status transaksi Midtrans ke tagihan — IDEMPOTEN.
 * HARUS dipanggil di dalam withScriptLock().
 * @returns respons apiResponse (code: GATEWAY_PAID / GATEWAY_CANCELLED /
 *          GATEWAY_DUPLICATE / GATEWAY_ACK / NOT_FOUND)
 */
function gwApplyStatusToInvoice_(orderId, trxStatus, fraudStatus, payType) {
  const found = gwFindInvoiceRowById_(orderId);
  if (!found) {
    return apiResponse(false, 'Tagihan ' + orderId + ' tidak ditemukan.', null, 'NOT_FOUND');
  }
  const inv = found.invoice;
  const trx = String(trxStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();
  const noteTag = 'midtrans:' + trx + (payType ? '/' + payType : '') + ' ' + new Date().toISOString();

  const paid = (trx === 'settlement') ||
    (trx === 'capture' && (fraud === '' || fraud === 'accept'));
  const failed = ['deny', 'cancel', 'expire', 'failure'].indexOf(trx) !== -1;

  if (paid) {
    if (String(inv.status || '').toUpperCase() === 'PAID') {
      return apiResponse(true, 'Tagihan ' + orderId + ' sudah lunas — tidak diulang (idempoten).', { activated: false }, 'GATEWAY_DUPLICATE');
    }
    gwSetInvoiceRowStatus_(found, 'PAID', noteTag);
    const act = gwAutoActivate_(inv);
    Logger.log('GATEWAY_PAID ' + orderId + ' (' + inv.tenant_slug + '): ' + act.message);
    return apiResponse(true, 'Pembayaran ' + orderId + ' LUNAS via gateway. ' + act.message,
      { invoice_id: orderId, tenant_slug: inv.tenant_slug, activated: act.activated }, 'GATEWAY_PAID');
  }

  if (failed && String(inv.status || '').toUpperCase() === 'PENDING') {
    gwSetInvoiceRowStatus_(found, 'CANCELLED', noteTag);
    Logger.log('GATEWAY_CANCELLED ' + orderId + ' (status: ' + trx + ')');
    return apiResponse(true, 'Tagihan ' + orderId + ' dibatalkan otomatis (status gateway: ' + trx + ').',
      { invoice_id: orderId, activated: false }, 'GATEWAY_CANCELLED');
  }

  return apiResponse(true, 'Status gateway "' + trx + '" diterima — tagihan tetap ' + inv.status + '.',
    { invoice_id: orderId, status: inv.status, activated: false }, 'GATEWAY_ACK');
}

/* ==================== WEBHOOK (notifikasi Midtrans) ==================== */

/**
 * Pintu masuk notifikasi pembayaran Midtrans (dipanggil router Kode.js,
 * body JSON mentah — BUKAN kontrak {action, payload}).
 * Verifikasi signature SHA-512 → mutasi tagihan + aktivasi otomatis.
 */
function gatewayNotification_(body) {
  try {
    const cfg = gwConfig_();
    if (!cfg.enabled) {
      return apiResponse(false, 'Gateway belum dikonfigurasi — notifikasi diabaikan.', null, 'GATEWAY_NOT_CONFIGURED');
    }
    const orderId = String((body && body.order_id) || '').trim();
    const statusCode = String((body && body.status_code) || '');
    const gross = String((body && body.gross_amount) || '');
    const givenSig = String((body && body.signature_key) || '');
    if (!orderId || !givenSig) {
      return apiResponse(false, 'Notifikasi gateway tidak lengkap.', null, 'GATEWAY_BAD_PAYLOAD');
    }
    // Signature = SHA512(order_id + status_code + gross_amount + ServerKey)
    const expectSig = gwSha512Hex_(orderId + statusCode + gross + cfg.serverKey);
    if (givenSig !== expectSig) {
      Logger.log('GATEWAY_BAD_SIGNATURE order=' + orderId + ' — ditolak.');
      return apiResponse(false, 'Signature gateway tidak valid — notifikasi ditolak.', null, 'GATEWAY_BAD_SIGNATURE');
    }
    const trx = String(body.transaction_status || '').toLowerCase();
    const fraud = String(body.fraud_status || '').toLowerCase();
    return withScriptLock(function () {
      return gwApplyStatusToInvoice_(orderId, trx, fraud, String(body.payment_type || ''));
    });
  } catch (err) {
    Logger.log('gatewayNotification_ error: ' + (err && err.message ? err.message : String(err)));
    return apiResponse(false, 'Webhook gateway error: ' + (err && err.message ? err.message : String(err)), null, 'ERROR');
  }
}

/* ==================== AKSI PANEL: SINKRONISASI ==================== */

/**
 * saSyncGatewayInvoices (SUPERADMIN) — tarik status pembayaran Midtrans
 * untuk tagihan GATEWAY yang masih PENDING (maks 50, terbaru dulu).
 * Cadangan bila webhook tidak sampah / kena gangguan.
 */
function saSyncGatewayInvoices_(payload) {
  const cfg = gwConfig_();
  if (!cfg.enabled) {
    return apiResponse(false, 'Gateway belum dikonfigurasi — jalankan setupGateway(serverKey) dari editor Apps Script, lalu coba lagi.', null, 'GATEWAY_NOT_CONFIGURED');
  }
  const sh = billingInvoiceSheet_();
  const lastRow = sh.getLastRow();
  if (lastRow < 2) {
    return apiResponse(true, 'Tidak ada tagihan untuk disinkron.', { checked: 0, updated: 0, activated: 0 });
  }
  const map = billingHeaderMap_(sh);
  if (!map['invoice_id'] || !map['method'] || !map['status']) {
    return apiResponse(false, 'Header sheet tagihan tidak lengkap.', null, 'SETUP_ERROR');
  }
  const rows = sh.getRange(2, 1, lastRow - 1, Math.max(sh.getLastColumn(), BILLING_INVOICE_HEADERS.length)).getValues();

  const targets = [];
  for (let i = rows.length - 1; i >= 0 && targets.length < 50; i--) {
    const method = String(rows[i][map['method'] - 1] || '').toUpperCase();
    const status = String(rows[i][map['status'] - 1] || '').toUpperCase();
    const id = String(rows[i][map['invoice_id'] - 1] || '').trim();
    if (method === 'GATEWAY' && status === 'PENDING' && id) targets.push(id);
  }
  if (!targets.length) {
    return apiResponse(true, 'Tidak ada tagihan gateway yang menunggu pembayaran.', { checked: 0, updated: 0, activated: 0 });
  }

  let activated = 0, cancelled = 0, updated = 0, unchanged = 0, errors = 0;
  targets.forEach(function (orderId) {
    try {
      const st = gwFetchStatus_(orderId);
      if (!st.body) { errors++; return; }
      if (st.httpCode === 404) {
        // belum ada transaksi Midtrans untuk tagihan ini (mis. link statis lama)
        unchanged++;
        return;
      }
      const trx = String(st.body.transaction_status || '').toLowerCase();
      const fraud = String(st.body.fraud_status || '').toLowerCase();
      const r = withScriptLock(function () {
        return gwApplyStatusToInvoice_(orderId, trx, fraud, String(st.body.payment_type || ''));
      });
      if (r.code === 'GATEWAY_PAID') {
        updated++;
        if (r.data && r.data.activated) activated++;
      } else if (r.code === 'GATEWAY_CANCELLED') {
        updated++;
        cancelled++;
      } else if (r.code === 'GATEWAY_DUPLICATE') {
        // sudah lunas sebelumnya — tidak dihitung ulang
      } else {
        unchanged++;
      }
    } catch (err) {
      errors++;
    }
  });

  return apiResponse(true,
    'Sinkron gateway selesai: ' + targets.length + ' tagihan diperiksa — ' + activated + ' lunas+teraktivasi, ' +
    cancelled + ' dibatalkan, ' + unchanged + ' tetap menunggu' + (errors ? ', ' + errors + ' error' : '') + '.',
    { checked: targets.length, updated: updated, activated: activated, cancelled: cancelled, unchanged: unchanged, errors: errors },
    'GATEWAY_SYNCED');
}

/* ==================== HEALTH CHECK (tab Sistem) ==================== */

/** Baris pemeriksaan gateway untuk saGetHealth_ (SuperAdmin.js). */
function gwHealthLines_() {
  const cfg = gwConfig_();
  const lines = [];
  lines.push({
    ok: cfg.enabled,
    label: 'Payment gateway: ' + (cfg.enabled
      ? 'AKTIF — Midtrans mode ' + cfg.mode + ' (tagihan online lunas & aktivasi OTOMATIS)'
      : 'BELUM di-setup — jalankan setupGateway("SB-Mid-server-…") dari editor Apps Script untuk mengaktifkan pembayaran online (QRIS/VA/e-wallet)')
  });
  if (cfg.enabled) {
    let url = '';
    try { url = ScriptApp.getService().getUrl() || ''; } catch (err) { url = ''; }
    lines.push({
      ok: !!url,
      label: 'URL notifikasi Midtrans: ' + (url || 'tidak terbaca (pastikan Web App ter-deploy)') +
        ' — tempel di dashboard Midtrans → Settings → Configuration → Payment Notification URL'
    });
  }
  return lines;
}

/* ==================== FUNGSI EDITOR (sekali jalan) ==================== */

/**
 * Pasang kunci gateway — jalankan SEKALI dari editor Apps Script:
 *   setupGateway('SB-Mid-server-xxxxxxxxxxxxxxxx')
 * Menulis Script Properties → LANGSUNG AKTIF untuk deployment yang sudah
 * berjalan (tanpa deploy ulang). Setelah ini, daftarkan URL notifikasi di
 * dashboard Midtrans (langkah tercetak di Execution log).
 */
function setupGateway(serverKey) {
  const key = String(serverKey || '').trim();
  if (!/^(SB-)?Mid-server-/.test(key)) {
    Logger.log('GAGAL: format Server Key tidak dikenali.');
    Logger.log('Kunci harus diawali "Mid-server-" (produksi) atau "SB-Mid-server-" (sandbox).');
    Logger.log('Ambil dari dashboard Midtrans → Settings → Access Keys (kolom SERVER KEY — jangan yang CLIENT KEY).');
    return null;
  }
  PropertiesService.getScriptProperties().setProperties({
    GATEWAY_PROVIDER: 'MIDTRANS',
    MIDTRANS_SERVER_KEY: key
  });
  const sandbox = key.indexOf('SB-Mid') === 0;
  Logger.log('Gateway TERSIMPAN: MIDTRANS mode ' + (sandbox ? 'SANDBOX (uji coba)' : 'PRODUCTION') + ' — langsung aktif, tanpa deploy ulang.');
  try {
    const url = ScriptApp.getService().getUrl();
    Logger.log('LANGKAH BERIKUTNYA — daftarkan notifikasi di dashboard Midtrans:');
    Logger.log('  Settings → Configuration → Payment Notification URL → tempel: ' + (url || '(URL deployment tidak terbaca — buka Manage deployments dan salin URL /exec)'));
    Logger.log('  Web App harus "Who has access: Anyone" agar Midtrans dapat mengirim notifikasi.');
  } catch (err) { /* ScriptApp.getService aman diabaikan bila gagal */ }
  Logger.log('Uji koneksi & autentikasi: jalankan testGatewaySetup() lalu baca Execution log.');
  return 'MIDTRANS';
}

/** Cek cepat kesiapan gateway dari editor (baca Execution log).
 *  Menguji: (1) GET status — validitas kunci; (2) POST Snap create — IZIN
 *  transaksi (di sinilah 403 "kunci tanpa izin / akun belum aktivasi"
 *  ketemu SEBELUM sekolah mencoba membayar). */
function testGatewaySetup() {
  const cfg = gwConfig_();
  const lines = [];
  if (!cfg.enabled) {
    lines.push('[CEK] Gateway: BELUM di-setup — jalankan setupGateway("SB-Mid-server-Anda") dari editor.');
  } else {
    lines.push('[OK]  Gateway: MIDTRANS mode ' + cfg.mode + ' (kunci ' + cfg.serverKey.substring(0, 12) + '…)');
    try {
      const st = gwFetchStatus_('test-koneksi-presensipintar');
      if (st.httpCode === 404) {
        lines.push('[OK]  Koneksi & autentikasi ke Midtrans BERHASIL (order uji → 404 = normal).');
      } else if (st.httpCode === 401) {
        lines.push('[GAGAL] Server Key ditolak (HTTP 401) — salin ulang SERVER KEY dari Midtrans → Settings → Access Keys; awalan SB-Mid-server- = sandbox, Mid-server- = produksi.');
      } else if (st.httpCode === 403) {
        lines.push('[GAGAL] HTTP 403 — kunci/akun Midtrans tidak punya izin memanggil API: ' + (st.rawText || '').replace(/\s+/g, ' ').substring(0, 160));
        lines.push('       Perbaiki: dashboard Midtrans → Settings → Access Keys → beri kunci server izin penuh (Write) atau pakai Server Key utama bawaan; akun produksi baru harus menyelesaikan aktivasi (Go Live) dulu.');
      } else {
        lines.push('[CEK] Endpoint status menjawab HTTP ' + st.httpCode + ' (' + String(st.rawText || '').replace(/\s+/g, ' ').substring(0, 160) + ') — periksa kembali.');
      }
    } catch (err) {
      lines.push('[CEK] Gagal menghubungi Midtrans: ' + (err && err.message ? err.message : String(err)));
    }
    // Uji nyata pembuatan transaksi Snap (order uji unik, tidak dibayar → hangus sendiri)
    try {
      const testOrderId = 'GWTEST-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMddHHmmss');
      const snap = gwCreateSnapTransaction_({
        invoice_id: testOrderId,
        amount: 1000,
        plan: 'TEST',
        cycles: 1,
        school_name: 'Uji Koneksi Gateway',
        contact_wa: ''
      });
      lines.push(snap.redirect_url
        ? '[OK]  Pembuatan transaksi Snap BERHASIL — kunci berizin penuh. (Order uji ' + testOrderId + ' tidak dibayar & hangus otomatis.)'
        : '[CEK] Snap menjawab tanpa redirect_url.');
    } catch (err) {
      lines.push('[GAGAL] Pembuatan transaksi Snap GAGAL: ' + (err && err.message ? err.message : String(err)));
      lines.push('       → Inilah penyebab error "Gagal membuat tautan pembayaran online" di pembayaran.html. Perbaiki izin kunci / aktivasi akun Midtrans, lalu jalankan testGatewaySetup() lagi.');
    }
    try {
      lines.push('[INFO] URL notifikasi (tempel di Midtrans → Settings → Configuration → Payment Notification URL): ' + (ScriptApp.getService().getUrl() || 'tidak terbaca'));
    } catch (err) { /* abaikan */ }
    const invoices = (function () {
      try { return saAllInvoices_().filter(function (i) { return String(i.method).toUpperCase() === 'GATEWAY'; }).length; } catch (e) { return -1; }
    })();
    lines.push(invoices >= 0 ? '[OK]  Tagihan metode GATEWAY terbaca: ' + invoices + ' baris.' : '[CEK] Sheet tagihan belum terbaca: jalankan testBillingSetup().');
  }
  Logger.log(lines.join('\n'));
  return lines.join('\n');
}
