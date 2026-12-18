import * as L from './logic.js';
import { S, getImg, putImg, commit } from './store.js';

export const $ = s => document.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = n => `${L.fmt(n)} د.ع`;
export const usd = n => `<bdi dir="ltr">$${L.fmt(n)}</bdi>`;
export const amountOf = (amount, currency) => currency === 'USD' ? usd(amount) : money(amount);
export const today = () => L.isoDate(new Date());
export const num = v => Number(v) || 0;
export const patient = id => S.patients.find(p => p.id === id);
export const pname = id => `<bdi>${esc(patient(id)?.name || 'محذوف')}</bdi>`;
export const doctor = id => S.doctors.find(d => d.id === id);
export const activeDoctors = () => S.doctors.filter(d => !d.deleted);
export const query = () => new URLSearchParams(location.hash.split('?')[1]);
export const monthStart = () => today().slice(0, 8) + '01';
export const healthRisk = p => S.settings.healthAlert && p?.diseases?.trim();

export function docTag(id) {
  const d = doctor(id);
  if (!d) return '';
  return `<span class="doc" style="--c:${esc(d.color || '#0f5f5b')}">${d.photo ? `<img src="${esc(d.photo)}" alt="">` : ''}<bdi>${esc(d.name)}</bdi></span>`;
}
export const doctorOptions = (sel, empty = 'بدون طبيب') =>
  `<option value="">${empty}</option>${S.doctors.filter(d => !d.deleted || d.id === sel)
    .map(d => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}`;
export const caseTypeOptions = sel => {
  const types = S.settings.caseTypes;
  const groups = Object.entries(L.CATS).map(([k, label]) => {
    const items = types.filter(t => t.cat === k);
    return items.length ? `<optgroup label="${label}">${items.map(t => `<option ${t.name === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const extra = sel && !types.some(t => t.name === sel) ? `<option selected>${esc(sel)}</option>` : '';
  return `<option value="">اختار</option>${extra}${groups}`;
};
export const catOf = title => S.settings.caseTypes.find(t => t.name === title)?.cat || 'dental';

// ---- dialogs ----
export const fld = (label, input, cls = '') => `<label class="${cls}"><span>${label}</span>${input}</label>`;
export const quickBtn = (field, target) => S.settings.quick[field]
  ? `<button type="button" class="small quick" data-act="quick" data-field="${field}" data-target="${target}" title="اختيارات جاهزة">جاهز</button>` : '';

// One modal form. onSave(values, formData) may mutate S; commit() runs after it.
export function form(title, body, onSave, onDelete, { wide = false, saveLabel = 'حفظ' } = {}) {
  const d = $('#dlg');
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<form method="dialog"><h2>${title}</h2>${body}
    <div class="actions"><button class="primary" value="ok">${saveLabel}</button><button value="cancel" formnovalidate>إلغاء</button>
    ${onDelete ? '<button class="danger" value="del" formnovalidate>حذف</button>' : ''}</div></form>`;
  const f = d.querySelector('form');
  f.onsubmit = async e => {
    const v = e.submitter?.value;
    if (v === 'cancel') return;
    e.preventDefault();
    if (v === 'del') { if (!confirm('متأكد من الحذف؟')) return; await onDelete(); }
    else { const fd = new FormData(f); if (await onSave(Object.fromEntries(fd), fd) === false) return; }
    d.close();
    await commit();
  };
  d.showModal();
  return f;
}

// Read-only modal for previews and lists.
export function sheet(title, body, { wide = false } = {}) {
  const d = $('#dlg2');
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<div class="sheet"><div class="row-head"><h2>${title}</h2><button data-act="close2">إغلاق</button></div><div class="sheet-body">${body}</div></div>`;
  d.showModal();
  hydrate(d);
  return d;
}

// Quick options picker: inserts the chosen value into the target field of the open form.
export function pickQuick(field, onPick) {
  const items = S.settings.quick[field] || [];
  const groups = Map.groupBy ? Map.groupBy(items, x => x.cat || 'عام') : items.reduce((m, x) => m.set(x.cat || 'عام', [...(m.get(x.cat || 'عام') || []), x]), new Map());
  const body = items.length ? [...groups].map(([cat, list]) => `<h3 class="muted">${esc(cat)}</h3><div class="chips">${list.map(x =>
    `<button type="button" class="chip" data-act="pick" data-i="${items.indexOf(x)}">${esc(x.name)}</button>`).join('')}</div>`).join('')
    : '<p class="empty">ماكو اختيارات. ضيفها من الإعدادات، الاختيارات الجاهزة.</p>';
  const d = sheet('اختيارات جاهزة', body);
  d.onclick = e => {
    const b = e.target.closest('[data-act=pick]');
    if (!b) return;
    onPick(items[+b.dataset.i]);
    d.close();
  };
}

// ---- images ----
const urls = new Map();
export async function imgURL(id) {
  if (!urls.has(id)) { const b = await getImg(id); if (b) urls.set(id, URL.createObjectURL(b)); }
  return urls.get(id);
}
export function hydrate(root = document) {
  root.querySelectorAll('img[data-img]:not([src])').forEach(async el => { const u = await imgURL(el.dataset.img); if (u) el.src = u; });
}
// Shrinks photos to at most 1800px so years of x-rays fit on the device.
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('الملف مو صورة')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
export async function saveImage(file, max = 1800) {
  const c = await shrink(file, max);
  const id = L.uid();
  await putImg(id, await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)));
  return id;
}
// Logos and letterheads live inside settings as PNG data URLs (keeps transparency).
export const fileToDataURL = async (file, max = 1200) => (await shrink(file, max)).toDataURL('image/png');

// ---- printing ----
export function clinicHeader() {
  const s = S.settings;
  return `<header class="p-head">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}<div><b>${esc(s.clinicName || 'العيادة')}</b>
    <span>${[s.clinicAddress, s.clinicPhone && `<bdi dir="ltr">${esc(s.clinicPhone)}</bdi>`].filter(Boolean).join(' · ')}</span></div></header>`;
}
export async function printHTML(html, size = 'A4') {
  const box = $('#print');
  box.innerHTML = html;
  $('#page-size').textContent = `@page { size: ${size}; margin: 12mm; }`;
  await Promise.all([...box.querySelectorAll('img[data-img]')].map(async el => { el.src = await imgURL(el.dataset.img) || ''; }));
  await Promise.all([...box.querySelectorAll('img')].map(el => el.complete ? 0 : new Promise(r => { el.onload = el.onerror = r; })));
  window.print();
}
