/* app.js — Router hash + shell responsif untuk publik dan workspace tiap role. */
'use strict';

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

const IKON = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8a3 3 0 0 1-2 2.83M20 21v-2a4 4 0 0 0-3-3.87"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8 10h8M8 14h8M8 18h5"/>',
  chart: '<path d="M4 19V5M4 19h17M8 15l4-4 3 2 5-7"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1L11 7.3h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2z"/>',
  inbox: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 13h5l2 3h4l2-3h5"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2"/>',
  log: '<path d="M4 5h16M4 12h16M4 19h16M8 5v.01M8 12v.01M8 19v.01"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  tennis: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6c4.2 1.1 7.7 4.6 8.8 8.8M18.4 5.6c-1.1 4.2-4.6 7.7-8.8 8.8"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  medal: '<circle cx="12" cy="8" r="5"/><path d="m8.5 12-1 9 4.5-2 4.5 2-1-9"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
};
function svgIcon(name, size = 18) {
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKON[name] || IKON.tennis}</svg>`;
}

const MENU = {
  admin: {
    title: 'Tournament office', label: 'ADMINISTRATOR',
    links: [
      ['#/admin', 'Overview', 'home'], ['#/admin/verifikasi', 'Verifikasi', 'shield'],
      ['#/admin/event', 'Event & kategori', 'trophy'], ['#/admin/pendaftaran', 'Pendaftaran', 'users'],
      ['#/admin/jadwal', 'Jadwal & lapangan', 'calendar'], ['#/admin/hasil', 'Hasil pertandingan', 'chart'],
      ['#/admin/notifikasi', 'Notifikasi', 'bell'], ['#/admin/log', 'Audit log', 'log'],
      ['#/admin/backup', 'Backup data', 'archive'],
    ],
  },
  wasit: {
    title: 'Match official', label: 'REFEREE WORKSPACE',
    links: [['#/wasit/tugas', 'Tugas pertandingan', 'clipboard'], ['#/beranda', 'Portal publik', 'home']],
  },
  pemain: {
    title: 'Player lounge', label: 'PLAYER WORKSPACE',
    links: [
      ['#/akun', 'Ringkasan akun', 'user'], ['#/pemain/jadwal-saya', 'Jadwal saya', 'calendar'],
      ['#/akun/inbox', 'Kotak masuk', 'inbox'], ['#/akun/profil', 'Profil pemain', 'user'],
      ['#/akun/club', 'Club saya', 'building'], ['#/akun/notifikasi', 'Preferensi notifikasi', 'bell'],
      ['#/akun/peran', 'Akses & peran', 'shield'],
    ],
  },
};

function areaAktif(jalur, peran) {
  if (jalur.startsWith('/admin')) return 'admin';
  if (jalur.startsWith('/wasit')) return 'wasit';
  if (jalur === '/pemain/jadwal-saya') return 'pemain';
  if (jalur.startsWith('/akun')) return 'pemain';
  return 'publik';
}
function linkAktif(href, hash) {
  const target = href.replace(/^#/, '');
  if (target === '/admin') return hash === '#/admin';
  return hash === href || (target !== '/beranda' && hash.startsWith(href + '/'));
}

function renderShell() {
  const p = store.peran();
  const u = store.sesi && store.sesi.user;
  const hash = location.hash || '#/beranda';
  const jalur = hash.replace(/^#/, '') || '/beranda';
  const area = areaAktif(jalur, p);
  const workspace = area !== 'publik' && jalur !== '/login';
  const app = document.getElementById('app');
  app.classList.toggle('workspace-mode', workspace);
  app.dataset.area = area;

  const nav = [
    ['#/beranda', 'Beranda'], ['#/event', 'Turnamen'], ['#/club', 'Club'], ['#/pemain', 'Pemain'],
  ];
  document.getElementById('navDesktop').innerHTML = nav.map(([h, t]) =>
    `<a href="${h}" class="${linkAktif(h, hash) ? 'on' : ''}">${t}</a>`).join('');

  const act = document.getElementById('appbarActions');
  if (u) {
    const nama = esc((u.nama_panggung || 'Akun').split(' ')[0]);
    const unread = Number(u.inbox_belum_baca || 0);
    act.innerHTML = `<a class="user-pill" href="#/akun" aria-label="Buka akun"><span class="user-avatar">${esc((u.nama_panggung || 'A').charAt(0).toUpperCase())}</span><span class="user-pill-name">${nama}</span>${unread ? `<span class="user-unread">${unread}</span>` : ''}</a>`;
  } else {
    act.innerHTML = `<a class="btn btn-p btn-sm" href="#/login">Masuk <span aria-hidden="true">↗</span></a>`;
  }

  const sidebar = document.getElementById('roleSidebar');
  if (workspace && MENU[area]) {
    const m = MENU[area];
    sidebar.hidden = false;
    sidebar.innerHTML = `
      <div class="sidebar-heading"><span class="sidebar-kicker">${m.label}</span><strong>${m.title}</strong></div>
      <nav class="sidebar-nav" aria-label="Menu ${m.title}">
        ${m.links.map(([h, t, ic]) => `<a href="${h}" class="sidebar-link ${linkAktif(h, hash) ? 'on' : ''}">${svgIcon(ic, 17)}<span>${t}</span>${linkAktif(h, hash) ? '<i></i>' : ''}</a>`).join('')}
      </nav>
      <div class="sidebar-bottom"><div class="sidebar-help">${svgIcon('tennis', 18)}<span><b>Stay in the game</b><small>Portal Tenis · ${new Date().getFullYear()}</small></span></div><a href="#/beranda" class="sidebar-public">Kembali ke portal publik ${svgIcon('arrow', 15)}</a></div>`;
  } else {
    sidebar.hidden = true;
    sidebar.innerHTML = '';
  }

  const tab = area === 'admin'
    ? [['#/admin', 'home', 'Home'], ['#/admin/verifikasi', 'shield', 'Review'], ['#/admin/event', 'trophy', 'Event'], ['#/admin/jadwal', 'calendar', 'Jadwal']]
    : area === 'wasit'
      ? [['#/wasit/tugas', 'clipboard', 'Tugas'], ['#/beranda', 'home', 'Portal'], ['#/akun', 'user', 'Akun']]
      : area === 'pemain'
        ? [['#/akun', 'user', 'Akun'], ['#/pemain/jadwal-saya', 'calendar', 'Jadwal'], ['#/akun/inbox', 'inbox', 'Inbox'], ['#/event', 'trophy', 'Event']]
        : [['#/beranda', 'home', 'Beranda'], ['#/event', 'trophy', 'Event'], ['#/club', 'building', 'Club'], [u ? '#/akun' : '#/login', 'user', u ? 'Akun' : 'Masuk']];
  document.getElementById('tabbar').innerHTML = tab.map(([h, ic, t]) =>
    `<a href="${h}" class="${linkAktif(h, hash) ? 'on' : ''}">${svgIcon(ic, 19)}<span>${t}</span></a>`).join('');
}

async function render() {
  store.poll.stop();
  const hash = location.hash || '#/beranda';
  const jalur = hash.replace(/^#/, '') || '/beranda';
  const cocok = RUTE.find(r => r.p.test(jalur));
  renderShell();
  const view = document.getElementById('view');

  if (!cocok) { view.innerHTML = emptyState('Halaman tidak ditemukan', 'Ke beranda', '#/beranda'); return; }
  if (cocok.peran && cocok.peran !== 'login' && !store.peran()[cocok.peran]) {
    view.innerHTML = emptyState('Halaman ini memerlukan peran ' + cocok.peran + '.', 'Masuk / periksa akun', '#/akun');
    return;
  }
  if (cocok.peran === 'login' && !store.getToken()) {
    location.hash = '#/login';
    return;
  }

  const params = jalur.match(cocok.p).slice(1);
  document.title = (cocok.judul ? cocok.judul + ' · ' : '') + 'Portal Tenis';
  try {
    await cocok.v(view, params);
  } catch (e) {
    view.innerHTML = emptyState(e.message || 'Terjadi kesalahan', 'Coba lagi', hash);
  }
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

(async function init() {
  try { store.config = await api('config.ambil'); } catch (e) { /* halaman publik tetap bisa dibuka */ }
  const token = store.getToken();
  if (token) {
    try {
      const s = await api('auth.sesi', { token });
      store.setUser(s.user);
    } catch (e) { store.clearSesi(); }
  }
  window.addEventListener('hashchange', render);
  render();
})();
