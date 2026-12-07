import * as THREE from 'three';
import { canvasTexture } from '../core/util.js';
import { batch, setDrawMaterial, drawMaterial } from '../ragdoll/batcher.js';

/**
 * VS Undead's elite zombies (the host decides which zombies are elites; every game dresses them):
 *
 *  scream  – the Screamer: pale, with a gaping black mouth. When it sees you it stops, throws its
 *            arms out and shrieks, and every zombie near it goes into a rage for a few seconds
 *            (faster, attacks more often, eyes burning red). Kill it first.
 *  crawl   – the Crawler: muddy and low in the grass, dragging its legs, but it pulls itself along
 *            fast with its arms. Hard to see coming and hard to hit.
 *  riot    – the Riot Zombie: carries a clear riot shield that stops pistol rounds and buckshot from
 *            the front (rifle rounds can get through, and enough hits break it). Go around it, or
 *            blow it up. It wears a helmet as well.
 */
export const SCREAM = { radius: 16, rage: 7, range: 22, every: [11, 16], time: 1.8 };
export const ELITE_NAMES = { scream: 'Screamer', crawl: 'Crawler', riot: 'Riot Zombie' };

/** Skin for an elite: a base colour with blotches, veins and dried blood. */
function skinTexture(base, blots, veins, blood) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const blot = (x, y, r, col) => { const grd = g.createRadialGradient(x, y, 0, x, y, r); grd.addColorStop(0, col); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2); };
    for (let i = 0; i < 46; i++) blot(Math.random() * w, Math.random() * h, 10 + Math.random() * 34, blots[i % blots.length]);
    g.strokeStyle = veins; g.lineWidth = 1.3;
    for (let i = 0; i < 22; i++) {
      let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += (Math.random() - 0.5) * 28; y += (Math.random() - 0.5) * 28; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < blood; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 5 + Math.random() * 14;
      g.fillStyle = `rgba(${80 + Math.random() * 40},${6 + Math.random() * 10},${6 + Math.random() * 8},${0.7 + Math.random() * 0.25})`;
      g.beginPath(); g.ellipse(x, y, r, r * (0.6 + Math.random() * 0.5), Math.random() * 3, 0, Math.PI * 2); g.fill();
      g.fillRect(x - 1.5, y, 3, r * (1 + Math.random() * 2));
    }
  });
}
// the screamer: corpse-pale with dark veins; the crawler: caked in mud from the grave
const SCREAM_SKIN = new THREE.MeshStandardMaterial({ map: skinTexture('#cfc8cf', ['rgba(150,140,160,.3)', 'rgba(220,215,225,.35)', 'rgba(120,100,120,.25)'], 'rgba(70,50,90,.5)', 7), roughness: 0.6, metalness: 0 });
const CRAWL_SKIN = new THREE.MeshStandardMaterial({ map: skinTexture('#5e5640', ['rgba(40,32,20,.5)', 'rgba(90,80,55,.35)', 'rgba(30,26,18,.45)'], 'rgba(30,24,16,.4)', 5), roughness: 1, metalness: 0 });
const SCREAM_JOINT = new THREE.MeshStandardMaterial({ color: 0x8c8090, roughness: 0.6 });
const SCREAM_EYE = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xc8dcff, emissiveIntensity: 2.2 });
const MAW = new THREE.MeshStandardMaterial({ color: 0x140205, roughness: 0.95 });
const CRAWL_JOINT = new THREE.MeshStandardMaterial({ color: 0x3f3a2a, roughness: 1 });
export const RAGE_EYE = new THREE.MeshStandardMaterial({ color: 0xff4030, emissive: 0xff1a08, emissiveIntensity: 3 });
const SPHERE = new THREE.SphereGeometry(1, 10, 8);

/** Dress a zombie as an elite (every game: the host's zombie, and a friend's copy of it). */
export function makeElite(r, kind) {
  if (!kind || r.elite) return;
  r.elite = kind;
  const skin = kind === 'scream' ? SCREAM_SKIN : kind === 'crawl' ? CRAWL_SKIN : null;
  const joint = kind === 'scream' ? SCREAM_JOINT : kind === 'crawl' ? CRAWL_JOINT : null;
  if (skin) {
    for (const p of Object.values(r.parts)) {
      setDrawMaterial(p.mesh, skin); p.mesh.userData.baseMat = skin;
      if (p.ball) { setDrawMaterial(p.ball, joint); p.ball.userData.baseMat = joint; }
    }
  }
  if (kind === 'scream') {
    for (const e of r.eyes || []) { setDrawMaterial(e, SCREAM_EYE); e.userData.eyeMat = SCREAM_EYE; }
    // the gaping mouth
    const m = new THREE.Mesh(SPHERE, MAW);
    m.scale.set(0.034, 0.05, 0.022);
    m.position.set(0, -0.045, 0.09);
    m.userData = { ragdoll: r, part: 'head', surface: 'flesh' };
    r.parts.head.group.add(m);
    batch(m, r.root);
  }
}

/** A screamer's shriek reached it: eyes burning red for a while (every game; the host also speeds it up). */
export function enrage(r, t = SCREAM.rage) {
  if (!r || r.removed || !r.health?.alive) return;
  r.rageT = t;
  if (!r.raging) {
    r.raging = true;
    for (const e of r.eyes || []) { e.userData.eyeMat ??= drawMaterial(e); setDrawMaterial(e, RAGE_EYE); }
  }
}

/** Every frame: the rage wearing off. */
export function updateRage(r, dt) {
  if (!r.raging) return;
  r.rageT -= dt;
  if (r.rageT > 0 && r.health?.alive) return;
  r.raging = false;
  for (const e of r.eyes || []) if (e.userData.eyeMat) setDrawMaterial(e, e.userData.eyeMat);
}
