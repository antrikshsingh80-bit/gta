/* Game shell: key bindings, pause/settings, save/load, interactions, audio drivers. */
import { G, P, W, KEYS, entities, onKey, dist2d, clamp, lerp } from '../core/state.js';
import { enterCar, exitCar, nearestCar, CARTYPES } from '../entities/vehicle.js';
import { openShop, closeShop, shopIsOpen, tickShop, applyOutfit } from './shop.js';
import { setPauseHook, tryLock } from '../core/input.js';
import { toast, showHint, drawBigMap, hudEls } from './hud.js';
import { setMarker, updatePickups } from './pickups.js';
import { sfx, setCarEngine, updateSiren } from '../core/audio.js';
import { updateMissions, setupMission } from './missions.js';

const SAVE_KEY = 'crimecity_save_v1';
let bigMapOpen = false;

export function initGame() {
  const scb = document.getElementById('shopCloseBtn');
  if (scb) scb.onclick = () => closeShop();
  onKey(code => onKeyDown(code));

  // pause buttons + settings
  const $ = id => document.getElementById(id);
  $('btnResume').onclick = () => togglePause(false);
  $('btnRestart').onclick = () => location.reload();
  $('btnSave').onclick = () => { saveGame(); toast('Game saved'); };
  $('btnLoad').onclick = () => { if (loadGame()) toast('Game loaded'); else toast('No save found'); };
  $('setSens').oninput = e => { G.mouseSens = parseFloat(e.target.value); };
  $('setInvert').onchange = e => { G.invertY = e.target.checked; };
  $('setShadow').onchange = e => { G.shadowQ = parseInt(e.target.value); if (window.__applyShadow) window.__applyShadow(); };
  $('setDraw').onchange = e => { G.drawDist = parseInt(e.target.value); if (window.__applyDraw) window.__applyDraw(); };
  $('setCrowd').onchange = e => { G.crowd = parseFloat(e.target.value); };
  $('setBloom').onchange = e => { G.bloom = parseInt(e.target.value); if (window.__applyBloom) window.__applyBloom(); };
  $('btnLoad').onclick = () => { if (loadGame()) toast('Game loaded'); else toast('No save found'); };
  setPauseHook(() => togglePause(true));
}
export function togglePause(force) {
  if (!G.started || G.dead) return;
  const to = force !== undefined ? force : !G.paused;
  G.paused = to;
  document.getElementById('pause').classList.toggle('hidden', !to);
  document.getElementById('hud').classList.toggle('hidden', to);
  if (to) {
    // refresh stats
    document.getElementById('stMoney').textContent = '$' + Math.floor(G.money);
    document.getElementById('stKills').textContent = G.kills;
    document.getElementById('stCars').textContent = G.carsStolen;
    document.getElementById('stMissions').textContent = G.missionsDone + '/8';
    const h = Math.floor(G.time), m = Math.floor((G.time - h) * 60);
    document.getElementById('stTime').textContent = h + ':' + String(m).padStart(2, '0');
    if (document.pointerLockElement) document.exitPointerLock();
  } else {
    tryLock();
  }
}
function onKeyDown(code) {
  if (!G.started) return;
  if (code === 'Escape') { if (shopIsOpen()) { closeShop(); return; } togglePause(); return; }
  if (G.paused) return;
  if (G.shopOpen && code !== 'KeyE') return;
  if (code === 'KeyF') {
    if (P.inCar) exitCar(false);
    else {
      const car = nearestCar(P.pos, 3.4);
      if (car) enterCar(car);
    }
    return;
  }
  if (code === 'KeyM') {
    bigMapOpen = !bigMapOpen;
    document.getElementById('bigmap').classList.toggle('hidden', !bigMapOpen);
    if (bigMapOpen) drawBigMap();
    return;
  }
  if (code === 'KeyH' && P.inCar) { sfx('horn'); P.inCar.hornT = 0.5; return; }
  if (code === 'KeyT') { G.time = (G.time + 3) % 24; toast('Time skips forward…'); return; }
  if (code === 'KeyE') { if (shopIsOpen()) closeShop(); else interact(); return; }
  if (code.startsWith('Digit')) {
    const i = parseInt(code.slice(5)) - 1;
    if (i >= 0 && i < P.weaponOrder.length && P.weapons[P.weaponOrder[i]].owned) { P.wIdx = i; P.reloading = 0; P.fireLatch = false; sfx('blip', 0.6); }
  }
}
function insideRect(r, x, z) { return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; }
function interact() {
  // shops & elevators on foot
  if (!P.inCar) {
    for (const s of W.shops || []) {
      if (dist2d(P.pos[0], P.pos[2], s.x, s.z) < s.r) {
        if (s.type === 'concierge') { toast('The elevator is at the back of the lobby'); return; }
        openShop(s); return;
      }
    }
    for (const e of W.elevators || []) {
      if (dist2d(P.pos[0], P.pos[2], e.x, e.z) < e.r) {
        P.pos = [e.to[0], e.to[1], e.to[2]];
        P.vel = [0, 0, 0];
        sfx('cardoor');
        toast(e.to[1] > 10 ? 'Rooftop — enjoy the view' : 'Ground floor');
        return;
      }
    }
  } else {
    // garage services while parked inside the bay
    for (const g2 of W.garages || []) {
      if (insideRect(g2, P.inCar.pos[0], P.inCar.pos[2])) {
        openShop({ type: 'garage', label: 'LS Auto Repair — services' }, P.inCar);
        return;
      }
    }
  }
  // save at safehouse
  if (W.safe && dist2d(P.pos[0], P.pos[2], W.safe[0], W.safe[2]) < 5) {
    saveGame(); toast('Progress saved at the safehouse'); sfx('money'); return;
  }
  // repair / refuel at gas pumps while in car
  if (P.inCar) {
    for (const p of (W.pumps || [])) {
      if (dist2d(P.inCar.pos[0], P.inCar.pos[2], p.x, p.z) < 4.5) {
        if (G.money >= 50) {
          G.money -= 50;
          P.inCar.hp = 100;
          toast('Vehicle repaired — $50');
          sfx('money');
        } else toast('Not enough cash ($50)');
        return;
      }
    }
  }
}
/* contextual interaction prompt (shown in the hint bar) */
let promptT = 0, lastPrompt = '';
export function updateInteractPrompt(dt) {
  if (G.shopOpen) { tickShop(); return; }
  if (!G.started || G.paused || G.dead) { lastPrompt = ''; return; }
  promptT -= dt;
  let msg = '';
  if (!P.inCar) {
    for (const s of W.shops || []) {
      if (dist2d(P.pos[0], P.pos[2], s.x, s.z) < s.r) { msg = s.label; break; }
    }
    if (!msg) for (const e of W.elevators || []) {
      if (dist2d(P.pos[0], P.pos[2], e.x, e.z) < e.r) { msg = e.label; break; }
    }
    if (!msg && W.safe && dist2d(P.pos[0], P.pos[2], W.safe[0], W.safe[2]) < 5) msg = 'Press E — save your progress';
    if (!msg && W.hosp && dist2d(P.pos[0], P.pos[2], W.hosp[0], W.hosp[2]) < 4.5) msg = 'Hospital reception inside — press E to heal';
  } else {
    for (const g2 of W.garages || []) {
      if (insideRect(g2, P.inCar.pos[0], P.inCar.pos[2])) { msg = 'Press E — garage services (repair / paint / tune)'; break; }
    }
    if (!msg) for (const p of (W.pumps || [])) {
      if (dist2d(P.inCar.pos[0], P.inCar.pos[2], p.x, p.z) < 4.5) { msg = 'Press E — refuel & repair ($50)'; break; }
    }
  }
  if (msg && (msg !== lastPrompt || promptT <= 0)) { showHint(msg); lastPrompt = msg; promptT = 2.4; }
  if (!msg) lastPrompt = '';
}

/* ambient audio drivers */
export function updateAudioDrivers(dt) {
  const car = P.inCar;
  if (car) {
    const T = CARTYPES[car.style];
    const rpm = clamp(Math.abs(car.speed) / T.max, 0, 1) + (KEYS.KeyW ? 0.25 : 0);
    setCarEngine(rpm, true, car.style);
  } else setCarEngine(0, false, 0);
  let nearest = 999;
  for (const c of entities.cars) {
    if (c.police && c.siren && !c.removed && !c.burnt) {
      nearest = Math.min(nearest, dist2d(c.pos[0], c.pos[2], P.pos[0], P.pos[2]));
    }
  }
  updateSiren(G.wanted > 0 ? nearest : 999, dt);
}
/* ---------------- save / load ---------------- */
export function saveGame() {
  const data = {
    money: G.money, kills: G.kills, carsStolen: G.carsStolen, missionsDone: G.missionsDone,
    time: G.time, wanted: G.wanted,
    pos: P.pos.slice(), yaw: P.yaw, camYaw: P.camYaw, hp: P.hp, armor: P.armor,
    wIdx: P.wIdx, grenades: P.grenades,
    weapons: Object.fromEntries(Object.entries(P.weapons).map(([k, w]) => [k, { ammo: w.ammo, clip: w.clip, owned: !!w.owned }])),
    outfit: P.outfit | 0,
    evidenceTaken: !!G.evidenceTaken,
    missionIdx: G.mission ? G.mission.idx : 0
  };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) { }
  return true;
}
export function loadGame() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { }
  if (!raw) return false;
  let d;
  try { d = JSON.parse(raw); } catch (e) { return false; }
  G.money = d.money || 0; G.kills = d.kills || 0; G.carsStolen = d.carsStolen || 0;
  G.missionsDone = d.missionsDone || 0; G.time = d.time || 10; G.wanted = d.wanted || 0;
  if (d.pos) P.pos = d.pos.slice();
  P.yaw = d.yaw || 0; P.camYaw = d.camYaw || 0; P.hp = d.hp || 100; P.armor = d.armor || 0;
  P.wIdx = d.wIdx || 1; P.grenades = d.grenades !== undefined ? d.grenades : 3;
  if (d.weapons) for (const [k, v] of Object.entries(d.weapons)) {
    if (P.weapons[k]) {
      P.weapons[k].ammo = v.ammo;
      if (v.clip !== undefined) P.weapons[k].clip = v.clip;
      if (v.owned !== undefined) P.weapons[k].owned = v.owned;
    }
  }
  G.evidenceTaken = !!d.evidenceTaken;
  applyOutfit(d.outfit || 0);
  if (G.mission && d.missionIdx !== undefined) {
    G.mission.idx = d.missionIdx;
    G.mission.tDelay = 0.3;
  }
  return true;
}
export function isBigMapOpen() { return bigMapOpen; }
export function refreshBigMap() { if (bigMapOpen) drawBigMap(); }
