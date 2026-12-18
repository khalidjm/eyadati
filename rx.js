import * as L from './logic.js';
import { S, record } from './store.js';
import { pages, actions } from './registry.js';
import { esc, today, patient, fld, quickBtn, form, clinicHeader, printHTML } from './ui.js';

const GENDER = { m: 'ذكر', f: 'أنثى' };

export function rxForm(patientId) {
  const p = patient(patientId);
  form(`وصفة: <bdi>${esc(p.name)}</bdi>`, `${fld(`الأدوية ${quickBtn('rx', 'text')}`, '<textarea name="text" rows="8" required dir="auto"></textarea>')}
    <div class="radios" role="group" aria-label="حجم الورقة"><label><input type="radio" name="size" value="A5" checked> A5</label><label><input type="radio" name="size" value="A4"> A4</label></div>`,
  v => {
    const r = { id: L.uid(), patientId, date: today(), text: v.text.trim(), size: v.size };
    S.rx.push(r);
    record('إضافة', `وصفة: ${p.name}`, null, r);
    setTimeout(() => printRx(r), 50);
  }, null, { saveLabel: 'حفظ وطباعة' });
}

function printRx(r) {
  const p = patient(r.patientId) || {}, s = S.settings;
  printHTML(`${s.rxHeader ? `<img class="rx-band" src="${esc(s.rxHeader)}" alt="">` : clinicHeader()}
    <div class="rx-meta"><span>الاسم: <b><bdi>${esc(p.name)}</bdi></b></span>${p.gender ? `<span>الجنس: ${GENDER[p.gender]}</span>` : ''}
      ${p.birth ? `<span>العمر: ${L.ageText(p.birth)}</span>` : ''}<span>التاريخ: ${L.fmtDate(r.date)}</span></div>
    <div class="rx-body"><b class="rx-sign" dir="ltr">Rx</b><div class="pre" dir="auto">${esc(r.text)}</div></div>
    ${s.rxFooter ? `<img class="rx-band" src="${esc(s.rxFooter)}" alt="">` : ''}`, r.size || 'A5');
}
actions['print-rx'] = el => printRx(S.rx.find(r => r.id === el.dataset.id));

// Archive of every printed prescription, searchable by patient or drug.
pages.rx = () => {
  const list = [...S.rx].sort((a, b) => b.date.localeCompare(a.date));
  return `<header class="page-head"><h1>الوصفات</h1></header>
    <input class="search" type="search" placeholder="بحث باسم المراجع أو الدواء" data-input="search" aria-label="بحث">
    <section>${list.length ? `<ul class="list" id="plist">${list.map(r => `<li data-q="${esc(`${patient(r.patientId)?.name} ${r.text}`.toLowerCase())}">
      <span class="grow"><a class="name" href="#/p/${r.patientId}"><bdi>${esc(patient(r.patientId)?.name || 'محذوف')}</bdi></a>
        <span class="muted"> · ${L.fmtDay(r.date)}</span><br><span class="muted pre">${esc(r.text)}</span></span>
      <button class="small" data-act="print-rx" data-id="${r.id}">طباعة</button></li>`).join('')}</ul>` : '<p class="empty">ماكو وصفات بعد. تنكتب من صفحة المراجع.</p>'}</section>`;
};
