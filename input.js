/* Input: pointer-lock mouse look (drag fallback), keyboard, wheel.
   Convention: mouse right -> camera yaws right; mouse up -> looks up.
   camPitch>0 looks up (dir.y = sin(pitch)). */
import { G, KEYS, MOUSE, keyDownFns } from './state.js';

let canvas = null;
export function initInput(cv) {
  canvas = cv;
  window.addEventListener('keydown', e => {
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    if (!KEYS[e.code]) {
      KEYS[e.code] = true;
      if (!G.locked && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
      for (const fn of keyDownFns) { try { fn(e.code, e); } catch (err) { console.error(err); } }
    }
    KEYS[e.code] = true;
  });
  window.addEventListener('keyup', e => { KEYS[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in KEYS) KEYS[k] = false; MOUSE.lmb = MOUSE.rmb = false; });

  cv.addEventListener('mousedown', e => {
    if (!G.started || G.paused) return;
    if (e.button === 0) MOUSE.lmb = true;
    if (e.button === 2) { MOUSE.rmb = true; if (!G.locked) MOUSE.dragLook = true; }
    if (!G.locked) tryLock();
  });
  window.addEventListener('mouseup', e => {
    if (e.button === 0) MOUSE.lmb = false;
    if (e.button === 2) { MOUSE.rmb = false; MOUSE.dragLook = false; }
  });
  window.addEventListener('mousemove', e => {
    if (!G.started || G.paused) return;
    if (G.locked || MOUSE.dragLook) { MOUSE.dx += e.movementX; MOUSE.dy += e.movementY; }
  });
  cv.addEventListener('wheel', e => { e.preventDefault(); if (G.started && !G.paused) MOUSE.wheel += Math.sign(e.deltaY); }, { passive: false });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => {
    G.locked = document.pointerLockElement === canvas;
    if (!G.locked && G.started && !G.paused && !G.dead && !G.ignoringLock && !G.shopOpen) togglePauseFn && togglePauseFn();
  });
  document.addEventListener('pointerlockerror', () => { G.locked = false; });
}
export let togglePauseFn = null;
export function setPauseHook(fn) { togglePauseFn = fn; }

export function tryLock() {
  try {
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => { });
  } catch (e) { /* sandboxed iframes may block pointer lock — RMB-drag fallback works */ }
}

/* consume mouse deltas once per frame */
export function applyLook(cam) {
  const s = 0.0023 * G.mouseSens;
  if (G.locked || MOUSE.dragLook) {
    cam.yaw -= MOUSE.dx * s;                     // horizontal: mouse right -> look right
    cam.pitch += (G.invertY ? MOUSE.dy : -MOUSE.dy) * s;  // vertical: mouse up -> look up
  }
  MOUSE.dx = 0; MOUSE.dy = 0;
  const kr = 1.9 * (1 / 60);
  if (KEYS.ArrowLeft) cam.yaw += kr;
  if (KEYS.ArrowRight) cam.yaw -= kr;
  if (KEYS.ArrowUp) cam.pitch = Math.min(1.0, cam.pitch + kr);
  if (KEYS.ArrowDown) cam.pitch = Math.max(-1.15, cam.pitch - kr);
  cam.pitch = Math.max(-1.15, Math.min(1.0, cam.pitch));
}
