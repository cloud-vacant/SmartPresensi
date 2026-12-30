/* views_akun.js — Login Google, akun, notifikasi & kanal, kotak masuk, club saya, jadwal saya, kehadiran. */
'use strict';

const VA = {};

/* ── Login (Google Identity Services) ── */
VA.login = async function (v) {
  v.innerHTML = `
    <div class="login-hero">
      <div class="big" aria-hidden="true">🎾</div>
      <h1>Masuk ke Portal Tenis</h1>
      <p>Gunakan akun Google Anda. Tidak perlu password baru.</p>
    </div>
    <div id="tombolGoogle"></div>
    <div class="banner warn" id="popupHint" hidden>Pop-up terblokir? Buka halaman ini di <b>Chrome</b> atau <b>Safari</b> (bukan browser dalam aplikasi).</div>
    <p class="note">Dengan masuk, Anda menyetujui penggunaan data sesuai kebijakan privasi. Email dan nomor HP Anda tidak pernah tampil ke publik.</p>`;

  // config: client_id dari backend (tidak ada di repo — AK-3)
  if (!store.config) { store.config = await api('config.ambil'); }
  if (!window.google || !google.accounts || !google.accounts.id) {
    v.innerHTML += `<div class="banner warn">Gagal memuat Google Sign-In. Periksa koneksi lalu muat ulang.</div>`;
    return;
  }
  google.accounts.id.initialize({
    client_id: store.config.client_id,
    callback: async (resp) => {
      try {
        const d = await api('auth.login', { id_token: resp.credential });
        store.setUser(d.user, d.token_sesi);
        toast(d.baru ? 'Akun dibuat. Selamat datang!' : 'Masuk berhasil');
        location.hash = d.baru ? '#/akun' : '#/beranda';
      } catch (e) { toast(e.message, 'err'); }
    },
    ux_mode: 'popup',
  });
  google.accounts.id.renderButton(document.getElementById('tombolGoogle'), {
    theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'id',
  });
  // Deteksi kemungkinan pop-up terblokir (browser dalam aplikasi) — R3
  if (/FBAN|FBAV|Instagram|Line|Musical/.test(navigator.userAgent)) document.getElementById('popupHint').hidden = false;
};

/* ── Akun: profil + peran ── */
VA.akun = async function (v) {
  const u = store.sesi.user;
  const p = store.peran();
  v.innerHTML = `
    <div class="h-page">Akun Saya</div>
    <div class="list-item" style="border:none;padding-left:0">
      ${avaItem(u.nama_panggung[0], u.foto_url)}
      <span class="li-body"><b>${esc(u.nama_panggung)}</b><span>${esc(u.email.replace(/(.{2}).+(@.+)/, '$1•••$2'))}</span>
      <span style="margin-top:4px">
        ${p.pemain ? '<span class="badge go" style="margin:0 4px 0 0">PEMAIN</span>' : ''}
        ${p.pemilik ? '<span class="badge" style="background:var(--blue-tint);color:#1E3A8A;margin:0 4px 0 0">PEMILIK CLUB</span>' : ''}
        ${p.wasit ? '<span class="badge de">WASIT</span>' : ''}
        ${!p.pemain && !p.pemilik && !p.wasit ? '<span class="badge tr">PERAN MENUNGGU PERSETUJUAN</span>' : ''}
      </span></span>
    </div>
    <div class="sec">
      <a class="list-item" href="#/akun/profil"><span class="li-body"><b>Data Profil</b><span>Nama panggung, foto, data diri</span></span></a>
      <a class="list-item" href="#/akun/notifikasi"><span class="li-body"><b>Notifikasi & Kanal</b><span>Persetujuan email/Telegram</span></span></a>
      <a class="list-item" href="#/akun/inbox"><span class="li-body"><b>Kotak Masuk</b><span>${u.inbox_belum_baca || 0} belum dibaca</span></span></a>
      <a class="list-item" href="#/akun/club"><span class="li-body"><b>Club Saya</b><span>${esc(u.club ? u.club.nama : 'belum bergabung')}</span></span></a>
      ${p.pemain ? `<a class="list-item" href="#/pemain/jadwal-saya"><span class="li-body"><b>Jadwal Saya</b><span>Pertandingan & konfirmasi kehadiran</span></span></a>` : ''}
      <div class="list-item" style="cursor:pointer" id="btnKeluar"><span class="li-body"><b style="color:#B91C1C">Keluar</b></span></div>
    </div>`;
  document.getElementById('btnKeluar').addEventListener('click', async () => {
    try { await api('auth.logout', {}, store.getToken()); } catch (e) {}
    store.clearSesi();
    location.hash = '#/beranda';
    renderShell();
    toast('Anda telah keluar');
  });
};

/* ── Profil: edit ── */
VA.profil = async function (v) {
  const u = store.sesi.user;
  v.innerHTML = `<div class="h-page">Data Profil</div>
    <form id="fProfil">
    ${fieldInput('Nama panggung (tampil publik)', 'nama_panggung', 'text', u.nama_panggung)}
    ${fieldSelect('Jenis kelamin', 'jenis_kelamin', [{ v: '', t: '— pilih —' }, { v: 'L', t: 'Laki-laki' }, { v: 'P', t: 'Perempuan' }], u.jenis_kelamin || '')}
    ${fieldInput('Tanggal lahir (privat, untuk kelompok umur)', 'tanggal_lahir', 'date', u.tanggal_lahir || '')}
    ${fieldSelect('Tangan dominan', 'tangan_dominan', [{ v: '', t: '— pilih —' }, { v: 'kanan', t: 'Kanan' }, { v: 'kiri', t: 'Kiri' }], u.tangan_dominan || '')}
    ${fieldInput('Kota', 'kota', 'text', u.kota || '')}
    ${fieldInput('Nomor HP (privat, format 62…)', 'no_hp', 'tel', u.no_hp || '')}
    ${fieldSelect('Zona waktu', 'zona_waktu', [{ v: 'Asia/Jakarta', t: 'WIB (Jakarta)' }, { v: 'Asia/Makassar', t: 'WITA (Makassar)' }, { v: 'Asia/Jayapura', t: 'WIT (Jayapura)' }], u.zona_waktu)}
    <button class="btn btn-p btn-block" type="submit">Simpan Profil</button>
    </form>
    <p class="note">Email & nomor HP hanya terlihat oleh Anda dan admin. Profil publik hanya menampilkan nama panggung, kota, dan riwayat.</p>`;
  const form = document.getElementById('fProfil');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = bacaForm(form);
    try {
      const d = await api('profil.simpan', data, store.getToken());
      store.setUser(d.user);
      store.setZona(d.user.zona_waktu);
      toast('Profil tersimpan');
      location.hash = '#/akun';
    } catch (err) {
      tampilkanErrorForm(form, err.detail);
      if (!err.detail || !err.detail.length) toast(err.message, 'err');
    }
  });
};

/* ── Notifikasi & kanal (opt-in — UU PDP) ── */
VA.notif = async function (v) {
  const u = store.sesi.user;
  v.innerHTML = `<div class="h-page">Notifikasi & Kanal</div>
    <div class="banner info">Semua kanal nonaktif sampai Anda mengaktifkannya sendiri. Anda dapat menarik persetujuan kapan pun — notifikasi berhenti seketika.</div>
    <div class="tog"><span>Email<small>Pengingat, perubahan jadwal, hasil</small></span><button class="sw ${u.optin.email ? 'on' : ''}" id="tgEmail" role="switch" aria-checked="${u.optin.email}"></button></div>
    <div class="tog"><span>Telegram<small>Kanal utama pesan massal (bebas kuota)</small></span><button class="sw ${u.optin.telegram ? 'on' : ''}" id="tgTg" role="switch" aria-checked="${u.optin.telegram}"></button></div>
    <div id="tgBox"></div>`;
  const box = document.getElementById('tgBox');

  async function renderTautan() {
    if (u.telegram_tertaut) {
      box.innerHTML = `<div class="banner ok">✓ Akun Telegram terhubung.</div>`;
      return;
    }
    box.innerHTML = `<div class="sec-h" style="margin-top:12px"><h2>Tautkan Telegram</h2></div>
      <button class="btn btn-s btn-block" id="btnTaut">Minta kode tautan (6 digit)</button><div id="kodeBox"></div>`;
    document.getElementById('btnTaut').addEventListener('click', async () => {
      try {
        const d = await api('telegram.mulaiTautan', {}, store.getToken());
        document.getElementById('kodeBox').innerHTML = `
          <div class="banner ok">Kode Anda: <b style="font-size:16px" class="num">${esc(d.kode)}</b> (berlaku ${d.kedaluwarsa_menit} menit)</div>
          <a class="btn btn-p btn-block" href="${esc(d.tautan_bot)}" target="_blank" rel="noopener">Buka Bot Telegram & Tekan Start</a>
          <p class="note">Setelah menekan Start di Telegram, status tautan di halaman ini otomatis menjadi terhubung.</p>`;
      } catch (e) { toast(e.message, 'err'); }
    });
  }
  await renderTautan();

  const toggle = async (kanal, btn) => {
    const on = !btn.classList.contains('on');
    try {
      const d = await api('profil.notif', { ['optin_' + kanal]: on }, store.getToken());
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-checked', on);
      u.optin = { email: d.optin_email, telegram: d.optin_telegram };
      toast(on ? 'Kanal diaktifkan' : 'Kanal dimatikan');
      if (d.catatan) toast(d.catatan);
    } catch (e) { toast(e.message, 'err'); }
  };
  document.getElementById('tgEmail').addEventListener('click', e => toggle('email', e.currentTarget));
  document.getElementById('tgTg').addEventListener('click', e => toggle('telegram', e.currentTarget));
};

/* ── Kotak masuk ── */
VA.inbox = async function (v) {
  v.innerHTML = `<div class="h-page">Kotak Masuk</div><div id="ibList">${skeleton(3)}</div>`;
  const d = await api('inbox.list', {}, store.getToken());
  document.getElementById('ibList').innerHTML = d.items.length ? d.items.map(i => `
    <a class="match-card" href="${esc(i.tautan || '#')}" style="display:block;text-decoration:none;color:inherit">
      <div class="match-meta"><span class="jam">${store.fmtJam(i.dibuat_pada)}</span>${i.dibaca ? '' : '<span class="badge go">BARU</span>'}</div>
      <div style="font-weight:700;font-size:13.5px;margin-top:6px">${esc(i.judul || i.isi.split('\n')[0])}</div>
      <div class="match-note" style="white-space:pre-line">${esc(i.isi.slice(0, 160))}</div>
    </a>`).join('') : emptyState('Kotak masuk kosong');
  await api('inbox.tandaiBaca', {}, store.getToken()).catch(() => {});
  const u = store.sesi.user; u.inbox_belum_baca = 0;
};

/* ── Club saya (pemain) ── */
VA.clubSaya = async function (v) {
  const u = store.sesi.user;
  v.innerHTML = `<div class="h-page">Club Saya</div><div id="clSaya">${skeleton(2)}</div>`;
  const box = document.getElementById('clSaya');
  if (u.club) {
    box.innerHTML = `<div class="banner ok">Anda anggota <b>${esc(u.club.nama)}</b></div>
      <a class="btn btn-s btn-block" href="#/club/${esc(u.club.club_id)}">Lihat profil club</a>
      <div class="btn-row"><button class="btn btn-d" id="btnKeluarClub">Keluar dari club</button></div>`;
    document.getElementById('btnKeluarClub').addEventListener('click', async () => {
      if (!confirm('Yakin keluar dari club?')) return;
      try {
        await api('members.keluar', { club_id: u.club.club_id }, store.getToken());
        const s = await api('auth.sesi', { token: store.getToken() });
        store.setUser(s.user);
        toast('Anda keluar dari club');
        VA.clubSaya(v);
      } catch (e) { toast(e.message, 'err'); }
    });
    return;
  }
  // Daftar club terverifikasi untuk diajukan
  const d = await api('club.list', { per_halaman: 100 });
  box.innerHTML = `<p class="note">Anda belum menjadi anggota club. Ajukan bergabung ke club terverifikasi di bawah — pemilik club akan menyetujui.</p>` +
    d.items.map(c => `
      <div class="list-item">${avaItem(c.nama[0], c.logo_url)}
        <span class="li-body"><b>${esc(c.nama)}</b><span>${esc(c.kota || '-')} · ${c.jumlah_anggota} pemain</span></span>
        <button class="btn btn-s btn-sm" data-club="${esc(c.club_id)}">Gabung</button></div>`).join('');
  box.querySelectorAll('button[data-club]').forEach(b => b.addEventListener('click', async () => {
    try {
      await api('members.ajukan', { club_id: b.dataset.club }, store.getToken());
      b.textContent = 'Menunggu ✓'; b.disabled = true;
      toast('Permintaan dikirim ke pemilik club');
    } catch (e) { toast(e.message, 'err'); }
  }));
};

/* ── Jadwal saya + kehadiran ── */
VA.jadwalSaya = async function (v) {
  const ev = await api('event.list');
  const berjalan = ev.items.find(e => e.status === 'berjalan') || ev.items.find(e => e.status === 'akan_datang');
  if (!berjalan) { v.innerHTML = `<div class="h-page">Jadwal Saya</div>` + emptyState('Belum ada event aktif'); return; }
  v.innerHTML = `<div class="h-page">Jadwal Saya<small>${esc(berjalan.nama)}</small></div><div id="jsList">${skeleton(3)}</div>`;
  const d = await api('jadwal.saya', { event_id: berjalan.event_id }, store.getToken());
  const box = document.getElementById('jsList');
  if (!d.items.length) { box.innerHTML = emptyState('Anda belum punya pertandingan di event ini'); return; }
  box.innerHTML = d.items.map(m => `
    <div class="match-card">
      <div class="match-meta"><span class="jam num">${store.fmtJamPendek(m.mulai)}</span><span>${esc(m.lapangan || '—')}</span>
        <span>${esc(m.kategori)} · ${esc(m.babak)}</span>${badgeStatus(m.status)}</div>
      <div class="match-rows">
        <div class="match-row"><b>vs ${esc(m.lawan.map(l => l.nama).join(' / '))}</b>
          <span class="sc num">${esc(m.skor_ringkas || '')}</span></div>
      </div>
      ${m.status === 'terjadwal' ? `
        <div class="btn-row" data-match="${esc(m.match_id)}">
          ${['hadir', 'belum_pasti', 'tidak_hadir'].map(s => `
            <button class="btn btn-sm ${m.kehadiran_saya === s ? 'btn-g' : 'btn-s'}" data-st="${s}">
              ${s === 'hadir' ? 'Hadir' : s === 'belum_pasti' ? 'Belum pasti' : 'Tidak hadir'}</button>`).join('')}
        </div>` : ''}
    </div>`).join('');
  box.querySelectorAll('.btn-row[data-match] button').forEach(b => b.addEventListener('click', async () => {
    const matchId = b.closest('.btn-row').dataset.match;
    try {
      await api('kehadiran.simpan', { match_id: matchId, status: b.dataset.st }, store.getToken());
      b.closest('.btn-row').querySelectorAll('button').forEach(x => x.className = 'btn btn-sm btn-s');
      b.className = 'btn btn-sm btn-g';
      toast('Kehadiran tersimpan: ' + b.textContent);
    } catch (e) { toast(e.message, 'err'); }
  }));
  store.poll.mulai(berjalan.event_id, () => VA.jadwalSaya(v));
};

/* ── Pengajuan peran ── */
VA.ajukanPeran = async function (v) {
  const u = store.sesi.user;
  v.innerHTML = `<div class="h-page">Ajukan Peran</div>
    <p class="note">Peran <b>Pemain</b> sudah aktif otomatis. Peran lain menunggu persetujuan admin.</p>
    <div class="list-item"><span class="li-body"><b>Pemilik Club</b><span>Mengelola club & mendaftarkan peserta</span></span>
      <button class="btn btn-s btn-sm" id="ajPemilik" ${u.peran.pemilik !== 'menunggu' && u.peran.pemilik !== 'disetujui' ? '' : 'disabled'}>
      ${u.peran.pemilik === 'menunggu' ? 'Menunggu ✓' : u.peran.pemilik === 'disetujui' ? 'Disetujui ✓' : 'Ajukan'}</button></div>
    <div class="list-item"><span class="li-body"><b>Wasit</b><span>Input skor pertandingan di lapangan</span></span>
      <button class="btn btn-s btn-sm" id="ajWasit" ${u.peran.wasit !== 'menunggu' && u.peran.wasit !== 'disetujui' ? '' : 'disabled'}>
      ${u.peran.wasit === 'menunggu' ? 'Menunggu ✓' : u.peran.wasit === 'disetujui' ? 'Disetujui ✓' : 'Ajukan'}</button></div>`;
  const ajukan = async (peran, btn) => {
    try { await api('role.ajukan', { peran }, store.getToken()); btn.textContent = 'Menunggu ✓'; btn.disabled = true; toast('Pengajuan terkirim'); }
    catch (e) { toast(e.message, 'err'); }
  };
  document.getElementById('ajPemilik').addEventListener('click', e => ajukan('pemilik', e.currentTarget));
  document.getElementById('ajWasit').addEventListener('click', e => ajukan('wasit', e.currentTarget));
};
