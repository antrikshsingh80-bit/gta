/* Missions — the original 8-mission chain (coords unchanged). */
import { G, P, W, entities, TAU, rnd, dist2d } from '../core/state.js';
import { spawnNPC } from '../entities/npc.js';
import { setMarker } from './pickups.js';
import { toast, showTitle, sub, cashFx } from './hud.js';
import { sfx } from '../core/audio.js';

export function initMissions() {
  G.mission = {
    idx: 0, cp: 0, started: false, spawned: false, tDelay: 0, npcs: [],
    list: [
      {
        type: 'goto', title: 'WELCOME TO LOS SANTOS',
        text: 'Head to your safehouse — the yellow marker on the map.', pos: [96, 0, 24], reward: 100
      },
      {
        type: 'steal', title: 'GET WHEELS',
        text: 'Steal any car (press F next to one) and deliver it to the gas station marker.',
        pos: [214, 0, 86], reward: 750
      },
      {
        type: 'kill', title: 'TERRITORY',
        text: 'Three Vagos gangbangers are holding the block at the marker. Take them out.',
        pos: [156, 0, -164], count: 3, reward: 1500, gang: true
      },
      {
        type: 'race', title: 'STREET RACE',
        text: 'Get in a car and hit all 6 checkpoints. Timer starts when you pass the first one.',
        cps: [[0, 64], [128, 64], [192, 0], [128, -64], [0, -64], [-128, 0]], reward: 1800
      },
      {
        type: 'goto', title: 'HOUSE CALLS',
        text: 'Pick up the package at the hospital.', pos: [0, 0, 0], hosp: true, reward: 600
      },
      {
        type: 'kill', title: 'THE ENFORCER',
        text: 'A rival enforcer is holed up at the marker. He is heavily armed — be careful.',
        pos: [-164, 0, -164], count: 1, reward: 2500, boss: true, gang: true
      },
      {
        type: 'stealpolice', title: 'EVIDENCE',
        text: 'Boost a POLICE CRUISER and bring it back to your safehouse.',
        pos: [96, 0, 24], reward: 3000
      },
      {
        type: 'kill', title: 'RUN THE CITY',
        text: 'Finish the crew posted in the park. This is your city now.',
        pos: [-100, 0, 160], count: 4, reward: 5000, gang: true, aggro: true
      }
    ]
  };
  G.raceT = 0;
}
function missionCurrent() { return G.mission.list[G.mission.idx]; }
export function setupMission() {
  const m = missionCurrent();
  if (m && m.hosp) m.pos = [W.hosp[0], 0, W.hosp[2] + 4];
  G.mission.cp = 0;
  G.mission.started = false;
  G.mission.spawned = false;
  if (!m) { setMarker(null); G.gpsTarget = null; return; }
  showTitle(m.title);
  sub(m.text, 6);
  if (m.type === 'race') { setMarker([m.cps[0][0], 0, m.cps[0][1]], [1, 0.85, 0.1]); G.gpsTarget = [m.cps[0][0], m.cps[0][1]]; }
  else if (m.type === 'kill') { setMarker(m.pos, [1, 0.25, 0.2]); G.gpsTarget = [m.pos[0], m.pos[2]]; }
  else { setMarker(m.pos, [1, 0.85, 0.1]); G.gpsTarget = [m.pos[0], m.pos[2]]; }
}
function missionComplete() {
  const m = missionCurrent();
  G.money += m.reward;
  G.missionsDone++;
  sfx('mission');
  cashFx('+$' + m.reward);
  toast('MISSION PASSED!  +$' + m.reward);
  showTitle('MISSION PASSED');
  G.mission.idx++;
  G.mission.tDelay = 2.5;
  setMarker(null);
  G.gpsTarget = null;
  if (m.gang) for (const n of entities.npcs) if (n.gang && n.state !== 'dead') n.removed = true;
  if (G.mission.idx >= G.mission.list.length) {
    setTimeout(() => { toast('You own the city. FREE ROAM unlocked.'); }, 3000);
  }
}
function spawnGang(m) {
  G.mission.spawned = true;
  G.mission.npcs = [];
  for (let i = 0; i < (m.count || 3); i++) {
    const a = i / (m.count || 3) * TAU;
    const p = [m.pos[0] + Math.cos(a) * rnd(3, 7), 0, m.pos[2] + Math.sin(a) * rnd(3, 7)];
    const n = spawnNPC(p, {
      gang: true, hostile: true, weapon: m.boss && i === 0 ? 'rifle' : 'pistol',
      hp: m.boss && i === 0 ? 320 : 110, boss: m.boss && i === 0,
      shirt: m.boss && i === 0 ? 0x151517 : undefined,
      yaw: Math.atan2(P.pos[0] - p[0], P.pos[2] - p[2])
    });
    n.aggro = !!m.aggro;
    G.mission.npcs.push(n);
  }
}
export function updateMissions(dt) {
  if (!G.mission) return;
  if (G.mission.tDelay > 0) {
    G.mission.tDelay -= dt;
    if (G.mission.tDelay <= 0) setupMission();
    return;
  }
  const m = missionCurrent();
  if (!m) return;
  // keep GPS fresh
  if (m.type === 'race' && G.mission.started && G.mission.cp < m.cps.length) {
    const cp = m.cps[G.mission.cp];
    G.gpsTarget = [cp[0], cp[1]];
  } else if (m.type === 'goto' || m.type === 'steal' || m.type === 'stealpolice') {
    G.gpsTarget = [m.pos[0], m.pos[2]];
  }
  if (m.type === 'goto') {
    const d = dist2d(P.pos[0], P.pos[2], m.pos[0], m.pos[2]);
    if (d < 3.2 && !G.dead) missionComplete();
  } else if (m.type === 'steal') {
    if (!P.inCar) {
      setMarker(m.pos, [1, 0.85, 0.1]);
      if (G.frame % 180 === 0) sub('Find a car and press F to steal it.', 3);
    } else {
      const d = dist2d(P.inCar.pos[0], P.inCar.pos[2], m.pos[0], m.pos[2]);
      if (d < 6.5) missionComplete();
    }
  } else if (m.type === 'stealpolice') {
    if (!P.inCar || !P.inCar.police) {
      setMarker(m.pos, [1, 0.85, 0.1]);
      if (G.frame % 240 === 0) sub('You need a POLICE cruiser — steal one (they spawn when wanted).', 4);
    } else {
      const d = dist2d(P.inCar.pos[0], P.inCar.pos[2], m.pos[0], m.pos[2]);
      if (d < 6.5) missionComplete();
    }
  } else if (m.type === 'kill') {
    if (!G.mission.spawned) {
      const d = dist2d(P.pos[0], P.pos[2], m.pos[0], m.pos[2]);
      if (d < 55) spawnGang(m);
      else setMarker(m.pos, [1, 0.25, 0.2]);
    } else {
      let alive = 0;
      for (const n of G.mission.npcs) {
        if (!n.removed && n.state !== 'dead') alive++;
      }
      for (const n of G.mission.npcs) {
        if (n.removed || n.state === 'dead') continue;
        if (dist2d(n.pos[0], n.pos[2], P.pos[0], P.pos[2]) < 34) n.aggro = true;
      }
      if (alive === 0) missionComplete();
      else if (G.frame % 150 === 0) {
        sub((m.boss ? 'Enforcer alive. ' : 'Targets remaining: ' + alive + '. '), 2.5);
        let best = null, bd = 1e9;
        for (const n of G.mission.npcs) {
          if (n.removed || n.state === 'dead') continue;
          const d = dist2d(n.pos[0], n.pos[2], P.pos[0], P.pos[2]);
          if (d < bd) { bd = d; best = n; }
        }
        if (best) { setMarker([best.pos[0], 0, best.pos[2]], [1, 0.25, 0.2]); G.gpsTarget = [best.pos[0], best.pos[2]]; }
      }
    }
  } else if (m.type === 'race') {
    if (!G.mission.started) {
      if (P.inCar) {
        const d = dist2d(P.inCar.pos[0], P.inCar.pos[2], m.cps[0][0], m.cps[0][1]);
        if (d < 9) {
          G.mission.started = true;
          G.mission.cp = 1;
          G.raceT = 0;
          sub('GO! Checkpoint 2 of 6', 2);
          setMarker([m.cps[1][0], 0, m.cps[1][1]], [1, 0.85, 0.1]);
          G.gpsTarget = [m.cps[1][0], m.cps[1][1]];
          sfx('pickup');
        }
      } else if (G.frame % 200 === 0) sub('Get in a car to start the race.', 3);
    } else {
      G.raceT += dt;
      const cp = m.cps[G.mission.cp];
      if (cp) {
        setMarker([cp[0], 0, cp[1]], [1, 0.85, 0.1]);
        const ref = P.inCar ? P.inCar.pos : P.pos;
        const d = dist2d(ref[0], ref[2], cp[0], cp[1]);
        if (d < 9) {
          G.mission.cp++;
          sfx('pickup');
          if (G.mission.cp >= m.cps.length) {
            sub('Finish! Time: ' + G.raceT.toFixed(1) + 's', 4);
            missionComplete();
          } else {
            sub('Checkpoint ' + (G.mission.cp + 1) + ' of 6', 1.6);
          }
        }
      }
    }
  }
}
