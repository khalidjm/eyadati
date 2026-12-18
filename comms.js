import * as L from './logic.js';
import { S } from './store.js';
import { pages, actions } from './registry.js';
import { esc, money, today, query } from './ui.js';
import { waSheet } from './appts.js';

const GENDER = { m: 'ذكر', f: 'أنثى' };

function filtered() {
  const q = query(), t = today();
  const debt = q.get('debt') || '', gender = q.get('g') || '', bd = q.get('bd') || '';
  const addr = (q.get('addr') || '').trim().toLowerCase(), job = (q.get('job') || '').trim().toLowerCase();
  const end = n => { const d = new Date(t + 'T00:00'); d.setDate(d.getDate() + n); return L.isoDate(d); };
  const monthEnd = L.isoDate(new Date(+t.slice(0, 4), +t.slice(5, 7), 0));
  return S.patients.filter(p => {
    const dbt = L.patientDebt(S, p.id);
    return (!debt || (debt === 'yes') === dbt > 0) && (!gender || p.gender === gender)
      && (!bd || L.birthdayIn(p.birth, bd === 'week' ? t : t.slice(0, 8) + '01', bd === 'week' ? end(6) : monthEnd))
      && (!addr || (p.address || '').toLowerCase().includes(addr)) && (!job || (p.occupation || '').toLowerCase().includes(job));
  });
}

pages.comms = () => {
  const q = query(), list = filtered();
  const sel = (k, opts) => `<select data-change="go" data-k="${k}">${opts.map(([v, l]) => `<option value="${v}" ${q.get(k) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const debtSum = list.reduce((t, p) => t + L.patientDebt(S, p.id), 0);
  return `<header class="page-head"><h1>التواصل</h1><button class="primary" data-act="wa-bulk">رسالة واتساب للمحددين</button></header>
    <div class="range">
      <label>الديون${sel('debt', [['', 'الكل'], ['yes', 'عليهم ديون'], ['no', 'بدون ديون']])}</label>
      <label>الجنس${sel('g', [['', 'الكل'], ['m', 'ذكور'], ['f', 'إناث']])}</label>
      <label>عيد الميلاد${sel('bd', [['', 'الكل'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر']])}</label>
      <label>العنوان<input type="search" value="${esc(q.get('addr') || '')}" data-change="go" data-k="addr" placeholder="مثلاً: المنصور"></label>
      <label>المهنة<input type="search" value="${esc(q.get('job') || '')}" data-change="go" data-k="job"></label></div>
    <dl class="figures"><div><dt>المراجعين</dt><dd>${list.length}</dd></div><div class="debt"><dt>مجموع ديونهم</dt><dd>${money(debtSum)}</dd></div></dl>
    <section>${list.length ? `<label class="check-all"><input type="checkbox" data-change="check-all" checked> تحديد الكل</label>
      <ul class="list" id="clist">${list.map(p => {
        const cases = L.casesOf(S, p.id), owing = cases.filter(c => L.caseBalance(S, c) > 0);
        return `<li><input type="checkbox" class="pick" value="${p.id}" checked aria-label="تحديد ${esc(p.name)}">
        <span class="grow"><a class="name" href="#/p/${p.id}"><bdi>${esc(p.name)}</bdi></a>
          <span class="muted">${[p.phone && `<bdi class="ltr">${esc(p.phone)}</bdi>`, GENDER[p.gender], p.address && esc(p.address), p.birth && `ميلاد ${L.fmtDate(p.birth)}`].filter(Boolean).map(x => ` · ${x}`).join('')}</span></span>
        ${cases.some(c => c.status === 'open') ? '<span class="tag ok">مستمرة</span>' : ''}
        ${owing.length ? `<span class="tag">${owing.length} كيس · ${money(L.patientDebt(S, p.id))}</span>` : ''}</li>`;
      }).join('')}</ul>` : '<p class="empty">ماكو مراجعين بهالفلتر</p>'}</section>`;
};
actions['check-all'] = el => document.querySelectorAll('#clist .pick').forEach(c => { c.checked = el.checked; });
actions['wa-bulk'] = () => {
  const ids = new Set([...document.querySelectorAll('#clist .pick:checked')].map(c => c.value));
  const list = S.patients.filter(p => ids.has(p.id));
  if (!list.length) return alert('حدد مراجعين أول');
  S.settings.waBulk ??= 'مرحبا {name}، ';
  waSheet(`رسالة لـ ${list.length} مراجع`, list, 'waBulk', p => ({ name: p.name, debt: L.fmt(L.patientDebt(S, p.id)) + ' دينار', clinic: S.settings.clinicName }));
};
