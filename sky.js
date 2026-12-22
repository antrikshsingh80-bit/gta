/* =========================================================================
   SKY / ATMOSPHERE / DAY-NIGHT
   Skydome shader (sun, moon, stars, fbm clouds) + lighting rig that drives
   sun/moon directional light, hemisphere ambient, fog and window emissives.
   ========================================================================= */
import * as THREE from 'three';
import { G, PI, clamp, lerp } from './state.js';

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // force to far plane
}`;
const SKY_FS = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir; uniform vec3 uSkyTop; uniform vec3 uSkyBot;
uniform vec3 uSunCol; uniform float uNight; uniform float uTime; uniform float uDay;
uniform float uCheap; uniform float uCloudK;
float hash(vec3 p){ p = fract(p*0.3183099+vec3(0.1,0.17,0.13)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float a = hash(vec3(i,1.0)), b = hash(vec3(i+vec2(1.0,0.0),1.0));
  float c = hash(vec3(i+vec2(0.0,1.0),1.0)), d = hash(vec3(i+vec2(1.0,1.0),1.0));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*vnoise(p); p*=2.03; a*=0.5; } return v; }
void main(){
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 col = mix(uSkyBot, uSkyTop, pow(clamp(h,0.0,1.0), 0.55));
  if(h<0.0) col = mix(uSkyBot, uSkyBot*0.5, clamp(-h*3.0,0.0,1.0));
  float sd = dot(dir, uSunDir);
  float disc = smoothstep(0.9993, 0.9997, sd);
  float glow = pow(max(sd,0.0), 42.0)*0.6 + pow(max(sd,0.0), 8.0)*0.18;
  col += uSunCol*(disc*3.2 + glow)*uDay;
  vec3 md = normalize(vec3(-uSunDir.x, max(0.12,-uSunDir.y+0.35), -uSunDir.z));
  float mdd = dot(dir, md);
  col += vec3(0.85,0.9,1.0)*(smoothstep(0.9995,0.9999,mdd)*1.1 + pow(max(mdd,0.0),60.0)*0.12)*uNight;
  if(uNight>0.02){
    vec3 sp = dir*160.0;
    float st = hash(floor(sp));
    float tw = 0.75+0.25*sin(uTime*3.0+st*40.0);
    float star = step(0.9974, st)*tw*smoothstep(0.0,0.25,h);
    col += vec3(star)*uNight*1.0;
  }
  if(h>0.015){
    vec2 cp = dir.xz/(h+0.12);
    float cl = fbm(cp*1.35 + vec2(uTime*0.007, uTime*0.0035));
    float cover = smoothstep(0.5 - uCloudK*0.34, 0.76 - uCloudK*0.5, cl);
    float shade2 = uCheap > 0.5 ? cl : fbm(cp*2.8 - vec2(uTime*0.009,0.0));
    vec3 cloudCol = mix(vec3(0.5,0.55,0.64), vec3(1.04,1.02,1.0), shade2);
    cloudCol = mix(cloudCol, vec3(0.34,0.37,0.44), clamp(uCloudK,0.0,1.0)*0.85);
    cloudCol = mix(cloudCol, vec3(0.2,0.23,0.34), uNight*0.85);
    cloudCol += uSunCol*0.3*pow(max(sd,0.0),3.0);
    float fade = smoothstep(0.0,0.18,h)*smoothstep(1.0,0.35,h);
    col = mix(col, cloudCol, cover*fade*0.88*(0.35+0.65*uDay));
  }
  col = col/(col+vec3(0.65));
  col = pow(col, vec3(1.0/2.2));
  gl_FragColor = vec4(col,1.0);
}`;

/* lighting keyframes by sun elevation (ported + tuned darker from original) */
const STOPS = [
  { e: -0.35, night: 1,   day: 0,   sun: [0.1, 0.13, 0.22],   sky: [0.08, 0.11, 0.2],   gnd: [0.04, 0.05, 0.08], top: [0.01, 0.02, 0.06], bot: [0.05, 0.06, 0.13], fog: [0.05, 0.06, 0.11], den: 0.0042 },
  { e: -0.06, night: 0.9, day: 0.1, sun: [0.35, 0.3, 0.4],    sky: [0.2, 0.2, 0.32],    gnd: [0.09, 0.09, 0.13], top: [0.06, 0.09, 0.22], bot: [0.5, 0.32, 0.38],  fog: [0.35, 0.28, 0.35], den: 0.005 },
  { e: 0.03,  night: 0.25,day: 0.55,sun: [1.0, 0.55, 0.32],   sky: [0.24, 0.24, 0.32],  gnd: [0.13, 0.12, 0.12], top: [0.14, 0.24, 0.5],  bot: [0.8, 0.5, 0.36],   fog: [0.56, 0.42, 0.38], den: 0.0054 },
  { e: 0.22,  night: 0,   day: 1,   sun: [0.98, 0.8, 0.56],   sky: [0.3, 0.36, 0.48],   gnd: [0.19, 0.18, 0.17], top: [0.17, 0.35, 0.7],  bot: [0.56, 0.7, 0.87],  fog: [0.5, 0.58, 0.68],  den: 0.004 },
  { e: 0.85,  night: 0,   day: 1,   sun: [1.02, 0.97, 0.88],  sky: [0.34, 0.4, 0.54],   gnd: [0.21, 0.2, 0.19],  top: [0.13, 0.32, 0.72], bot: [0.5, 0.66, 0.86],  fog: [0.47, 0.55, 0.66], den: 0.0038 }
];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export class Sky {
  constructor(scene, quality) {
    this.scene = scene;
    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSkyTop: { value: new THREE.Color(0x224c9e) },
      uSkyBot: { value: new THREE.Color(0x9fb8db) },
      uSunCol: { value: new THREE.Color(0xffffff) },
      uNight: { value: 0 }, uTime: { value: 0 }, uDay: { value: 1 },
      uCheap: { value: quality.soft ? 1 : 0 }, uCloudK: { value: 0 }
    };
    const geo = new THREE.SphereGeometry(1, quality.soft ? 24 : 48, quality.soft ? 12 : 24);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: SKY_VS, fragmentShader: SKY_FS,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false
    });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.castShadow = true;
    this.moon = new THREE.DirectionalLight(0x8899cc, 0.0);
    this.hemi = new THREE.HemisphereLight(0x88a8dd, 0x555044, 0.7);
    this.amb = new THREE.AmbientLight(0xffffff, 0.12);
    scene.add(this.sun, this.sun.target, this.moon, this.moon.target, this.hemi, this.amb);

    this.fog = new THREE.FogExp2(0x9fb4cc, 0.004);
    scene.fog = this.fog;

    this.state = { night: 0, day: 1, sunDir: [0, 1, 0], fog: [0.5, 0.58, 0.68], den: 0.004, sunCol: [1, 1, 1] };
    this.rain = 0; this.flash = 0;
    this.shadowCam = { ext: 90 };
  }

  update(dt, camPos) {
    G.time += G.daySpeed * dt;
    if (G.time >= 24) G.time -= 24;
    G.clock += dt;
    const theta = (G.time - 6) / 12 * PI;
    const s = new THREE.Vector3(Math.cos(theta), Math.sin(theta), -0.42).normalize();
    const e = s.y;
    let a = STOPS[0], b = STOPS[STOPS.length - 1];
    for (let i = 0; i < STOPS.length - 1; i++)
      if (e >= STOPS[i].e && e <= STOPS[i + 1].e) { a = STOPS[i]; b = STOPS[i + 1]; break; }
    if (e < STOPS[0].e) a = b = STOPS[0];
    if (e > STOPS[STOPS.length - 1].e) a = b = STOPS[STOPS.length - 1];
    const t = a === b ? 0 : clamp((e - a.e) / (b.e - a.e), 0, 1);
    const night = lerp(a.night, b.night, t), day = lerp(a.day, b.day, t);
    const sunCol = mix3(a.sun, b.sun, t), sky = mix3(a.sky, b.sky, t), gnd = mix3(a.gnd, b.gnd, t);
    const top = mix3(a.top, b.top, t), bot = mix3(a.bot, b.bot, t);
    const fog = mix3(a.fog, b.fog, t), den = lerp(a.den, b.den, t);

    this.state = { night, day, sunDir: [s.x, s.y, s.z], fog, den, sunCol };

    // skydome follows camera
    this.dome.position.set(camPos[0], camPos[1], camPos[2]);
    const u = this.uniforms;
    u.uSunDir.value.copy(s);
    u.uSkyTop.value.setRGB(top[0], top[1], top[2]);
    u.uSkyBot.value.setRGB(bot[0], bot[1], bot[2]);
    u.uSunCol.value.setRGB(sunCol[0], sunCol[1], sunCol[2]);
    u.uNight.value = night; u.uDay.value = Math.max(day, 0.06); u.uTime.value = G.clock;

    // sun light
    const dim = (G.interior ? 0.5 : 1) * (1 - 0.62 * this.rain);
    this.sun.position.set(camPos[0] + s.x * 160, Math.max(8, s.y * 160), camPos[2] + s.z * 160);
    this.sun.target.position.set(camPos[0], 0, camPos[2]);
    this.sun.intensity = (day > 0.03 ? (2.9 * day * dim) : 0);
    this.sun.color.setRGB(sunCol[0], sunCol[1], sunCol[2]);
    // moon (opposite, faint)
    const mdir = new THREE.Vector3(-s.x, Math.abs(s.y) * 0.7 + 0.35, -s.z).normalize();
    this.moon.position.set(camPos[0] + mdir.x * 120, mdir.y * 120, camPos[2] + mdir.z * 120);
    this.moon.target.position.set(camPos[0], 0, camPos[2]);
    this.moon.intensity = night * 0.35;
    // ambient
    const k = G.interior ? 0.85 : 1;
    this.hemi.color.setRGB(sky[0], sky[1], sky[2]);
    this.hemi.groundColor.setRGB(gnd[0], gnd[1], gnd[2]);
    this.hemi.intensity = (0.55 * (0.35 + day * 0.65) + night * 0.12) * k * (1 - 0.18 * this.rain);
    this.amb.intensity = (0.06 + night * 0.05 + this.rain * 0.12 + (G.interior ? 0.14 : 0)) * k;
    // weather: rain grays the sky, thickens fog, dims the sun (+ lightning flash)
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3.2);
      this.hemi.intensity += this.flash * 1.4;
      this.amb.intensity += this.flash * 0.9;
    }
    const R = this.rain;
    u.uCloudK.value = R;
    if (R > 0.001) {
      const gr = 0.5 * R;
      u.uSkyTop.value.setRGB(top[0] * (1 - gr) + 0.42 * gr, top[1] * (1 - gr) + 0.45 * gr, top[2] * (1 - gr) + 0.5 * gr);
      u.uSkyBot.value.setRGB(bot[0] * (1 - gr) + 0.5 * gr, bot[1] * (1 - gr) + 0.53 * gr, bot[2] * (1 - gr) + 0.57 * gr);
      this.fog.color.setRGB(fog[0] * (1 - gr) + 0.56 * gr, fog[1] * (1 - gr) + 0.59 * gr, fog[2] * (1 - gr) + 0.63 * gr);
    } else {
      this.fog.color.setRGB(fog[0], fog[1], fog[2]);
    }
    this.fog.density = den * (1 + 1.15 * R) * (G.interior ? 0.1 : 1);
  }

  /* shadow camera follows player with tight ortho frustum */
  setupShadow(quality) {
    const sizes = [0, 1024, 2048];
    let size = sizes[G.shadowQ] || 1024;
    if (quality.soft) size = Math.min(size, 1024);
    if (G.shadowQ === 0) { this.sun.castShadow = false; return; }
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(size, size);
    const c = this.sun.shadow.camera;
    c.left = -this.shadowCam.ext; c.right = this.shadowCam.ext;
    c.top = this.shadowCam.ext; c.bottom = -this.shadowCam.ext;
    c.near = 20; c.far = 420;
    c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
  }
}
