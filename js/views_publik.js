/* views_publik.js — Halaman publik: beranda, event, jadwal realtime, hasil, bagan, klasemen, direktori. */
'use strict';

const VP = {}; // registry view; app.js memanggil VP[route](container, params)

/* ── Beranda ── */
VP.beranda = async function (v) {
  v.innerHTML = `<div class="home-page"><div class="home-hero"><div class="hero-copy"><span class="eyebrow">THE HOME OF LOCAL TENNIS</span><h1>Find your game.<br><em>Own the court.</em></h1><p>Ikuti turnamen, pantau pertandingan, dan temukan komunitas tenis di sekitarmu. Semua aktivitas lapangan dalam satu tempat.</p><div class="hero-actions"><a class="btn btn-g" href="#/event">Jelajahi turnamen ${'<span aria-hidden="true">↗</span>'}</a><a class="btn btn-s" href="#/pemain">Temukan pemain</a></div><div class="hero-metrics"><div class="hero-metric"><b id="hmEvents">—</b><span>Turnamen</span></div><div class="hero-metric"><b id="hmLive">—</b><span>Sedang berjalan</span></div><div class="hero-metric"><b id="hmUpcoming">—</b><span>Akan datang</span></div></div></div><div class="hero-art"><div class="court-graphic"><span class="court-net"></span><span class="court-ball"></span></div><div class="hero-event-card" id="heroEvent"><div class="event-card-top"><span>FEATURED EVENT</span><span>● COURT LIFE</span></div><h3>Setiap pertandingan punya cerita.</h3><p>Temukan event berikutnya dan mulai perjalananmu.</p><a href="#/event">Lihat semua turnamen <span aria-hidden="true">→</span></a></div></div></div><section><div class="sec-h"><h2>Turnamen pilihan</h2><a href="#/event">Semua turnamen →</a></div><div id="homeFeatured">${skeleton(3)}</div></section><section><div class="sec-h"><h2>Jelajahi komunitas</h2></div><div class="admin-quick-grid"><a class="quick-link" href="#/club"><span class="quick-icon">${'<svg class="ui-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2"/></svg>'}</span><span><b>Direktori club</b><small>Temukan klub dan komunitas tenis.</small></span></a><a class="quick-link" href="#/pemain"><span class="quick-icon">${'<svg class="ui-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'}</span><span><b>Direktori pemain</b><small>Kenali pemain dan profil kompetitor.</small></span></a><a class="quick-link" href="#/event"><span class="quick-icon">${'<svg class="ui-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 13v6M8 21h8"/></svg>'}</span><span><b>Kalender turnamen</b><small>Pantau event yang sedang dan akan berlangsung.</small></span></a></div></section></div>`;
  try {
    const ev = await api('event.list');
    const items = ev.items || [];
    const berjalan = items.filter(e => e.status === 'berjalan');
    const akan = items.filter(e => e.status === 'akan_datang');
    document.getElementById('hmEvents').textContent = items.length;
    document.getElementById('hmLive').textContent = berjalan.length;
    document.getElementById('hmUpcoming').textContent = akan.length;
    const hero = berjalan[0] || akan[0];
    if (hero) {
      const heroEl = document.getElementById('heroEvent');
      heroEl.innerHTML = `<div class="event-card-top"><span>${hero.status === 'berjalan' ? 'LIVE TOURNAMENT' : 'UPCOMING EVENT'}</span>${badgeStatus(hero.status === 'berjalan' ? 'berlangsung' : 'terjadwal')}</div><h3>${esc(hero.nama)}</h3><p>${store.fmtTanggal(hero.mulai_event)} · ${esc(hero.lokasi || 'Lokasi menyusul')}</p><a href="#/event/${hero.event_id}">Lihat detail event <span aria-hidden="true">→</span></a>`;
    }
    const unggulan = [...berjalan, ...akan].slice(0, 3);
    const selesai = items.filter(e => e.status === 'selesai').slice(0, 1);
    const pilihan = unggulan.length ? unggulan : selesai;
    document.getElementById('homeFeatured').innerHTML = pilihan.length ? `<div class="event-grid">${pilihan.map(e => `<a class="event-card" href="#/event/${e.event_id}"><div class="event-card-top"><span class="event-card-icon">${svgTrophyMini()}</span>${badgeStatus(e.status === 'berjalan' ? 'berlangsung' : e.status === 'selesai' ? 'selesai' : 'terjadwal')}</div><h3>${esc(e.nama)}</h3><p>${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi || 'Lokasi menyusul')}</p><div class="event-card-foot"><span>${e.jumlah_kategori || 0} kategori</span><span>Detail event →</span></div></a>`).join('')}</div>` : emptyState('Belum ada turnamen yang tersedia. Silakan kembali lagi nanti.');
  } catch (e) {
    document.getElementById('homeFeatured').innerHTML = emptyState(e.message, 'Coba lagi', '#/beranda');
  }
};

function svgTrophyMini() {
  return `<svg class="ui-icon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4"/></svg>`;
};

/* ── Daftar event ── */
VP.event = async function (v) {
  v.innerHTML = `<div class="page-intro"><div><span class="eyebrow">COMPETE & CONNECT</span><div class="h-page">Jelajahi turnamen<small>Temukan event, kategori, jadwal, dan hasil pertandingan.</small></div></div></div><div id="eventGrid">${skeleton(3)}</div>`;
  try {
    const d = await api('event.list');
    const items = d.items || [];
    document.getElementById('eventGrid').innerHTML = items.length ? `<div class="event-grid">${items.map(e => `
      <a class="event-card" href="#/event/${e.event_id}">
        <div class="event-card-top"><span class="event-card-icon">${svgTrophyMini()}</span>
          ${badgeStatus(e.status === 'berjalan' ? 'berlangsung' : e.status === 'selesai' ? 'selesai' : e.status === 'dibatalkan' ? 'dibatalkan' : 'terjadwal')}
        </div>
        <h3>${esc(e.nama)}</h3><p>${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi || 'Lokasi menyusul')}</p>
        <div class="event-card-foot"><span>${e.jumlah_kategori || 0} kategori</span><span>Buka event →</span></div>
      </a>`).join('')}</div>` : emptyState('Belum ada event yang dipublikasikan.');
  } catch (e) { document.getElementById('eventGrid').innerHTML = emptyState(e.message); }
};

/* ── Detail event ── */
VP.eventDetail = async function (v, p) {
  v.innerHTML = skeleton(3);
  const d = await api('event.detail', { event_id: p[0] });
  const e = d.event;
  const status = e.status === 'berjalan' ? 'berlangsung' : e.status === 'selesai' ? 'selesai' : 'terjadwal';
  let h = `<div class="event-detail-hero"><div><span class="eyebrow">TOURNAMENT OVERVIEW</span><h1>${esc(e.nama)}</h1><p>${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi || 'Lokasi menyusul')}</p><div class="event-detail-actions"><a class="btn btn-g" href="#/event/${e.event_id}/jadwal">Lihat jadwal</a><a class="btn btn-outline-light" href="#/event/${e.event_id}/hasil">Hasil pertandingan</a></div></div><div class="event-detail-mark">${svgTrophyMini()}<span>PLAY<br>YOUR<br>BEST</span>${badgeStatus(status)}</div></div>
    ${e.deskripsi ? `<p class="note event-description">${esc(e.deskripsi)}</p>` : ''}
    <div class="event-facts"><div><span>STATUS EVENT</span><b>${esc(e.status.replace('_', ' ').toUpperCase())}</b></div><div><span>PEMBUKAAN PENDAFTARAN</span><b>${store.fmtJam(e.mulai_pendaftaran)}</b></div><div><span>BATAS PENDAFTARAN</span><b>${store.fmtJam(e.batas_pendaftaran)}</b></div><div><span>KATEGORI</span><b>${d.kategori.length}</b></div></div>
    <div class="sec"><div class="sec-h"><h2>Kategori pertandingan</h2><span class="note">${d.kategori.length} kategori tersedia</span></div>`;
  if (!d.kategori.length) h += emptyState('Belum ada kategori untuk event ini.');
  h += `<div class="event-grid">`;
  d.kategori.forEach(k => {
    h += `<a class="event-card" href="${k.format === 'gugur' ? `#/kategori/${k.kategori_id}/bagan` : `#/kategori/${k.kategori_id}/klasemen`}">
      <div class="event-card-top"><span class="event-card-icon">${svgTrophyMini()}</span><span class="badge tr">${k.format === 'gugur' ? 'KNOCKOUT' : 'ROUND ROBIN'}</span></div>
      <h3>${esc(k.nama)}</h3><p>${esc(k.jenis)} · ${esc(k.format === 'gugur' ? 'Sistem gugur' : 'Round robin')}</p>
      <div class="event-card-foot"><span>${k.terisi}/${k.kuota_peserta} peserta</span><span>Lihat bagan →</span></div>
    </a>`;
  });
  v.innerHTML = h + '</div></div>';
};

/* ── Jadwal realtime (polling AK-5) ── */
VP.jadwal = async function (v, p) {
  const eventId = p[0];
  const state = { tanggal: '', lapangan: '', kategori: '' };
  v.innerHTML = `<div class="h-page">Jadwal<small>memuat…</small></div><div id="jdFilter"></div><div id="jdList">${skeleton(4)}</div>`;

  async function muat() {
    const payload = { event: eventId };
    if (state.tanggal) payload.tanggal = state.tanggal;
    const d = await api('jadwal.list', payload);
    store.versiCache[eventId] = d.versi;
    const sub = v.querySelector('.h-page small');
    if (sub) sub.textContent = d.event.nama;
    const list = document.getElementById('jdList');

    if (d.jadwal_belum_rilis) {
      list.innerHTML = emptyState('Jadwal belum dirilis panitia. Pantau halaman ini — jadwal tampil otomatis saat dirilis.');
      return;
    }
    if (!d.items.length) { list.innerHTML = emptyState('Belum ada pertandingan pada filter ini'); return; }

    // Susun per tanggal
    const perTanggal = {};
    d.items.forEach(m => { const t = store.tanggalZona(m.mulai); (perTanggal[t] = perTanggal[t] || []).push(m); });
    let h = barLive();
    Object.keys(perTanggal).sort().forEach(t => {
      h += `<div class="sec-h" style="margin-top:14px"><h2>${store.fmtTanggal(t + 'T00:00:00Z').replace(store.fmtTanggal(t + 'T00:00:00Z').split(',')[0] + ',', '')}</h2></div>`;
      perTanggal[t].forEach(m => { h += kartuMatch(m); });
    });
    list.innerHTML = h;
  }

  // Filter hari
  async function renderFilter() {
    const d = await api('jadwal.list', { event: eventId });
    const hari = [...new Set(d.items.map(m => store.tanggalZona(m.mulai)))].sort();
    const f = document.getElementById('jdFilter');
    f.innerHTML = `<div class="chips">
      <a class="chip ${!state.tanggal ? 'on' : ''}" href="#" data-t="">Semua hari</a>
      ${hari.map(t => `<a class="chip ${state.tanggal === t ? 'on' : ''}" href="#" data-t="${t}">${new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</a>`).join('')}
    </div>`;
    f.querySelectorAll('.chip').forEach(c => c.addEventListener('click', ev => {
      ev.preventDefault();
      state.tanggal = c.dataset.t;
      renderFilter(); muat();
    }));
  }

  try { await muat(); await renderFilter(); } catch (e) { document.getElementById('jdList').innerHTML = emptyState(e.message); }
  store.poll.mulai(eventId, async () => { segarkanBarLive(); try { await muat(); } catch (e) {} });
};

/* ── Hasil ── */
VP.hasil = async function (v, p) {
  v.innerHTML = `<div class="h-page">Hasil Pertandingan</div><div id="hsList">${skeleton(4)}</div>`;
  async function muat() {
    const d = await api('hasil.list', { event: p[0] });
    store.versiCache[p[0]] = d.versi;
    document.getElementById('hsList').innerHTML = d.items.length
      ? barLive() + d.items.map(m => kartuMatch(m)).join('')
      : emptyState('Belum ada hasil');
  }
  await muat();
  store.poll.mulai(p[0], muat);
};

/* ── Detail match ── */
VP.matchDetail = async function (v, p) {
  v.innerHTML = skeleton(2);
  // Cari di semua event yang sedang dibuka pengguna — cukup pakai hasil+jadwal event terakhir tersimpan
  // Sederhana: minta jadwal event dari hash rujukan tidak tersedia → gunakan daftar event lalu cari.
  const ev = await api('event.list');
  let m = null;
  for (const e of ev.items) {
    const d = await api('jadwal.list', { event: e.event_id });
    m = d.items.find(x => x.match_id === p[0]);
    if (m) break;
  }
  if (!m) { v.innerHTML = emptyState('Pertandingan tidak ditemukan', 'Kembali', '#/beranda'); return; }
  let h = `<div class="h-page">Detail Pertandingan<small>${esc(m.kategori)} · ${esc(m.babak)}</small></div>` + kartuMatch(m, { tautan: false });
  h += `<div class="note">Waktu: ${store.fmtJam(m.mulai)} · Lapangan: ${esc(m.lapangan || '-')}</div>`;
  v.innerHTML = h;
};

/* ── Bagan gugur (chip per babak — Tahap 5 WF3) ── */
VP.bagan = async function (v, p) {
  const katId = p[0];
  let babakAktif = null;
  v.innerHTML = `<div class="h-page">Bagan<small>memuat…</small></div><div id="bgNav"></div><div id="bgBody">${skeleton(3)}</div>`;
  async function muat() {
    const d = await api('bagan.lihat', { kategori_id: katId });
    store.versiCache[d.kategori.kategori_id] = d.versi;
    v.querySelector('.h-page small').textContent = d.kategori.nama;
    if (!babakAktif) {
      // pilih babak: pertama yang belum selesai, atau terakhir
      const belum = d.babak.filter(b => b.pertandingan.some(x => !x.skor));
      babakAktif = (belum[belum.length - 1] || d.babak[d.babak.length - 1] || {}).label;
    }
    document.getElementById('bgNav').innerHTML = `<div class="rounds">` +
      d.babak.map(b => {
        const selesai = b.pertandingan.every(x => x.skor || x.status === 'walkover');
        const nama = { 'R64': 'R64', 'R32': 'R32', 'R16': 'R16', 'Perempat Final': 'QF', 'Semi Final': 'SF', 'Final': 'F' }[b.label] || b.label;
        return `<button class="rc ${selesai ? 'done' : ''} ${b.label === babakAktif ? 'on' : ''}" data-b="${esc(b.label)}">${esc(nama)}${selesai ? '<span class="ck">✓</span>' : ''}</button>`;
      }).join('') + `</div>`;
    document.querySelectorAll('.rc').forEach(c => c.addEventListener('click', () => { babakAktif = c.dataset.b; muat(); }));

    const b = d.babak.find(x => x.label === babakAktif) || d.babak[0];
    let h = `<div class="sec-h"><h2>${esc(b.label)} — ${b.pertandingan.length} pertandingan</h2></div>`;
    b.pertandingan.forEach(m => {
      const w1 = m.pemenang === 1, w2 = m.pemenang === 2;
      const sc = (m.skor || '').split(' ');
      h += `<div class="match-card">
        <div class="match-meta"><span class="jam">Slot ${m.posisi_bagan}</span>${m.mulai ? `<span>${store.fmtJamPendek(m.mulai)}</span>` : ''}${badgeStatus(m.status)}</div>
        <div class="match-rows">
          <div class="match-row${w1 ? ' win' : ''}"><b>${m.entry_1 ? esc(m.entry_1.nama) : '<span style="color:#9CA3AF">menunggu hasil</span>'}</b><span class="sc num">${esc(sc[0] || '')}</span></div>
          <div class="match-row${w2 ? ' win' : ''}"><b>${m.entry_2 ? esc(m.entry_2.nama) : '<span style="color:#9CA3AF">menunggu hasil</span>'}</b><span class="sc num">${esc(sc[1] || '')} ${esc(sc[2] || '')}</span></div>
        </div></div>`;
    });
    if (d.juara) h += `<div class="banner ok">🏆 Juara: <b>${esc(d.juara)}</b></div>`;
    document.getElementById('bgBody').innerHTML = h;
  }
  await muat();
  store.poll.mulai(null, muat); // polling versi global: cukup untuk bagan
};

/* ── Klasemen grup ── */
VP.klasemen = async function (v, p) {
  const katId = p[0];
  let grup = '';
  v.innerHTML = `<div class="h-page">Klasemen<small>memuat…</small></div><div id="klBody">${skeleton(2)}</div>`;
  async function muat() {
    const d = await api('klasemen.lihat', Object.assign({ kategori_id: katId }, grup ? { grup } : {}));
    v.querySelector('.h-page small').textContent = d.kategori.nama;
    let h = grup ? '' : `<div class="match-note" style="margin-bottom:8px">Semua grup digabung; urutan menurut poin → menang → selisih set → selisih game.</div>`;
    h += `<div class="tbl-wrap"><table class="tbl">
      <tr><th>#</th><th>Pemain / Pasangan</th><th class="num">M</th><th class="num">W-L</th><th class="num">Set</th><th class="num">Game</th><th class="num">Poin</th></tr>
      ${d.tabel.map(t => `<tr class="${t.posisi <= 2 ? 'hl' : ''}">
        <td class="num"><b>${t.posisi}</b></td><td><b>${esc(t.nama)}</b><br><small style="color:var(--sub)">${esc(t.club)}</small></td>
        <td class="num">${t.main}</td><td class="num">${t.menang}-${t.kalah}</td>
        <td class="num">${esc(t.set)}</td><td class="num">${esc(t.game)}</td><td class="num"><b>${t.poin}</b></td></tr>`).join('')}
    </table></div>`;
    document.getElementById('klBody').innerHTML = h;
  }
  await muat();
  store.poll.mulai(null, muat);
};

/* ── Direktori club & pemain ── */
VP.club = async function (v, p) {
  const id = p[0];
  if (!id) {
    v.innerHTML = `<div class="h-page">Direktori Club</div>
      <div class="chips" id="clCari"><input id="clQ" class="chip" style="width:100%;text-align:left" placeholder="Cari nama atau kota…"></div>
      <div id="clList">${skeleton(3)}</div>`;
    const muat = async (cari) => {
      const d = await api('club.list', cari ? { cari } : {});
      document.getElementById('clList').innerHTML = d.items.length ? d.items.map(c => `
        <a class="list-item" href="#/club/${c.club_id}">${avaItem(c.nama[0], c.logo_url)}
          <span class="li-body"><b>${esc(c.nama)}</b><span>${esc(c.kota || '-')} · ${c.jumlah_anggota} pemain</span></span></a>`).join('')
        : emptyState('Club tidak ditemukan');
    };
    let t;
    document.getElementById('clQ').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => muat(e.target.value), 400); });
    await muat();
    return;
  }
  const d = await api('club.detail', { club_id: id });
  v.innerHTML = `<div class="h-page">${esc(d.club.nama)}<small>${esc([d.club.kota, d.club.provinsi].filter(Boolean).join(', ') || '-')}</small></div>
    ${d.club.deskripsi ? `<p class="note">${esc(d.club.deskripsi)}</p>` : ''}
    <div class="sec"><div class="sec-h"><h2>Anggota (${d.anggota.length})</h2></div>
    ${d.anggota.length ? d.anggota.map(a => `
      <a class="list-item" href="#/pemain/${a.user_id}">${avaItem(a.nama_panggung[0], a.foto_url)}
        <span class="li-body"><b>${esc(a.nama_panggung)}</b></span></a>`).join('') : emptyState('Belum ada anggota')}</div>`;
};

VP.pemain = async function (v, p) {
  const id = p[0];
  if (!id) {
    v.innerHTML = `<div class="h-page">Direktori Pemain</div>
      <div class="chips"><input id="pmQ" class="chip" style="width:100%;text-align:left" placeholder="Cari nama atau kota…"></div>
      <div id="pmList">${skeleton(3)}</div>`;
    const muat = async (cari) => {
      const d = await api('pemain.list', cari ? { cari } : {});
      document.getElementById('pmList').innerHTML = d.items.length ? d.items.map(u => `
        <a class="list-item" href="#/pemain/${u.user_id}">${avaItem(u.nama_panggung[0], u.foto_url)}
          <span class="li-body"><b>${esc(u.nama_panggung)}</b><span>${esc([u.kota, u.club_nama].filter(Boolean).join(' · ') || 'Pemain')}</span></span></a>`).join('')
        : emptyState('Pemain tidak ditemukan');
    };
    let t;
    document.getElementById('pmQ').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => muat(e.target.value), 400); });
    await muat();
    return;
  }
  const d = await api('pemain.detail', { user_id: id });
  v.innerHTML = `<div class="h-page">${esc(d.pemain.nama_panggung)}
    <small>${esc([d.pemain.kota, d.pemain.club_nama].filter(Boolean).join(' · ') || 'Pemain')}${d.pemain.tangan_dominan ? ' · tangan ' + esc(d.pemain.tangan_dominan) : ''}</small></div>
    <div class="sec"><div class="sec-h"><h2>Riwayat Event</h2></div>
    ${d.riwayat.length ? `<div class="tbl-wrap"><table class="tbl">
      <tr><th>Event</th><th>Kategori</th><th>Status</th></tr>
      ${d.riwayat.map(r => `<tr><td>${esc(r.event)}</td><td>${esc(r.kategori)}</td><td>${esc(r.hasil)}</td></tr>`).join('')}
    </table></div>` : emptyState('Belum ada riwayat event')}</div>`;
};
