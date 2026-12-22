/* Boot + main loop */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { G, P, CAM, W, entities, MOUSE, KEYS, clamp, dist2d } from './core/state.js';
import { initWeather, updateWeather, initRain, forceWeather, WTH } from './core/weather.js';
import { buildAllTextures, initFacadeMats, setNightFactor } from './core/textures.js';
import { initInput, tryLock } from './core/input.js';
import { sfx } from './core/audio.js';
import { Sky } from './core/sky.js';
import { WorldBuilder } from './world/geo.js';
import { generateWorld, bindTrafficLights, updateTrafficLights } from './world/city.js';
import { buildTerrain } from './world/terrain.js';
import { buildHuman, poseHuman, attachHumanWeapons, setHumanWeapon } from './entities/human.js';
import { attachCarScene, updateCars, updateCarVisuals, initialCars, loadCarModels } from './entities/vehicle.js';
import { attachNPCHumanScene, updateNPCs, maintainNPCs, initialPeds, damageNPC, killNPC } from './entities/npc.js';
import { initFx, updateFx, handleCombat, updateProjectiles, updateWanted } from './systems/combat.js';
import { initPickups, updatePickups, bindCam } from './systems/pickups.js';
import { initHUD, updateHUD, drawBigMap } from './systems/hud.js';
import { initGame, togglePause, updateAudioDrivers, refreshBigMap, updateInteractPrompt } from './systems/game.js';
import { initMissions, updateMissions } from './systems/missions.js';
import { updatePlayer, updateCamera, updateLook } from './systems/player.js';

const $ = id => document.getElementById(id);
let renderer, scene, camera, composer, bloomPass, sky, quality;
let playerMesh = null;
let last = performance.now();

function detectSoftGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    return /swiftshader|software|llvmpipe/i.test(String(r));
  } catch (e) { return false; }
}

async function boot() {
  const setLoad = (p, txt) => {
    $('loadfill').style.width = Math.round(p * 100) + '%';
    if (txt) $('loadtxt').textContent = txt;
  };
  const yieldFrame = () => new Promise(r => setTimeout(r, 16));

  setLoad(0.04, 'DETECTING RENDERER…');
  quality = { soft: detectSoftGL() };
  // population tiers: software renderers keep the light budget; real GPUs get the
  // "living city" density (hundreds of peds + heavier traffic), filled in gradually
  G.pedTarget = quality.soft ? 90 : 220;
  G.pedInitial = quality.soft ? 46 : 70;
  G.trafficTarget = quality.soft ? 26 : 55;
  G.pedFast = quality.soft ? 1 : 3;   // spawn burst/cadence multiplier
  await yieldFrame();

  setLoad(0.1, 'PAINTING PBR TEXTURES…');
  buildAllTextures();
  initFacadeMats();
  await yieldFrame();

  setLoad(0.2, 'LOADING VEHICLE MODELS…');
  G.carModels = await loadCarModels().catch(() => 0);
  await yieldFrame();

  setLoad(0.3, 'STARTING RENDERER…');
  const canvas = $('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !quality.soft, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.soft ? 0.55 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = quality.soft ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 1400);
  camera.position.set(0, 4, -8);
  await yieldFrame();

  setLoad(0.42, 'GENERATING CITY…');
  const wb = new WorldBuilder();
  generateWorld(wb);
  await yieldFrame();

  setLoad(0.6, 'GENERATING BEACH, HILLS & AIRPORT…');
  buildTerrain(wb);
  await yieldFrame();

  setLoad(0.72, 'BAKING GEOMETRY…');
  const meshes = wb.build(scene);
  bindTrafficLights(meshes);
  await yieldFrame();

  setLoad(0.8, 'RAISING THE SKY…');
  sky = new Sky(scene, quality);
  G.__soft = !!quality.soft;
  initWeather();
  initRain(scene);
  sky.setupShadow(quality);
  window.__applyShadow = () => {
    renderer.shadowMap.enabled = G.shadowQ > 0;
    sky.setupShadow(quality);
    scene.traverse(o => { if (o.material && o.material.needsUpdate !== undefined) o.material.needsUpdate = true; });
  };
  window.__applyDraw = () => { /* fog + entity cull read G.drawDist live */ };
  window.__applyBloom = () => { if (bloomPass) bloomPass.enabled = G.bloom === 1 && !quality.soft; };

  setLoad(0.86, 'SPAWNING LIFE…');
  if (W.spawn) { P.pos = [W.spawn[0], 0.15, W.spawn[2]]; }
  P.camYaw = Math.PI; P.camPitch = -0.12; P.yaw = Math.PI;
  initFx(scene);
  initPickups(scene);
  attachCarScene(scene);
  attachNPCHumanScene(scene);
  bindCam(CAM.pos);
  playerMesh = buildHuman({ shirt: 0x35404e, pants: 0x23262c });
  attachHumanWeapons(playerMesh, ['pistol', 'smg', 'shotgun', 'rifle', 'rocket']);
  scene.add(playerMesh);
  window.__pm = playerMesh;
  window.__setOutfit = (shirt, pants) => {
    if (playerMesh) scene.remove(playerMesh);
    playerMesh = buildHuman({ shirt, pants });
    attachHumanWeapons(playerMesh, ['pistol', 'smg', 'shotgun', 'rifle', 'rocket']);
    scene.add(playerMesh);
  };
  await yieldFrame();

  setLoad(0.93, 'LOADING HUD…');
  initHUD();
  initInput(canvas);
  initGame();
  initMissions();
  // living city: fill population immediately so the world is alive from frame 1
  initialPeds(G.pedInitial || 46);
  initialCars();
  if (quality.soft) { G.bloom = 0; $('setBloom').value = '0'; }
  await yieldFrame();

  // postprocessing
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.7, 0.86);
  bloomPass.enabled = G.bloom === 1 && !quality.soft;
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  composer.setSize(window.innerWidth, window.innerHeight);

  setLoad(1, 'READY');
  window.__CC = { G, P, CAM, W, entities, MOUSE, THREE, scene, get sky() { return sky; }, get renderer() { return renderer; }, get weather() { return WTH; }, forceWeather, damageNPC, killNPC };
  $('playbtn').style.display = 'block';
  $('playbtn').onclick = () => {
    G.started = true;
    $('load').style.display = 'none';
    $('hud').classList.remove('hidden');
    sfx('blip');
    tryLock();
    setupMissionSafe();
  };
  window.addEventListener('resize', onResize);
  requestAnimationFrame(loop);
}
function setupMissionSafe() {
  import('./systems/missions.js').then(m => m.setupMission());
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  if (composer) composer.setSize(w, h);
  if (bloomPass) bloomPass.resolution.set(w, h);
}

let fpsAcc = 0, fpsN = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.08) dt = 0.08;         // clamp for stability
  if (dt <= 0) dt = 0.0001;
  G.frame++;

  if (G.started && !G.paused) {
    updateLook(dt);
    updatePlayer(dt);
    updateCamera(dt);
    updateCars(dt);
    maintainNPCs();
    updateNPCs(dt);
    updateMissions(dt);
  updateInteractPrompt(dt);
    updateWanted(dt);
    updatePickups(dt);
    handleCombat(dt);
    updateProjectiles(dt);
    updateFx(dt);
    updateAudioDrivers(dt);
    updateTrafficLights();

    // player body
    const inCar = !!P.inCar;
    playerMesh.visible = !inCar && !G.dead;
    if (playerMesh.visible) {
      const phase = P.speed > 0.4 ? clamp(P.speed / 7.4, 0, 1) : 0;
      poseHuman(playerMesh, {
        phase, speed: P.speed, t: P.walkPhase,
        aim: P.aim ? 1 : 0, crouch: P.crouch ? 1 : 0,
        air: P.onGround ? 0 : 1, fire: P.recoil
      });
      setHumanWeapon(playerMesh, P.weaponOrder[P.wIdx]);   // 'fists' hides everything
      playerMesh.position.set(P.pos[0], P.pos[1], P.pos[2]);
      playerMesh.rotation.y = P.yaw;
    }
  }

  // sky + lighting (runs even while paused so scene stays lit)
  // interior detection (drives lighting + hides rain indoors)
  G.interior = false;
  for (const r of W.interiors) {
    if (P.pos[0] > r.x0 && P.pos[0] < r.x1 && P.pos[2] > r.z0 && P.pos[2] < r.z1) { G.interior = true; break; }
  }
  sky.update(dt, CAM.pos);
  sky.__camPos = CAM.pos;
  updateWeather(dt, sky);
  setNightFactor(sky.state.night);
  updateTrafficLights();

  // camera
  camera.fov = CAM.fov;
  camera.updateProjectionMatrix();
  camera.position.set(CAM.pos[0], CAM.pos[1], CAM.pos[2]);
  camera.lookAt(CAM.pos[0] + CAM.fwd[0], CAM.pos[1] + CAM.fwd[1], CAM.pos[2] + CAM.fwd[2]);

  // entity visibility / visuals
  updateCarVisuals(dt, CAM.pos);

  // render
  if (composer && bloomPass && bloomPass.enabled) composer.render();
  else renderer.render(scene, camera);

  if (G.started && !G.paused) {
    updateHUD(dt);
    refreshBigMap();
  }

  // fps
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { G.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
}

boot().catch(err => {
  console.error(err);
  const t = $('loadtxt');
  if (t) t.textContent = 'ERROR: ' + err.message;
});
