/* =========================================================================
   PROCEDURAL PBR TEXTURE FACTORY
   Every surface gets albedo + normal (+ roughness / emissive where useful),
   painted on canvases at boot — no external assets, but real PBR shading.
   ========================================================================= */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
const clamp = (x, a, b) => x < a ? a : (x > b ? b : x);

export const TEX = {};        // name -> {map, normalMap, roughnessMap, emissiveMap?}
export const TEXINFO = {};    // name -> {repeatMeters}  (uv helper)

function cv(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}
function speckle(ctx, x, y, w, h, n, colors, rmin, rmax, amin, amax) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = pick(colors);
    ctx.globalAlpha = rnd(amin, amax);
    const r = rnd(rmin, rmax);
    ctx.beginPath(); ctx.arc(x + rnd(w), y + rnd(h), r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function noiseFill(ctx, S, amt) {
  const id = ctx.getImageData(0, 0, S, S), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amt;
    d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(id, 0, 0);
}
/* height (grayscale canvas) -> tangent-space normal map canvas */
export function heightToNormal(hc, strength = 2.4) {
  const S = hc.width;
  const src = hc.getContext('2d').getImageData(0, 0, S, S).data;
  const out = document.createElement('canvas'); out.width = out.height = S;
  const octx = out.getContext('2d');
  const img = octx.createImageData(S, S);
  const at = (x, y) => src[(((y % S) + S) % S * S + ((x % S) + S) % S) * 4] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    let nx = -dx, ny = -dy, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const i = (y * S + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255;
    img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return out;
}
function tex(canvas, { srgb = true, repeat = 1, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function build(name, albedo, height, opts = {}) {
  const o = Object.assign({ repeat: 1, normalStrength: 2.4, rough: null, emissive: null }, opts);
  const entry = { map: tex(albedo, { repeat: o.repeat }) };
  if (height) entry.normalMap = tex(heightToNormal(height, o.normalStrength), { srgb: false, repeat: o.repeat });
  if (o.rough) entry.roughnessMap = tex(o.rough, { srgb: false, repeat: o.repeat });
  if (o.emissive) entry.emissiveMap = tex(o.emissive, { repeat: o.repeat });
  TEX[name] = entry;
  TEXINFO[name] = { repeatMeters: o.repeatMeters || 8 };
  return entry;
}

/* =========================================================================
   SURFACE GENERATORS
   ========================================================================= */
function genAsphalt() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#35363b'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 2600, ['#2a2b30', '#41434a', '#4c4e56', '#303138'], 0.5, 2.4, 0.35, 0.85);
  speckle(h, 0, 0, S, S, 2600, ['#6f7076', '#90919a', '#85868e'], 0.5, 2.4, 0.3, 0.8);
  // cracks
  h.strokeStyle = '#5a5a60'; h.lineWidth = 1.4;
  a.strokeStyle = 'rgba(18,18,22,0.55)'; a.lineWidth = 1.2;
  for (let i = 0; i < 10; i++) {
    let px = rnd(S), py = rnd(S);
    a.beginPath(); h.beginPath(); a.moveTo(px, py); h.moveTo(px, py);
    for (let k = 0; k < 6; k++) { px += rnd(-34, 34); py += rnd(-34, 34); a.lineTo(px, py); h.lineTo(px, py); }
    a.stroke(); h.stroke();
  }
  // patches / oil
  for (let i = 0; i < 7; i++) {
    const x = rnd(S), y = rnd(S), r = rnd(12, 44);
    a.fillStyle = `rgba(14,14,18,${rnd(0.12, 0.3)})`;
    a.beginPath(); a.ellipse(x, y, r, r * rnd(0.5, 1), rnd(TAU), 0, TAU); a.fill();
    h.fillStyle = `rgba(90,90,96,${rnd(0.2, 0.4)})`;
    h.beginPath(); h.ellipse(x, y, r, r * 0.8, rnd(TAU), 0, TAU); h.fill();
  }
  noiseFill(a, S, 14); noiseFill(h, S, 10);
  build('asphalt', alb, hgt, { normalStrength: 1.6, repeatMeters: 8 });
}
function genSidewalk() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#9a9a94'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#9a9a9a'; h.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 1800, ['#8d8d87', '#a5a59f', '#82827c', '#b0b0aa'], 0.5, 2.2, 0.3, 0.7);
  speckle(h, 0, 0, S, S, 1400, ['#8a8a8a', '#ababab', '#7c7c7c'], 0.5, 2.2, 0.3, 0.7);
  // slab grooves (2x2)
  a.strokeStyle = 'rgba(50,50,48,0.85)'; a.lineWidth = 4;
  h.strokeStyle = '#3c3c3c'; h.lineWidth = 5;
  for (let i = 0; i <= 2; i++) {
    a.beginPath(); a.moveTo(i * S / 2, 0); a.lineTo(i * S / 2, S); a.stroke();
    a.beginPath(); a.moveTo(0, i * S / 2); a.lineTo(S, i * S / 2); a.stroke();
    h.beginPath(); h.moveTo(i * S / 2, 0); h.lineTo(i * S / 2, S); h.stroke();
    h.beginPath(); h.moveTo(0, i * S / 2); h.lineTo(S, i * S / 2); h.stroke();
  }
  // cracks + stains
  a.strokeStyle = 'rgba(70,70,66,0.5)'; a.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    let px = rnd(S), py = rnd(S);
    a.beginPath(); a.moveTo(px, py);
    for (let k = 0; k < 4; k++) { px += rnd(-40, 40); py += rnd(-40, 40); a.lineTo(px, py); }
    a.stroke();
  }
  noiseFill(a, S, 12); noiseFill(h, S, 8);
  build('sidewalk', alb, hgt, { normalStrength: 2.2, repeatMeters: 4 });
}
function genGrass() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#3e6e30'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#707070'; h.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) {
    const x = rnd(S), y = rnd(S);
    a.strokeStyle = pick(['#4c8a3a', '#356b2b', '#57a344', '#2e6126', '#63b04d', '#467f36']);
    a.lineWidth = rnd(0.6, 1.5);
    a.beginPath(); a.moveTo(x, y); a.lineTo(x + rnd(-2, 2), y - rnd(2, 6)); a.stroke();
    h.strokeStyle = pick(['#5f5f5f', '#818181', '#959595']);
    h.lineWidth = 1;
    h.beginPath(); h.moveTo(x, y); h.lineTo(x + rnd(-2, 2), y - rnd(2, 6)); h.stroke();
  }
  build('grass', alb, hgt, { normalStrength: 1.4, repeatMeters: 6 });
}
function genConcrete() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#8f8f8c'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#888888'; h.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 1500, ['#848482', '#9b9b98', '#797977'], 0.6, 2.6, 0.3, 0.7);
  speckle(h, 0, 0, S, S, 1200, ['#7d7d7d', '#969696', '#727272'], 0.6, 2.6, 0.3, 0.7);
  for (let i = 0; i < 10; i++) {
    a.fillStyle = 'rgba(0,0,0,0.06)';
    a.fillRect(rnd(S), rnd(S), rnd(14, 70), rnd(4, 14));
  }
  build('concrete', alb, hgt, { normalStrength: 1.6, repeatMeters: 6 });
}
function genBrick() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#7d4234'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#4a4a4a'; h.fillRect(0, 0, S, S);   // mortar low
  const bh = S / 24, bw = S / 8;
  for (let r = 0; r < 24; r++) {
    const off = (r % 2) * bw / 2;
    for (let i = -1; i < 8; i++) {
      const col = pick(['#93503f', '#8a4636', '#9c5745', '#7f4132', '#8f4d3b', '#a05a47']);
      a.fillStyle = col; a.fillRect(off + i * bw + 1.5, r * bh + 1.5, bw - 3, bh - 3);
      h.fillStyle = pick(['#a8a8a8', '#b4b4b4', '#9e9e9e']);
      h.fillRect(off + i * bw + 1.5, r * bh + 1.5, bw - 3, bh - 3);
    }
  }
  speckle(a, 0, 0, S, S, 400, ['#00000022', '#ffffff18'], 1, 2.5, 0.2, 0.5);
  noiseFill(a, S, 10);
  build('brick', alb, hgt, { normalStrength: 2.6, repeatMeters: 4 });
}
function genMetal() {
  const S = 256, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#565b62'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  for (let i = 0; i < 220; i++) {
    const v = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
    a.fillStyle = v; a.fillRect(rnd(S), 0, rnd(0.5, 2), S);
  }
  speckle(a, 0, 0, S, S, 260, ['#43484e', '#676d76'], 1, 3, 0.3, 0.6);
  // rivets
  for (let y = 16; y < S; y += 48) for (let x = 16; x < S; x += 48) {
    a.fillStyle = 'rgba(255,255,255,0.14)'; a.beginPath(); a.arc(x, y, 3.4, 0, TAU); a.fill();
    a.fillStyle = 'rgba(0,0,0,0.3)'; a.beginPath(); a.arc(x, y + 1.4, 3.4, 0, TAU); a.fill();
    h.fillStyle = '#b5b5b5'; h.beginPath(); h.arc(x, y, 3.6, 0, TAU); h.fill();
  }
  build('metal', alb, hgt, { normalStrength: 2.0, repeatMeters: 3 });
}
function genWood() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#8a6238'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#888888'; h.fillRect(0, 0, S, S);
  const planks = 7;
  for (let i = 0; i < planks; i++) {
    const y0 = i * S / planks;
    a.fillStyle = pick(['#8f6739', '#835c33', '#96703f', '#7a5530']);
    a.fillRect(0, y0 + 1, S, S / planks - 2);
    h.fillStyle = pick(['#9a9a9a', '#8e8e8e', '#a4a4a4']);
    h.fillRect(0, y0 + 2, S, S / planks - 4);
    a.strokeStyle = 'rgba(46,30,15,0.8)'; a.lineWidth = 3;
    a.beginPath(); a.moveTo(0, y0); a.lineTo(S, y0); a.stroke();
    h.strokeStyle = '#4c4c4c'; h.lineWidth = 3;
    h.beginPath(); h.moveTo(0, y0); h.lineTo(S, y0); h.stroke();
    for (let k = 0; k < 9; k++) {
      a.strokeStyle = 'rgba(60,40,20,0.3)'; a.lineWidth = 1;
      const yy = y0 + rnd(S / planks);
      a.beginPath(); a.moveTo(0, yy); a.bezierCurveTo(S / 3, yy + rnd(-3, 3), 2 * S / 3, yy + rnd(-3, 3), S, yy); a.stroke();
    }
  }
  build('wood', alb, hgt, { normalStrength: 1.8, repeatMeters: 3 });
}
function genRoof(kind) {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  if (kind === 'tar') {
    a.fillStyle = '#55555a'; a.fillRect(0, 0, S, S);
    h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
    speckle(a, 0, 0, S, S, 2400, ['#48484c', '#626267', '#505054', '#6a6a70'], 0.7, 2.4, 0.4, 0.9);
    speckle(h, 0, 0, S, S, 2400, ['#6c6c6c', '#949494', '#7a7a7a'], 0.7, 2.4, 0.4, 0.9);
    a.strokeStyle = 'rgba(48,48,52,0.6)'; a.lineWidth = 3;
    h.strokeStyle = '#5a5a5a'; h.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const y = rnd(S);
      a.beginPath(); a.moveTo(0, y); a.lineTo(S, y); a.stroke();
      h.beginPath(); h.moveTo(0, y); h.lineTo(S, y); h.stroke();
    }
  } else if (kind === 'red') {
    a.fillStyle = '#8c4131'; a.fillRect(0, 0, S, S);
    h.fillStyle = '#555555'; h.fillRect(0, 0, S, S);
    const rows = 14, cols = 9, w = S / cols, hh = S / rows;
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
      const x = i * w + (r % 2) * w * 0.5, y = r * hh;
      a.fillStyle = pick(['#a54c39', '#984433', '#b05541', '#8e4030']);
      a.beginPath(); a.roundRect(x + 1, y + 1, w - 2, hh - 2, 5); a.fill();
      a.fillStyle = 'rgba(0,0,0,0.2)'; a.fillRect(x + 2, y + hh - 5, w - 4, 3);
      a.fillStyle = 'rgba(255,255,255,0.12)'; a.fillRect(x + 3, y + 3, w - 6, 2);
      h.fillStyle = pick(['#a0a0a0', '#969696', '#aaaaaa']);
      h.beginPath(); h.roundRect(x + 1, y + 1, w - 2, hh - 2, 5); h.fill();
    }
  } else { // dark shingles
    a.fillStyle = '#3a3f46'; a.fillRect(0, 0, S, S);
    h.fillStyle = '#707070'; h.fillRect(0, 0, S, S);
    const rows = 16, cols = 11, w = S / cols, hh = S / rows;
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
      a.fillStyle = pick(['#41464e', '#373c43', '#4a5059', '#33383f']);
      a.fillRect(i * w + (r % 2) * w * 0.25, r * hh + 1, w - 2, hh - 2);
      h.fillStyle = pick(['#8c8c8c', '#7e7e7e', '#999999']);
      h.fillRect(i * w + (r % 2) * w * 0.25, r * hh + 1, w - 2, hh - 2);
    }
  }
  build('roof_' + kind, alb, hgt, { normalStrength: 2.4, repeatMeters: 4 });
}
function genSand() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#c9b287'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 4000, ['#c0a87e', '#d2bd95', '#b79f74', '#d9c6a0'], 0.4, 1.6, 0.3, 0.7);
  // ripples
  h.strokeStyle = 'rgba(150,150,150,0.5)'; h.lineWidth = 3;
  for (let i = 0; i < 26; i++) {
    const y = rnd(S);
    h.beginPath(); h.moveTo(0, y);
    for (let x = 0; x <= S; x += 32) h.lineTo(x, y + Math.sin(x * 0.05 + i) * 6);
    h.stroke();
    a.strokeStyle = 'rgba(160,140,105,0.25)'; a.lineWidth = 2;
    a.beginPath(); a.moveTo(0, y);
    for (let x = 0; x <= S; x += 32) a.lineTo(x, y + Math.sin(x * 0.05 + i) * 6);
    a.stroke();
  }
  noiseFill(a, S, 16); noiseFill(h, S, 12);
  build('sand', alb, hgt, { normalStrength: 1.5, repeatMeters: 10 });
}
function genRock() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#6e6a62'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 1800, ['#5f5c55', '#7b776e', '#565349', '#86827a'], 2, 9, 0.3, 0.7);
  speckle(h, 0, 0, S, S, 1800, ['#666666', '#999999', '#555555'], 2, 9, 0.3, 0.7);
  a.strokeStyle = 'rgba(40,38,34,0.5)'; a.lineWidth = 2;
  h.strokeStyle = '#4a4a4a'; h.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    let px = rnd(S), py = rnd(S);
    a.beginPath(); h.beginPath(); a.moveTo(px, py); h.moveTo(px, py);
    for (let k = 0; k < 5; k++) { px += rnd(-50, 50); py += rnd(-50, 50); a.lineTo(px, py); h.lineTo(px, py); }
    a.stroke(); h.stroke();
  }
  build('rock', alb, hgt, { normalStrength: 2.8, repeatMeters: 8 });
}
function genGlass() {
  const S = 256, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  const g = a.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#4a6a8c'); g.addColorStop(0.5, '#2c4460'); g.addColorStop(1, '#3a567a');
  a.fillStyle = g; a.fillRect(0, 0, S, S);
  a.fillStyle = 'rgba(255,255,255,0.16)';
  a.beginPath(); a.moveTo(0, S * 0.8); a.lineTo(S * 0.6, 0); a.lineTo(S * 0.85, 0); a.lineTo(S * 0.1, S * 0.9); a.closePath(); a.fill();
  h.fillStyle = '#b0b0b0'; h.fillRect(0, 0, S, S);
  a.strokeStyle = 'rgba(10,14,20,0.85)'; a.lineWidth = 5;
  h.strokeStyle = '#606060'; h.lineWidth = 5;
  a.strokeRect(2, 2, S - 4, S - 4); h.strokeRect(2, 2, S - 4, S - 4);
  a.beginPath(); a.moveTo(S / 2, 0); a.lineTo(S / 2, S); a.stroke();
  h.beginPath(); h.moveTo(S / 2, 0); h.lineTo(S / 2, S); h.stroke();
  build('glass', alb, hgt, { normalStrength: 1.2, repeatMeters: 4 });
}

/* ---------------------- facades: albedo + normal + rough + emissive ------ */
const FACADE_DEFS = [
  // name, wall, mortar/wall2, cols, rows, glass tint, litP, style
  { name: 'fac_office',  wall: '#7f858c', wall2: '#6e747a', cols: 6, rows: 7, glass: '#31465c', lit: 0.42, style: 'panel' },
  { name: 'fac_glass',   wall: '#33506e', wall2: '#2c4763', cols: 5, rows: 8, glass: '#28415c', lit: 0.5,  style: 'curtain' },
  { name: 'fac_brick',   wall: '#8d4a3a', wall2: '#7a4032', cols: 4, rows: 5, glass: '#3d5468', lit: 0.34, style: 'brick' },
  { name: 'fac_beige',   wall: '#b3a588', wall2: '#a39578', cols: 4, rows: 5, glass: '#42586e', lit: 0.36, style: 'stucco' },
  { name: 'fac_white',   wall: '#cfc9bd', wall2: '#bfb9ad', cols: 5, rows: 6, glass: '#3c5468', lit: 0.38, style: 'stucco' },
  { name: 'fac_dark',    wall: '#4a4f56', wall2: '#41464d', cols: 6, rows: 7, glass: '#26343f', lit: 0.46, style: 'panel' },
  { name: 'fac_yellow',  wall: '#c8b98f', wall2: '#b8a97f', cols: 4, rows: 4, glass: '#46607a', lit: 0.3,  style: 'stucco' },
  { name: 'fac_apt',     wall: '#9a7a5e', wall2: '#8a6c52', cols: 4, rows: 6, glass: '#3a5064', lit: 0.35, style: 'balcony' }
];

function genFacade(def) {
  const S = 512;
  const alb = cv(S), hgt = cv(S), rgh = cv(S), emi = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d'), r = rgh.getContext('2d'), e = emi.getContext('2d');
  a.fillStyle = def.wall; a.fillRect(0, 0, S, S);
  h.fillStyle = '#b0b0b0'; h.fillRect(0, 0, S, S);       // wall = high
  r.fillStyle = '#e0e0e0'; r.fillRect(0, 0, S, S);       // wall rough
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  // wall texture
  if (def.style === 'brick') {
    const bh = S / 32, bw = S / 10;
    a.strokeStyle = 'rgba(0,0,0,0.28)'; a.lineWidth = 1;
    h.strokeStyle = '#707070'; h.lineWidth = 2;
    for (let row = 0; row < 32; row++) {
      const off = (row % 2) * bw / 2;
      a.beginPath(); a.moveTo(0, row * bh); a.lineTo(S, row * bh); a.stroke();
      h.beginPath(); h.moveTo(0, row * bh); h.lineTo(S, row * bh); h.stroke();
      for (let c = -1; c < 10; c++) {
        a.beginPath(); a.moveTo(off + c * bw, row * bh); a.lineTo(off + c * bw, (row + 1) * bh); a.stroke();
        h.beginPath(); h.moveTo(off + c * bw, row * bh); h.lineTo(off + c * bw, (row + 1) * bh); h.stroke();
      }
    }
    speckle(a, 0, 0, S, S, 400, ['#00000020', '#ffffff16', def.wall2], 1, 3, 0.15, 0.4);
  } else {
    speckle(a, 0, 0, S, S, 900, ['#00000014', '#ffffff10', def.wall2], 1, 4, 0.1, 0.3);
    // horizontal banding for panel style
    if (def.style === 'panel' || def.style === 'curtain') {
      a.fillStyle = 'rgba(0,0,0,0.14)';
      h.fillStyle = '#8f8f8f';
      for (let i = 0; i < def.rows; i++) {
        const y = (i + 1) * S / def.rows - 3;
        a.fillRect(0, y, S, 5); h.fillRect(0, y, S, 6);
      }
    }
  }
  // windows
  const padX = S * 0.07, padY = S * 0.08;
  const cw = (S - padX * 2) / def.cols, ch = (S - padY * 2) / def.rows;
  for (let row = 0; row < def.rows; row++) for (let col = 0; col < def.cols; col++) {
    const x = padX + col * cw, y = padY + row * ch;
    const inset = 5;
    // frame
    a.fillStyle = def.style === 'brick' ? '#e8e2d6' : '#22262c';
    a.fillRect(x, y, cw, ch);
    h.fillStyle = '#9c9c9c'; h.fillRect(x, y, cw, ch);          // frame slightly lower than wall
    r.fillStyle = '#b5b5b5'; r.fillRect(x, y, cw, ch);
    // glass
    const g = a.createLinearGradient(x, y, x, y + ch);
    const lit = Math.random() < def.lit;
    const gc = lit ? '#ffe6b0' : def.glass;
    g.addColorStop(0, gc); g.addColorStop(0.45, lit ? '#f4cf88' : '#1d2c3c'); g.addColorStop(1, gc);
    a.fillStyle = g;
    a.fillRect(x + inset, y + inset, cw - inset * 2, ch - inset * 2);
    h.fillStyle = '#4c4c4c';                                  // glass = deep recess
    h.fillRect(x + inset, y + inset, cw - inset * 2, ch - inset * 2);
    r.fillStyle = '#303030';                                  // glass = smooth
    r.fillRect(x + inset, y + inset, cw - inset * 2, ch - inset * 2);
    // reflection streak
    a.fillStyle = 'rgba(255,255,255,0.14)';
    a.beginPath();
    a.moveTo(x + inset + 2, y + ch - inset - 2);
    a.lineTo(x + cw * 0.55, y + inset + 2);
    a.lineTo(x + cw * 0.78, y + inset + 2);
    a.lineTo(x + inset + 2, y + ch * 0.45);
    a.closePath(); a.fill();
    // mullions
    a.fillStyle = 'rgba(0,0,0,0.4)';
    a.fillRect(x + cw / 2 - 1, y + inset, 2, ch - inset * 2);
    a.fillRect(x + inset, y + ch / 2 - 1, cw - inset * 2, 2);
    // emissive: lit window
    if (lit) {
      e.fillStyle = Math.random() < 0.75 ? '#ffd9a0' : '#cfe4ff';
      e.fillRect(x + inset, y + inset, cw - inset * 2, ch - inset * 2);
      // silhouette bits (curtain / furniture)
      if (Math.random() < 0.5) {
        e.fillStyle = 'rgba(0,0,0,0.55)';
        e.fillRect(x + inset, y + ch * rnd(0.45, 0.7), cw - inset * 2, ch * 0.4);
      }
    }
    // balcony (apt style)
    if (def.style === 'balcony' && row < def.rows - 1) {
      a.fillStyle = 'rgba(60,56,50,0.9)';
      a.fillRect(x, y + ch - 4, cw, 7);
      h.fillStyle = '#c8c8c8';
      h.fillRect(x, y + ch - 6, cw, 9);
    }
  }
  // floor slabs
  a.fillStyle = 'rgba(0,0,0,0.18)';
  h.fillStyle = '#909090';
  for (let row = 0; row <= def.rows; row++) {
    const y = padY + row * ch - 2;
    a.fillRect(0, y, S, 4); h.fillRect(0, y, S, 5);
  }
  noiseFill(a, S, 9);
  const entry = build(def.name, alb, hgt, {
    normalStrength: 2.6, rough: rgh, emissive: emi, repeatMeters: 10
  });
  entry.emissive = new THREE.Color(0xffffff);
  entry.emissiveIntensity = 0;   // driven by night factor at runtime
  return entry;
}

function genStorefront() {
  const S = 512, alb = cv(S), hgt = cv(S), emi = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d'), e = emi.getContext('2d');
  a.fillStyle = '#4c5158'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#b0b0b0'; h.fillRect(0, 0, S, S);
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 500, ['#444950', '#565c64'], 1, 3, 0.3, 0.6);
  // sign band
  const sign = pick(['MARKET', 'LIQUOR', 'DINER', '24/7', 'GARAGE', 'CLUB', 'PIZZA', 'CAFE']);
  a.fillStyle = '#171b21'; a.fillRect(0, S * 0.03, S, S * 0.17);
  h.fillStyle = '#8a8a8a'; h.fillRect(0, S * 0.03, S, S * 0.17);
  a.fillStyle = pick(['#ffd166', '#ff7a5c', '#7ad7ff', '#9dff7a']);
  a.font = 'bold 44px Arial'; a.textAlign = 'center'; a.textBaseline = 'middle';
  a.fillText(sign, S / 2, S * 0.12);
  e.fillStyle = '#fff'; e.font = 'bold 44px Arial'; e.textAlign = 'center'; e.textBaseline = 'middle';
  e.fillText(sign, S / 2, S * 0.12);
  // big glass
  const g = a.createLinearGradient(0, S * 0.26, 0, S * 0.94);
  g.addColorStop(0, '#3f6a8e'); g.addColorStop(0.5, '#27455e'); g.addColorStop(1, '#1d3346');
  a.fillStyle = g; a.fillRect(S * 0.04, S * 0.26, S * 0.92, S * 0.66);
  h.fillStyle = '#565656'; h.fillRect(S * 0.04, S * 0.26, S * 0.92, S * 0.66);
  e.fillStyle = 'rgba(255,240,205,0.85)'; e.fillRect(S * 0.04, S * 0.26, S * 0.92, S * 0.66);
  a.fillStyle = 'rgba(255,255,255,0.15)';
  a.beginPath(); a.moveTo(S * 0.04, S * 0.9); a.lineTo(S * 0.55, S * 0.26);
  a.lineTo(S * 0.7, S * 0.26); a.lineTo(S * 0.18, S * 0.94); a.closePath(); a.fill();
  // mullions
  a.fillStyle = '#14171c';
  a.fillRect(S * 0.34, S * 0.26, 7, S * 0.66);
  a.fillRect(S * 0.63, S * 0.26, 7, S * 0.66);
  a.fillRect(S * 0.04, S * 0.56, S * 0.92, 7);
  // door
  a.fillStyle = '#1d2127'; a.fillRect(S * 0.74, S * 0.3, S * 0.18, S * 0.62);
  h.fillStyle = '#8a8a8a'; h.fillRect(S * 0.74, S * 0.3, S * 0.18, S * 0.62);
  a.fillStyle = '#cfd8e6'; a.fillRect(S * 0.76, S * 0.33, S * 0.14, S * 0.3);
  build('storefront', alb, hgt, { normalStrength: 2.0, emissive: emi, repeatMeters: 8 });
}
function genInteriorWall() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#cfc6b8'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#a0a0a0'; h.fillRect(0, 0, S, S);
  speckle(a, 0, 0, S, S, 700, ['#c6bcae', '#d9d0c2', '#bfb5a6'], 1, 3, 0.2, 0.5);
  a.fillStyle = 'rgba(70,60,48,0.55)'; a.fillRect(0, S * 0.86, S, 10);   // baseboard
  h.fillStyle = '#707070'; h.fillRect(0, S * 0.86, S, 12);
  build('int_wall', alb, hgt, { normalStrength: 1.4, repeatMeters: 4 });
}
function genInteriorFloor() {
  const S = 512, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#7a5533'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#909090'; h.fillRect(0, 0, S, S);
  const planks = 9;
  for (let i = 0; i < planks; i++) {
    a.fillStyle = pick(['#825b36', '#74502f', '#8d643d', '#6b492b']);
    a.fillRect(0, i * S / planks + 1, S, S / planks - 2);
    h.fillStyle = pick(['#9a9a9a', '#8c8c8c', '#a4a4a4']);
    h.fillRect(0, i * S / planks + 2, S, S / planks - 4);
    a.fillStyle = 'rgba(40,26,12,0.7)'; a.fillRect(0, i * S / planks, S, 3);
    h.fillStyle = '#555'; h.fillRect(0, i * S / planks, S, 4);
  }
  build('int_floor', alb, hgt, { normalStrength: 1.8, repeatMeters: 4 });
}
function genWaterNormal() {
  const S = 512, hgt = cv(S);
  const h = hgt.getContext('2d');
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  h.strokeStyle = 'rgba(190,190,190,0.8)'; h.lineWidth = 3;
  for (let i = 0; i < 60; i++) {
    const y = rnd(S);
    h.beginPath(); h.moveTo(0, y);
    for (let x = 0; x <= S; x += 16) h.lineTo(x, y + Math.sin(x * 0.09 + i * 1.7) * rnd(3, 9));
    h.stroke();
    h.strokeStyle = `rgba(${rnd(70, 120) | 0},${rnd(70, 120) | 0},${rnd(70, 120) | 0},0.6)`;
  }
  const t = tex(heightToNormal(hgt, 2.2), { srgb: false });
  TEX.water_n = { normalMap: t };
  TEXINFO.water_n = { repeatMeters: 12 };
}
function genCloth() {
  const S = 256, alb = cv(S), hgt = cv(S);
  const a = alb.getContext('2d'), h = hgt.getContext('2d');
  a.fillStyle = '#888'; a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 3) {
    a.fillStyle = 'rgba(255,255,255,0.06)'; a.fillRect(0, i, S, 1);
    a.fillStyle = 'rgba(0,0,0,0.06)'; a.fillRect(i, 0, 1, S);
    h.fillStyle = 'rgba(255,255,255,0.1)'; h.fillRect(0, i, S, 1);
  }
  build('cloth', alb, hgt, { normalStrength: 1.2, repeatMeters: 2 });
}

let built = false;
export function buildAllTextures() {
  if (built) return; built = true;
  genAsphalt(); genSidewalk(); genGrass(); genConcrete(); genBrick();
  genMetal(); genWood(); genRoof('tar'); genRoof('red'); genRoof('dark');
  genSand(); genRock(); genGlass(); genStorefront();
  genInteriorWall(); genInteriorFloor(); genWaterNormal(); genCloth();
  genLeaves();
  for (const def of FACADE_DEFS) genFacade(def);
  genSign('hosp'); genSign('police'); genSign(1); genSign(2); genSign(3);
  for (const k of ['ammu', 'cloth', 'food', 'garage', 'lobby', 'mart']) genSign(k);
  initSpecialMats();
}

/* material cache: name -> material (shared) */
const _mats = {};
export const nightDriven = [];   // materials whose glow/opacity follows night
export function setNightFactor(k) {
  for (const m of nightDriven) {
    const nk = m.userData.nightK || 1;
    if (m.isMeshBasicMaterial && m.transparent) m.opacity = Math.min(1, k * nk);
    else m.emissiveIntensity = k * nk;
  }
}
export function mat(name, extra = {}) {
  const key = name + JSON.stringify(extra);
  if (_mats[key]) return _mats[key];
  const t = TEX[name] || {};
  let m;
  if (t.kind === 'glow') {
    m = new THREE.MeshBasicMaterial({
      color: t.color !== undefined ? t.color : 0xffffff,
      vertexColors: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: true
    });
  } else if (t.kind === 'basic') {
    m = new THREE.MeshBasicMaterial({ color: t.color !== undefined ? t.color : 0xffffff, vertexColors: true, fog: true });
  } else {
    m = new THREE.MeshStandardMaterial({
      map: t.map || null,
      normalMap: t.normalMap || null,
      roughnessMap: t.roughnessMap || null,
      emissiveMap: t.emissiveMap || null,
      color: t.color !== undefined ? t.color : 0xffffff,
      emissive: t.emissive || new THREE.Color(0x000000),
      emissiveIntensity: t.emissiveMap ? 0 : (t.emissive ? 1 : 0),
      roughness: t.roughness !== undefined ? t.roughness : (t.roughnessMap ? 1 : 0.92),
      metalness: t.metalness !== undefined ? t.metalness : 0.0,
      transparent: !!t.transparent,
      alphaTest: t.alphaTest || 0,
      side: t.side || THREE.FrontSide
    });
  }
  Object.assign(m, extra);
  if (t.nightK) { m.userData.nightK = t.nightK; nightDriven.push(m); }
  else if (t.emissiveMap && m.emissive) { m.userData.nightK = t.nightK || 1.25; nightDriven.push(m); }
  _mats[key] = m;
  return m;
}
/* materials that exist without canvas textures */
export function initSpecialMats() {
  TEX.mark = { color: 0xffffff };
  TEX.win = { color: 0x161e29, roughness: 0.1, metalness: 0.65 };
  TEX.win_lit = { color: 0x0e141c, emissive: new THREE.Color(0xffd9a0), nightK: 1.5, roughness: 0.2 };
  TEX.bulb = { color: 0x2a2a2a, emissive: new THREE.Color(0xfff1d0), nightK: 1.7 };
  TEX.pond = { color: 0x2a6a8f, roughness: 0.06, metalness: 0.5 };
  TEX.lightpool = { kind: 'glow', nightK: 0.5 };
  TEX.water = { color: 0x17384f, roughness: 0.05, metalness: 0.7, normalMap: (TEX.water_n && TEX.water_n.normalMap) || null };
  TEX.runway = { color: 0x3a3b40 };
  TEX.paint_white = { color: 0xdedede };
  for (const ax of ['x', 'z']) {
    TEX['tl_red_' + ax] = { kind: 'basic', color: 0xffffff };
    TEX['tl_amber_' + ax] = { kind: 'basic', color: 0xffffff };
    TEX['tl_green_' + ax] = { kind: 'basic', color: 0xffffff };
  }
}
function genLeaves() {
  const S = 256, c = cv(S);
  const a = c.getContext('2d');
  a.clearRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const x = rnd(S), y = rnd(S), r = rnd(2.5, 7);
    const g = a.createRadialGradient(x, y, 0, x, y, r);
    const hue = rnd(85, 130);
    g.addColorStop(0, `hsla(${hue},55%,${rnd(28, 46)}%,1)`);
    g.addColorStop(1, `hsla(${hue},55%,22%,0)`);
    a.fillStyle = g;
    a.beginPath(); a.arc(x, y, r, 0, TAU); a.fill();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  TEX.leaves = { map: t, transparent: true, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.95 };
}
/* signs / ads */
function genSign(kind) {
  const S = 512, c = cv(S), a = c.getContext('2d');
  if (kind === 'hosp') {
    a.fillStyle = '#f2f2f4'; a.fillRect(0, 0, S, S);
    a.fillStyle = '#d02020'; a.fillRect(S * 0.42, S * 0.2, S * 0.16, S * 0.6);
    a.fillRect(S * 0.2, S * 0.42, S * 0.6, S * 0.16);
    a.fillStyle = '#16233c'; a.font = 'bold 52px Arial'; a.textAlign = 'center';
    a.fillText('EMERGENCY', S / 2, S * 0.9);
  } else if (kind === 'police') {
    a.fillStyle = '#16233c'; a.fillRect(0, 0, S, S);
    a.fillStyle = '#dce6f5'; a.font = 'bold 84px Arial'; a.textAlign = 'center';
    a.fillText('POLICE', S / 2, S * 0.62);
    a.fillStyle = '#3f8fd8'; a.fillRect(S * 0.1, S * 0.7, S * 0.8, 8);
  } else if (typeof kind === 'string') {
    // shop / location signs
    const SIGNS = {
      ammu:  ['AMMU-NATION', '#e8e8ec', '#b1202f', 'WEAPONS & AMMO'],
      cloth: ['WIGGLES', '#eef3ff', '#2646b3', 'CLOTHING STORE'],
      food:  ['BURGER SHOT', '#fff6e0', '#d96a12', 'OPEN 24/7'],
      garage: ['LS AUTO REPAIR', '#eef1f4', '#1d6b3a', 'SERVICE  ·  PAINT  ·  TUNE'],
      lobby: ['MAZE TOWER', '#f2f4f8', '#28323e', 'LOBBY & ROOFTOP'],
      mart:  ['24/7', '#f6ffe9', '#1f8f3d', 'GRAB & GO']
    };
    const sg = SIGNS[kind] || ['SHOP', '#eeeeee', '#333333', ''];
    a.fillStyle = sg[2]; a.fillRect(0, 0, S, S);
    a.strokeStyle = 'rgba(255,255,255,0.35)'; a.lineWidth = 14; a.strokeRect(14, 14, S - 28, S - 28);
    a.fillStyle = sg[1]; a.font = 'bold 74px Arial'; a.textAlign = 'center';
    a.fillText(sg[0], S / 2, S * 0.46);
    a.font = 'bold 28px Arial';
    a.fillText(sg[3], S / 2, S * 0.64);
  } else {
    const ads = [['MEGA', '#ff3b5c', '#101018'], ['SPRUNK', '#2ecc71', '#08130c'], ['VINE', '#9b59f6', '#120a20']];
    const [txt, fg, bg] = ads[rndInt(0, 2)];
    a.fillStyle = bg; a.fillRect(0, 0, S, S);
    a.fillStyle = fg; a.font = 'bold 110px Impact,Arial'; a.textAlign = 'center';
    a.fillText(txt, S / 2, S * 0.58);
    a.fillStyle = '#fff'; a.font = 'bold 34px Arial';
    a.fillText('LIVE LIFE LOUDER', S / 2, S * 0.78);
    a.strokeStyle = fg; a.lineWidth = 10; a.strokeRect(12, 12, S - 24, S - 24);
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const name = typeof kind === 'number' ? 'ad' + kind : 'sign_' + kind;
  TEX[name] = { map: t, roughness: 0.5, emissiveMap: t, emissive: new THREE.Color(0xffffff) };
}
export const facadeMats = {};   // filled after buildAllTextures — emissive driven per frame
export function initFacadeMats() {
  for (const def of FACADE_DEFS) {
    const t = TEX[def.name];
    if (!t) continue;
    const m = new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
      emissiveMap: t.emissiveMap, emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0, roughness: 1, metalness: 0
    });
    m.userData.facade = true;
    m.userData.nightK = 1.35;
    nightDriven.push(m);
    facadeMats[def.name] = m;
    _mats['F' + def.name] = m;
  }
}
export function facadeMat(name) { return facadeMats[name]; }
export function allFacadeMats() { return Object.values(facadeMats); }
