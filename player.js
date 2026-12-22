/* Player controller + third-person camera (mouse horizontal NOT inverted:
   camera-right = fwd×up = −X at yaw 0, so mouse-right must DECREASE yaw). */
import { G, P, CAM, KEYS, MOUSE, W, PI, clamp, lerp, rnd, angLerp, yawFwd } from '../core/state.js';
import { groundH, collideCircle, raycastWorld } from '../world/collision.js';
import { sfx } from '../core/audio.js';
import { exitCar } from '../entities/vehicle.js';
import { flashDamage, showWasted, toast } from './hud.js';
import { finishReload } from './combat.js';

export function camDirFrom(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
}
export function updateLook(dt) {
  const s = 0.0023 * G.mouseSens;
  if (G.locked || MOUSE.dragLook) {
    P.camYaw -= MOUSE.dx * s;                                  // horizontal: NOT inverted
    P.camPitch += (G.invertY ? MOUSE.dy : -MOUSE.dy) * s;      // vertical: natural (mouse up → look up)
  }
  MOUSE.dx = 0; MOUSE.dy = 0;
  const kr = 1.9 * dt;
  if (KEYS.ArrowLeft) P.camYaw += kr;
  if (KEYS.ArrowRight) P.camYaw -= kr;
  if (KEYS.ArrowUp) P.camPitch += kr;
  if (KEYS.ArrowDown) P.camPitch -= kr;
  P.camPitch = clamp(P.camPitch, -1.15, 1.0);
}

export function damagePlayer(dmg, srcPos) {
  if (G.dead) return;
  P.lastDamageT = G.time;
  if (P.armor > 0) {
    const absorbed = Math.min(P.armor, dmg * 0.65);
    P.armor -= absorbed; dmg -= absorbed;
  }
  P.hp -= dmg;
  G.trauma = Math.min(1, G.trauma + dmg / 60);
  flashDamage();
  if (P.hp <= 0) { P.hp = 0; killPlayer(); }
}
export function killPlayer() {
  if (G.dead) return;
  G.dead = true; G.deadT = 0; G.wastedShown = false;
  MOUSE.lmb = false;
  if (P.inCar) exitCar(true);
  sfx('boom', 0.5);
}
export function respawnPlayer() {
  G.dead = false; G.wastedShown = false;
  P.hp = 100; P.armor = Math.max(P.armor, 0);
  const h = W.hosp;
  P.pos = [h[0] + rnd(-3, 3), 0.15, h[2] - 3];
  P.vel = [0, 0, 0];
  G.money = Math.max(0, G.money - 200);
  G.wanted = 0; G.policeCd = 0;
  toast('You woke up at the hospital. -$200 medical bills');
}

export function updatePlayer(dt) {
  if (G.dead) {
    G.deadT += dt;
    P.yaw = angLerp(P.yaw, P.yaw + 0.4, dt * 0.2);
    if (G.deadT > 3.6 && !G.wastedShown) { G.wastedShown = true; showWasted(); }
    if (G.deadT > 6.2) respawnPlayer();
    return;
  }
  if (P.inCar) {
    if (P.fireCd > 0) P.fireCd -= dt;
    if (P.reloading > 0) { P.reloading -= dt; if (P.reloading <= 0) finishReload(); }
    return;
  }
  if (G.shopOpen) {
    P.vel[0] *= Math.max(0, 1 - dt * 9);
    P.vel[2] *= Math.max(0, 1 - dt * 9);
    P.speed = 0; P.moving = false;
    return;
  }

  const wasCrouch = P.crouch;
  P.crouch = !!KEYS.KeyC;
  if (P.crouch && !wasCrouch) P.walkPhase = 0;

  const cy = P.camYaw;
  const fwd = [Math.sin(cy), 0, Math.cos(cy)];
  const rgt = [-Math.cos(cy), 0, Math.sin(cy)];   // camera-relative RIGHT (= fwd×up)
  const ix = (KEYS.KeyW ? 1 : 0) - (KEYS.KeyS ? 1 : 0);
  const iz = (KEYS.KeyD ? 1 : 0) - (KEYS.KeyA ? 1 : 0);
  let dx = fwd[0] * ix + rgt[0] * iz;
  let dz = fwd[2] * ix + rgt[2] * iz;
  const il = Math.hypot(dx, dz);
  if (il > 0.01) { dx /= il; dz /= il; } else { dx = 0; dz = 0; }

  const wantSprint = KEYS.ShiftLeft || KEYS.ShiftRight;
  P.aim = MOUSE.rmb && !curWeaponSafe().melee;
  let maxSp = P.crouch ? 2.0 : (wantSprint && il > 0.01 && !P.aim ? 7.4 : (P.aim ? 3.2 : 4.4));

  const accel = P.onGround ? 15 : 3.6;
  P.vel[0] += (dx * maxSp - P.vel[0]) * Math.min(1, dt * accel);
  P.vel[2] += (dz * maxSp - P.vel[2]) * Math.min(1, dt * accel);
  if (il < 0.01 && P.onGround) {
    P.vel[0] *= Math.max(0, 1 - dt * 10);
    P.vel[2] *= Math.max(0, 1 - dt * 10);
  }
  if ((KEYS.Space) && P.onGround && !P.crouch) {
    P.vel[1] = 7.4; P.onGround = false;
    sfx('jump');
  }
  P.vel[1] -= 23 * dt;
  if (P.vel[1] < -40) P.vel[1] = -40;

  P.pos[0] += P.vel[0] * dt;
  P.pos[2] += P.vel[2] * dt;
  P.pos[1] += P.vel[1] * dt;

  const height = P.crouch ? 1.2 : 1.75;
  collideCircle(P.pos, 0.36, height);

  let gh = groundH(P.pos[0], P.pos[2]);
  for (const r of W.roofSpots) {
    if (P.pos[0] > r.x0 && P.pos[0] < r.x1 && P.pos[2] > r.z0 && P.pos[2] < r.z1 && P.pos[1] > r.y - 0.45) {
      if (r.y > gh) gh = r.y;
    }
  }
  // walkable stairs/ramps: ground height lerps along the run
  for (const rp of W.ramps) {
    const ax0 = Math.min(rp.x0, rp.x1), ax1 = Math.max(rp.x0, rp.x1);
    const az0 = Math.min(rp.z0, rp.z1), az1 = Math.max(rp.z0, rp.z1);
    if (P.pos[0] > ax0 && P.pos[0] < ax1 && P.pos[2] > az0 && P.pos[2] < az1) {
      let t;
      if (rp.axis === 'x') t = (P.pos[0] - rp.x0) / (rp.x1 - rp.x0);
      else t = (P.pos[2] - rp.z0) / (rp.z1 - rp.z0);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const y = rp.y0 + (rp.y1 - rp.y0) * t;
      if (y > gh) gh = y;
    }
  }
  if (P.pos[1] <= gh + 0.02 && P.vel[1] <= 0) {
    if (P.vel[1] < -12) sfx('land', 0.7);
    P.pos[1] = gh; P.vel[1] = 0; P.onGround = true;
  } else if (P.pos[1] > gh + 0.03) {
    P.onGround = false;
  } else { P.pos[1] = gh; P.vel[1] = 0; P.onGround = true; }

  // world bounds (soft: beach waterline blocks at x≈450)
  P.pos[0] = clamp(P.pos[0], -552, 449);
  P.pos[2] = clamp(P.pos[2], -552, 552);

  P.speed = Math.hypot(P.vel[0], P.vel[2]);
  P.moving = P.speed > 0.4;
  if (P.aim || P.fireCd > 0.001) P.yaw = angLerp(P.yaw, P.camYaw, Math.min(1, dt * 14));
  else if (P.moving) {
    const targetYaw = Math.atan2(P.vel[0], P.vel[2]);
    P.yaw = angLerp(P.yaw, targetYaw, Math.min(1, dt * 10));
  }

  const spdFactor = P.speed / (P.crouch ? 2.0 : 7.4);
  if (P.moving && P.onGround) P.walkPhase += dt * (4.2 + spdFactor * 7.5) * (P.crouch ? 0.7 : 1);
  else P.walkPhase += dt * 1.1;

  P.eyeCur = lerp(P.eyeCur, P.crouch ? 1.05 : 1.58, Math.min(1, dt * 10));

  if (P.moving && P.onGround) {
    const cyc = P.crouch ? 0.62 : (P.speed > 5 ? 0.42 : 0.55);
    const ph = (P.walkPhase * cyc) % (PI);
    const phPrev = ((P.walkPhase - dt * (4.2 + spdFactor * 7.5)) * cyc) % (PI);
    if (ph > PI * 0.9 && phPrev <= PI * 0.9) sfx('step', groundH(P.pos[0], P.pos[2]) > 0.05 ? 0.8 : 0.5);
  }

  if (P.fireCd > 0) P.fireCd -= dt;
  if (P.reloading > 0) {
    P.reloading -= dt;
    if (P.reloading <= 0) finishReload();
  }
  if (G.time - P.lastDamageT > 12 && P.hp < 100 && !G.dead) P.hp = Math.min(100, P.hp + dt * 1.6);
}
function curWeaponSafe() {
  return P.weapons[P.weaponOrder[P.wIdx]] || P.weapons.fists;
}

export function updateCamera(dt) {
  const eye = [P.pos[0], P.pos[1] + P.eyeCur, P.pos[2]];
  let dist = P.aim ? 2.1 : 4.3;
  let heightOff = P.aim ? 0.15 : 0.35;
  let shoulder = P.aim ? 0.55 : 0.0;
  let fovT = P.aim ? 58 : 74;
  let tgt = [eye[0], eye[1] + 0.1, eye[2]];

  if (P.inCar) {
    const car = P.inCar;
    const cf = yawFwd(car.yaw);
    const spdN = clamp(Math.abs(car.speed) / 28, 0, 1);
    dist = 6.5 + spdN * 3.5;
    heightOff = 1.6;
    shoulder = 0;
    fovT = 76 + spdN * 8;
    tgt = [car.pos[0] + cf[0] * 3, car.pos[1] + 1.4, car.pos[2] + cf[2] * 3];
    // ease view direction to the car heading (camera sits BEHIND: pos = tgt − dir·dist)
    if (MOUSE.dx === 0 && !P.aim) P.camYaw = angLerp(P.camYaw, car.yaw, Math.min(1, dt * (2.6 + spdN * 4.5)));
    P.camPitch = lerp(P.camPitch, -0.08, Math.min(1, dt * 3));
  }

  const dir = camDirFrom(P.camYaw, P.camPitch);
  const want = [
    tgt[0] - dir[0] * dist - Math.cos(P.camYaw) * shoulder,
    tgt[1] - dir[1] * dist + heightOff,
    tgt[2] - dir[2] * dist + Math.sin(P.camYaw) * shoulder
  ];
  // pull in on obstruction
  const seg = [want[0] - eye[0], want[1] - eye[1], want[2] - eye[2]];
  const segLen = Math.hypot(seg[0], seg[1], seg[2]);
  if (segLen > 0.01) {
    const sd = [seg[0] / segLen, seg[1] / segLen, seg[2] / segLen];
    const hit = raycastWorld(eye, sd, segLen);
    if (hit && hit.kind === 'world' && hit.box) {
      const t = Math.max(0.2, hit.t - 0.25);
      want[0] = eye[0] + sd[0] * t;
      want[1] = eye[1] + sd[1] * t;
      want[2] = eye[2] + sd[2] * t;
    }
  }
  const k = 1 - Math.exp(-dt * (P.inCar ? 6 : 14));
  CAM.pos[0] = lerp(CAM.pos[0], want[0], k);
  CAM.pos[1] = lerp(CAM.pos[1], want[1], k);
  CAM.pos[2] = lerp(CAM.pos[2], want[2], k);
  CAM.tgt = tgt;

  if (G.trauma > 0) {
    const s = G.trauma * G.trauma * 0.5;
    CAM.pos[0] += rnd(-s, s); CAM.pos[1] += rnd(-s, s); CAM.pos[2] += rnd(-s, s);
    G.trauma = Math.max(0, G.trauma - dt * 1.7);
  }

  const fl = Math.hypot(tgt[0] - CAM.pos[0], tgt[1] - CAM.pos[1], tgt[2] - CAM.pos[2]) || 1;
  CAM.fwd = [(tgt[0] - CAM.pos[0]) / fl, (tgt[1] - CAM.pos[1]) / fl, (tgt[2] - CAM.pos[2]) / fl];
  CAM.right = [-CAM.fwd[2], 0, CAM.fwd[0]];   // = fwd × up  (screen-right; −X at yaw 0)
  const rl = Math.hypot(CAM.right[0], CAM.right[2]) || 1;
  CAM.right[0] /= rl; CAM.right[2] /= rl;
  CAM.up = [CAM.right[1] * CAM.fwd[2] - CAM.right[2] * CAM.fwd[1],
  CAM.right[2] * CAM.fwd[0] - CAM.right[0] * CAM.fwd[2],
  CAM.right[0] * CAM.fwd[1] - CAM.right[1] * CAM.fwd[0]];
  CAM.fov = lerp(CAM.fov, fovT, Math.min(1, dt * 8));
}
