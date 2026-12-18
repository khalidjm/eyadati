import * as L from './logic.js';
import { S, commit, record, replace, allImgs, putImg } from './store.js';
import { pages, actions } from './registry.js';
import { esc, money, num, query, fld, form, sheet, doctor, patient, fileToDataURL } from './ui.js';

const QUICK = { price: 'أسعار الحالات (المبلغ المتفق عليه)', rx: 'أدوية الوصفة', diseases: 'الأمراض المزمنة', tooth: 'ملاحظات الأسنان' };

pages.settings = () => {
  const s = S.settings, qf = query().get('qf') || 'price';
  const img = (k, label) => `<div class="upload"><span>${label}</span>${s[k] ? `<img src="${esc(s[k])}" alt="">` : '<span class="muted">ماكو</span>'}
    <label class="btn small">رفع<input type="file" accept="image/*" hidden data-change="set-img" data-k="${k}"></label>
    ${s[k] ? `<button class="small danger" data-act="clear-img" data-k="${k}">مسح</button>` : ''}</div>`;
  return `<header class="page-head"><h1>الإعدادات</h1><a class="btn" href="#/log">سجل التحركات</a></header>
    <section><h2>العيادة</h2><div class="grid2">
      ${fld('اسم العيادة', `<input value="${esc(s.clinicName)}" data-change="set" data-k="clinicName">`)}
      ${fld('الهاتف', `<input type="tel" value="${esc(s.clinicPhone)}" data-change="set" data-k="clinicPhone">`)}
      ${fld('العنوان', `<input value="${esc(s.clinicAddress)}" data-change="set" data-k="clinicAddress">`)}
      ${fld('سعر الدولار (د.ع)', `<input type="number" min="1" value="${s.rate}" data-change="set" data-k="rate" data-num="1">`)}</div>
      <p class="muted">سعر الدولار ينطبق على الحالات الجديدة بس. كل حالة قديمة تبقى على سعرها.</p>
      ${img('logo', 'شعار العيادة')}${img('rxHeader', 'رأس الوصفة')}${img('rxFooter', 'أسفل الوصفة')}</section>

    <section><div class="row-head"><h2>الأطباء</h2><button class="primary" data-act="new-doctor">طبيب جديد</button></div>
      ${S.doctors.filter(d => !d.deleted).map(d => `<div class="doc-row"><input type="color" value="${esc(d.color)}" data-change="doc-color" data-id="${d.id}" aria-label="لون ${esc(d.name)}">
        ${d.photo ? `<img class="avatar" src="${esc(d.photo)}" alt="">` : ''}<b class="grow"><bdi>${esc(d.name)}</bdi></b><span class="muted">النسبة ${d.share || 0}%</span>
        <label class="btn small">صورة<input type="file" accept="image/*" hidden data-change="doc-photo" data-id="${d.id}"></label>
        <button class="small" data-act="edit-doctor" data-id="${d.id}">تعديل</button></div>`).join('') || '<p class="empty">ضيف الأطباء حتى تربطهم بالحالات والمواعيد.</p>'}</section>

    <section><h2>خانات المراجع</h2><div class="chips">${Object.entries(L.OPTIONAL_FIELDS).map(([k, l]) =>
      `<label class="chip"><input type="checkbox" data-change="field" data-k="${k}" ${s.fields[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <label class="chip"><input type="checkbox" data-change="set" data-k="healthAlert" data-bool="1" ${s.healthAlert ? 'checked' : ''}> تنبيه أحمر إذا المراجع عنده أمراض مزمنة</label></section>

    <section><h2>أنواع الحالات</h2><ul class="list">${s.caseTypes.map((t, i) => `<li><span class="grow">${esc(t.name)}</span>
      <select data-change="type-cat" data-i="${i}" aria-label="قسم ${esc(t.name)}">${Object.entries(L.CATS).map(([k, l]) => `<option value="${k}" ${t.cat === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="small danger" data-act="del-type" data-i="${i}">حذف</button></li>`).join('')}</ul>
      <form class="inline" data-form="add-type"><input name="name" required placeholder="نوع جديد، مثلاً: فينير"><select name="cat">${Object.entries(L.CATS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button>إضافة</button></form></section>

    <section><h2>أنواع الصرفيات</h2><div class="chips">${s.expenseTypes.map((t, i) => `<span class="chip">${esc(t)} <button class="x" data-act="del-etype" data-i="${i}" aria-label="حذف ${esc(t)}">×</button></span>`).join('')}</div>
      <form class="inline" data-form="add-etype"><input name="name" required placeholder="نوع جديد"><button>إضافة</button></form></section>

    <section><h2>الاختيارات الجاهزة</h2><p class="muted">تطلع من زر «جاهز» يم الخانة. الاسم يطلع بالقائمة، والقيمة هي اللي تنكتب.</p>
      <div class="seg">${Object.entries(QUICK).map(([k, l]) => `<a class="btn small ${k === qf ? 'on' : ''}" href="#/settings?qf=${k}">${l}</a>`).join('')}</div>
      <ul class="list">${(s.quick[qf] || []).map((x, i) => `<li><span class="grow"><b>${esc(x.name)}</b>${x.cat ? ` <span class="tag plain">${esc(x.cat)}</span>` : ''}<br>
        <span class="muted pre">${qf === 'price' ? money(x.value) : esc(x.value)}</span></span>
        <button class="small" data-act="edit-quick" data-f="${qf}" data-i="${i}">تعديل</button></li>`).join('') || '<li class="empty">ماكو اختيارات</li>'}</ul>
      <button data-act="edit-quick" data-f="${qf}">إضافة اختيار</button></section>

    <section><h2>النسخ الاحتياطي</h2>
      <p class="muted">البيانات والصور محفوظة على هذا الجهاز بس. نزّل نسخة كاملة كل أسبوع وخليها بمكان ثاني.</p>
      <div class="actions"><button class="primary" data-act="export">تنزيل نسخة كاملة</button>
        <label class="btn">استرجاع من نسخة<input type="file" accept=".json,application/json" hidden data-change="import"></label>
        <button data-act="csv" data-k="patients">Excel المراجعين</button><button data-act="csv" data-k="payments">Excel الدفعات</button>
        <button data-act="csv" data-k="expenses">Excel الصرفيات</button></div>
      <p class="muted" id="persist"></p></section>`;
};

// ---- simple settings ----
actions.set = async el => {
  const v = el.dataset.bool ? el.checked : el.dataset.num ? num(el.value) : el.value.trim();
  S.settings[el.dataset.k] = v;
  await commit();
};
actions.field = async el => { S.settings.fields[el.dataset.k] = el.checked; await commit(); };
actions['set-img'] = async el => {
  try { S.settings[el.dataset.k] = await fileToDataURL(el.files[0], el.dataset.k === 'logo' ? 400 : 1600); await commit(); }
  catch (e) { alert(e.message); }
};
actions['clear-img'] = async el => { S.settings[el.dataset.k] = ''; await commit(); };

// ---- doctors ----
function doctorForm(d) {
  form(d ? 'تعديل الطبيب' : 'طبيب جديد', `${fld('الاسم', `<input name="name" required value="${esc(d?.name)}">`)}
    ${fld('اللون', `<input name="color" type="color" value="${esc(d?.color || '#0f5f5b')}">`)}
    ${fld('نسبة الطبيب من الربح %', `<input name="share" type="number" min="0" max="100" value="${d?.share || 0}">`)}`,
  v => {
    const x = { name: v.name.trim(), color: v.color, share: num(v.share) };
    if (d) { const before = structuredClone(d); Object.assign(d, x); record('تعديل', `طبيب: ${d.name}`, before, structuredClone(d)); return; }
    const nd = { id: L.uid(), ...x };
    S.doctors.push(nd);
    record('إضافة', `طبيب: ${nd.name}`, null, nd);
  },
  // Kept as deleted so old cases still show who did them.
  d && (() => { d.deleted = true; record('حذف', `طبيب: ${d.name}`, d, null); }));
}
actions['new-doctor'] = () => doctorForm();
actions['edit-doctor'] = el => doctorForm(doctor(el.dataset.id));
actions['doc-color'] = async el => {
  const d = doctor(el.dataset.id), before = d.color;
  d.color = el.value;
  record('تعديل', `لون ${d.name}`, { color: before }, { color: d.color });
  await commit();
};
actions['doc-photo'] = async el => {
  try { doctor(el.dataset.id).photo = await fileToDataURL(el.files[0], 240); await commit(); } catch (e) { alert(e.message); }
};

// ---- lists ----
actions['type-cat'] = async el => { S.settings.caseTypes[+el.dataset.i].cat = el.value; await commit(); };
actions['del-type'] = async el => { if (!confirm('تحذف هذا النوع؟ الحالات القديمة تبقى.')) return; S.settings.caseTypes.splice(+el.dataset.i, 1); await commit(); };
actions['del-etype'] = async el => { S.settings.expenseTypes.splice(+el.dataset.i, 1); await commit(); };
actions['add-type'] = async (f, v) => { S.settings.caseTypes.push({ name: v.name.trim(), cat: v.cat }); await commit(); };
actions['add-etype'] = async (f, v) => { S.settings.expenseTypes.push(v.name.trim()); await commit(); };
actions['edit-quick'] = el => {
  const list = S.settings.quick[el.dataset.f], i = el.dataset.i, x = i !== undefined ? list[+i] : null;
  const price = el.dataset.f === 'price';
  form(x ? 'تعديل الاختيار' : 'اختيار جديد', `${fld('الاسم (يطلع بالقائمة)', `<input name="name" required value="${esc(x?.name)}">`)}
    ${fld(price ? 'السعر (د.ع)' : 'القيمة (اللي تنكتب)', price ? `<input name="value" type="number" min="0" required value="${esc(x?.value)}">` : `<textarea name="value" rows="3" required dir="auto">${esc(x?.value)}</textarea>`)}
    ${fld('الصنف (اختياري، يقسّم القائمة)', `<input name="cat" value="${esc(x?.cat)}" placeholder="${price ? 'حشوات، جراحة' : 'مسكنات، مضادات حيوية'}">`)}`,
  v => { const y = { name: v.name.trim(), value: price ? num(v.value) : v.value.trim(), cat: v.cat.trim() }; x ? Object.assign(x, y) : list.push(y); },
  x && (() => { list.splice(+i, 1); }));
};

// ---- backup ----
const download = (name, blob) => {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
const blobToDataURL = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
actions.export = async () => {
  const images = {};
  for (const [k, b] of await allImgs()) images[k] = await blobToDataURL(b);
  download(`eyadati-${L.isoDate(new Date())}.json`, new Blob([JSON.stringify({ app: 'eyadati', version: 2, state: S, images })], { type: 'application/json' }));
};
actions.import = async el => {
  try {
    const data = JSON.parse(await el.files[0].text());
    const state = data.app === 'eyadati' ? data.state : data; // v1 backups were the bare state
    if (!Array.isArray(state?.patients)) throw new Error('الملف مو نسخة من عيادتي');
    if (!confirm(`النسخة بيها ${state.patients.length} مراجع. تستبدل كل البيانات الحالية بيها؟`)) return;
    for (const [k, url] of Object.entries(data.images || {})) await putImg(k, await (await fetch(url)).blob());
    replace(state);
    record('استرجاع', `نسخة احتياطية: ${state.patients.length} مراجع`);
    await commit();
  } catch (err) { alert('ما گدرت أقرا الملف: ' + err.message); }
};
actions.csv = el => {
  const k = el.dataset.k, cname = id => S.cases.find(c => c.id === id);
  const rows = {
    patients: () => [['الاسم', 'الهاتف', 'الجنس', 'تاريخ الميلاد', 'العنوان', 'المهنة', 'الأمراض', 'الدين']]
      .concat(S.patients.map(p => [p.name, p.phone, p.gender, p.birth, p.address, p.occupation, p.diseases, L.patientDebt(S, p.id)])),
    payments: () => [['التاريخ', 'المراجع', 'الحالة', 'الطبيب', 'المبلغ', 'العملة', 'الطريقة']]
      .concat(S.payments.map(p => { const c = cname(p.caseId); return [p.date, patient(c?.patientId)?.name, c?.title, doctor(c?.doctorId)?.name, p.amount, p.currency, p.method]; })),
    expenses: () => [['التاريخ', 'النوع', 'الوصف', 'المبلغ', 'العملة', 'مدفوعة', 'المراجع']]
      .concat(S.expenses.map(e => [e.date, e.type, e.desc, e.amount, e.currency, e.paid ? 'نعم' : 'دين', patient(cname(e.caseId)?.patientId)?.name])),
  }[k]();
  download(`eyadati-${k}-${L.isoDate(new Date())}.csv`, new Blob([L.csv(rows)], { type: 'text/csv;charset=utf-8' }));
};

// ---- activity log ----
pages.log = () => `<header class="page-head"><h1>سجل التحركات</h1><a class="btn" href="#/settings">الإعدادات</a></header>
  <input class="search" type="search" placeholder="بحث، مثلاً: حذف، أو اسم مراجع" data-input="search" aria-label="بحث">
  <p class="muted">كل إضافة وتعديل وحذف ينسجل هنا وما يتعدل. الحذف ينسترجع من هنا.</p>
  <section>${S.log.length ? `<ul class="list" id="plist">${[...S.log].sort((a, b) => b.at.localeCompare(a.at)).map(x => `<li data-q="${esc(`${x.action} ${x.label} ${x.by || ''}`.toLowerCase())}">
    <span class="tag ${x.action === 'حذف' ? '' : 'plain'}">${esc(x.action)}</span><span class="grow">${esc(x.label)}</span>
    ${x.by ? `<bdi class="muted" dir="ltr">${esc(x.by)}</bdi>` : ''}<span class="muted"><bdi>${new Date(x.at).toLocaleString('ar-IQ-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}</bdi></span>
    ${x.before || x.after ? `<button class="small" data-act="log-detail" data-id="${x.id}">التفاصيل</button>` : ''}
    ${x.restore && !x.restored ? `<button class="small primary" data-act="restore" data-id="${x.id}">استرجاع</button>` : ''}</li>`).join('')}</ul>` : '<p class="empty">بعد ماكو تحركات</p>'}</section>`;

const show = v => v === undefined || v === null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v);
actions['log-detail'] = el => {
  const x = S.log.find(y => y.id === el.dataset.id);
  const rows = x.before && x.after ? L.diff(x.before, x.after) : Object.entries(x.before || x.after).map(([key, v]) => ({ key, before: x.before ? v : undefined, after: x.after ? v : undefined }));
  sheet(esc(x.label), `<div class="scroll"><table class="diff"><thead><tr><th>الخانة</th><th>قبل</th><th>بعد</th></tr></thead><tbody>${rows.map(r =>
    `<tr><td>${esc(r.key)}</td><td class="pre">${esc(show(r.before))}</td><td class="pre">${esc(show(r.after))}</td></tr>`).join('')}</tbody></table></div>`, { wide: true });
};
actions.restore = async el => {
  const x = S.log.find(y => y.id === el.dataset.id);
  if (!confirm(`ترجّع «${x.label}»؟`)) return;
  for (const [k, list] of Object.entries(x.restore)) {
    const have = new Set(S[k].map(y => y.id));
    S[k].push(...list.filter(y => !have.has(y.id)));
  }
  x.restored = true;
  record('استرجاع', x.label);
  await commit();
};
