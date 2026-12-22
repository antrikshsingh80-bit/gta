/* =========================================================================
   SHOPS — Ammu-Nation, clothing, food, 24/7, hospital, police desk,
   garage services, concierge. HTML panel + purchase logic.
   ========================================================================= */
import { G, P, rndInt, pick } from '../core/state.js';
import { sfx } from '../core/audio.js';
import { toast, showHint } from './hud.js';

const OUTFITS = [
  { name: 'Street Gray',  shirt: 0x35404e, pants: 0x23262c },
  { name: 'Green Tracksuit', shirt: 0x2e7d4f, pants: 0x1b1f26 },
  { name: 'Dark Suit',    shirt: 0x1c2430, pants: 0x141922 },
  { name: 'White Tee',    shirt: 0xe8e8e8, pants: 0x3a4a66 },
  { name: 'Red Flannel',  shirt: 0xa33327, pants: 0x2b2b30 },
  { name: 'Gold Jacket',  shirt: 0xc9a227, pants: 0x1f2430 },
  { name: 'Navy Hoodie',  shirt: 0x27406b, pants: 0x30343c },
  { name: 'Camo Street',  shirt: 0x5a6b3f, pants: 0x2f342b }
];

let active = null;   // current shop descriptor
let garageCar = null;

function $(id) { return document.getElementById(id); }

/* ---------------- item catalogues ---------------- */
function itemsFor(type) {
  switch (type) {
    case 'weapons': return [
      { id: 'smg', label: 'Micro SMG', note: '30-round mag, full ammo', price: 1500, en: () => !P.weapons.smg.owned, buy: () => { P.weapons.smg.owned = true; P.weapons.smg.mag = P.weapons.smg.clip; P.weapons.smg.ammo += 90; } },
      { id: 'shotgun', label: 'Pump Shotgun', note: '8-shell mag, full ammo', price: 1200, en: () => !P.weapons.shotgun.owned, buy: () => { P.weapons.shotgun.owned = true; P.weapons.shotgun.mag = P.weapons.shotgun.clip; P.weapons.shotgun.ammo += 32; } },
      { id: 'rifle', label: 'Assault Rifle', note: '24-round mag, full ammo', price: 3500, en: () => !P.weapons.rifle.owned, buy: () => { P.weapons.rifle.owned = true; P.weapons.rifle.mag = P.weapons.rifle.clip; P.weapons.rifle.ammo += 96; } },
      { id: 'rocket', label: 'Rocket Launcher', note: '1 tube + 5 rockets', price: 8000, en: () => !P.weapons.rocket.owned, buy: () => { P.weapons.rocket.owned = true; P.weapons.rocket.mag = 1; P.weapons.rocket.ammo += 5; } },
      { id: 'ammo', label: 'Ammo Restock', note: '+3 clips for every owned gun', price: 350, en: () => true, buy: () => { for (const k of ['pistol', 'smg', 'shotgun', 'rifle']) { const w = P.weapons[k]; if (w.owned) w.ammo += w.clip * 3; } } },
      { id: 'armor', label: 'Body Armor', note: '+100 armor', price: 500, en: () => P.armor < 100, buy: () => { P.armor = 100; } },
      { id: 'nades', label: 'Grenades ×2', note: 'Frag grenades', price: 200, en: () => true, buy: () => { P.grenades += 2; } }
    ];
    case 'clothes': return OUTFITS.map((o, i) => ({
      id: 'fit' + i, label: o.name, note: i === (P.outfit | 0) ? 'Worn' : 'Outfit',
      price: i === (P.outfit | 0) ? 0 : 75,
      en: () => true,
      buy: () => { P.outfit = i; if (window.__setOutfit) window.__setOutfit(o.shirt, o.pants); }
    }));
    case 'food': return [
      { id: 'burger', label: 'Burger + Fries', note: '+35 health', price: 20, en: () => P.hp < 100, buy: () => { P.hp = Math.min(100, P.hp + 35); } },
      { id: 'shake', label: 'Protein Shake', note: '+20 health', price: 12, en: () => P.hp < 100, buy: () => { P.hp = Math.min(100, P.hp + 20); } },
      { id: 'soda', label: 'Sprunk Soda', note: 'Just a refreshment', price: 4, en: () => true, buy: () => { } }
    ];
    case 'mart': return [
      { id: 'armor2', label: 'Security Vest', note: '+50 armor', price: 300, en: () => P.armor < 100, buy: () => { P.armor = Math.min(100, P.armor + 50); } },
      { id: 'medkit', label: 'First Aid Kit', note: '+50 health', price: 90, en: () => P.hp < 100, buy: () => { P.hp = Math.min(100, P.hp + 50); } },
      { id: 'ammo2', label: 'Pistol Ammo', note: '+36 reserve', price: 120, en: () => true, buy: () => { P.weapons.pistol.ammo += 36; } },
      { id: 'nades2', label: 'Fireworks', note: '+1 grenade', price: 60, en: () => true, buy: () => { P.grenades += 1; } }
    ];
    case 'hospital': return [
      { id: 'heal', label: 'Full Treatment', note: 'Restore health to 100', price: 200, en: () => P.hp < 100, buy: () => { P.hp = 100; } },
      { id: 'armorh', label: 'Trauma Vest', note: '+60 armor', price: 350, en: () => P.armor < 100, buy: () => { P.armor = Math.min(100, P.armor + 60); } }
    ];
    case 'police': return [
      { id: 'evidence', label: 'Evidence Locker', note: G.evidenceTaken ? 'Already emptied' : 'Confiscated vest — free', price: G.evidenceTaken ? -1 : 0, en: () => !G.evidenceTaken, buy: () => { G.evidenceTaken = true; P.armor = 100; } }
    ];
    case 'garage': return [
      { id: 'repair', label: 'Full Repair', note: 'Fix all vehicle damage', price: 120, en: () => garageCar && garageCar.hp < 100, buy: () => { garageCar.hp = 100; garageCar.burnt = false; garageCar.smokeT = 0; } },
      { id: 'respray', label: 'Respray', note: 'Fresh paint job', price: 60, en: () => !!garageCar, buy: () => { const c = [rndInt(30, 255), rndInt(30, 255), rndInt(30, 255)]; garageCar.color = c; garageCar.paintMat && garageCar.paintMat.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255); } },
      { id: 'tune', label: 'Performance Tune', note: '+15% accel & top speed', price: 600, en: () => garageCar && !garageCar.upg, buy: () => { garageCar.upg = 1; } },
      { id: 'fixtire', label: 'Nitro Fill', note: 'Fresh nitrous (visual purge)', price: 40, en: () => true, buy: () => { toast('Nitrous topped off'); } }
    ];
    case 'concierge': return [];
    default: return [];
  }
}

/* ---------------- panel ---------------- */
export function shopIsOpen() { return !!active; }
export function openShop(shop, car) {
  active = shop;
  garageCar = car || null;
  G.shopOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  const title = shop.label.split('—')[0].trim() || 'SHOP';
  $('shopTitle').textContent = title.toUpperCase();
  renderList();
  $('shop').classList.remove('hidden');
  sfx('blip');
}
export function closeShop() {
  active = null; garageCar = null;
  G.shopOpen = false;
  $('shop').classList.add('hidden');
  // hand the mouse back to the game
  const cv = document.querySelector('#c, canvas');
  if (cv && cv.requestPointerLock) { try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
}
function renderList() {
  const list = $('shopList');
  list.innerHTML = '';
  $('shopCash').textContent = '$' + Math.floor(G.money);
  const items = itemsFor(active ? active.type : '');
  if (!items.length) {
    const d = document.createElement('div');
    d.className = 'shop-empty';
    d.textContent = active && active.type === 'concierge'
      ? 'Welcome to Maze Tower. The elevator is at the back of the lobby.'
      : 'Nothing for sale here.';
    list.appendChild(d);
    return;
  }
  for (const it of items) {
    const row = document.createElement('button');
    row.className = 'shop-item';
    const afford = G.money >= it.price;
    const enabled = it.en();
    row.innerHTML = '<span class="si-name">' + it.label + '<i>' + it.note + '</i></span>' +
      '<span class="si-price">' + (it.price < 0 ? '—' : '$' + it.price) + '</span>';
    if (!enabled || !afford) row.classList.add('off');
    row.onclick = () => buy(it);
    list.appendChild(row);
  }
}
function buy(it) {
  if (!it.en()) { toast(it.id === 'evidence' ? 'The locker is empty' : 'Not available'); return; }
  if (G.money < it.price) { toast('Not enough cash — need $' + it.price); sfx('wantedDown', 0.5); return; }
  G.money -= it.price;
  it.buy();
  sfx('money');
  toast(it.label + (it.price > 0 ? ' — $' + it.price : ''));
  renderList();
}
export function applyOutfit(i) {
  i = i | 0;
  if (!OUTFITS[i]) i = 0;
  P.outfit = i;
  const o = OUTFITS[i];
  if (window.__setOutfit) window.__setOutfit(o.shirt, o.pants);
}

/* HUD money ticker while open */
export function tickShop() {
  if (active) $('shopCash').textContent = '$' + Math.floor(G.money);
}
