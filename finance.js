import * as L from './logic.js';
import { S, commit, record } from './store.js';
import { pages, actions } from './registry.js';
import { esc, money, usd, amountOf, today, num, patient, doctor, docTag, doctorOptions, query, monthStart, fld, form, saveImage, hydrate, $ } from './ui.js';

const rangeInputs = (from, to) => `<label>من<input type="date" value="${from}" data-change="go" data-k="from"></label>
  <label>إلى<input type="date" value="${to}" data-change="go" data-k="to"></label>`;
// Horizontal bars: one hue, the value printed on each bar.
const bars = (rows, label, value, fmtv) => {
  const max = Math.max(...rows.map(value), 1);
  return rows.length ? `<div class="bars">${rows.map(r => `<div class="bar"><span>${esc(label(r))}</span>
    <span class="track"><span class="fill" style="width:${(value(r) / max * 100).toFixed(1)}%"></span></span><b>${fmtv(value(r))}</b></div>`).join('')}</div>` : '';
};

// ---- revenue ----
pages.revenue = () => {
  const q = query();
  const from = q.get('from') || monthStart(), to = q.get('to') || today(), doctorId = q.get('doc') || '';
  const titles = q.getAll('t');
  const r = L.revenue(S, { from, to, doctorId, titles });
  const dc = doctor(doctorId);
  const usdRows = r.rows.filter(x => x.usd);
  return `<header class="page-head"><h1>الإيرادات</h1></header>
    <div class="range">${rangeInputs(from, to)}<label>الحساب<select data-change="go" data-k="doc">${doctorOptions(doctorId, 'حساب العيادة')}</select></label></div>
    <details class="filter"><summary>أنواع الحالات ${titles.length ? `(${titles.length})` : '(الكل)'}</summary>
      <div class="chips">${S.settings.caseTypes.map(t => `<label class="chip"><input type="checkbox" data-change="types" value="${esc(t.name)}" ${titles.includes(t.name) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('')}</div></details>
    <section><dl class="figures">
      <div><dt>المستلم بالدينار</dt><dd>${money(r.tot.iqd)}</dd></div><div><dt>المستلم بالدولار</dt><dd>${usd(r.tot.usd)}</dd></div>
      <div><dt>صرفيات الحالات</dt><dd>${money(r.tot.exp)}</dd></div><div><dt>الربح</dt><dd>${money(r.tot.profit)}</dd></div>
      <div class="debt"><dt>ديون هاي الحالات</dt><dd>${money(r.tot.debt)}</dd></div></dl>
      <p class="muted">الربح = كل المستلم بعد تحويل الدولار بسعر كل حالة، ناقص صرفيات الحالات.</p></section>
    ${dc ? `<section><h2>حساب ${esc(dc.name)}</h2><div class="range"><label>نسبة الطبيب %<input type="number" min="0" max="100" value="${dc.share || 0}" data-change="share" data-id="${dc.id}" style="max-width:7rem"></label></div>
      <dl class="figures"><div><dt>حصة الطبيب</dt><dd>${money(r.share)}</dd></div><div><dt>حصة العيادة</dt><dd>${money(r.clinicShare)}</dd></div></dl></section>` : ''}
    <section><h2>المستلم حسب نوع الحالة</h2>${bars(r.rows, x => x.title, x => x.total, money) || '<p class="empty">ماكو دفعات بهالفترة</p>'}
      ${usdRows.length ? `<h3 class="muted">بالدولار</h3>${bars(usdRows, x => x.title, x => x.usd, usd)}` : ''}</section>
    ${r.rows.length ? `<section class="scroll"><table><thead><tr><th>نوع الحالة</th><th class="num">الحالات</th><th class="num">دينار</th><th class="num">دولار</th>
      <th class="num">الديون</th><th class="num">الصرفيات</th><th class="num">الربح</th></tr></thead><tbody>${r.rows.map(x => `<tr><td>${esc(x.title)}</td>
      <td class="num">${x.cases.size}</td><td class="num">${money(x.iqd)}</td><td class="num">${usd(x.usd)}</td><td class="num">${money(x.debt)}</td>
      <td class="num">${money(x.exp)}</td><td class="num">${money(x.profit)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    <section><dl class="figures"><div><dt>مراجعين تعالجوا</dt><dd>${r.patients}</dd></div><div><dt>مراجعين جدد</dt><dd>${r.newPatients}</dd></div>
      <div><dt>حالات انفتحت</dt><dd>${r.casesCount}</dd></div></dl></section>
    ${r.pays.length ? `<section><h2>الدفعات</h2><ul class="list">${[...r.pays].sort((a, b) => b.date.localeCompare(a.date)).map(p => {
      const c = S.cases.find(x => x.id === p.caseId);
      return `<li><span class="grow"><a class="name" href="#/p/${c.patientId}"><bdi>${esc(patient(c.patientId)?.name)}</bdi></a>
        <span class="muted"> · ${esc(c.title)} · ${L.fmtDay(p.date)}</span></span>${docTag(c.doctorId)}<b>${amountOf(p.amount, p.currency)}</b></li>`;
    }).join('')}</ul></section>` : ''}`;
};
actions.types = () => {
  const q = query();
  q.delete('t');
  document.querySelectorAll('[data-change=types]:checked').forEach(c => q.append('t', c.value));
  location.hash = `#/revenue?${q}`;
};
actions.share = async el => { doctor(el.dataset.id).share = num(el.value); await commit(); };

// ---- expenses ----
export function expenseForm(e, preset = {}) {
  const v = e || { currency: 'IQD', paid: true, ...preset };
  const c = v.caseId && S.cases.find(x => x.id === v.caseId);
  form(e ? 'تعديل الصرفية' : 'صرفية جديدة', `${c ? `<p class="muted">مربوطة بكيس ${esc(c.title)}: <bdi>${esc(patient(c.patientId)?.name)}</bdi></p>` : ''}<div class="grid2">
    ${fld('النوع', `<select name="type" required>${[...new Set([...S.settings.expenseTypes, v.type].filter(Boolean))].map(t => `<option ${t === v.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`)}
    ${fld('التاريخ', `<input name="date" type="date" required value="${esc(v.date || today())}">`)}
    ${fld('المبلغ', `<input name="amount" type="number" min="0" step="any" required value="${esc(v.amount)}">`)}
    <div class="radios" role="group" aria-label="العملة"><label><input type="radio" name="currency" value="IQD" ${v.currency !== 'USD' ? 'checked' : ''}> دينار</label>
      <label><input type="radio" name="currency" value="USD" ${v.currency === 'USD' ? 'checked' : ''}> دولار</label></div></div>
    ${fld('الوصف (اكتب الجهة حتى تبحث بيها بعدين)', `<input name="desc" value="${esc(v.desc)}" placeholder="مثلاً: زركون وحدة من مختبر النور">`)}
    <div class="radios" role="group" aria-label="الدفع"><label><input type="radio" name="paid" value="1" ${v.paid ? 'checked' : ''}> مدفوعة</label>
      <label><input type="radio" name="paid" value="" ${v.paid ? '' : 'checked'}> دين علينا</label></div>
    ${fld('صورة الوصل', '<input name="receipt" type="file" accept="image/*">')}
    ${v.image ? `<img class="receipt" data-img="${v.image}" alt="صورة الوصل">` : ''}`,
  async (x, fd) => {
    const file = fd.get('receipt');
    const data = { type: x.type, date: x.date, amount: num(x.amount), currency: x.currency, desc: x.desc, paid: !!x.paid };
    if (file?.size) data.image = await saveImage(file);
    if (e) { const before = structuredClone(e); Object.assign(e, data); record('تعديل', `صرفية ${e.type}`, before, structuredClone(e)); return; }
    const ne = { id: L.uid(), caseId: v.caseId || '', rate: c?.rate || S.settings.rate, ...data };
    S.expenses.push(ne);
    record('إضافة', `صرفية ${ne.type} ${ne.amount} ${ne.currency}`, null, ne);
  },
  e && (() => { S.expenses = S.expenses.filter(y => y !== e); record('حذف', `صرفية ${e.type} ${e.amount} ${e.currency}`, e, null, { expenses: [e] }); }));
  hydrate($('#dlg'));
}
actions['new-expense'] = () => expenseForm();
actions['edit-expense'] = el => expenseForm(S.expenses.find(x => x.id === el.dataset.id));

pages.expenses = () => {
  const q = query();
  const from = q.get('from') || monthStart(), to = q.get('to') || today();
  const scope = q.get('scope') || 'all', doctorId = q.get('doc') || '', text = q.get('q') || '';
  const r = L.expenseReport(S, { from, to, scope, doctorId, q: text });
  const usdRows = r.rows.filter(x => x.usd);
  return `<header class="page-head"><h1>الصرفيات</h1><button class="primary" data-act="new-expense">صرفية جديدة</button></header>
    <div class="range">${rangeInputs(from, to)}
      <label>النوع<select data-change="go" data-k="scope">${[['all', 'الكل'], ['general', 'العامة فقط'], ['case', 'صرفيات الحالات فقط']].map(([k, l]) => `<option value="${k}" ${k === scope ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>الطبيب<select data-change="go" data-k="doc">${doctorOptions(doctorId, 'الكل')}</select></label>
      <label>بحث بالوصف<input type="search" value="${esc(text)}" data-change="go" data-k="q" placeholder="اسم المختبر أو المكتب"></label></div>
    <section><dl class="figures"><div><dt>المجموع بالدينار</dt><dd>${money(r.tot.iqd)}</dd></div><div><dt>المجموع بالدولار</dt><dd>${usd(r.tot.usd)}</dd></div>
      <div><dt>الكل بالدينار</dt><dd>${money(r.tot.total)}</dd></div><div class="debt"><dt>ديون علينا</dt><dd>${money(r.tot.debt)}</dd></div></dl></section>
    <section><h2>وين تروح الفلوس</h2>${bars(r.rows, x => x.type, x => x.total, money) || '<p class="empty">ماكو صرفيات بهالفترة</p>'}
      ${usdRows.length ? `<h3 class="muted">بالدولار</h3>${bars(usdRows, x => x.type, x => x.usd, usd)}` : ''}</section>
    ${r.rows.length ? `<section class="scroll"><table><thead><tr><th>النوع</th><th class="num">العدد</th><th class="num">دينار</th><th class="num">دولار</th><th class="num">الديون</th></tr></thead>
      <tbody>${r.rows.map(x => `<tr><td>${esc(x.type)}</td><td class="num">${x.count}</td><td class="num">${money(x.iqd)}</td><td class="num">${usd(x.usd)}</td><td class="num">${money(x.debt)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${r.list.length ? `<section><h2>القائمة</h2><ul class="list">${r.list.map(e => {
      const c = e.caseId && S.cases.find(x => x.id === e.caseId);
      return `<li><span class="grow"><b>${esc(e.type)}</b>${e.desc ? ` · ${esc(e.desc)}` : ''}<span class="muted"> · ${L.fmtDay(e.date)}</span>
        ${c ? `<br><a href="#/p/${c.patientId}" class="muted">كيس ${esc(c.title)}: <bdi>${esc(patient(c.patientId)?.name)}</bdi></a>` : ''}</span>
        ${c ? docTag(c.doctorId) : ''}${e.paid ? '' : '<span class="tag">دين</span>'}${e.image ? '<span class="tag plain">وصل</span>' : ''}
        <b>${amountOf(e.amount, e.currency)}</b><button class="small" data-act="edit-expense" data-id="${e.id}">تعديل</button></li>`;
    }).join('')}</ul></section>` : ''}`;
};
