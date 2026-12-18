// Pure logic, no DOM: tested by test.mjs with node.
export const uid = () => crypto.randomUUID();
export const isoDate = d => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
export const fmt = n => new Intl.NumberFormat('ar-IQ-u-nu-latn').format(Math.round(n || 0));
export const fmtDay = d => new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00'));
export const fmtDate = d => new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d + 'T00:00'));
export const fill = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

export const CATS = { dental: 'الأسنان', cosmetic: 'التجميل', general: 'عام' };
export const STATUS = { booked: 'محجوز', waiting: 'بالانتظار', treating: 'بالمعالجة', done: 'انتهى', postponed: 'مؤجل', missed: 'ما حضر' };
export const OPTIONAL_FIELDS = { address: 'العنوان', gender: 'الجنس', occupation: 'المهنة', email: 'الإيميل', education: 'التحصيل الدراسي', marital: 'الحالة الزوجية' };

const t = (name, cat = 'dental') => ({ name, cat });
const q = (name, value, cat = '') => ({ name, value, cat });
export const defaults = () => ({
  settings: {
    clinicName: '', clinicPhone: '', clinicAddress: '', logo: '', rxHeader: '', rxFooter: '',
    rate: 1500,
    waTemplate: 'مرحبا {name}، نذكّرك بموعدك يوم {day} الساعة {time}. {clinic}',
    fields: { address: true, gender: true, occupation: false, email: false, education: false, marital: false },
    healthAlert: true,
    caseTypes: [
      t('فحص'), t('تنظيف'), t('حشوة'), t('حشوة جذر'), t('قلع'), t('قلع جراحي'), t('تاج'), t('جسر'), t('فينير'), t('تبييض'),
      t('تقويم'), t('زراعة'), t('طقم'), t('هايدرافيشل', 'cosmetic'), t('ليزر', 'cosmetic'), t('بوتوكس', 'cosmetic'), t('فلر', 'cosmetic'),
      t('ميزوثيرابي', 'cosmetic'), t('بلازما', 'cosmetic'), t('استشارة', 'general'),
    ],
    expenseTypes: ['مواد عامة', 'أجهزة', 'صيانة', 'فاتورة كهرباء', 'إيجار', 'رواتب', 'عمل مختبر', 'زراعة', 'مواد تجميل'],
    quick: {
      price: [],
      rx: [
        q('بروفين', 'Ibuprofen 400 mg\nحبة كل 8 ساعات بعد الأكل', 'مسكنات'),
        q('بونستان', 'Mefenamic acid 500 mg\nحبة كل 8 ساعات بعد الأكل', 'مسكنات'),
        q('فولتارين', 'Diclofenac 50 mg\nحبة كل 12 ساعة بعد الأكل', 'مسكنات'),
        q('أموكسيسيلين', 'Amoxicillin 500 mg\nحبة كل 8 ساعات لمدة 5 أيام', 'مضادات حيوية'),
        q('أوكمنتين', 'Amoxicillin/Clavulanate 1 g\nحبة كل 12 ساعة لمدة 5 أيام', 'مضادات حيوية'),
        q('فلاجيل', 'Metronidazole 500 mg\nحبة كل 8 ساعات لمدة 5 أيام', 'مضادات حيوية'),
        q('غسول كلورهكسيدين', 'Chlorhexidine 0.12% mouthwash\nمضمضة مرتين باليوم', 'غسول'),
      ],
      diseases: ['ضغط', 'سكر', 'أمراض قلب', 'ربو', 'حساسية بنسلين', 'حمل', 'مميعات دم', 'صرع', 'أمراض كبد'].map(x => q(x, x)),
      tooth: ['حشوة بيضاء', 'حشوة جذر', 'قلع', 'قلع جراحي', 'تاج', 'جسر', 'فينير', 'زراعة', 'تنظيف'].map(x => q(x, x)),
    },
  },
  doctors: [], patients: [], cases: [], payments: [], expenses: [], appts: [], rx: [], plans: [], notes: [], images: [], log: [],
});

// Brings saved data of any older version up to the current shape.
export function migrate(raw) {
  const d = defaults();
  const s = { ...d, ...(raw || {}) };
  s.settings = { ...d.settings, ...(raw?.settings || {}) };
  s.settings.fields = { ...d.settings.fields, ...(raw?.settings?.fields || {}) };
  s.settings.quick = { ...d.settings.quick, ...(raw?.settings?.quick || {}) };
  for (const k of Object.keys(d)) if (k !== 'settings' && !Array.isArray(s[k])) s[k] = [];
  for (const c of s.cases) {
    c.rate ||= s.settings.rate;
    // v2 kept work notes and images inside the case; they are separate records so reception can be kept from them
    for (const n of c.notes || []) s.notes.push({ ...n, caseId: c.id });
    for (const im of c.images || []) s.images.push({ ...im, caseId: c.id });
    delete c.notes; delete c.images;
    c.canals ||= [];
    c.status ||= 'open';
    c.cat ||= s.settings.caseTypes.find(x => x.name === c.title)?.cat || 'dental';
    if (c.labCost) {
      s.expenses.push({ id: uid(), date: c.date, type: 'عمل مختبر', desc: '', amount: c.labCost, currency: 'IQD', rate: c.rate, paid: true, caseId: c.id });
      delete c.labCost;
    }
  }
  for (const p of s.payments) p.currency ||= 'IQD';
  for (const a of s.appts) if (a.status === 'arrived') a.status = 'waiting';
  for (const p of s.patients) { p.teeth ||= {}; p.created ||= isoDate(new Date()); }
  return s;
}

export const toIQD = (amount, currency, rate) => currency === 'USD' ? amount * rate : amount;
export const expIQD = e => toIQD(e.amount, e.currency, e.rate);

// Lookup tables built once per data version (s._v), so lists of thousands stay fast.
const memo = new WeakMap();
export function index(s) {
  const m = memo.get(s);
  if (m && m.v === s._v) return m.data;
  const cases = new Map(s.cases.map(c => [c.id, c]));
  const paid = new Map(), exp = new Map(), byPatient = new Map(), notes = new Map(), images = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const n of s.notes) push(notes, n.caseId, n);
  for (const im of s.images) push(images, im.caseId, im);
  for (const l of notes.values()) l.sort((a, b) => a.date.localeCompare(b.date));
  for (const p of s.payments) {
    const c = cases.get(p.caseId);
    paid.set(p.caseId, (paid.get(p.caseId) || 0) + toIQD(p.amount, p.currency, c?.rate || s.settings.rate));
  }
  for (const e of s.expenses) if (e.caseId) exp.set(e.caseId, (exp.get(e.caseId) || 0) + expIQD(e));
  for (const c of s.cases) push(byPatient, c.patientId, c);
  const data = { cases, paid, exp, byPatient, notes, images };
  memo.set(s, { v: s._v, data });
  return data;
}
export const payIQD = (s, p) => toIQD(p.amount, p.currency, index(s).cases.get(p.caseId)?.rate || s.settings.rate);
export const paidFor = (s, caseId) => index(s).paid.get(caseId) || 0;
export const caseExpenses = (s, caseId) => index(s).exp.get(caseId) || 0;
export const caseBalance = (s, c) => c.price - paidFor(s, c.id);
export const casesOf = (s, pid) => index(s).byPatient.get(pid) || [];
export const notesOf = (s, caseId) => index(s).notes.get(caseId) || [];
export const imagesOf = (s, caseId) => index(s).images.get(caseId) || [];
const debtOf = (s, cases) => cases.reduce((t, c) => t + Math.max(0, caseBalance(s, c)), 0);
export const patientDebt = (s, pid) => debtOf(s, casesOf(s, pid));
export const totalDebt = s => debtOf(s, s.cases);

// Revenue in [from, to], from payments entered on case sheets.
export function revenue(s, { from, to, doctorId = '', titles = [] }) {
  const I = index(s);
  const ok = c => c && (!doctorId || c.doctorId === doctorId) && (!titles.length || titles.includes(c.title));
  const pays = s.payments.filter(p => p.date >= from && p.date <= to && ok(I.cases.get(p.caseId)));
  const rows = new Map();
  for (const p of pays) {
    const c = I.cases.get(p.caseId);
    if (!rows.has(c.title)) rows.set(c.title, { title: c.title, cases: new Set(), iqd: 0, usd: 0, total: 0, debt: 0, exp: 0, profit: 0 });
    const r = rows.get(c.title);
    r.cases.add(c.id);
    p.currency === 'USD' ? r.usd += p.amount : r.iqd += p.amount;
    r.total += payIQD(s, p);
  }
  const tot = { iqd: 0, usd: 0, total: 0, debt: 0, exp: 0, profit: 0 };
  for (const r of rows.values()) {
    for (const id of r.cases) { const c = I.cases.get(id); r.debt += Math.max(0, caseBalance(s, c)); r.exp += caseExpenses(s, id); }
    r.profit = r.total - r.exp;
    for (const k of Object.keys(tot)) tot[k] += r[k];
  }
  const doc = s.doctors.find(d => d.id === doctorId);
  const share = doc ? tot.profit * (doc.share || 0) / 100 : 0;
  return {
    rows: [...rows.values()].sort((a, b) => b.total - a.total), tot, pays, share, clinicShare: tot.profit - share,
    patients: new Set(pays.map(p => I.cases.get(p.caseId).patientId)).size,
    newPatients: s.patients.filter(p => p.created >= from && p.created <= to).length,
    casesCount: s.cases.filter(c => c.date >= from && c.date <= to && ok(c)).length,
  };
}

// Expenses in [from, to]; scope: all | case | general.
export function expenseReport(s, { from, to, scope = 'all', doctorId = '', q = '' }) {
  const I = index(s), needle = q.trim().toLowerCase();
  const list = s.expenses.filter(e => e.date >= from && e.date <= to
    && (scope === 'all' || (scope === 'case') === !!e.caseId)
    && (!doctorId || I.cases.get(e.caseId)?.doctorId === doctorId)
    && (!needle || `${e.type} ${e.desc}`.toLowerCase().includes(needle)));
  const rows = new Map();
  const tot = { count: 0, iqd: 0, usd: 0, total: 0, debt: 0 };
  for (const e of list) {
    if (!rows.has(e.type)) rows.set(e.type, { type: e.type, count: 0, iqd: 0, usd: 0, total: 0, debt: 0 });
    const r = rows.get(e.type), v = expIQD(e);
    for (const x of [r, tot]) {
      x.count++; e.currency === 'USD' ? x.usd += e.amount : x.iqd += e.amount; x.total += v;
      if (!e.paid) x.debt += v;
    }
  }
  return { list: list.sort((a, b) => b.date.localeCompare(a.date)), rows: [...rows.values()].sort((a, b) => b.total - a.total), tot };
}

export function age(birth, now = new Date()) {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00');
  let m = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth();
  if (now.getDate() < b.getDate()) m--;
  return m < 0 ? null : { y: Math.floor(m / 12), m: m % 12 };
}
export const ageText = birth => {
  const a = age(birth);
  if (!a) return '';
  return a.m ? `${a.y} سنة و${a.m} ${a.m > 2 && a.m < 11 ? 'أشهر' : 'شهر'}` : `${a.y} سنة`;
};

// Next birthday falls within [from, to] (YYYY-MM-DD, same year or wrapping into next).
export function birthdayIn(birth, from, to) {
  if (!birth) return false;
  const md = birth.slice(5);
  for (const y of [from.slice(0, 4), to.slice(0, 4)]) { const d = `${y}-${md}`; if (d >= from && d <= to) return true; }
  return false;
}

// Top-level fields that differ, for the activity log.
export function diff(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys].filter(k => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]))
    .map(k => ({ key: k, before: before?.[k], after: after?.[k] }));
}

// Iraqi phone as typed (07xx, +964, Arabic-Indic digits) -> wa.me number, or '' if not usable.
export function waNumber(phone) {
  let d = String(phone || '').replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '964' + d.slice(1);
  else if (d.length === 10 && d.startsWith('7')) d = '964' + d;
  return d.length >= 11 ? d : '';
}
export const waLink = (phone, text) => {
  const n = waNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : '';
};

export const addMinutes = (time, min) => {
  const [h, m] = time.split(':').map(Number), x = (h * 60 + m + min) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

// CSV that Excel opens with Arabic intact (BOM + quoted cells).
export const csv = rows => '\ufeff' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');

// FDI numbering, quadrants as the dentist faces the patient.
export const QUADRANTS = [
  [18, 17, 16, 15, 14, 13, 12, 11], [21, 22, 23, 24, 25, 26, 27, 28],
  [48, 47, 46, 45, 44, 43, 42, 41], [31, 32, 33, 34, 35, 36, 37, 38],
];
export const PRIMARY = [[55, 54, 53, 52, 51], [61, 62, 63, 64, 65], [85, 84, 83, 82, 81], [71, 72, 73, 74, 75]];

// ---- cloud sync: every record is a row (kind, id); `snap` holds the JSON last agreed with the server ----
export const KINDS = ['doctors', 'patients', 'cases', 'payments', 'expenses', 'appts', 'rx', 'plans', 'notes', 'images', 'log'];
export function flatten(s) {
  const m = new Map([['settings/settings', s.settings]]);
  for (const k of KINDS) for (const x of s[k]) m.set(`${k}/${x.id}`, x);
  return m;
}
// What changed on this device since the last agreement with the server.
export function changes(s, snap) {
  const out = [], flat = flatten(s);
  for (const [key, x] of flat) {
    const json = JSON.stringify(x);
    if (snap[key] !== json) { const [kind, id] = key.split('/'); out.push({ key, kind, id, data: x, deleted: false, json }); }
  }
  for (const key of Object.keys(snap)) if (!flat.has(key)) { const [kind, id] = key.split('/'); out.push({ key, kind, id, data: null, deleted: true }); }
  return out;
}
// Applies server rows. A record changed here and not yet sent keeps the local version (it is sent next and wins),
// unless `force` (first download into an empty device).
// Kinds this person may not write never count as pending (their local edits are never sent).
export function applyRows(s, rows, snap, force = false, writable = () => true) {
  const flat = flatten(s);
  let n = 0;
  for (const r of rows) {
    const key = `${r.kind}/${r.id}`, local = flat.get(key);
    const pending = writable(r.kind) && (local ? snap[key] !== JSON.stringify(local) : key in snap);
    if (pending && !force) continue;
    // Each pull re-reads the last minute: a row this device already has is no change (else sync never settles).
    if (r.deleted ? !local && !(key in snap) : snap[key] === JSON.stringify(r.data) && snap[key] === JSON.stringify(local)) continue;
    // Update the object in place: an open form holds it and saves into it.
    const into = (o, d) => { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, d); };
    if (r.kind === 'settings') { if (r.data) into(s.settings, r.data); }
    else {
      const list = s[r.kind], i = list.findIndex(x => x.id === r.id);
      if (r.deleted) { if (i >= 0) list.splice(i, 1); }
      else if (i >= 0) into(list[i], r.data); else list.push(r.data);
    }
    if (r.deleted) delete snap[key]; else snap[key] = JSON.stringify(r.data);
    n++;
  }
  return n;
}

// What each role may open. Must match can_read / can_write in supabase/schema.sql (the server enforces it).
export const ROLES = { admin: 'المدير', doctor: 'طبيب', reception: 'استقبال' };
export const canWrite = (role, kind) => role === 'admin' || (role === 'doctor' ? !['settings', 'doctors'].includes(kind)
  : ['patients', 'appts', 'cases', 'payments', 'expenses', 'log'].includes(kind));
export const HIDDEN_PAGES = { doctor: ['log'], reception: ['revenue', 'rx', 'log'] };
