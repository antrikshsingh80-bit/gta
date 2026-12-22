/* =========================================================================
   COMBAT + FX — gunfire, melee, grenades/rockets, explosions, particles,
   tracers, blood, decals, wanted level & police response.
   ========================================================================= */
import * as THREE from 'three';
import { G, P, CAM, KEYS, MOUSE, W, entities, fx, PI, TAU, rnd, rndInt, pick, clamp, lerp, dist2d, sign } from '../core/state.js';
import { raycastWorld, groundH, collideCircle, nearbyCols } from '../world/collision.js';
import { damageNPC, alertNPCs, npcs, spawnNPC } from '../entities/npc.js';
import { damageCar, nearestCar, CARTYPES, spawnCar, trafficSpawnPos } from '../entities/vehicle.js';
import { sfx, setShotType } from '../core/audio.js';
import { toast, hitMarker, flashStars, cashFx } from './hud.js';

let scene = null;
const projectiles = [];

/* ---------------- FX: points systems, tracers, pools, blast light ------- */
let softPts, addPts, tracerLines, poolMeshes, blastLight;
const SOFT_MAX = 420, ADD_MAX = 320, TRAC_MAX = 80, POOL_MAX = 26;
const softData = [], addData = [];
let softGeo, addGeo, softPos, softCol, softSize, softA, addPos, addCol, addSize, addA;
let tracers = [];

function makePointsMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: 0 } },
    vertexShader: `
      attribute vec3 aCol; attribute float aSize; attribute float aA;
      varying vec3 vC; varying float vA;
      uniform float uScale;
      void main(){
        vC = aCol; vA = aA;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / max(0.1, -mv.z);
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main(){
        vec2 d = gl_PointCoord - vec2(0.5);
        float r = length(d) * 2.0;
        float m = smoothstep(1.0, 0.15, r);
        gl_FragColor = vec4(vC, vA * m);
        if (gl_FragColor.a < 0.01) discard;
      }`
  });
}
export function initFx(scn) {
  scene = scn;
  const mk = (max) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3),
      size = new Float32Array(max), al = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aA', new THREE.BufferAttribute(al, 1));
    g.setDrawRange(0, 0);
    const m = new THREE.Points(g, makePointsMat());
    m.frustumCulled = false;
    scn.add(m);
    return { g, pos, col, size, al, mesh: m };
  };
  const soft = mk(SOFT_MAX), add = mk(ADD_MAX);
  softPts = soft; addPts = add;
  softGeo = soft.g; softPos = soft.pos; softCol = soft.col; softSize = soft.size; softA = soft.al;
  addGeo = add.g; addPos = add.pos; addCol = add.col; addSize = add.size; addA = add.al;

  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAC_MAX * 6), 3));
  tg.setDrawRange(0, 0);
  tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({
    color: 0xffe9a0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  tracerLines.frustumCulled = false;
  scn.add(tracerLines);

  // ground pools (blood / scorch)
  const circGeo = new THREE.CircleGeometry(1, 14);
  circGeo.rotateX(-PI / 2);
  poolMeshes = [];
  for (let i = 0; i < POOL_MAX; i++) {
    const m = new THREE.Mesh(circGeo, new THREE.MeshBasicMaterial({
      color: 0x55080a, transparent: true, opacity: 0, depthWrite: false
    }));
    m.visible = false;
    m.renderOrder = 2;
    scn.add(m);
    poolMeshes.push({ mesh: m, life: 0, maxLife: 1, scale: 1 });
  }
  blastLight = new THREE.PointLight(0xffa040, 0, 40, 2);
  scn.add(blastLight);
  blastLight.userData.t = 0;
}

export function spawnParticle(o) {
  const arr = o.add ? addData : softData;
  const max = o.add ? ADD_MAX : SOFT_MAX;
  if (arr.length >= max) arr.shift();
  arr.push({
    p: o.p.slice(), v: o.v ? o.v.slice() : [0, 0, 0],
    life: o.life || 1, age: 0, size: o.size || 0.5, grow: o.grow || 1,
    col: o.col || [1, 1, 1], a: o.a !== undefined ? o.a : 1,
    grav: o.grav !== undefined ? o.grav : 0, drag: o.drag || 0
  });
}
function addPool(x, y, z, scale, color, life) {
  let slot = poolMeshes.find(s => s.life <= 0);
  if (!slot) slot = poolMeshes[rndInt(0, POOL_MAX - 1)];
  slot.life = life; slot.maxLife = life; slot.scale = scale;
  slot.mesh.visible = true;
  slot.mesh.position.set(x, y + 0.02, z);
  slot.mesh.scale.set(scale, 1, scale);
  slot.mesh.material.color.setRGB(color[0], color[1], color[2]);
  slot.mesh.material.opacity = 0.75;
}
function addTracer(x0, y0, z0, x1, y1, z1) {
  if (tracers.length >= TRAC_MAX) tracers.shift();
  tracers.push({ a: [x0, y0, z0], b: [x1, y1, z1], life: 0.07 });
}
export function spawnBlood(pos, vel, big) {
  for (let i = 0; i < (big ? 10 : 6); i++) {
    spawnParticle({
      p: [pos[0] + rnd(-0.2, 0.2), pos[1] + rnd(0.6, 1.5), pos[2] + rnd(-0.2, 0.2)],
      v: vel ? [vel[0] * 0.4 + rnd(-1.5, 1.5), rnd(1, 3.5), vel[2] * 0.4 + rnd(-1.5, 1.5)] : [rnd(-1.5, 1.5), rnd(1, 3), rnd(-1.5, 1.5)],
      life: rnd(0.4, 0.9), size: rnd(0.12, 0.3), grow: 0.6,
      col: [0.55, 0.03, 0.04], a: 0.95, grav: -14, drag: 1
    });
  }
  addPool(pos[0], groundH(pos[0], pos[2]), pos[2], rnd(0.5, 0.9), [0.35, 0.02, 0.03], 22);
}
function spawnImpact(pos, nrm) {
  for (let i = 0; i < 5; i++) {
    spawnParticle({
      p: pos.slice(),
      v: [nrm[0] * rnd(1, 4) + rnd(-1, 1), nrm[1] * rnd(1, 4) + rnd(0, 2), nrm[2] * rnd(1, 4) + rnd(-1, 1)],
      life: rnd(0.15, 0.4), size: rnd(0.06, 0.16), grow: 0.4,
      col: [1, 0.85, 0.5], a: 1, grav: -12, add: true, drag: 2
    });
  }
}
export function spawnExplosionFX(p, radius) {
  for (let i = 0; i < 26; i++) {
    const a = rnd(TAU), r = rnd(0.3, radius * 0.5);
    spawnParticle({
      p: [p[0] + Math.cos(a) * r, p[1] + rnd(0, 1.5), p[2] + Math.sin(a) * r],
      v: [Math.cos(a) * rnd(2, 9), rnd(2, 9), Math.sin(a) * rnd(2, 9)],
      life: rnd(0.4, 1.1), size: rnd(0.8, 2.2), grow: 2.2,
      col: [1, rnd(0.35, 0.6), 0.08], a: 0.95, grav: -3, add: true, drag: 2.4
    });
  }
  for (let i = 0; i < 16; i++) {
    const a = rnd(TAU);
    spawnParticle({
      p: [p[0] + rnd(-1, 1), p[1] + rnd(0, 2), p[2] + rnd(-1, 1)],
      v: [Math.cos(a) * rnd(1, 4), rnd(2, 5), Math.sin(a) * rnd(1, 4)],
      life: rnd(1.2, 2.6), size: rnd(1.4, 3), grow: 2.6,
      col: [0.22, 0.22, 0.23], a: 0.7, grav: -1.1, drag: 1.6
    });
  }
  addPool(p[0], groundH(p[0], p[2]), p[2], radius * 0.55, [0.07, 0.06, 0.05], 40);
  blastLight.position.set(p[0], p[1] + 2, p[2]);
  blastLight.intensity = 60;
  blastLight.userData.t = 0.4;
}
export function updateFx(dt) {
  // particles
  const run = (arr, buf) => {
    let n = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.age += dt;
      if (p.age >= p.life) { arr.splice(i, 1); continue; }
      if (p.drag) { const d = Math.max(0, 1 - p.drag * dt); p.v[0] *= d; p.v[1] *= d; p.v[2] *= d; }
      p.v[1] += p.grav * dt;
      p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
      const gh = groundH(p.p[0], p.p[2]) + 0.03;
      if (p.p[1] < gh && p.v[1] < 0) { p.p[1] = gh; p.v[0] *= 0.5; p.v[2] *= 0.5; p.v[1] = Math.abs(p.v[1]) * 0.3; if (Math.abs(p.v[1]) < 0.6) p.v[1] = 0; }
    }
    for (const p of arr) {
      if (n >= (buf === softPos ? SOFT_MAX : ADD_MAX)) break;
      const k = n * 3;
      buf[k] = p.p[0]; buf[k + 1] = p.p[1]; buf[k + 2] = p.p[2];
      const fade = 1 - p.age / p.life;
      const c = buf === softPos ? softCol : addCol;
      c[k] = p.col[0]; c[k + 1] = p.col[1]; c[k + 2] = p.col[2];
      const s = (buf === softPos ? softSize : addSize);
      const a = (buf === softPos ? softA : addA);
      s[n] = p.size * (1 + (p.grow - 1) * (p.age / p.life)) * 42;
      a[n] = p.a * Math.min(1, fade * 2.2);
      n++;
    }
    return n;
  };
  const ns = run(softData, softPos);
  softGeo.setDrawRange(0, ns);
  softGeo.attributes.position.needsUpdate = true;
  softGeo.attributes.aCol.needsUpdate = true;
  softGeo.attributes.aSize.needsUpdate = true;
  softGeo.attributes.aA.needsUpdate = true;
  const na = run(addData, addPos);
  addGeo.setDrawRange(0, na);
  addGeo.attributes.position.needsUpdate = true;
  addGeo.attributes.aCol.needsUpdate = true;
  addGeo.attributes.aSize.needsUpdate = true;
  addGeo.attributes.aA.needsUpdate = true;
  // point size scale factor (pixels per meter at distance 1)
  const vh = window.innerHeight || 800;
  const scalePx = vh * 0.5 / Math.tan((P.inCar ? 76 : 74) * PI / 360);
  softPts.mesh.material.uniforms.uScale.value = scalePx;
  addPts.mesh.material.uniforms.uScale.value = scalePx;

  // tracers
  let tn = 0;
  const tp = tracerLines.geometry.attributes.position.array;
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    if (t.life <= 0) { tracers.splice(i, 1); continue; }
    if (tn < TRAC_MAX) {
      const k = tn * 6;
      tp[k] = t.a[0]; tp[k + 1] = t.a[1]; tp[k + 2] = t.a[2];
      tp[k + 3] = t.b[0]; tp[k + 4] = t.b[1]; tp[k + 5] = t.b[2];
      tn++;
    }
  }
  tracerLines.geometry.setDrawRange(0, tn * 2);
  tracerLines.geometry.attributes.position.needsUpdate = true;
  tracerLines.material.opacity = 0.8;

  // pools
  for (const s of poolMeshes) {
    if (s.life > 0) {
      s.life -= dt;
      s.mesh.material.opacity = 0.75 * clamp(s.life / Math.min(4, s.maxLife), 0, 1);
      if (s.life <= 0) s.mesh.visible = false;
    }
  }
  // blast light decay
  if (blastLight.userData.t > 0) {
    blastLight.userData.t -= dt;
    blastLight.intensity = Math.max(0, blastLight.intensity - dt * 160);
    if (blastLight.userData.t <= 0) blastLight.intensity = 0;
  }
}

/* ---------------- ray helpers ---------------------------------------- */
function raySphere(o, d, c, r) {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const b = ox * d[0] + oy * d[1] + oz * d[2];
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : -1;
}
function nearestNpcHit(o, d, maxD) {
  let best = maxD, hit = null, head = false;
  for (const n of npcs) {
    if (n.removed || n.state === 'dead') continue;
    const body = [n.pos[0], n.pos[1] + 1.0, n.pos[2]];
    let t = raySphere(o, d, body, 0.45);
    if (t >= 0 && t < best) { best = t; hit = n; head = false; }
    const hd = [n.pos[0], n.pos[1] + 1.62, n.pos[2]];
    t = raySphere(o, d, hd, 0.24);
    if (t >= 0 && t < best) { best = t; hit = n; head = true; }
  }
  return hit ? { n: hit, t: best, head } : null;
}
function nearestCarHit(o, d, maxD) {
  let best = maxD, hit = null;
  for (const c of entities.cars) {
    if (c.removed) continue;
    const T = CARTYPES[c.style];
    const t = raySphere(o, d, [c.pos[0], c.pos[1] + T.h * 0.5, c.pos[2]], Math.max(T.len, T.wid) * 0.42);
    if (t >= 0 && t < best) { best = t; hit = c; }
  }
  return hit ? { c: hit, t: best } : null;
}

/* ---------------- shooting -------------------------------------------- */
function fireDir(spread) {
  let d = CAM.fwd.slice();
  if (spread > 0) {
    const r = CAM.right, u = CAM.up;
    const sx = rnd(-spread, spread), sy = rnd(-spread, spread);
    d = [d[0] + r[0] * sx + u[0] * sy, d[1] + r[1] * sx + u[1] * sy, d[2] + r[2] * sx + u[2] * sy];
    const L = Math.hypot(d[0], d[1], d[2]);
    d = [d[0] / L, d[1] / L, d[2] / L];
  }
  return d;
}
function weaponMuzzle() {
  const w = P.weapons[P.weaponOrder[P.wIdx]];
  if (P.inCar) return [P.pos[0], P.pos[1] + 1.2, P.pos[2]];
  return [P.pos[0] + CAM.right[0] * 0.35, P.pos[1] + P.eyeCur - 0.12, P.pos[2] + CAM.right[2] * 0.35];
}
function traceShot(o, d, w) {
  const wHit = raycastWorld(o, d, w.range);
  const wT = wHit ? wHit.t : w.range;
  const nHit = nearestNpcHit(o, d, wT);
  const cHit = nearestCarHit(o, d, nHit ? nHit.t : wT);
  let endT = wT, kind = 'world', ref = null, head = false;
  if (nHit && nHit.t < endT) { endT = nHit.t; kind = 'npc'; ref = nHit.n; head = nHit.head; }
  if (cHit && cHit.t < endT) { endT = cHit.t; kind = 'car'; ref = cHit.c; }
  const end = [o[0] + d[0] * endT, o[1] + d[1] * endT, o[2] + d[2] * endT];
  const dmg = w.dmg * (head ? 2 : 1);
  if (kind === 'npc') {
    damageNPC(ref, dmg, o);
    spawnBlood([ref.pos[0] + d[0] * endT * 0.2, ref.pos[1] + 1, ref.pos[2] + d[2] * endT * 0.2], [d[0] * 4, 2, d[2] * 4]);
    hitMarker(head);
    sfx(head ? 'head' : 'hitmark');
  } else if (kind === 'car') {
    damageCar(ref, dmg * 0.7);
    spawnImpact(end, [-d[0], -d[1], -d[2]]);
  } else if (wHit) {
    spawnImpact(end, wHit.nrm || [0, 1, 0]);
  }
  if (kind !== 'world' || w.range < 40) addTracer(o[0], o[1], o[2], end[0], end[1], end[2]);
  else addTracer(o[0], o[1], o[2], end[0], end[1], end[2]);
  return end;
}
function tryFire() {
  const w = P.weapons[P.weaponOrder[P.wIdx]];
  if (P.fireCd > 0 || P.reloading > 0 || G.dead) return;
  if (!w.auto && P.fireLatch) return;
  if (w.ammo === 0) { if (!P.fireLatch) { sfx('reload', 0.5); startReload(); } P.fireLatch = true; return; }
  P.fireLatch = true;
  P.fireCd = w.rate;
  if (w.melee) {
    sfx('melee');
    const o = weaponMuzzle();
    const d = [Math.sin(P.yaw), 0, Math.cos(P.yaw)];
    const nHit = nearestNpcHit(o, d, w.range + 0.4);
    if (nHit) {
      damageNPC(nHit.n, w.dmg, o);
      spawnBlood([nHit.n.pos[0], nHit.n.pos[1] + 1.1, nHit.n.pos[2]], [d[0] * 3, 2, d[2] * 3]);
      hitMarker(false); sfx('hitmark');
    } else {
      const cHit = nearestCarHit(o, d, w.range + 0.6);
      if (cHit) { damageCar(cHit.c, 6); sfx('carhit', 0.5); }
    }
    return;
  }
  if (w.rocket) {
    const d = fireDir(0);
    const o = weaponMuzzle();
    projectiles.push({ type: 'rocket', pos: [o[0] + d[0], o[1] + 0.1, o[2] + d[2]], vel: [d[0] * 42, d[1] * 42, d[2] * 42], life: 5 });
    w.ammo--;
    P.recoil = 1;
    sfx('boom', 0.35);
    G.trauma = Math.min(1, G.trauma + 0.3);
    return;
  }
  const n = w.pellets || 1;
  const o = weaponMuzzle();
  for (let i = 0; i < n; i++) {
    const d = fireDir(w.spread || 0.01);
    traceShot(o, d, w);
  }
  if (w.ammo > 0) w.ammo--;
  setShotType(P.weaponOrder[P.wIdx]);
  sfx('shot');
  // muzzle flash particles
  const d0 = CAM.fwd;
  spawnParticle({
    p: [o[0] + d0[0] * 0.4, o[1] + d0[1] * 0.4, o[2] + d0[2] * 0.4],
    v: [d0[0] * 2, d0[1] * 2, d0[2] * 2],
    life: 0.05, size: 0.34, grow: 0.6, col: [1, 0.85, 0.45], a: 1, add: true, drag: 4
  });
  P.recoil = 1;
  // crime: firing in public
  if (w !== P.weapons.fists) crimeCheck('fire');
}
export function startReload() {
  const w = P.weapons[P.weaponOrder[P.wIdx]];
  if (w.melee || w.rocket || P.reloading > 0) return;
  if (w.ammo <= 0 || (w.clip !== undefined && w.clip >= w.mag)) return;
  P.reloading = 1.6;
  sfx('reload');
}
export function finishReload() {
  const w = P.weapons[P.weaponOrder[P.wIdx]];
  if (w.mag === undefined || w.ammo <= 0) return;
  const need = w.mag - (w.clip || 0);
  const take = Math.min(need, w.ammo);
  w.clip = (w.clip || 0) + take;
  w.ammo -= take;
}
export function handleCombat(dt) {
  if (G.paused || G.dead || !G.started || G.shopOpen) { if (G.shopOpen) { MOUSE.lmb = false; MOUSE.rmb = false; MOUSE.wheel = 0; } return; }
  // weapon switch (skips weapons you don't own)
  if (MOUSE.wheel !== 0) {
    const dir = MOUSE.wheel > 0 ? 1 : -1;
    let i = P.wIdx;
    for (let n = 0; n < P.weaponOrder.length; n++) {
      i = (i + dir + P.weaponOrder.length) % P.weaponOrder.length;
      if (P.weapons[P.weaponOrder[i]].owned) break;
    }
    P.wIdx = i;
    P.reloading = 0; P.fireLatch = false;
    MOUSE.wheel = 0;
    sfx('blip', 0.6);
  }
  if (!MOUSE.lmb) P.fireLatch = false;
  const w = P.weapons[P.weaponOrder[P.wIdx]];
  if (MOUSE.lmb && !P.inCar) tryFire();
  else if (MOUSE.lmb && P.inCar) tryFire();
  if (KEYS.KeyR) { startReload(); }
  if (KEYS.KeyG && !P._gLatch) {
    P._gLatch = true;
    if (P.grenades > 0) {
      P.grenades--;
      const d = fireDir(0.02);
      const o = [P.pos[0], P.pos[1] + 1.4, P.pos[2]];
      projectiles.push({ type: 'grenade', pos: o.slice(), vel: [d[0] * 16 + P.vel[0], d[1] * 16 + 5.5, d[2] * 16 + P.vel[2]], life: 2.4, fuse: 2.4 });
      sfx('melee', 0.5);
    }
  }
  if (!KEYS.KeyG) P._gLatch = false;
  // recoil decay
  P.recoil = Math.max(0, P.recoil - dt * 6);
}
export function throwGrenade() { /* handled in handleCombat */ }

export function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.life -= dt;
    if (pr.type === 'grenade') {
      pr.vel[1] -= 22 * dt;
      const steps = 2;
      for (let s = 0; s < steps; s++) {
        const sub = dt / steps;
        pr.pos[0] += pr.vel[0] * sub; pr.pos[1] += pr.vel[1] * sub; pr.pos[2] += pr.vel[2] * sub;
        const gh = groundH(pr.pos[0], pr.pos[2]);
        if (pr.pos[1] < gh + 0.12) {
          pr.pos[1] = gh + 0.12;
          pr.vel[1] = Math.abs(pr.vel[1]) * 0.42;
          pr.vel[0] *= 0.7; pr.vel[2] *= 0.7;
        }
        // wall bounce
        const hit = raycastWorld([pr.pos[0] - pr.vel[0] * sub, pr.pos[1] - pr.vel[1] * sub, pr.pos[2] - pr.vel[2] * sub],
          [pr.vel[0], pr.vel[1], pr.vel[2]], Math.hypot(pr.vel[0], pr.vel[1], pr.vel[2]) * sub + 0.2);
        if (hit && hit.box) {
          const n = hit.nrm;
          const vn = pr.vel[0] * n[0] + pr.vel[1] * n[1] + pr.vel[2] * n[2];
          pr.vel[0] -= 1.6 * vn * n[0]; pr.vel[1] -= 1.6 * vn * n[1]; pr.vel[2] -= 1.6 * vn * n[2];
          pr.vel[0] *= 0.6; pr.vel[1] *= 0.6; pr.vel[2] *= 0.6;
        }
      }
      if (pr.life <= 0) { explode(pr.pos, 9, 110); projectiles.splice(i, 1); }
    } else if (pr.type === 'rocket') {
      const d = [pr.vel[0], pr.vel[1], pr.vel[2]];
      const L = Math.hypot(d[0], d[1], d[2]) || 1;
      const dn = [d[0] / L, d[1] / L, d[2] / L];
      // smoke trail
      if (G.frame % 2 === 0) spawnParticle({ p: pr.pos.slice(), v: [0, 0.5, 0], life: 0.7, size: 0.4, grow: 2, col: [0.6, 0.6, 0.62], a: 0.5, grav: -1, drag: 1 });
      const hit = raycastWorld(pr.pos, dn, L * dt + 0.6);
      const nHit = nearestNpcHit(pr.pos, dn, L * dt + 0.6);
      const cHit = nearestCarHit(pr.pos, dn, L * dt + 0.6);
      pr.pos[0] += pr.vel[0] * dt; pr.pos[1] += pr.vel[1] * dt; pr.pos[2] += pr.vel[2] * dt;
      const gh = groundH(pr.pos[0], pr.pos[2]);
      if (hit || nHit || cHit || pr.pos[1] <= gh + 0.3 || pr.life <= 0) {
        explode(pr.pos, 11, 140);
        projectiles.splice(i, 1);
      }
    }
  }
}
export function explode(p, radius, dmg) {
  spawnExplosionFX(p, radius);
  sfx('boom');
  G.trauma = Math.min(1, G.trauma + 0.55);
  // damage nearby entities
  for (const n of npcs) {
    if (n.removed || n.state === 'dead') continue;
    const d = dist2d(n.pos[0], n.pos[2], p[0], p[2]);
    if (d < radius) damageNPC(n, dmg * (1 - d / radius), p);
  }
  for (const c of entities.cars) {
    if (c.removed) continue;
    const d = dist2d(c.pos[0], c.pos[2], p[0], p[2]);
    if (d < radius + 1.5) damageCar(c, dmg * 0.8 * (1 - d / (radius + 1.5)));
  }
  const dp = dist2d(P.pos[0], P.pos[2], p[0], p[2]);
  if (dp < radius && !P.inCar) import('./player.js').then(m => m.damagePlayer(dmg * (1 - dp / radius) * 0.7, p));
  crimeCheck('boom');
}

/* ---------------- wanted + police (ported) ---------------------------- */
let _lastCrimeChk = -99;
export function crimeCheck(type) {
  if (G.wanted >= 5) return;
  if (G.clock - _lastCrimeChk < 2.2) return;
  let copSees = false;
  for (const n of npcs) {
    if (!n.cop || n.removed || n.state === 'dead') continue;
    const d = dist2d(n.pos[0], n.pos[2], P.pos[0], P.pos[2]);
    if (d < 42) {
      const eye = [n.pos[0], n.pos[1] + 1.5, n.pos[2]];
      const tgt = [P.pos[0], P.pos[1] + 1, P.pos[2]];
      const dir = [tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]];
      const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      if (!raycastWorld(eye, [dir[0] / L, dir[1] / L, dir[2] / L], L)) { copSees = true; break; }
    }
  }
  if (!copSees) {
    for (const c of entities.cars) {
      if (!c.police || c.removed || c.burnt) continue;
      const d = dist2d(c.pos[0], c.pos[2], P.pos[0], P.pos[2]);
      if (d < 40) { copSees = true; break; }
    }
  }
  if (copSees) {
    _lastCrimeChk = G.clock;
    if (type === 'fire' && G.wanted === 0) addWanted(1);
    else if (type === 'steal' || type === 'runover' || type === 'boom' || type === 'kill') addWanted(1);
  }
}
export function addWanted(n) {
  const before = G.wanted;
  G.wanted = clamp(G.wanted + n, 0, 5);
  G.lastCrimeT = G.clock;
  if (G.wanted > before) {
    sfx('wantedUp');
    flashStars();
    if (G.wanted >= 3) toast('The Police are coming for you!');
  }
}
export function updateWanted(dt) {
  if (G.wanted > 0) {
    let copNear = false;
    for (const c of entities.cars) {
      if (c.police && !c.removed && !c.burnt && dist2d(c.pos[0], c.pos[2], P.pos[0], P.pos[2]) < 75) { copNear = true; break; }
    }
    if (!copNear) {
      for (const n of npcs) {
        if (n.cop && !n.removed && n.state !== 'dead' && dist2d(n.pos[0], n.pos[2], P.pos[0], P.pos[2]) < 70) { copNear = true; break; }
      }
    }
    if (!copNear && G.clock - G.lastCrimeT > 30) {
      G.wanted--;
      G.lastCrimeT = G.clock;
      if (G.wanted === 0) toast('You evaded the police');
      sfx('wantedDown');
    }
  }
  let chase = 0;
  for (const c of entities.cars) {
    if (c.police && c.chase && !c.removed && !c.burnt) chase++;
  }
  const want = Math.min(G.wanted, 3);
  if (G.policeCd === undefined) G.policeCd = 0;
  if (chase < want && G.wanted > 0) {
    G.policeCd -= dt;
    if (G.policeCd <= 0) {
      G.policeCd = 3.5;
      spawnPoliceCruiser();
    }
  }
  for (const c of entities.cars) {
    if (!(c.police && c.chase && !c.removed && !c.burnt)) continue;
    const d = dist2d(c.pos[0], c.pos[2], P.pos[0], P.pos[2]);
    if (d < 45 && Math.abs(c.speed) < 3 && !c.deployed && G.wanted > 0) {
      c.deployed = true;
      const side = [Math.cos(c.yaw), -Math.sin(c.yaw)];
      for (let i = 0; i < 2; i++) {
        const p = [c.pos[0] + side[0] * (i ? 2.2 : -2.2), 0, c.pos[2] + side[1] * (i ? 2.2 : -2.2)];
        const cop = spawnCopAt(p);
        if (cop) cop.state = 'chase';
      }
    }
  }
  if (G.wanted === 0) {
    G._cleanT = (G._cleanT || 0) + dt;
    if (G._cleanT > 5) {
      for (const c of entities.cars) if (c.police && c.chase && !c.removed) c.removed = true;
      if (G._cleanT > 8) G._cleanT = 0;
    }
  } else G._cleanT = 0;
}
function spawnCopAt(p) { return spawnNPC(p, { cop: true }); }
export function spawnPoliceCruiser() {
  for (let tries = 0; tries < 16; tries++) {
    const sp = trafficSpawnPos();
    if (!sp) return;
    const d = dist2d(sp.p[0], sp.p[2], P.pos[0], P.pos[2]);
    if (d < 85 || d > 150) continue;
    const car = spawnCar(sp.p, sp.yaw, 5, { police: true });
    if (!car) return;
    car.chase = true;
    car.siren = true;
    car.ai = { axis: sp.axis, dir: sp.dir, road: sp.road, lane: sp.lane, cruise: 16 };
    car.color = [0.95, 0.95, 0.97];
    car.paintMat.color.setRGB(0.95, 0.95, 0.97);
    return car;
  }
}
