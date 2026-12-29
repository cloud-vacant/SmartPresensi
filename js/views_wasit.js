/* views_wasit.js — Tugas wasit & input skor (Tahap 5 WF4: stepper besar, alur pendek). */
'use strict';

const VW = {};

/* ── Daftar tugas ── */
VW.tugas = async function (v) {
  const ev = await api('event.list');
  const aktif = ev.items.find(e => e.status === 'berjalan') || ev.items.find(e => e.status === 'akan_datang');
  if (!aktif) { v.innerHTML = `<div class="h-page">Tugas pertandingan</div>` + emptyState('Belum ada event aktif'); return; }
  v.innerHTML = `<div class="page-intro"><div><span class="eyebrow">MATCH OFFICIAL</span><div class="h-page">Tugas pertandingan<small>${esc(aktif.nama)} · Pertandingan yang ditugaskan kepada Anda.</small></div></div></div><div id="wsList">${skeleton(3)}</div>`;
  const d = await api('wasit.tugas', { event_id: aktif.event_id }, store.getToken());
  const box = document.getElementById('wsList');
  if (!d.items.length) { box.innerHTML = emptyState('Belum ada pertandingan yang ditugaskan kepada Anda'); return; }
  const live = d.items.filter(m => m.status === 'berlangsung').length;
  box.innerHTML = `<div class="stats-grid bento-stats"><div class="stat-card"><span class="stat-label">Total tugas</span><strong>${d.items.length}</strong><span class="stat-icon">${svgIcon('clipboard', 21)}</span></div><div class="stat-card accent"><span class="stat-label">Sedang berlangsung</span><strong>${live}</strong><span class="stat-icon">${svgIcon('tennis', 21)}</span></div><div class="stat-card"><span class="stat-label">Menunggu / lainnya</span><strong>${d.items.length - live}</strong><span class="stat-icon">${svgIcon('calendar', 21)}</span></div></div><div class="sec-h bento-list-heading"><h2>Daftar pertandingan</h2><span class="note">Pilih pertandingan untuk input skor</span></div><div class="referee-match-grid">` + d.items.map(m => `
    <a class="match-card ${m.status === 'berlangsung' ? 'live' : ''}" href="#/wasit/skor/${m.match_id}">
      <div class="match-meta"><span class="jam num">${store.fmtJamPendek(m.mulai)}</span><span>${esc(m.lapangan || '—')}</span><span>${esc(m.kategori)} · ${esc(m.babak)}</span>${badgeStatus(m.status)}</div>
      <div class="match-rows"><div class="match-row"><b>${esc(m.pemain_1)}</b><span class="sc num">${esc((m.skor_ringkas || '').split(' ')[0] || '')}</span></div><div class="match-row"><b>${esc(m.pemain_2)}</b><span class="sc num">${esc((m.skor_ringkas || '').split(' ')[1] || '')}</span></div></div>
      <div class="match-note">${m.status === 'berlangsung' ? 'Pertandingan aktif · Ketuk untuk melanjutkan input skor' : 'Buka lembar skor pertandingan →'}</div>
    </a>`).join('') + `</div>`;
  store.poll.mulai(aktif.event_id, () => VW.tugas(v));
};

/* ── Input skor per set + tie-break ── */
VW.skor = async function (v, p) {
  const matchId = p[0];
  const ev = await api('event.list');
  const aktif = ev.items.find(e => e.status === 'berjalan' || e.status === 'akan_datang');
  const t = await api('wasit.tugas', { event_id: aktif.event_id }, store.getToken());
  const m = t.items.find(x => x.match_id === matchId);
  if (!m) { v.innerHTML = emptyState('Pertandingan tidak ditemukan di tugas Anda', 'Kembali', '#/wasit/tugas'); return; }

  const skorAda = (m.skor_ringkas || '').split(' ').filter(Boolean);
  const state = {
    sets: [1, 2, 3].map(n => {
      const s = skorAda[n - 1] || '';
      let g1 = '', g2 = '', tb1 = '', tb2 = '', tipe = 'normal';
      if (s.startsWith('[')) { tipe = 'super_tiebreak'; const x = s.slice(1, -1).split('-'); g1 = x[0]; g2 = x[1]; }
      else if (s.includes('(')) { const [games, tb] = s.split('('); const g = games.split('-'); g1 = g[0]; g2 = g[1]; const t = tb.replace(')', '').split('-'); tb1 = t[0]; tb2 = t[1]; }
      else if (s) { const g = s.split('-'); g1 = g[0]; g2 = g[1]; }
      return { set_no: n, g1, g2, tb1, tb2, tipe };
    }),
    aktif: 0,
  };
  const selesaiMatch = ['selesai', 'walkover', 'retired', 'default', 'dibatalkan'].includes(m.status);

  function render() {
    const s = state.sets[state.aktif];
    const superTb = state.aktif === 2; // set 3 = super tie-break (A9)
    v.innerHTML = `
      <div class="h-page">Input Skor<small>${esc(m.kategori)} · ${esc(m.babak)} · ${esc(m.lapangan || '')}</small></div>
      <div class="match-card score-match-card" style="background:var(--surface)">
        <div class="match-rows">
          <div class="match-row"><b>${esc(m.pemain_1)}</b></div>
          <div class="match-row"><b>${esc(m.pemain_2)}</b></div>
        </div>
        <div class="match-note">Ringkasan: ${esc(m.skor_ringkas || 'belum ada skor')}</div>
      </div>
      ${selesaiMatch ? `<div class="banner ok">Pertandingan sudah ${esc(m.status)}. Untuk koreksi, hubungi admin.</div>` : `
      <div class="chips" style="margin-top:10px">
        ${state.sets.map((x, i) => {
          const terisi = x.g1 !== '' && x.g2 !== '';
          return `<button class="chip ${terisi ? '' : ''} ${i === state.aktif ? 'on' : ''}" data-i="${i}" style="${terisi && i !== state.aktif ? 'color:var(--green-dark);border-color:#A7F3D0' : ''}">Set ${i + 1}${terisi ? ' ✓' : ''}</button>`;
        }).join('')}
      </div>
      <div class="stepper"><b>${esc(m.pemain_1)}</b>
        <span class="ctrl"><button class="mbtn" data-p="1" data-d="-1" aria-label="kurangi">−</button>
        <span class="numbox num" id="n1">${esc(String(s.g1 === '' ? 0 : s.g1))}</span>
        <button class="mbtn" data-p="1" data-d="1" aria-label="tambah">+</button></span></div>
      <div class="stepper"><b>${esc(m.pemain_2)}</b>
        <span class="ctrl"><button class="mbtn" data-p="2" data-d="-1" aria-label="kurangi">−</button>
        <span class="numbox num" id="n2">${esc(String(s.g2 === '' ? 0 : s.g2))}</span>
        <button class="mbtn" data-p="2" data-d="1" aria-label="tambah">+</button></span></div>
      ${superTb ? `<div class="banner warn" style="margin-top:8px">Set 3 memakai <b>super tie-break 10 poin</b> — angka di atas adalah poin tie-break.</div>` : ''}
      ${!superTb ? `<div class="stepper" style="border-style:dashed;border-color:#F59E0B;background:#FFFBEB">
        <b style="font-size:12.5px">Tie-break set ini (opsional)</b>
        <span class="ctrl" style="gap:6px">
          <input class="chip num" id="tb1" inputmode="numeric" style="width:52px;text-align:center" placeholder="p1" value="${esc(s.tb1)}">
          <input class="chip num" id="tb2" inputmode="numeric" style="width:52px;text-align:center" placeholder="p2" value="${esc(s.tb2)}">
        </span></div>` : ''}
      <div class="btn-row">
        <button class="btn btn-s" id="btnSimpan">Simpan</button>
        <button class="btn btn-p" id="btnSelesai">Selesai & Kirim Hasil</button>
      </div>
      <p style="text-align:center;margin-top:12px" class="note">
        <a href="#" id="stTunda">Tunda (Hujan)</a> ·
        <a href="#" id="stWo">Walkover</a> ·
        <a href="#" id="stRet">Retired</a></p>`}
      <a class="btn btn-s btn-block" style="margin-top:10px" href="#/wasit/tugas">← Kembali ke daftar tugas</a>`;

    if (selesaiMatch) return;
    v.querySelectorAll('.chip[data-i]').forEach(c => c.addEventListener('click', () => { state.aktif = parseInt(c.dataset.i); render(); }));
    v.querySelectorAll('.mbtn').forEach(b => b.addEventListener('click', () => {
      const pKey = b.dataset.p === '1' ? 'g1' : 'g2';
      const cur = parseInt(s[pKey] === '' ? '0' : s[pKey]) + parseInt(b.dataset.d);
      s[pKey] = String(Math.max(0, cur));
      document.getElementById('n' + b.dataset.p).textContent = s[pKey];
    }));
    if (!superTb) {
      document.getElementById('tb1').addEventListener('input', e => { s.tb1 = e.target.value.replace(/\D/g, '').slice(0, 2); });
      document.getElementById('tb2').addEventListener('input', e => { s.tb2 = e.target.value.replace(/\D/g, '').slice(0, 2); });
    }

    async function kirim(selesai) {
      const sets = state.sets.filter(x => x.g1 !== '' && x.g2 !== '').map(x => ({
        set_no: x.set_no,
        game_p1: superTbDanSet3(x).g1, game_p2: superTbDanSet3(x).g2,
        tb_p1: x.tb1 === '' ? undefined : parseInt(x.tb1, 10), tb_p2: x.tb2 === '' ? undefined : parseInt(x.tb2, 10),
        tipe_set: x.set_no === 3 ? 'super_tiebreak' : 'normal',
      }));
      if (!sets.length) { toast('Isi skor setidaknya satu set', 'err'); return; }
      try {
        const d = await api('wasit.skor.simpan', { match_id: matchId, sets, selesai }, store.getToken());
        if (selesai) {
          toast('Hasil terkirim. Pemenang: ' + (d.match.pemenang_entry_id === (d.pemenang_set && d.pemenang_set[0]) ? m.pemain_1 : m.pemain_2));
          location.hash = '#/wasit/tugas';
        } else { toast('Skor disimpan'); m.skor_ringkas = d.match.skor_ringkas; m.status = d.match.status; render(); }
      } catch (e) { toast(e.message, 'err'); }
    }
    function superTbDanSet3(x) { return { g1: parseInt(x.g1, 10) || 0, g2: parseInt(x.g2, 10) || 0 }; }
    document.getElementById('btnSimpan').addEventListener('click', () => kirim(false));
    document.getElementById('btnSelesai').addEventListener('click', () => { if (confirm('Tandai pertandingan selesai dan kirim hasil?')) kirim(true); });

    async function statusKhusus(status) {
      const alasan = status === 'ditunda' ? (prompt('Alasan penundaan (mis. hujan):') || '') : '';
      if (status === 'ditunda' && !alasan) return;
      let pemenang = '';
      if (status !== 'ditunda') {
        const pilih = prompt('Pemenang: ketik 1 untuk ' + m.pemain_1 + ' atau 2 untuk ' + m.pemain_2);
        if (pilih !== '1' && pilih !== '2') return;
        // perlu entry id — ambil dari respons server: kirim via match publik
        pemenang = pilih;
      }
      if (!confirm('Yakin tandai ' + status.toUpperCase() + (pemenang ? ' (pemenang: pemain ' + pemenang + ')?' : '?'))) return;
      try {
        // Ambil entry id dari jadwal publik (pemain 1/2 → entry 1/2)
        const jd = await api('jadwal.list', { event: aktif.event_id });
        const mm = jd.items.find(x => x.match_id === matchId);
        const payload = { match_id: matchId, status };
        if (status !== 'ditunda') payload.alasan = status;
        if (alasan) payload.alasan = alasan;
        // pemenang_entry_id perlu id entry; backend admin.hasil.koreksi menerima kosong →
        // gunakan endpoint wasit.status.ubah dengan pemenang dihitung backend? Tidak — kirim indeks via nama.
        // Sederhana: backend menerima pemenang_index (1/2).
        if (pemenang) payload.pemenang_index = parseInt(pemenang, 10);
        await api('wasit.status.ubah', payload, store.getToken());
        toast('Status diubah: ' + status);
        location.hash = '#/wasit/tugas';
      } catch (e) { toast(e.message, 'err'); }
    }
    document.getElementById('stTunda').addEventListener('click', e => { e.preventDefault(); statusKhusus('ditunda'); });
    document.getElementById('stWo').addEventListener('click', e => { e.preventDefault(); statusKhusus('walkover'); });
    document.getElementById('stRet').addEventListener('click', e => { e.preventDefault(); statusKhusus('retired'); });
  }
  render();
};
