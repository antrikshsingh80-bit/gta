/* Procedural WebAudio SFX — no audio assets needed (works fully offline) */
import { G, clamp } from './state.js';

let AC = null, master = null, noiseBuf = null, carGain = null, carOsc = null, carType = -1;
let lastShot = 0, cur = 'pistol';
let rainGain = null, ambGain = null;

function ensure() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return true; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
    const n = AC.sampleRate * 1;
    noiseBuf = AC.createBuffer(1, n, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    carOsc = AC.createOscillator(); carOsc.type = 'sawtooth'; carOsc.frequency.value = 50;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.Q.value = 4;
    carGain = AC.createGain(); carGain.gain.value = 0;
    carOsc.connect(lp); lp.connect(carGain); carGain.connect(master); carOsc.start();
    // rain loop: filtered noise, silent until weather raises it
    const rainSrc = AC.createBufferSource(); rainSrc.buffer = noiseBuf; rainSrc.loop = true;
    const rhp = AC.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 900;
    const rlp = AC.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 7500;
    rainGain = AC.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(rhp); rhp.connect(rlp); rlp.connect(rainGain); rainGain.connect(master); rainSrc.start();
    // city ambience: soft low rumble, always faintly on outdoors
    const ambSrc = AC.createBufferSource(); ambSrc.buffer = noiseBuf; ambSrc.loop = true;
    ambSrc.playbackRate.value = 0.35;
    const alp = AC.createBiquadFilter(); alp.type = 'lowpass'; alp.frequency.value = 240; alp.Q.value = 0.4;
    ambGain = AC.createGain(); ambGain.gain.value = 0.0;
    ambSrc.connect(alp); alp.connect(ambGain); ambGain.connect(master); ambSrc.start();
    return true;
  } catch (e) { return false; }
}
function burst(dur, vol, type = 'lowpass', freq = 900, q = 1, when = 0) {
  if (!ensure()) return;
  const t0 = AC.currentTime + when;
  const src = AC.createBufferSource(); src.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0); src.stop(t0 + dur + 0.02);
}
function tone(f0, f1, dur, vol, type = 'sine', when = 0) {
  if (!ensure()) return;
  const t0 = AC.currentTime + when;
  const o = AC.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  const g = AC.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
export function setCarEngine(rpm, on, typeIdx = 0) {
  if (!ensure()) return;
  const t = AC.currentTime;
  carGain.gain.setTargetAtTime(on ? 0.045 : 0, t, 0.08);
  const base = 42 + rpm * 95;
  const dt2 = Math.abs(typeIdx - carType); carType = typeIdx;
  carOsc.type = dt2 > 0.5 ? 'sawtooth' : 'sawtooth';
  carOsc.frequency.setTargetAtTime(base, t, 0.05);
}
export function sfx(k, vol = 1) {
  const now = performance.now();
  if (k === 'shot') {
    if (now - lastShot < 48) return;
    lastShot = now;
    if (cur === 'shotgun') { burst(0.24, 0.6 * vol, 'lowpass', 1400, 0.8); burst(0.3, 0.3 * vol, 'lowpass', 260); }
    else if (cur === 'smg') burst(0.06, 0.3 * vol, 'lowpass', 2400, 1.2);
    else if (cur === 'rifle') burst(0.09, 0.42 * vol, 'bandpass', 1800, 1.4);
    else if (cur === 'pistol') burst(0.08, 0.4 * vol, 'lowpass', 2200);
    tone(240, 70, 0.07, 0.16 * vol, 'square');
    return;
  }
  switch (k) {
    case 'melee': burst(0.07, 0.3 * vol, 'lowpass', 700); break;
    case 'reload': burst(0.04, 0.2 * vol, 'highpass', 2500); tone(900, 500, 0.05, 0.08, 'square', 0.12); break;
    case 'boom': burst(1.1, 0.95 * vol, 'lowpass', 700, 0.7); burst(1.4, 0.5 * vol, 'lowpass', 130); tone(70, 24, 1.0, 0.5 * vol); break;
    case 'carhit': burst(0.2, 0.5 * vol, 'lowpass', 500); break;
    case 'crash': burst(0.4, 0.55 * vol, 'lowpass', 900); tone(160, 50, 0.3, 0.3 * vol, 'sawtooth'); break;
    case 'jump': burst(0.05, 0.12 * vol, 'highpass', 1400); break;
    case 'land': burst(0.08, 0.22 * vol, 'lowpass', 400); break;
    case 'step': burst(0.03, 0.08 * vol, 'lowpass', 1100); break;
    case 'hitmark': tone(1250, 950, 0.05, 0.12 * vol, 'square'); break;
    case 'head': tone(1650, 1250, 0.09, 0.15 * vol, 'square'); break;
    case 'peddie': tone(300, 90, 0.35, 0.2 * vol, 'sawtooth'); burst(0.2, 0.18 * vol, 'lowpass', 600); break;
    case 'pickup': tone(660, 990, 0.12, 0.14 * vol); tone(990, 1320, 0.1, 0.1 * vol, 'sine', 0.09); break;
    case 'money': tone(880, 1320, 0.12, 0.13 * vol); tone(1320, 1760, 0.14, 0.1 * vol, 'sine', 0.08); break;
    case 'alarm': tone(880, 880, 0.5, 0.09 * vol, 'square'); tone(700, 700, 0.5, 0.07 * vol, 'square', 0.4); break;
    case 'blip': tone(520, 780, 0.16, 0.12 * vol); break;
    case 'mission': tone(523, 523, 0.16, 0.15 * vol); tone(659, 659, 0.16, 0.15 * vol, 'sine', 0.14); tone(784, 784, 0.3, 0.15 * vol, 'sine', 0.28); break;
    case 'horn': tone(370, 370, 0.35, 0.16 * vol, 'sawtooth'); tone(466, 466, 0.35, 0.14 * vol, 'sawtooth'); break;
    case 'cardoor': burst(0.06, 0.3 * vol, 'bandpass', 700, 2); tone(120, 70, 0.09, 0.2 * vol, 'square', 0.02); break;
    case 'thunder': burst(1.5, 0.85 * vol, 'lowpass', 140, 0.6); burst(2.4, 0.45 * vol, 'lowpass', 70, 0.4, 0.35); tone(58, 30, 1.8, 0.22 * vol, 'sine'); break;
    case 'rainstart': burst(0.6, 0.2 * vol, 'bandpass', 4200, 0.6); break;
    case 'wantedUp': tone(520, 1040, 0.22, 0.2 * vol, 'square'); tone(780, 1560, 0.22, 0.14 * vol, 'sine', 0.14); break;
    case 'wantedDown': tone(880, 330, 0.4, 0.18 * vol, 'square'); break;
    case 'wasted': tone(220, 55, 1.4, 0.3 * vol, 'sawtooth'); tone(160, 40, 1.6, 0.25 * vol, 'sine', 0.2); break;
    case 'lock': break;
  }
}
let sirenOsc = null, sirenGain = null;
export function updateSiren(dist, dt) {
  if (!ensure()) return;
  if (!sirenOsc) {
    sirenOsc = AC.createOscillator(); sirenOsc.type = 'square';
    sirenGain = AC.createGain(); sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain); sirenGain.connect(master); sirenOsc.start();
  }
  const near = dist < 70 ? (1 - dist / 70) : 0;
  sirenGain.gain.setTargetAtTime(near * 0.05, AC.currentTime, 0.2);
  sirenOsc.frequency.setTargetAtTime(600 + Math.sin(G.clock * 11) * 200, AC.currentTime, 0.03);
}
export function setShotType(t) { cur = t; }
export function setRain(level) {
  if (!ensure() || !rainGain) return;
  rainGain.gain.setTargetAtTime(clamp(level, 0, 1) * 0.26, AC.currentTime, 0.6);
}
export function setAmbience(level) {
  if (!ensure() || !ambGain) return;
  ambGain.gain.setTargetAtTime(clamp(level, 0, 1) * 0.05, AC.currentTime, 1.2);
}
export function muteCar() { if (carGain) carGain.gain.value = 0; }
export const audioOK = () => !!AC;
