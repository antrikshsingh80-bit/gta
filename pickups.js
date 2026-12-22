/* Pickups (health/armor/ammo/money) + rotating mission marker. */
import * as THREE from 'three';
import { G, P, W, PI, TAU, rnd, rndInt, pick, dist2d } from '../core/state.js';
import { groundH } from '../world/collision.js';
import { sfx } from '../core/audio.js';
import { toast, cashFx } from './hud.js';
import { spawnParticle } from './combat.js';

const PICKUP_COL = {
  health: [1, 0.2, 0.25], armor: [0.3, 0.6, 1], ammo: [1, 0.8, 0.2], money: [0.2, 1, 0.45]
};
let scene = null, pickupMeshes = [], markerGrp = null, markerRing = null;

export function initPickups(scn) {
  scene = scn;
  const spots = [];
  spots.push(['health', W.safe[0] + 6, W.safe[2] - 4]);
  spots.push(['ammo', W.safe[0] - 6, W.safe[2] - 4]);
  spots.push(['armor', W.safe[0], W.safe[2] - 7]);
  spots.push(['health', W.hosp[0] + 4, W.hosp[2] + 3]);
  spots.push(['ammo', W.police[0] - 5, W.police[2] + 4]);
  for (let i = 0; i < 26; i++) {
    const s = pick(W.pedSpots);
    const type = pick(['money', 'money', 'ammo', 'health', 'armor']);
    spots.push([type, s[0], s[1]]);
  }
  const geo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  for (const [type, x, z] of spots) {
    const pk = {
      type, pos: [x, groundH(x, z) + 0.55, z], base: groundH(x, z) + 0.55,
      taken: false, respawn: 0, spin: rnd(TAU)
    };
    const col = PICKUP_COL[type];
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0], col[1], col[2]) });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    scn.add(mesh);
    pk.mesh = mesh;
    pickupMeshes.push(pk);
    G.pickups = G.pickups || [];
    G.pickups.push(pk);
  }
  buildMarker(scn);
}
export function spawnPickup(type, pos, amt) {
  if (!scene) return;
  const pk = {
    type, pos: pos.slice(), base: groundH(pos[0], pos[2]) + 0.4,
    taken: false, respawn: 0, spin: rnd(TAU), amt: amt || 0, temp: true
  };
  const col = PICKUP_COL[type] || PICKUP_COL.money;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0], col[1], col[2]) }));
  mesh.visible = true;
  scene.add(mesh);
  pk.mesh = mesh;
  pickupMeshes.push(pk);
  (G.pickups = G.pickups || []).push(pk);
}
function buildMarker(scn) {
  markerGrp = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.7, 0.7, 1, 20, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd166, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false
  });
  const cyl = new THREE.Mesh(geo, mat);
  cyl.position.y = 1.3;
  markerGrp.add(cyl);
  const ringGeo = new THREE.RingGeometry(1.2, 1.5, 26);
  ringGeo.rotateX(-PI / 2);
  markerRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0xffd166, transparent: true, opacity: 0.7, depthWrite: false
  }));
  markerRing.position.y = 0.05;
  markerGrp.add(markerRing);
  markerGrp.visible = false;
  markerGrp.renderOrder = 3;
  scn.add(markerGrp);
}
export function setMarker(pos, col) {
  G.markerPos = pos;
  if (markerGrp) {
    if (!pos) { markerGrp.visible = false; return; }
    markerGrp.visible = true;
    const c = new THREE.Color(col ? col[0] : 1, col ? col[1] : 0.82, col ? col[2] : 0.1);
    markerGrp.children[0].material.color.copy(c);
    markerRing.material.color.copy(c);
  }
}
export function updatePickups(dt) {
  for (const pk of (G.pickups || [])) {
    pk.spin += dt * 2.2;
    if (pk.taken) {
      if (pk.mesh) pk.mesh.visible = false;
      if (!pk.temp) {
        pk.respawn -= dt;
        if (pk.respawn <= 0) pk.taken = false;
      }
      continue;
    }
    pk.pos[1] = pk.base + Math.sin(pk.spin * 0.7) * 0.12;
    if (pk.mesh) {
      const d = dist2d(pk.pos[0], pk.pos[2], CAMx(), CAMz());
      const vis = d < 170;
      pk.mesh.visible = vis;
      if (vis) {
        pk.mesh.position.set(pk.pos[0], pk.pos[1], pk.pos[2]);
        pk.mesh.rotation.set(0.3, pk.spin, 0);
      }
    }
    if (P.inCar) continue;
    const d = dist2d(pk.pos[0], pk.pos[2], P.pos[0], P.pos[2]);
    if (d < 1.3 && Math.abs(P.pos[1] + 1 - pk.pos[1]) < 1.8) {
      if (pk.type === 'health') {
        if (P.hp >= 100) continue;
        P.hp = Math.min(100, P.hp + 50);
        toast('Health +50');
      } else if (pk.type === 'armor') {
        if (P.armor >= 100) continue;
        P.armor = Math.min(100, P.armor + 50);
        toast('Armor +50');
      } else if (pk.type === 'ammo') {
        for (const k of P.weaponOrder) {
          const w = P.weapons[k];
          if (w.ammo !== -1) w.ammo = Math.min(w.ammo + w.mag * 3, w.mag * 12);
        }
        P.grenades = Math.min(6, P.grenades + 2);
        toast('Ammo + grenades');
      } else if (pk.type === 'money') {
        const amt = pk.amt || rndInt(50, 400);
        G.money += amt;
        cashFx('+$' + amt);
      }
      pk.taken = true;
      pk.respawn = pk.type === 'money' ? 120 : 75;
      sfx('pickup');
      spawnParticle({ p: pk.pos.slice(), v: [0, 2, 0], life: 0.5, size: 0.5, grow: 2, col: PICKUP_COL[pk.type], a: 0.8, grav: -3, add: true });
      if (pk.temp && pk.mesh) { scene && scene.remove(pk.mesh); }
    }
  }
  // marker pulse
  if (markerGrp && markerGrp.visible && G.markerPos) {
    markerGrp.position.set(G.markerPos[0], groundH(G.markerPos[0], G.markerPos[2]), G.markerPos[2]);
    markerGrp.children[0].rotation.y += dt * 1.4;
    const h = 2.6 + Math.sin(G.clock * 2) * 0.15;
    markerGrp.children[0].scale.y = h;
    markerGrp.children[0].position.y = h / 2;
    const s = 1 + Math.sin(G.clock * 2.4) * 0.08;
    markerRing.scale.set(s, 1, s);
  }
}
let _camRef = null;
export function CAMx() { return _camRef ? _camRef[0] : P.pos[0]; }
export function CAMz() { return _camRef ? _camRef[2] : P.pos[2]; }
export function bindCam(camPos) { _camRef = camPos; }
