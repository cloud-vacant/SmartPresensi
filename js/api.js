/* api.js — Klien API tunggal (Tahap 4 §3): GET publik, POST text/plain untuk sisanya. */
'use strict';

const API_URL = localStorage.getItem('pt_api_url') ||
  'https://script.google.com/macros/s/AKfycbxxfd_-rqmq79wtW7Rt1g1VHYWc8QlX-lynKd0fO39GPsDXWbDRhQ2i7JkmJm8r6n_e/exec';

/* Aksi yang selalu POST (login/logout/sesi) — selain itu: beralih ke POST bila ada token. */
const AKSI_POST = new Set(['auth.login', 'auth.logout', 'auth.sesi', 'berkas.unggah']);

/**
 * api('jadwal.list', {event:'E1...', tanggal:'2026-12-30'})
 * api('kehadiran.simpan', {match_id:'M1...', status:'hadir'}, token)
 * Melempar Error dengan .kode untuk ditangkap view.
 */
async function api(action, payload = {}, token = null) {
  let url = API_URL, opts;
  if (token || AKSI_POST.has(action)) {
    opts = {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },   // simple request: tanpa preflight CORS (AK-2)
      body: JSON.stringify({ action, token, ...payload }),
    };
  } else {
    opts = { method: 'GET' };
    const qs = new URLSearchParams({ action, ...payload });
    url += '?' + qs.toString();
  }
  let res;
  try { res = await fetch(url, opts); }
  catch (e) { const err = new Error('Tidak ada koneksi. Periksa internet Anda.'); err.kode = 'JARINGAN'; throw err; }
  if (!res.ok) { const err = new Error('Server bermasalah (' + res.status + '). Coba lagi nanti.'); err.kode = 'HTTP'; throw err; }
  let json;
  try { json = await res.json(); }
  catch (e) { const err = new Error('Layanan sedang sibuk (kuota). Coba lagi beberapa saat.'); err.kode = 'NON_JSON'; throw err; }
  if (!json.ok) {
    const err = new Error(json.error && json.error.pesan ? json.error.pesan : 'Terjadi kesalahan');
    err.kode = json.error ? json.error.kode : 'TAK_DIKENAL';
    err.detail = json.error ? json.error.detail : [];
    throw err;
  }
  return json.data;
}
