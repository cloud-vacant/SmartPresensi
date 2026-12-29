/* views_admin.js — Halaman admin: dashboard, verifikasi, event/kategori, entry, drawing, jadwal+bentrok, wasit, hasil, notifikasi, log, backup. */
'use strict';

const VAD = {};

/* Helper: event aktif (berjalan/akan datang) untuk menu admin. */
async function eventAktifAdmin() {
  const d = await api('event.list');
  return d.items.find(e => e.status === 'berjalan') || d.items.find(e => e.status === 'akan_datang') || d.items[0];
}

/* ── Dashboard ── */
VAD.dashboard = async function (v) {
  v.innerHTML = `<div class="page-intro"><div><span class="eyebrow">TOURNAMENT OFFICE</span><div class="h-page">Ringkasan operasional<small>Kelola turnamen, peserta, jadwal, dan aktivitas lapangan dari satu tempat.</small></div></div></div>` + skeleton(3);
  const [users, clubs, entries] = await Promise.all([
    api('admin.user.list', { status_peran: 'pemilik', per_halaman: 1 }),
    api('admin.club.list', { status: 'menunggu', per_halaman: 1 }),
    api('admin.entry.list', { status: 'menunggu', per_halaman: 1 }),
  ]);
  const ev = await eventAktifAdmin();
  v.innerHTML = `
    <div class="page-intro"><div><span class="eyebrow">TOURNAMENT OFFICE</span><div class="h-page">Ringkasan operasional<small>${ev ? esc(ev.nama) : 'Belum ada event aktif'} · Pusat kendali penyelenggaraan turnamen.</small></div></div><a class="btn btn-p" href="#/admin/event/baru">${svgIcon('plus', 16)} Buat event</a></div>
    <div class="stats-grid bento-stats">
      <div class="stat-card"><span class="stat-label">Pengajuan pemilik</span><strong>${Number(users.total || 0).toLocaleString('id-ID')}</strong><span class="stat-icon">${svgIcon('users', 21)}</span></div>
      <div class="stat-card"><span class="stat-label">Club menunggu</span><strong>${Number(clubs.total || 0).toLocaleString('id-ID')}</strong><span class="stat-icon">${svgIcon('building', 21)}</span></div>
      <div class="stat-card accent"><span class="stat-label">Pendaftaran menunggu</span><strong>${Number(entries.total || 0).toLocaleString('id-ID')}</strong><span class="stat-icon">${svgIcon('clipboard', 21)}</span></div>
    </div>
    <div class="sec bento-section"><div class="sec-h"><h2>Quick actions</h2><span class="note">Akses cepat operasional</span></div>
      <div class="admin-quick-grid bento-actions">
        <a class="quick-link" href="#/admin/event"><span class="quick-icon">${svgIcon('trophy', 20)}</span><span><b>Event & kategori</b><small>Buat event, kategori, lapangan, dan slot.</small></span></a>
        <a class="quick-link" href="#/admin/pendaftaran"><span class="quick-icon">${svgIcon('users', 20)}</span><span><b>Pendaftaran & drawing</b><small>Validasi entry dan jalankan drawing.</small></span></a>
        <a class="quick-link" href="#/admin/jadwal"><span class="quick-icon">${svgIcon('calendar', 20)}</span><span><b>Jadwal pertandingan</b><small>Susun jadwal, lapangan, dan publikasi.</small></span></a>
        <a class="quick-link" href="#/admin/hasil"><span class="quick-icon">${svgIcon('chart', 20)}</span><span><b>Hasil & koreksi</b><small>Pantau skor dan status pertandingan.</small></span></a>
        <a class="quick-link" href="#/admin/verifikasi"><span class="quick-icon">${svgIcon('shield', 20)}</span><span><b>Verifikasi akun</b><small>Persetujuan pemilik club dan wasit.</small></span></a>
        <a class="quick-link" href="#/admin/notifikasi"><span class="quick-icon">${svgIcon('bell', 20)}</span><span><b>Notifikasi</b><small>Log pengiriman dan pesan uji.</small></span></a>
      </div>
    </div>
    <div class="sec"><div class="sec-h"><h2>Aktivitas & sistem</h2></div>
      <div class="admin-quick-grid">
        <a class="quick-link" href="#/admin/log"><span class="quick-icon">${svgIcon('log', 20)}</span><span><b>Audit log</b><small>Jejak perubahan pada platform.</small></span></a>
        <a class="quick-link" href="#/admin/backup"><span class="quick-icon">${svgIcon('archive', 20)}</span><span><b>Backup data</b><small>Ekspor manual dan status backup.</small></span></a>
      </div>
    </div>`;
};

/* ── Verifikasi (user & club) ── */
VAD.verifikasi = async function (v) {
  v.innerHTML = `<div class="h-page">Verifikasi</div><div id="vTab" class="chips">
    <button class="chip on" data-t="peran">Peran</button><button class="chip" data-t="club">Club</button></div><div id="vBody">${skeleton(2)}</div>`;
  const box = document.getElementById('vBody');
  async function muat(tab) {
    if (tab === 'peran') {
      const [pemilik, wasit] = await Promise.all([
        api('admin.user.list', { status_peran: 'pemilik', per_halaman: 50 }),
        api('admin.user.list', { status_peran: 'wasit', per_halaman: 50 }),
      ]);
      const semua = pemilik.items.concat(wasit.items);
      box.innerHTML = !semua.length ? emptyState('Tidak ada pengajuan peran menunggu') : semua.map(u => `
        <div class="match-card"><div class="match-meta"><span class="jam">${esc(u.nama_panggung)}</span><span>${esc(u.email)}</span>
          <span class="badge tr">${u.peran.pemilik === 'menunggu' ? 'PEMILIK' : 'WASIT'}</span></div>
          <div class="btn-row">
            <button class="btn btn-g btn-sm" data-a="setujui" data-r="${u.peran.pemilik === 'menunggu' ? 'pemilik' : 'wasit'}" data-u="${u.user_id}">Setujui</button>
            <button class="btn btn-d btn-sm" data-a="tolak" data-r="${u.peran.pemilik === 'menunggu' ? 'pemilik' : 'wasit'}" data-u="${u.user_id}">Tolak</button>
          </div></div>`).join('');
    } else {
      const d = await api('admin.club.list', { status: 'menunggu', per_halaman: 50 });
      box.innerHTML = !d.items.length ? emptyState('Tidak ada club menunggu') : d.items.map(c => `
        <div class="match-card"><div class="match-meta"><span class="jam">${esc(c.nama)}</span><span>${esc(c.kota || '-')}</span>
          <span>Pemilik: ${esc(c.pemilik)}</span></div>
          <div class="btn-row">
            <button class="btn btn-g btn-sm" data-a="setujui" data-c="${c.club_id}">Setujui</button>
            <button class="btn btn-d btn-sm" data-a="tolak" data-c="${c.club_id}">Tolak</button>
          </div></div>`).join('');
    }
    box.querySelectorAll('button[data-a]').forEach(b => b.addEventListener('click', async () => {
      try {
        if (b.dataset.u) await api('admin.user.proses', { user_id: b.dataset.u, peran: b.dataset.r, aksi: b.dataset.a }, store.getToken());
        else await api('admin.club.verifikasi', { club_id: b.dataset.c, aksi: b.dataset.a, alasan: b.dataset.a === 'tolak' ? prompt('Alasan penolakan (opsional):') || '' : '' }, store.getToken());
        toast('Diproses');
        muat(tab);
      } catch (e) { toast(e.message, 'err'); }
    }));
  }
  let tab = 'peran';
  document.querySelectorAll('#vTab .chip').forEach(c => c.addEventListener('click', () => {
    tab = c.dataset.t;
    document.querySelectorAll('#vTab .chip').forEach(x => x.classList.remove('on'));
    c.classList.add('on');
    muat(tab);
  }));
  await muat(tab);
};

/* ── Event & kategori ── */
VAD.event = async function (v) {
  const d = await api('event.list');
  v.innerHTML = `<div class="h-page">Event & Kategori</div>
    ${d.items.map(e => `
      <a class="match-card" href="#/admin/event/${e.event_id}">
        <div class="match-meta"><span class="jam">${esc(e.nama)}</span><span>${e.jumlah_kategori} kategori</span>
          ${badgeStatus(e.status === 'akan_datang' ? 'terjadwal' : e.status === 'berjalan' ? 'berlangsung' : e.status === 'selesai' ? 'selesai' : 'dibatalkan')}</div>
        <div class="match-note">${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi)}</div>
      </a>`).join('')}
    <div class="sec"><button class="btn btn-p btn-block" id="btnEventBaru">+ Buat Event Baru</button></div>`;
  document.getElementById('btnEventBaru').addEventListener('click', () => { location.hash = '#/admin/event/baru'; });
};

VAD.eventForm = async function (v, p) {
  const baru = p[0] === 'baru';
  let e = { zona_waktu: 'Asia/Jakarta' };
  if (!baru) {
    const d = await api('event.detail', { event_id: p[0] });
    e = Object.assign({}, d.event);
  }
  v.innerHTML = `<div class="h-page">${baru ? 'Buat Event' : 'Ubah Event'}</div>
    <form id="fEvent">
    ${fieldInput('Nama event', 'nama', 'text', e.nama || '')}
    ${fieldInput('Lokasi', 'lokasi', 'text', e.lokasi || '')}
    ${fieldSelect('Zona waktu', 'zona_waktu', [{ v: 'Asia/Jakarta', t: 'WIB' }, { v: 'Asia/Makassar', t: 'WITA' }, { v: 'Asia/Jayapura', t: 'WIT' }], e.zona_waktu)}
    ${fieldInput('Pendaftaran dibuka (UTC)', 'mulai_pendaftaran', 'datetime-local', (e.mulai_pendaftaran || '').slice(0, 16))}
    ${fieldInput('Batas pendaftaran (UTC)', 'batas_pendaftaran', 'datetime-local', (e.batas_pendaftaran || '').slice(0, 16))}
    ${fieldInput('Event mulai (UTC)', 'mulai_event', 'datetime-local', (e.mulai_event || '').slice(0, 16))}
    ${fieldInput('Event selesai (UTC)', 'akhir_event', 'datetime-local', (e.akhir_event || '').slice(0, 16))}
    <button class="btn btn-p btn-block">Simpan Event</button>
    </form>
    <p class="note">Isi waktu dalam UTC (waktu dunia); tampilan publik otomatis dikonversi ke WIB/WITA/WIT.</p>`;
  const form = document.getElementById('fEvent');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = bacaForm(form);
    ['mulai_pendaftaran', 'batas_pendaftaran', 'mulai_event', 'akhir_event'].forEach(k => {
      if (data[k]) data[k] = new Date(data[k] + ':00Z').toISOString();
    });
    try {
      const payload = Object.assign({ event_id: baru ? undefined : p[0] }, data);
      const d = await api('admin.event.simpan', payload, store.getToken());
      toast('Event tersimpan');
      location.hash = '#/admin/event/' + d.event.event_id;
    } catch (err) { tampilkanErrorForm(form, err.detail); if (!err.detail || !err.detail.length) toast(err.message, 'err'); }
  });

  if (!baru) {
    // Kategori + lapangan milik event ini
    const det = await api('event.detail', { event_id: p[0] });
    v.insertAdjacentHTML('beforeend', `
      <div class="sec"><div class="sec-h"><h2>Kategori (${det.kategori.length})</h2></div>
      ${det.kategori.map(k => `<div class="list-item"><span class="li-body"><b>${esc(k.nama)}</b>
        <span>${esc(k.jenis)} · ${esc(k.format)} · ${k.terisi}/${k.kuota_peserta}</span></span></div>`).join('')}
      <button class="btn btn-s btn-block" id="btnKat">+ Kategori baru</button></div>
      <div class="sec"><div class="sec-h"><h2>Status event</h2></div>
      <div class="btn-row">
        <button class="btn btn-s" data-s="akan_datang">Terbitkan (akan datang)</button>
        <button class="btn btn-g" data-s="berjalan">Mulai event</button>
        <button class="btn btn-d" data-s="selesai">Selesai</button>
      </div></div>`);
    v.querySelectorAll('button[data-s]').forEach(b => b.addEventListener('click', async () => {
      try { await api('admin.event.ubahStatus', { event_id: p[0], status: b.dataset.s }, store.getToken()); toast('Status: ' + b.dataset.s); VAD.eventForm(v, p); }
      catch (e) { toast(e.message, 'err'); }
    }));
    document.getElementById('btnKat').addEventListener('click', () => { location.hash = `#/admin/event/${p[0]}/kategori`; });
  }
};

VAD.kategoriForm = async function (v, p) {
  const eventId = p[0];
  v.innerHTML = `<div class="h-page">Kategori Baru</div>
    <form id="fKat">
    ${fieldInput('Nama kategori (mis. Tunggal Putra U-16)', 'nama', 'text')}
    ${fieldSelect('Jenis', 'jenis', [{ v: 'tunggal', t: 'Tunggal' }, { v: 'ganda', t: 'Ganda' }])}
    ${fieldSelect('Gender', 'gender', [{ v: 'putra', t: 'Putra' }, { v: 'putri', t: 'Putri' }, { v: 'campuran', t: 'Campuran' }])}
    ${fieldSelect('Kelompok umur', 'kelompok_umur', ['open', 'u-10', 'u-12', 'u-14', 'u-16', 'u-18', 'dewasa', 'veteran-50'].map(k => ({ v: k, t: k.toUpperCase() })))}
    ${fieldSelect('Format', 'format', [{ v: 'gugur', t: 'Sistem gugur' }, { v: 'round_robin', t: 'Round robin (grup)' }])}
    ${fieldInput('Ukuran bagan (gugur): 4/8/16/32/64', 'ukuran_bagan', 'number', '16')}
    ${fieldInput('Ukuran grup (round robin): 3-5', 'ukuran_grup', 'number', '4')}
    ${fieldInput('Kuota peserta', 'kuota_peserta', 'number', '32')}
    <button class="btn btn-p btn-block">Simpan Kategori</button></form>`;
  const form = document.getElementById('fKat');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await api('admin.kategori.simpan', Object.assign({ event_id: eventId }, bacaForm(form)), store.getToken());
      toast('Kategori tersimpan');
      location.hash = '#/admin/event/' + eventId;
    } catch (e) { tampilkanErrorForm(form, e.detail); if (!e.detail || !e.detail.length) toast(e.message, 'err'); }
  });
};

/* ── Pendaftaran & drawing ── */
VAD.pendaftaran = async function (v) {
  const ev = await eventAktifAdmin();
  if (!ev) { v.innerHTML = emptyState('Belum ada event'); return; }
  const det = await api('event.detail', { event_id: ev.event_id });
  v.innerHTML = `<div class="h-page">Pendaftaran & Drawing<small>${esc(ev.nama)}</small></div>
    <div class="chips" id="pKat">${det.kategori.map((k, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-k="${k.kategori_id}">${esc(k.nama)}</button>`).join('')}</div>
    <div id="pBody">${skeleton(2)}</div>`;
  let katId = det.kategori[0] && det.kategori[0].kategori_id;
  const box = document.getElementById('pBody');
  async function muat() {
    if (!katId) { box.innerHTML = emptyState('Belum ada kategori'); return; }
    const d = await api('admin.entry.list', { kategori_id: katId, per_halaman: 100 });
    box.innerHTML = `
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>Pemain</th><th>Club</th><th>Status</th><th style="width:120px">Aksi</th></tr>
        ${d.items.map(e2 => `<tr><td><b>${esc(e2.pemain)}</b></td><td>${esc(e2.club)}</td>
          <td>${e2.status === 'menunggu' ? '<span class="badge de">MENUNGGU</span>' : e2.status === 'disetujui' ? '<span class="badge go">DISETUJUI</span>' : '<span class="badge cx">' + esc(e2.status.toUpperCase()) + '</span>'}</td>
          <td>${e2.status === 'menunggu' ? `
            <button class="btn btn-g btn-sm" data-a="setujui" data-e="${e2.entry_id}">✓</button>
            <button class="btn btn-d btn-sm" data-a="tolak" data-e="${e2.entry_id}">✗</button>` : '—'}</td></tr>`).join('')}
      </table></div>
      <div class="btn-row">
        <button class="btn btn-p" id="btnDraw">🎲 Jalankan Drawing</button>
      </div>
      <p class="note">Drawing mengacak peserta yang sudah disetujui, membentuk bagan (gugur) atau grup (round robin). Semua pertandingan dibuat sekaligus.</p>`;
    box.querySelectorAll('button[data-a]').forEach(b => b.addEventListener('click', async () => {
      try {
        await api('admin.entry.proses', { entry_id: b.dataset.e, aksi: b.dataset.a, alasan: b.dataset.a === 'tolak' ? prompt('Alasan (opsional):') || '' : '' }, store.getToken());
        muat();
      } catch (e) { toast(e.message, 'err'); }
    }));
    document.getElementById('btnDraw').addEventListener('click', async () => {
      if (!confirm('Jalankan drawing untuk kategori ini? Peserta disetujui akan diacak.')) return;
      try {
        const r = await api('admin.drawing.jalankan', { kategori_id: katId }, store.getToken());
        toast(`Drawing selesai: ${r.matches_dibuat} pertandingan${r.bye ? ', bye ' + r.bye : ''}`);
      } catch (e) { toast(e.message, 'err'); }
    });
  }
  document.querySelectorAll('#pKat .chip').forEach(c => c.addEventListener('click', () => {
    katId = c.dataset.k;
    document.querySelectorAll('#pKat .chip').forEach(x => x.classList.remove('on'));
    c.classList.add('on');
    muat();
  }));
  await muat();
};

/* ── Jadwal admin + laporan bentrok (Tahap 5 WF6 versi ponsel) ── */
VAD.jadwal = async function (v) {
  const ev = await eventAktifAdmin();
  if (!ev) { v.innerHTML = emptyState('Belum ada event'); return; }
  v.innerHTML = `<div class="h-page">Jadwal<small>${esc(ev.nama)}</small></div><div id="adJd">${skeleton(3)}</div>`;
  const box = document.getElementById('adJd');
  async function muat() {
    const d = await api('jadwal.list', { event: ev.event_id });
    store.versiCache[ev.event_id] = d.versi;
    box.innerHTML = `
      ${d.jadwal_belum_rilis ? `<div class="banner warn">Jadwal belum dipublikasikan — pengunjung belum bisa melihatnya.</div>` : `<div class="banner ok">Jadwal sudah dipublikasikan (versi ${d.versi}).</div>`}
      <div class="btn-row">
        <button class="btn btn-s" id="btnOto">⚙ Susun Otomatis</button>
        <button class="btn btn-p" id="btnPub">Publikasikan</button>
      </div>
      ${d.items.length ? d.items.map(m => `
        <div class="match-card" data-m="${m.match_id}">
          <div class="match-meta"><span class="jam num">${store.fmtJamPendek(m.mulai)}</span><span>${esc(m.lapangan || '—')}</span>
            <span>${esc(m.babak)}</span>${badgeStatus(m.status)}</div>
          <div class="match-rows">
            <div class="match-row"><b>${esc(m.pemain_1.map(x => x.nama).join(' / '))}</b><span class="sc num">${esc((m.skor_ringkas || '').split(' ')[0] || '')}</span></div>
            <div class="match-row"><b>${esc(m.pemain_2.map(x => x.nama).join(' / '))}</b><span class="sc num">${esc((m.skor_ringkas || '').split(' ')[1] || '')}</span></div>
          </div>
          <div class="btn-row"><button class="btn btn-s btn-sm" data-ubah="${m.match_id}">Ubah jadwal</button></div>
        </div>`).join('') : emptyState('Belum ada pertandingan terjadwal — jalankan drawing dulu, lalu Susun Otomatis')}
      <p class="note">Susun otomatis mengisi waktu & lapangan untuk semua match belum terjadwal, menghormati jeda pemain, lalu melaporkan bentrok.</p>`;
    document.getElementById('btnOto').addEventListener('click', async () => {
      try {
        const r = await api('admin.jadwal.otomatis', { event_id: ev.event_id, opsi: { durasi_match_menit: 90, jeda_pemain_menit: 60 } }, store.getToken());
        let pesan = `Dijadwalkan: ${r.dijadwalkan}`;
        if (r.tanpa_slot) pesan += ` · tanpa slot: ${r.tanpa_slot}`;
        if (r.bentrok && r.bentrok.length) pesan += ` · BENTROK: ${r.bentrok.length}`;
        toast(pesan, r.bentrok && r.bentrok.length ? 'err' : undefined);
        if (r.bentrok && r.bentrok.length) {
          box.insertAdjacentHTML('afterbegin', `<div class="banner warn"><b>Laporan bentrok:</b><br>${r.bentrok.map(b2 => '• ' + esc(b2.pesan)).join('<br>')}</div>`);
        }
        muat();
      } catch (e) { toast(e.message, 'err'); }
    });
    document.getElementById('btnPub').addEventListener('click', async () => {
      if (!confirm('Publikasikan jadwal? Semua pemain akan menerima notifikasi.')) return;
      try {
        const r = await api('admin.jadwal.setujui', { event_id: ev.event_id }, store.getToken());
        toast(`Dipublikasikan: ${r.dipublikasikan} match · ${r.notifikasi_masuk_antrean} notifikasi masuk antrean`);
        muat();
      } catch (e) { toast(e.message, 'err'); }
    });
    box.querySelectorAll('button[data-ubah]').forEach(b => b.addEventListener('click', async () => {
      const m = d.items.find(x => x.match_id === b.dataset.ubah);
      const input = prompt('Waktu mulai baru (YYYY-MM-DD HH:MM, UTC):', (m.mulai || '').slice(0, 16).replace('T', ' '));
      if (!input) return;
      try {
        const iso = new Date(input.replace(' ', 'T') + ':00Z').toISOString();
        await api('admin.jadwal.simpanManual', { match_id: m.match_id, mulai: iso }, store.getToken());
        toast('Jadwal diubah');
        muat();
      } catch (e) { toast(e.message, 'err'); }
    }));
  }
  await muat();
  store.poll.mulai(ev.event_id, muat);
};

/* ── Koreksi hasil ── */
VAD.hasil = async function (v) {
  const ev = await eventAktifAdmin();
  if (!ev) { v.innerHTML = emptyState('Belum ada event'); return; }
  v.innerHTML = `<div class="h-page">Hasil & Koreksi<small>${esc(ev.nama)}</small></div><div id="adHs">${skeleton(3)}</div>`;
  const box = document.getElementById('adHs');
  const d = await api('hasil.list', { event: ev.event_id });
  box.innerHTML = d.items.length ? d.items.map(m => `
    <div class="match-card">
      <div class="match-meta"><span class="jam">${esc(m.babak)}</span><span>${esc(m.kategori)}</span>${badgeStatus(m.status)}</div>
      <div class="match-rows">
        <div class="match-row"><b>${esc(m.pemain_1.map(x => x.nama).join(' / '))}</b><span class="sc num">${esc(m.skor_ringkas || '')}</span></div>
        <div class="match-row"><b>${esc(m.pemain_2.map(x => x.nama).join(' / '))}</b></div>
      </div>
      <div class="btn-row"><button class="btn btn-s btn-sm" data-m="${m.match_id}">Koreksi (hubungi wasit/admin lapangan)</button></div>
    </div>`).join('') : emptyState('Belum ada hasil');
  box.querySelectorAll('button[data-m]').forEach(b => b.addEventListener('click', () => {
    toast('Untuk MVP: koreksi lewat input wasit (buka match di perangkat wasit) atau endpoint admin.hasil.koreksi');
  }));
};

/* ── Notifikasi admin ── */
VAD.notifikasi = async function (v) {
  v.innerHTML = `<div class="h-page">Notifikasi</div>
    <div class="btn-row">
      <button class="btn btn-s" id="btnUjiEmail">Kirim uji email</button>
      <button class="btn btn-s" id="btnUjiTg">Kirim uji Telegram</button>
      <button class="btn btn-s" id="btnUlang">Kirim ulang pesan gagal</button>
    </div>
    <div class="sec"><div class="sec-h"><h2>Log pengiriman terbaru</h2></div><div id="nLog">${skeleton(3)}</div></div>`;
  const box = document.getElementById('nLog');
  async function muat() {
    const d = await api('admin.log.pengiriman', { per_halaman: 30 }, store.getToken());
    box.innerHTML = d.items.length ? `<div class="tbl-wrap"><table class="tbl">
      <tr><th>Waktu</th><th>Pemicu</th><th>Kanal</th><th>Status</th><th>Gagal</th></tr>
      ${d.items.map(q => `<tr><td class="num">${store.fmtJamPendek(q.dibuat_pada)}</td><td>${esc(q.pemicu)}</td><td>${esc(q.kanal)}</td>
        <td>${q.status === 'terkirim' ? '<span class="badge go">OK</span>' : q.status === 'menunggu' ? '<span class="badge de">TUNGGU</span>' : q.status === 'retry' ? '<span class="badge tr">RETRY</span>' : '<span class="badge cx">GAGAL</span>'}</td>
        <td>${esc(q.kode_gagal || '')}</td></tr>`).join('')}</table></div>` : emptyState('Belum ada pengiriman');
  }
  await muat();
  document.getElementById('btnUjiEmail').addEventListener('click', async () => {
    try { await api('admin.notif.kirimUji', { kanal: 'email' }, store.getToken()); toast('Email uji terkirim ke alamat Anda'); }
    catch (e) { toast(e.message, 'err'); }
  });
  document.getElementById('btnUjiTg').addEventListener('click', async () => {
    try { await api('admin.notif.kirimUji', { kanal: 'telegram' }, store.getToken()); toast('Pesan uji Telegram terkirim'); }
    catch (e) { toast(e.message, 'err'); }
  });
  document.getElementById('btnUlang').addEventListener('click', async () => {
    try { const r = await api('admin.notif.kirimUlang', { filter: 'gagal' }, store.getToken()); toast(`${r.masuk_antrean} pesan masuk antrean ulang`); muat(); }
    catch (e) { toast(e.message, 'err'); }
  });
};

/* ── Log audit ── */
VAD.log = async function (v) {
  v.innerHTML = `<div class="h-page">Log Audit</div><div id="lgBody">${skeleton(3)}</div>`;
  const d = await api('admin.log.audit', { per_halaman: 50 }, store.getToken());
  document.getElementById('lgBody').innerHTML = d.items.length ? `<div class="tbl-wrap"><table class="tbl">
    <tr><th>Waktu</th><th>Pengguna</th><th>Peran</th><th>Aksi</th><th>Ringkasan</th></tr>
    ${d.items.map(l => `<tr><td class="num">${store.fmtJam(l.waktu)}</td><td>${esc(l.user_nama)}</td><td>${esc(l.peran)}</td><td><b>${esc(l.aksi)}</b></td><td>${esc(l.ringkasan)}</td></tr>`).join('')}
  </table></div>` : emptyState('Belum ada aktivitas');
};

/* ── Backup ── */
VAD.backup = async function (v) {
  v.innerHTML = `<div class="h-page">Backup</div>
    <p class="note">Backup berjalan otomatis setiap hari 03:00 WIB ke folder Drive (retensi 30 hari). Tombol di bawah menjalankan backup manual.</p>
    <button class="btn btn-p btn-block" id="btnBk">Jalankan Backup Sekarang</button>
    <div class="sec" id="bkHasil"></div>`;
  document.getElementById('btnBk').addEventListener('click', async () => {
    try {
      const r = await api('admin.backup.jalankan', {}, store.getToken());
      document.getElementById('bkHasil').innerHTML = `<div class="banner ok">Backup selesai: ${esc(r.nama_file)} · total sel ~${r.total_sel.toLocaleString('id-ID')}</div>`;
    } catch (e) { toast(e.message, 'err'); }
  });
};
