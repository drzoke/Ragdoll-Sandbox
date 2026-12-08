import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from '../core/physics.js';
import { mergeGeometries } from './build.js';
import { rand } from '../core/util.js';

// Things on the maps that blow up or burn: red fuel barrels (a few bullets, a blast or a fire sets
// them off), wooden crates (they catch fire, burn for a while and fall in) and, on the highway,
// the gas pumps. Maps list them with map.hazard(kind, x, z). The host's game decides what blows
// and burns; the friends get each event (see onNet / remote).

const M = {
  red: new THREE.MeshStandardMaterial({ color: 0x9c1f18, roughness: 0.45, metalness: 0.55 }),
  redDark: new THREE.MeshStandardMaterial({ color: 0x5e130f, roughness: 0.5, metalness: 0.6 }),
  band: new THREE.MeshStandardMaterial({ color: 0xd6a51c, roughness: 0.6, metalness: 0.2 }),
  crate: new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 }),
  crateDark: new THREE.MeshStandardMaterial({ color: 0x5d4528, roughness: 0.9 }),
  char: new THREE.MeshStandardMaterial({ color: 0x1d1611, roughness: 1 }),
  pump: new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.5, metalness: 0.3 }),
  pumpRed: new THREE.MeshStandardMaterial({ color: 0xb02a1e, roughness: 0.5, metalness: 0.3 }),
  pumpDark: new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.5 }),
  screen: new THREE.MeshStandardMaterial({ color: 0x182018, emissive: 0x2c6a3a, emissiveIntensity: 0.8 }),
};
export const HAZARD_MATERIALS = M;

const P = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)) });
const mesh = (items, mat) => { const m = new THREE.Mesh(mergeGeometries(items), mat); m.castShadow = true; m.receiveShadow = true; return m; };

/** What each kind is: its size (for the colliders), how many hits it takes, what it does. */
const KIND = {
  barrel: { w: 0.6, h: 0.9, d: 0.6, hp: 3, blows: true, fuse: 2.6 },
  crate: { w: 0.85, h: 0.85, d: 0.85, hp: 0, burns: true, burnFor: 11 },
  pump: { w: 0.7, h: 1.7, d: 0.45, hp: 6, blows: true, fuse: 3.5, big: true },
};

export function buildBarrel() {
  const root = new THREE.Group();
  root.add(mesh([P(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 18), 0, 0.44, 0)], M.red));
  root.add(mesh([P(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 18), 0, 0.3, 0), P(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 18), 0, 0.6, 0),
    P(new THREE.CylinderGeometry(0.295, 0.295, 0.03, 18), 0, 0.875, 0), P(new THREE.CylinderGeometry(0.295, 0.295, 0.03, 18), 0, 0.015, 0),
    P(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), 0.16, 0.895, 0.04)], M.redDark));
  // the yellow warning band with a flame mark facing out
  root.add(mesh([P(new THREE.CylinderGeometry(0.292, 0.292, 0.13, 18, 1, true), 0, 0.45, 0)], M.band));
  return root;
}

export function buildCrate() {
  const root = new THREE.Group();
  const s = 0.85, e = 0.07;
  root.add(mesh([P(new THREE.BoxGeometry(s - 0.02, s - 0.02, s - 0.02), 0, s / 2, 0)], M.crate));
  const edges = [];
  for (const y of [e / 2, s - e / 2]) for (const z of [-1, 1]) edges.push(P(new THREE.BoxGeometry(s, e, e), 0, y, z * (s / 2 - e / 2 + 0.005)));
  for (const y of [e / 2, s - e / 2]) for (const x of [-1, 1]) edges.push(P(new THREE.BoxGeometry(e, e, s), x * (s / 2 - e / 2 + 0.005), y, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) edges.push(P(new THREE.BoxGeometry(e, s, e), x * (s / 2 - e / 2 + 0.005), s / 2, z * (s / 2 - e / 2 + 0.005)));
  // a diagonal brace on two sides
  for (const z of [-1, 1]) edges.push(P(new THREE.BoxGeometry(s * 1.2, e * 0.9, 0.03), 0, s / 2, z * (s / 2 + 0.01), 0, 0, Math.PI / 4));
  root.add(mesh(edges, M.crateDark));
  return root;
}

export function buildPump() {
  const root = new THREE.Group();
  root.add(mesh([P(new THREE.BoxGeometry(0.7, 0.12, 0.5), 0, 0.06, 0)], M.pumpDark));
  root.add(mesh([P(new THREE.BoxGeometry(0.6, 1.45, 0.38), 0, 0.84, 0)], M.pump));
  root.add(mesh([P(new THREE.BoxGeometry(0.62, 0.3, 0.4), 0, 1.55, 0), P(new THREE.BoxGeometry(0.62, 0.1, 0.4), 0, 0.55, 0)], M.pumpRed));
  root.add(mesh([P(new THREE.BoxGeometry(0.34, 0.2, 0.02), 0, 1.15, 0.2), P(new THREE.BoxGeometry(0.34, 0.2, 0.02), 0, 1.15, -0.2)], M.screen));
  // the nozzle in its holster and the hose hanging in a loop
  root.add(mesh([P(new THREE.BoxGeometry(0.06, 0.16, 0.08), 0.33, 0.95, 0), P(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), 0.36, 1.02, 0, 0, 0, 0.6),
    P(new THREE.TorusGeometry(0.22, 0.018, 5, 14, Math.PI), 0.33, 0.72, 0, 0, Math.PI / 2, Math.PI)], M.pumpDark));
  return root;
}

const build = (k) => (k === 'barrel' ? buildBarrel() : k === 'crate' ? buildCrate() : buildPump());
const _v = new THREE.Vector3();

export class Hazards {
  constructor({ scene, map, physics, audio, gore, explosives, ragdolls, player }) {
    Object.assign(this, { scene, map, physics, audio, gore, explosives, ragdolls, player });
    this.list = [];
    this.spots = [];
    this.host = true;
    this.tick = 0;
    this.onNet = null;      // host: an event for the friends
    this.ear = () => player.pos;
  }

  /** A new map: its barrels, crates and pumps. */
  load(spots) {
    this.clearAll();
    this.spots = (spots || []).map((s, i) => ({ ...s, i }));
    for (const s of this.spots) this.make(s);
  }

  /** Everything back as it was (Clean up; every VS Undead break). */
  reset() {
    for (const h of this.list) this.drop(h);
    this.list = [];
    for (const s of this.spots) this.make(s);
  }

  /** VS Undead, between waves: the ones that went up are back (the burning ones burn on). */
  restock() {
    this.list = this.list.filter((h) => !h.gone);
    for (const s of this.spots) if (!this.list.some((h) => h.i === s.i)) this.make(s);
    if (this.host) this.onNet?.({ a: 'r' });
  }

  clearAll() { for (const h of this.list) this.drop(h); this.list = []; this.spots = []; }

  make(s) {
    const K = KIND[s.k];
    const root = build(s.k);
    root.position.set(s.x, s.y || 0, s.z); root.rotation.y = s.yaw || 0;
    root.updateMatrixWorld(true);
    this.scene.add(root);
    const h = { i: s.i, k: s.k, K, pos: new THREE.Vector3(s.x, s.y || 0, s.z), yaw: s.yaw || 0, hp: K.hp, root, dead: false, burnT: -1, fuse: -1, flames: [], meshes: [] };
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (s.k === 'crate') { o.userData.wood = true; o.userData.surface = 'wood'; } else o.userData.metal = true;
      o.userData.hazard = h;
      o.userData.onShot = (b) => this.shot(h, b);
      this.map.solidMeshes.push(o); h.meshes.push(o);
    });
    // what blocks the zombies and you
    const c = Math.cos(h.yaw), sn = Math.sin(h.yaw);
    const hw = Math.abs(c) * K.w / 2 + Math.abs(sn) * K.d / 2, hd = Math.abs(sn) * K.w / 2 + Math.abs(c) * K.d / 2;
    h.collider = this.map.addCollider(new THREE.Vector3(h.pos.x - hw, h.pos.y, h.pos.z - hd), new THREE.Vector3(h.pos.x + hw, h.pos.y + K.h, h.pos.z + hd), { walk: s.k === 'crate', surface: s.k === 'crate' ? 'wood' : 'metal' });
    if (this.physics) {
      const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.physics.materials.ground, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: GROUP.RAGDOLL | GROUP.DEBRIS });
      body.addShape(new CANNON.Box(new CANNON.Vec3(K.w / 2, K.h / 2, K.d / 2)), new CANNON.Vec3(0, K.h / 2, 0));
      body.position.set(h.pos.x, h.pos.y, h.pos.z);
      body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), h.yaw);
      this.physics.world.addBody(body);
      h.body = body;
    }
    this.list.push(h);
    return h;
  }

  /** Off the map (its flames too). */
  drop(h) {
    if (h.gone) return;
    h.gone = true; h.dead = true;
    this.scene.remove(h.root);
    for (const o of h.meshes) { const i = this.map.solidMeshes.indexOf(o); if (i >= 0) this.map.solidMeshes.splice(i, 1); }
    if (h.collider) this.map.removeCollider(h.collider);
    if (h.body) this.physics.world.removeBody(h.body);
    for (const f of h.flames) { this.scene.remove(f); f.material.dispose(); }
    h.flames = [];
  }

  byIndex(i) { return this.list.find((h) => h.i === i && !h.dead); }

  /** A bullet hit it (the host's game counts it). */
  shot(h, b) {
    if (!this.host || h.dead || !h.K.blows) return;
    h.hp -= b.pellet ? 0.4 : b.fragment ? 0.5 : 1;
    h.owner = b.owner || 0;
    if (h.hp <= 0) this.blow(h);
    else if (h.hp <= h.K.hp / 2 && h.fuse < 0) this.ignite(h);   // holed: it leaks and catches
  }

  /** It starts to burn: a crate burns down, a barrel or a pump blows when its fuse runs out. */
  ignite(h, ghost = false) {
    if (h.dead || h.burnT >= 0) return;
    h.burnT = 0;
    if (h.K.blows) h.fuse = h.K.fuse * rand(0.8, 1.15);
    const tex = this.explosives.tex.flame;
    const n = h.k === 'crate' ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      f.userData = { ph: Math.random() * 10, x: rand(-0.5, 0.5) * h.K.w, z: rand(-0.5, 0.5) * h.K.d, y: h.k === 'crate' ? rand(0.2, 0.9) : h.K.h, s: rand(0.6, 1.1) };
      this.scene.add(f);
      h.flames.push(f);
    }
    this.playAt('burn', h.pos);
    if (!ghost && this.host) this.onNet?.({ i: h.i, a: 'f' });
  }

  /** Bang (host): the blast, a pool of burning fuel, the friends see it too. */
  blow(h, owner = h.owner || 0) {
    if (h.dead) return;
    const c = h.pos.clone(); c.y += h.K.h * 0.55;
    const seed = 1 + Math.floor(Math.random() * 100000);
    this.drop(h);
    this.fallOff(h, true);
    this.onNet?.({ i: h.i, a: 'x', sd: seed });
    this.explosives.explode(c, owner);
    if (h.K.big) this.explosives.explode(c.clone().add(_v.set(0, 0.8, 0)), owner);
    this.explosives.molotov(c, owner, null, { seed, spread: true, gen: 1 });
  }

  /** A blast near by (host): barrels go off a moment later, crates catch fire or burst. */
  blast(c) {
    if (!this.host) return;
    for (const h of this.list) {
      if (h.dead) continue;
      const d = Math.hypot(c.x - h.pos.x, (c.y - h.pos.y - h.K.h / 2) * 0.8, c.z - h.pos.z);
      if (h.K.blows && d < 3.6) { if (h.chain === undefined) h.chain = rand(0.15, 0.4); }
      else if (h.k === 'crate' && d < 1.6) this.burst(h);
      else if (h.k === 'crate' && d < 3.4) this.ignite(h);
    }
  }

  /** Whatever was stacked on top of it comes down too. */
  fallOff(h, ghost) {
    for (const o of this.list) if (!o.dead && o.pos.y > h.pos.y + 0.4 && Math.hypot(o.pos.x - h.pos.x, o.pos.z - h.pos.z) < 0.9) { if (o.k === 'crate') this.burst(o, ghost); else this.drop(o); }
  }

  /** A crate smashed open: gone, with a puff of splinters. */
  burst(h, ghost = false) {
    if (h.dead) return;
    this.gore.dust(h.pos.clone().add(_v.set(0, 0.4, 0)), new THREE.Vector3(0, 1, 0), 26);
    this.playAt('woodBreak', h.pos);
    this.drop(h);
    this.fallOff(h, true);
    if (!ghost && this.host) this.onNet?.({ i: h.i, a: 'b' });
  }

  /** A crate that has burned down falls in, leaving embers. */
  collapse(h, ghost = false) {
    if (h.dead) return;
    this.gore.dust(h.pos.clone().add(_v.set(0, 0.3, 0)), new THREE.Vector3(0, 1, 0), 18);
    this.gore.decals?.addScorch?.(h.pos.clone(), new THREE.Vector3(0, 1, 0), 0.9, 0.8);
    this.playAt('woodBreak', h.pos);
    this.drop(h);
    this.fallOff(h, true);
    if (!ghost && this.host) {
      this.onNet?.({ i: h.i, a: 'c' });
      if (this.map.def?.dryGrass) this.spreadFire(h.pos.clone(), 1, 0);
    }
  }

  /** A friend's game: what happened on the host's. */
  remote(e) {
    if (e.a === 'r') { this.restock(); return; }
    if (e.a === 's') { this.explosives.molotov(new THREE.Vector3(e.p[0], 0, e.p[1]), 0, new THREE.Vector3(e.d[0], 0, e.d[1]), { ghost: true, seed: e.sd, spread: true, gen: e.g }); return; }
    const h = this.byIndex(e.i);
    if (!h) return;
    if (e.a === 'f') this.ignite(h, true);
    else if (e.a === 'b') this.burst(h, true);
    else if (e.a === 'c') this.collapse(h, true);
    else if (e.a === 'x') {
      const c = h.pos.clone(); c.y += h.K.h * 0.55;
      this.drop(h);
      this.fallOff(h, true);
      this.explosives.explodeVisual(c, true);
      this.explosives.molotov(c, 0, null, { ghost: true, seed: e.sd, spread: true, gen: 1 });
    }
  }

  /** For a friend who joins late: which ones are gone and which are burning. */
  record() {
    const gone = [], burning = [];
    for (const s of this.spots) { const h = this.byIndex(s.i); if (!h) gone.push(s.i); else if (h.burnT >= 0) burning.push(s.i); }
    return { g: gone, b: burning };
  }
  apply(r) {
    if (!r) return;
    this.reset();
    for (const i of r.g || []) { const h = this.byIndex(i); if (h) this.drop(h); }
    for (const i of r.b || []) { const h = this.byIndex(i); if (h) this.ignite(h, true); }
  }

  /** A grass fire creeps on: a new, smaller patch a few metres away (host). */
  spreadFire(at, gen, owner = 0, dir = null) {
    const ex = this.explosives;
    if (ex.fires.filter((f) => !f.dead).length >= 9) return;
    const a = dir ? Math.atan2(dir.z, dir.x) + rand(-0.9, 0.9) : rand(0, Math.PI * 2);
    const d = dir ? rand(2.4, 3.4) : 0;
    const p = new THREE.Vector3(at.x + Math.cos(a) * d, 0, at.z + Math.sin(a) * d);
    const b = this.map.bounds;
    if (b && (p.x < b.minX + 1 || p.x > b.maxX - 1 || p.z < b.minZ + 1 || p.z > b.maxZ - 1)) return;
    // only over open ground (not into a building or onto a road the map marks as bare)
    if (this.map.near(p.x - 0.5, 0.05, p.z - 0.5, p.x + 0.5, 1.5, p.z + 0.5).some((c) => !c.off && c.max.y > 0.3 && p.x > c.min.x - 0.4 && p.x < c.max.x + 0.4 && p.z > c.min.z - 0.4 && p.z < c.max.z + 0.4)) return;
    if (this.map.def?.bareGround?.(p.x, p.z)) return;
    if (this.map.groundAt(p.x, p.z, 0.5) > 0.2) return;
    const seed = 1 + Math.floor(Math.random() * 100000);
    const nd = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    ex.molotov(p, owner, nd, { seed, spread: true, gen });
    this.onNet?.({ a: 's', p: [+p.x.toFixed(2), +p.z.toFixed(2)], d: [+nd.x.toFixed(2), +nd.z.toFixed(2)], sd: seed, g: gen });
  }

  playAt(snd, p) {
    const e = this.ear?.();
    const d = e ? Math.hypot(e.x - p.x, e.z - p.z) : 0;
    if (d < 45) this.audio.play(snd, Math.max(0.1, Math.min(1, 1.25 - d / 24)));
  }

  update(dt, host = true) {
    this.host = host;
    const t = performance.now() / 1000;
    // flames on burning ones (every game)
    for (const h of this.list) {
      if (h.dead || h.burnT < 0) continue;
      h.burnT += dt;
      const grow = Math.min(1, h.burnT * 1.5);
      const end = h.k === 'crate' ? Math.min(1, Math.max(0, (h.K.burnFor - h.burnT) / 2)) : 1;
      for (const f of h.flames) {
        const u = f.userData;
        const flick = 0.75 + 0.25 * Math.sin(t * 13 + u.ph) * Math.sin(t * 7.1 + u.ph * 2);
        const s = u.s * flick * grow * (h.k === 'crate' ? 1.1 : 0.7) * (0.6 + 0.4 * end);
        f.scale.set(s * 0.7, s, 1);
        f.position.set(h.pos.x + u.x, h.pos.y + u.y + s * 0.4, h.pos.z + u.z);
        f.material.opacity = 0.9 * grow;
      }
      if (h.k === 'crate' && h.flames.length && h.burnT > h.K.burnFor * 0.5) {
        // it chars as it burns
        for (const o of h.meshes) o.material = M.char;
      }
      h.smokeT = (h.smokeT || 0) - dt;
      if (h.smokeT <= 0) { h.smokeT = 0.25; this.explosives.wisp?.(h.pos.clone().add(_v.set(rand(-0.2, 0.2), h.K.h + 0.6, rand(-0.2, 0.2))), 0.25); }
    }
    if (!host) return;
    // fuses, chain reactions and burning crates (the host's game)
    for (const h of [...this.list]) {
      if (h.dead) continue;
      if (h.chain !== undefined) { h.chain -= dt; if (h.chain <= 0) { this.blow(h); continue; } }
      if (h.fuse >= 0) { h.fuse -= dt; if (h.fuse <= 0) { this.blow(h); continue; } }
      if (h.k === 'crate' && h.burnT >= 0) {
        if (h.burnT > h.K.burnFor) { this.collapse(h); continue; }
        h.spreadT = (h.spreadT ?? 2.5) - dt;
        if (h.spreadT <= 0) {
          h.spreadT = 1;
          for (const o of this.list) if (!o.dead && o !== h && o.burnT < 0 && o.pos.distanceTo(h.pos) < 1.7) this.ignite(o);
        }
      }
    }
    // what stands in a fire patch or next to a burning crate catches
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.25;
    const ex = this.explosives;
    for (const h of this.list) {
      if (h.dead || h.burnT >= 0) continue;
      for (const f of ex.fires) {
        if (f.ghost || f.dead) continue;
        let k = 0;
        for (const [dx, dz] of [[0, 0], [h.K.w / 2, 0], [-h.K.w / 2, 0], [0, h.K.d / 2], [0, -h.K.d / 2]]) k = Math.max(k, ex.inFire(f, h.pos.x + dx, h.pos.y + 0.1, h.pos.z + dz));
        if (k > 0) { this.ignite(h); break; }
      }
    }
    for (const h of this.list) {
      if (h.dead || h.k !== 'crate' || h.burnT < 1) continue;
      for (const r of this.ragdolls.list) {
        if (r.removed || r.hidden) continue;
        const p = r.parts.pelvis?.body?.position;
        if (p && Math.hypot(p.x - h.pos.x, p.z - h.pos.z) < 1.05 && p.y - h.pos.y < 1.8) ex.setOnFire(r, 4, false, 0);
      }
    }
    // a fire on dry grass creeps outwards
    if (this.map.def?.dryGrass) {
      for (const f of ex.fires) {
        if (f.ghost || f.dead || f.spreadDone || (f.gen || 0) >= 3 || f.age < 2.6) continue;
        f.spreadDone = true;
        const n = (f.gen || 0) === 0 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const d = f.dir && f.dir.lengthSq() > 0.01 ? f.dir : new THREE.Vector3(Math.cos(i * 2.6 + f.age), 0, Math.sin(i * 2.6 + f.age));
          this.spreadFire(f.at, (f.gen || 0) + 1, f.owner, d);
        }
      }
    }
  }
}
