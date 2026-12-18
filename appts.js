import * as L from './logic.js';
import { S, commit, record } from './store.js';
import { pages, actions } from './registry.js';
import { esc, money, today, patient, pname, doctor, docTag, doctorOptions, activeDoctors, query, fld, form, sheet, healthRisk } from './ui.js';

const sortAppts = list => list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

function waText(a, tpl = S.settings.waTemplate) {
  const p = patient(a.patientId);
  return L.fill(tpl, { name: p?.name || '', day: L.fmtDay(a.date), time: a.time, doctor: doctor(a.doctorId)?.name || '', clinic: S.settings.clinicName || '' }).trim();
}

export function apptList(list, showDate) {
  if (!list.length) return '<p class="empty">ماكو مواعيد</p>';
  return `<ul class="list">${sortAppts(list).map(a => {
    const link = a.status === 'booked' && L.waLink(patient(a.patientId)?.phone, waText(a));
    return `<li class="appt st-${a.status}">
    <span class="time"><bdi>${esc(a.time)}${a.end ? `–${esc(a.end)}` : ''}</bdi></span>
    <span class="grow"><a class="name" href="#/p/${a.patientId}">${pname(a.patientId)}</a>${healthRisk(patient(a.patientId)) ? ' <span class="tag risk">مخاطر صحية</span>' : ''}
      ${showDate ? `<span class="muted"> · ${L.fmtDay(a.date)}</span>` : ''}${a.note ? `<span class="muted"> · ${esc(a.note)}</span>` : ''}</span>
    ${docTag(a.doctorId)}
    <select class="status" data-change="status" data-id="${a.id}" aria-label="حالة الموعد">
      ${Object.entries(L.STATUS).map(([k, v]) => `<option value="${k}" ${k === a.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
    ${link ? `<a class="btn small" href="${esc(link)}" target="_blank" rel="noopener">تذكير</a>` : ''}
    <button class="small" data-act="edit-appt" data-id="${a.id}">تعديل</button></li>`;
  }).join('')}</ul>`;
}

// ---- form ----
export function apptForm(a, preset = {}) {
  const v = a || { ...preset, date: preset.date || today() };
  const pick = v.patientId
    ? `<input type="hidden" name="patientId" value="${v.patientId}"><p class="muted">${pname(v.patientId)}</p>`
    : `${fld('المراجع', `<input name="who" list="plist-dl" placeholder="اكتب الاسم، إذا جديد ينضاف" required autocomplete="off">
        <datalist id="plist-dl">${S.patients.map(p => `<option value="${esc(p.name)}">${esc(p.phone || '')}</option>`).join('')}</datalist>`)}
      ${fld('الهاتف (للمراجع الجديد)', '<input name="phone" type="tel" placeholder="07xx xxx xxxx">')}`;
  form(a ? 'تعديل الموعد' : 'موعد جديد', `${pick}<div class="grid2">
    ${fld('اليوم', `<input name="date" type="date" required value="${esc(v.date)}">`)}
    ${fld('الطبيب', `<select name="doctorId">${doctorOptions(v.doctorId)}</select>`)}
    ${fld('من', `<input name="time" type="time" required value="${esc(v.time || '')}">`)}
    ${fld('إلى', `<input name="end" type="time" value="${esc(v.end || '')}">`)}</div>
    <div class="chips" role="group" aria-label="مدة الموعد">${[15, 30, 45, 60, 90].map(m => `<button type="button" class="chip" data-act="dur" data-min="${m}">${m < 60 ? `${m} دقيقة` : m === 60 ? 'ساعة' : 'ساعة ونص'}</button>`).join('')}</div>
    ${fld('ملاحظة', `<input name="note" value="${esc(v.note)}" placeholder="مثلاً: جلسة زراعة">`)}`,
  x => {
    let pid = x.patientId;
    if (!pid) {
      const name = x.who.trim(), found = S.patients.find(p => p.name === name);
      if (found) pid = found.id;
      else {
        const np = { id: L.uid(), name, phone: x.phone, teeth: {}, created: today() };
        S.patients.push(np); pid = np.id;
        record('إضافة', `مراجع: ${name}`, null, np);
      }
    }
    const data = { patientId: pid, date: x.date, time: x.time, end: x.end, doctorId: x.doctorId, note: x.note };
    if (a) { const before = structuredClone(a); Object.assign(a, data); record('تعديل', `موعد: ${patient(pid)?.name}`, before, structuredClone(a)); return; }
    const na = { id: L.uid(), status: 'booked', ...data };
    S.appts.push(na);
    record('إضافة', `موعد ${na.date} ${na.time}: ${patient(pid)?.name}`, null, na);
  },
  a && (() => { S.appts = S.appts.filter(y => y !== a); record('حذف', `موعد ${a.date} ${a.time}: ${patient(a.patientId)?.name}`, a, null, { appts: [a] }); }));
}
actions['edit-appt'] = el => apptForm(S.appts.find(a => a.id === el.dataset.id));
actions.dur = el => {
  const f = el.closest('form');
  if (!f.elements.time.value) { f.elements.time.focus(); return; }
  f.elements.end.value = L.addMinutes(f.elements.time.value, +el.dataset.min);
};
actions.status = async el => {
  const a = S.appts.find(x => x.id === el.dataset.id), before = a.status;
  a.status = el.value;
  record('تعديل', `حالة موعد ${patient(a.patientId)?.name}: ${L.STATUS[before]} ← ${L.STATUS[a.status]}`, { status: before }, { status: a.status });
  await commit();
};

// ---- today ----
pages.today = () => {
  const d = today();
  const list = S.appts.filter(a => a.date === d);
  const count = st => list.filter(a => a.status === st).length;
  return `<header class="page-head"><div><h1>اليوم</h1><p class="muted">${L.fmtDay(d)}</p></div>
      <div class="actions"><button data-act="wa-day" data-date="${d}">رسائل التذكير</button><a class="btn" href="#/screen" target="_blank">شاشة الانتظار</a>
      <button class="primary" data-act="new-appt" data-date="${d}">موعد جديد</button></div></header>
    <dl class="figures">
      <div><dt>مواعيد اليوم</dt><dd>${list.length}</dd></div>
      <div><dt>بالانتظار</dt><dd>${count('waiting')}</dd></div>
      <div><dt>بالمعالجة</dt><dd>${count('treating')}</dd></div>
      <div><dt>المستلم اليوم</dt><dd>${money(L.revenue(S, { from: d, to: d }).tot.total)}</dd></div>
      <div class="debt"><dt>الديون الكلية</dt><dd>${money(L.totalDebt(S))}</dd></div>
    </dl>
    <section>${apptList(list)}</section>`;
};

// ---- calendar ----
pages.appts = () => {
  const q = query();
  const d = q.get('d') || today(), doc = q.get('doc') || '', search = q.get('q') || '';
  const month = d.slice(0, 7);
  const mine = a => !doc || a.doctorId === doc;
  const first = new Date(month + '-01T00:00'), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 1) % 7; // weeks start on Saturday
  const counts = {};
  for (const a of S.appts) if (a.date.startsWith(month) && mine(a)) counts[a.date] = (counts[a.date] || 0) + 1;
  const shift = n => { const x = new Date(first); x.setMonth(x.getMonth() + n); return L.isoDate(x); };
  const link = (over) => { const p = new URLSearchParams({ d, doc, q: search, ...over }); return `#/appts?${p}`; };
  const cells = Array.from({ length: lead }, () => '<span></span>').concat(Array.from({ length: days }, (_, i) => {
    const day = `${month}-${String(i + 1).padStart(2, '0')}`;
    return `<a href="${link({ d: day })}" class="${day === d ? 'on' : ''} ${day === today() ? 'now' : ''}" aria-label="${L.fmtDay(day)}">
      <b>${i + 1}</b>${counts[day] ? `<span class="count">${counts[day]}</span>` : ''}</a>`;
  }));
  const needle = search.trim().toLowerCase();
  const found = needle && S.appts.filter(a => mine(a) && `${patient(a.patientId)?.name} ${a.note}`.toLowerCase().includes(needle));
  return `<header class="page-head"><h1>المواعيد</h1><div class="actions"><button data-act="wa-day" data-date="${d}">رسائل التذكير</button>
      <button class="primary" data-act="new-appt" data-date="${d}">موعد جديد</button></div></header>
    <div class="range"><label>الطبيب<select data-change="go" data-k="doc">${doctorOptions(doc, 'كل الأطباء')}</select></label>
      <label>بحث بالاسم أو الملاحظة<input type="search" value="${esc(search)}" data-change="go" data-k="q" placeholder="مثلاً: زراعة"></label></div>
    ${found ? `<section><div class="row-head"><h2>نتائج البحث</h2><a href="${link({ q: '' })}">إلغاء البحث</a></div>${apptList(found, true)}</section>` : ''}
    <section class="cal"><div class="row-head"><a class="btn small" href="${link({ d: shift(-1) })}" aria-label="الشهر السابق">السابق</a>
        <h2>${new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { month: 'long', year: 'numeric' }).format(first)}</h2>
        <a class="btn small" href="${link({ d: shift(1) })}" aria-label="الشهر الجاي">الجاي</a></div>
      <div class="cal-grid">${['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'].map(x => `<span class="wd">${x}</span>`).join('')}${cells.join('')}</div>
      <a class="btn small" href="${link({ d: today() })}">اليوم</a></section>
    <section><h2>${L.fmtDay(d)}</h2>${apptList(S.appts.filter(a => a.date === d && mine(a)))}</section>`;
};
actions.go = el => {
  const q = query();
  q.set(el.dataset.k, el.value);
  location.hash = `#/${location.hash.slice(2).split('?')[0]}?${q}`;
};

// ---- WhatsApp list for a day, one tap per message ----
const tplButtons = keys => `<div class="chips">${keys.map(([k, l]) => `<button type="button" class="chip" data-insert="{${k}}">${l}</button>`).join('')}</div>`;
export function waSheet(title, items, tplKey, vars) {
  const render = () => items.map(it => {
    const text = L.fill(S.settings[tplKey], vars(it)).trim(), link = L.waLink(it.phone, text);
    return `<li><span class="grow"><b><bdi>${esc(it.name)}</bdi></b><br><span class="muted pre">${esc(text)}</span></span>
      ${link ? `<a class="btn small primary" href="${esc(link)}" target="_blank" rel="noopener">إرسال</a>` : '<span class="tag">ماكو رقم</span>'}</li>`;
  }).join('');
  const keys = tplKey === 'waTemplate' ? [['name', 'الاسم'], ['day', 'اليوم'], ['time', 'الساعة'], ['doctor', 'الطبيب'], ['clinic', 'العيادة']]
    : [['name', 'الاسم'], ['debt', 'مقدار الدين'], ['clinic', 'العيادة']];
  const d = sheet(title, `<label class="stack"><span class="muted">نص الرسالة</span><textarea rows="3" data-tpl>${esc(S.settings[tplKey])}</textarea></label>
    ${tplButtons(keys)}<p class="muted">اضغط «إرسال» على كل رسالة: ينفتح الواتساب على المراجع والرسالة جاهزة.</p>
    <ul class="list wa-list">${render()}</ul>`, { wide: true });
  const ta = d.querySelector('[data-tpl]'), ul = d.querySelector('.wa-list');
  ta.oninput = () => { S.settings[tplKey] = ta.value; ul.innerHTML = render(); };
  ta.onchange = () => commit();
  d.onclick = e => {
    const b = e.target.closest('[data-insert]');
    if (!b) return;
    ta.setRangeText(b.dataset.insert, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input')); ta.dispatchEvent(new Event('change')); ta.focus();
  };
}
actions['wa-day'] = el => {
  const list = sortAppts(S.appts.filter(a => a.date === el.dataset.date && a.status === 'booked'));
  if (!list.length) return alert('ماكو مواعيد محجوزة بهذا اليوم');
  waSheet(`تذكير مواعيد ${L.fmtDay(el.dataset.date)}`, list.map(a => ({ ...a, name: patient(a.patientId)?.name, phone: patient(a.patientId)?.phone })),
    'waTemplate', a => ({ name: a.name, day: L.fmtDay(a.date), time: a.time, doctor: doctor(a.doctorId)?.name || '', clinic: S.settings.clinicName }));
};

// ---- waiting-room screen (open in its own window on a TV) ----
let screenStep = 0, lastWaiting = new Set();
pages.screen = () => {
  const list = sortAppts(S.appts.filter(a => a.date === today()));
  const docs = activeDoctors().filter(dc => list.some(a => a.doctorId === dc.id));
  const views = [null, ...docs];
  const dc = views[screenStep % views.length];
  const mine = list.filter(a => !dc || a.doctorId === dc.id);
  const col = (st, title) => `<div class="col"><h2>${title}</h2>${mine.filter(a => a.status === st).map(a =>
    `<p><bdi>${esc(patient(a.patientId)?.name)}</bdi>${!dc && doctor(a.doctorId) ? `<small> · ${esc(doctor(a.doctorId).name)}</small>` : ''}</p>`).join('') || '<p class="muted">—</p>'}</div>`;
  const waiting = new Set(list.filter(a => a.status === 'waiting').map(a => a.id));
  if ([...waiting].some(id => !lastWaiting.has(id))) chime();
  lastWaiting = waiting;
  return `<div class="screen"><header>${S.settings.logo ? `<img src="${esc(S.settings.logo)}" alt="">` : ''}<h1>${esc(S.settings.clinicName || 'العيادة')}</h1>
      ${dc ? `<div class="doc-big">${dc.photo ? `<img src="${esc(dc.photo)}" alt="">` : ''}<span>${esc(dc.name)}</span></div>` : ''}</header>
    <div class="cols">${col('waiting', 'بالانتظار')}${col('treating', 'جاري المعالجة')}</div></div>`;
};
let audio;
function chime() {
  try {
    audio ||= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 1.2);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 1.2);
  } catch { /* sound is optional */ }
}
setInterval(() => { if (location.hash.startsWith('#/screen')) { screenStep++; actions.render(); } }, 12000);
