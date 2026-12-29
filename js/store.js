/* store.js — Status aplikasi: sesi, zona waktu, format waktu (AK-8), polling. */
'use strict';

const store = {
  sesi: null,        // { token_sesi, user } setelah login
  config: null,      // { client_id, nama_portal }
  zona: localStorage.getItem('pt_zona') || 'Asia/Jakarta',
  versiCache: {},    // event_id → versi terakhir diketahui (polling)
};

store.getToken = function () { return store.sesi ? store.sesi.token_sesi : localStorage.getItem('pt_token'); };
store.setUser = function (user, token) {
  store.sesi = { token_sesi: token || store.getToken(), user };
  if (token) localStorage.setItem('pt_token', token);
};
store.clearSesi = function () { store.sesi = null; localStorage.removeItem('pt_token'); };
store.peran = function () {
  const u = store.sesi && store.sesi.user;
  if (!u) return { pemain: false, pemilik: false, wasit: false, admin: false };
  return {
    pemain: u.peran.pemain === 'aktif',
    pemilik: u.peran.pemilik === 'disetujui' || !!u.is_admin,
    wasit: u.peran.wasit === 'disetujui' || !!u.is_admin,
    admin: !!u.is_admin,
  };
};
store.setZona = function (z) { store.zona = z; localStorage.setItem('pt_zona', z); };

/* Konversi UTC → tampilan zona pengguna (WIB/WITA/WIT). */
store.fmtJam = function (iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const label = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' }[store.zona] || 'WIB';
  const opts = { timeZone: store.zona, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  try { return new Intl.DateTimeFormat('id-ID', opts).format(d) + ' ' + label; }
  catch (e) { return iso; }
};
store.fmtJamPendek = function (iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  try { return new Intl.DateTimeFormat('id-ID', { timeZone: store.zona, hour: '2-digit', minute: '2-digit' }).format(d); }
  catch (e) { return iso; }
};
store.fmtTanggal = function (iso) {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat('id-ID', { timeZone: store.zona, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)); }
  catch (e) { return iso; }
};
/* Tanggal lokal (YYYY-MM-DD) sesuai zona — untuk filter jadwal per hari. */
store.tanggalZona = function (iso) {
  const d = new Date(iso);
  try {
    const bag = new Intl.DateTimeFormat('en-CA', { timeZone: store.zona, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const o = {}; bag.forEach(p => o[p.type] = p.value);
    return o.year + '-' + o.month + '-' + o.day;
  } catch (e) { return iso.slice(0, 10); }
};

/* ── Polling adaptif (Tahap 2 §4.2) ── */
store.poll = {
  timer: null, interval: 45000, aktif: false,
  mulai(eventId, onChange) {
    this.stop();
    this.aktif = true;
    const tick = async () => {
      if (!this.aktif) return;
      if (document.hidden) return; // tab tersembunyi: lewati; interval panjang ditangani visibilitas
      try {
        const last = store.versiCache[eventId || '_global'];
        const d = await api('changes', eventId ? { event: eventId, v: last || 0 } : { v: last || 0 });
        if (d.berubah) { store.versiCache[eventId || '_global'] = d.versi; onChange(d); }
      } catch (e) { /* kuota/jaringan: relaks */ this.interval = Math.min(this.interval * 2, 300000); }
    };
    this.timer = setInterval(() => {
      // jitter ±20% agar tidak serentak
      if (Math.random() < 0.2) return;
      tick();
    }, this.interval);
    document.addEventListener('visibilitychange', this._vis = () => {
      if (!document.hidden) tick(); // kembali ke tab: langsung cek
    });
  },
  stop() {
    this.aktif = false; this.interval = 45000;
    if (this.timer) clearInterval(this.timer);
    if (this._vis) document.removeEventListener('visibilitychange', this._vis);
  },
};

/* Esc util untuk atribut aman (textContent dipakai di mana-mana; ini untuk href). */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
