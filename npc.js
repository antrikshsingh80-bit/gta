/* =========================================================================
   PEDS + COPS — pooled procedural humans with walk/flee/combat AI.
   ========================================================================= */
import * as THREE from 'three';
import { G, P, W, entities, PI, TAU, rnd, rndInt, pick, clamp, dist2d, angDiff, yawFwd } from '../core/state.js';
import { groundH, collideCircle, nearbyCols } from '../world/collision.js';
import { buildHuman, poseHuman, attachHumanWeapons, setHumanWeapon } from './human.js';
import { sfx } from '../core/audio.js';
import { crimeCheck } from '../systems/combat.js';
import { damagePlayer } from '../systems/player.js';

const npcs = entities.npcs;
const _rq = new THREE.Quaternion();
const lerp = (a, b, t) => a + (b - a) * t;
const MAX_ALIVE = 90;

/* pick a walkable spawn point in a ring around the player */
function pickSpawnPoint(tries = 12) {
  for (let i = 0; i < tries; i++) {
    const a = rnd(TAU), r = rnd(55, 130);
    let x = P.pos[0] + Math.cos(a) * r, z = P.pos[2] + Math.sin(a) * r;
    if (Math.abs(x) > 545 || Math.abs(z) > 545) continue;
    const y = groundH(x, z);
    if (y < -0.05 || y > 2.5) continue;
    // must be near a road/sidewalk (not inside a building block interior far from edge)
    const fx = ((x % 64) + 64) % 64, fz = ((z % 64) + 64) % 64;
    const nearEdge = fx < 14 || fx > 50 || fz < 14 || fz > 50;
    const inCity = Math.abs(x) <= 384 && Math.abs(z) <= 384;
    if (inCity && !nearEdge) continue;
    // no collider overlap
    let blocked = false;
    for (const b of nearbyCols(x, z, 0.6)) {
      if (b.max[1] > 0.4 && x > b.min[0] - 0.4 && x < b.max[0] + 0.4 && z > b.min[2] - 0.4 && z < b.max[2] + 0.4) { blocked = true; break; }
    }
    if (blocked) continue;
    return [x, y, z];
  }
  return null;
}
function pickWalkTarget(n) {
  // nearby sidewalk-ish destination
  for (let i = 0; i < 8; i++) {
    const a = rnd(TAU), r = rnd(8, 40);
    const x = n.pos[0] + Math.cos(a) * r, z = n.pos[2] + Math.sin(a) * r;
    if (Math.abs(x) > 545 || Math.abs(z) > 545) continue;
    const y = groundH(x, z);
    if (y < -0.05 || y > 2.5) continue;
    const fx = ((x % 64) + 64) % 64, fz = ((z % 64) + 64) % 64;
    const inCity = Math.abs(x) <= 384 && Math.abs(z) <= 384;
    if (inCity && !(fx < 15 || fx > 49 || fz < 15 || fz > 49)) continue;
    let blocked = false;
    for (const b of nearbyCols(x, z, 0.5)) {
      if (b.max[1] > 0.4 && x > b.min[0] - 0.5 && x < b.max[0] + 0.5 && z > b.min[2] - 0.5 && z < b.max[2] + 0.5) { blocked = true; break; }
    }
    if (blocked) continue;
    return [x, y, z];
  }
  return null;
}

export function spawnNPC(pos, opts = {}) {
  const root = buildHuman({
    fem: opts.fem !== undefined ? opts.fem : rnd() < 0.45,
    shirt: opts.shirt !== undefined ? opts.shirt : (opts.cop ? 0x22304a : undefined)
  });
  root.position.set(pos[0], pos[1] !== undefined ? pos[1] : groundH(pos[0], pos[2]), pos[2]);
  window.__scene && window.__scene.add(root);
  const n = {
    pos: [pos[0], 0, pos[2]], yaw: opts.yaw !== undefined ? opts.yaw : rnd(TAU), root,
    hp: opts.hp || (opts.cop ? 130 : 100),
    state: 'idle', target: null, waitT: rnd(0, 2),
    walkPhase: 0, speed: 0, removed: false,
    alertT: 0, fleeFrom: null, deadT: 0, cop: !!opts.cop,
    fireCd: rnd(0.1, 1), vel: [0, 0, 0], flashT: 0, aim: 0,
    gang: !!opts.gang, hostile: !!opts.hostile, aggro: !!opts.aggro,
    weapon: opts.weapon || 'pistol', isBoss: !!opts.boss
  };
  root.rotation.y = n.yaw;
  if (n.cop || n.hostile || n.gang || n.isBoss) {
    const wk = n.weapon === 'rifle' || n.isBoss ? 'rifle' : 'pistol';
    attachHumanWeapons(root, [wk, 'rifle', 'pistol']);
    setHumanWeapon(root, wk);
  }
  npcs.push(n);
  return n;
}
export function attachNPCHumanScene(scene) { window.__scene = scene; }

function despawn(n) {
  n.removed = true;
  n.root.parent && n.root.parent.remove(n.root);
}

export function maintainNPCs() {
  const want = Math.round((G.pedTarget || MAX_ALIVE) * G.crowd);
  let alive = 0;
  for (const n of npcs) {
    if (n.removed) continue;
    alive++;
    const d = dist2d(n.pos[0], n.pos[2], P.pos[0], P.pos[2]);
    if (d > 200 && n.state !== 'dead' && !n.cop) { despawn(n); alive--; }
    else if (d > 260 && n.cop && G.wanted === 0) { despawn(n); alive--; }
  }
  // cops when wanted
  if (G.wanted > 0) {
    let cops = 0;
    for (const n of npcs) if (!n.removed && n.cop && n.state !== 'dead') cops++;
    const wantCops = Math.min(6, 1 + G.wanted);
    if (cops < wantCops && G.frame % 50 === 0) {
      const p = pickSpawnPoint();
      if (p) { const c = spawnNPC(p, { cop: true }); c.state = 'chase'; }
    }
  }
  // regular peds — gentle trickle on software renderers, burst fill on GPUs
  const fast = (G.pedFast || 1) > 1;
  if (alive < want && G.frame % (fast ? 4 : 8) === 0) {
    const burst = fast ? Math.min(3, want - alive) : 1;
    for (let b = 0; b < burst; b++) {
      const p = pickSpawnPoint(fast ? 24 : 12);
      if (p) {
        const n = spawnNPC(p, {});
        n.state = 'walk';
        n.target = pickWalkTarget(n);
        alive++;
      }
    }
  }
  if (G.frame % 300 === 0) {
    for (let i = npcs.length - 1; i >= 0; i--) if (npcs[i].removed) npcs.splice(i, 1);
  }
}

export function initialPeds(count) {
  let spawned = 0, tries = 0;
  while (spawned < count && tries < count * 14) {
    tries++;
    const p = pickSpawnPoint();
    if (!p) continue;
    const n = spawnNPC(p, {});
    n.state = 'walk';
    n.target = pickWalkTarget(n);
    spawned++;
  }
  return spawned;
}

export function alertNPCs(pos, radius) {
  for (const n of npcs) {
    if (n.removed || n.state === 'dead') continue;
    const d = dist2d(n.pos[0], n.pos[2], pos[0], pos[2]);
    if (d < radius) {
      n.state = 'flee';
      n.fleeFrom = pos.slice();
      n.alertT = rnd(7, 14);
    }
  }
}

export function updateNPCs(dt) {
  const playerDead = G.dead;
  for (const n of npcs) {
    if (n.removed) continue;
    const d = dist2d(n.pos[0], n.pos[2], P.pos[0], P.pos[2]);
    const visible = d < 130;

    if (n.state === 'dead') {
      n.deadT += dt;
      if (visible) {
        const r = n.rag;
        const flying = r && r.t < 1.7;
        poseHuman(n.root, { dead: 1, t: G.clock });   // splayed limbs + ease toward prone
        if (flying) {
          // --- simple ragdoll physics: fly, bounce, tumble ---
          r.t += dt;
          r.v[1] -= 21 * dt;
          n.pos[0] += r.v[0] * dt;
          n.pos[1] += r.v[1] * dt;
          n.pos[2] += r.v[2] * dt;
          const floor = groundH(n.pos[0], n.pos[2]) + 0.14;
          let grounded = false;
          if (n.pos[1] <= floor) {
            n.pos[1] = floor;
            grounded = true;
            if (r.v[1] < -1.6) r.v[1] *= -0.3;            // bounce
            else {
              r.v[1] = 0;
              r.v[0] *= Math.max(0, 1 - 6 * dt);          // ground friction
              r.v[2] *= Math.max(0, 1 - 6 * dt);
              r.spin *= Math.max(0, 1 - 5 * dt);
            }
          } else {
            r.spin *= Math.max(0, 1 - 0.7 * dt);
          }
          if (Math.abs(r.spin) > 0.6) {
            _rq.setFromAxisAngle(r.axis, r.spin * dt);
            n.root.quaternion.multiply(_rq);
          }
          if (grounded && Math.abs(r.spin) < 0.7 && Math.hypot(r.v[0], r.v[2]) < 0.4) r.t = 1.7;
          n.root.position.set(n.pos[0], n.pos[1], n.pos[2]);
        } else {
          // --- settled: clean up any leftover tumble, lie flat facing death dir ---
          if (r) {
            const e = n.root.rotation;
            e.z = lerp(e.z, 0, 0.1);
          }
          n.root.position.set(n.pos[0], n.pos[1] + 0.14, n.pos[2]);
          n.root.rotation.y = n.yaw;
        }
      }
      if (n.deadT > 14) despawn(n);
      continue;
    }
    if (!visible && d > 150) continue;   // far: skip AI (cheap)

    // --- state machine ---
    let moveSpeed = 0;
    const wantsFight = (n.cop && G.wanted > 0) || (n.hostile && n.aggro);
    if (wantsFight && !playerDead) n.state = 'chase';
    else if (!wantsFight && n.state === 'chase' && n.cop) n.state = 'walk';
    if (n.state === 'chase') {
      const dx = P.pos[0] - n.pos[0], dz = P.pos[2] - n.pos[2];
      const dist = Math.hypot(dx, dz);
      n.yaw += clamp(angDiff(n.yaw, Math.atan2(dx, dz)), -6 * dt, 6 * dt);
      n.aim = 1;
      if (dist > 9) moveSpeed = 4.6;
      else n.aim = 1;
      // shoot
      n.fireCd -= dt;
      if (dist < 32 && n.fireCd <= 0 && !playerDead) {
        n.fireCd = rnd(0.7, 1.6);
        // face player, muzzle flash + damage chance
        const hitChance = clamp(0.75 - dist * 0.015, 0.15, 0.7);
        if (Math.random() < hitChance) damagePlayer(n.weapon === 'rifle' ? rnd(12, 20) : rnd(6, 13), n.pos);
        sfx('shot', 0.5);
        n.flashT = 0.06;
      }
      if (G.wanted === 0) n.state = 'walk';
    } else if (n.state === 'flee') {
      n.alertT -= dt;
      const fx = n.pos[0] - (n.fleeFrom ? n.fleeFrom[0] : P.pos[0]);
      const fz = n.pos[2] - (n.fleeFrom ? n.fleeFrom[2] : P.pos[2]);
      const fl = Math.hypot(fx, fz) || 1;
      const tx = n.pos[0] + fx / fl * 12, tz = n.pos[2] + fz / fl * 12;
      moveToward(n, tx, tz, dt, 5.6);
      moveSpeed = 5.6;
      if (n.alertT <= 0) { n.state = 'walk'; n.target = pickWalkTarget(n); }
    } else if (n.state === 'walk') {
      if (!n.target || n.waitT > 0) {
        n.waitT -= dt;
        if (n.waitT <= 0) n.target = pickWalkTarget(n);
        moveSpeed = 0;
      } else {
        const reached = moveToward(n, n.target[0], n.target[2], dt, 1.7);
        moveSpeed = reached ? 0 : 1.7;
        if (reached) { n.target = null; n.waitT = rnd(0.5, 3); }
      }
      // player sprinting into them → startled
      if (d < 2.2 && P.speed > 5 && !playerDead) { n.state = 'flee'; n.fleeFrom = P.pos.slice(); n.alertT = rnd(4, 8); }
    } else {
      moveSpeed = 0;
      n.waitT -= dt;
      if (n.waitT <= 0) { n.state = 'walk'; n.target = pickWalkTarget(n); }
    }

    // physics: velocity + collision
    n.pos[1] = groundH(n.pos[0], n.pos[2]);
    collideCircle(n.pos, 0.32, 1.7);

    // animation
    n.speed = lerpSpeed(n.speed, moveSpeed, dt);
    n.walkPhase += n.speed * dt * 1.9;
    if (visible) {
      const phase = clamp(n.speed / 4.5, 0, 1);
      poseHuman(n.root, {
        phase, speed: n.speed, t: n.walkPhase,
        aim: n.cop ? n.aim : (n.state === 'flee' ? 0.4 : 0),
        crouch: 0, air: 0
      });
      n.root.position.set(n.pos[0], n.pos[1], n.pos[2]);
      n.root.rotation.y = n.yaw;
      n.root.visible = true;
    } else {
      n.root.visible = false;
    }
  }
}
function lerpSpeed(a, b, dt) { return a + (b - a) * Math.min(1, dt * 8); }
function moveToward(n, tx, tz, dt, spd) {
  const dx = tx - n.pos[0], dz = tz - n.pos[2];
  const d = Math.hypot(dx, dz);
  if (d < 0.7) return true;
  const want = Math.atan2(dx, dz);
  n.yaw += clamp(angDiff(n.yaw, want), -5 * dt, 5 * dt);
  const f = yawFwd(n.yaw);
  n.pos[0] += f[0] * spd * dt;
  n.pos[2] += f[2] * spd * dt;
  return false;
}
export function killNPC(n, srcPos) {
  if (n.state === 'dead') return;
  n.state = 'dead';
  n.deadT = 0;
  n.hp = 0;
  let ang = rnd(TAU);
  if (srcPos) {
    const dx = n.pos[0] - srcPos[0], dz = n.pos[2] - srcPos[2];
    const d = Math.hypot(dx, dz) || 1;
    n.yaw = Math.atan2(dx, dz);
    ang = n.yaw;
    n.pos[0] += dx / d * 0.5;
    n.pos[2] += dz / d * 0.5;
  }
  // ragdoll impulse: body flies, tumbles, bounces and settles
  const pow = rnd(2.4, 5.2);
  n.rag = {
    v: [Math.sin(ang) * pow, rnd(1.8, 4.4), Math.cos(ang) * pow],
    axis: new THREE.Vector3(rnd(-1, 1), rnd(-0.4, 0.4), rnd(-1, 1)).normalize(),
    spin: rnd(5, 13) * (Math.random() < 0.5 ? -1 : 1),
    t: 0
  };
  sfx('peddie');
  G.kills++;
  crimeCheck('kill');
  // loot
  if (Math.random() < 0.55) {
    import('../systems/pickups.js').then(m => m.spawnPickup('money', [n.pos[0], n.pos[1] + 0.4, n.pos[2]], rndInt(20, 90)));
  }
}
export function damageNPC(n, dmg, srcPos) {
  if (n.state === 'dead' || n.removed) return;
  n.hp -= dmg;
  if (n.hp <= 0) { killNPC(n, srcPos); return; }
  // react: flee (cops chase)
  if (!n.cop) {
    n.state = 'flee';
    n.fleeFrom = srcPos || P.pos.slice();
    n.alertT = rnd(6, 12);
  }
  alertNPCs(n.pos, 16);
}
export { npcs };
