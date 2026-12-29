/* app.js — Router hash + kerangka (appbar, tabbar sesuai peran) + bootstrap. */
'use strict';

/* ── Tabel rute: pola → view ── */
const RUTE = [
  { p: /^\/beranda$/, v: VP.beranda, judul: 'Beranda' },
  { p: /^\/event$/, v: VP.event, judul: 'Event' },
  { p: /^\/event\/([^/]+)$/, v: VP.eventDetail },
  { p: /^\/event\/([^/]+)\/jadwal$/, v: VP.jadwal },
  { p: /^\/event\/([^/]+)\/hasil$/, v: VP.hasil },
  { p: /^\/kategori\/([^/]+)\/bagan$/, v: VP.bagan },
  { p: /^\/kategori\/([^/]+)\/klasemen$/, v: VP.klasemen },
  { p: /^\/match\/([^/]+)$/, v: VP.matchDetail },
  { p: /^\/club$/, v: VP.club },
  { p: /^\/club\/([^/]+)$/, v: VP.club },
  { p: /^\/pemain$/, v: VP.pemain },
  { p: /^\/pemain\/([^/]+)$/, v: VP.pemain },
  { p: /^\/pemain\/jadwal-saya$/, v: VA.jadwalSaya, peran: 'pemain' },
  { p: /^\/login$/, v: VA.login },
  { p: /^\/akun$/, v: VA.akun, peran: 'login' },
  { p: /^\/akun\/profil$/, v: VA.profil, peran: 'login' },
  { p: /^\/akun\/notifikasi$/, v: VA.notif, peran: 'login' },
  { p: /^\/akun\/inbox$/, v: VA.inbox, peran: 'login' },
  { p: /^\/akun\/club$/, v: VA.clubSaya, peran: 'login' },
  { p: /^\/akun\/peran$/, v: VA.ajukanPeran, peran: 'login' },
  { p: /^\/wasit\/tugas$/, v: VW.tugas, peran: 'wasit' },
  { p: /^\/wasit\/skor\/([^/]+)$/, v: VW.skor, peran: 'wasit' },
  { p: /^\/admin$/, v: VAD.dashboard, peran: 'admin' },
  { p: /^\/admin\/verifikasi$/, v: VAD.verifikasi, peran: 'admin' },
  { p: /^\/admin\/event$/, v: VAD.event, peran: 'admin' },
  { p: /^\/admin\/event\/baru$/, v: VAD.eventForm, peran: 'admin' },
  { p: /^\/admin\/event\/([^/]+)$/, v: VAD.eventForm, peran: 'admin' },
  { p: /^\/admin\/event\/([^/]+)\/kategori$/, v: VAD.kategoriForm, peran: 'admin' },
  { p: /^\/admin\/pendaftaran$/, v: VAD.pendaftaran, peran: 'admin' },
  { p: /^\/admin\/jadwal$/, v: VAD.jadwal, peran: 'admin' },
  { p: /^\/admin\/hasil$/, v: VAD.hasil, peran: 'admin' },
  { p: /^\/admin\/notifikasi$/, v: VAD.notifikasi, peran: 'admin' },
  { p: /^\/admin\/log$/, v: VAD.log, peran: 'admin' },
  { p: /^\/admin\/backup$/, v: VAD.backup, peran: 'admin' },
];

/* ── Render appbar & tabbar sesuai peran ── */
function renderShell() {
  const p = store.peran();
  const u = store.sesi && store.sesi.user;

  // Navigasi desktop
  const nav = [
    ['#/beranda', 'Beranda'], ['#/event', 'Event'], ['#/club', 'Club'], ['#/pemain', 'Pemain'],
  ];
  if (p.pemain) nav.push(['#/pemain/jadwal-saya', 'Jadwal Saya']);
  if (p.wasit) nav.push(['#/wasit/tugas', 'Tugas Wasit']);
  if (p.admin) nav.push(['#/admin', 'Admin']);
  const hash = location.hash || '#/beranda';
  document.getElementById('navDesktop').innerHTML = nav.map(([h, t]) =>
    `<a href="${h}" class="${hash.startsWith(h) && (h !== '#/admin' || hash.startsWith('#/admin')) && hash.split('/').slice(0, 2).join('/') === h.replace('#', '').split('/').slice(0, 2).join('/') ? 'on' : ''}">${t}</a>`).join('');

  // Aksi kanan
  const act = document.getElementById('appbarActions');
  if (u) {
    const jml = u.inbox_belum_baca ? `<span class="badge go" style="margin-left:6px">${u.inbox_belum_baca}</span>` : '';
    act.innerHTML = `<a class="btn btn-s btn-sm" href="#/akun">${esc(u.nama_panggung.split(' ')[0])}${jml}</a>`;
  } else {
    act.innerHTML = `<a class="btn btn-p btn-sm" href="#/login">Masuk</a>`;
  }

  // Tab bar ponsel
  const tab = [
    ['#/beranda', '🏠', 'Beranda'], ['#/event', '📅', 'Event'], ['#/club', '🤝', 'Club'],
  ];
  tab.push(u ? (p.admin ? ['#/admin', '⚙️', 'Admin'] : p.wasit ? ['#/wasit/tugas', '🎾', 'Tugas'] : ['#/pemain/jadwal-saya', '🎾', 'Saya']) : ['#/login', '👤', 'Masuk']);
  document.getElementById('tabbar').innerHTML = tab.map(([h, ic, t]) =>
    `<a href="${h}" class="${hash === h || (h === '#/beranda' && hash === '') ? 'on' : ''}"><span class="tab-ic" aria-hidden="true">${ic}</span>${t}</a>`).join('');
}

/* ── Router ── */
async function render() {
  store.poll.stop();
  const hash = location.hash || '#/beranda';
  const jalur = hash.replace(/^#/, '') || '/beranda';
  const cocok = RUTE.find(r => r.p.test(jalur));

  renderShell();
  const view = document.getElementById('view');

  if (!cocok) { view.innerHTML = emptyState('Halaman tidak ditemukan', 'Ke beranda', '#/beranda'); return; }

  // Guard peran (frontend saja — backend tetap memeriksa setiap permintaan)
  if (cocok.peran && cocok.peran !== 'login' && !store.peran()[cocok.peran]) {
    view.innerHTML = emptyState('Halaman ini memerlukan peran ' + cocok.peran + '.', 'Masuk / periksa akun', '#/akun');
    return;
  }
  if (cocok.peran === 'login' && !store.getToken()) {
    location.hash = '#/login';
    return;
  }

  const params = jalur.match(cocok.p).slice(1);
  document.title = (cocok.judul ? cocok.judul + ' · ' : '') + 'Portal Tenis Lapangan';
  try {
    await cocok.v(view, params);
  } catch (e) {
    view.innerHTML = emptyState(e.message || 'Terjadi kesalahan', 'Coba lagi', hash);
  }
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

/* ── Bootstrap ── */
(async function init() {
  // Muat config + pulihkan sesi bila ada token tersimpan
  try {
    store.config = await api('config.ambil');
  } catch (e) { /* config gagal: login tetap dicoba, halaman publik jalan */ }

  const token = store.getToken();
  if (token) {
    try {
      const s = await api('auth.sesi', { token });
      store.setUser(s.user);
    } catch (e) { store.clearSesi(); } // sesi kedaluwarsa
  }
  window.addEventListener('hashchange', render);
  render();
})();
