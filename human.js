/* Procedural articulated humanoids — boxes on pivot hierarchies, shared
   geometry/materials, pose animation (idle/walk/run/aim/crouch/jump/death). */
import * as THREE from 'three';
import { PI, clamp, lerp } from '../core/state.js';

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitBox2 = new THREE.BoxGeometry(0.94, 1, 0.94); // slight inset for limbs
const matCache = new Map();
function pm(color, rough = 0.85, metal = 0) {
  const k = color + '_' + rough + '_' + metal;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); matCache.set(k, m); }
  return m;
}
const SKINS = [0xd9a87c, 0xc68b60, 0x8d5a3a, 0xf0c49a, 0xa56b46, 0x6e4530];
const SHIRTS = [0x2f5d8a, 0x8a2f3a, 0x3a7a4a, 0xd8d3c8, 0x333338, 0x7a5a9a, 0xd8a13a, 0x4a4a52, 0xb85c2a];
const PANTS = [0x2a2f3a, 0x3a3630, 0x55606e, 0x1f1f24, 0x6a5a44, 0x2e3a2e];
const HAIRS = [0x1d1712, 0x3a2a1a, 0x6a4a2a, 0x9a8a6a, 0x111111, 0x555045];

let seedI = 0;
export function buildHuman(opts = {}) {
  const rnd = a => { seedI = (seedI * 9301 + 49297) % 233280; return a * (seedI / 233280); };
  const skin = opts.skin !== undefined ? opts.skin : SKINS[(rnd(SKINS.length)) | 0];
  const shirt = opts.shirt !== undefined ? opts.shirt : SHIRTS[(rnd(SHIRTS.length)) | 0];
  const pants = opts.pants !== undefined ? opts.pants : PANTS[(rnd(PANTS.length)) | 0];
  const hair = opts.hair !== undefined ? opts.hair : HAIRS[(rnd(HAIRS.length)) | 0];
  const fem = opts.fem || false;

  const root = new THREE.Group();
  const hipY = fem ? 0.94 : 0.98;
  const skinM = pm(skin, 0.75), shirtM = pm(shirt, 0.9), pantsM = pm(pants, 0.9),
    hairM = pm(hair, 0.8), shoeM = pm(0x1a1a1e, 0.7);

  const part = (parent, mat, w, h, d, x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const mesh = new THREE.Mesh(unitBox, mat);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true;
    g.add(mesh);
    parent.add(g);
    return g;
  };

  // pelvis + torso
  const pelvis = part(root, pantsM, 0.34, 0.2, 0.2, 0, hipY, 0);
  const torso = part(pelvis, shirtM, fem ? 0.32 : 0.38, 0.46, 0.2, 0, 0.28, 0);
  // head
  const neck = part(torso, skinM, 0.1, 0.07, 0.1, 0, 0.3, 0);
  const head = part(neck, skinM, 0.2, 0.24, 0.21, 0, 0.15, 0);
  part(head, hairM, 0.21, 0.09, 0.22, 0, 0.1, -0.005);
  part(head, hairM, 0.21, 0.1, 0.05, 0, 0.04, -0.09);  // back hair
  // arms (pivot at shoulder)
  const armL = part(torso, shirtM, 0.11, 0.3, 0.12, fem ? -0.19 : -0.24, 0.2, 0);
  const foreL = part(armL, skinM, 0.09, 0.28, 0.1, 0, -0.26, 0);
  const armR = part(torso, shirtM, 0.11, 0.3, 0.12, fem ? 0.19 : 0.24, 0.2, 0);
  const foreR = part(armR, skinM, 0.09, 0.28, 0.1, 0, -0.26, 0);
  // legs (pivot at hip)
  const thighL = part(pelvis, pantsM, 0.14, 0.4, 0.15, -0.1, -0.1, 0);
  const calfL = part(thighL, pantsM, 0.12, 0.38, 0.13, 0, -0.38, 0);
  part(calfL, shoeM, 0.12, 0.09, 0.22, 0, -0.21, 0.04);
  const thighR = part(pelvis, pantsM, 0.14, 0.4, 0.15, 0.1, -0.1, 0);
  const calfR = part(thighR, pantsM, 0.12, 0.38, 0.13, 0, -0.38, 0);
  part(calfR, shoeM, 0.12, 0.09, 0.22, 0, -0.21, 0.04);

  root.userData.parts = { pelvis, torso, head, neck, armL, armR, foreL, foreR, thighL, thighR, calfL, calfR };
  root.userData.height = 1.78;
  return root;
}

/* ---------- held weapons (barrel points local -Y: forward when the arm is aimed) ---------- */
const gunMetal = pm(0x1b1d22, 0.45, 0.65);
const darkPoly = pm(0x2a2d33, 0.7, 0.15);
const woodM = pm(0x5a3a22, 0.8, 0.05);
const scopeM = pm(0x101216, 0.35, 0.7);

function gunPart(parent, geo, mat, x, y, z, rx = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.x = rx; m.rotation.z = rz;
  m.castShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r, len, seg = 8) => { const g = new THREE.CylinderGeometry(r, r, len, seg); return g; };

export function buildWeapon(kind) {
  const g = new THREE.Group();
  if (kind === 'pistol') {
    gunPart(g, box(0.042, 0.13, 0.05), gunMetal, 0, -0.05, 0.035);            // slide/barrel
    gunPart(g, box(0.036, 0.075, 0.06), darkPoly, 0, 0.015, -0.005, 0.35);    // grip
    gunPart(g, box(0.02, 0.03, 0.02), gunMetal, 0, -0.11, 0.045);             // muzzle
  } else if (kind === 'smg') {
    gunPart(g, box(0.05, 0.22, 0.07), gunMetal, 0, -0.07, 0.03);
    gunPart(g, cyl(0.016, 0.09), gunMetal, 0, -0.22, 0.04, 0);                // barrel (cyl along Y)
    gunPart(g, box(0.032, 0.11, 0.045), darkPoly, 0, -0.03, -0.045, 0.28);    // mag
    gunPart(g, box(0.036, 0.07, 0.055), darkPoly, 0, 0.06, 0.0, 0.3);         // stock stub
  } else if (kind === 'rifle') {
    gunPart(g, box(0.046, 0.3, 0.06), gunMetal, 0, -0.08, 0.03);
    gunPart(g, cyl(0.014, 0.2), gunMetal, 0, -0.32, 0.04, 0);
    gunPart(g, box(0.034, 0.12, 0.05), darkPoly, 0, -0.04, -0.05, 0.25);      // magazine
    gunPart(g, box(0.04, 0.11, 0.07), darkPoly, 0, 0.11, 0.0, 0.22);          // stock
    gunPart(g, cyl(0.021, 0.11), scopeM, 0, -0.05, 0.085, 0);                 // scope
  } else if (kind === 'shotgun') {
    gunPart(g, cyl(0.018, 0.36), gunMetal, 0, -0.18, 0.035, 0);
    gunPart(g, box(0.04, 0.09, 0.05), woodM, 0, -0.15, -0.01);                // pump
    gunPart(g, box(0.042, 0.14, 0.07), woodM, 0, 0.08, 0.0, 0.2);             // stock
  } else if (kind === 'rocket') {
    gunPart(g, cyl(0.05, 0.6,10), darkPoly, 0, -0.14, 0.07, 0);               // tube
    gunPart(g, new THREE.ConeGeometry(0.05, 0.12, 10), gunMetal, 0, -0.49, 0.07, 0); // warhead (points -Y)
    gunPart(g, box(0.03, 0.08, 0.05), gunMetal, 0, -0.02, -0.01, 0.3);        // grip
    gunPart(g, box(0.03, 0.03, 0.06), scopeM, 0, 0.05, 0.09);                 // sight
  } else return null;
  return g;
}

/* build the given weapon kinds on a humanoid's right hand; toggle with setHumanWeapon */
export function attachHumanWeapons(h, kinds) {
  const foreR = h.userData.parts && h.userData.parts.foreR;
  if (!foreR) return;
  h.userData.weapons = h.userData.weapons || {};
  for (const k of kinds) {
    if (h.userData.weapons[k]) continue;
    const wg = buildWeapon(k);
    if (!wg) continue;
    wg.position.set(0, -0.14, 0.04);   // hand end of the forearm
    wg.visible = false;
    foreR.add(wg);
    h.userData.weapons[k] = wg;
  }
}
export function setHumanWeapon(h, kind) {
  const ws = h.userData.weapons;
  if (!ws) return;
  for (const k in ws) ws[k].visible = (k === kind);
}

/* phase: 0 idle..1 walk..2 run ; aim 0..1 ; crouch 0..1 ; airborne */
export function poseHuman(h, { phase = 0, speed = 0, t = 0, aim = 0, crouch = 0, air = 0, dead = 0, fire = 0 } = {}) {
  const P = h.userData.parts;
  if (!P) return;
  const sw = Math.sin(t * (4 + phase * 4.5));
  const sw2 = Math.sin(t * (4 + phase * 4.5) + PI);
  const amp = 0.15 + phase * 0.42;
  const idleBreath = Math.sin(t * 1.7) * 0.03;

  if (dead > 0) {
    // collapse: rotate whole body forward-down, limbs splay
    h.rotation.x = lerp(h.rotation.x, -PI / 2 * 0.96, 0.14);
    h.position.y = lerp(h.position.y, 0.14, 0.14);
    P.armL.rotation.z = lerp(P.armL.rotation.z, 1.4, 0.1);
    P.armR.rotation.z = lerp(P.armR.rotation.z, -1.2, 0.1);
    P.armL.rotation.x = lerp(P.armL.rotation.x, 0.5, 0.1);
    P.thighL.rotation.x = lerp(P.thighL.rotation.x, 0.3, 0.1);
    P.thighR.rotation.x = lerp(P.thighR.rotation.x, -0.2, 0.1);
    P.calfL.rotation.x = lerp(P.calfL.rotation.x, 0.6, 0.1);
    return;
  }
  const cr = crouch;
  P.pelvis.position.y = (0.98 - cr * 0.28) + idleBreath * (1 - phase);
  P.torso.rotation.x = lerp(0, 0.5, cr) + phase * 0.06 + aim * 0.05;
  P.torso.rotation.y = aim * 0.12;
  P.head.rotation.x = -aim * 0.12 - cr * 0.2;

  // legs
  const legAmp = amp * (1 - cr * 0.55);
  P.thighL.rotation.x = sw * legAmp + cr * -0.9 + air * -0.5;
  P.thighR.rotation.x = sw2 * legAmp + cr * -0.9 + air * -0.25;
  P.calfL.rotation.x = Math.max(0, -sw * legAmp * 1.4) + cr * 1.4 + air * 0.7;
  P.calfR.rotation.x = Math.max(0, -sw2 * legAmp * 1.4) + cr * 1.4 + air * 0.4;

  if (aim > 0.05) {
    // both arms forward toward aim point
    P.armR.rotation.x = lerp(sw2 * amp, -1.55, aim);
    P.armL.rotation.x = lerp(sw * amp, -1.45, aim);
    P.armR.rotation.z = lerp(0, -0.18, aim);
    P.armL.rotation.z = lerp(0, 0.3, aim);
    P.foreR.rotation.x = lerp(0, -0.25, aim) - fire * 0.3;
    P.foreL.rotation.x = lerp(0, -0.45, aim);
  } else {
    P.armR.rotation.x = sw * amp * 0.85;
    P.armL.rotation.x = sw2 * amp * 0.85;
    P.armR.rotation.z = 0;
    P.armL.rotation.z = 0;
    P.foreR.rotation.x = -0.12 - Math.max(0, sw) * amp * 0.5;
    P.foreL.rotation.x = -0.12 - Math.max(0, sw2) * amp * 0.5;
  }
}
