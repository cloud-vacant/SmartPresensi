/* views_publik.js — Halaman publik: beranda, event, jadwal realtime, hasil, bagan, klasemen, direktori. */
'use strict';

const VP = {}; // registry view; app.js memanggil VP[route](container, params)

/* ── Beranda ── */
VP.beranda = async function (v) {
  v.innerHTML = `<div class="h-page">Portal Tenis Lapangan<small>Jadwal, hasil, dan event tenis — selalu terbaru</small></div>` + skeleton(3);
  try {
    const [ev, hasil] = await Promise.all([
      api('event.list'),
      api('changes').then(() => null).catch(() => null),
    ]);
    store.versiCache._global = 0;
    const berjalan = ev.items.filter(e => e.status === 'berjalan');
    const akan = ev.items.filter(e => e.status === 'akan_datang');
    const hero = berjalan[0] || akan[0];
    let h = '';
    if (hero) {
      const badge = hero.status === 'berjalan' ? '<span class="badge go">SEDANG BERJALAN</span>' : '<span class="badge tr">AKAN DATANG</span>';
      h += `<div class="match-card" style="background:var(--surface)">
        <div class="match-meta">${badge}<span style="margin:0 auto 0 8px"></span></div>
        <div style="font-size:16px;font-weight:800;margin:6px 0 2px">${esc(hero.nama)}</div>
        <div class="match-note">${store.fmtTanggal(hero.mulai_event)} · ${esc(hero.lokasi)}</div>
        <div class="btn-row">
          <a class="btn btn-p" href="#/event/${hero.event_id}/jadwal">Lihat Jadwal</a>
          <a class="btn btn-s" href="#/event/${hero.event_id}">Detail Event</a>
        </div></div>`;
    }
    if (akan.length > (hero && hero.status === 'akan_datang' ? 1 : 0)) {
      h += `<div class="sec"><div class="sec-h"><h2>Event Akan Datang</h2></div>`;
      akan.slice(hero && hero.status === 'akan_datang' ? 1 : 0).forEach(e => {
        h += `<a class="list-item" href="#/event/${e.event_id}">
          <span class="ava" aria-hidden="true">🏆</span>
          <span class="li-body"><b>${esc(e.nama)}</b><span>${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi)}</span></span></a>`;
      });
      h += `</div>`;
    }
    h += `<div class="sec"><div class="sec-h"><h2>Event Selesai</h2></div>` +
      (ev.items.filter(e => e.status === 'selesai').length
        ? ev.items.filter(e => e.status === 'selesai').map(e =>
          `<a class="list-item" href="#/event/${e.event_id}"><span class="ava" aria-hidden="true">📂</span>
           <span class="li-body"><b>${esc(e.nama)}</b><span>${store.fmtTanggal(e.mulai_event)}</span></span></a>`).join('')
        : `<div class="empty"><p>Belum ada event selesai</p></div>`) + `</div>`;
    v.innerHTML = h;
  } catch (e) { v.innerHTML = emptyState(e.message, 'Coba lagi', '#/beranda'); }
};

/* ── Daftar event ── */
VP.event = async function (v) {
  v.innerHTML = `<div class="h-page">Event</div>` + skeleton(3);
  const d = await api('event.list');
  v.innerHTML = d.items.map(e => `
    <a class="list-item" href="#/event/${e.event_id}">
      ${avaItem(e.nama[0] || 'E', '')}
      <span class="li-body"><b>${esc(e.nama)}</b>
      <span>${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi)} · ${e.jumlah_kategori} kategori</span></span>
      ${e.status === 'berjalan' ? '<span class="badge go">BERJALAN</span>' : e.status === 'selesai' ? '<span class="badge se">SELESAI</span>' : '<span class="badge tr">BUKA</span>'}
    </a>`).join('') || emptyState('Belum ada event');
};

/* ── Detail event ── */
VP.eventDetail = async function (v, p) {
  v.innerHTML = skeleton(3);
  const d = await api('event.detail', { event_id: p[0] });
  const e = d.event;
  let h = `<div class="h-page">${esc(e.nama)}<small>${store.fmtTanggal(e.mulai_event)} · ${esc(e.lokasi)}</small></div>
    <p class="note">${esc(e.deskripsi || '')}</p>
    <div class="banner info">Pendaftaran: ${store.fmtJam(e.mulai_pendaftaran)} – ${store.fmtJam(e.batas_pendaftaran)}</div>
    <div class="btn-row">
      <a class="btn btn-p" href="#/event/${e.event_id}/jadwal">Jadwal</a>
      <a class="btn btn-s" href="#/event/${e.event_id}/hasil">Hasil</a>
    </div>
    <div class="sec"><div class="sec-h"><h2>Kategori (${d.kategori.length})</h2></div>`;
  if (!d.kategori.length) h += emptyState('Belum ada kategori');
  d.kategori.forEach(k => {
    h += `<a class="list-item" href="${k.format === 'gugur' ? `#/kategori/${k.kategori_id}/bagan` : `#/kategori/${k.kategori_id}/klasemen`}">
      ${avaItem(k.nama[0], '')}
      <span class="li-body"><b>${esc(k.nama)}</b><span>${esc(k.jenis)} · ${esc(k.format === 'gugur' ? 'Sistem gugur' : 'Round robin')} · kuota ${k.terisi}/${k.kuota_peserta}</span></span></a>`;
  });
  v.innerHTML = h + '</div>';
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
