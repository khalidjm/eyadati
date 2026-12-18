import * as L from './logic.js';
import { S, commit, record, putImg, getImg } from './store.js';
import { actions } from './registry.js';
import { esc, patient, doctor, today, sheet, clinicHeader, printHTML } from './ui.js';

const teethOf = c => (String(c.teeth || '').match(/\b[1-8][1-8]\b/g) || []).map(Number);

// Clickable FDI chart: notes fill a tooth, teeth in a case get that doctor's color.
export function chartHTML(p, cases, primary) {
  const notes = p.teeth || {}, caseColor = {};
  for (const c of cases) for (const t of teethOf(c)) caseColor[t] ||= doctor(c.doctorId)?.color || '#7a8a8a';
  const quads = primary ? L.PRIMARY : L.QUADRANTS;
  return `<div class="chart ${primary ? 'primary' : ''}">${quads.map(q => `<div class="quad">${q.map(t =>
    `<button class="tooth ${notes[t] ? 'has' : ''} ${caseColor[t] ? 'in-case' : ''}" style="${caseColor[t] ? `--c:${caseColor[t]}` : ''}"
      data-act="tooth" data-id="${p.id}" data-t="${t}" title="${esc(notes[t])}">${t}</button>`).join('')}</div>`).join('')}</div>
    ${Object.keys(notes).length ? `<ul class="notes">${Object.entries(notes).sort().map(([t, n]) => `<li><b>${t}</b> ${esc(n)}</li>`).join('')}</ul>` : ''}`;
}

export function plansSection(p) {
  const plans = S.plans.filter(x => x.patientId === p.id);
  return `<div class="actions plan-actions"><button class="small" data-act="draw" data-bg="teeth" data-id="${p.id}">رسم على مخطط الأسنان</button>
    <button class="small" data-act="draw" data-bg="primary" data-id="${p.id}">مخطط الأسنان اللبنية</button>
    <button class="small" data-act="draw" data-bg="face" data-id="${p.id}">مخطط الوجه</button>
    <button class="small" data-act="draw" data-bg="body" data-id="${p.id}">مخطط الجسم</button>
    <button class="small" data-act="print-plan" data-id="${p.id}">طباعة الخطة</button></div>
    ${plans.length ? `<div class="thumbs">${plans.map(x => `<button class="thumb wide" data-act="view-plan" data-id="${x.id}" aria-label="${esc(x.title)}">
      <img data-img="${x.imageId}" alt=""><span>${esc(x.title)}</span></button>`).join('')}</div>` : ''}`;
}

// ---- backgrounds, drawn on a 1200×800 canvas ----
const W = 1200, H = 800;
function drawTeeth(g, p, primary) {
  const quads = primary ? L.PRIMARY : L.QUADRANTS, n = quads[0].length;
  const notes = p.teeth || {}, color = {};
  for (const c of L.casesOf(S, p.id)) for (const t of teethOf(c)) color[t] ||= doctor(c.doctorId)?.color || '#7a8a8a';
  const tw = Math.min(64, (W - 120) / (n * 2)), th = tw * 1.6, gap = 6, mid = 30;
  const rowW = n * 2 * (tw + gap) + mid, x0 = (W - rowW) / 2;
  g.font = `600 ${Math.round(tw * 0.38)}px Alexandria, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const row = (teeth, y) => teeth.forEach((t, i) => {
    const x = x0 + i * (tw + gap) + (i >= n ? mid : 0);
    g.beginPath(); g.roundRect(x, y, tw, th, tw * 0.35);
    g.fillStyle = notes[t] ? '#d8ece9' : '#fff'; g.fill();
    g.lineWidth = color[t] ? 4 : 2; g.strokeStyle = color[t] || '#9aa7a6'; g.stroke();
    g.fillStyle = '#1c2829'; g.fillText(t, x + tw / 2, y + th / 2);
  });
  row([...quads[0], ...quads[1]], 200);
  row([...quads[2], ...quads[3]], 200 + th + 120);
  g.strokeStyle = '#c9d1cf'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(W / 2, 150); g.lineTo(W / 2, 200 + th * 2 + 170); g.moveTo(80, 200 + th + 60); g.lineTo(W - 80, 200 + th + 60); g.stroke();
}
function drawFace(g) {
  g.strokeStyle = '#8f9c9b'; g.lineWidth = 3;
  const e = (x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke(); };
  e(600, 390, 230, 310); e(365, 400, 25, 60); e(835, 400, 25, 60);
  e(510, 340, 48, 18); e(690, 340, 48, 18);
  g.beginPath(); g.moveTo(455, 295); g.quadraticCurveTo(510, 270, 560, 292); g.moveTo(640, 292); g.quadraticCurveTo(690, 270, 745, 295);
  g.moveTo(600, 360); g.lineTo(580, 470); g.quadraticCurveTo(600, 485, 622, 470);
  g.moveTo(530, 560); g.quadraticCurveTo(600, 535, 670, 560); g.quadraticCurveTo(600, 600, 530, 560);
  g.stroke();
}
function drawBody(g) {
  g.strokeStyle = '#8f9c9b'; g.lineWidth = 3;
  g.beginPath(); g.arc(600, 95, 50, 0, Math.PI * 2); g.stroke();
  g.beginPath();
  g.moveTo(580, 145); g.lineTo(580, 170); g.lineTo(490, 195); g.lineTo(440, 420); g.lineTo(465, 425); g.lineTo(515, 240);
  g.lineTo(525, 430); g.lineTo(505, 760); g.lineTo(570, 760); g.lineTo(595, 470); g.lineTo(605, 470); g.lineTo(630, 760); g.lineTo(695, 760);
  g.lineTo(675, 430); g.lineTo(685, 240); g.lineTo(735, 425); g.lineTo(760, 420); g.lineTo(710, 195); g.lineTo(620, 170); g.lineTo(620, 145);
  g.stroke();
}

// ---- drawing sheet ----
actions.draw = el => actions.openDraw({ patientId: el.dataset.id, bg: el.dataset.bg,
  title: { teeth: 'خطة الأسنان', primary: 'خطة الأسنان اللبنية', face: 'خطة الوجه', body: 'خطة الجسم' }[el.dataset.bg] });

actions.openDraw = async ({ patientId, bg, imageId, rot = 0, title }) => {
  const p = patient(patientId);
  const d = sheet(esc(title), `<div class="draw-tools">
      ${['#d0342c', '#1f5fd1', '#13804a', '#1c2829'].map((c, i) => `<button class="swatch ${i ? '' : 'on'}" data-color="${c}" style="--c:${c}" aria-label="لون"></button>`).join('')}
      <label class="muted">السمك <input type="range" min="2" max="24" value="5" data-width></label>
      <button class="small" data-tool="text">كتابة</button><button class="small" data-tool="undo">تراجع</button>
      <button class="small primary" data-tool="save">حفظ الخطة</button></div>
    <canvas class="draw" aria-label="مساحة الرسم"></canvas>`, { wide: true });
  const cv = d.querySelector('canvas'), g = cv.getContext('2d');
  if (imageId) {
    const blob = await getImg(imageId), img = await createImageBitmap(blob);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), turned = rot % 180 !== 0;
    const w = img.width * k, h = img.height * k;
    cv.width = turned ? h : w; cv.height = turned ? w : h;
    g.translate(cv.width / 2, cv.height / 2); g.rotate(rot * Math.PI / 180); g.drawImage(img, -w / 2, -h / 2, w, h); g.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    cv.width = W; cv.height = H; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    ({ teeth: () => drawTeeth(g, p, false), primary: () => drawTeeth(g, p, true), face: () => drawFace(g), body: () => drawBody(g) })[bg]();
  }
  const history = [];
  let color = '#d0342c', width = 5, tool = 'pen', last = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  const snap = () => { history.push(g.getImageData(0, 0, cv.width, cv.height)); if (history.length > 30) history.shift(); };
  cv.onpointerdown = e => {
    const [x, y] = pt(e);
    snap();
    if (tool === 'text') {
      const text = prompt('النص');
      if (text) { g.fillStyle = color; g.font = `600 ${width * 6 + 14}px Alexandria, sans-serif`; g.textAlign = 'center'; g.fillText(text, x, y); } else history.pop();
      tool = 'pen'; d.querySelector('[data-tool=text]').classList.remove('on');
      return;
    }
    cv.setPointerCapture(e.pointerId); last = [x, y];
  };
  cv.onpointermove = e => {
    if (!last) return;
    const [x, y] = pt(e);
    g.strokeStyle = color; g.lineWidth = width * cv.width / 1200; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(...last); g.lineTo(x, y); g.stroke(); last = [x, y];
  };
  cv.onpointerup = cv.onpointercancel = () => { last = null; };
  d.querySelector('[data-width]').oninput = e => { width = +e.target.value; };
  d.onclick = async e => {
    const sw = e.target.closest('[data-color]');
    if (sw) { color = sw.dataset.color; d.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', b === sw)); return; }
    const t = e.target.closest('[data-tool]')?.dataset.tool;
    if (t === 'text') { tool = 'text'; e.target.classList.add('on'); }
    if (t === 'undo' && history.length) g.putImageData(history.pop(), 0, 0);
    if (t === 'save') {
      const id = L.uid();
      await putImg(id, await new Promise(r => cv.toBlob(r, 'image/png')));
      const plan = { id: L.uid(), patientId, title, imageId: id, date: today() };
      S.plans.push(plan);
      record('إضافة', `${title}: ${p.name}`, null, plan);
      d.close(); await commit();
    }
  };
};

// ---- saved plans ----
actions['view-plan'] = el => {
  const plan = S.plans.find(x => x.id === el.dataset.id);
  const d = sheet(esc(plan.title), `<div class="viewer"><img data-img="${plan.imageId}" alt=""></div><p class="muted">${L.fmtDate(plan.date)}</p>
    <div class="actions"><button class="primary" data-v="print">طباعة للمراجع</button><button class="danger" data-v="delete">حذف</button></div>`, { wide: true });
  d.onclick = async e => {
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v === 'print') printPlan(patient(plan.patientId), plan);
    if (v === 'delete' && confirm('تحذف هاي الخطة؟')) {
      S.plans = S.plans.filter(x => x !== plan);
      record('حذف', `${plan.title}: ${patient(plan.patientId)?.name}`, plan, null, { plans: [plan] });
      d.close(); await commit();
    }
  };
};
actions['print-plan'] = el => printPlan(patient(el.dataset.id));

function printPlan(p, plan) {
  const notes = Object.entries(p.teeth || {}).sort();
  printHTML(`${clinicHeader()}<h1 class="p-title">خطة العلاج</h1>
    <p><b><bdi>${esc(p.name)}</bdi></b> · ${L.fmtDate(today())}</p>
    ${plan ? `<img class="p-plan" data-img="${plan.imageId}" alt="">` : ''}
    ${notes.length ? `<table><thead><tr><th>السن</th><th>العلاج</th></tr></thead><tbody>${notes.map(([t, n]) => `<tr><td>${t}</td><td>${esc(n)}</td></tr>`).join('')}</tbody></table>` : ''}
    <p class="muted">جيب هاي الورقة وياك بكل مراجعة.</p>`);
}
