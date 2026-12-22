/* HUD, toasts, minimap + full map (with GPS route), pause glue. */
import { G, P, CAM, W, entities, PI, TAU, clamp, dist2d } from '../core/state.js';

const $ = id => document.getElementById(id);
let els = null;
let mapC = null;          // full world map canvas (1024²)
const MAP_PX = 1024, MAP_EXT = 560;   // covers ±560 m
const S0 = MAP_PX / (MAP_EXT * 2);

export function initHUD() {
  els = {
    hud: $('hud'), money: $('money'), stars: $('stars'), hp: $('hpFill'), ar: $('arFill'),
    wpn: $('wpn'), ammo: $('ammo'), gren: $('gren'), cross: $('cross'), sub: $('sub'),
    mtitle: $('mtitle'), hint: $('hint'), toasts: $('toasts'), dmg: $('dmgv'), dmg2: $('dmgv2'),
    wasted: $('wasted'), speedo: $('speedo'), spdval: $('spdval'),
    mm: $('mm'), bmc: $('bmc'), cashfx: $('cashfx')
  };
  buildMapCanvas();
}
export function hudEls() { return els; }

/* ---------------- static world map ---------------- */
function buildMapCanvas() {
  mapC = document.createElement('canvas');
  mapC.width = mapC.height = MAP_PX;
  const g = mapC.getContext('2d');
  const X = x => (x + MAP_EXT) * S0, Z = z => (z + MAP_EXT) * S0;
  // terrain base
  g.fillStyle = '#24301f'; g.fillRect(0, 0, MAP_PX, MAP_PX);
  // countryside north
  g.fillStyle = '#2c3a20'; g.fillRect(X(-392), Z(392), (392 - -392) * S0, (560 - 392) * S0);
  // docks south
  g.fillStyle = '#31343a'; g.fillRect(X(-392), Z(-560), 784 * S0, 168 * S0);
  // hills west
  g.fillStyle = '#27301f'; g.fillRect(X(-560), Z(-560), 168 * S0, 1120 * S0);
  g.fillStyle = '#2e3626';
  for (let i = 0; i < 60; i++) {
    const x = -555 + (i * 37) % 160, z = -550 + (i * 97) % 1100;
    g.beginPath(); g.arc(X(x), Z(z), (6 + (i * 13) % 14) * S0, 0, TAU); g.fill();
  }
  // beach + ocean east
  g.fillStyle = '#8a7a55'; g.fillRect(X(392), Z(-470), 64 * S0, 940 * S0);
  g.fillStyle = '#12314a'; g.fillRect(X(456), Z(-560), (560 - 456 + 104) * S0, 1120 * S0);
  // airport apron
  g.fillStyle = '#3a3d42'; g.fillRect(X(-70), Z(410), 420 * S0, 140 * S0);
  g.fillStyle = '#22242a'; g.fillRect(X(-40), Z(467), 360 * S0, 26 * S0);
  // roads
  g.strokeStyle = '#4c4f57'; g.lineWidth = 16 * S0; g.lineCap = 'butt';
  for (let k = -6; k <= 6; k++) {
    const c = (k * 64);
    g.beginPath(); g.moveTo(X(c), Z(-392)); g.lineTo(X(c), Z(392)); g.stroke();
    g.beginPath(); g.moveTo(X(-392), Z(c)); g.lineTo(X(392), Z(c)); g.stroke();
  }
  // block interiors + buildings
  for (const b of W.buildings || []) {
    let col = '#5a6270';
    if (b.tex === 'house') col = '#6b5f52';
    else if (b.tex === 'warehouse') col = '#4e545c';
    else if (b.tex === 'hospital') col = '#8d94a2';
    else if (b.tex === 'police') col = '#3d5f8f';
    else if (b.tex === 'terminal' || b.tex === 'tower') col = '#55708c';
    else if ((b.h || 0) > 40) col = '#46586e';
    g.fillStyle = col;
    g.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), Math.max(2, b.w * S0), Math.max(2, b.d * S0));
  }
  // park blocks
  g.fillStyle = '#2f5a2f';
  for (const [px, pz] of W.parkBlocks || []) g.fillRect(X(px - 24), Z(pz - 24), 48 * S0, 48 * S0);
  W.mapCanvas = mapC;
}

/* ---------------- minimap ---------------- */
const BLIPS = [
  { get: () => W.safe, col: '#37d137', r: 5, label: 'safe' },
  { get: () => W.hosp, col: '#ff4d4d', r: 5, label: 'hosp' },
  { get: () => W.police, col: '#4d9bff', r: 5, label: 'police' },
  { get: () => W.pumps && W.pumps[0] && [W.pumps[0].x, 0, W.pumps[0].z], col: '#ff9b2f', r: 4, label: 'gas' }
];
function w2m(x, z) { return [(x + MAP_EXT) * S0, (z + MAP_EXT) * S0]; }

const SHIP_COL = { weapons: '#ff5252', clothes: '#7c6fff', food: '#ffa726', mart: '#66bb6a', concierge: '#b0bec5' };
function addShopBlips() {
  for (const s of W.shops || []) {
    if (s.type === 'hospital' || s.type === 'police') continue;   // already on the map
    const col = SHIP_COL[s.type] || '#ffd166';
    BLIPS.push({ get: () => [s.x, 0, s.z], col, r: 4, label: s.type });
  }
  for (const g of W.garages || []) BLIPS.push({ get: () => [g.x, 0, g.z], col: '#26c6da', r: 5, label: 'garage' });
  for (const e of (W.elevators || []).slice(0, 1)) BLIPS.push({ get: () => [e.x, 0, e.z], col: '#cfd8dc', r: 4, label: 'tower' });
}

export function drawMinimap() {
  if (!els) return;
  if (!drawMinimap._blips) { drawMinimap._blips = 1; addShopBlips(); }
  const mm = els.mm.getContext('2d');
  const S = 220;
  mm.clearRect(0, 0, S, S);
  if (!mapC) return;
  const px = P.inCar ? P.inCar.pos[0] : P.pos[0];
  const pz = P.inCar ? P.inCar.pos[2] : P.pos[2];
  const heading = P.inCar ? P.inCar.yaw : P.camYaw;
  const zm = 1.5;   // minimap px per meter
  mm.save();
  mm.beginPath(); mm.arc(S / 2, S / 2, S / 2 - 2, 0, TAU); mm.clip();
  mm.fillStyle = '#0a0f16'; mm.fillRect(0, 0, S, S);
  mm.translate(S / 2, S / 2);
  mm.rotate(heading - PI);          // heading-up: facing direction points up
  mm.drawImage(mapC, (-MAP_EXT - px) * zm, (-MAP_EXT - pz) * zm, MAP_EXT * 2 * zm, MAP_EXT * 2 * zm);
  // GPS route
  if (G.gpsTarget) drawRoute(mm, px, pz, G.gpsTarget[0], G.gpsTarget[1], zm, 4, '#ffd166');
  // blips
  for (const b of BLIPS) {
    const p = b.get(); if (!p) continue;
    const d = dist2d(p[0], p[2], px, pz);
    if (d > 260) continue;
    mm.fillStyle = b.col;
    mm.beginPath(); mm.arc((p[0] - px) * zm, (p[2] - pz) * zm, b.r, 0, TAU); mm.fill();
    mm.strokeStyle = 'rgba(0,0,0,0.7)'; mm.lineWidth = 1.5; mm.stroke();
  }
  // other peds? no — cops (red dots) when wanted
  if (G.wanted > 0) {
    for (const c of entities.cars) {
      if (!c.police || c.removed || !c.chase) continue;
      mm.fillStyle = '#ff3b3b';
      mm.beginPath(); mm.arc((c.pos[0] - px) * zm, (c.pos[2] - pz) * zm, 4, 0, TAU); mm.fill();
    }
  }
  // mission marker
  if (G.markerPos) {
    mm.fillStyle = '#ffe14d';
    mm.beginPath(); mm.arc((G.markerPos[0] - px) * zm, (G.markerPos[2] - pz) * zm, 5.5, 0, TAU); mm.fill();
    mm.strokeStyle = '#000'; mm.lineWidth = 1.5; mm.stroke();
  }
  mm.restore();
  // player arrow (fixed center, pointing up)
  mm.save();
  mm.translate(S / 2, S / 2);
  mm.fillStyle = '#fff';
  mm.strokeStyle = '#000'; mm.lineWidth = 2;
  mm.beginPath(); mm.moveTo(0, -8); mm.lineTo(6, 7); mm.lineTo(0, 3.5); mm.lineTo(-6, 7); mm.closePath();
  mm.fill(); mm.stroke();
  mm.restore();
  // N indicator (rotates with map)
  mm.save();
  mm.translate(S / 2, S / 2);
  mm.rotate(heading - PI);
  mm.fillStyle = '#ff5a4a';
  mm.font = 'bold 13px Arial'; mm.textAlign = 'center';
  const nAng = -PI / 2;   // north = -Z direction
  const nx = (0 - px) * zm, nz = (-MAP_EXT + MAP_EXT) * 0; // north at z=-560 relative: use world -Z axis
  // draw N at world (px, -huge): simpler: N marker at direction of -Z rotated
  const dirN = [(0) * zm, (-1000 - pz) * zm];
  // clamp N label to circle edge
  const vx = dirN[0], vz = dirN[1];
  const vl = Math.hypot(vx, vz) || 1;
  mm.fillText('N', vx / vl * (S / 2 - 14), vz / vl * (S / 2 - 14));
  mm.restore();
  // frame
  mm.strokeStyle = 'rgba(255,255,255,0.25)'; mm.lineWidth = 2;
  mm.beginPath(); mm.arc(S / 2, S / 2, S / 2 - 2, 0, TAU); mm.stroke();
}
function drawRoute(ctx, x0, z0, x1, z1, zm, w, col) {
  // road-snapped L route, drawn relative to (x0,z0) — caller already applied
  // the minimap translate+rotate transform
  const snap = v => Math.round(v / 64) * 64;
  const midX = snap(x1);
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo((midX - x0) * zm, 0);
  ctx.lineTo((midX - x0) * zm, (z1 - z0) * zm);
  ctx.lineTo((x1 - x0) * zm, (z1 - z0) * zm);
  ctx.stroke();
}

/* ---------------- big map ---------------- */
export function drawBigMap() {
  if (!els || !mapC) return;
  const c = els.bmc.getContext('2d');
  const S = MAP_PX;
  c.clearRect(0, 0, S, S);
  c.drawImage(mapC, 0, 0);
  const X = x => (x + MAP_EXT) * S0, Z = z => (z + MAP_EXT) * S0;
  const px = P.inCar ? P.inCar.pos[0] : P.pos[0];
  const pz = P.inCar ? P.inCar.pos[2] : P.pos[2];
  // GPS route
  if (G.gpsTarget) {
    const snap = v => Math.round(v / 64) * 64;
    const midX = snap(G.gpsTarget[0]);
    c.strokeStyle = '#ffd166'; c.lineWidth = 5; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(X(px), Z(pz));
    c.lineTo(X(midX), Z(pz));
    c.lineTo(X(midX), Z(G.gpsTarget[1]));
    c.lineTo(X(G.gpsTarget[0]), Z(G.gpsTarget[1]));
    c.stroke();
  }
  for (const b of BLIPS) {
    const p = b.get(); if (!p) continue;
    c.fillStyle = b.col;
    c.beginPath(); c.arc(X(p[0]), Z(p[2]), 9, 0, TAU); c.fill();
    c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke();
  }
  if (G.markerPos) {
    const t = performance.now() / 300;
    const r = 10 + Math.sin(t) * 3;
    c.fillStyle = '#ffe14d';
    c.beginPath(); c.arc(X(G.markerPos[0]), Z(G.markerPos[2]), r, 0, TAU); c.fill();
    c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke();
  }
  if (G.wanted > 0) {
    for (const cc of entities.cars) {
      if (!cc.police || cc.removed || !cc.chase) continue;
      c.fillStyle = '#ff3b3b';
      c.beginPath(); c.arc(X(cc.pos[0]), Z(cc.pos[2]), 7, 0, TAU); c.fill();
    }
  }
  // player
  c.save();
  c.translate(X(px), Z(pz));
  c.rotate(P.inCar ? P.inCar.yaw : P.camYaw);
  c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 9); c.lineTo(0, 4); c.lineTo(-8, 9); c.closePath();
  c.fill(); c.stroke();
  c.restore();
  // labels
  c.font = 'bold 20px Arial'; c.fillStyle = '#fff'; c.textAlign = 'center';
  c.fillText('DOWNTOWN', X(0), Z(-10));
  c.fillText('BEACH', X(424), Z(200));
  c.fillText('HILLS', X(-470), Z(0));
  c.fillText('AIRPORT', X(140), Z(520));
  c.fillText('DOCKS', X(0), Z(-520));
}

/* ---------------- HUD widgets ---------------- */
let hintQueue = [], hintT = 0, subT = 0, titleT = 0;
let toastN = 0;
export function toast(msg, ms = 2600) {
  if (!els) return;
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = msg;
  els.toasts.appendChild(d);
  toastN++;
  setTimeout(() => { d.remove(); toastN--; }, ms);
}
export function showHint(msg, ms = 2400) {
  if (!els) return;
  els.hint.textContent = msg;
  els.hint.style.opacity = 1;
  clearTimeout(showHint._t);
  showHint._t = setTimeout(() => { els.hint.style.opacity = 0; }, ms);
}
export function sub(text, ms = 4200) {
  if (!els) return;
  els.sub.textContent = text;
  els.sub.style.opacity = 1;
  clearTimeout(sub._t);
  sub._t = setTimeout(() => { els.sub.style.opacity = 0; }, ms);
}
export function showTitle(text, ms = 3000) {
  if (!els) return;
  els.mtitle.textContent = text;
  els.mtitle.style.opacity = 1;
  clearTimeout(showTitle._t);
  showTitle._t = setTimeout(() => { els.mtitle.style.opacity = 0; }, ms);
}
export function showWasted() {
  if (!els) return;
  els.wasted.style.opacity = 1;
  setTimeout(() => { els.wasted.style.opacity = 0; }, 4200);
}
export function flashDamage() {
  if (!els) return;
  els.dmg.style.opacity = 1;
  setTimeout(() => { els.dmg.style.opacity = 0; }, 240);
}
export function flashStars() {
  if (!els) return;
  els.stars.classList.add('flash');
  setTimeout(() => els.stars.classList.remove('flash'), 900);
}
export function hitMarker(head) {
  if (!els) return;
  els.cross.classList.add('hit');
  setTimeout(() => els.cross.classList.remove('hit'), 90);
}
export function cashFx(txt) {
  if (!els) return;
  els.cashfx.textContent = txt;
  els.cashfx.style.opacity = 1;
  setTimeout(() => { els.cashfx.style.opacity = 0; }, 1100);
}
const HINTS = [
  'Press F near a car to steal it',
  'Hold RMB to aim — the crosshair is exactly screen centre',
  'Press M for the full map and GPS route to your objective',
  'Yellow blips mark missions — walk into the marker to start',
  'Rob pedestrians for quick cash, but watch the stars',
  'Visit the green safehouse blip to save your progress',
  'Shift sprint works in every direction, not just forward'
];
let hintIdx = 0, hintCd = 8;
export function updateHUD(dt) {
  if (!els) return;
  els.money.textContent = '$' + Math.floor(G.money).toLocaleString('en-US');
  // stars
  let s = '';
  for (let i = 0; i < 5; i++) s += i < G.wanted ? '★' : '<span class="off">★</span>';
  els.stars.innerHTML = s;
  els.hp.style.width = clamp(P.hp, 0, 100) + '%';
  els.ar.style.width = clamp(P.armor, 0, 100) + '%';
  const w = P.weapons[P.weaponOrder[P.wIdx]];
  els.wpn.textContent = w.name;
  if (w.melee) els.ammo.textContent = '';
  else if (w.rocket) els.ammo.innerHTML = w.ammo + ' <small>ROCKETS</small>';
  else els.ammo.innerHTML = (w.clip !== undefined ? w.clip : 0) + ' <small>/ ' + w.ammo + '</small>';
  els.gren.textContent = 'GRENADES × ' + P.grenades;
  // speedo
  if (P.inCar) {
    els.speedo.classList.remove('hidden');
    els.spdval.textContent = Math.round(Math.abs(P.inCar.speed) * 3.6);
  } else els.speedo.classList.add('hidden');
  // crosshair
  const showCross = G.started && !G.paused && !G.dead && (!P.inCar);
  els.cross.classList.toggle('on', showCross);
  // rotating hints
  hintCd -= dt;
  if (hintCd <= 0) {
    hintCd = 11;
    showHint(HINTS[hintIdx % HINTS.length], 4200);
    hintIdx++;
  }
  drawMinimap();
}
