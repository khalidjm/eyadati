import * as L from './logic.js';
import { S } from './store.js';
import { pages, actions } from './registry.js';
import { esc, $ } from './ui.js';
import * as C from './cloud.js';

// Supabase answers in English; these are the ones people meet.
const AR = [
  [/invalid login/i, 'الإيميل أو الرمز غلط.'],
  [/email not confirmed/i, 'لازم تأكد الإيميل أول، من الرسالة اللي وصلتك.'],
  [/already registered|already exists/i, 'هذا الإيميل عنده حساب. سجّل دخول بيه.'],
  [/password.*(6|characters|short|weak)/i, 'الرمز قصير أو ضعيف. خلّيه 8 حروف وأرقام أو أكثر.'],
  [/no account with this email/i, 'ماكو حساب بهذا الإيميل. خلّي الشخص يسوي حساب من البرنامج أول.'],
  [/only a clinic admin can create/i, 'بس مدير عيادة يگدر ينشئ عيادة جديدة. إذا انت موظف، خلّي المدير يضيفك بإيميلك.'],
  [/cannot (demote|remove) yourself/i, 'ما تگدر تشيل نفسك من المدير.'],
  [/failed to fetch|network|load failed/i, 'ماكو إنترنت.'],
];
const ar = e => (AR.find(([re]) => re.test(e.message)) || [0, e.message])[1];
const busy = async (el, fn) => {
  const b = el.querySelector?.('button') || el;
  b.disabled = true;
  try { await fn(); } catch (e) { alert(ar(e)); } finally { b.disabled = false; actions.render(); }
};
export const statusText = () => (C.cloud.error ? `ما تزامن: ${C.cloud.error}`
  : C.cloud.last ? `آخر مزامنة: ${new Date(C.cloud.last).toLocaleTimeString('ar-IQ-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}` : 'ما تزامن بعد');

pages.account = () => {
  const head = `<header class="page-head"><h1>الحساب والمزامنة</h1>${C.role() === 'admin' ? '<a class="btn" href="#/settings">الإعدادات</a>' : ''}</header>`;
  if (!C.enabled) return `${head}<section><p>البرنامج يشتغل على هذا الجهاز بس. حتى تشتغل العيادة على أكثر من جهاز، وكل موظف بحسابه،
    لازم يتربط بسيرفر Supabase مرة وحدة. الخطوات بملف <bdi>supabase/SETUP.md</bdi> ويا البرنامج.</p></section>`;
  if (!C.signedIn()) return `${head}<section><h2>تسجيل الدخول</h2>
    <form class="stack login" data-form="login">
      <label>الإيميل<input name="email" type="email" required autocomplete="username" dir="ltr"></label>
      <label>الرمز<input name="password" type="password" required minlength="8" autocomplete="current-password" dir="ltr"></label>
      <div class="actions"><button class="primary" name="mode" value="in">دخول</button><button name="mode" value="up">حساب جديد</button></div>
    </form><p class="muted">الموظف الجديد يسوي حساب هنا، وبعدها مدير العيادة يضيفه بإيميله.</p></section>`;
  const me = esc(C.cloud.session.user.email);
  if (!C.cloud.clinic) return `${head}<section><div class="row-head"><h2>عياداتك</h2><span class="muted"><bdi dir="ltr">${me}</bdi></span></div>
    <div id="clinics"><p class="muted">يحمّل…</p></div>
    <form class="inline" data-form="new-clinic"><input name="name" required placeholder="اسم عيادة جديدة" value="${esc(S.settings.clinicName)}"><button>إنشاء عيادة</button></form>
    <p class="muted">إنشاء عيادة يرفع كل البيانات الموجودة على هذا الجهاز لها، وانت تصير مديرها.</p>
    <div class="actions"><button class="small" data-act="sign-out">خروج</button></div></section>`;
  const c = C.cloud.clinic;
  return `${head}<section><h2><bdi>${esc(c.name)}</bdi></h2>
    <p><bdi dir="ltr">${me}</bdi> · ${L.ROLES[c.role]}</p><p class="muted" id="acct-status">${statusText()}</p>
    <div class="actions"><button class="small" data-act="sync-now">مزامنة هسه</button><button class="small danger" data-act="sign-out">خروج</button></div></section>
    ${c.role === 'admin' ? `<section><h2>الموظفين</h2><div id="members"><p class="muted">يحمّل…</p></div>
      <form class="inline" data-form="add-member"><input name="email" type="email" required placeholder="إيميل الموظف" dir="ltr">
        <select name="role">${Object.entries(L.ROLES).map(([k, l]) => `<option value="${k}" ${k === 'reception' ? 'selected' : ''}>${l}</option>`).join('')}</select><button>إضافة</button></form>
      <p class="muted">الاستقبال يشوف المراجعين والمواعيد والحالات والدفعات والصرفيات، وما يشوف ملاحظات العمل والأشعة والخطط والوصفات والإيرادات.
        الطبيب يشوف كلشي، بس ما يغيّر الإعدادات وما يشوف سجل التحركات.</p></section>` : ''}`;
};

pages.account.after = async () => {
  const list = $('#clinics'), mem = $('#members');
  try {
    if (list) {
      const rows = await C.myClinics();
      list.innerHTML = rows.length ? `<ul class="list">${rows.map(r => `<li><b class="grow"><bdi>${esc(r.clinics.name)}</bdi></b><span class="muted">${L.ROLES[r.role]}</span>
        <button class="small primary" data-act="open-clinic" data-id="${r.clinic_id}" data-name="${esc(r.clinics.name)}" data-role="${r.role}">فتح</button></li>`).join('')}</ul>`
        : '<p class="empty">ما عندك عيادة بعد. إذا انت موظف، خلّي المدير يضيفك بإيميلك وبعدها حدّث الصفحة.</p>';
    }
    if (mem) {
      const rows = await C.members(), me = C.cloud.session.user.id;
      mem.innerHTML = `<ul class="list">${rows.map(r => `<li><bdi class="grow" dir="ltr">${esc(r.email)}</bdi>
        ${r.user_id === me ? `<span class="muted">${L.ROLES[r.role]} (انت)</span>` : `<select data-change="member-role" data-email="${esc(r.email)}" aria-label="صلاحية ${esc(r.email)}">
          ${Object.entries(L.ROLES).map(([k, l]) => `<option value="${k}" ${k === r.role ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="small danger" data-act="member-del" data-id="${r.user_id}" data-email="${esc(r.email)}">شيل</button>`}</li>`).join('')}</ul>`;
    }
  } catch (e) { (list || mem).innerHTML = `<p class="empty">${esc(ar(e))}</p>`; }
};

actions.login = (f, v) => busy(f, async () => {
  if (v.mode === 'up') {
    if (!await C.signUp(v.email.trim(), v.password)) alert('انبعثت رسالة للإيميل. افتح الرابط اللي بيها، وبعدها ارجع سجّل دخول.');
  } else await C.signIn(v.email.trim(), v.password);
});
actions['new-clinic'] = (f, v) => busy(f, async () => {
  if (confirm(`تنشأ عيادة «${v.name}» وترتفع لها كل البيانات الموجودة على هذا الجهاز (${S.patients.length} مراجع). نكمل؟`)) await C.openClinic({ name: v.name.trim() });
});
actions['open-clinic'] = el => busy(el, async () => {
  const msg = S.patients.length
    ? `بيانات هذا الجهاز (${S.patients.length} مراجع) راح تنمسح وتنزل بدالها بيانات «${el.dataset.name}». إذا تريدها، اضغط إلغاء ونزّل نسخة احتياطية من الإعدادات أول. نكمل؟`
    : `تنزل بيانات «${el.dataset.name}» على هذا الجهاز. نكمل؟`;
  if (confirm(msg)) await C.openClinic({ id: el.dataset.id, name: el.dataset.name, role: el.dataset.role });
});
actions['sign-out'] = el => busy(el, async () => {
  const n = await C.unsent();
  const msg = (n ? `في ${n} تغيير ما ارتفع للسيرفر بعد، وراح يضيع. ` : '') + 'الخروج يمسح بيانات العيادة من هذا الجهاز (تبقى بالسيرفر). نكمل؟';
  if (confirm(msg)) await C.signOut();
});
actions['sync-now'] = el => busy(el, C.sync);
actions['add-member'] = (f, v) => busy(f, () => C.setMember(v.email, v.role));
actions['member-role'] = el => busy(el, () => C.setMember(el.dataset.email, el.value));
actions['member-del'] = el => confirm(`تشيل ${el.dataset.email} من العيادة؟ ما يگدر يفتح بياناتها بعد.`) && busy(el, () => C.removeMember(el.dataset.id));
