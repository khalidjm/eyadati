import * as L from './logic.js';
import { load, onChange } from './store.js';
import { cloud, role, onStatus, sync, enabled } from './cloud.js';
import { pages, actions } from './registry.js';
import { $, hydrate } from './ui.js';
import './patients.js';
import './appts.js';
import './finance.js';
import './rx.js';
import './comms.js';
import './settings.js';
import './draw.js';
import { statusText } from './account.js';

const TAB = { p: 'patients', log: 'settings', account: 'settings' };
function render() {
  const route = location.hash.replace(/^#\//, '').split('?')[0].split('/');
  const r = role(), hidden = L.HIDDEN_PAGES[r] || [];
  let page = pages[route[0]] ? route[0] : 'today';
  if (page === 'settings' && r !== 'admin') page = 'account';
  if (hidden.includes(page)) page = 'today';
  document.body.dataset.role = r;
  $('#sync').hidden = !(enabled && cloud.clinic);
  document.querySelectorAll('.nav a:not(#sync)').forEach(a => { a.hidden = hidden.includes(a.getAttribute('href').slice(2)); });
  const y = page === document.body.dataset.page ? scrollY : 0;
  document.body.dataset.page = page;
  $('#main').innerHTML = pages[page](route[1]);
  hydrate($('#main'));
  pages[page].after?.();
  const tab = TAB[page] || page;
  document.querySelectorAll('.nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === `#/${tab}`));
  if (page === 'settings') navigator.storage?.persisted?.().then(ok => {
    const el = $('#persist');
    if (el) el.textContent = ok ? 'المتصفح ثبّت التخزين لهذا البرنامج.' : 'المتصفح ممكن يمسح البيانات إذا امتلأ الجهاز. ثبّت البرنامج على الشاشة الرئيسية ونزّل نسخ احتياطية.';
  });
  scrollTo(0, y);
}
actions.render = render;
actions.close2 = () => $('#dlg2').close();

// One listener per event type; elements name their handler with data-act, data-change, data-input or data-form.
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el, e);
});
document.addEventListener('change', e => { const a = actions[e.target.dataset.change]; if (a) a(e.target, e); });
document.addEventListener('input', e => { const a = actions[e.target.dataset.input]; if (a) a(e.target, e); });
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  actions[f.dataset.form](f, Object.fromEntries(new FormData(f, e.submitter)));
});
document.addEventListener('dragover', e => { if (e.target.closest('[data-drop]')) e.preventDefault(); });
document.addEventListener('drop', e => {
  const el = e.target.closest('[data-drop]');
  if (el) { e.preventDefault(); actions.drop(el, e); }
});
addEventListener('hashchange', render);
onChange(render);
onStatus(state => {
  const el = $('#sync');
  el.hidden = !(enabled && cloud.clinic);
  el.textContent = state === 'sync' ? 'يزامن…' : cloud.error ? `ما تزامن: ${cloud.error}` : 'متزامن';
  el.classList.toggle('bad', !!cloud.error && state !== 'sync');
  const st = $('#acct-status');
  if (st) st.textContent = state === 'sync' ? 'يزامن…' : statusText();
});

await load();
navigator.storage?.persist?.();
render();
sync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
