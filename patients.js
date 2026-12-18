import * as L from './logic.js';
import { S, commit, record } from './store.js';
import { pages, actions } from './registry.js';
import {
  esc, money, amountOf, today, num, patient, pname, doctor, docTag, doctorOptions, caseTypeOptions, catOf, healthRisk,
  fld, quickBtn, form, sheet, pickQuick, saveImage, clinicHeader, printHTML,
} from './ui.js';
import { apptForm, apptList } from './appts.js';
import { expenseForm } from './finance.js';
import { rxForm } from './rx.js';
import { plansSection, chartHTML } from './draw.js';

const GENDER = { m: 'ذكر', f: 'أنثى' };
const lastActivity = p => L.casesOf(S, p.id).reduce((m, c) => c.date > m ? c.date : m, p.created || '');
const healthBadge = p => healthRisk(p) ? `<span class="tag risk" title="${esc(p.diseases)}">مخاطر صحية</span>` : '';

// ---- list ----
pages.patients = () => {
  const list = [...S.patients].sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
  return `<header class="page-head"><h1>المراجعين</h1><button class="primary" data-act="new-patient">مراجع جديد</button></header>
    <input class="search" type="search" placeholder="بحث بالاسم، الرقم، أو ملاحظات العمل" data-input="search" aria-label="بحث">
    <section>${list.length ? `<ul class="list" id="plist">${list.map(p => {
      const cases = L.casesOf(S, p.id);
      const last = [...cases].sort((a, b) => b.date.localeCompare(a.date))[0];
      const debt = L.patientDebt(S, p.id);
      const open = cases.some(c => c.status === 'open');
      const imgs = cases.some(c => L.imagesOf(S, c.id).length);
      const q = [p.name, p.phone, ...cases.flatMap(c => [c.title, c.payNote, ...L.notesOf(S, c.id).map(n => n.text)])].join(' ').toLowerCase();
      return `<li data-q="${esc(q)}">
        <span class="grow"><a class="name" href="#/p/${p.id}"><bdi>${esc(p.name)}</bdi></a>
          ${last ? `<span class="muted"> · ${esc(last.title)}${L.notesOf(S, last.id).at(-1) ? ` · ${esc(L.notesOf(S, last.id).at(-1).text.slice(0, 60))}` : ''}</span>` : ''}</span>
        ${last ? docTag(last.doctorId) : ''}${healthBadge(p)}
        ${open ? '<span class="tag ok">مستمرة</span>' : ''}${debt ? `<span class="tag">باقي ${money(debt)}</span>` : ''}
        ${imgs ? '<span class="tag plain">صور</span>' : ''}</li>`;
    }).join('')}</ul>` : '<p class="empty">بعد ماكو مراجعين. ضيف أول مراجع.</p>'}</section>`;
};
actions.search = el => {
  const q = el.value.trim().toLowerCase();
  document.querySelectorAll('#plist > li').forEach(li => { li.hidden = q && !li.dataset.q.includes(q); });
};

// ---- patient form ----
export function patientForm(p) {
  const f = S.settings.fields, v = p || {};
  const opt = (k, html) => f[k] ? html : '';
  form(p ? 'تعديل المراجع' : 'مراجع جديد', `<div class="grid2">
    ${fld('الاسم', `<input name="name" required value="${esc(v.name)}" autocomplete="off">`)}
    ${fld('رقم الهاتف', `<input name="phone" type="tel" value="${esc(v.phone)}" placeholder="07xx xxx xxxx">`)}
    ${fld('تاريخ الميلاد', `<input name="birth" type="date" value="${esc(v.birth)}">`)}
    ${opt('gender', fld('الجنس', `<select name="gender"><option value="">—</option>${Object.entries(GENDER).map(([k, l]) => `<option value="${k}" ${v.gender === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`))}
    ${opt('address', fld('العنوان', `<input name="address" value="${esc(v.address)}">`))}
    ${opt('occupation', fld('المهنة', `<input name="occupation" value="${esc(v.occupation)}">`))}
    ${opt('email', fld('الإيميل', `<input name="email" type="email" dir="ltr" value="${esc(v.email)}">`))}
    ${opt('education', fld('التحصيل الدراسي', `<input name="education" value="${esc(v.education)}">`))}
    ${opt('marital', fld('الحالة الزوجية', `<input name="marital" value="${esc(v.marital)}">`))}</div>
    ${fld(`الأمراض المزمنة والأدوية ${quickBtn('diseases', 'diseases')}`, `<textarea name="diseases" rows="2" placeholder="ضغط، سكر، حساسية…">${esc(v.diseases)}</textarea>`)}
    ${fld('ملاحظات عامة', `<textarea name="notes" rows="2">${esc(v.notes)}</textarea>`)}`,
  x => {
    if (p) { const before = structuredClone(p); Object.assign(p, x); record('تعديل', `مراجع: ${p.name}`, before, structuredClone(p)); return; }
    const np = { id: L.uid(), teeth: {}, created: today(), ...x };
    S.patients.push(np);
    record('إضافة', `مراجع: ${np.name}`, null, np);
    location.hash = `#/p/${np.id}`;
  },
  p && (() => {
    const cases = L.casesOf(S, p.id), ids = new Set(cases.map(c => c.id));
    const bundle = {
      patients: [p], cases, ...Object.fromEntries(['payments', 'expenses', 'notes', 'images'].map(k => [k, S[k].filter(x => ids.has(x.caseId))])),
      appts: S.appts.filter(a => a.patientId === p.id), rx: S.rx.filter(r => r.patientId === p.id), plans: S.plans.filter(r => r.patientId === p.id),
    };
    for (const [k, list] of Object.entries(bundle)) { const del = new Set(list); S[k] = S[k].filter(x => !del.has(x)); }
    record('حذف', `مراجع: ${p.name}`, p, null, bundle);
    location.hash = '#/patients';
  }), { wide: true });
}
actions['new-patient'] = () => patientForm();
actions['edit-patient'] = el => patientForm(patient(el.dataset.id));

actions.quick = el => {
  const f = el.closest('form'), input = f.elements[el.dataset.target];
  pickQuick(el.dataset.field, item => {
    if (input.tagName === 'TEXTAREA') {
      const sep = el.dataset.field === 'diseases' ? '، ' : '\n';
      input.value = input.value.trim() ? `${input.value.trim()}${sep}${item.value}` : item.value;
    } else input.value = item.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

// ---- patient page ----
let primary = false; // dentition shown on the chart
pages.p = id => {
  const p = patient(id);
  if (!p) return '<p class="empty">المراجع مو موجود</p>';
  const f = S.settings.fields;
  const chat = L.waLink(p.phone, `مرحبا ${p.name}`);
  const cases = [...L.casesOf(S, id)].sort((a, b) => b.date.localeCompare(a.date));
  const debt = L.patientDebt(S, id);
  const info = [p.phone && `<bdi class="ltr">${esc(p.phone)}</bdi>`, L.ageText(p.birth), f.gender && GENDER[p.gender],
    f.address && p.address && esc(p.address), f.occupation && p.occupation && esc(p.occupation)].filter(Boolean).join(' · ');
  const rxs = S.rx.filter(r => r.patientId === id).sort((a, b) => b.date.localeCompare(a.date));
  return `<header class="page-head"><div><h1><bdi>${esc(p.name)}</bdi> ${healthBadge(p)}</h1><p class="muted">${info}</p></div>
      <div class="actions">${chat ? `<a class="btn" href="${esc(chat)}" target="_blank" rel="noopener">واتساب</a>` : ''}
      <button data-act="new-appt" data-patient="${id}">موعد</button><button class="clinical" data-act="new-rx" data-id="${id}">وصفة</button>
      <button data-act="edit-patient" data-id="${id}">تعديل</button></div></header>
    ${p.diseases?.trim() ? `<section class="${healthRisk(p) ? 'risk-box' : ''}"><h2>الأمراض المزمنة</h2><p>${esc(p.diseases)}</p></section>` : ''}
    ${p.notes ? `<section><h2>ملاحظات</h2><p class="muted pre">${esc(p.notes)}</p></section>` : ''}
    <section><div class="row-head"><h2>خطة العلاج</h2>
        <div class="seg" role="group" aria-label="نوع الأسنان"><button class="small ${primary ? '' : 'on'}" data-act="dentition" data-v="0">دائمية</button><button class="small ${primary ? 'on' : ''}" data-act="dentition" data-v="1">لبنية</button></div></div>
      ${chartHTML(p, cases, primary)}
      <div class="clinical">${plansSection(p)}</div>
    </section>
    <section><div class="row-head"><h2>الحالات والدفعات</h2><button class="primary" data-act="new-case" data-id="${id}">حالة جديدة</button></div>
      ${debt ? `<p><span class="tag">مجموع الباقي ${money(debt)}</span></p>` : ''}
      ${cases.length ? cases.map(caseCard).join('') : '<p class="empty">ماكو حالات</p>'}
    </section>
    <section><div class="row-head"><h2>المواعيد</h2><button data-act="new-appt" data-patient="${id}">موعد جديد</button></div>
      ${apptList(S.appts.filter(a => a.patientId === id), true)}</section>
    ${rxs.length ? `<section><h2>الوصفات</h2><ul class="list">${rxs.map(r => `<li><span class="grow">${L.fmtDate(r.date)} · <span class="muted">${esc(r.text.split('\n')[0])}</span></span>
      <button class="small" data-act="print-rx" data-id="${r.id}">طباعة</button></li>`).join('')}</ul></section>` : ''}`;
};
actions.dentition = el => { primary = el.dataset.v === '1'; actions.render(); };

function caseCard(c) {
  const paid = L.paidFor(S, c.id), left = c.price - paid, exp = L.caseExpenses(S, c.id);
  const pays = S.payments.filter(x => x.caseId === c.id).sort((a, b) => a.date.localeCompare(b.date));
  const exps = S.expenses.filter(x => x.caseId === c.id), notes = L.notesOf(S, c.id);
  return `<article class="case" data-drop="${c.id}">
    <div class="case-head"><h3>${esc(c.title)} ${c.teeth ? `<bdi class="muted ltr">${esc(c.teeth)}</bdi>` : ''}</h3>
      <span class="badges">${docTag(c.doctorId)}<span class="tag ${c.status === 'open' ? 'ok' : 'plain'}">${c.status === 'open' ? 'مستمرة' : 'منتهية'}</span>
      ${left > 0 ? '<span class="tag">مديونة</span>' : ''}<span class="muted">${L.fmtDay(c.date)}</span></span></div>
    <dl class="figures"><div><dt>المتفق عليه</dt><dd>${money(c.price)}</dd></div><div><dt>المدفوع</dt><dd>${money(paid)}</dd></div>
      <div class="${left > 0 ? 'debt' : ''}"><dt>${left < 0 ? 'دفع زيادة' : 'الباقي'}</dt><dd>${money(Math.abs(left))}</dd></div>
      ${exp ? `<div><dt>الصرفيات</dt><dd>${money(exp)}</dd></div>` : ''}</dl>
    ${c.payNote ? `<p class="muted pre">${esc(c.payNote)}</p>` : ''}
    ${pays.length ? `<ul class="rows">${pays.map(x => `<li>${L.fmtDay(x.date)} · ${amountOf(x.amount, x.currency)} · ${x.method === 'card' ? 'بطاقة' : 'كاش'}
      <button class="small danger" data-act="del-pay" data-id="${x.id}">حذف</button></li>`).join('')}</ul>` : ''}
    ${exps.length ? `<ul class="rows">${exps.map(x => `<li>صرفية: ${esc(x.type)}${x.desc ? ` · ${esc(x.desc)}` : ''} · ${amountOf(x.amount, x.currency)}${x.paid ? '' : ' · <span class="tag">دين</span>'}
      <button class="small" data-act="edit-expense" data-id="${x.id}">تعديل</button></li>`).join('')}</ul>` : ''}
    <div class="actions"><button class="small primary" data-act="new-pay" data-id="${c.id}">إضافة دفعة</button>
      <button class="small" data-act="new-case-expense" data-id="${c.id}">إضافة صرفية</button>
      <button class="small" data-act="print-receipt" data-id="${c.id}">طباعة وصل</button></div>
    ${c.canals.length ? `<table class="canals"><thead><tr><th>القناة</th><th>الطول</th><th>الماستر والنظام</th></tr></thead><tbody>${c.canals.map(k =>
      `<tr><td>${esc(k.name)}</td><td><bdi>${esc(k.len)}</bdi></td><td><bdi>${esc(k.file)}</bdi></td></tr>`).join('')}</tbody></table>` : ''}
    <div class="notes-log clinical"><div class="row-head"><h4>ملاحظات العمل</h4><button class="small" data-act="new-note" data-id="${c.id}">إضافة ملاحظة</button></div>
      ${notes.length ? `<ul class="rows">${notes.map(n => `<li><b>${L.fmtDay(n.date)}</b> <span class="pre grow">${esc(n.text)}</span>
        <button class="small" data-act="edit-note" data-id="${c.id}" data-n="${n.id}">تعديل</button></li>`).join('')}</ul>` : ''}</div>
    <div class="thumbs clinical">${L.imagesOf(S, c.id).map(im => `<button class="thumb" data-act="view-img" data-id="${c.id}" data-img-id="${im.id}" aria-label="عرض الصورة">
      <img data-img="${im.id}" alt="" style="--rot:${im.rot || 0}deg"></button>`).join('')}
      <label class="thumb add">رفع صور<input type="file" accept="image/*" multiple hidden data-change="upload" data-id="${c.id}"></label></div>
    <div class="actions"><button class="small" data-act="edit-case" data-id="${c.id}">تعديل الحالة</button>
      <button class="small" data-act="new-appt" data-patient="${c.patientId}" data-doctor="${c.doctorId || ''}">تحديد موعد</button>
      <button class="small" data-act="print-case" data-id="${c.id}">طباعة الكيس</button></div>
  </article>`;
}

// ---- case form ----
const canalRow = (k = {}) => `<div class="canal"><input name="cname" placeholder="القناة، مثلاً MB1" value="${esc(k.name)}" aria-label="القناة">
  <input name="clen" placeholder="الطول (mm)" dir="ltr" value="${esc(k.len)}" aria-label="الطول"><input name="cfile" placeholder="الماستر والنظام" dir="ltr" value="${esc(k.file)}" aria-label="الماستر والنظام">
  <button type="button" class="small danger" data-act="del-canal" aria-label="حذف القناة">×</button></div>`;
actions['add-canal'] = el => el.insertAdjacentHTML('beforebegin', canalRow());
actions['del-canal'] = el => el.closest('.canal').remove();

const byId = (list, id) => S[list].find(x => x.id === id);
export function caseForm(c, patientId) {
  const v = c || { date: today(), status: 'open', canals: [] };
  form(c ? 'تعديل الحالة' : 'حالة جديدة', `<div class="grid2">
    ${fld('نوع الحالة', `<select name="title" required>${caseTypeOptions(v.title)}</select>`)}
    ${fld('الطبيب', `<select name="doctorId">${doctorOptions(v.doctorId)}</select>`)}
    ${fld('الأسنان أو المنطقة', `<input name="teeth" value="${esc(v.teeth)}" placeholder="36 37">`)}
    ${fld(`المبلغ المتفق عليه (د.ع) ${quickBtn('price', 'price')}`, `<input name="price" type="number" min="0" step="any" required value="${esc(v.price)}">`)}
    ${fld('التاريخ', `<input name="date" type="date" required value="${esc(v.date)}">`)}
    ${fld('الحالة', `<select name="status"><option value="open" ${v.status === 'open' ? 'selected' : ''}>مستمرة</option><option value="done" ${v.status === 'done' ? 'selected' : ''}>منتهية</option></select>`)}</div>
    ${fld('ملاحظات الدفع (اتفاق، عرض، أقساط)', `<textarea name="payNote" rows="2">${esc(v.payNote)}</textarea>`)}
    <details ${v.canals.length ? 'open' : ''}><summary>قياسات القنوات (حشوة الجذر)</summary>
      ${v.canals.map(canalRow).join('')}<button type="button" class="small" data-act="add-canal">إضافة قناة</button></details>
    ${c ? '' : fld('أول ملاحظة عمل', '<textarea name="firstNote" rows="2"></textarea>')}`,
  (x, fd) => {
    const canals = fd.getAll('cname').map((name, i) => ({ name, len: fd.getAll('clen')[i], file: fd.getAll('cfile')[i] })).filter(k => k.name || k.len || k.file);
    const data = { title: x.title, cat: catOf(x.title), doctorId: x.doctorId, teeth: x.teeth, price: num(x.price), date: x.date, status: x.status, payNote: x.payNote, canals };
    if (c) { const before = structuredClone(c); Object.assign(c, data); record('تعديل', `كيس ${c.title}: ${patient(c.patientId)?.name}`, before, structuredClone(c)); return; }
    const nc = { id: L.uid(), patientId, rate: S.settings.rate, ...data };
    if (x.firstNote?.trim()) S.notes.push({ id: L.uid(), caseId: nc.id, date: x.date, text: x.firstNote.trim() });
    S.cases.push(nc);
    record('إضافة', `كيس ${nc.title}: ${patient(patientId)?.name}`, null, nc);
  },
  c && (() => {
    const bundle = { cases: [c], ...Object.fromEntries(['payments', 'expenses', 'notes', 'images'].map(k => [k, S[k].filter(x => x.caseId === c.id)])) };
    for (const [k, list] of Object.entries(bundle)) { const del = new Set(list); S[k] = S[k].filter(x => !del.has(x)); }
    record('حذف', `كيس ${c.title}: ${patient(c.patientId)?.name}`, c, null, bundle);
  }), { wide: true });
}
actions['new-case'] = el => caseForm(null, el.dataset.id);
actions['edit-case'] = el => caseForm(byId('cases', el.dataset.id));

// ---- payments ----
function paymentForm(c) {
  form(`دفعة: ${esc(c.title)}`, `
    ${fld('المبلغ', `<input name="amount" type="number" min="0.01" step="any" required value="${Math.max(0, L.caseBalance(S, c)) || ''}">`)}
    <div class="radios" role="group" aria-label="العملة"><label><input type="radio" name="currency" value="IQD" checked> دينار</label>
      <label><input type="radio" name="currency" value="USD"> دولار <span class="muted">(1$ = ${L.fmt(c.rate)} د.ع لهذي الحالة)</span></label></div>
    ${fld('التاريخ', `<input name="date" type="date" required value="${today()}">`)}
    <div class="radios" role="group" aria-label="طريقة الدفع"><label><input type="radio" name="method" value="cash" checked> كاش</label><label><input type="radio" name="method" value="card"> بطاقة</label></div>`,
  v => {
    const p = { id: L.uid(), caseId: c.id, date: v.date, method: v.method, currency: v.currency, amount: num(v.amount) };
    S.payments.push(p);
    record('إضافة', `دفعة ${p.amount} ${p.currency}: ${patient(c.patientId)?.name}`, null, p);
  });
}
actions['new-pay'] = el => paymentForm(byId('cases', el.dataset.id));
actions['del-pay'] = async el => {
  const p = byId('payments', el.dataset.id);
  if (!confirm('تحذف هاي الدفعة؟')) return;
  S.payments = S.payments.filter(x => x !== p);
  record('حذف', `دفعة ${p.amount} ${p.currency}`, p, null, { payments: [p] });
  await commit();
};
actions['new-case-expense'] = el => { const c = byId('cases', el.dataset.id); expenseForm(null, { caseId: c.id, type: 'عمل مختبر', date: today() }); };

// ---- work notes ----
function noteForm(c, n) {
  const who = patient(c.patientId)?.name;
  form(n ? 'تعديل الملاحظة' : 'ملاحظة عمل', `${fld('التاريخ', `<input name="date" type="date" required value="${esc(n?.date || today())}">`)}
    ${fld('الملاحظة', `<textarea name="text" rows="4" required>${esc(n?.text)}</textarea>`)}`,
  v => {
    if (n) { const before = structuredClone(n); Object.assign(n, v); record('تعديل', `ملاحظة عمل: ${who}`, before, structuredClone(n)); return; }
    const nn = { id: L.uid(), caseId: c.id, ...v };
    S.notes.push(nn);
    record('إضافة', `ملاحظة عمل: ${who}`, null, nn);
  },
  n && (() => { S.notes = S.notes.filter(x => x !== n); record('حذف', `ملاحظة عمل: ${who}`, n, null, { notes: [n] }); }));
}
actions['new-note'] = el => noteForm(byId('cases', el.dataset.id));
actions['edit-note'] = el => noteForm(byId('cases', el.dataset.id), byId('notes', el.dataset.n));

// ---- teeth ----
function toothForm(p, t) {
  form(`السن ${t}`, fld(`الملاحظة ${quickBtn('tooth', 'note')}`, `<textarea name="note" rows="3" placeholder="مثلاً: قلع 25,000">${esc(p.teeth?.[t])}</textarea>`) + '<p class="muted">اتركها فارغة حتى تنمسح</p>',
    v => {
      const before = structuredClone(p.teeth);
      p.teeth ||= {};
      v.note.trim() ? p.teeth[t] = v.note.trim() : delete p.teeth[t];
      record('تعديل', `خطة العلاج، السن ${t}: ${p.name}`, before, structuredClone(p.teeth));
    });
}
actions.tooth = el => toothForm(patient(el.dataset.id), el.dataset.t);

// ---- images ----
async function addImages(c, files) {
  const ids = [];
  for (const f of files) {
    try { ids.push(await saveImage(f)); } catch (e) { alert(`${f.name}: ${e.message}`); }
  }
  S.images.push(...ids.map(id => ({ id, caseId: c.id, rot: 0 })));
  if (ids.length) { record('إضافة', `${ids.length} صورة: ${patient(c.patientId)?.name}`); await commit(); }
}
actions.upload = el => addImages(byId('cases', el.dataset.id), [...el.files]);
actions.drop = (el, e) => addImages(byId('cases', el.dataset.drop), [...e.dataTransfer.files].filter(f => f.type.startsWith('image/')));

actions['view-img'] = el => {
  const c = byId('cases', el.dataset.id), im = byId('images', el.dataset.imgId);
  let zoom = 1;
  const d = sheet('صورة', `<div class="viewer"><img data-img="${im.id}" alt="" style="--rot:${im.rot}deg"></div>
    <div class="actions"><button data-v="zoom-in">تكبير</button><button data-v="zoom-out">تصغير</button><button data-v="rotate">تدوير</button>
    <button data-v="draw">رسم عليها</button><button class="danger" data-v="delete">حذف الصورة</button></div>`, { wide: true });
  const img = d.querySelector('.viewer img');
  d.onclick = async e => {
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v === 'zoom-in' || v === 'zoom-out') { zoom = Math.max(1, Math.min(5, zoom + (v === 'zoom-in' ? 0.5 : -0.5))); img.style.setProperty('--zoom', zoom); }
    if (v === 'rotate') { im.rot = ((im.rot || 0) + 90) % 360; img.style.setProperty('--rot', `${im.rot}deg`); await commit(); }
    if (v === 'draw') { d.close(); actions.openDraw({ patientId: c.patientId, imageId: im.id, rot: im.rot, title: `رسم على صورة ${c.title}` }); }
    if (v === 'delete' && confirm('تحذف الصورة من الكيس؟')) {
      S.images = S.images.filter(x => x !== im);
      record('حذف', `صورة من كيس ${c.title}: ${patient(c.patientId)?.name}`, im, null, { images: [im] });
      d.close(); await commit();
    }
  };
};

// ---- printing ----
const patientLine = p => [`<b><bdi>${esc(p.name)}</bdi></b>`, p.gender && GENDER[p.gender], L.ageText(p.birth), p.phone && `<bdi dir="ltr">${esc(p.phone)}</bdi>`].filter(Boolean).join(' · ');
actions['print-receipt'] = el => {
  const c = byId('cases', el.dataset.id), p = patient(c.patientId);
  const pays = S.payments.filter(x => x.caseId === c.id).sort((a, b) => a.date.localeCompare(b.date));
  const paid = L.paidFor(S, c.id);
  printHTML(`${clinicHeader()}<h1 class="p-title">وصل قبض</h1><p>${patientLine(p)}</p>
    <p>${esc(c.title)} ${c.teeth ? `<bdi>${esc(c.teeth)}</bdi>` : ''} ${doctor(c.doctorId) ? `· ${esc(doctor(c.doctorId).name)}` : ''}</p>
    <table><thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th></tr></thead><tbody>${pays.map(x =>
      `<tr><td>${L.fmtDate(x.date)}</td><td>${amountOf(x.amount, x.currency)}</td><td>${x.method === 'card' ? 'بطاقة' : 'كاش'}</td></tr>`).join('')}</tbody></table>
    <dl class="figures"><div><dt>المبلغ الكلي</dt><dd>${money(c.price)}</dd></div><div><dt>المدفوع</dt><dd>${money(paid)}</dd></div>
      <div><dt>الباقي</dt><dd>${money(Math.max(0, c.price - paid))}</dd></div></dl>
    <p class="muted">تاريخ الطباعة: ${L.fmtDate(today())}</p>`, 'A5');
};
// For referral: no money on it.
actions['print-case'] = el => {
  const c = byId('cases', el.dataset.id), p = patient(c.patientId);
  printHTML(`${clinicHeader()}<h1 class="p-title">${esc(c.title)} ${c.teeth ? `<bdi>${esc(c.teeth)}</bdi>` : ''}</h1>
    <p>${patientLine(p)}</p>${p.diseases ? `<p><b>الأمراض المزمنة:</b> ${esc(p.diseases)}</p>` : ''}
    <p>${doctor(c.doctorId) ? `الطبيب: ${esc(doctor(c.doctorId).name)} · ` : ''}${L.fmtDate(c.date)}</p>
    ${c.canals.length ? `<table><thead><tr><th>القناة</th><th>الطول</th><th>الماستر والنظام</th></tr></thead><tbody>${c.canals.map(k =>
      `<tr><td>${esc(k.name)}</td><td>${esc(k.len)}</td><td>${esc(k.file)}</td></tr>`).join('')}</tbody></table>` : ''}
    <h2>ملاحظات العمل</h2><ul>${L.notesOf(S, c.id).map(n => `<li><b>${L.fmtDate(n.date)}:</b> <span class="pre">${esc(n.text)}</span></li>`).join('')}</ul>
    <div class="p-imgs">${L.imagesOf(S, c.id).map(im => `<img data-img="${im.id}" alt="" style="--rot:${im.rot || 0}deg">`).join('')}</div>`);
};
actions['new-rx'] = el => rxForm(el.dataset.id);
actions['new-appt'] = el => apptForm(null, { date: el.dataset.date, patientId: el.dataset.patient, doctorId: el.dataset.doctor });
