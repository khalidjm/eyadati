import * as L from './logic.js';
import { CLOUD } from './config.js';
import { S, commit, replace, kvGet, kvPut, putImg, localImg, clearImgs, onCommit, onMissingImg, setAuthor } from './store.js';

// Sign-in and sync with Supabase through its plain REST endpoints (no library).
// The device keeps working offline; changes go up and come down when there is internet.
export const enabled = !!(CLOUD.url && CLOUD.key);
const LS = 'eyadati-cloud';
export const cloud = JSON.parse(localStorage.getItem(LS) || '{}'); // { session, clinic: {id, name, role}, cursor, last, error }
const save = () => { localStorage.setItem(LS, JSON.stringify(cloud)); setAuthor(cloud.session?.user.email || null); };
setAuthor(cloud.session?.user.email || null);
let status = () => {};
export const onStatus = fn => { status = fn; };
export const role = () => (enabled && cloud.clinic ? cloud.clinic.role : 'admin');
export const signedIn = () => !!cloud.session;

class CloudError extends Error {}
async function api(path, { method = 'GET', body, headers = {}, auth = true, blob } = {}) {
  if (auth) await fresh();
  const r = await fetch(CLOUD.url + path, {
    method,
    headers: { apikey: CLOUD.key, ...(auth ? { Authorization: `Bearer ${cloud.session.access_token}` } : {}),
      ...(body && !blob ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: blob || (body && JSON.stringify(body)),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw Object.assign(new CloudError(e.msg || e.message || e.error_description || e.error || r.statusText), { status: r.status });
  }
  if (!(r.headers.get('content-type') || '').includes('json')) return r.blob();
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

function keep(t) {
  cloud.session = { access_token: t.access_token, refresh_token: t.refresh_token,
    expires_at: Date.now() + t.expires_in * 1000, user: { id: t.user.id, email: t.user.email } };
  save();
}
async function fresh() {
  if (!cloud.session) throw new CloudError('سجّل دخول');
  if (cloud.session.expires_at - 60000 > Date.now()) return;
  try { keep(await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: cloud.session.refresh_token } })); }
  catch (e) { if (e instanceof CloudError && e.status < 500) { cloud.session = null; save(); } throw e; }
}

export async function signIn(email, password) {
  keep(await api('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } }));
}
// Returns false when Supabase wants the email confirmed first.
export async function signUp(email, password) {
  const t = await api('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password } });
  if (t.access_token) { keep(t); return true; }
  return false;
}

export const myClinics = () => api(`/rest/v1/members?select=role,clinic_id,clinics(name)&user_id=eq.${cloud.session.user.id}`);
export const members = () => api(`/rest/v1/members?select=user_id,email,role&clinic_id=eq.${cloud.clinic.id}&order=email`);
export const setMember = (email, r) => api('/rest/v1/rpc/set_member', { method: 'POST', body: { c: cloud.clinic.id, member_email: email, member_role: r } });
export const removeMember = id => api('/rest/v1/rpc/remove_member', { method: 'POST', body: { c: cloud.clinic.id, member: id } });

// New clinic: what is on this device goes up. Existing clinic: this device is emptied and filled from the server.
export async function openClinic({ id, name, role: r }) {
  const isNew = !id;
  if (isNew) { id = await api('/rest/v1/rpc/create_clinic', { method: 'POST', body: { clinic_name: name } }); r = 'admin'; }
  else await wipe();
  cloud.clinic = { id, name, role: r };
  cloud.cursor = null; cloud.error = null;
  save();
  await kvPut('synced', {}); await kvPut('uploaded', {});
  if (isNew && !S.settings.clinicName) { S.settings.clinicName = name; await commit(); }
  await sync();
}

export async function signOut() {
  if (cloud.session) api('/auth/v1/logout', { method: 'POST' }).catch(() => {});
  for (const k of Object.keys(cloud)) delete cloud[k];
  save();
  await wipe();
}
async function wipe() {
  replace({});
  await clearImgs();
  await kvPut('synced', {}); await kvPut('uploaded', {});
  await commit();
}
export const unsent = async () => (cloud.clinic ? L.changes(S, (await kvGet('synced')) || {}).filter(c => L.canWrite(role(), c.kind)).length : 0);

// ---- sync: send local changes, then fetch what others changed ----
let running = false, again = false, timer;
export function sync() {
  if (!enabled || !cloud.session || !cloud.clinic) return Promise.resolve();
  if (running) { again = true; return Promise.resolve(); }
  running = true;
  status('sync');
  // Only one tab syncs at a time; the others get the result through the BroadcastChannel reload.
  const run = () => (navigator.locks ? navigator.locks.request('eyadati-sync', once) : once());
  return run().then(() => { cloud.error = null; cloud.last = new Date().toISOString(); },
    e => { cloud.error = e instanceof CloudError ? e.message : 'ماكو إنترنت'; })
    .finally(() => { save(); running = false; status(); if (again) { again = false; sync(); } });
}

async function once() {
  // Role changed or removed by the admin: start this device over with what the new role may see.
  const [m] = await api(`/rest/v1/members?select=role&clinic_id=eq.${cloud.clinic.id}&user_id=eq.${cloud.session.user.id}`);
  if (!m) throw new CloudError('المدير شالك من هذي العيادة');
  if (m.role !== cloud.clinic.role) { await wipe(); cloud.clinic.role = m.role; cloud.cursor = null; save(); }
  const snap = (await kvGet('synced')) || {};
  let changed = await pull(snap, !cloud.cursor);
  await push(snap);
  changed += await pull(snap, false);
  await kvPut('synced', snap);
  if (changed) await commit();
  await uploadImages();
}

const BATCH = 500;
async function push(snap) {
  const r = role(), list = L.changes(S, snap).filter(c => L.canWrite(r, c.kind));
  // Log entries are only ever added; staff may not overwrite them.
  for (const log of [false, true]) {
    const part = list.filter(c => (c.kind === 'log') === log);
    for (let i = 0; i < part.length; i += BATCH) {
      const rows = part.slice(i, i + BATCH);
      await api('/rest/v1/records?on_conflict=clinic_id,kind,id', { method: 'POST',
        headers: { Prefer: `resolution=${log && r !== 'admin' ? 'ignore' : 'merge'}-duplicates,return=minimal` },
        body: rows.map(c => ({ clinic_id: cloud.clinic.id, kind: c.kind, id: c.id, data: c.data, deleted: c.deleted })) });
      for (const c of rows) if (c.deleted) delete snap[c.key]; else snap[c.key] = c.json;
      await kvPut('synced', snap); // a later failure must not resend what already went up
    }
  }
}

async function pull(snap, force) {
  // shortcut: re-reads the last minute each time, because a row saved in a slow transaction can carry an earlier time;
  // if a clinic ever writes for longer than that in one go, switch to a server-side sequence.
  let since = cloud.cursor ? new Date(Date.parse(cloud.cursor) - 60000).toISOString() : '1970-01-01T00:00:00Z', n = 0;
  for (;;) {
    const rows = await api(`/rest/v1/records?select=kind,id,data,deleted,updated_at&clinic_id=eq.${cloud.clinic.id}` +
      `&updated_at=gt.${encodeURIComponent(since)}&order=updated_at&limit=1000`);
    n += L.applyRows(S, rows, snap, force, k => L.canWrite(role(), k));
    if (rows.length) { since = rows.at(-1).updated_at; if (!cloud.cursor || since > cloud.cursor) cloud.cursor = since; }
    if (rows.length < 1000) return n;
  }
}

// Images: <clinic>/r/<id> for expense receipts, <clinic>/c/<id> for x-rays and plans (reception cannot open those).
const folder = id => (S.expenses.some(e => e.image === id) ? 'r' : 'c');
async function uploadImages() {
  const done = (await kvGet('uploaded')) || {}; // id → folder, for every file this device knows is on the server
  const used = new Set([...S.images.map(x => x.id), ...S.plans.map(x => x.imageId), ...S.expenses.map(x => x.image)].filter(Boolean));
  for (const id of used) {
    if (done[id] || (folder(id) === 'c' && role() === 'reception')) continue;
    const blob = await localImg(id);
    if (!blob) continue; // taken on another device and not downloaded here
    try {
      await api(`/storage/v1/object/images/${cloud.clinic.id}/${folder(id)}/${id}`, { method: 'POST', blob, headers: { 'Content-Type': blob.type || 'image/jpeg' } });
    } catch (e) { if (!/exist|duplicate/i.test(e.message)) throw e; }
    done[id] = folder(id);
    await kvPut('uploaded', done);
  }
  // Its record was deleted (here or on another device): delete the file too. A restore from the log uploads it again.
  for (const [id, f] of Object.entries(done)) {
    if (used.has(id)) continue;
    try { await api(`/storage/v1/object/images/${cloud.clinic.id}/${f === 'r' ? 'r' : 'c'}/${id}`, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 400 && e.status !== 404) throw e; } // already gone
    delete done[id];
    await kvPut('uploaded', done);
  }
}
onMissingImg(async id => {
  if (!enabled || !cloud.clinic || !navigator.onLine) return null;
  const blob = await api(`/storage/v1/object/authenticated/images/${cloud.clinic.id}/${folder(id)}/${id}`);
  await putImg(id, blob);
  const done = (await kvGet('uploaded')) || {}; done[id] = folder(id); await kvPut('uploaded', done);
  return blob;
});

if (enabled && !location.hash.startsWith('#/screen')) {
  onCommit(() => { clearTimeout(timer); timer = setTimeout(sync, 1500); });
  setInterval(sync, 20000);
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
}
