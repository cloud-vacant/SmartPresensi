/* components.js — Komponen UI dipakai bersama (anti-XSS: selalu textContent / esc()). */
'use strict';

/* ── Toast ── */
let toastTimer = null;
function toast(pesan, jenis) {
  const el = document.getElementById('toast');
  el.textContent = pesan;
  el.className = 'toast' + (jenis === 'err' ? ' err' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/* ── Skeleton & empty state ── */
function skeleton(n = 3) {
  let h = '';
  for (let i = 0; i < n; i++) h += '<div class="skel"></div>';
  return h;
}
function emptyState(pesan, aksiLabel, aksiHref) {
  return `<div class="empty"><span class="e-ic" aria-hidden="true">🎾</span>
    <p></p>${aksiHref ? `<a class="btn btn-s btn-sm" href="${esc(aksiHref)}"></a>` : ''}</div>`
    .replace('<p></p>', '<p>' + esc(pesan) + '</p>')
    .replace('</a>', esc(aksiLabel || '') + '</a>');
}

/* ── Badge status match (peta Tahap 5 §3.2) ── */
const STATUS_MATCH = {
  terjadwal: { label: 'TERJADWAL', cls: 'tr' },
  berlangsung: { label: 'BERLANGSUNG', cls: 'go' },
  selesai: { label: 'SELESAI', cls: 'se' },
  ditunda: { label: 'DITUNDA', cls: 'de' },
  dibatalkan: { label: 'DIBATALKAN', cls: 'cx' },
  walkover: { label: 'WALKOVER', cls: 'wo' },
  retired: { label: 'RETIRED', cls: 'wo' },
  default: { label: 'DEFAULT', cls: 'wo' },
};
function badgeStatus(status) {
  const s = STATUS_MATCH[status] || { label: String(status).toUpperCase(), cls: 'tr' };
  return `<span class="badge ${s.cls}">${s.label}</span>`;
}

/* ── Kartu pertandingan (jadwal/hasil) ── */
function kartuMatch(m, opts = {}) {
  const p1 = (m.pemain_1 || []).map(p => p.nama).join(' / ') || '—';
  const p2 = (m.pemain_2 || []).map(p => p.nama).join(' / ') || '—';
  const c1 = (m.pemain_1 || [])[0] ? (m.pemain_1[0].club || '') : '';
  const c2 = (m.pemain_2 || [])[0] ? (m.pemain_2[0].club || '') : '';
  const sc = m.skor_ringkas ? m.skor_ringkas.split(' ') : [];
  const s1 = sc[0] || '', s2 = sc[1] || '', s3 = sc[2] || '';
  const selesai = ['selesai', 'walkover', 'retired', 'default'].includes(m.status);
  const menang1 = selesai && s1 && (parseInt(s1) > parseInt(s2) || parseInt(s3.replace(/[\[\]]/g, '')) >= 10);
  const menang2 = selesai && s1 && !menang1;
  const cls = m.status === 'berlangsung' ? ' live' : (m.status === 'ditunda' || m.status === 'dibatalkan' ? ' ditunda' : '');
  const detail = opts.tautan !== false ? `#/match/${m.match_id}` : null;
  const tag = detail ? 'a' : 'div'; // tanpa inline handler (kompatibel CSP)
  return `
  <${tag} class="match-card${cls}"${detail ? ` href="${detail}"` : ''}>
    <div class="match-meta">
      <span class="jam num">${store.fmtJamPendek(m.mulai)}</span>
      <span>${esc(m.lapangan || '—')}</span>
      <span>${esc(m.kategori || '')} · ${esc(m.babak || '')}</span>
      ${badgeStatus(m.status)}
    </div>
    <div class="match-rows">
      <div class="match-row${menang1 ? ' win' : ''}"><b>${esc(p1)}${c1 ? ` <small style="color:var(--sub);font-weight:400">· ${esc(c1)}</small>` : ''}</b>
        <span class="sc num${menang1 ? ' win' : ''}">${esc(s1)}</span></div>
      <div class="match-row${menang2 ? ' win' : ''}"><b>${esc(p2)}${c2 ? ` <small style="color:var(--sub);font-weight:400">· ${esc(c2)}</small>` : ''}</b>
        <span class="sc num${menang2 ? ' win' : ''}">${esc(s2)} ${esc(s3)}</span></div>
    </div>
    ${m.status === 'ditunda' || m.status === 'dibatalkan' ? `<div class="match-note">Alasan: ${esc(m.alasan_status || '-')} · menunggu jadwal ulang panitia</div>` : ''}
    ${opts.catatan ? `<div class="match-note">${esc(opts.catatan)}</div>` : ''}
  </${tag}>`;
}

/* ── Bar LANGSUNG (polling) ── */
let liveAwal = Date.now();
function barLive() {
  const dtk = Math.round((Date.now() - liveAwal) / 1000);
  return `<div class="livebar" aria-live="off"><span class="dot" aria-hidden="true"></span> LANGSUNG
    <em>diperbarui ${dtk < 60 ? dtk + ' dtk' : Math.round(dtk / 60) + ' mnt'} lalu</em></div>`;
}
function segarkanBarLive() {
  liveAwal = Date.now();
  const el = document.querySelector('.livebar em');
  if (el) el.textContent = 'baru saja';
}

/* ── Form kecil ── */
function fieldInput(label, name, type = 'text', nilai = '', hint = '') {
  return `<div class="field" data-field="${esc(name)}">
    <label for="f-${esc(name)}">${esc(label)}</label>
    <input id="f-${esc(name)}" name="${esc(name)}" type="${esc(type)}" value="${esc(nilai)}" autocomplete="off">
    ${hint ? `<div class="hint">${esc(hint)}</div>` : ''}
    <div class="err"></div></div>`;
}
function fieldSelect(label, name, opsi, nilai = '') {
  const o = opsi.map(x => `<option value="${esc(x.v)}" ${x.v === nilai ? 'selected' : ''}>${esc(x.t)}</option>`).join('');
  return `<div class="field" data-field="${esc(name)}">
    <label for="f-${esc(name)}">${esc(label)}</label>
    <select id="f-${esc(name)}" name="${esc(name)}">${o}</select>
    <div class="err"></div></div>`;
}
/* Ambil nilai form sederhana dari container. */
function bacaForm(container) {
  const data = {};
  container.querySelectorAll('input[name], select[name], textarea[name]').forEach(el => {
    data[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
  });
  return data;
}
function tampilkanErrorForm(container, detail = []) {
  container.querySelectorAll('.field').forEach(f => f.classList.remove('invalid'));
  detail.forEach(d => {
    const f = container.querySelector(`[data-field="${d.bidang}"]`);
    if (f) { f.classList.add('invalid'); const e = f.querySelector('.err'); if (e) e.textContent = d.masalah; }
  });
}

/* ── Avatar ── */
function avaItem(inisial, fotoUrl) {
  if (fotoUrl) return `<img class="ava" src="${esc(fotoUrl)}" alt="" loading="lazy">`;
  return `<span class="ava" aria-hidden="true">${esc(inisial)}</span>`;
}
