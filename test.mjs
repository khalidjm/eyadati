// Run: node test.mjs
import assert from 'node:assert/strict';
import * as L from './logic.js';

// v1 data (labCost on the case, IQD only) migrates into v2
const s = L.migrate({
  patients: [{ id: 'p1', name: 'علي', created: '2026-12-01' }],
  cases: [
    { id: 'c1', patientId: 'p1', title: 'تاج', price: 300000, labCost: 80000, date: '2026-12-01',
      notes: [{ id: 'n2', date: '2026-12-03', text: 'ب' }, { id: 'n1', date: '2026-12-01', text: 'أ' }], images: [{ id: 'i1', rot: 90 }] },
    { id: 'c2', patientId: 'p1', title: 'حشوة', price: 50000, labCost: 0, date: '2026-11-20' },
  ],
  payments: [
    { id: 'a', caseId: 'c1', amount: 100000, date: '2026-12-02', method: 'cash' },
    { id: 'b', caseId: 'c2', amount: 60000, date: '2026-11-20', method: 'card' }, // overpaid
  ],
  appts: [{ id: 'x', status: 'arrived' }],
});
assert.equal(s.expenses.length, 1);
assert.deepEqual([s.expenses[0].caseId, s.expenses[0].amount], ['c1', 80000]);
assert.equal(s.cases[0].labCost, undefined);
assert.equal(s.cases[0].notes, undefined);
assert.deepEqual(L.notesOf(s, 'c1').map(n => n.text), ['أ', 'ب']);
assert.deepEqual(L.imagesOf(s, 'c1'), [{ id: 'i1', rot: 90, caseId: 'c1' }]);
assert.equal(s.appts[0].status, 'waiting');
assert.equal(s.settings.rate, 1500);

assert.equal(L.caseBalance(s, s.cases[0]), 200000);
assert.equal(L.caseBalance(s, s.cases[1]), -10000);
assert.equal(L.patientDebt(s, 'p1'), 200000, 'overpayment on one case does not cancel debt on another');

// a dollar payment counts at the case's own rate, even after the clinic rate changes
s.payments.push({ id: 'u', caseId: 'c1', amount: 10, currency: 'USD', date: '2026-12-05', method: 'cash' });
s.settings.rate = 1400; s._v = 1;
assert.equal(L.caseBalance(s, s.cases[0]), 185000);

s.doctors.push({ id: 'd1', name: 'حامد', share: 40 });
s.cases[0].doctorId = 'd1'; s._v = 2;
const r = L.revenue(s, { from: '2026-12-01', to: '2026-12-31' });
assert.deepEqual([r.tot.iqd, r.tot.usd, r.tot.total, r.tot.exp, r.tot.profit, r.tot.debt], [100000, 10, 115000, 80000, 35000, 185000]);
assert.deepEqual([r.patients, r.newPatients, r.casesCount], [1, 1, 1]);
const rd = L.revenue(s, { from: '2026-12-01', to: '2026-12-31', doctorId: 'd1' });
assert.deepEqual([rd.share, rd.clinicShare], [14000, 21000]);
assert.equal(L.revenue(s, { from: '2026-12-01', to: '2026-12-31', titles: ['حشوة'] }).rows.length, 0);

s.expenses.push({ id: 'e2', date: '2026-12-03', type: 'فاتورة كهرباء', desc: 'أبو المولدة', amount: 200000, currency: 'IQD', paid: false });
s._v = 3;
const e = L.expenseReport(s, { from: '2026-12-01', to: '2026-12-31' });
assert.deepEqual([e.tot.count, e.tot.total, e.tot.debt], [2, 280000, 200000]);
assert.equal(L.expenseReport(s, { from: '2026-12-01', to: '2026-12-31', scope: 'general' }).tot.total, 200000);
assert.equal(L.expenseReport(s, { from: '2026-12-01', to: '2026-12-31', scope: 'case', doctorId: 'd1' }).tot.total, 80000);
assert.equal(L.expenseReport(s, { from: '2026-12-01', to: '2026-12-31', q: 'مولدة' }).tot.count, 1);

assert.deepEqual(L.age('2004-03-20', new Date('2024-12-18')), { y: 20, m: 8 });
assert.equal(L.age('', new Date()), null);
assert.equal(L.birthdayIn('1990-12-20', '2026-12-14', '2026-12-20'), true);
assert.equal(L.birthdayIn('1990-01-02', '2026-12-28', '2027-01-03'), true);
assert.equal(L.birthdayIn('1990-06-02', '2026-12-28', '2027-01-03'), false);
assert.equal(L.addMinutes('18:30', 105), '20:15');
assert.equal(L.fill('مرحبا {name} {x}', { name: 'علي' }), 'مرحبا علي {x}');
assert.deepEqual(L.diff({ a: 1, b: [1] }, { a: 1, b: [1, 2] }).map(d => d.key), ['b']);
assert.equal(L.csv([['a"b', 'ج']]), '\ufeff"a""b","ج"');

assert.equal(L.waNumber('0770 123 4567'), '9647701234567');
assert.equal(L.waNumber('+964 770 123 4567'), '9647701234567');
assert.equal(L.waNumber('٠٧٧٠١٢٣٤٥٦٧'), '9647701234567');
assert.equal(L.waNumber('7701234567'), '9647701234567');
assert.equal(L.waNumber('00962791234567'), '962791234567');
assert.equal(L.waNumber('123'), '');
console.log('ok');

// sync: local edits found, server rows applied, unsent local edits kept
{
  const s = L.migrate({ patients: [{ id: 'p1', name: 'علي' }, { id: 'p2', name: 'منى' }] });
  const snap = {};
  const first = L.changes(s, snap);
  assert.deepEqual(first.map(c => c.key).sort(), ['patients/p1', 'patients/p2', 'settings/settings']);
  for (const c of first) snap[c.key] = c.json;
  assert.equal(L.changes(s, snap).length, 0);
  s.patients[0].name = 'علي حسن'; s.patients.splice(1, 1);
  assert.deepEqual(L.changes(s, snap).map(c => [c.key, c.deleted]), [['patients/p1', false], ['patients/p2', true]]);
  // server: p1 renamed elsewhere (ignored, local edit pending), p3 new, p2 deleted (local delete pending too)
  const n = L.applyRows(s, [{ kind: 'patients', id: 'p1', data: { id: 'p1', name: 'X' } },
    { kind: 'patients', id: 'p3', data: { id: 'p3', name: 'سارة' } }, { kind: 'cases', id: 'c9', deleted: true }], snap);
  assert.equal(n, 1, 'a delete of something never here is no change');
  assert.deepEqual(s.patients.map(p => p.name), ['علي حسن', 'سارة']);
  assert.equal(L.changes(s, snap).length, 2, 'local edit and delete still to send');
  // forced download replaces local
  L.applyRows(s, [{ kind: 'patients', id: 'p1', data: { id: 'p1', name: 'X' } }, { kind: 'settings', id: 'settings', data: { ...s.settings, rate: 1450 } }], snap, true);
  assert.equal(s.patients[0].name, 'X'); assert.equal(s.settings.rate, 1450);
  s.settings.rate = 1; // reception edits settings locally; server copy still wins for a kind it cannot write
  L.applyRows(s, [{ kind: 'settings', id: 'settings', data: { ...s.settings, rate: 1460 } }], snap, false, k => L.canWrite('reception', k));
  assert.equal(s.settings.rate, 1460);
  // re-reading rows already applied is no change, and an open form's object stays in the list
  const row = () => ({ kind: 'patients', id: 'p3', data: { id: 'p3', name: 'سارة علي' } });
  const held = s.patients.find(p => p.id === 'p3');
  assert.equal(L.applyRows(s, [row()], snap), 1);
  assert.equal(L.applyRows(s, [row()], snap), 0, 'same row again changes nothing');
  assert.equal(held.name, 'سارة علي'); assert.ok(s.patients.includes(held));
  assert.equal(L.canWrite('reception', 'notes'), false); assert.equal(L.canWrite('doctor', 'notes'), true); assert.equal(L.canWrite('doctor', 'settings'), false);
}
