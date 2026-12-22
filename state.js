/* Shared constants + mutable game state (single source of truth) */
export const CFG = {
  block: 64, roadHalf: 8, gridK: 6, sidewalk: 4,
  worldHalf: 6 * 64,            // 384 — city grid extent
  beachX: 400,                  // east of the grid: sand + ocean
  hillX: -400,                  // west of the grid: hills
  shadowSizes: [0, 1024, 2048],
  pi: Math.PI
};
export const PI = Math.PI, TAU = PI * 2;

/* ---------------- math ---------------- */
export const clamp = (x, a, b) => x < a ? a : (x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const sign = x => x < 0 ? -1 : 1;
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export function angLerp(a, b, t) { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return a + d * t; }
export function angDiff(a, b) { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

/* yaw convention: yaw 0 -> +Z, yaw+ turns toward +X */
export const yawFwd = y => [Math.sin(y), 0, Math.cos(y)];
export const yawRight = y => [Math.cos(y), 0, -Math.sin(y)];

/* ---------------- global state ---------------- */
export const G = {
  started: false, paused: false, locked: false, dead: false, deadT: 0, wastedShown: false,
  time: 10.5, daySpeed: 24 / 600,
  money: 0, kills: 0, carsStolen: 0, missionsDone: 0,
  wanted: 0, lastCrimeT: -99, policeCd: 0,
  trauma: 0, interior: false,
  fps: 60, frame: 0, clock: 0,
  hintT: 0, subT: 0, titleT: 0,
  mouseSens: 1, invertY: false, interior: false, shopOpen: false, evidenceTaken: false, shadowQ: 1, drawDist: 300, crowd: 1, bloom: 1,
  softGL: false, headshots: 0
};
export const KEYS = Object.create(null);
export const MOUSE = { dx: 0, dy: 0, lmb: false, rmb: false, wheel: 0, dragLook: false };
export const keyDownFns = [];
export const onKey = fn => keyDownFns.push(fn);

/* player */
export const P = {
  pos: [20, 0.15, 14], vel: [0, 0, 0],
  camYaw: PI, camPitch: -0.12, yaw: PI,
  hp: 100, armor: 0, onGround: true, crouch: false,
  eyeCur: 1.58, walkPhase: 0, speed: 0, aim: false, moving: false,
  fireCd: 0, reloading: 0, wIdx: 1, grenades: 3, recoil: 0,
  inCar: null, lastDamageT: -99, fireLatch: false,
  weapons: {
    fists:    { name: 'FISTS',    owned: true, ammo: -1,  mag: -1,  dmg: 12, rate: 0.35, range: 1.6,  auto: false, melee: true },
    pistol:   { name: 'PISTOL',   owned: true, ammo: 60,  mag: 12,  clip: 12, dmg: 26, rate: 0.22, range: 90,  auto: false, spread: 0.012 },
    smg:      { name: 'SMG',      owned: false, ammo: 180, mag: 30,  clip: 30, dmg: 16, rate: 0.085, range: 70, auto: true,  spread: 0.03 },
    shotgun:  { name: 'SHOTGUN',  owned: false, ammo: 40,  mag: 8,   clip: 8,  dmg: 15, rate: 0.85, range: 34,  auto: false, spread: 0.085, pellets: 8 },
    rifle:    { name: 'RIFLE',    owned: false, ammo: 150, mag: 24,  clip: 24, dmg: 38, rate: 0.14, range: 140, auto: true,  spread: 0.016 },
    rocket:   { name: 'LAUNCHER', owned: false, ammo: 6,   mag: 1,   clip: 1,  dmg: 0,  rate: 1.4,  range: 200, auto: false, rocket: true }
  },
  weaponOrder: ['fists', 'pistol', 'smg', 'shotgun', 'rifle', 'rocket'],
  outfit: 0
};
export function curWeapon() { return P.weapons[P.weaponOrder[P.wIdx]]; }

/* camera */
export const CAM = {
  pos: [0, 3, -6], fwd: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0],
  fov: 72, tgt: [0, 1.5, 0]
};

/* world registries */
export const W = {
  colliders: [], hash: new Map(),
  lamps: [], lights: [], interiors: [], shops: [], elevators: [], garages: [], roofSpots: [], ramps: [], buildings: [], trees: [], pedSpots: [], carSpots: [],
  spawn: [20, 0.15, 20], safe: [0, 0, 0], hosp: [0, 0, 0], police: [0, 0, 0],
  safehouse: null, pumps: [], parkBlocks: [],
  mapCanvas: null, mapScale: 1, mapHalf: 400
};
export const entities = { npcs: [], cars: [], pickups: [], projectiles: [], delayed: [] };
export const fx = { parts: [], tracers: [], flashes: [], pools: [], decals: [] };

/* district specials — identical coordinates to the original game so every
   mission position, pickup and blip keeps working */
export const SPECIALS = { '-2,2': 'park', '1,0': 'safe', '-3,-1': 'hospital', '2,-2': 'police', '3,1': 'gas' };
