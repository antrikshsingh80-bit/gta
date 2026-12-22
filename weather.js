/* =========================================================================
   WEATHER — clear / cloudy / rain / storm with smooth transitions,
   rain streak particles, lightning flashes, weather-driven audio.
   ========================================================================= */
import * as THREE from 'three';
import { G, clamp, rnd } from './state.js';
import { sfx, setRain, setAmbience } from './audio.js';

export const WTH = {
  rain: 0,          // current effective rain 0..1
  target: 0,        // where we're heading
  cloud: 0,         // extra cloudiness (present even without rain)
  timer: 70,        // seconds until next weather decision
  nextFlash: Infinity,
  kind: 'CLEAR',
  lightning: 0
};

const KINDS = [
  { k: 'CLEAR',  rain: 0,    cloud: 0,    dur: [100, 220] },
  { k: 'CLOUDY', rain: 0,    cloud: 0.55, dur: [80, 160] },
  { k: 'DRIZZLE', rain: 0.35, cloud: 0.7, dur: [70, 140] },
  { k: 'RAIN',   rain: 0.8,  cloud: 0.9,  dur: [80, 170] },
  { k: 'STORM',  rain: 1,    cloud: 1,    dur: [60, 130] }
];

export function initWeather() {
  WTH.rain = 0; WTH.target = 0; WTH.cloud = 0;
  WTH.timer = rnd(50, 90); WTH.kind = 'CLEAR';
}

export function forceWeather(kind) {
  const w = KINDS.find(x => x.k === kind) || KINDS[0];
  WTH.kind = w.k; WTH.target = w.rain; WTH.cloud = w.cloud;
  WTH.rain = w.rain;                       // instant (cheats/tests); natural transitions stay gradual
  WTH.timer = rnd(w.dur[0], w.dur[1]);
  WTH.nextFlash = w.k === 'STORM' ? rnd(0.2, 0.7) : Infinity;
}

function pickNext() {
  // weighted: nice weather more likely, storms rarer
  const roll = Math.random();
  let w;
  if (roll < 0.38) w = KINDS[0];
  else if (roll < 0.62) w = KINDS[1];
  else if (roll < 0.78) w = KINDS[2];
  else if (roll < 0.93) w = KINDS[3];
  else w = KINDS[4];
  WTH.kind = w.k;
  WTH.target = w.rain;
  WTH.cloud = w.cloud;
  WTH.timer = rnd(w.dur[0], w.dur[1]);
  WTH.nextFlash = w.k === 'STORM' ? rnd(1.5, 5) : Infinity;
  if (w.rain > 0.3) sfx('rainstart', 0.7);
}

/* called once per frame from the main loop */
export function updateWeather(dt, sky) {
  if (!WTH.__init) { WTH.__init = 1; initWeather(); }
  WTH.timer -= dt;
  if (WTH.timer <= 0) pickNext();

  // ease rain toward target (~10 s transitions)
  const rate = dt * 0.1;
  WTH.rain += clamp(WTH.target - WTH.rain, -rate, rate);

  // effective rain seen by the sky = rain + a little from cloud for gloom
  const gloom = Math.max(WTH.rain, WTH.cloud * 0.45);
  sky.rain = gloom;

  // lightning during storms (first strike arrives soon after the storm starts)
  if (WTH.kind === 'STORM' && WTH.rain > 0.75) {
    WTH.nextFlash -= dt;
    if (WTH.nextFlash <= 0) {
      sky.flash = 1;
      WTH.lightning = 1;
      WTH.nextFlash = rnd(3, 9);
      sfx('thunder', rnd(0.6, 1));
    }
  }
  if (WTH.lightning > 0) WTH.lightning = Math.max(0, WTH.lightning - dt * 2);

  setRain(WTH.rain);
  setAmbience(G.interior ? 0.2 : (1 - WTH.rain * 0.4));

  updateRainFX(dt, sky);
}

/* ---------------- rain streak particles ---------------- */
let rainGeo = null, rainLine = null, rainN = 0;
const RAIN_R = 34, RAIN_H = 26, FALL = 26;

export function initRain(scene) {
  const soft = G.__soft;
  rainN = soft ? 500 : 1500;
  const pos = new Float32Array(rainN * 6);
  const seed = new Float32Array(rainN * 3);
  for (let i = 0; i < rainN; i++) {
    seed[i * 3] = rnd(-RAIN_R, RAIN_R);
    seed[i * 3 + 1] = rnd(0, RAIN_H);
    seed[i * 3 + 2] = rnd(-RAIN_R, RAIN_R);
  }
  rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rainGeo.userData.seed = seed;
  const mat = new THREE.LineBasicMaterial({
    color: 0xa8c2dd, transparent: true, opacity: 0,
    depthWrite: false, fog: false
  });
  rainLine = new THREE.LineSegments(rainGeo, mat);
  rainLine.frustumCulled = false;
  rainLine.renderOrder = 900;
  rainLine.visible = false;
  scene.add(rainLine);
}

function updateRainFX(dt, sky) {
  if (!rainLine) return;
  const on = sky.rain > 0.03 && !G.interior && G.started;
  rainLine.visible = on;
  if (!on) { rainLine.material.opacity = 0; return; }
  rainLine.material.opacity = clamp(sky.rain * 0.55, 0, 0.6);

  const cam = sky.__camPos || [0, 0, 0];
  const cx = cam[0], cy = cam[1], cz = cam[2];
  const seed = rainGeo.userData.seed;
  const p = rainGeo.attributes.position.array;
  const wind = 4.5 + sky.rain * 4;
  const len = 0.55 + sky.rain * 0.5;
  const t = G.clock;
  for (let i = 0; i < rainN; i++) {
    let x = seed[i * 3], y = seed[i * 3 + 1], z = seed[i * 3 + 2];
    // fall + wind drift, wrap inside the box that follows the camera
    y = ((y - t * FALL) % RAIN_H + RAIN_H) % RAIN_H;
    x = ((x + t * wind) % (RAIN_R * 2) + RAIN_R * 2) % (RAIN_R * 2) - RAIN_R;
    const wx = cx + x, wy = (cy - RAIN_H * 0.25) + y, wz = cz + z;
    const j = i * 6;
    p[j] = wx; p[j + 1] = wy; p[j + 2] = wz;
    p[j + 3] = wx - wind * 0.03; p[j + 4] = wy + len; p[j + 5] = wz;
  }
  rainGeo.attributes.position.needsUpdate = true;
}

/* let weather know where the camera is (called from main loop) */
export function setRainCam(camPos) {
  if (skyRef) skyRef.__camPos = camPos;
}
let skyRef = null;
export function bindWeatherSky(sky) { skyRef = sky; }
