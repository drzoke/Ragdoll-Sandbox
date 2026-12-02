import * as THREE from 'three';
import { ZOMBIE_SKIN } from '../ragdoll/ragdoll.js';
import { batch, setDrawMaterial } from '../ragdoll/batcher.js';
import { rand } from '../core/util.js';

/**
 * VS Undead's acid zombie: a bloated, glowing yellow-green zombie full of acid. When it dies it
 * bursts, and the acid it was full of lies on the ground in a pool for a while. Standing in it
 * burns you (zombies don't mind).
 *
 * The host decides which zombies are acid ones and when one bursts; every game draws the pools
 * and hurts its own player in them.
 */
export const ACID_SKIN = ZOMBIE_SKIN.clone();
ACID_SKIN.color.set(0xc8f07a);
ACID_SKIN.emissive = new THREE.Color(0x4f8a0c);
ACID_SKIN.emissiveIntensity = 0.55;
ACID_SKIN.roughness = 0.45;
const ACID_JOINT = new THREE.MeshStandardMaterial({ color: 0x55721a, emissive: 0x3a7008, emissiveIntensity: 0.6, roughness: 0.4 });
const BOIL = new THREE.MeshStandardMaterial({ color: 0xd8ff6a, emissive: 0x9cff20, emissiveIntensity: 1.6, roughness: 0.25 });
const ACID_EYE = new THREE.MeshStandardMaterial({ color: 0xe8ff9a, emissive: 0xa8ff30, emissiveIntensity: 2.4 });
const BOIL_GEO = new THREE.SphereGeometry(1, 8, 6);
// [part, x, y, z, size]: blisters on the belly, chest, back and arms
const BOILS = [
  ['abdomen', 0.06, 0.02, 0.088, 0.032], ['abdomen', -0.08, -0.04, 0.084, 0.026], ['abdomen', 0.0, 0.06, 0.09, 0.022], ['abdomen', -0.11, 0.05, 0.06, 0.02],
  ['chest', 0.1, 0.05, 0.106, 0.028], ['chest', -0.05, -0.06, 0.105, 0.024], ['chest', 0.03, 0.08, -0.104, 0.03], ['chest', -0.12, 0.02, -0.1, 0.022],
  ['pelvis', 0.08, 0.03, 0.095, 0.02], ['upperArmL', 0.0, 0.02, 0.05, 0.02], ['upperArmR', 0.0, -0.04, 0.05, 0.022], ['head', 0.07, 0.04, 0.07, 0.018],
];
export const ACID_POOL = { radius: 2.3, life: 12, dps: 9 };

/** Make a zombie an acid one (every game: the host's zombie, and a friend's copy of it). */
export function makeAcid(r) {
  if (r.acid) return;
  r.acid = true;
  for (const p of Object.values(r.parts)) {
    setDrawMaterial(p.mesh, ACID_SKIN); p.mesh.userData.baseMat = ACID_SKIN;
    if (p.ball) { setDrawMaterial(p.ball, ACID_JOINT); p.ball.userData.baseMat = ACID_JOINT; }
  }
  for (const e of r.eyes || []) setDrawMaterial(e, ACID_EYE);
  r.boils = [];
  for (const [name, x, y, z, s] of BOILS) {
    const part = r.parts[name];
    if (!part) continue;
    const m = new THREE.Mesh(BOIL_GEO, BOIL);
    m.scale.set(s, s * 0.8, s);
    m.position.set(x, y, z);
    m.userData = { ragdoll: r, part: name, surface: 'flesh' };
    part.group.add(m);
    batch(m, r.root);
    r.boils.push(m);
  }
}

function poolTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(190,255,90,0.95)'); gr.addColorStop(0.55, 'rgba(150,235,50,0.8)'); gr.addColorStop(0.85, 'rgba(90,170,20,0.45)'); gr.addColorStop(1, 'rgba(60,120,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  // a ragged edge and a few darker blotches
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2, d = 50 + Math.random() * 12;
    g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 6 + Math.random() * 9, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 10; i++) {
    g.fillStyle = `rgba(80,140,10,${0.15 + Math.random() * 0.2})`;
    g.beginPath(); g.arc(30 + Math.random() * 68, 30 + Math.random() * 68, 4 + Math.random() * 8, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const BUBBLE = new THREE.MeshStandardMaterial({ color: 0xcfff70, emissive: 0x8ce020, emissiveIntensity: 1.2, roughness: 0.2, transparent: true, opacity: 0.85 });
const BUBBLE_GEO = new THREE.SphereGeometry(1, 8, 6);

export class AcidPools {
  constructor(mode) {
    this.mode = mode;
    this.G = mode.G;
    this.pools = [];
    this.tex = poolTexture();
    this.geo = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    this.lights = [0, 1].map(() => { const L = new THREE.PointLight(0x9cff30, 0, 7, 1.6); this.G.scene.add(L); return L; });
    this.hurtT = 0; this.hissT = 0;
  }

  /** Every game: an acid zombie burst at (x, z). */
  burst(x, z) {
    const G = this.G;
    const y = G.map.groundAt ? G.map.groundAt(x, z, 2) : 0;
    const P = G.gore.particles;
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, s = rand(1, 4.5);
      P.spawn(x, y + 1.1, z, Math.cos(a) * s, rand(1, 5), Math.sin(a) * s, { size: rand(0.02, 0.05), life: rand(0.8, 1.5), color: [0.55, 1.35, 0.12], kind: 2 });
    }
    for (let i = 0; i < 8; i++) this.mode.smoke.puff(new THREE.Vector3(x + rand(-0.5, 0.5), y + 0.8, z + rand(-0.5, 0.5)), new THREE.Vector3(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)), { size: 0.5, grow: 2.6, life: 2.4, opacity: 0.35, color: 0x8ac040 });
    const d = G.player.pos.distanceTo(new THREE.Vector3(x, y, z));
    G.audio.play('acidBurst', Math.min(1.2, 14 / (d + 6)));
    this.add(x, y, z);
  }

  add(x, y, z) {
    const mat = new THREE.MeshStandardMaterial({ map: this.tex, color: 0xffffff, emissive: 0x7fd020, emissiveMap: this.tex, emissiveIntensity: 0.9, transparent: true, depthWrite: false, roughness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(this.geo, mat);
    m.position.set(x, y + 0.025, z);
    m.rotation.y = Math.random() * Math.PI * 2;
    m.scale.setScalar(0.1);
    m.renderOrder = 2;
    this.G.scene.add(m);
    const bubbles = [];
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(BUBBLE_GEO, BUBBLE);
      b.visible = false;
      this.G.scene.add(b);
      bubbles.push({ m: b, t: rand(0, 1), dur: rand(0.6, 1.2), x: 0, z: 0, s: 0 });
    }
    this.pools.push({ x, y, z, m, mat, bubbles, t: 0 });
    while (this.pools.length > 8) this.drop(this.pools[0]);
  }

  drop(p) {
    this.G.scene.remove(p.m);
    p.mat.dispose();
    for (const b of p.bubbles) this.G.scene.remove(b.m);
    this.pools.splice(this.pools.indexOf(p), 1);
  }

  clear() {
    while (this.pools.length) this.drop(this.pools[0]);
    for (const L of this.lights) L.intensity = 0;
  }

  /** How much acid is under (x, z): 0 none, 1 in the middle of a fresh pool. */
  at(x, z) {
    let k = 0;
    for (const p of this.pools) {
      const R = ACID_POOL.radius * p.m.scale.x;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < R * 0.92) k = Math.max(k, p.fade);
    }
    return k;
  }

  update(dt) {
    const { life, radius } = ACID_POOL;
    for (const p of [...this.pools]) {
      p.t += dt;
      if (p.t > life) { this.drop(p); continue; }
      const grow = Math.min(1, p.t / 0.5);
      p.m.scale.setScalar(radius * Math.max(0.05, grow * (2 - grow)) * (1 - 0.15 * Math.max(0, (p.t - life + 3) / 3)));
      p.fade = Math.min(1, (life - p.t) / 2.5);
      p.mat.opacity = 0.95 * p.fade;
      p.mat.emissiveIntensity = 0.7 + 0.25 * Math.sin(p.t * 3.1 + p.x);
      // bubbles rise, swell and pop
      for (const b of p.bubbles) {
        b.t += dt / b.dur;
        if (b.t >= 1) {
          b.t = 0; b.dur = rand(0.6, 1.3);
          const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius * 0.8 * p.m.scale.x / radius;
          b.x = p.x + Math.cos(a) * d * radius; b.z = p.z + Math.sin(a) * d * radius; b.s = rand(0.025, 0.06);
          b.m.visible = p.fade > 0.2 && Math.random() < 0.8;
        }
        b.m.position.set(b.x, p.y + 0.02 + b.t * 0.03, b.z);
        b.m.scale.setScalar(b.s * Math.sin(b.t * Math.PI) * p.fade + 0.001);
      }
    }
    // the two newest pools light up the ground around them
    const lit = this.pools.slice(-2);
    this.lights.forEach((L, i) => {
      const p = lit[i];
      L.intensity = p ? 3.2 * p.fade * (0.85 + 0.15 * Math.sin(p.t * 5 + i)) : 0;
      if (p) L.position.set(p.x, p.y + 0.6, p.z);
    });
    // my own player: it burns while you stand in it
    const G = this.G, V = G.vitals, P = G.player.pos;
    this.hurtT -= dt; this.hissT -= dt;
    if (!V.dead && this.pools.length && P.y < (G.map.groundAt ? G.map.groundAt(P.x, P.z, P.y + 0.5) : 0) + 0.35) {
      const k = this.at(P.x, P.z);
      if (k > 0 && this.hurtT <= 0) {
        this.hurtT = 0.5;
        V.hurt(ACID_POOL.dps * 0.5 * (0.5 + 0.5 * k), { kind: 'acid', quiet: this.hissT > 0 });
        if (this.hissT <= 0) { this.hissT = 1.1; G.audio.play('sizzle', 0.8); }
      }
    }
  }
}
