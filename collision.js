/* Collision world: AABB colliders in a spatial hash + raycasts.
   Ported from the original game (groundH extended with terrain). */
import { G, W, clamp } from '../core/state.js';

export const HASH_CELL = 16;
export function hashKey(cx, cz) { return cx * 100000 + cz; }
export function addCol(min, max, tag) {
  const b = { min, max, tag };
  const i = W.colliders.length;
  W.colliders.push(b);
  const x0 = Math.floor(min[0] / HASH_CELL), x1 = Math.floor(max[0] / HASH_CELL);
  const z0 = Math.floor(min[2] / HASH_CELL), z1 = Math.floor(max[2] / HASH_CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const k = hashKey(cx, cz);
    let arr = W.hash.get(k);
    if (!arr) { arr = []; W.hash.set(k, arr); }
    arr.push(i);
  }
  return b;
}
export function nearbyCols(x, z, r) {
  const out = [];
  const x0 = Math.floor((x - r) / HASH_CELL), x1 = Math.floor((x + r) / HASH_CELL);
  const z0 = Math.floor((z - r) / HASH_CELL), z1 = Math.floor((z + r) / HASH_CELL);
  const seen = new Set();
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const arr = W.hash.get(hashKey(cx, cz));
    if (arr) for (const i of arr) if (!seen.has(i)) { seen.add(i); out.push(W.colliders[i]); }
  }
  return out;
}
function mod64(v) { return ((v % 64) + 64) % 64; }
/* ground height: city (sidewalks 0.15) or outer terrain */
export function groundH(x, z) {
  if (Math.abs(x) <= 392 && Math.abs(z) <= 392) {
    const fx = mod64(x), fz = mod64(z);
    const rx = fx < 8 || fx > 56, rz = fz < 8 || fz > 56;
    if (rx || rz) return 0;
    const sx = fx < 12 || fx > 52, sz = fz < 12 || fz > 52;
    return (sx || sz) ? 0.15 : 0;
  }
  return terrainH(x, z);
}
/* outer terrain: west hills, east beach, north fields, south docks */
export function terrainH(x, z) {
  if (x > 392) {                       // east: beach slopes gently to water
    if (x < 452) return Math.max(0, (452 - x) * 0.02) * (x < 400 ? 1 : 1) - (x > 430 ? (x - 430) * 0.05 : 0);
    return -1.2;                       // sea bed
  }
  if (x < -392) {                      // west: hills
    const d = -392 - x;
    let h = Math.min(46, d * 0.28);
    h += Math.sin(x * 0.035) * Math.cos(z * 0.03) * Math.min(9, d * 0.06);
    h += Math.sin(x * 0.11 + z * 0.05) * Math.min(2.5, d * 0.03);
    if (d > 4) h = Math.max(h, 0.4);
    return Math.max(0, h);
  }
  if (z > 392) {                       // north: gentle countryside roll
    const d = z - 392;
    return Math.max(0, Math.sin(x * 0.02) * 1.4 + Math.cos(z * 0.024) * 1.1 + d * 0.004) * Math.min(1, d / 30);
  }
  if (z < -392) {                      // south: flat docks
    return 0;
  }
  return 0;
}
export function collideCircle(pos, r, h) {
  const boxes = nearbyCols(pos[0], pos[2], r + 1);
  for (const b of boxes) {
    if (b.max[1] < pos[1] + 0.12) continue;
    if (b.min[1] > pos[1] + h) continue;
    const nx = clamp(pos[0], b.min[0], b.max[0]);
    const nz = clamp(pos[2], b.min[2], b.max[2]);
    const dx = pos[0] - nx, dz = pos[2] - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2), push = (r - d) / d;
        pos[0] += dx * push; pos[2] += dz * push;
      } else {
        const l = pos[0] - b.min[0], rr = b.max[0] - pos[0];
        const t = pos[2] - b.min[2], bo = b.max[2] - pos[2];
        const m = Math.min(l, rr, t, bo);
        if (m === l) pos[0] = b.min[0] - r;
        else if (m === rr) pos[0] = b.max[0] + r;
        else if (m === t) pos[2] = b.min[2] - r;
        else pos[2] = b.max[2] + r;
      }
    }
  }
}
function rayBox(ox, oy, oz, dx, dy, dz, b, maxT) {
  let tmin = 0, tmax = maxT;
  for (let a = 0; a < 3; a++) {
    const o = a === 0 ? ox : (a === 1 ? oy : oz);
    const d = a === 0 ? dx : (a === 1 ? dy : dz);
    const lo = a === 0 ? b.min[0] : (a === 1 ? b.min[1] : b.min[2]);
    const hi = a === 0 ? b.max[0] : (a === 1 ? b.max[1] : b.max[2]);
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return -1; }
    else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}
export function raycastWorld(o, d, maxD) {
  let best = maxD, box = null, nrm = [0, 1, 0];
  for (const b of W.colliders) {
    const cx = clamp(o[0], b.min[0], b.max[0]), cy = clamp(o[1], b.min[1], b.max[1]), cz = clamp(o[2], b.min[2], b.max[2]);
    if ((o[0] - cx) ** 2 + (o[1] - cy) ** 2 + (o[2] - cz) ** 2 > best * best) continue;
    const t = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], b, best);
    if (t >= 0 && t < best) {
      best = t; box = b;
      const hx = o[0] + d[0] * t, hy = o[1] + d[1] * t, hz = o[2] + d[2] * t;
      const eps = 0.01;
      if (Math.abs(hx - b.min[0]) < eps) nrm = [-1, 0, 0];
      else if (Math.abs(hx - b.max[0]) < eps) nrm = [1, 0, 0];
      else if (Math.abs(hy - b.min[1]) < eps) nrm = [0, -1, 0];
      else if (Math.abs(hy - b.max[1]) < eps) nrm = [0, 1, 0];
      else if (Math.abs(hz - b.min[2]) < eps) nrm = [0, 0, -1];
      else nrm = [0, 0, 1];
    }
  }
  if (d[1] < -1e-6) {
    const t = (0 - o[1]) / d[1];
    if (t >= 0 && t < best) { best = t; box = null; nrm = [0, 1, 0]; }
  }
  if (box === null && best < maxD) return { t: best, nrm, box: null, kind: 'world' };
  if (box) return { t: best, nrm, box, kind: 'world' };
  return null;
}
/* vehicle-vs-obstacle helper: returns true if a circle at (x,z) hits something */
export function circleHits(x, z, r) {
  const boxes = nearbyCols(x, z, r + 1);
  for (const b of boxes) {
    if (b.max[1] < 0.4) continue;
    const nx = clamp(x, b.min[0], b.max[0]);
    const nz = clamp(z, b.min[2], b.max[2]);
    const dx = x - nx, dz = z - nz;
    if (dx * dx + dz * dz < r * r) return b;
  }
  return null;
}
