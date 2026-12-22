/* =========================================================================
   OUTER WORLD — beach + ocean (east), hills + mountains (west),
   countryside + airport (north), docks (south).
   ========================================================================= */
import * as THREE from 'three';
import { W, PI, TAU, rnd, rndInt, pick } from '../core/state.js';
import { terrainH, addCol } from './collision.js';
import { tree } from './city.js';

function vnorm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

/* heightfield patch with slope-based vertex colors */
function heightfield(wb, texName, x0, z0, x1, z1, nx, nz, colorFn, uvM = 12) {
  const g = wb.b(texName);
  const base = g.n;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + (x1 - x0) * i / nx;
    const z = z0 + (z1 - z0) * j / nz;
    const y = terrainH(x, z);
    const e = 2;
    const dx = terrainH(x + e, z) - terrainH(x - e, z);
    const dz = terrainH(x, z + e) - terrainH(x, z - e);
    const n = vnorm([-dx / (2 * e), 1, -dz / (2 * e)]);
    const c = colorFn ? colorFn(x, z, y, n) : null;
    g.vert([x, y, z], n, [x / uvM, z / uvM], c);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = base + j * (nx + 1) + i, b = a + 1, c2 = a + nx + 1, d2 = c2 + 1;
    g.idx.push(a, d2, b, a, c2, d2);
  }
}

export function buildTerrain(wb) {
  /* ---------- EAST: beach + ocean ---------- */
  heightfield(wb, 'sand', 392, -470, 456, 470, 24, 40, (x, z, y, n) => {
    const t = Math.min(1, Math.max(0, (452 - x) / 60));
    return [0.95 + rnd(-0.05, 0.05), 0.9 + rnd(-0.05, 0.05), 0.8 * (0.75 + t * 0.25)];
  }, 14);
  // beach rocks + palms
  for (let i = 0; i < 26; i++) {
    const x = rnd(400, 448), z = rnd(-450, 450);
    if (terrainH(x, z) < -0.4) continue;
    const s = rnd(0.5, 1.6);
    const g = wb.b('rock');
    g.box(x, terrainH(x, z) + s * 0.3, z, s * 1.6, s * 0.8, s * 1.3, 3, [rnd(0.7, 1), rnd(0.7, 1), rnd(0.7, 1)], rnd(TAU));
    if (Math.random() < 0.4) addCol([x - s, 0, z - s], [x + s, s, z + s], 'rock');
  }
  for (let i = 0; i < 40; i++) {
    const x = rnd(396, 434), z = rnd(-460, 460);
    makePalm(wb, x, z);
  }
  // ocean
  const og = wb.b('water');
  const oy = -0.45;
  const oq = (x0, z0, x1, z1) => {
    const n = [0, 1, 0];
    const i0 = og.vert([x0, oy, z0], n, [x0 / 16, z0 / 16], null);
    const i1 = og.vert([x1, oy, z0], n, [x1 / 16, z0 / 16], null);
    const i2 = og.vert([x1, oy, z1], n, [x1 / 16, z1 / 16], null);
    const i3 = og.vert([x0, oy, z1], n, [x0 / 16, z1 / 16], null);
    og.idx.push(i0, i2, i1, i0, i3, i2);
  };
  oq(452, -900, 1400, 900);
  // pier
  {
    const pg = wb.b('wood');
    for (let i = 0; i < 14; i++) {
      const x = 448 + i * 3;
      pg.box(x, 1.4, 60, 3, 0.3, 5, 2, [0.72, 0.6, 0.45]);
      const mg = wb.b('metal');
      mg.cyl(x, -1.5, 57.9, 0.18, 3, 6, 2, [0.4, 0.4, 0.44]);
      mg.cyl(x, -1.5, 62.1, 0.18, 3, 6, 2, [0.4, 0.4, 0.44]);
    }
    addCol([447, 1.4, 57.4], [491, 2, 62.6], 'pier');
    const lg = wb.b('bulb');
    for (let i = 0; i < 7; i++) {
      const x = 450 + i * 6;
      const mg = wb.b('metal');
      mg.cyl(x, 1.5, 62.2, 0.07, 2.4, 6, 2, [0.3, 0.3, 0.33]);
      lg.box(x, 4.0, 62.2, 0.3, 0.24, 0.3, 1, [1, 0.95, 0.85]);
    }
  }

  /* ---------- WEST: hills + mountain backdrop ---------- */
  heightfield(wb, 'grass', -570, -570, -392, 570, 40, 56, (x, z, y, n) => {
    const slope = 1 - n[1];
    if (slope > 0.42 || y > 26) return [0.72, 0.7, 0.66];            // rocky
    const dry = Math.sin(x * 0.05) * Math.cos(z * 0.04);
    if (dry > 0.4) return [0.85, 0.8, 0.6];                           // dry patches
    return [rnd(0.8, 1.1), rnd(0.85, 1.15), rnd(0.7, 0.95)];
  }, 16);
  // hill rocks + trees
  for (let i = 0; i < 70; i++) {
    const x = rnd(-560, -396), z = rnd(-550, 550);
    const y = terrainH(x, z);
    if (y < 1) continue;
    if (Math.random() < 0.5) tree(x, z, rnd(0.9, 1.5));
    else {
      const s = rnd(0.8, 2.4);
      const g = wb.b('rock');
      g.box(x, y + s * 0.35, z, s * 1.8, s, s * 1.4, 3, [rnd(0.7, 1), rnd(0.7, 1), rnd(0.7, 1)], rnd(TAU));
      addCol([x - s, y - 1, z - s], [x + s, y + s, z + s], 'rock');
    }
  }
  // mountain backdrop (decorative, far west)
  const mg = wb.b('rock');
  for (let i = 0; i < 9; i++) {
    const cx = rnd(-760, -620), cz = -520 + i * 130 + rnd(-40, 40);
    const h = rnd(90, 170), r = rnd(90, 150);
    const seg = 10;
    const base = mg.n;
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * TAU;
      const rr = r * rnd(0.92, 1.08);
      const y0 = 0, y1 = h;
      const nx2 = Math.cos(a), nz2 = Math.sin(a);
      const snowy = y1 > 110;
      mg.vert([cx + nx2 * rr, y0, cz + nz2 * rr], vnorm([nx2, 0.4, nz2]), [j * r / 20, 0], [0.6, 0.58, 0.54]);
      mg.vert([cx + nx2 * rr * 0.05, y1, cz + nz2 * rr * 0.05], vnorm([nx2, 1.6, nz2]), [j * r / 20, h / 14],
        snowy ? [1.35, 1.35, 1.42] : [0.68, 0.66, 0.62]);
    }
    for (let j = 0; j < seg; j++) {
      const a = base + j * 2, b = a + 1;
      mg.idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }

  /* ---------- NORTH: countryside + airport ---------- */
  heightfield(wb, 'grass', -392, 392, 392, 560, 44, 22, (x, z, y, n) => {
    if (x > -60 && x < 340 && z > 424) return [0.9, 0.9, 0.88];      // airport apron tint zone
    const field = Math.sin(x * 0.03 + z * 0.013);
    if (field > 0.55) return [1.15, 1.05, 0.62];                      // crop rows
    if (field < -0.6) return [0.9, 1.0, 0.66];
    return [rnd(0.85, 1.1), rnd(0.9, 1.15), rnd(0.7, 0.95)];
  }, 16);
  // farm
  {
    const bx = -250, bz = 470;
    const g = wb.b('brick');
    g.box(bx, 4, bz, 16, 8, 11, 4, [1.1, 0.75, 0.7]);
    const rg = wb.b('roof_dark');
    rg.roof(bx, 8, bz, 17, 2.6, 12, 2.4, [1, 1, 1]);
    addCol([bx - 8, 0, bz - 5.5], [bx + 8, 9, bz + 5.5], 'barn');
    const sg = wb.b('concrete');
    sg.cyl(bx + 14, 0, bz + 2, 3, 12, 10, 4, [0.82, 0.84, 0.86]);
    sg.cyl(bx + 14, 12, bz + 2, 3.2, 1.2, 10, 4, [0.7, 0.7, 0.72]);
    addCol([bx + 10.5, 0, bz - 1.5], [bx + 17.5, 13, bz + 5.5], 'silo');
    // fences
    const fg = wb.b('wood');
    for (let i = 0; i < 8; i++) {
      fg.box(bx - 20 + i * 5, 0.6, bz - 14, 0.12, 1.2, 0.12, 1.5, [0.7, 0.6, 0.45]);
      fg.box(bx - 20 + i * 5, 1.1, bz - 14, 5, 0.1, 0.1, 1.5, [0.65, 0.55, 0.4]);
    }
    addCol([bx - 21, 0, bz - 14.4], [bx + 17, 1.3, bz - 13.6], 'fence');
    tree(bx - 12, bz + 8, 1.2); tree(bx + 4, bz + 10, 1.0);
  }
  // scattered countryside trees + houses
  for (let i = 0; i < 90; i++) {
    const x = rnd(-384, 384), z = rnd(400, 552);
    if (x > -60 && x < 340 && z > 424) continue;   // keep airport clear
    if (Math.random() < 0.7) tree(x, z, rnd(0.9, 1.7));
    else {
      const g = wb.b('fac_beige');
      const w = rnd(7, 10), d = rnd(6, 8), h = rnd(3, 5.5);
      g.box(x, h / 2, z, w, h, d, 8, [rnd(0.7, 1), rnd(0.7, 1), rnd(0.68, 0.95)]);
      const rg = wb.b('roof_red');
      rg.roof(x, h, z, w + 0.6, 1.8, d + 0.6, 2.4, [1, 1, 1]);
      addCol([x - w / 2, 0, z - d / 2], [x + w / 2, h, z + d / 2], 'build');
      W.buildings.push({ x, z, w, d, h, tex: 'house' });
    }
  }
  buildAirport(wb);

  /* ---------- SOUTH: docks ---------- */
  buildDocks(wb);

  /* soft world bounds */
  addCol([-560, -2, -560], [560, 60, -556], 'wall');
  addCol([-560, -2, 556], [560, 60, 560], 'wall');
  addCol([-560, -2, -560], [-556, 60, 560], 'wall');
  addCol([556, -2, -560], [560, 60, 560], 'wall');
}

function buildDocks(wb) {
  // concrete apron
  const g = wb.b('concrete');
  g.plane(0, 0.04, -474, 780, 160, 8, [0.88, 0.88, 0.9]);
  // warehouses
  for (const [wx, ww] of [[-260, 60], [-120, 48], [40, 56], [190, 44]]) {
    const wg = wb.b('metal');
    const h = rnd(9, 13);
    wg.box(wx, h / 2, -470, ww, h, 26, 6, [0.72, 0.75, 0.8]);
    const rg = wb.b('roof_tar');
    rg.box(wx, h + 0.3, -470, ww + 1, 0.6, 27, 4, [0.7, 0.7, 0.72]);
    addCol([wx - ww / 2, 0, -483], [wx + ww / 2, h + 0.5, -457], 'warehouse');
    W.buildings.push({ x: wx, z: -470, w: ww, d: 26, h, tex: 'warehouse' });
  }
  // containers (colorful stacks)
  const cols = [[0.75, 0.2, 0.18], [0.2, 0.45, 0.75], [0.85, 0.6, 0.15], [0.25, 0.6, 0.35], [0.6, 0.6, 0.62], [0.55, 0.3, 0.65]];
  for (let i = 0; i < 60; i++) {
    const x = rnd(-340, 300), z = rnd(-540, -500);
    const stacks = rndInt(1, 3);
    for (let s = 0; s < stacks; s++) {
      const c = pick(cols);
      wb.b('metal').box(x + rnd(-0.3, 0.3), 1.3 + s * 2.6, z, 6, 2.5, 2.4, 2.4, c, rnd() < 0.5 ? 0 : PI / 2);
    }
    addCol([x - 3.2, 0, z - 1.4], [x + 3.2, 1.3 + stacks * 2.6, z + 1.4], 'container');
  }
  // gantry cranes
  for (const cx of [-300, -60, 240]) {
    const mg = wb.b('metal');
    const col = [0.9, 0.65, 0.1];
    mg.box(cx - 8, 12, -540, 1.4, 24, 1.4, 3, col);
    mg.box(cx + 8, 12, -540, 1.4, 24, 1.4, 3, col);
    mg.box(cx - 8, 12, -516, 1.4, 24, 1.4, 3, col);
    mg.box(cx + 8, 12, -516, 1.4, 24, 1.4, 3, col);
    mg.box(cx, 24.5, -528, 1.6, 1.6, 28, 3, col);
    mg.box(cx, 23.4, -545, 1.6, 1.2, 10, 3, col);
    addCol([cx - 9, 0, -541], [cx + 9, 25, -515], 'crane');
  }
  // moored ship hull at the south edge
  {
    const sg = wb.b('mark');
    const dark = [0.22, 0.25, 0.3], red = [0.55, 0.15, 0.12];
    sg.box(60, 1.5, -556, 90, 7, 14, 6, red);
    sg.box(60, 6.5, -556, 84, 4, 12, 6, dark);
    sg.box(30, 11, -556, 14, 6, 9, 4, [0.9, 0.9, 0.92]);   // bridge tower
    sg.box(70, 8.5, -556, 30, 3, 8, 4, [0.7, 0.72, 0.75]); // holds
    addCol([14, 0, -563], [106, 14, -549], 'ship');
  }
  // dock lamps
  for (let x = -340; x <= 300; x += 80) {
    const mg = wb.b('metal');
    mg.cyl(x, 0, -500, 0.14, 8, 6, 2, [0.35, 0.37, 0.4]);
    const bl = wb.b('bulb');
    bl.box(x, 8.2, -500, 0.6, 0.3, 0.6, 1, [1, 0.93, 0.8]);
    W.lamps.push({ p: [x, 8, -500], x, z: -500 });
    addCol([x - 0.2, 0, -500.2], [x + 0.2, 3, -499.8], 'lamp');
  }
}

function makePalm(wb, x, z) {
  const y = terrainH(x, z);
  const g = wb.b('wood');
  const h = rnd(4, 7);
  const lean = rnd(-0.5, 0.5);
  const seg = 5;
  for (let i = 0; i < seg; i++) {
    const t = i / seg;
    g.cyl(x + lean * t * t * h * 0.2, y + h * t, z, 0.16 * (1 - t * 0.35), h / seg + 0.05, 5, 2, [0.62, 0.5, 0.34]);
  }
  const topX = x + lean * h * 0.2, topZ = z;
  const lg = wb.b('leaves');
  const cy = y + h;
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + rnd(0.4);
    const len = rnd(1.6, 2.4);
    const dx = Math.cos(a), dz = Math.sin(a);
    const tipY = cy - rnd(0.5, 1.1);
    const n = vnorm([-dz * 0.3, 1, dx * 0.3]);
    const wdt = 0.55;
    const p0 = [topX, cy, topZ];
    const p1 = [topX + dx * len - dz * wdt, tipY, topZ + dz * len + dx * wdt];
    const p2 = [topX + dx * len, tipY - 0.25, topZ + dz * len];
    const p3 = [topX + dx * len + dz * wdt, tipY, topZ + dz * len - dx * wdt];
    lg.quad(p0, p1, p2, p3, 1, 1, 1, 1, n, [rnd(0.8, 1.2), rnd(0.9, 1.3), rnd(0.6, 0.9)]);
  }
  addCol([x - 0.3, y - 1, z - 0.3], [x + 0.3, y + h * 0.6, z + 0.3], 'tree');
}

function buildAirport(wb) {
  const RWY = { x0: -40, x1: 320, z: 480, w: 26 };   // east-west runway
  // runway asphalt
  const g = wb.b('asphalt');
  g.plane((RWY.x0 + RWY.x1) / 2, 0.06, RWY.z, RWY.x1 - RWY.x0, RWY.w, 10, [0.9, 0.9, 0.92]);
  const mk = wb.b('mark');
  // centre dashes
  for (let x = RWY.x0 + 8; x < RWY.x1 - 8; x += 16) mk.plane(x, 0.08, RWY.z, 8, 0.5, 4, [1, 1, 1]);
  // threshold bars
  for (let i = 0; i < 6; i++) {
    mk.plane(RWY.x0 + 4, 0.08, RWY.z - 9 + i * 3.4, 10, 1.4, 4, [1, 1, 1]);
    mk.plane(RWY.x1 - 4, 0.08, RWY.z - 9 + i * 3.4, 10, 1.4, 4, [1, 1, 1]);
  }
  // runway edge lights (glow at night)
  const bl = wb.b('bulb');
  for (let x = RWY.x0; x <= RWY.x1; x += 12) {
    bl.box(x, 0.14, RWY.z - RWY.w / 2, 0.35, 0.16, 0.35, 1, [1, 0.95, 0.8]);
    bl.box(x, 0.14, RWY.z + RWY.w / 2, 0.35, 0.16, 0.35, 1, [1, 0.95, 0.8]);
  }
  // taxiway to apron
  g.plane(140, 0.05, 458, 200, 14, 8, [0.92, 0.92, 0.94]);
  // apron
  g.plane(140, 0.05, 435, 240, 30, 8, [0.94, 0.94, 0.96]);
  // terminal
  {
    const tg = wb.b('fac_glass');
    tg.box(140, 6, 424, 120, 12, 16, 10, [0.9, 0.95, 1]);
    const rg = wb.b('roof_tar');
    rg.box(140, 12.3, 424, 121, 0.6, 17, 4, [0.8, 0.8, 0.82]);
    addCol([80, 0, 416], [200, 13, 432], 'build');
    W.buildings.push({ x: 140, z: 424, w: 120, d: 16, h: 13, tex: 'terminal' });
    const sg = wb.b('sign_police'); // reuse? no — make airport sign via storefront strip
    const st = wb.b('storefront');
    st.quad([100, 4, 415.9], [180, 4, 415.9], [180, 9, 415.9], [100, 9, 415.9], 8, 0.5, 1, 1, [0, 0, -1], [0.8, 0.9, 1]);
  }
  // hangars
  for (const hx of [-10, 260]) {
    const hg = wb.b('metal');
    hg.box(hx, 5, 452, 34, 10, 22, 6, [0.78, 0.8, 0.84]);
    const rg = wb.b('roof_tar');
    rg.roof(hx, 10, 452, 35, 3, 23, 4, [0.75, 0.75, 0.78]);
    addCol([hx - 17, 0, 441], [hx + 17, 11, 463], 'hangar');
  }
  // control tower
  {
    const cg = wb.b('concrete');
    cg.cyl(232, 0, 448, 2.4, 22, 8, 4, [0.85, 0.85, 0.88]);
    const gg = wb.b('glass');
    gg.box(232, 23.5, 448, 8, 3.4, 8, 3, [1, 1, 1]);
    const rg = wb.b('roof_tar');
    rg.box(232, 25.5, 448, 9, 0.5, 9, 3, [0.7, 0.7, 0.72]);
    addCol([229, 0, 445], [235, 22, 451], 'tower');
    const bl = wb.b('bulb');
    bl.box(232, 27.2, 448, 0.5, 0.5, 0.5, 1, [1, 0.2, 0.2]);
    W.buildings.push({ x: 232, z: 448, w: 8, d: 8, h: 26, tex: 'tower' });
  }
  // parked planes ×2
  for (const [px, pz, yaw] of [[60, 436, 0.2], [190, 442, PI - 0.3]]) plane(wb, px, pz, yaw);
  // perimeter fence
  const fg = wb.b('metal');
  const fenceLine = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    fg.box((x0 + x1) / 2, 1.1, (z0 + z1) / 2, 0.1, 2.2, len, 2, [0.55, 0.58, 0.6], yaw);
    addCol([Math.min(x0, x1) - 0.2, 0, Math.min(z0, z1) - 0.2], [Math.max(x0, x1) + 0.2, 2.3, Math.max(z0, z1) + 0.2], 'fence');
  };
  fenceLine(-70, 410, 350, 410);
  fenceLine(-70, 410, -70, 545);
  fenceLine(350, 410, 350, 545);
  fenceLine(-70, 545, 350, 545);
}
/* parked airliner built from boxes (yaw = heading) */
function plane(wb, x, z, yaw) {
  const b = wb.b('mark');
  const white = [0.96, 0.97, 0.99], accent = [0.75, 0.16, 0.2], dark = [0.16, 0.18, 0.22];
  const put = (dx, dy, dz, w, h, d, col) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = x + dx * c + dz * s, wz = z - dx * s + dz * c;
    b.box(wx, dy, wz, w, h, d, 4, col, yaw);
  };
  put(0, 3.0, 0, 26, 3.2, 3.2, white);              // fuselage
  put(13.6, 2.9, 0, 3.4, 2.4, 2.4, white);          // nose taper
  put(0, 3.4, 0, 20, 0.5, 3.3, accent);             // cheatline
  put(-1, 3.9, 0, 18, 0.35, 3.24, dark);            // window strip
  put(0, 2.9, 0, 16, 0.4, 10.5, white);             // wings (span in Z)
  put(3, 2.4, 4.4, 3.4, 1.4, 1.4, dark);            // engine L
  put(3, 2.4, -4.4, 3.4, 1.4, 1.4, dark);           // engine R
  put(-11.6, 5.4, 0, 4.6, 4.4, 0.5, accent);        // vertical fin
  put(-11.4, 4.4, 0, 3.4, 0.4, 5.4, white);         // horizontal stabs
  put(0, 1.1, 0, 12, 1.4, 2.6, white);              // belly fairing
  addCol([x - 14, 0, z - 6], [x + 14, 5, z + 6], 'plane');
}
