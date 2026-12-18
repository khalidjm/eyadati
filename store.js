import * as L from './logic.js';

// The whole clinic is one object in IndexedDB on this device; images are blobs in their own store.
// cloud.js copies changes to Supabase when the clinic signs in; without it everything stays on this device.
export const S = {};
let dbp;
const db = () => dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open('eyadati', 2);
  r.onupgradeneeded = () => {
    const d = r.result;
    for (const n of ['kv', 'img']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n);
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const q = fn(t.objectStore(store));
    t.oncomplete = () => res(q?.result);
    t.onerror = () => rej(t.error);
  });
}

export function replace(next) {
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, L.migrate(next));
  S._v = (S._v || 0) + 1;
}
export async function load() { replace(await tx('kv', 'readonly', st => st.get('state'))); }

// Other tabs (the waiting-room screen) reload when this one saves.
const bc = 'BroadcastChannel' in self ? new BroadcastChannel('eyadati') : null;
let listener = () => {};
export const onChange = fn => { listener = fn; };
if (bc) bc.onmessage = async () => { await load(); listener(true); };

export async function commit() {
  S._v = (S._v || 0) + 1;
  try {
    await tx('kv', 'readwrite', st => st.put(JSON.parse(JSON.stringify(S)), 'state'));
    bc?.postMessage('changed');
  } catch (e) { alert('ما انحفظت التغييرات: ' + e.message); }
  listener();
  afterCommit();
}
let afterCommit = () => {};
export const onCommit = fn => { afterCommit = fn; };
export const kvGet = k => tx('kv', 'readonly', st => st.get(k));
export const kvPut = (k, v) => tx('kv', 'readwrite', st => st.put(v, k));
export const clearImgs = () => tx('img', 'readwrite', st => st.clear());

export const putImg = (id, blob) => tx('img', 'readwrite', st => st.put(blob, id));
// An image missing here (taken on another device) is downloaded once by cloud.js.
let fetchImg = null;
export const onMissingImg = fn => { fetchImg = fn; };
export const localImg = id => tx('img', 'readonly', st => st.get(id));
export const getImg = async id => (await localImg(id)) || (fetchImg && await fetchImg(id).catch(() => null)) || null;
export const allImgs = async () => {
  const keys = await tx('img', 'readonly', st => st.getAllKeys());
  return Promise.all(keys.map(async k => [k, await localImg(k)]));
};

// Activity log. `before` of a delete holds everything needed to restore it.
let author = null; // email of the signed-in person, set by cloud.js
export const setAuthor = e => { author = e; };
export function record(action, label, before = null, after = null, restore = null) {
  S.log.unshift({ id: L.uid(), at: new Date().toISOString(), by: author, action, label, before, after, restore });
  if (S.log.length > 3000) { S.log.sort((a, b) => b.at.localeCompare(a.at)); S.log.length = 3000; }
}
