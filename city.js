/* =========================================================================
   CITY GENERATION — road grid, blocks, zones, specials, street furniture.
   Layout constants identical to the original game (K=6, B=64, RH=8, SW=4)
   so every mission/pickup coordinate keeps working.
   ========================================================================= */
import * as THREE from 'three';
import { G, W, PI, TAU, rnd, rndInt, pick, dist2d } from '../core/state.js';
import { WorldBuilder } from './geo.js';
import { addCol } from './collision.js';

export const K = 6, B = 64, RH = 8, SW = 4;
export const roadLine = k => k * B;
export const segA = k => k * B + RH;
export const segB = k => (k + 1) * B - RH;

const C_WHITE = [1, 1, 1], C_YELLOW = [1, 0.82, 0.1];
let WB = null;
const wb = () => WB;

/* bind merged traffic-light meshes after WorldBuilder.build() */
export function bindTrafficLights(meshMap) {
  if (!W.lightGroups) return;
  for (const ax of ['x', 'z']) {
    const gr = W.lightGroups[ax];
    gr.meshes = [
      meshMap.get('tl_red_' + ax) || null,
      meshMap.get('tl_amber_' + ax) || null,
      meshMap.get('tl_green_' + ax) || null
    ];
    gr.state = -1;
  }
  updateTrafficLights(true);
}

/* global signal phase — shared by the visuals and car AI so they can never drift */
export function signalAxis() {
  return (Math.floor(G.clock / 14) % 2) === 0 ? 'x' : 'z';
}

function groundQuad(name, x0, z0, x1, z1, y, uvM) {
  const g = wb().b(name);
  const uw = (x1 - x0) / uvM, vd = (z1 - z0) / uvM;
  const n = [0, 1, 0];
  const i0 = g.vert([x0, y, z0], n, [0, vd], null);
  const i1 = g.vert([x1, y, z0], n, [uw, vd], null);
  const i2 = g.vert([x1, y, z1], n, [uw, 0], null);
  const i3 = g.vert([x0, y, z1], n, [0, 0], null);
  g.idx.push(i0, i2, i1, i0, i3, i2);
}
function stripeX(x0, x1, zc, w, col, y = 0.02) {
  const g = wb().b('mark'), n = [0, 1, 0];
  const uw = Math.max(x1 - x0, 0.1) / 4, vd = Math.max(w, 0.05) / 4;
  const i0 = g.vert([x0, y, zc - w / 2], n, [0, vd], col);
  const i1 = g.vert([x1, y, zc - w / 2], n, [uw, vd], col);
  const i2 = g.vert([x1, y, zc + w / 2], n, [uw, 0], col);
  const i3 = g.vert([x0, y, zc + w / 2], n, [0, 0], col);
  g.idx.push(i0, i2, i1, i0, i3, i2);
}
function stripeZ(z0, z1, xc, w, col, y = 0.02) {
  const g = wb().b('mark'), n = [0, 1, 0];
  const uw = Math.max(z1 - z0, 0.1) / 4, vd = Math.max(w, 0.05) / 4;
  const i0 = g.vert([xc - w / 2, y, z0], n, [0, vd], col);
  const i1 = g.vert([xc + w / 2, y, z0], n, [uw, vd], col);
  const i2 = g.vert([xc + w / 2, y, z1], n, [uw, 0], col);
  const i3 = g.vert([xc - w / 2, y, z1], n, [0, 0], col);
  g.idx.push(i0, i2, i1, i0, i3, i2);
}
function addBuildCol(cx, cz, w, d, h, y0, tag) {
  addCol([cx - w / 2, y0 || 0, cz - d / 2], [cx + w / 2, (y0 || 0) + h, cz + d / 2], tag || 'build');
}
function vnorm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function vdist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

/* =========================================================================
   ROADS
   ========================================================================= */
export function generateRoads() {
  const edge = K * B + RH;   // 392
  for (let k = -K; k <= K; k++) {
    const c = roadLine(k);
    for (let s = -K; s <= K - 1; s++) {
      groundQuad('asphalt', segA(s), c - RH, segB(s), c + RH, 0, 8);
      groundQuad('asphalt', c - RH, segA(s), c + RH, segB(s), 0, 8);
    }
    groundQuad('asphalt', -edge, c - RH, segA(-K), c + RH, 0, 8);
    groundQuad('asphalt', segB(K - 1), c - RH, edge, c + RH, 0, 8);
    groundQuad('asphalt', c - RH, -edge, c + RH, segA(-K), 0, 8);
    groundQuad('asphalt', c - RH, segB(K - 1), c + RH, edge, 0, 8);
  }
  for (let k = -K; k <= K; k++) for (let m = -K; m <= K; m++) {
    const cx = roadLine(k), cz = roadLine(m);
    groundQuad('asphalt', cx - RH, cz - RH, cx + RH, cz + RH, 0, 8);
  }
  // lane markings
  for (let k = -K; k <= K; k++) {
    const c = roadLine(k);
    for (let s = -K; s <= K - 1; s++) {
      const a = segA(s) + 1, b2 = segB(s) - 1;
      stripeX(a, b2, c - 0.18, 0.14, C_YELLOW);
      stripeX(a, b2, c + 0.18, 0.14, C_YELLOW);
      stripeX(a, b2, c - RH + 0.5, 0.14, C_WHITE);
      stripeX(a, b2, c + RH - 0.5, 0.14, C_WHITE);
      stripeZ(a, b2, c - 0.18, 0.14, C_YELLOW);
      stripeZ(a, b2, c + 0.18, 0.14, C_YELLOW);
      stripeZ(a, b2, c - RH + 0.5, 0.14, C_WHITE);
      stripeZ(a, b2, c + RH - 0.5, 0.14, C_WHITE);
    }
  }
  // crosswalks + stop lines
  for (let k = -K; k <= K; k++) for (let m = -K; m <= K; m++) {
    const cx = roadLine(k), cz = roadLine(m);
    const arms = [{ dir: 'x', s: 1 }, { dir: 'x', s: -1 }, { dir: 'z', s: 1 }, { dir: 'z', s: -1 }];
    for (const arm of arms) {
      const base = arm.dir === 'x' ? cx : cz;
      const cross = arm.dir === 'x' ? cz : cx;
      const zoneA = base + arm.s * (RH + 1.2);
      const zoneB = base + arm.s * (RH + 7.2);
      const lo = Math.min(zoneA, zoneB), hi = Math.max(zoneA, zoneB);
      for (let i = 0; i < 5; i++) {
        const p = lo + 0.35 + i * 1.2;
        if (arm.dir === 'x') stripeZ(cross - RH + 0.6, cross + RH - 0.6, p + 0.3, 0.6, C_WHITE, 0.022);
        else stripeX(cross - RH + 0.6, cross + RH - 0.6, p + 0.3, 0.6, C_WHITE, 0.022);
      }
      const sl = base + arm.s * (RH + 8.4);
      if (arm.dir === 'x') {
        const lane = cross + (arm.s > 0 ? -3 : 3);
        stripeZ(lane - 3.4, lane + 3.4, sl, 0.5, C_WHITE, 0.022);
      } else {
        const lane = cross + (arm.s > 0 ? 3 : -3);
        stripeX(lane - 3.4, lane + 3.4, sl, 0.5, C_WHITE, 0.022);
      }
    }
  }
  // sidewalks + curbs + block ground
  for (let bx = -K; bx <= K - 1; bx++) for (let bz = -K; bz <= K - 1; bz++) {
    const x0 = bx * B + RH, x1 = x0 + B - 2 * RH;
    const z0 = bz * B + RH, z1 = z0 + B - 2 * RH;
    const y = 0.15, t = SW;
    groundQuad('sidewalk', x0, z0, x1, z0 + t, y, 4);
    groundQuad('sidewalk', x0, z1 - t, x1, z1, y, 4);
    groundQuad('sidewalk', x0, z0 + t, x0 + t, z1 - t, y, 4);
    groundQuad('sidewalk', x1 - t, z0 + t, x1, z1 - t, y, 4);
    groundQuad('grass', x0 + t, z0 + t, x1 - t, z1 - t, 0, 6);
    // curbs
    const c = wb().b('concrete');
    const curb = (ax, az, bx2, bz2, nx, nz) => {
      c.quad([ax, y, az], [bx2, y, bz2], [bx2, 0, bz2], [ax, 0, az], 1, 0.5, 1, 0.5, [nx, 0, nz], null);
    };
    curb(x0, z0, x1, z0, 0, -1);
    curb(x1, z1, x0, z1, 0, 1);
    curb(x0, z1, x0, z0, -1, 0);
    curb(x1, z0, x1, z1, 1, 0);
  }
  // world edge walls are handled by terrain bounds (±556) so roads open onto
  // the beach / hills / countryside — no sealed box here.
}

/* =========================================================================
   STREET FURNITURE — lamps + traffic lights (3 phase-group mesh sets)
   ========================================================================= */
export function generateStreetFurniture() {
  const placeLamp = (x, z, dirX, dirZ) => {
    if (!doorClear(x, z)) return;
    const h = 5.6;
    const m = wb().b('metal');
    m.cyl(x, 0, z, 0.09, h, 6, 2, [0.28, 0.3, 0.33]);
    m.cyl(x, 0, z, 0.16, 0.5, 6, 2, [0.24, 0.26, 0.29]);
    const ax = x + dirX * 1.4, az = z + dirZ * 1.4;
    if (Math.abs(dirX) > 0.5) {
      const x0 = Math.min(x, ax), x1 = Math.max(x, ax);
      m.box((x0 + x1) / 2, h - 0.05, z, Math.abs(ax - x) + 0.1, 0.12, 0.12, 2, [0.3, 0.32, 0.35]);
      const b = wb().b('bulb');
      b.box(ax, h - 0.16, z, 0.6, 0.14, 0.26, 2, [1, 0.97, 0.88]);
    } else {
      const z0 = Math.min(z, az), z1 = Math.max(z, az);
      m.box(x, h - 0.05, (z0 + z1) / 2, 0.12, 0.12, Math.abs(az - z) + 0.1, 2, [0.3, 0.32, 0.35]);
      const b = wb().b('bulb');
      b.box(x, h - 0.16, az, 0.26, 0.14, 0.6, 2, [1, 0.97, 0.88]);
    }
    W.lamps.push({ p: [ax, h - 0.2, az], x, z });
    addCol([x - 0.14, 0, z - 0.14], [x + 0.14, 2.2, z + 0.14], 'lamp');
    // warm light pool on the road at night
    const pool = wb().b('lightpool');
    const px = x + dirX * 3.4, pz = z + dirZ * 3.4;
    const pr = 4.2, n = 10;
    const ci = pool.vert([px, 0.03, pz], [0, 1, 0], [0.5, 0.5], [1, 0.85, 0.6]);
    const idxs = [];
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU;
      idxs.push(pool.vert([px + Math.cos(a) * pr, 0.03, pz + Math.sin(a) * pr], [0, 1, 0],
        [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5], [1, 0.85, 0.6]));
    }
    for (let i = 0; i < n; i++) pool.idx.push(ci, idxs[i + 1], idxs[i]);
  };
  for (let k = -K; k <= K; k++) {
    const c = roadLine(k);
    for (let s = -K; s <= K - 1; s++) {
      const a = segA(s), b2 = segB(s);
      const mid1 = a + (b2 - a) * 0.3, mid2 = a + (b2 - a) * 0.7;
      placeLamp(mid1, c - RH - 2, 0, 1);
      placeLamp(mid2, c + RH + 2, 0, -1);
      placeLamp(c - RH - 2, mid2, 1, 0);
      placeLamp(c + RH + 2, mid1, -1, 0);
    }
  }
  // traffic lights: two synchronized axis phases → 6 merged meshes (visuals match car AI)
  const lensB = {};
  for (const ax of ['x', 'z']) {
    lensB[ax] = {
      red: wb().b('tl_red_' + ax), amber: wb().b('tl_amber_' + ax), green: wb().b('tl_green_' + ax),
      state: -1, meshes: null
    };
  }
  for (let k = -K; k <= K; k++) for (let m = -K; m <= K; m++) {
    const cx = roadLine(k), cz = roadLine(m);
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    const pole = wb().b('metal');
    for (const [sx, sz] of corners) {
      // diagonal pair serves each approach axis (visual grouping only)
      const ax = (sx === sz) ? 'z' : 'x';
      const g = lensB[ax];
      const px = cx + sx * (RH + 1.6), pz = cz + sz * (RH + 1.6);
      pole.cyl(px, 0, pz, 0.1, 3.6, 6, 2, [0.25, 0.27, 0.3]);
      const fx = -sx, fz = -sz;
      const hx = px + fx * 0.34, hz = pz + fz * 0.34;
      const yaw = Math.atan2(fx, fz);
      pole.box(hx, 3.1, hz, 0.34, 0.9, 0.3, 2, [0.13, 0.14, 0.16], yaw);
      const off = 0.28;
      g.red.box(hx + fx * 0.17, 3.1 + off, hz + fz * 0.17, 0.16, 0.16, 0.16, 1, [1, 0.15, 0.1], yaw);
      g.amber.box(hx + fx * 0.17, 3.1, hz + fz * 0.17, 0.16, 0.16, 0.16, 1, [1, 0.7, 0.1], yaw);
      g.green.box(hx + fx * 0.17, 3.1 - off, hz + fz * 0.17, 0.16, 0.16, 0.16, 1, [0.15, 1, 0.35], yaw);
      addCol([px - 0.16, 0, pz - 0.16], [px + 0.16, 3.4, pz + 0.16], 'pole');
      W.lights.push({ p: [hx, 3.1, hz], axis: ax });
    }
  }
  W.lightGroups = lensB;
}
/* per-frame: toggle traffic-light group visibility (cycle G/R offsets) */
export function updateTrafficLights() {
  if (!W.lightGroups) return;
  const active = signalAxis();
  const t = G.clock % 14;
  const amber = t >= 12;                 // last 2s of the active phase
  for (const ax of ['x', 'z']) {
    const g = W.lightGroups[ax];
    if (!g.meshes) continue;
    const st = ax !== active ? 0 : (amber ? 1 : 2);   // 0 red 1 amber 2 green
    if (st !== g.state) {
      g.state = st;
      g.meshes[0].visible = st === 0;
      g.meshes[1].visible = st === 1;
      g.meshes[2].visible = st === 2;
    }
  }
}

/* =========================================================================
   PROPS
   ========================================================================= */
export function tree(x, z, s) {
  s = s || rnd(0.8, 1.35);
  const tg = wb().b('wood');
  const th = rnd(2.0, 3.0) * s;
  tg.cyl(x, 0, z, 0.15 * s, th, 6, 2, [0.5, 0.38, 0.26]);
  const lg = wb().b('leaves');
  const cr = rnd(1.7, 2.6) * s;
  const cy = th + cr * 0.55;
  for (let i = 0; i < 3; i++) {
    const a = i * PI / 3 + rnd(0.2);
    const n = vnorm([Math.cos(a), 1.1, Math.sin(a)]);
    const q = [
      [x - Math.sin(a) * cr, cy - cr * 0.75, z - Math.cos(a) * cr],
      [x + Math.sin(a) * cr, cy - cr * 0.75, z + Math.cos(a) * cr],
      [x + Math.sin(a) * cr, cy + cr * 0.85, z + Math.cos(a) * cr],
      [x - Math.sin(a) * cr, cy + cr * 0.85, z - Math.cos(a) * cr]
    ];
    const tint = [rnd(0.75, 1.15), rnd(0.8, 1.15), rnd(0.6, 0.9)];
    lg.quad(q[0], q[1], q[2], q[3], 1, 1, 1, 1, n, tint);
    const t = [
      [x - Math.sin(a) * cr * 0.8, cy + cr * 0.6, z - Math.cos(a) * cr * 0.8],
      [x + Math.sin(a) * cr * 0.8, cy + cr * 0.6, z + Math.cos(a) * cr * 0.8],
      [x + Math.sin(a) * cr * 0.5, cy + cr * 1.35, z + Math.cos(a) * cr * 0.5],
      [x - Math.sin(a) * cr * 0.5, cy + cr * 1.35, z - Math.cos(a) * cr * 0.5]
    ];
    lg.quad(t[0], t[1], t[2], t[3], 1, 1, 1, 1, vnorm([Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4]), tint);
  }
  addCol([x - 0.3 * s, 0, z - 0.3 * s], [x + 0.3 * s, th, z + 0.3 * s], 'tree');
  W.trees.push([x, z, s]);
}
function bench(x, z, yaw) {
  const g = wb().b('wood'), m = wb().b('metal');
  g.box(x, 0.45, z, 1.8, 0.09, 0.5, 1.5, [0.6, 0.45, 0.3], yaw);
  g.box(x + Math.sin(yaw) * 0.18, 0.75, z + Math.cos(yaw) * 0.18, 1.8, 0.4, 0.08, 1.5, [0.55, 0.42, 0.28], yaw);
  m.box(x - Math.cos(yaw) * 0.75, 0.22, z + Math.sin(yaw) * 0.75, 0.1, 0.45, 0.45, 1, [0.3, 0.3, 0.32]);
  m.box(x + Math.cos(yaw) * 0.75, 0.22, z - Math.sin(yaw) * 0.75, 0.1, 0.45, 0.45, 1, [0.3, 0.3, 0.32]);
  addCol([x - 1, 0, z - 0.4], [x + 1, 0.9, z + 0.4], 'bench');
}
function hydrant(x, z) {
  const g = wb().b('mark');
  const c = [0.85, 0.12, 0.1];
  g.cyl(x, 0, z, 0.14, 0.55, 6, 1, c);
  g.cyl(x, 0.55, z, 0.1, 0.14, 6, 1, c);
  g.box(x, 0.4, z, 0.5, 0.12, 0.12, 1, c);
  addCol([x - 0.18, 0, z - 0.18], [x + 0.18, 0.7, z + 0.18], 'hyd');
}
function bin(x, z) {
  const g = wb().b('metal');
  g.box(x, 0.5, z, 0.7, 1.0, 0.7, 1.5, [0.2, 0.32, 0.22]);
  g.box(x, 1.06, z, 0.78, 0.14, 0.78, 1.5, [0.16, 0.26, 0.18]);
  addCol([x - 0.4, 0, z - 0.4], [x + 0.4, 1.1, z + 0.4], 'bin');
}
function billboard(x, y, z, w, h, yaw, tex) {
  const m = wb().b('metal');
  const co = Math.cos(yaw), si = Math.sin(yaw);
  m.box(x - co * w * 0.32, y - 2.2, z + si * w * 0.32, 0.3, 4.4, 0.3, 2, [0.4, 0.42, 0.45], yaw);
  m.box(x + co * w * 0.32, y - 2.2, z - si * w * 0.32, 0.3, 4.4, 0.3, 2, [0.4, 0.42, 0.45], yaw);
  m.box(x, y - 0.25, z, w + 0.5, h + 0.5, 0.35, 3, [0.35, 0.37, 0.4], yaw);
  const ag = wb().b(tex);
  const n = [si, 0, co];
  const hw = w / 2, hh = h / 2;
  const c0 = [x - co * hw - si * 0.2, y - hh, z + si * hw - co * 0.2];
  const c1 = [x + co * hw - si * 0.2, y - hh, z - si * hw - co * 0.2];
  const c2 = [x + co * hw - si * 0.2, y + hh, z - si * hw - co * 0.2];
  const c3 = [x - co * hw - si * 0.2, y + hh, z + si * hw - co * 0.2];
  ag.quad(c0, c1, c2, c3, 1, 1, 1, 1, n, [1, 1, 1]);
  ag.quad(c1, c0, c3, c2, 1, 1, 1, 1, [-n[0], 0, -n[2]], [0.5, 0.5, 0.5]);
  addCol([x - Math.max(0.6, Math.abs(co) * w / 2 + 0.3), 0, z - Math.max(0.6, Math.abs(si) * w / 2 + 0.3)],
    [x + Math.max(0.6, Math.abs(co) * w / 2 + 0.3), y + hh, z + Math.max(0.6, Math.abs(si) * w / 2 + 0.3)], 'sign');
}
function fenceRun(x0, z0, x1, z1) {
  const g = wb().b('wood');
  const len = Math.hypot(x1 - x0, z1 - z0);
  if (len < 0.5) return;
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  g.box(mx, 0.55, mz, 0.08, 1.1, len, 1.5, [0.6, 0.5, 0.36], yaw);
  g.box(mx, 1.12, mz, 0.1, 0.1, len, 1.5, [0.55, 0.45, 0.32], yaw);
  addCol([Math.min(x0, x1) - 0.1, 0, Math.min(z0, z1) - 0.1], [Math.max(x0, x1) + 0.1, 1.2, Math.max(z0, z1) + 0.1], 'fence');
}
function windowQuad(x, y, z, w, h, nrm, lit) {
  const wg = wb().b(lit ? 'win_lit' : 'win');
  const ax = Math.abs(nrm[0]);
  const fx = nrm[0] !== 0 ? x + nrm[0] * 0.035 : x;
  const fz = nrm[2] !== 0 ? z + nrm[2] * 0.035 : z;
  if (ax > 0.5) {
    wg.quad([fx, y - h / 2, fz - w / 2], [fx, y - h / 2, fz + w / 2], [fx, y + h / 2, fz + w / 2], [fx, y + h / 2, fz - w / 2], 1, 1, 1, 1, nrm, null);
  } else {
    wg.quad([fx - w / 2, y - h / 2, fz], [fx + w / 2, y - h / 2, fz], [fx + w / 2, y + h / 2, fz], [fx - w / 2, y + h / 2, fz], 1, 1, 1, 1, nrm, null);
  }
}

/* =========================================================================
   ZONES
   ========================================================================= */
export function blockLot(bx, bz) {
  const x0 = bx * B + RH, z0 = bz * B + RH;
  return { x0, z0, x1: x0 + B - 2 * RH, z1: z0 + B - 2 * RH, cx: x0 + (B - 2 * RH) / 2, cz: z0 + (B - 2 * RH) / 2 };
}
function podium(cx, cz, w, d, h) {
  const g = wb().b('storefront');
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  g.quad([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], w / 8, h / 8, 1, 1, [0, 0, 1], null);
  g.quad([x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], w / 8, h / 8, 1, 1, [0, 0, -1], null);
  g.quad([x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], d / 8, h / 8, 1, 1, [1, 0, 0], null);
  g.quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], d / 8, h / 8, 1, 1, [-1, 0, 0], null);
  const r = wb().b('roof_tar');
  r.box(cx, h + 0.15, cz, w + 0.2, 0.3, d + 0.2, 4, [0.7, 0.7, 0.7]);
}
const FACADES = ['fac_office', 'fac_brick', 'fac_beige', 'fac_apt', 'fac_yellow'];
// mission-critical open arenas: no building may intrude (kill-spot + boss fight)
const RESERVED = [[156, -164, 17], [-164, -164, 17]];
function freeSpot(cx, cz, w, d) {
  for (const [rx, rz, rr] of RESERVED) {
    if (cx + w / 2 > rx - rr && cx - w / 2 < rx + rr &&
        cz + d / 2 > rz - rr && cz - d / 2 < rz + rr) return false;
  }
  return true;
}
function tower(cx, cz, w, d, h, tex) {
  const tint = [rnd(0.72, 0.92), rnd(0.72, 0.92), rnd(0.72, 0.92)];
  const g = wb().b(tex);
  g.box(cx, 6 + h / 2, cz, w, h, d, 10, tint);
  const r = wb().b('roof_tar');
  r.box(cx, 6 + h + 0.2, cz, w + 0.4, 0.4, d + 0.4, 4, [0.66, 0.66, 0.66]);
  const m = wb().b('metal');
  const n = rndInt(2, 4);
  for (let i = 0; i < n; i++) {
    const ux = cx + rnd(-w / 2 + 1.5, w / 2 - 1.5), uz = cz + rnd(-d / 2 + 1.5, d / 2 - 1.5);
    m.box(ux, 6 + h + 0.4 + rnd(0.4, 0.9), uz, rnd(1.2, 2.6), rnd(0.8, 1.6), rnd(1.2, 2.6), 2, [0.55, 0.58, 0.6]);
  }
  if (h > 45) m.cyl(cx + rnd(-w / 4, w / 4), 6 + h + 0.4, cz + rnd(-d / 4, d / 4), 0.08, rnd(6, 14), 5, 2, [0.7, 0.3, 0.3]);
  // no ground collider: the roomShell podium below owns the perimeter (door gap!)
  W.buildings.push({ x: cx, z: cz, w, d, h: 6 + h, tex });
}
function midBuilding(cx, cz, w, d, h, tex, withShop) {
  if (withShop) {
    // walk-in ground floor (roomShell walls carry the colliders; the upper mass is
    // inset and needs no ground collider — height-agnostic colliders would block the door)
    roomShell(cx, cz, w, d, 4.6, { tex: 'storefront', name: 'shop', ceil: 4.55, doorW: 3.6 });
    lobbyProps(cx, cz, w, d, 4.55);
    const g = wb().b(tex);
    const sw = w - 1.2, sd = d - 1.2;
    g.box(cx, 4.6 + h / 2, cz, sw, h, sd, 10, [rnd(0.8, 1), rnd(0.8, 1), rnd(0.8, 1)]);
    const r = wb().b('roof_tar');
    r.box(cx, 4.6 + h + 0.2, cz, w + 0.3, 0.4, d + 0.3, 4, [0.66, 0.66, 0.66]);
    W.buildings.push({ x: cx, z: cz, w, d, h: 4.6 + h, tex });
  } else {
    const g = wb().b(tex);
    g.box(cx, h / 2, cz, w, h, d, 10, [rnd(0.8, 1), rnd(0.8, 1), rnd(0.8, 1)]);
    const r = wb().b('roof_tar');
    r.box(cx, h + 0.2, cz, w + 0.3, 0.4, d + 0.3, 4, [0.66, 0.66, 0.66]);
    const m = wb().b('concrete');
    m.box(cx, h + 0.7, cz - d / 2, w, 1.0, 0.3, 3, [0.8, 0.8, 0.8]);
    m.box(cx, h + 0.7, cz + d / 2, w, 1.0, 0.3, 3, [0.8, 0.8, 0.8]);
    addBuildCol(cx, cz, w, d, h, 0);
    W.buildings.push({ x: cx, z: cz, w, d, h, tex });
  }
}
function house(cx, cz, face, opts) {
  opts = opts || {};
  const w = opts.w || rnd(9, 13), d = opts.d || rnd(7.5, 10.5);
  const two = Math.random() < 0.45;
  const h = two ? rnd(5.4, 6.4) : rnd(2.7, 3.2);
  const wallC = opts.color || [rnd(0.7, 0.95), rnd(0.7, 0.95), rnd(0.68, 0.92)];
  const g = wb().b(pick(['fac_beige', 'fac_white', 'fac_yellow']));
  g.box(cx, h / 2, cz, w, h, d, 8, wallC);
  const rg = wb().b(pick(['roof_red', 'roof_red', 'roof_dark']));
  rg.roof(cx, h, cz, w + 0.7, rnd(1.4, 2.2), d + 0.7, 2.4, [1, 1, 1]);
  if (Math.random() < 0.6) {
    g.box(cx + rnd(-w / 3, w / 3), h + 1.1, cz + rnd(-d / 3, d / 3), 0.8, 2.4, 0.8, 2, [0.75, 0.5, 0.42]);
  }
  const nrm = face === 0 ? [0, 0, 1] : face === 1 ? [0, 0, -1] : face === 2 ? [1, 0, 0] : [-1, 0, 0];
  const front = Math.abs(nrm[0]) > 0.5 ? 'x' : 'z';
  const half = front === 'x' ? w / 2 : d / 2;
  const off = (front === 'x' ? cx : cz) + (nrm[0] || nrm[2]) * (half + 0.001);
  const dg = wb().b('wood');
  const dw = 1.1, dh = 2.15;
  if (front === 'x') {
    const dx = off + nrm[0] * 0.04;
    dg.quad([dx, 0, cz - dw / 2], [dx, 0, cz + dw / 2], [dx, dh, cz + dw / 2], [dx, dh, cz - dw / 2], 1, 1, 1, 1, nrm, [0.45, 0.3, 0.2]);
  } else {
    const dz = off + nrm[2] * 0.04;
    dg.quad([cx - dw / 2, 0, dz], [cx + dw / 2, 0, dz], [cx + dw / 2, dh, dz], [cx - dw / 2, dh, dz], 1, 1, 1, 1, nrm, [0.45, 0.3, 0.2]);
  }
  const lit = Math.random() < 0.5;
  const rows = two ? [1.6, 4.4] : [1.7];
  for (const ry of rows) {
    if (ry > h - 0.6) continue;
    for (const s of [-1, 1]) {
      const p = (front === 'x' ? cx : cz) + s * (half * 0.55);
      if (front === 'x') windowQuad(off + nrm[0] * 0.02, ry, p, 1.3, 1.25, nrm, lit && Math.random() < 0.7);
      else windowQuad(p, ry, off + nrm[2] * 0.02, 1.3, 1.25, nrm, lit && Math.random() < 0.7);
    }
  }
  const sideN = front === 'x' ? [[1, 0, 0], [-1, 0, 0]] : [[0, 0, 1], [0, 0, -1]];
  for (const nn of sideN) {
    const ax = Math.abs(nn[0]);
    const p = (ax ? cx : cz) + (nn[0] || nn[2]) * (ax ? w / 2 : d / 2);
    for (const ry of rows) {
      if (ry > h - 0.6) continue;
      const along = ax ? cz : cx;
      if (ax) windowQuad(p + nn[0] * 0.02, ry, along + rnd(-0.8, 0.8), 1.2, 1.2, nn, lit && Math.random() < 0.6);
      else windowQuad(along + rnd(-0.8, 0.8), ry, p + nn[2] * 0.02, 1.2, 1.2, nn, lit && Math.random() < 0.6);
    }
  }
  const sg = wb().b('concrete');
  if (front === 'x') sg.box(cx, 0.08, cz, w * 0.5, 0.16, 1.4, 2, [0.85, 0.85, 0.85]);
  else sg.box(cx, 0.08, cz, 1.4, 0.16, d * 0.5, 2, [0.85, 0.85, 0.85]);
  addBuildCol(cx, cz, w, d, h, 0);
  W.buildings.push({ x: cx, z: cz, w, d, h, tex: 'house' });
  return { w, d, h, face };
}
function polyGround(name, pts, y, col, uvS) {
  const g = wb().b(name);
  const cx2 = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cz2 = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const u = uvS || 4;
  const i0 = g.vert([cx2, y, cz2], [0, 1, 0], [cx2 / u, cz2 / u], col);
  const idxs = pts.map(p => g.vert([p[0], y, p[1]], [0, 1, 0], [p[0] / u, p[1] / u], col));
  for (let i = 0; i < pts.length; i++) {
    const a = idxs[i], b = idxs[(i + 1) % pts.length];
    g.idx.push(i0, b, a);
  }
}

function genDowntown(lot) {
  const inner = 4;
  const x0 = lot.x0 + inner, x1 = lot.x1 - inner, z0 = lot.z0 + inner, z1 = lot.z1 - inner;
  const split = Math.random() < 0.4;
  const parts = split
    ? [[x0, z0, (x0 + x1) / 2 - 0.5, z1], [(x0 + x1) / 2 + 0.5, z0, x1, z1]]
    : [[x0, z0, x1, z1]];
  for (const [ax, az, bx2, bz2] of parts) {
    const cx = (ax + bx2) / 2, cz = (az + bz2) / 2;
    const w = bx2 - ax, d = bz2 - az;
    if (!freeSpot(cx, cz, w, d)) continue;
    const tex = pick(['fac_office', 'fac_glass', 'fac_glass', 'fac_apt']);
    const h = rnd(24, 88);
    const ph = rnd(5, 7);
    roomShell(cx, cz, w, d, ph, { tex: 'storefront', name: 'tower', ceil: ph - 0.05, doorW: 4 });
    lobbyProps(cx, cz, w, d, ph - 0.05);
    tower(cx, cz, w - rnd(2, 5), d - rnd(2, 5), h, tex);
    if (Math.random() < 0.35) billboard(cx + rnd(-4, 4), 6 + h + rnd(3, 6), cz + (Math.random() < 0.5 ? -d / 2 : d / 2), rnd(8, 14), rnd(3.5, 5), Math.random() < 0.5 ? 0 : PI, pick(['ad1', 'ad2', 'ad3']));
  }
}
function genMid(lot) {
  const inner = 3;
  const x0 = lot.x0 + inner, x1 = lot.x1 - inner, z0 = lot.z0 + inner, z1 = lot.z1 - inner;
  const cols = rndInt(2, 3), rows = rndInt(2, 3);
  const cw = (x1 - x0) / cols, cd = (z1 - z0) / rows;
  const texs = ['fac_apt', 'fac_brick', 'fac_office', 'fac_beige', 'warehouse'];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    if (Math.random() < 0.12) continue;
    const cx = x0 + cw * (i + 0.5), cz = z0 + cd * (j + 0.5);
    const w = cw - rnd(1.5, 3.5), d = cd - rnd(1.5, 3.5);
    if (!freeSpot(cx, cz, w, d)) continue;
    const tex = pick(texs);
    if (tex === 'warehouse') {
      const g = wb().b('metal');
      const h = rnd(7, 11);
      g.box(cx, h / 2, cz, w, h, d, 6, [0.75, 0.78, 0.82]);
      const r = wb().b('roof_tar'); r.box(cx, h + 0.2, cz, w + 0.5, 0.4, d + 0.5, 4, [0.7, 0.7, 0.7]);
      addBuildCol(cx, cz, w, d, h, 0);
      W.buildings.push({ x: cx, z: cz, w, d, h, tex: 'warehouse' });
    } else if (Math.random() < 0.6) {
      midBuilding(cx, cz, w, d, rnd(9, 30), tex, Math.random() < 0.55);
    } else {
      const h = rnd(5, 9);
      const g = wb().b(tex);
      g.box(cx, h / 2, cz, w, h, d, 8, [rnd(0.8, 1), rnd(0.8, 1), rnd(0.8, 1)]);
      const r = wb().b('roof_red'); r.roof(cx, h, cz, w + 0.6, 1.6, d + 0.6, 2.4, [1, 1, 1]);
      addBuildCol(cx, cz, w, d, h, 0);
      W.buildings.push({ x: cx, z: cz, w, d, h, tex: 'house' });
    }
  }
  if (Math.random() < 0.5) billboard(x0 + rnd(2, 8), rnd(9, 14), z0, rnd(7, 11), 3.5, 0, pick(['ad1', 'ad2', 'ad3']));
}
function genSuburb(lot) {
  const plots = [
    [lot.x0 + 1.5, lot.z0 + 1.5, 0],
    [lot.x1 - 13, lot.z0 + 1.5, 0],
    [lot.x0 + 1.5, lot.z1 - 11, 1],
    [lot.x1 - 13, lot.z1 - 11, 1]
  ];
  for (const [px, pz, face] of plots) {
    if (Math.random() < 0.14) { tree(px + 6, pz + 5, rnd(1, 1.5)); continue; }
    const w = rnd(8.5, 11.5), d = rnd(7, 9.5);
    const hx = px + w / 2, hz = pz + d / 2;
    if (freeSpot(hx, hz, w, d)) house(hx, hz, Math.random() < 0.5 ? face : (face + 2) % 4);
    const dg = wb().b('concrete');
    if (face === 0) dg.plane(hx + w * 0.3, 0.16, pz + d + 3, 3, 6, 3, [0.8, 0.8, 0.8]);
    else dg.plane(hx + w * 0.3, 0.16, pz - d / 2 - 3, 3, 6, 3, [0.8, 0.8, 0.8]);
    fenceRun(lot.x0 + 0.6, lot.z0 + 0.6, lot.x1 - 0.6, lot.z0 + 0.6);
    if (Math.random() < 0.75) tree(lot.x0 + rnd(2, lot.x1 - lot.x0 - 2), lot.z0 + rnd(2, lot.z1 - lot.z0 - 2), rnd(0.7, 1.1));
    break;
  }
  if (Math.random() < 0.8) {
    const w = rnd(8.5, 11.5), d = rnd(7, 9.5);
    const hx = lot.x1 - 6 - w / 2, hz = lot.z1 - 5 - d / 2;
    if (freeSpot(hx, hz, w, d)) house(hx, hz, Math.random() < 0.5 ? 1 : 3);
    if (Math.random() < 0.8) tree(lot.x0 + rnd(3, 12), lot.z0 + rnd(3, 12), rnd(0.7, 1.2));
  }
  if (Math.random() < 0.5) bin(lot.x0 + rnd(1, 4), lot.z0 + rnd(1, 4));
}
function genPark(lot) {
  const { x0, z0, x1, z1, cx, cz } = lot;
  const pg = wb().b('sidewalk');
  pg.plane(cx, 0.03, cz, x1 - x0, 3.2, 4, [0.92, 0.9, 0.86]);
  pg.plane(cx, 0.03, cz, 3.2, z1 - z0, 4, [0.92, 0.9, 0.86]);
  const pts = [];
  const px = cx - 8, pz = cz - 6, pr = 7.5;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    pts.push([px + Math.cos(a) * pr * rnd(0.85, 1.15), pz + Math.sin(a) * pr * 0.72 * rnd(0.85, 1.15)]);
  }
  polyGround('pond', pts, 0.07, [0.5, 0.75, 0.95], 6);
  const rg = wb().b('concrete');
  rg.box(px, 0.1, pz - pr * 0.72 - 0.3, pr * 1.6, 0.3, 0.7, 2, [0.75, 0.75, 0.72]);
  for (let i = 0; i < 22; i++) {
    const tx = rnd(x0 + 2, x1 - 2), tz = rnd(z0 + 2, z1 - 2);
    if (dist2d(tx, tz, px, pz) < pr + 2.5) continue;
    if (Math.abs(tx - cx) < 3 || Math.abs(tz - cz) < 3) continue;
    tree(tx, tz, rnd(0.9, 1.5));
  }
  bench(cx + 5, cz + 3, 0.4); bench(cx - 6, cz - 4, -1.2); bench(cx + 4, cz - 7, 2.6);
  W.lamps.push({ p: [cx + 8, 5.4, cz + 8], x: cx + 8, z: cz + 8 });
  const lg = wb().b('metal'), bg = wb().b('bulb');
  lg.cyl(cx + 8, 0, cz + 8, 0.09, 5.4, 6, 2, [0.3, 0.32, 0.35]);
  bg.box(cx + 8, 5.5, cz + 8, 0.35, 0.3, 0.35, 2, [1, 0.97, 0.9]);
  addCol([cx + 7.8, 0, cz + 7.8], [cx + 8.2, 2, cz + 8.2], 'lamp');
  W.parkBlocks.push([cx, cz]);
}
function genSafehouse(lot) {
  const { cx, cz } = lot;
  const w = 15, d = 11, h1 = 3.3, h2 = 6.8;
  const bx = cx, bz = cz;
  const wallC = [0.85, 0.83, 0.78];
  const g = wb().b('fac_white');
  const t = 0.3, doorW = 1.8;
  const fz = bz - d / 2;
  g.box(bx - (doorW / 2 + (w - doorW) / 4), h1 / 2, fz, (w - doorW) / 2, h1, t, 3, wallC);
  g.box(bx + (doorW / 2 + (w - doorW) / 4), h1 / 2, fz, (w - doorW) / 2, h1, t, 3, wallC);
  g.box(bx, h1 - 0.55, fz, doorW, 1.1, t, 3, wallC);
  g.box(bx + w / 2 - t / 2, h1 / 2, bz, t, h1, d, 3, wallC);
  g.box(bx - w / 2 + t / 2, h1 / 2, bz, t, h1, d, 3, wallC);
  g.box(bx, h1 / 2, bz + d / 2 - t / 2, w, h1, t, 3, wallC);
  g.box(bx, (h1 + h2) / 2, bz, w, h2 - h1, d, 3, wallC);
  const rg = wb().b('roof_dark');
  rg.roof(bx, h2, bz, w + 0.8, 2.0, d + 0.8, 2.5, [1, 1, 1]);
  windowQuad(bx - 4.2, 1.7, fz - t / 2 - 0.02, 1.6, 1.4, [0, 0, -1], true);
  windowQuad(bx + 4.2, 1.7, fz - t / 2 - 0.02, 1.6, 1.4, [0, 0, -1], false);
  windowQuad(bx - 3, 5.1, fz - 0.16, 1.5, 1.3, [0, 0, -1], Math.random() < 0.5);
  windowQuad(bx + 3, 5.1, fz - 0.16, 1.5, 1.3, [0, 0, -1], Math.random() < 0.5);
  // interior shell
  const iw = wb().b('int_wall');
  const ix0 = bx - w / 2 + t, ix1 = bx + w / 2 - t, iz0 = bz - d / 2 + t, iz1 = bz + d / 2 - t;
  const inN = (a, b, c, d2, n) => iw.quad(a, b, c, d2, vdist(a, b) / 2.4, h1 / 2.4, 1, 1, n, [1, 1, 1]);
  inN([ix0, 0, iz0], [ix1, 0, iz0], [ix1, h1, iz0], [ix0, h1, iz0], [0, 0, 1]);
  inN([ix1, 0, iz1], [ix0, 0, iz1], [ix0, h1, iz1], [ix1, h1, iz1], [0, 0, -1]);
  inN([ix0, 0, iz1], [ix0, 0, iz0], [ix0, h1, iz0], [ix0, h1, iz1], [1, 0, 0]);
  inN([ix1, 0, iz0], [ix1, 0, iz1], [ix1, h1, iz1], [ix1, h1, iz0], [-1, 0, 0]);
  const fg = wb().b('int_floor');
  fg.plane(bx, 0.03, bz, w - 2 * t, d - 2 * t, 3, [1, 1, 1]);
  iw.quad([ix0, h1 - 0.02, iz1], [ix1, h1 - 0.02, iz1], [ix1, h1 - 0.02, iz0], [ix0, h1 - 0.02, iz0], 4, 4, 1, 1, [0, -1, 0], [0.95, 0.95, 0.95]);
  const wg = wb().b('wood'), cg = wb().b('cloth'), mg2 = wb().b('metal');
  cg.plane(bx, 0.05, bz + 1.5, 5, 4, 4, [0.7, 0.25, 0.3]);
  wg.box(bx - 4.5, 0.4, iz1 - 1.6, 2.1, 0.55, 4.2, 1.5, [0.55, 0.4, 0.35]);
  wg.box(bx - 4.5, 0.75, iz1 - 3.0, 2.1, 0.3, 1.2, 1.5, [0.9, 0.9, 0.92]);
  wg.box(bx - 4.5, 0.8, iz1 - 1.6, 2.0, 0.35, 4.0, 1.5, [0.75, 0.2, 0.25]);
  wg.box(bx - 4.5, 1.3, iz1 - 0.35, 2.2, 1.1, 0.18, 1.5, [0.5, 0.36, 0.3]);
  addCol([bx - 5.6, 0, iz1 - 3.8], [bx - 3.4, 1.2, iz1 + 0.5], 'bed');
  wg.box(ix1 - 1.6, 0.35, bz + 1.2, 3.0, 0.6, 1.3, 1.5, [0.4, 0.45, 0.5]);
  wg.box(ix1 - 1.6, 0.85, bz + 1.75, 3.0, 0.7, 0.3, 1.5, [0.36, 0.4, 0.46]);
  addCol([ix1 - 3.2, 0, bz + 0.5], [ix1 - 0.1, 1.3, bz + 2.0], 'couch');
  wg.box(bx + 1.5, 0.38, bz - 1.0, 2.4, 0.12, 1.3, 1.5, [0.6, 0.45, 0.3]);
  addCol([bx + 0.2, 0, bz - 1.7], [bx + 2.8, 0.8, bz - 0.3], 'table');
  wg.box(bx + 1.5, 0.5, iz1 - 0.4, 2.0, 1.0, 0.5, 1.5, [0.3, 0.28, 0.26]);
  const tv = wb().b('bulb');
  tv.box(bx + 1.5, 1.9, iz1 - 0.5, 2.6, 1.5, 0.12, 1, [0.15, 0.5, 0.85]);
  mg2.box(bx + 1.5, 1.1, iz1 - 0.45, 2.8, 0.15, 0.6, 2, [0.2, 0.2, 0.22]);
  mg2.box(ix0 + 1.8, 0.5, bz - 2.5, 3.4, 1.0, 1.4, 2, [0.7, 0.7, 0.72]);
  addCol([ix0 + 0.1, 0, bz - 3.2], [ix0 + 3.5, 1.1, bz - 1.8], 'counter');
  wg.box(ix0 + 0.9, 1.1, iz0 + 1.6, 1.4, 2.2, 0.7, 1.5, [0.5, 0.38, 0.28]);
  addCol([ix0 + 0.2, 0, iz0 + 1.2], [ix0 + 1.6, 2.2, iz0 + 2.0], 'wardrobe');
  const lm = wb().b('bulb');
  lm.cyl(bx, h1 - 0.05, bz + 0.5, 0.35, 0.18, 8, 1, [1, 0.95, 0.85]);
  W.lamps.push({ p: [bx, h1 - 0.3, bz + 0.5], x: bx, z: bz, indoor: true });
  addCol([bx - w / 2, 0, bz - d / 2], [bx + w / 2, h2, bz - d / 2 + t], 'wall');
  addCol([bx - w / 2, 0, bz + d / 2 - t], [bx + w / 2, h2, bz + d / 2], 'wall');
  addCol([bx - w / 2, 0, bz - d / 2], [bx - w / 2 + t, h2, bz + d / 2], 'wall');
  addCol([bx + w / 2 - t, 0, bz - d / 2], [bx + w / 2, h2, bz + d / 2], 'wall');
  addCol([bx - doorW / 2, 2.1, bz - d / 2 - 0.15], [bx + doorW / 2, h1, bz - d / 2 + 0.15], 'wall');
  W.safe = [bx, 0, fz - 1.6];
  W.interiorExit = [bx, 0.15, fz - 1.6];
  W.safehouse = { x: bx, z: bz, w, d, door: [bx, fz] };
  W.interiors.push({ x0: bx - w / 2 + t, z0: bz - d / 2 + t, x1: bx + w / 2 - t, z1: bz + d / 2 - t, name: 'safehouse' });
}

/* ---------------- enterable-room shell (walls w/ door gap, interior, ceiling) ---------------- */
function signQuad(g, cx, y0, y1, z, w, texSide) {
  // sign facing -Z at plane z (front of building)
  const hw = w / 2;
  g.quad([cx + hw, y0, z], [cx - hw, y0, z], [cx - hw, y1, z], [cx + hw, y1, z],
    1, 1, 1, 1, [0, 0, -1], null);
}
function lobbyProps(cx, cz, w, d, ceil) {
  // a reception desk + ceiling light so walk-in bases aren't empty boxes
  const dg = wb().b('wood');
  const dw = Math.min(3.0, w * 0.3);
  dg.box(cx + w * 0.22, 0.55, cz + d * 0.18, dw, 1.1, 0.95, 2, [0.5, 0.34, 0.24]);
  addCol([cx + w * 0.22 - dw / 2, 0, cz + d * 0.18 - 0.5], [cx + w * 0.22 + dw / 2, 1.1, cz + d * 0.18 + 0.5], 'furn');
  const bg = wb().b('bulb');
  bg.box(cx, ceil - 0.3, cz, 1.3, 0.16, 1.3, 1, [1, 1, 1]);
}
function roomShell(cx, cz, w, d, h, o = {}) {
  const tex = o.tex || 'fac_white';
  const tint = o.tint || [1, 1, 1];
  const door = o.door || 's';
  const doorW = o.doorW || 3.6;
  const doorH = 2.9;
  const t = 0.36;
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const g = wb().b(tex);
  const wallBox = (ax, az, bx2, bz2, y0, y1) => {
    const sx = (ax + bx2) / 2, sz = (az + bz2) / 2;
    const sw = Math.max(Math.abs(bx2 - ax), t), sd = Math.max(Math.abs(bz2 - az), t);
    g.box(sx, (y0 + y1) / 2, sz, sw, y1 - y0, sd, 8, tint);
    addCol([sx - sw / 2, y0, sz - sd / 2], [sx + sw / 2, y1, sz + sd / 2], 'wall');
  };
  // south wall (z0) carries the door by default
  if (door === 's') {
    wallBox(x0, z0, cx - doorW / 2, z0 + t, 0, h);
    wallBox(cx + doorW / 2, z0, x1, z0 + t, 0, h);
    wallBox(cx - doorW / 2 - 0.1, z0, cx + doorW / 2 + 0.1, z0 + t, doorH, h);
  } else wallBox(x0, z0, x1, z0 + t, 0, h);
  wallBox(x0, z1 - t, x1, z1, 0, h);
  wallBox(x0, z0, x0 + t, z1, 0, h);
  wallBox(x1 - t, z0, x1, z1, 0, h);
  // roof cap
  const r = wb().b('roof_tar');
  r.box(cx, h + 0.15, cz, w + 0.4, 0.3, d + 0.4, 4, [0.7, 0.7, 0.7]);
  // interior surfaces (inward-facing)
  const iw = wb().b('int_wall');
  const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t;
  const IH = o.ceil || h;
  const inQ = (a, b, c, d2, n) => iw.quad(a, b, c, d2, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2.4, IH / 2.4, 1, 1, n, o.wallCol || [1, 1, 1]);
  inQ([ix0, 0, iz0], [ix1, 0, iz0], [ix1, IH, iz0], [ix0, IH, iz0], [0, 0, 1]);
  inQ([ix1, 0, iz1], [ix0, 0, iz1], [ix0, IH, iz1], [ix1, IH, iz1], [0, 0, -1]);
  inQ([ix0, 0, iz1], [ix0, 0, iz0], [ix0, IH, iz0], [ix0, IH, iz1], [1, 0, 0]);
  inQ([ix1, 0, iz0], [ix1, 0, iz1], [ix1, IH, iz1], [ix1, IH, iz0], [-1, 0, 0]);
  if (door === 's') {
    // split the south interior wall around the doorway
    iw.quad([ix0, 0, iz0], [cx - doorW / 2, 0, iz0], [cx - doorW / 2, IH, iz0], [ix0, IH, iz0],
      (cx - doorW / 2 - ix0) / 2.4, IH / 2.4, 1, 1, [0, 0, 1], o.wallCol || [1, 1, 1]);
    iw.quad([cx + doorW / 2, 0, iz0], [ix1, 0, iz0], [ix1, IH, iz0], [cx + doorW / 2, IH, iz0],
      (ix1 - cx - doorW / 2) / 2.4, IH / 2.4, 1, 1, [0, 0, 1], o.wallCol || [1, 1, 1]);
    iw.quad([cx - doorW / 2, doorH, iz0], [cx + doorW / 2, doorH, iz0], [cx + doorW / 2, IH, iz0], [cx - doorW / 2, IH, iz0],
      doorW / 2.4, (IH - doorH) / 2.4, 1, 1, [0, 0, 1], o.wallCol || [1, 1, 1]);
  }
  // ceiling (faces down) + floor
  iw.quad([ix0, IH - 0.02, iz1], [ix1, IH - 0.02, iz1], [ix1, IH - 0.02, iz0], [ix0, IH - 0.02, iz0],
    w / 2.4, d / 2.4, 1, 1, [0, -1, 0], o.ceilCol || [0.95, 0.95, 0.95]);
  const fg = wb().b('int_floor');
  fg.plane(cx, 0.03, cz, w - 2 * t, d - 2 * t, 3, o.floorCol || [1, 1, 1]);
  // storefront glass + door frame on the front
  if (o.glass !== false) {
    const gl = wb().b('glass');
    const gz = door === 's' ? z0 - 0.04 : z1 + 0.04;
    const nz = door === 's' ? [0, 0, -1] : [0, 0, 1];
    if (door === 's') {
      gl.quad([cx + doorW / 2 + 0.3, 0.4, gz], [x1 - 0.5, 0.4, gz], [x1 - 0.5, 2.6, gz], [cx + doorW / 2 + 0.3, 2.6, gz], 1, 1, 1, 1, nz, null);
      gl.quad([x0 + 0.5, 0.4, gz], [cx - doorW / 2 - 0.3, 0.4, gz], [cx - doorW / 2 - 0.3, 2.6, gz], [x0 + 0.5, 2.6, gz], 1, 1, 1, 1, nz, null);
    }
  }
  W.interiors.push({ x0: ix0, z0: iz0, x1: ix1, z1: iz1, name: o.name || 'room' });
  W.buildings.push({ x: cx, z: cz, w, d, h, tex: o.mapTex || 'house' });
  return { cx, cz, w, d, h, x0, x1, z0, z1, doorPos: door === 's' ? [cx, z0 - 1.6] : [cx, z1 + 1.6], t };
}
function genHospital(lot) {
  const { cx, cz } = lot;
  const w = 26, d = 18, h = 14;
  const shell = roomShell(cx, cz, w, d, h, {
    tex: 'fac_white', tint: [0.95, 0.97, 1], ceil: 9.5,
    name: 'hospital', mapTex: 'hospital', doorW: 4.2, glass: false
  });
  // canopy + sign + entrance glass (south)
  const cg = wb().b('concrete');
  cg.box(cx, 3.4, cz - d / 2 - 2.2, 10, 0.5, 4.4, 3, [0.9, 0.9, 0.9]);
  cg.box(cx - 4.5, 1.7, cz - d / 2 - 4.2, 0.5, 3.4, 0.5, 2, [0.8, 0.8, 0.8]);
  cg.box(cx + 4.5, 1.7, cz - d / 2 - 4.2, 0.5, 3.4, 0.5, 2, [0.8, 0.8, 0.8]);
  const sg = wb().b('sign_hosp');
  signQuad(sg, cx, 6.5, 10, cz - d / 2 - 0.06, 12);
  const gl = wb().b('glass');
  gl.quad([cx + 3, 0.3, cz - d / 2 - 0.05], [cx + 9, 0.3, cz - d / 2 - 0.05], [cx + 9, 3.4, cz - d / 2 - 0.05], [cx + 3, 3.4, cz - d / 2 - 0.05], 1, 1, 1, 1, [0, 0, -1], null);
  gl.quad([cx - 9, 0.3, cz - d / 2 - 0.05], [cx - 3, 0.3, cz - d / 2 - 0.05], [cx - 3, 3.4, cz - d / 2 - 0.05], [cx - 9, 3.4, cz - d / 2 - 0.05], 1, 1, 1, 1, [0, 0, -1], null);
  // interior: reception + beds
  const wg = wb().b('wood'), mg = wb().b('metal'), cw = wb().b('cloth');
  wg.box(cx + 3, 0.6, cz + 2.5, 9, 1.2, 1.6, 2, [0.85, 0.87, 0.9]);
  addCol([cx - 1.5, 0, cz + 1.7], [cx + 7.5, 1.3, cz + 3.3], 'counter');
  W.shops.push({ x: cx + 3, z: cz + 0.8, r: 5, type: 'hospital', label: 'Hospital reception — press E to heal ($200)' });
  for (const [bx2, bz2] of [[cx - 8, cz - 3], [cx - 8, cz + 2]]) {
    mg.box(bx2, 0.5, bz2, 2.4, 0.5, 5, 2, [0.9, 0.92, 0.95]);
    cw.box(bx2, 0.9, bz2, 2.2, 0.4, 4.6, 2, [0.75, 0.85, 0.95]);
    addCol([bx2 - 1.3, 0, bz2 - 2.6], [bx2 + 1.3, 1.1, bz2 + 2.6], 'bed');
  }
  wg.box(cx - 8, 1.1, cz + 6, 4, 1.6, 1.6, 2, [0.7, 0.72, 0.76]);
  addCol([cx - 10, 0, cz + 5.2], [cx - 6, 1.9, cz + 6.8], 'desk');
  // ceiling lamps
  const lg = wb().b('bulb');
  lg.box(cx - 3, 4.5, cz, 3.4, 0.12, 0.8, 1, [1, 1, 1]);
  lg.box(cx + 5, 4.5, cz - 3, 3.4, 0.12, 0.8, 1, [1, 1, 1]);
  W.lamps.push({ p: [cx - 3, 4.3, cz], x: cx - 3, z: cz, indoor: true });
  W.lamps.push({ p: [cx + 5, 4.3, cz - 3], x: cx + 5, z: cz - 3, indoor: true });
  // ---- mezzanine ward (upper floor over the back half) ----
  const ix0 = cx - w / 2 + 0.36, ix1 = cx + w / 2 - 0.36;
  const iz0 = cz - d / 2 + 0.36, iz1 = cz + d / 2 - 0.36;
  const MZ = 4.6;                                  // slab top height
  const slabZ0 = cz + 1, slabZ1 = iz1;
  const sli = wb().b('concrete');
  sli.box(cx, MZ - 0.15, (slabZ0 + slabZ1) / 2, ix1 - ix0, 0.3, slabZ1 - slabZ0, 6, [0.88, 0.88, 0.9]);
  // slab underside gets an interior finish strip along the edge
  const sedge = wb().b('int_wall');
  sedge.quad([ix0, MZ - 0.3, slabZ0], [ix1, MZ - 0.3, slabZ0], [ix1, MZ, slabZ0], [ix0, MZ, slabZ0],
    (ix1 - ix0) / 2.4, 0.3 / 2.4, 1, 1, [0, 0, -1], [0.95, 0.95, 0.95]);
  // railing along the open edge (visual only — colliders are height-agnostic)
  const rail = wb().b('metal');
  for (let i = 0; i <= 8; i++) {
    const rx = ix0 + (ix1 - ix0) * i / 8;
    rail.box(rx, MZ + 0.5, slabZ0, 0.09, 1, 0.09, 1, [0.62, 0.66, 0.72]);
  }
  rail.box(cx, MZ + 1, slabZ0, ix1 - ix0, 0.08, 0.1, 4, [0.66, 0.7, 0.76]);
  // stairs along the west wall: ground (z = cz-8) up to the slab (z = cz+1.5)
  const stx = ix0 + 1.5, stw = 2.4;
  const zB = cz - 8, zT = cz + 1.5;
  const rise = MZ, N = 10, runStep = (zT - zB) / N;
  const stp = wb().b('concrete');
  for (let i = 0; i < N; i++) {
    const top = rise * (i + 1) / N;
    const zc = zB + (i + 0.5) * runStep;
    stp.box(stx, top / 2, zc, stw, top, runStep + 0.02, 2, [0.8, 0.8, 0.82]);
  }
  // stair railing
  for (let i = 0; i <= 4; i++) {
    const zz = zB + (zT - zB) * i / 4;
    const yy = rise * i / 4;
    rail.box(stx - stw / 2 - 0.1, yy + 0.55, zz, 0.08, 1.1, 0.08, 1, [0.5, 0.54, 0.6]);
    rail.box(stx + stw / 2 + 0.1, yy + 0.55, zz, 0.08, 1.1, 0.08, 1, [0.5, 0.54, 0.6]);
  }
  // upstairs ward: beds + nurse desk
  const wgu = wb().b('wood'), cwu = wb().b('cloth'), mgu = wb().b('metal');
  for (const [bx2, bz2] of [[cx + 6, cz + 4], [cx + 6, cz + 7]]) {
    mgu.box(bx2, MZ + 0.45, bz2, 2.2, 0.4, 4.4, 2, [0.9, 0.92, 0.95]);
    cwu.box(bx2, MZ + 0.8, bz2, 2, 0.35, 4, 2, [0.78, 0.87, 0.96]);
  }
  wgu.box(cx - 7, MZ + 0.6, cz + 6.5, 5, 1.2, 1.5, 2, [0.7, 0.72, 0.76]);
  const lgu = wb().b('bulb');
  lgu.box(cx + 2, 9.3, cz + 4, 3.4, 0.12, 0.8, 1, [1, 1, 1]);
  W.lamps.push({ p: [cx + 2, 9.1, cz + 4], x: cx + 2, z: cz + 4, indoor: true });
  // walkable stairs + standing area upstairs
  W.ramps.push({ x0: stx - stw / 2, x1: stx + stw / 2, z0: zT, z1: zB, y0: MZ, y1: 0, axis: 'z' });
  W.roofSpots.push({ x0: ix0, z0: slabZ0, x1: ix1, z1: slabZ1, y: MZ });
  W.hosp = [cx, 0.15, cz - d / 2 - 5];
}
function genPolice(lot) {
  const { cx, cz } = lot;
  const w = 22, d = 16, h = 11;
  const shell = roomShell(cx, cz, w, d, h, {
    tex: 'fac_office', tint: [0.9, 0.95, 1.05], ceil: 4.2,
    name: 'police', mapTex: 'police', doorW: 4
  });
  const sg = wb().b('sign_police');
  signQuad(sg, cx, 5, 8, cz - d / 2 - 0.06, 10);
  const gl = wb().b('glass');
  gl.quad([cx + 2.8, 0.3, cz - d / 2 - 0.05], [cx + 8, 0.3, cz - d / 2 - 0.05], [cx + 8, 3.2, cz - d / 2 - 0.05], [cx + 2.8, 3.2, cz - d / 2 - 0.05], 1, 1, 1, 1, [0, 0, -1], null);
  gl.quad([cx - 8, 0.3, cz - d / 2 - 0.05], [cx - 2.8, 0.3, cz - d / 2 - 0.05], [cx - 2.8, 3.2, cz - d / 2 - 0.05], [cx - 8, 3.2, cz - d / 2 - 0.05], 1, 1, 1, 1, [0, 0, -1], null);
  // interior: front desk, cells with bars, evidence locker
  const wg = wb().b('wood'), mg = wb().b('metal');
  wg.box(cx, 0.6, cz + 1.5, 10, 1.2, 1.5, 2, [0.5, 0.55, 0.62]);
  addCol([cx - 5, 0, cz + 0.7], [cx + 5, 1.3, cz + 2.3], 'counter');
  W.shops.push({ x: cx, z: cz - 0.5, r: 4.5, type: 'police', label: 'Police desk — press E to take evidence armor' });
  // holding cell (back-left) with bars
  const ix0 = cx - w / 2 + 0.36;
  mg.box(ix0 + 4.5, 1.6, cz - 4.5, 0.18, 3.2, 6.5, 2, [0.62, 0.65, 0.7]);
  for (let i = 0; i < 6; i++) mg.box(ix0 + 4.5, 1.6, cz - 7.5 + i * 1.1, 0.1, 3.2, 0.16, 1, [0.55, 0.58, 0.63]);
  addCol([ix0 + 4.4, 0, cz - 7.8], [ix0 + 4.7, 3.2, cz - 1.3], 'bars');
  wg.box(ix0 + 2, 0.5, cz - 6, 3.4, 1, 1.4, 2, [0.4, 0.44, 0.5]);
  // evidence locker (back-right)
  mg.box(cx + 7, 1.4, cz - 6.5, 2.6, 2.8, 1.2, 2, [0.55, 0.6, 0.55]);
  addCol([cx + 5.6, 0, cz - 7.2], [cx + 8.4, 2.9, cz - 5.9], 'locker');
  const lg = wb().b('bulb');
  lg.box(cx, 4.1, cz, 3.2, 0.12, 0.8, 1, [1, 1, 1]);
  W.lamps.push({ p: [cx, 3.9, cz], x: cx, z: cz, indoor: true });
  W.police = [cx, 0.15, cz - d / 2 - 4];
}
function genGasStation(lot) {
  const { cx, cz } = lot;
  const sw = 12, sd = 8;
  const sx = cx + 6, sz = lot.z1 - 5;
  const g = wb().b('storefront');
  const x0s = sx - sw / 2, x1s = sx + sw / 2, z0s = sz - sd / 2, z1s = sz + sd / 2;
  // front wall with a door gap (facing the pumps)
  const doorW = 3.2, dx = x0s + 4.4;
  g.box((x0s + (dx - doorW / 2)) / 2, 2.1, z0s, (dx - doorW / 2 - x0s), 4.2, 0.3, 3, [0.9, 0.9, 0.92]);
  g.box(((dx + doorW / 2) + x1s) / 2, 2.1, z0s, (x1s - dx - doorW / 2), 4.2, 0.3, 3, [0.9, 0.9, 0.92]);
  g.box(dx, 3.6, z0s, doorW + 0.2, 1.2, 0.3, 3, [0.9, 0.9, 0.92]);
  addCol([x0s, 0, z0s - 0.1], [dx - doorW / 2, 4.2, z0s + 0.3], 'wall');
  addCol([dx + doorW / 2, 0, z0s - 0.1], [x1s, 4.2, z0s + 0.3], 'wall');
  const c2 = wb().b('concrete');
  c2.box(sx, 2.1, z1s - 0.15, sw, 4.2, 0.3, 3, [0.85, 0.85, 0.85]);
  c2.box(x0s + 0.15, 2.1, sz, 0.3, 4.2, sd, 3, [0.85, 0.85, 0.85]);
  c2.box(x1s - 0.15, 2.1, sz, 0.3, 4.2, sd, 3, [0.85, 0.85, 0.85]);
  addCol([x0s, 0, z1s - 0.3], [x1s, 4.2, z1s], 'wall');
  addCol([x0s, 0, z0s], [x0s + 0.3, 4.2, z1s], 'wall');
  addCol([x1s - 0.3, 0, z0s], [x1s, 4.2, z1s], 'wall');
  const rr = wb().b('roof_tar'); rr.box(sx, 4.4, sz, sw + 0.6, 0.4, sd + 0.6, 4, [0.9, 0.9, 0.9]);
  // mini-mart interior
  const ifl = wb().b('int_floor');
  ifl.plane(sx, 0.03, sz, sw - 0.8, sd - 0.8, 3, [1, 1, 1]);
  const iw2 = wb().b('int_wall');
  iw2.quad([x0s + 0.3, 0, z1s - 0.3], [x1s - 0.3, 0, z1s - 0.3], [x1s - 0.3, 3.4, z1s - 0.3], [x0s + 0.3, 3.4, z1s - 0.3], 5, 1.6, 1, 1, [0, 0, -1], [1, 1, 1]);
  const wg2 = wb().b('wood');
  wg2.box(sx + 1.5, 0.6, sz + 1.6, 6.5, 1.2, 1.4, 2, [0.75, 0.7, 0.6]);
  addCol([sx - 1.8, 0, sz + 0.9], [sx + 4.8, 1.3, sz + 2.3], 'counter');
  const shg = wb().b('metal');
  for (let i = 0; i < 3; i++) {
    shg.box(x0s + 2.2 + i * 3, 1.1, z1s - 1.4, 2.4, 2.2, 0.8, 2, [0.6, 0.66, 0.72]);
    addCol([x0s + 1.1 + i * 3, 0, z1s - 1.9], [x0s + 3.4 + i * 3, 2.3, z1s - 0.9], 'shelf');
  }
  W.interiors.push({ x0: x0s + 0.3, z0: z0s + 0.3, x1: x1s - 0.3, z1: z1s - 0.3, name: 'mart' });
  W.buildings.push({ x: sx, z: sz, w: sw, d: sd, h: 4.4, tex: 'storefront' });
  W.shops.push({ x: sx + 1.5, z: sz - 0.6, r: 4.6, type: 'mart', label: '24/7 counter — press E to shop' });
  const lgt = wb().b('bulb');
  lgt.box(sx, 3.5, sz - 1, 3, 0.1, 0.7, 1, [1, 1, 1]);
  W.lamps.push({ p: [sx, 3.3, sz - 1], x: sx, z: sz - 1, indoor: true });
  const py = 4.6;
  const pg = wb().b('mark');
  pg.box(cx - 4, py, cz - 2, 16, 0.7, 9, 4, [0.95, 0.95, 0.97]);
  const sg = wb().b('concrete');
  for (const [px, pz] of [[cx - 10, cz - 5.5], [cx + 2, cz - 5.5], [cx - 10, cz + 1.5], [cx + 2, cz + 1.5]]) {
    sg.box(px, py / 2, pz, 0.55, py, 0.55, 2, [0.88, 0.88, 0.9]);
    addCol([px - 0.4, 0, pz - 0.4], [px + 0.4, py, pz + 0.4], 'pillar');
  }
  const lg = wb().b('bulb');
  for (let i = 0; i < 3; i++) lg.box(cx - 9 + i * 4, py - 0.38, cz - 2, 2.4, 0.1, 0.8, 2, [1, 1, 1]);
  const mg = wb().b('metal');
  for (let i = 0; i < 2; i++) {
    const px = cx - 8 + i * 6, pz = cz - 2;
    mg.box(px, 0.85, pz, 1.1, 1.7, 0.7, 2, [0.9, 0.9, 0.92]);
    const colBox = addCol([px - 0.6, 0, pz - 0.45], [px + 0.6, 1.8, pz + 0.45], 'pump');
    W.pumps.push({ box: colBox, hp: 40, x: px, z: pz });
    const scr = wb().b('bulb');
    scr.box(px, 1.3, pz + 0.36, 0.7, 0.5, 0.05, 1, [0.2, 0.9, 0.4]);
    mg.box(px, 0.1, pz, 1.5, 0.2, 1.1, 2, [0.6, 0.6, 0.62]);
  }
  const apron = wb().b('concrete');
  apron.plane(cx - 2, 0.03, cz - 1, 20, 14, 5, [0.92, 0.92, 0.92]);
}

/* ---------------- shops / garage / lobby ---------------- */
function genWeaponsShop(lot) {
  const { cx, cz } = lot;
  const w = 24, d = 16, h = 5.8;
  roomShell(cx, cz, w, d, h, { tex: 'fac_brick', tint: [0.9, 0.72, 0.66], ceil: 4.4, name: 'ammu', doorW: 3.8 });
  const sg = wb().b('sign_ammu');
  signQuad(sg, cx, 3.6, 5.3, cz - d / 2 - 0.06, 14);
  // counter + gun racks
  const wg = wb().b('wood'), mg = wb().b('metal');
  wg.box(cx, 0.62, cz + 3.4, 12, 1.24, 1.7, 2, [0.42, 0.32, 0.26]);
  addCol([cx - 6, 0, cz + 2.5], [cx + 6, 1.35, cz + 4.3], 'counter');
  const back = cz + d / 2 - 0.7;
  for (let i = 0; i < 4; i++) {
    mg.box(cx - 7.5 + i * 5, 2.2, back, 3.6, 2.6, 0.3, 2, [0.3, 0.32, 0.36]);
    // display "guns" silhouettes
    mg.box(cx - 7.5 + i * 5, 2.3, back - 0.2, 2.6, 0.5, 0.18, 1, [0.16, 0.17, 0.19]);
    mg.box(cx - 8.1 + i * 5, 1.6, back - 0.2, 1.2, 0.4, 0.16, 1, [0.2, 0.2, 0.23]);
  }
  const lg = wb().b('bulb');
  lg.box(cx - 4, 4.3, cz, 3.4, 0.12, 0.8, 1, [1, 0.98, 0.92]);
  lg.box(cx + 4, 4.3, cz, 3.4, 0.12, 0.8, 1, [1, 0.98, 0.92]);
  W.lamps.push({ p: [cx - 4, 4.1, cz], x: cx - 4, z: cz, indoor: true });
  W.lamps.push({ p: [cx + 4, 4.1, cz], x: cx + 4, z: cz, indoor: true });
  W.shops.push({ x: cx, z: cz + 1.4, r: 5, type: 'weapons', label: 'Ammu-Nation counter — press E to shop' });
  tree(lot.x0 + 4, lot.z0 + 3, rnd(0.7, 0.95));
}
function genClothesShop(lot) {
  const { cx, cz } = lot;
  const w = 22, d = 15, h = 5.4;
  roomShell(cx, cz, w, d, h, { tex: 'fac_beige', tint: [0.86, 0.9, 1], ceil: 4.2, name: 'clothes', doorW: 3.8 });
  const sg = wb().b('sign_cloth');
  signQuad(sg, cx, 3.4, 5.0, cz - d / 2 - 0.06, 13);
  // clothing racks + counter + mirror
  const wg = wb().b('wood'), cw = wb().b('cloth'), gl = wb().b('glass');
  for (let i = 0; i < 3; i++) {
    const rx = cx - 6 + i * 6;
    wg.box(rx, 0.8, cz - 1, 4.2, 0.16, 1.4, 2, [0.6, 0.5, 0.4]);
    for (let j = 0; j < 5; j++) {
      const cols = [[0.8, 0.2, 0.25], [0.25, 0.4, 0.8], [0.9, 0.85, 0.4], [0.3, 0.7, 0.4], [0.85, 0.85, 0.88]];
      cw.box(rx - 1.7 + j * 0.85, 1.5, cz - 1, 0.7, 1.2, 0.5, 1, cols[(i + j) % 5]);
    }
    addCol([rx - 2.2, 0, cz - 1.8], [rx + 2.2, 1, cz - 0.2], 'rack');
  }
  wg.box(cx + 5.5, 0.6, cz + 4.4, 6, 1.2, 1.5, 2, [0.5, 0.42, 0.36]);
  addCol([cx + 2.5, 0, cz + 3.6], [cx + 8.5, 1.3, cz + 5.2], 'counter');
  gl.quad([cx - 9.5, 0.5, cz + 5.9], [cx - 6.5, 0.5, cz + 5.9], [cx - 6.5, 3.4, cz + 5.9], [cx - 9.5, 3.4, cz + 5.9], 1, 1, 1, 1, [0, 0, -1], [0.8, 0.9, 1]);
  const lg = wb().b('bulb');
  lg.box(cx, 4.1, cz, 4, 0.12, 0.9, 1, [1, 1, 1]);
  W.lamps.push({ p: [cx, 3.9, cz], x: cx, z: cz, indoor: true });
  W.shops.push({ x: cx + 5.5, z: cz + 2.6, r: 5, type: 'clothes', label: 'Wiggles counter — press E to change outfit' });
  tree(lot.x1 - 4, lot.z1 - 4, rnd(0.7, 1));
}
function genFoodShop(lot) {
  const { cx, cz } = lot;
  const w = 22, d = 15, h = 5.4;
  roomShell(cx, cz, w, d, h, { tex: 'storefront', ceil: 4.2, name: 'food', doorW: 4 });
  const sg = wb().b('sign_food');
  signQuad(sg, cx, 3.4, 5.0, cz - d / 2 - 0.06, 13);
  const wg = wb().b('wood'), mt = wb().b('metal');
  wg.box(cx, 0.62, cz + 3.6, 11, 1.24, 1.8, 2, [0.75, 0.35, 0.15]);
  addCol([cx - 5.5, 0, cz + 2.7], [cx + 5.5, 1.35, cz + 4.5], 'counter');
  mt.box(cx, 1.4, cz + 5, 9, 1.4, 1.2, 2, [0.7, 0.72, 0.75]);   // kitchen back
  addCol([cx - 4.5, 0, cz + 4.4], [cx + 4.5, 2.2, cz + 5.6], 'grill');
  for (const [tx, tz] of [[cx - 6, cz - 3.5], [cx + 1, cz - 3.5], [cx + 7, cz - 1]]) {
    wg.box(tx, 0.75, tz, 2.6, 0.14, 2.6, 2, [0.85, 0.8, 0.7]);
    mt.box(tx, 0.4, tz + 1.8, 1.6, 0.8, 0.5, 2, [0.5, 0.52, 0.55]);
    addCol([tx - 1.4, 0, tz - 1.4], [tx + 1.4, 0.9, tz + 1.4], 'table');
  }
  const lg = wb().b('bulb');
  lg.box(cx, 4.1, cz, 4.4, 0.12, 1, 1, [1, 0.97, 0.9]);
  W.lamps.push({ p: [cx, 3.9, cz], x: cx, z: cz, indoor: true });
  W.shops.push({ x: cx, z: cz + 1.6, r: 5, type: 'food', label: 'Burger Shot — press E to order ($20)' });
}
function genGarage(lot) {
  const { cx, cz } = lot;
  const BW = 34, BD = 24;              // building footprint
  const bx = BW / 2, bz = BD / 2;      // half extents
  const g = wb().b('concrete');
  g.plane(cx, 0.04, cz, BW, BD, 4, [0.82, 0.82, 0.83]);
  const w = wb().b('metal');
  // back wall (+Z) and side walls — open bay faces -Z (south)
  w.box(cx, 3, cz + bz - 0.3, BW, 6, 0.6, 6, [0.55, 0.58, 0.62]);
  w.box(cx - bx + 0.3, 3, cz, 0.6, 6, BD, 6, [0.55, 0.58, 0.62]);
  w.box(cx + bx - 0.3, 3, cz, 0.6, 6, BD, 6, [0.55, 0.58, 0.62]);
  addCol([cx - bx, 0, cz + bz - 0.6], [cx + bx, 6, cz + bz], 'wall');
  addCol([cx - bx, 0, cz - bz], [cx - bx + 0.6, 6, cz + bz], 'wall');
  addCol([cx + bx - 0.6, 0, cz - bz], [cx + bx, 6, cz + bz], 'wall');
  // roof slab on the bay (top y = 6.4)
  const r = wb().b('roof_tar');
  r.box(cx, 6.2, cz, BW, 0.4, BD, 4, [0.6, 0.6, 0.62]);
  // low parapet around the roof edge (visual only — no collider at ground level)
  const par = wb().b('concrete');
  par.box(cx, 6.7, cz + bz - 0.25, BW, 0.6, 0.5, 3, [0.75, 0.75, 0.76]);
  par.box(cx - bx + 0.25, 6.7, cz, 0.5, 0.6, BD, 3, [0.75, 0.75, 0.76]);
  par.box(cx + bx - 0.25, 6.7, cz, 0.5, 0.6, BD, 3, [0.75, 0.75, 0.76]);
  // front header beam over the bay
  w.box(cx, 5.4, cz - bz + 0.3, BW, 1.2, 0.6, 6, [0.5, 0.53, 0.57]);
  for (const px of [cx - bx + 1, cx + bx - 1]) w.box(px, 3, cz - bz + 0.8, 0.7, 6, 0.7, 3, [0.5, 0.52, 0.56]);
  // lift + tires + workbench
  const mk = wb().b('mark');
  mk.box(cx - 4, 0.09, cz - 2, 5.5, 0.14, 11, 2, [0.85, 0.7, 0.2]);
  for (let i = 0; i < 6; i++) {
    const tx = cx - 14 + (i % 3) * 1.7, tz = cz + 9 - Math.floor(i / 3) * 1.7;
    w.box(tx, 0.5, tz, 1.4, 1, 1.4, 2, [0.14, 0.14, 0.15]);
    addCol([tx - 0.7, 0, tz - 0.7], [tx + 0.7, 1, tz + 0.7], 'tire');
  }
  const wg = wb().b('wood');
  wg.box(cx + 10, 1.1, cz - 8, 5, 1.8, 1.6, 2, [0.55, 0.5, 0.45]);
  addCol([cx + 7.4, 0, cz - 8.8], [cx + 12.6, 2, cz - 7.2], 'bench');
  // exterior stair on the east side, ground (z = cz+10) up to the roof (z = cz-8)
  const sx = cx + bx + 1.5;            // stair centre x
  const sw = 2.4;                      // stair width
  const zLow = cz + 10, zHigh = cz - 8;
  const rise = 6.4, N = 18, run = (zLow - zHigh) / N;
  const stp = wb().b('concrete');
  for (let i = 0; i < N; i++) {
    const top = rise * (i + 1) / N;
    const zc = zLow - (i + 0.5) * run;
    stp.box(sx, top / 2, zc, sw, top, run + 0.02, 2, [0.72, 0.72, 0.73]);
  }
  // stringer + railing posts (visual only)
  for (let i = 0; i <= 4; i++) {
    const zz = zLow - (zLow - zHigh) * i / 4;
    const yy = rise * i / 4;
    stp.box(sx - sw / 2 - 0.1, yy + 0.55, zz, 0.1, 1.1, 0.1, 1, [0.35, 0.37, 0.4]);
    stp.box(sx + sw / 2 + 0.1, yy + 0.55, zz, 0.1, 1.1, 0.1, 1, [0.35, 0.37, 0.4]);
  }
  // walkable ramp up the stairs + roof standing area
  W.ramps.push({ x0: sx - sw / 2, x1: sx + sw / 2, z0: zHigh, z1: zLow, y0: rise, y1: 0, axis: 'z' });
  W.roofSpots.push({ x0: cx - bx, z0: cz - bz, x1: cx + bx + sw / 2 + 0.4, z1: cz + bz, y: 6.4 });
  // signage + bay lights
  const sg = wb().b('sign_garage');
  signQuad(sg, cx, 4.4, 6.0, cz - bz - 0.06, 16);
  const lg = wb().b('bulb');
  for (let i = 0; i < 3; i++) lg.box(cx - 10 + i * 10, 5.9, cz, 4, 0.12, 1, 1, [1, 1, 0.97]);
  W.garages.push({ x0: cx - 15, z0: cz - 10, x1: cx + 15, z1: cz + 6, x: cx, z: cz });
  W.buildings.push({ x: cx, z: cz, w: BW, d: BD, h: 6.4, tex: 'warehouse' });
}
function genLobby(lot) {
  const { cx, cz } = lot;
  const w = 26, d = 18;
  const shell = roomShell(cx, cz, w, d, 6, { tex: 'fac_glass', tint: [0.9, 0.95, 1.05], ceil: 5.2, name: 'lobby', doorW: 5, glass: false });
  const sg = wb().b('sign_lobby');
  signQuad(sg, cx, 3.8, 5.5, cz - d / 2 - 0.06, 15);
  // tower above
  const tw = 18, td = 13, TH = 52;
  const g = wb().b('fac_glass');
  g.box(cx, 6 + TH / 2, cz, tw, TH, td, 10, [0.85, 0.9, 1]);
  const rr = wb().b('roof_tar');
  rr.box(cx, 6 + TH + 0.2, cz, tw + 0.4, 0.4, td + 0.4, 4, [0.62, 0.62, 0.64]);
  addBuildCol(cx, cz, tw, td, TH, 6);
  W.buildings.push({ x: cx, z: cz, w: tw, d: td, h: 6 + TH, tex: 'fac_glass' });
  const roofY = 6 + TH + 0.4;
  W.roofSpots.push({ x0: cx - tw / 2, z0: cz - td / 2, x1: cx + tw / 2, z1: cz + td / 2, y: roofY });
  // elevator inside lobby (back wall) + rooftop hut
  const mg = wb().b('metal');
  const ez = cz + d / 2 - 0.8;
  mg.box(cx, 2.2, ez, 4.4, 4.4, 0.3, 3, [0.68, 0.7, 0.74]);
  mg.box(cx - 1.1, 1.9, ez - 0.2, 2, 3.8, 0.14, 2, [0.5, 0.53, 0.58]);
  mg.box(cx + 1.1, 1.9, ez - 0.2, 2, 3.8, 0.14, 2, [0.5, 0.53, 0.58]);
  const bl = wb().b('bulb');
  bl.box(cx + 3.2, 3.2, ez - 0.2, 0.5, 0.7, 0.1, 1, [0.3, 0.9, 0.4]);
  W.elevators.push({ x: cx, z: ez - 2.4, r: 3.4, to: [cx, roofY + 0.3, cz - 3], label: 'Elevator — press E to go to the rooftop' });
  // rooftop hut + down elevator
  mg.box(cx, roofY + 1.5, cz - 3, 4.4, 3, 3.6, 3, [0.6, 0.63, 0.67]);
  const hg = wb().b('int_wall');
  hg.quad([cx - 1, roofY, cz - 4.9], [cx + 1, roofY, cz - 4.9], [cx + 1, roofY + 2.4, cz - 4.9], [cx - 1, roofY + 2.4, cz - 4.9], 1, 1, 1, 1, [0, 0, -1], [0.4, 0.44, 0.5]);
  addCol([cx - 2.2, roofY, cz - 4.8], [cx - 1, roofY + 3, cz - 1.2], 'hut');
  addCol([cx + 1, roofY, cz - 4.8], [cx + 2.2, roofY + 3, cz - 1.2], 'hut');
  addCol([cx - 2.2, roofY, cz - 4.8], [cx + 2.2, roofY + 3, cz - 4.4], 'hut');
  addCol([cx - 2.2, roofY, cz - 1.6], [cx + 2.2, roofY + 3, cz - 1.2], 'hut');
  W.elevators.push({ x: cx, z: cz - 6.4, r: 3.4, to: [cx, 0.15, cz - 1], label: 'Rooftop elevator — press E to go down' });
  // lobby furnishing
  const wg = wb().b('wood');
  wg.box(cx - 7, 0.7, cz + 4.5, 7, 1.4, 2.2, 2, [0.4, 0.36, 0.32]);
  addCol([cx - 10.5, 0, cz + 3.4], [cx - 3.5, 1.5, cz + 5.6], 'desk');
  W.shops.push({ x: cx - 7, z: cz + 2.6, r: 4.5, type: 'concierge', label: 'Front desk — the elevator is behind you' });
  const lg2 = wb().b('bulb');
  lg2.box(cx, 5.1, cz, 5, 0.12, 1.2, 1, [1, 1, 1]);
  W.lamps.push({ p: [cx, 4.9, cz], x: cx, z: cz, indoor: true });
}

/* =========================================================================
   MAIN
   ========================================================================= */
/* keep props out of enterable-building door approaches (and room footprints) */
function doorClear(x, z) {
  for (const it of W.interiors) {
    const dcx = (it.x0 + it.x1) / 2;
    if (x > it.x0 - 1 && x < it.x1 + 1 && z > it.z0 - 1 && z < it.z1 + 1) return false;
    if (z > it.z0 - 4.5 && z < it.z0 + 1 && Math.abs(x - dcx) < 4) return false;
  }
  return true;
}

export function generateWorld(builder) {
  WB = builder;
  generateRoads();
  const specials = { '-2,2': 'park', '1,0': 'safe', '-3,-1': 'hospital', '2,-2': 'police', '3,1': 'gas',
    '2,1': 'weapons', '0,2': 'clothes', '2,-1': 'food', '1,-2': 'garage', '-1,0': 'lobby' };
  for (let bx = -K; bx <= K - 1; bx++) for (let bz = -K; bz <= K - 1; bz++) {
    const lot = blockLot(bx, bz);
    const key = bx + ',' + bz;
    if (specials[key] === 'park') { genPark(lot); continue; }
    if (specials[key] === 'safe') { genSafehouse(lot); continue; }
    if (specials[key] === 'hospital') { genHospital(lot); continue; }
    if (specials[key] === 'police') { genPolice(lot); continue; }
    if (specials[key] === 'gas') { genGasStation(lot); continue; }
    if (specials[key] === 'weapons') { genWeaponsShop(lot); continue; }
    if (specials[key] === 'clothes') { genClothesShop(lot); continue; }
    if (specials[key] === 'food') { genFoodShop(lot); continue; }
    if (specials[key] === 'garage') { genGarage(lot); continue; }
    if (specials[key] === 'lobby') { genLobby(lot); continue; }
    const cx = lot.cx, cz = lot.cz;
    const r = Math.hypot(cx, cz);
    if (r < 145) genDowntown(lot);
    else if (r < 265) {
      if (Math.random() < 0.72) genMid(lot);
      else genSuburb(lot);
    } else genSuburb(lot);
    if (Math.random() < 0.55) {
      for (let tr = 0; tr < 5; tr++) {
        const tx = rnd(lot.x0 + 3, lot.x1 - 3), tz = lot.z0 + 2;
        if (doorClear(tx, tz)) { tree(tx, tz, rnd(0.65, 0.95)); break; }
      }
    }
    if (Math.random() < 0.4) tree(lot.x1 - 2, rnd(lot.z0 + 3, lot.z1 - 3), rnd(0.65, 0.95));
    if (Math.random() < 0.3) {
      for (let hr = 0; hr < 5; hr++) {
        const hx = rnd(lot.x0 + 1, lot.x1 - 1), hz = lot.z0 + 1.6;
        if (doorClear(hx, hz)) { hydrant(hx, hz); break; }
      }
    }
    if (Math.random() < 0.35) bin(rnd(lot.x0 + 1.5, lot.x1 - 1.5), lot.z1 - 1.6);
  }
  generateStreetFurniture();
  // dumpsters
  for (let i = 0; i < 40; i++) {
    const bx = rndInt(-K, K - 1), bz = rndInt(-K, K - 1);
    const lot = blockLot(bx, bz);
    const g = wb().b('metal');
    let x = 0, z = 0, placed = false;
    for (let tr = 0; tr < 8; tr++) {
      x = rnd(lot.x0 + 1, lot.x1 - 1); z = rnd(lot.z0 + 1, lot.z1 - 1);
      if (doorClear(x, z)) { placed = true; break; }
    }
    if (!placed) continue;
    g.box(x, 0.7, z, 2.0, 1.4, 1.2, 2, [0.25, 0.3, 0.35]);
    addCol([x - 1, 0, z - 0.6], [x + 1, 1.4, z + 0.6], 'dumpster');
  }
  // parked car spots
  for (let k = -K; k <= K; k++) {
    const c = roadLine(k);
    for (let s = -K; s <= K - 1; s++) {
      const a = segA(s) + 6, b2 = segB(s) - 6;
      if (b2 - a < 10) continue;
      if (Math.random() < 0.65) W.carSpots.push({ x: rnd(a, b2), z: c - 6.2, yaw: rnd() < 0.5 ? PI / 2 : -PI / 2, road: 'h' });
      if (Math.random() < 0.65) W.carSpots.push({ x: rnd(a, b2), z: c + 6.2, yaw: rnd() < 0.5 ? PI / 2 : -PI / 2, road: 'h' });
      if (Math.random() < 0.65) W.carSpots.push({ x: c - 6.2, z: rnd(a, b2), yaw: rnd() < 0.5 ? 0 : PI, road: 'v' });
      if (Math.random() < 0.65) W.carSpots.push({ x: c + 6.2, z: rnd(a, b2), yaw: rnd() < 0.5 ? 0 : PI, road: 'v' });
    }
  }
  // ped spawn spots
  for (let i = 0; i < 300; i++) {
    const kx = rndInt(-K, K - 1), kz = rndInt(-K, K - 1);
    const lot = blockLot(kx, kz);
    const side = rndInt(0, 3);
    let x, z;
    if (side === 0) { x = rnd(lot.x0, lot.x1); z = lot.z0 + rnd(0.6, 3.4); }
    else if (side === 1) { x = rnd(lot.x0, lot.x1); z = lot.z1 - rnd(0.6, 3.4); }
    else if (side === 2) { x = lot.x0 + rnd(0.6, 3.4); z = rnd(lot.z0, lot.z1); }
    else { x = lot.x1 - rnd(0.6, 3.4); z = rnd(lot.z0, lot.z1); }
    W.pedSpots.push([x, z]);
  }
  W.spawn = [W.safe[0], 0.15, W.safe[2] - 6];
}
