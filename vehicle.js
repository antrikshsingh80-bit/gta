/* =========================================================================
   VEHICLES — PBR meshes, arcade-realistic physics (the original carDrive
   with the pre-move `before` fix), traffic AI, enter/exit, damage.
   ========================================================================= */
import * as THREE from 'three';
import { G, P, CAM, KEYS, W, entities, PI, TAU, rnd, rndInt, pick, clamp, lerp, sign, dist2d, angDiff, yawFwd, yawRight } from '../core/state.js';
import { collideCircle, groundH } from '../world/collision.js';
import { roadLine, segA, segB, K, B, signalAxis } from '../world/city.js';
import { sfx } from '../core/audio.js';
import { nightDriven } from '../core/textures.js';
import { toast, showHint } from '../systems/hud.js';
import { crimeCheck, explode, spawnBlood, spawnParticle } from '../systems/combat.js';
import { damagePlayer } from '../systems/player.js';
import { spawnNPC, alertNPCs, damageNPC } from './npc.js';

const cars = entities.cars;
export const CARTYPES = [
  {
    name: 'SEDAN', len: 4.6, wid: 1.86, h: 1.42, accel: 13.5, max: 30, brake: 26, steer: 2.1,
    cabL: 0.44, cabH: 0.58, cabZ: -0.25, cabY: 1.28,
    colors: [[0.72, 0.73, 0.75], [0.15, 0.17, 0.2], [0.5, 0.1, 0.1], [0.16, 0.3, 0.5], [0.85, 0.85, 0.87], [0.35, 0.33, 0.2]]
  },
  {
    name: 'SUV', len: 4.9, wid: 2.05, h: 1.78, accel: 12, max: 28, brake: 24, steer: 1.85,
    cabL: 0.55, cabH: 0.72, cabZ: -0.15, cabY: 1.55,
    colors: [[0.2, 0.2, 0.22], [0.6, 0.6, 0.62], [0.12, 0.2, 0.35], [0.55, 0.5, 0.15], [0.3, 0.12, 0.12]]
  },
  {
    name: 'SPORTS', len: 4.4, wid: 1.94, h: 1.2, accel: 22, max: 46, brake: 34, steer: 2.5,
    cabL: 0.36, cabH: 0.44, cabZ: -0.4, cabY: 1.06,
    colors: [[0.85, 0.12, 0.1], [0.95, 0.75, 0.1], [0.1, 0.1, 0.11], [0.9, 0.9, 0.92], [0.1, 0.5, 0.25], [0.9, 0.4, 0.05]]
  },
  {
    name: 'VAN', len: 5.3, wid: 2.15, h: 2.3, accel: 9.5, max: 25, brake: 20, steer: 1.6,
    cabL: 0.8, cabH: 1.15, cabZ: 0.2, cabY: 1.75,
    colors: [[0.8, 0.8, 0.82], [0.4, 0.45, 0.5], [0.7, 0.65, 0.55], [0.3, 0.35, 0.42]]
  },
  {
    name: 'TAXI', len: 4.6, wid: 1.88, h: 1.45, accel: 13.5, max: 30, brake: 25, steer: 2.0,
    cabL: 0.44, cabH: 0.58, cabZ: -0.25, cabY: 1.28, taxi: true,
    colors: [[0.95, 0.78, 0.1]]
  },
  {
    name: 'POLICE', len: 4.8, wid: 1.95, h: 1.45, accel: 17, max: 40, brake: 32, steer: 2.3,
    cabL: 0.46, cabH: 0.6, cabZ: -0.25, cabY: 1.3, police: true,
    colors: [[0.1, 0.12, 0.18]]
  },
  {
    name: 'TRUCK', len: 7.4, wid: 2.4, h: 3.1, accel: 8, max: 22, brake: 18, steer: 1.35,
    cabL: 0.3, cabH: 1.0, cabZ: 1.9, cabY: 2.1, truck: true,
    colors: [[0.55, 0.2, 0.18], [0.2, 0.35, 0.55], [0.35, 0.4, 0.38], [0.65, 0.55, 0.2]]
  },
  {
    name: 'MOTORBIKE', len: 2.2, wid: 0.8, h: 1.3, accel: 26, max: 42, brake: 30, steer: 2.8,
    cabL: 0, cabH: 0, cabZ: 0, cabY: 1, bike: true,
    colors: [[0.8, 0.15, 0.12], [0.12, 0.12, 0.14], [0.2, 0.4, 0.75], [0.85, 0.85, 0.88]]
  },
  {
    name: 'AMBULANCE', len: 5.6, wid: 2.2, h: 2.5, accel: 11, max: 30, brake: 26, steer: 1.7,
    cabL: 0.7, cabH: 1.2, cabZ: -0.4, cabY: 1.85, ambulance: true, emergency: true,
    colors: [[0.92, 0.93, 0.95]]
  }
];
const NST = CARTYPES.length;

/* shared geometries */
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
wheelGeo.rotateZ(PI / 2);
const glassMat = new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.82 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.6, metalness: 0.4 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.25, metalness: 0.9 });
const lampMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: new THREE.Color(0xfff2d4), emissiveIntensity: 0, roughness: 0.3 });
lampMat.userData.nightK = 1.6; nightDriven.push(lampMat);
const tailMat = new THREE.MeshStandardMaterial({ color: 0x330806, emissive: new THREE.Color(0xff2a1e), emissiveIntensity: 0, roughness: 0.4 });
tailMat.userData.nightK = 1.2; nightDriven.push(tailMat);
const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.5, metalness: 0.2 });
const redMat = new THREE.MeshStandardMaterial({ color: 0xc22222, roughness: 0.55 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.8 });

function M(mat, w, h, d, x, y, z, yaw = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  const mesh = new THREE.Mesh(boxGeo, mat);
  mesh.scale.set(w, h, d);
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

/* ---- real 3D vehicle models (Kenney Car Kit, CC0) with box fallback ---- */
const MODEL_TEMPLATES = {};
const MODEL_FILES = { SEDAN: 'sedan', SUV: 'suv', SPORTS: 'sedan-sports', VAN: 'van',
  TAXI: 'taxi', POLICE: 'police', TRUCK: 'truck', AMBULANCE: 'ambulance' };
let MODEL_ROT = 0;   // baked template rotation so the nose points +Z (our yaw0 forward)

export async function loadCarModels() {
  let GLTFLoaderCtor;
  try {
    const mod = await import('three/addons/loaders/GLTFLoader.js');
    GLTFLoaderCtor = mod.GLTFLoader;
  } catch (e) { console.warn('GLTFLoader unavailable', e); return 0; }
  const loader = new GLTFLoaderCtor();
  let n = 0;
  await Promise.all(Object.entries(MODEL_FILES).map(async ([type, file]) => {
    try {
      const gltf = await loader.loadAsync('./assets/cars/' + file + '.glb');
      const scene = gltf.scene;
      scene.rotation.y = MODEL_ROT;
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(scene);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const T = CARTYPES.find(t => t.name === type);
      const rawLen = Math.max(size.x, size.z);
      const s = T.len / rawLen;
      MODEL_TEMPLATES[type] = { scene, s, cx: center.x, cz: center.z, minY: box.min.y,
        livery: type === 'POLICE' || type === 'AMBULANCE' };
      n++;
    } catch (e) { console.warn('car model failed: ' + file, e); }
  }));
  return n;
}
function cloneCarMat(m, cache) {
  if (!m) return m;
  if (cache.has(m)) return cache.get(m);
  const c = m.clone();
  cache.set(m, c);
  return c;
}

/* build the visual root for a car type — parts list mirrors the original */
function buildCarRoot(T) {
  const tpl = MODEL_TEMPLATES[T.name];
  if (tpl) {
    const root = new THREE.Group();
    const parts = [];
    const clone = tpl.scene.clone(true);
    const cache = new Map();
    clone.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        o.material = Array.isArray(o.material)
          ? o.material.map(m => cloneCarMat(m, cache))
          : cloneCarMat(o.material, cache);
      }
    });
    clone.scale.setScalar(tpl.s);
    clone.position.set(-tpl.cx * tpl.s, -tpl.minY * tpl.s, -tpl.cz * tpl.s);
    root.add(clone);
    // wheels → steer/spin wrappers so the shared update code drives them
    const wheelNodes = [];
    clone.traverse(o => { if (o.isMesh && /^wheel-(front|back)-(left|right)$/.test(o.name || '')) wheelNodes.push(o); });
    for (const wn of wheelNodes) {
      const parent = wn.parent;
      const pos = wn.position.clone();
      const steerG = new THREE.Group(); steerG.position.copy(pos);
      const spinG = new THREE.Group();
      parent.remove(wn);
      wn.position.set(0, 0, 0);
      parent.add(steerG); steerG.add(spinG); spinG.add(wn);
      parts.push({ node: steerG, wheel: true, front: /front/.test(wn.name), steerG, spinG });
    }
    // body mesh → paint material + suspension node
    const bodyNode = clone.getObjectByName('body') || clone;
    let paintMat = null, bestV = -1;
    bodyNode.traverse(o => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || !m.color) continue;
        const v = m.color.r + m.color.g + m.color.b;   // paint regions are white in Kenney's atlas
        if (v > bestV) { bestV = v; paintMat = m; }
      }
    });
    if (paintMat) {
      parts.push({ node: bodyNode, paint: true });
      root.userData.paintMat = paintMat;
      root.userData.livery = !!tpl.livery;
      root.userData.lodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.3 });
    }
    // procedural night lamps / tails / strobes (nose direction follows MODEL_ROT)
    const fz = Math.cos(MODEL_ROT), fx = Math.sin(MODEL_ROT);
    const l = T.len, w = T.wid, h = T.h;
    const lampN = M(lampMat, 0.34, 0.15, 0.1, fx * (l / 2 + 0.02) - w * 0.3 * fz, h * 0.42, fz * (l / 2 + 0.02) + w * 0.3 * fx);
    root.add(lampN); parts.push({ node: lampN, lamp: true });
    const lampN2 = M(lampMat, 0.34, 0.15, 0.1, fx * (l / 2 + 0.02) + w * 0.3 * fz, h * 0.42, fz * (l / 2 + 0.02) - w * 0.3 * fx);
    root.add(lampN2); parts.push({ node: lampN2, lamp: true });
    const tailN = M(tailMat, 0.36, 0.14, 0.08, -fx * (l / 2 + 0.02) - w * 0.32 * fz, h * 0.45, -fz * (l / 2 + 0.02) + w * 0.32 * fx);
    root.add(tailN); parts.push({ node: tailN, tail: true });
    const tailN2 = M(tailMat, 0.36, 0.14, 0.08, -fx * (l / 2 + 0.02) + w * 0.32 * fz, h * 0.45, -fz * (l / 2 + 0.02) - w * 0.32 * fx);
    root.add(tailN2); parts.push({ node: tailN2, tail: true });
    if (T.police || T.ambulance) {
      const strobeR = new THREE.MeshStandardMaterial({ color: 0x550a0a, emissive: new THREE.Color(0xff2020), emissiveIntensity: 0.2 });
      const strobeB = new THREE.MeshStandardMaterial({ color: 0x0a0a55, emissive: new THREE.Color(0x2850ff), emissiveIntensity: 0.2 });
      const sr = M(strobeR, 0.5, 0.16, 0.26, -0.34, h + 0.06, -0.1);
      root.add(sr); parts.push({ node: sr, flash: 1, smat: strobeR });
      const sb = M(strobeB, 0.5, 0.16, 0.26, 0.34, h + 0.06, -0.1);
      root.add(sb); parts.push({ node: sb, flash: -1, smat: strobeB });
    }
    return { root, parts };
  }
  const root = new THREE.Group();
  const parts = [];
  const w = T.wid, l = T.len, h = T.h;
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.45 });
  const add = (node, opts) => { root.add(node); parts.push(Object.assign({ node }, opts)); return node; };

  if (T.bike) {
    add(M(paintMat, 0.32, 0.34, 1.3, 0, 0.78, 0.1), { paint: true });
    add(M(paintMat, 0.5, 0.5, 0.7, 0, 1.0, -0.35), { paint: true });           // seat/tank
    add(M(trimMat, 0.7, 0.08, 0.3, 0, 1.18, 0.45), {});                        // bars
    add(M(darkMat, 0.1, 0.5, 0.1, 0, 1.0, 0.5), {});                            // fork
    add(M(lampMat, 0.22, 0.22, 0.1, 0, 1.05, 0.72), { lamp: true });
    add(M(tailMat, 0.18, 0.12, 0.08, 0, 0.95, -0.72), { tail: true });
    add(M(chromeMat, 0.5, 0.1, 0.9, 0, 0.45, -0.2), {});
    // rider placeholder seat
    add(M(darkMat, 0.36, 0.1, 0.5, 0, 1.02, -0.5), {});
    wheel(root, parts, 0, 0.36, 0.62, 0.36, 0.1, true);
    wheel(root, parts, 0, 0.36, -0.62, 0.36, 0.1, false);
    root.userData.paintMat = paintMat;
    return { root, parts };
  }

  // lower body
  add(M(paintMat, w, 0.62, l, 0, 0.62, 0), { paint: true });
  add(M(trimMat, w - 0.14, 0.3, l - 0.5, 0, 0.34, 0), { paint: true, tint2: true });
  if (T.truck) {
    // box cargo
    add(M(whiteMat, w, 1.7, l * 0.62, 0, 1.75, -l * 0.16), {});
    add(M(trimMat, w - 0.06, 0.14, l * 0.6, 0, 2.63, -l * 0.16), {});
    add(M(paintMat, w - 0.2, 1.1, l * 0.24, 0, 1.15, l * 0.36), { paint: true });  // cab
    add(M(glassMat, w - 0.3, 0.55, 0.1, 0, 1.7, l * 0.475), { glass: true });
    add(M(trimMat, w, 0.4, 0.4, 0, 0.55, l / 2 - 0.12), {});
    add(M(trimMat, w, 0.4, 0.4, 0, 0.55, -l / 2 + 0.12), {});
    add(M(lampMat, 0.4, 0.2, 0.1, -w * 0.3, 0.85, l / 2 + 0.01), { lamp: true });
    add(M(lampMat, 0.4, 0.2, 0.1, w * 0.3, 0.85, l / 2 + 0.01), { lamp: true });
    add(M(tailMat, 0.3, 0.5, 0.08, -w / 2 + 0.2, 1.0, -l / 2 - 0.01), { tail: true });
    add(M(tailMat, 0.3, 0.5, 0.08, w / 2 - 0.2, 1.0, -l / 2 - 0.01), { tail: true });
    wheel(root, parts, -w / 2 + 0.1, 0.5, l / 2 - 1.3, 0.5, 0.34, true);
    wheel(root, parts, w / 2 - 0.1, 0.5, l / 2 - 1.3, 0.5, 0.34, true);
    wheel(root, parts, -w / 2 + 0.1, 0.5, -l / 2 + 1.4, 0.5, 0.34, false);
    wheel(root, parts, w / 2 - 0.1, 0.5, -l / 2 + 1.4, 0.5, 0.34, false);
    root.userData.paintMat = paintMat;
    return { root, parts };
  }
  if (T.ambulance) {
    add(M(whiteMat, w, 1.5, l * 0.66, 0, 1.5, -l * 0.1), {});
    add(M(redMat, w + 0.02, 0.3, l * 0.64, 0, 1.1, -l * 0.1), {});
    add(M(paintMat, w - 0.2, 1.0, l * 0.3, 0, 1.1, l * 0.33), { paint: true });
    add(M(glassMat, w - 0.3, 0.6, 0.1, 0, 1.55, l * 0.46), { glass: true });
    add(M(trimMat, w, 0.3, 0.3, 0, 0.5, l / 2 - 0.1), {});
    add(M(trimMat, w, 0.3, 0.3, 0, 0.5, -l / 2 + 0.1), {});
    add(M(lampMat, 0.36, 0.18, 0.1, -w * 0.3, 0.8, l / 2 + 0.01), { lamp: true });
    add(M(lampMat, 0.36, 0.18, 0.1, w * 0.3, 0.8, l / 2 + 0.01), { lamp: true });
    add(M(tailMat, 0.3, 0.4, 0.08, -w / 2 + 0.15, 1.4, -l / 2 - 0.01), { tail: true });
    add(M(tailMat, 0.3, 0.4, 0.08, w / 2 - 0.15, 1.4, -l / 2 - 0.01), { tail: true });
    // light bar
    const strobeR = new THREE.MeshStandardMaterial({ color: 0x550a0a, emissive: new THREE.Color(0xff2020), emissiveIntensity: 0.2 });
    const strobeB = new THREE.MeshStandardMaterial({ color: 0x0a0a55, emissive: new THREE.Color(0x2850ff), emissiveIntensity: 0.2 });
    add(M(strobeR, 0.5, 0.16, 0.3, -0.4, 2.35, 0.3), { flash: 1, smat: strobeR });
    add(M(strobeB, 0.5, 0.16, 0.3, 0.4, 2.35, 0.3), { flash: -1, smat: strobeB });
    wheel(root, parts, -w / 2 + 0.08, 0.37, l / 2 - 1.15, 0.37, 0.24, true);
    wheel(root, parts, w / 2 - 0.08, 0.37, l / 2 - 1.15, 0.37, 0.24, true);
    wheel(root, parts, -w / 2 + 0.08, 0.37, -l / 2 + 1.15, 0.37, 0.24, false);
    wheel(root, parts, w / 2 - 0.08, 0.37, -l / 2 + 1.15, 0.37, 0.24, false);
    root.userData.paintMat = paintMat;
    return { root, parts };
  }

  // hood wedge
  add(M(paintMat, w - 0.1, 0.16, l * 0.3, 0, 0.94, l * 0.3), { paint: true });
  // cabin glass
  add(M(glassMat, w - 0.24, T.cabH, l * T.cabL, 0, T.cabY - T.cabH / 2, T.cabZ), { glass: true });
  // roof
  add(M(paintMat, w - 0.2, 0.14, l * T.cabL * 0.96, 0, T.cabY + 0.02, T.cabZ), { paint: true });
  // bumpers
  add(M(trimMat, w, 0.26, 0.3, 0, 0.5, l / 2 - 0.1), {});
  add(M(trimMat, w, 0.26, 0.3, 0, 0.5, -l / 2 + 0.1), {});
  // headlights / taillights
  add(M(lampMat, 0.36, 0.16, 0.1, -w * 0.32, 0.78, l / 2 + 0.01), { lamp: true });
  add(M(lampMat, 0.36, 0.16, 0.1, w * 0.32, 0.78, l / 2 + 0.01), { lamp: true });
  add(M(tailMat, 0.4, 0.14, 0.08, -w * 0.33, 0.8, -l / 2 - 0.01), { tail: true });
  add(M(tailMat, 0.4, 0.14, 0.08, w * 0.33, 0.8, -l / 2 - 0.01), { tail: true });
  // mirrors
  add(M(trimMat, 0.1, 0.14, 0.24, -w / 2 - 0.06, T.cabY, T.cabZ + l * T.cabL * 0.4), {});
  add(M(trimMat, 0.1, 0.14, 0.24, w / 2 + 0.06, T.cabY, T.cabZ + l * T.cabL * 0.4), {});
  if (T.taxi) add(M(new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: new THREE.Color(0xffd84d), emissiveIntensity: 0.4 }), 0.7, 0.24, 0.3, 0, T.cabY + 0.2, T.cabZ), { lamp: true });
  if (T.police) {
    const strobeR = new THREE.MeshStandardMaterial({ color: 0x550a0a, emissive: new THREE.Color(0xff2020), emissiveIntensity: 0.2 });
    const strobeB = new THREE.MeshStandardMaterial({ color: 0x0a0a55, emissive: new THREE.Color(0x2850ff), emissiveIntensity: 0.2 });
    add(M(strobeR, 0.5, 0.16, 0.24, -0.34, T.cabY + 0.16, T.cabZ), { flash: 1, smat: strobeR });
    add(M(strobeB, 0.5, 0.16, 0.24, 0.34, T.cabY + 0.16, T.cabZ), { flash: -1, smat: strobeB });
    add(M(whiteMat, 0.04, 0.5, 1.6, -w / 2 - 0.01, 0.75, -0.2), {});
    add(M(whiteMat, 0.04, 0.5, 1.6, w / 2 + 0.01, 0.75, -0.2), {});
    add(M(whiteMat, w - 0.4, 0.3, 1.0, 0, 0.62, -0.2), {});
  }
  const wheelR = h > 2 ? 0.42 : 0.35;
  wheel(root, parts, -w / 2 + 0.06, wheelR, l / 2 - 0.85, wheelR, 0.28, true);
  wheel(root, parts, w / 2 - 0.06, wheelR, l / 2 - 0.85, wheelR, 0.28, true);
  wheel(root, parts, -w / 2 + 0.06, wheelR, -l / 2 + 0.85, wheelR, 0.28, false);
  wheel(root, parts, w / 2 - 0.06, wheelR, -l / 2 + 0.85, wheelR, 0.28, false);
  root.userData.paintMat = paintMat;
  return { root, parts };
}
function wheel(root, parts, x, y, z, r, width, front) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const steerG = new THREE.Group();
  const spinG = new THREE.Group();
  const tire = new THREE.Mesh(wheelGeo, darkMat);
  tire.scale.set(width, r * 2, r * 2);
  tire.castShadow = true;
  const hub = new THREE.Mesh(wheelGeo, chromeMat);
  hub.scale.set(width * 1.05, r * 1.1, r * 1.1);
  spinG.add(tire); spinG.add(hub);
  steerG.add(spinG);
  pivot.add(steerG);
  root.add(pivot);
  parts.push({ node: pivot, wheel: true, front, steerG, spinG });
}

/* far LOD: one box */
const lodGeo = new THREE.BoxGeometry(1.88, 1.32, 4.55);

export function spawnCar(pos, yaw, styleIdx, opts = {}) {
  const styleIdx2 = styleIdx === undefined ? rndInt(0, NST - 1) : styleIdx;
  const style = CARTYPES[styleIdx2];
  const { root, parts } = buildCarRoot(style);
  const car = {
    pos: [pos[0], 0, pos[2]], yaw, speed: 0, style: styleIdx2,
    color: opts.color || pick(style.colors).slice(),
    hp: 100, dead: false, burnt: false, driver: opts.driver || null,
    parked: !!opts.parked, ai: opts.ai || null, steerA: 0, susPitch: 0, susRoll: 0,
    siren: false, hornT: 0, smokeT: 0, fireT: 0, removed: false,
    wheelPhase: 0, bounce: rnd(TAU), police: !!style.police || !!style.emergency || opts.police,
    chase: opts.chase || false, exitPrompt: false,
    root, parts, lod: null, visible: false
  };
  const pm = root.userData.paintMat;
  const cc = root.userData.livery ? [1, 1, 1] : car.color;
  pm.color.setRGB(cc[0], cc[1], cc[2]);
  if (root.userData.lodMat) root.userData.lodMat.color.setRGB(cc[0], cc[1], cc[2]);
  car.paintMat = pm;
  root.visible = false;
  window.__scene && window.__scene.add(root);
  car.pos[1] = groundH(car.pos[0], car.pos[2]);
  cars.push(car);
  return car;
}
export function attachCarScene(scene) { window.__scene = scene; }

export function trafficSpawnPos() {
  const axis = rnd() < 0.5 ? 'x' : 'z';
  const k = rndInt(-K, K - 1);
  const s = rndInt(-K, K - 1);
  const dir = rnd() < 0.5 ? 1 : -1;
  const roadC = roadLine(k);
  const along = rnd(segA(s) + 6, segB(s) - 6);
  const lane = axis === 'x' ? (dir > 0 ? 3 : -3) : (dir > 0 ? -3 : 3);
  if (axis === 'x') return { p: [along, 0, roadC + lane], yaw: dir > 0 ? PI / 2 : -PI / 2, axis, dir, road: roadC, lane };
  return { p: [roadC + lane, 0, along], yaw: dir > 0 ? 0 : PI, axis, dir, road: roadC, lane };
}
function maintainTraffic() {
  const want = Math.round((G.trafficTarget || 26) * G.crowd);
  let moving = 0, parked = 0;
  for (const c of cars) {
    if (c.removed) continue;
    if (c.ai && !c.parked) moving++;
    if (c.parked) parked++;
    const d = dist2d(c.pos[0], c.pos[2], P.pos[0], P.pos[2]);
    if (d > 240 && !(c.police && G.wanted > 0) && c !== P.inCar) c.removed = true;
  }
  const tFast = (G.pedFast || 1) > 1;
  if (moving < want && G.frame % (tFast ? 10 : 20) === 0) {
    for (let tries = 0; tries < (tFast ? 18 : 10); tries++) {
      const sp = trafficSpawnPos();
      const d = dist2d(sp.p[0], sp.p[2], P.pos[0], P.pos[2]);
      if (d < 90 || d > 190) continue;
      let ok = true;
      for (const c of cars) {
        if (!c.removed && dist2d(c.pos[0], c.pos[2], sp.p[0], sp.p[2]) < 10) { ok = false; break; }
      }
      if (!ok) continue;
      const styleIdx = Math.random() < 0.05 ? 8 : rndInt(0, 4);   // rare ambient ambulance
      const car = spawnCar(sp.p, sp.yaw, styleIdx, {});
      car.ai = { axis: sp.axis, dir: sp.dir, road: sp.road, lane: sp.lane, cruise: rnd(9, 14), waitT: 0 };
      break;
    }
  }
  if (parked < Math.round(16 * G.crowd) && G.frame % 45 === 0) {
    for (const s of W.carSpots) {
      if (parked >= Math.round(16 * G.crowd)) break;
      const d = dist2d(s.x, s.z, P.pos[0], P.pos[2]);
      if (d < 70 || d > 165) continue;
      let ok = true;
      for (const c of cars) if (!c.removed && dist2d(c.pos[0], c.pos[2], s.x, s.z) < 6) { ok = false; break; }
      if (!ok) continue;
      spawnCar([s.x, 0, s.z], s.yaw, rndInt(0, NST - 1), { parked: true });
      parked++;
    }
  }
  if (G.frame % 400 === 0) {
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      if (c.removed && c !== P.inCar) {
        c.root.parent && c.root.parent.remove(c.root);
        cars.splice(i, 1);
      }
    }
  }
}
export function initialCars() {
  let moving = 0, parked = 0;
  for (let tries = 0; tries < 90 && moving < 14; tries++) {
    const sp = trafficSpawnPos();
    const d = dist2d(sp.p[0], sp.p[2], P.pos[0], P.pos[2]);
    if (d < 40 || d > 195) continue;
    let ok = true;
    for (const c of cars) {
      if (!c.removed && dist2d(c.pos[0], c.pos[2], sp.p[0], sp.p[2]) < 10) { ok = false; break; }
    }
    if (!ok) continue;
    const car = spawnCar(sp.p, sp.yaw, rndInt(0, 4), {});
    car.ai = { axis: sp.axis, dir: sp.dir, road: sp.road, lane: sp.lane, cruise: rnd(9, 14), waitT: 0 };
    moving++;
  }
  for (const s of W.carSpots) {
    if (parked >= 16) break;
    const d = dist2d(s.x, s.z, P.pos[0], P.pos[2]);
    if (d < 35 || d > 165) continue;
    let ok = true;
    for (const c of cars) if (!c.removed && dist2d(c.pos[0], c.pos[2], s.x, s.z) < 6) { ok = false; break; }
    if (!ok) continue;
    spawnCar([s.x, 0, s.z], s.yaw, rndInt(0, NST - 1), { parked: true });
    parked++;
  }
  return { moving, parked };
}

export function nearestCar(pos, maxD) {
  let best = maxD, car = null;
  for (const c of cars) {
    if (c.removed) continue;
    const d = dist2d(c.pos[0], c.pos[2], pos[0], pos[2]);
    if (d < best) { best = d; car = c; }
  }
  return car;
}
export function enterCar(car) {
  if (!car || P.inCar) return;
  P.inCar = car;
  P.yaw = car.yaw;
  P.crouch = false;
  if (!car.parked || car.ai) G.carsStolen++;
  if (car.ai && !car.chase && !car.parked) {
    const side = yawRight(car.yaw);
    const exitPos = [car.pos[0] + side[0] * 2, 0, car.pos[2] + side[2] * 2];
    const ped = spawnNPC(exitPos, {});
    ped.state = 'flee'; ped.fleeFrom = P.pos.slice(); ped.alertT = rnd(6, 10);
    alertNPCs(P.pos, 20);
  }
  if (car.police) crimeCheck('steal');
  car.ai = null; car.parked = false;
  sfx('cardoor');
  toast('Entered ' + CARTYPES[car.style].name);
}
export function exitCar(force) {
  const car = P.inCar;
  if (!car) return;
  const side = yawRight(car.yaw);
  let ex = [car.pos[0] + side[0] * (CARTYPES[car.style].wid / 2 + 0.8), 0, car.pos[2] + side[2] * (CARTYPES[car.style].wid / 2 + 0.8)];
  if (Math.abs(ex[0]) > 552 || Math.abs(ex[2]) > 552) ex = [car.pos[0] - side[0] * 2.4, 0, car.pos[2] - side[2] * 2.4];
  collideCircle(ex, 0.36, 1.7);
  P.pos = [ex[0], groundH(ex[0], ex[2]), ex[2]];
  P.inCar = null;
  P.vel = [0, 0, 0];
  P.yaw = car.yaw;
  if (!force) {
    sfx('cardoor');
    showHint('Exited vehicle');
  }
}
export function damageCar(car, dmg) {
  if (car.burnt) return;
  car.hp -= dmg;
  if (car.hp <= 0 && !car.dead) {
    car.dead = true;
    explode([car.pos[0], car.pos[1] + 0.8, car.pos[2]], 10, 90);
    car.burnt = true;
    car.color = [0.2, 0.19, 0.18];
    car.paintMat.color.setRGB(0.16, 0.15, 0.14);
    car.siren = false;
    if (P.inCar === car) damagePlayer(60, car.pos);
    crimeCheck('boom');
  }
}
export function carDrive(car, dt, thr, steerIn, brakeIn) {
  const T = CARTYPES[car.style];
  if (car.burnt) { thr = 0; }
  const prevSpeed = car.speed;
  const uk = 1 + 0.15 * (car.upg || 0);
  if (thr > 0) car.speed += T.accel * uk * thr * dt * Math.max(0.3, 1 - Math.abs(car.speed) / (T.max * uk));
  else if (thr < 0) {
    if (car.speed > 0.5) car.speed -= T.brake * dt;
    else car.speed += T.accel * 0.6 * thr * dt;
  }
  if (brakeIn) car.speed -= sign(car.speed) * T.brake * 1.05 * dt;
  if (thr === 0 && !brakeIn && Math.abs(car.speed) > 0.1) {
    car.speed -= sign(car.speed) * Math.min(Math.abs(car.speed), 3.2) * dt * 0.85;
  }
  const roll = 1 - dt * (0.03 + Math.abs(car.speed) * 0.0016);
  car.speed *= roll;
  if (Math.abs(car.speed) < 0.04) car.speed = 0;
  car.speed = clamp(car.speed, -11, T.max * (1 + 0.15 * (car.upg || 0)) * (car.burnt ? 0.4 : 1));
  const spN = clamp(Math.abs(car.speed) / 7, 0, 1);
  const dirSign = car.speed >= 0 ? 1 : -1;
  car.steerA = lerp(car.steerA, steerIn * 0.6, Math.min(1, dt * 8));
  if (Math.abs(car.speed) > 0.1) {
    const hg = 1 / (1 + Math.abs(car.speed) * 0.034);
    car.yaw += steerIn * T.steer * dt * spN * dirSign * hg * (brakeIn ? 1.7 : 1);
  }
  const dSpeed = (car.speed - prevSpeed) / Math.max(dt, 0.0001);
  const tPitch = clamp(-dSpeed * 0.004, -0.05, 0.05) + (brakeIn ? 0.03 : 0);
  const tRoll = clamp(-steerIn * spN * clamp(car.speed / 22, -1, 1) * 0.07, -0.07, 0.07);
  car.susPitch = lerp(car.susPitch, tPitch, Math.min(1, dt * 6));
  car.susRoll = lerp(car.susRoll, tRoll, Math.min(1, dt * 6));
  const f = yawFwd(car.yaw);
  const oldP = [car.pos[0], car.pos[2]];
  car.pos[0] += f[0] * car.speed * dt;
  car.pos[2] += f[2] * car.speed * dt;
  const hitR = T.wid / 2;
  const before = oldP;   // MUST be pre-move pos: capturing after the move made actual≈0 → false crash → speed*0.4/frame (cars capped ~8 km/h)
  collideCircle(car.pos, hitR, T.h);
  const nose = [car.pos[0] + f[0] * (T.len * 0.36), car.pos[1], car.pos[2] + f[2] * (T.len * 0.36)];
  const noseBefore = [nose[0], nose[1], nose[2]];
  collideCircle(nose, hitR * 0.75, T.h);
  if (nose[0] !== noseBefore[0] || nose[2] !== noseBefore[2]) {
    car.pos[0] += (nose[0] - noseBefore[0]);
    car.pos[2] += (nose[2] - noseBefore[2]);
  }
  const expected = Math.abs(car.speed) * dt;
  const actual = Math.hypot(car.pos[0] - before[0], car.pos[2] - before[1]);
  const pushed = expected > 0.04 && actual < expected * 0.55;
  if (pushed && Math.abs(car.speed) > 6) {
    damageCar(car, Math.abs(car.speed) * 0.8);
    if (car === P.inCar) { damagePlayer(Math.abs(car.speed) * 0.4, null); G.trauma = Math.min(1, G.trauma + 0.4); }
    car.speed *= -0.25;
    sfx('crash', Math.min(1, Math.abs(car.speed) / 25));
  } else if (pushed) {
    car.speed *= 0.4;
  }
  car.pos[1] = groundH(car.pos[0], car.pos[2]);
  car.wheelPhase += car.speed * dt * 2;
  car.bounce += dt * (2 + Math.abs(car.speed) * 0.4);
}
export function updateCarAI(car, dt) {
  const T = CARTYPES[car.style];
  if (car.chase && G.wanted > 0 && !car.burnt) {
    const dx = P.pos[0] - car.pos[0], dz = P.pos[2] - car.pos[2];
    const dist = Math.hypot(dx, dz);
    const wantYaw = Math.atan2(dx, dz);
    const dy = angDiff(car.yaw, wantYaw);
    const steer = clamp(dy * 1.6, -1, 1);
    let thr = 1;
    if (dist < 9) thr = 0;
    if (Math.abs(dy) > 1.6) thr = 0.4;
    const f = yawFwd(car.yaw);
    const probe = [car.pos[0] + f[0] * (4 + Math.abs(car.speed) * 0.35), 0, car.pos[2] + f[2] * (4 + Math.abs(car.speed) * 0.35)];
    let blocked = false;
    for (const o of cars) {
      if (o === car || o.removed) continue;
      if (dist2d(o.pos[0], o.pos[2], probe[0], probe[2]) < 2.6) { blocked = true; break; }
    }
    if (blocked) { thr = -0.6; car.speed *= (1 - dt * 2); }
    carDrive(car, dt, thr, steer, dist < 12);
    car.siren = G.wanted > 0;
    return;
  }
  if (!car.ai || car.parked || car.burnt) return;
  const ai = car.ai;
  const sigAxis = signalAxis();
  const noSignal = car.police || (T && T.emergency);   // emergency vehicles ignore signals
  let thr = 1, brake = false;
  const f = yawFwd(car.yaw);
  const ahead = ai.axis === 'x' ? car.pos[0] : car.pos[2];
  const roadHere = ai.axis === 'x' ? car.pos[2] : car.pos[0];
  const nextJ = ai.dir > 0
    ? (Math.floor(ahead / B) + 1) * B
    : (Math.ceil(ahead / B) - 1) * B;
  const distJ = Math.abs(nextJ - ahead);
  if (!noSignal && distJ < 14 && distJ > 1 && sigAxis !== ai.axis) {
    const stopDist = distJ - 9.5;
    if (stopDist > 0 && car.speed * car.speed / (2 * T.brake) > stopDist) brake = true;
    else if (stopDist <= 0.5 && car.speed > 1) brake = true;
  }
  const probeD = 4.5 + Math.abs(car.speed) * 0.5;
  const px = car.pos[0] + f[0] * probeD, pz = car.pos[2] + f[2] * probeD;
  let blocked = false;
  for (const o of cars) {
    if (o === car || o.removed) continue;
    const d = dist2d(o.pos[0], o.pos[2], px, pz);
    if (d < 3.4) {
      const rel = (o.pos[0] - car.pos[0]) * f[0] + (o.pos[2] - car.pos[2]) * f[2];
      if (rel > -1) { blocked = true; break; }
    }
  }
  if (!blocked) {
    for (const n of entities.npcs) {
      if (n.removed || n.state === 'dead') continue;
      const d = dist2d(n.pos[0], n.pos[2], px, pz);
      if (d < 2.6) {
        const rel = (n.pos[0] - car.pos[0]) * f[0] + (n.pos[2] - car.pos[2]) * f[2];
        if (rel > -1) { blocked = true; break; }
      }
    }
  }
  if (blocked) {
    if (car.speed > 0.5) thr = -0.5; else thr = 0;
    brake = true;
  } else if (brake) thr = 0;
  else {
    const target = ai.cruise * (!noSignal && distJ < 20 && sigAxis !== ai.axis ? 0.6 : 1);
    thr = car.speed < target ? 1 : 0;
    if (car.speed > target + 3) brake = true;
  }
  const laneTarget = roadLine(Math.round(roadHere / B)) + ai.lane;
  const lateralErr = ai.axis === 'x' ? (laneTarget - car.pos[2]) : (laneTarget - car.pos[0]);
  const wantYaw = ai.axis === 'x'
    ? (ai.dir > 0 ? PI / 2 : -PI / 2)
    : (ai.dir > 0 ? 0 : PI);
  const yawErr = angDiff(car.yaw, wantYaw) + (ai.axis === 'x' ? -lateralErr * 0.06 : lateralErr * 0.06);
  const steer = clamp(yawErr * 2.2, -1, 1);
  carDrive(car, dt, thr, steer, brake);

  if (distJ < 0.9 && !car._turnCd) {
    const cx = ai.axis === 'x' ? nextJ : roadLine(Math.round(car.pos[0] / B));
    const cz = ai.axis === 'x' ? roadLine(Math.round(car.pos[2] / B)) : nextJ;
    if (rnd() < 0.45) {
      const newAxis = ai.axis === 'x' ? 'z' : 'x';
      const newDir = rnd() < 0.5 ? 1 : -1;
      const newLane = newAxis === 'x' ? (newDir > 0 ? 3 : -3) : (newDir > 0 ? -3 : 3);
      if (newAxis === 'x') {
        car.pos[0] = cx + newDir * 6;
        car.pos[2] = roadLine(Math.round(cz / B)) + newLane;
        car.yaw = newDir > 0 ? PI / 2 : -PI / 2;
        ai.road = car.pos[2] - newLane;
      } else {
        car.pos[2] = cz + newDir * 6;
        car.pos[0] = roadLine(Math.round(cx / B)) + newLane;
        car.yaw = newDir > 0 ? 0 : PI;
        ai.road = car.pos[0] - newLane;
      }
      ai.axis = newAxis; ai.dir = newDir; ai.lane = newLane;
      car.speed *= 0.6;
      car._turnCd = 1.5;
    } else {
      car._turnCd = 0.8;
    }
  }
  if (car._turnCd > 0) car._turnCd -= dt;
}
export function updateCars(dt) {
  maintainTraffic();
  for (const car of cars) {
    if (car.removed) continue;
    if (car === P.inCar) {
      const thr = (KEYS.KeyW ? 1 : 0) - (KEYS.KeyS ? 1 : 0);
      const steer = (KEYS.KeyA ? 1 : 0) - (KEYS.KeyD ? 1 : 0);
      const brake = !!KEYS.Space;
      carDrive(car, dt, thr, steer, brake);
      if (car.hornT > 0) car.hornT -= dt;
      runOverCheck(car);
      continue;
    }
    if (car.parked && !car.ai) { car.pos[1] = groundH(car.pos[0], car.pos[2]); continue; }
    if (car.ai) updateCarAI(car, dt);
    runOverCheck(car);
    if (car.hp < 55 && !car.burnt) {
      car.smokeT -= dt;
      if (car.smokeT <= 0) {
        car.smokeT = car.hp < 20 ? 0.08 : 0.25;
        spawnParticle({
          p: [car.pos[0] + rnd(-1, 1), car.pos[1] + 1, car.pos[2] + rnd(-1, 1)],
          v: [rnd(-0.4, 0.4), rnd(1, 2.2), rnd(-0.4, 0.4)],
          life: rnd(0.7, 1.6), size: rnd(0.4, 0.9), grow: 1.4,
          col: car.hp < 25 ? [0.15, 0.15, 0.15] : [0.4, 0.4, 0.42],
          a: 0.7, grav: -1.2, tex: 'smoke', drag: 1.5
        });
      }
    }
    if (car.hp < 22 && !car.burnt) {
      car.fireT -= dt;
      if (car.fireT <= 0) {
        car.fireT = 0.05;
        spawnParticle({
          p: [car.pos[0] + rnd(-0.8, 0.8), car.pos[1] + 0.9, car.pos[2] + rnd(-1.5, 1.5)],
          v: [rnd(-0.3, 0.3), rnd(1.5, 3), rnd(-0.3, 0.3)],
          life: rnd(0.2, 0.5), size: rnd(0.3, 0.7), grow: 1,
          col: [1, 0.5, 0.1], grav: -2, add: true, tex: 'glow', drag: 2
        });
      }
    }
  }
  // car vs car separation
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (a.removed) continue;
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (b.removed) continue;
      const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2];
      const minD = (CARTYPES[a.style].len + CARTYPES[b.style].len) * 0.32;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 1e-4) {
        const d = Math.sqrt(d2);
        const push = (minD - d) / d * 0.5;
        const relSpeed = Math.abs(a.speed - b.speed);
        a.pos[0] -= dx * push; a.pos[2] -= dz * push;
        b.pos[0] += dx * push; b.pos[2] += dz * push;
        if (relSpeed > 7) {
          damageCar(a, relSpeed * 0.9); damageCar(b, relSpeed * 0.9);
          a.speed *= 0.4; b.speed *= 0.4;
          sfx('crash', Math.min(1, relSpeed / 25));
          if (a === P.inCar || b === P.inCar) { damagePlayer(relSpeed * 0.5, null); G.trauma = Math.min(1, G.trauma + 0.5); }
        } else { a.speed *= 0.85; b.speed *= 0.85; }
      }
    }
  }
}
export function runOverCheck(car) {
  if (Math.abs(car.speed) < 4.5 || car.burnt) return;
  const T = CARTYPES[car.style];
  for (const n of entities.npcs) {
    if (n.removed || n.state === 'dead') continue;
    const f = yawFwd(car.yaw);
    const d = dist2d(n.pos[0], n.pos[2], car.pos[0], car.pos[2]);
    if (d < T.len * 0.5 + 0.4) {
      const rel = (n.pos[0] - car.pos[0]) * f[0] + (n.pos[2] - car.pos[2]) * f[2];
      if (rel > -T.len * 0.3 && rel < T.len * 0.55 && Math.abs(car.speed) > 5) {
        damageNPC(n, Math.abs(car.speed) * 9, car.pos);
        spawnBlood(n.pos, [car.speed * f[0] * 0.3, 3, car.speed * f[2] * 0.3]);
        if (car === P.inCar) crimeCheck('runover');
        car.speed *= 0.93;
        sfx('melee', 0.8);
      }
    }
  }
}
/* per-frame visuals: visibility, LOD, part transforms, strobes, wheels */
export function updateCarVisuals(dt, camPos) {
  const range = Math.min(Math.max(110, G.drawDist + 40), 190);
  for (const car of cars) {
    const r = car.root;
    if (car.removed) { r.visible = false; continue; }
    const d = dist2d(car.pos[0], car.pos[2], camPos[0], camPos[2]);
    if (d > range) { r.visible = false; continue; }
    r.visible = true;
    const useLod = d > 68;
    if (useLod !== car._lodOn) {
      car._lodOn = useLod;
      for (const p of car.parts) if (p.node) p.node.visible = !useLod;
      if (!car.lod) {
        car.lod = new THREE.Mesh(lodGeo, r.userData.lodMat || car.paintMat);
        car.lod.castShadow = true;
        r.add(car.lod);
      }
      car.lod.visible = useLod;
    }
    r.position.set(car.pos[0], car.pos[1] + Math.sin(car.bounce) * 0.015 * (Math.abs(car.speed) > 1 ? 1 : 0), car.pos[2]);
    r.rotation.set(0, car.yaw, 0);
    const bodyBounce = Math.sin(car.bounce * 1.3) * 0.01 * clamp(Math.abs(car.speed) / 10, 0, 1);
    const t = G.clock;
    for (const p of car.parts) {
      if (p.wheel) {
        p.spinG.rotation.x = car.wheelPhase;
        p.steerG.rotation.y = p.front ? car.steerA * 0.7 : 0;
        continue;
      }
      if (useLod) continue;
      p.node.rotation.x = car.susPitch || 0;
      p.node.rotation.z = car.susRoll || 0;
      p.node.position.y = (p.baseY !== undefined ? p.baseY : (p.baseY = p.node.position.y)) + bodyBounce;
      if (p.flash && p.smat) {
        const on = car.siren && Math.sin(t * 9 + (p.flash > 0 ? 0 : PI)) > -0.1;
        p.smat.emissiveIntensity = on ? 2.4 : 0.12;
      }
    }
  }
}
