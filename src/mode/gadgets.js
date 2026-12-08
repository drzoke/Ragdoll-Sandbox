import * as THREE from 'three';
import { damp, drawOffset, clamp } from '../core/util.js';
import { BlockArms } from '../weapon/arms.js';
import { viewmodelScene, Sway } from '../weapon/viewmodel.js';
import { AMMO } from '../weapon/ammo.js';
import { mergeGeometries } from '../world/build.js';
import * as CANNON from 'cannon-es';
import { GROUP } from '../core/physics.js';

// VS Undead gadgets: the proximity mine, the sentry gun and the barricades (a wall of boards,
// a sandbag wall and a spike trap). All are placed on the ground in front of you. In multiplayer
// the host's game runs them (the friends see copies).

const M = {
  olive: new THREE.MeshStandardMaterial({ color: 0x4a5238, roughness: 0.7, metalness: 0.2 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1c1e21, roughness: 0.5, metalness: 0.5 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.35, metalness: 0.8 }),
  led: new THREE.MeshBasicMaterial({ color: 0x40ff60 }),
  ledRed: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xc9a22a, roughness: 0.6 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7c5b3b, roughness: 0.85 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x5a4029, roughness: 0.9 }),
  bag: new THREE.MeshStandardMaterial({ color: 0x8f8059, roughness: 0.95 }),
  bagDark: new THREE.MeshStandardMaterial({ color: 0x77694a, roughness: 0.95 }),
  nail: new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.4, metalness: 0.85 }),
  ghost: new THREE.MeshBasicMaterial({ color: 0x60ff90, transparent: true, opacity: 0.28, depthWrite: false }),
};
export const GADGET_MATERIALS = M;

const part = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)) });
const mesh = (items, mat) => { const m = new THREE.Mesh(mergeGeometries(items), mat); m.castShadow = true; m.receiveShadow = true; return m; };

/** A flat round anti-personnel mine with a pressure plate and a blinking light. */
export function buildMine() {
  const root = new THREE.Group();
  root.add(mesh([part(new THREE.CylinderGeometry(0.12, 0.13, 0.05, 18), 0, 0.025, 0)], M.olive));
  root.add(mesh([part(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 14), 0, 0.058, 0), part(new THREE.BoxGeometry(0.05, 0.012, 0.03), 0.09, 0.052, 0)], M.dark));
  root.add(mesh([part(new THREE.TorusGeometry(0.11, 0.006, 4, 24), 0, 0.05, 0, Math.PI / 2)], M.yellow));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), M.led);
  led.position.set(0.09, 0.062, 0);
  root.add(led);
  return { root, led };
}

/** A sentry gun on a low tripod: the head turns and tilts, two barrels and an ammo box. */
export function buildSentry() {
  const root = new THREE.Group();
  const legs = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    legs.push(part(new THREE.CylinderGeometry(0.018, 0.022, 0.62, 6), Math.sin(a) * 0.2, 0.26, Math.cos(a) * 0.2, Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55));
  }
  root.add(mesh([...legs, part(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10), 0, 0.52, 0)], M.dark));
  const yaw = new THREE.Group(); yaw.position.y = 0.6; root.add(yaw);
  yaw.add(mesh([part(new THREE.CylinderGeometry(0.09, 0.1, 0.06, 14), 0, 0, 0)], M.metal));
  const pitch = new THREE.Group(); pitch.position.y = 0.12; yaw.add(pitch);
  pitch.add(mesh([part(new THREE.BoxGeometry(0.2, 0.16, 0.32), 0, 0, 0), part(new THREE.BoxGeometry(0.06, 0.05, 0.04), 0, 0.1, -0.08)], M.olive));
  pitch.add(mesh([part(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8), 0.045, 0.02, -0.36, Math.PI / 2), part(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8), -0.045, 0.02, -0.36, Math.PI / 2),
    part(new THREE.BoxGeometry(0.16, 0.12, 0.14), -0.17, -0.02, 0.04)], M.dark));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), M.led);
  led.position.set(0, 0.13, -0.08);
  pitch.add(led);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, -0.58); pitch.add(muzzle);
  const flash = new THREE.PointLight(0xffb050, 0, 6, 2); flash.position.copy(muzzle.position); pitch.add(flash);
  return { root, yaw, pitch, muzzle, led, flash };
}

/** Barricades: size (m), how much they take, and what they are made of. */
export const BARRICADE = {
  boards: { w: 2.4, h: 1.5, d: 0.22, hp: 700, wood: true, name: 'Barricade', pool: 'boards' },
  sandbags: { w: 2.0, h: 0.8, d: 0.62, hp: 1000, wood: false, name: 'Sandbags', pool: 'sandbags' },
  spikes: { w: 1.5, h: 0.14, d: 1.0, hp: 30, trap: true, name: 'Spike Trap', pool: 'spikes' },
};
const isBarricade = (k) => !!BARRICADE[k];

/** A wall of planks nailed across two posts, with gaps between them. */
export function buildBoards() {
  const root = new THREE.Group();
  const B = BARRICADE.boards;
  root.add(mesh([part(new THREE.BoxGeometry(0.11, 1.62, 0.11), -B.w / 2 + 0.16, 0.81, 0.06), part(new THREE.BoxGeometry(0.11, 1.62, 0.11), B.w / 2 - 0.16, 0.81, 0.06),
    part(new THREE.BoxGeometry(0.08, 0.9, 0.08), -B.w / 2 + 0.16, 0.35, 0.42, -0.75), part(new THREE.BoxGeometry(0.08, 0.9, 0.08), B.w / 2 - 0.16, 0.35, 0.42, -0.75)], M.woodDark));
  const planks = [];
  const tilt = [0.03, -0.05, 0.02, -0.025, 0.06];
  for (let i = 0; i < 5; i++) {
    const y = 0.22 + i * 0.29;
    const pl = mesh([part(new THREE.BoxGeometry(B.w + (i % 2 ? -0.1 : 0.05), 0.2, 0.04), (i % 2 ? 0.04 : -0.03), y, -0.03, 0, 0, tilt[i]),
      part(new THREE.BoxGeometry(0.025, 0.025, 0.02), -B.w / 2 + 0.16, y + 0.03, -0.06), part(new THREE.BoxGeometry(0.025, 0.025, 0.02), B.w / 2 - 0.16, y - 0.03, -0.06)], i % 2 ? M.woodDark : M.wood);
    root.add(pl); planks.push(pl);
  }
  // the diagonal brace across the back
  const brace = mesh([part(new THREE.BoxGeometry(2.2, 0.16, 0.035), 0, 0.8, 0.12, 0, 0, 0.52)], M.wood);
  root.add(brace); planks.splice(2, 0, brace);
  return { root, planks };
}

/** Three staggered rows of sandbags, the top row slumped over the ones below. */
export function buildSandbags() {
  const root = new THREE.Group();
  const B = BARRICADE.sandbags;
  const bag = new THREE.SphereGeometry(1, 10, 6);
  const rows = [];
  for (let row = 0; row < 3; row++) {
    const n = row === 1 ? 4 : 5, items = [], dark = [];
    for (let i = 0; i < n; i++) {
      const x = -B.w / 2 + 0.2 + (i + (row === 1 ? 0.5 : 0)) * ((B.w - 0.4) / 4);
      for (const z of row === 2 ? [0.02] : [-0.15, 0.17]) {
        const it = part(bag, x, 0.12 + row * 0.24, z, 0, (i * 7 + row) % 3 * 0.06, 0);
        it.matrix.scale(new THREE.Vector3(0.235, 0.135, 0.17));
        ((i + row) % 2 ? dark : items).push(it);
      }
    }
    const g = new THREE.Group();
    if (items.length) g.add(mesh(items, M.bag));
    if (dark.length) g.add(mesh(dark, M.bagDark));
    root.add(g); rows.push(g);
  }
  return { root, rows: rows.reverse() };
}

/** A plank studded with nails and spikes, points up. */
export function buildSpikes() {
  const root = new THREE.Group();
  const B = BARRICADE.spikes;
  root.add(mesh([part(new THREE.BoxGeometry(B.w, 0.05, B.d), 0, 0.025, 0), part(new THREE.BoxGeometry(0.1, 0.04, B.d), -B.w / 2 + 0.1, 0.06, 0), part(new THREE.BoxGeometry(0.1, 0.04, B.d), B.w / 2 - 0.1, 0.06, 0)], M.woodDark));
  const items = [], cone = new THREE.ConeGeometry(0.014, 0.13, 5);
  let s = 7;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
    items.push(part(cone, -B.w / 2 + 0.22 + i * ((B.w - 0.44) / 6) + (rnd() - 0.5) * 0.06, 0.11, -B.d / 2 + 0.15 + j * ((B.d - 0.3) / 4) + (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3));
  }
  const nails = mesh(items, M.nail);
  root.add(nails);
  return { root, nails };
}

export function buildBarricade(kind) { return kind === 'boards' ? buildBoards() : kind === 'sandbags' ? buildSandbags() : buildSpikes(); }

const SENTRY_AMMO = 180, SENTRY_RANGE = 28, SENTRY_RATE = 0.105;
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3();

export class Gadgets {
  constructor({ scene, map, ragdolls, audio }) {
    this.scene = scene; this.map = map; this.ragdolls = ragdolls; this.audio = audio;
    this.list = [];
    this.nextId = 1;
    this.ray = new THREE.Raycaster();
    this.explosives = null; this.ballistics = null; this.physics = null; this.gore = null;
    this.onPlace = null; this.onRemove = null; this.onShot = null;   // multiplayer hooks
    this.onChange = null;     // a barricade lost a plank (the state goes out again)
    this.onFx = null;         // host: a sound / effect the friends should get too
    this.bashes = [];
  }

  meshes() { const out = []; for (const g of this.list) out.push(...g.hit); return out; }

  place(kind, pos, yaw, { id = 0, owner = 0, ammo = SENTRY_AMMO, hp = 0 } = {}) {
    const g = { id: id || this.nextId++, kind, pos: pos.clone(), yaw, owner, age: 0, dead: false };
    this.nextId = Math.max(this.nextId, g.id + 1);
    if (isBarricade(kind)) return this.placeBarricade(g, hp);
    if (kind === 'mine') {
      const m = buildMine();
      g.model = m; g.armT = 1.6; g.trip = -1;
      m.root.position.copy(pos); m.root.rotation.y = yaw;
      g.hit = [m.root.children[0]];
    } else {
      const m = buildSentry();
      g.model = m; g.ammo = ammo; g.cool = 0.6; g.aimYaw = yaw; g.aimPitch = 0; g.target = null; g.seekT = 0; g.emptyT = -1; g.flashT = 9;
      m.root.position.copy(pos); m.root.rotation.y = 0; m.yaw.rotation.y = yaw;
      g.hit = [m.root.children[0], m.pitch.children[0]];
      g.collider = this.map.addCollider(new THREE.Vector3(pos.x - 0.25, pos.y, pos.z - 0.25), new THREE.Vector3(pos.x + 0.25, pos.y + 0.85, pos.z + 0.25), { walk: false, surface: 'metal' });
    }
    for (const h of g.hit) { h.userData.metal = true; h.userData.gadget = g; h.userData.onShot = (b) => this.shot(g, b); }
    this.scene.add(g.model.root);
    this.list.push(g);
    this.audio.play(kind === 'mine' ? 'clink' : 'magIn');
    this.onPlace?.(g);
    return g;
  }

  /** Boards and sandbags block the way (a static body for the zombies, colliders for you). */
  placeBarricade(g, hp) {
    const B = BARRICADE[g.kind];
    const m = buildBarricade(g.kind);
    g.model = m; g.max = B.hp; g.hp = hp > 0 ? hp : B.hp; g.B = B; g.stage = -1; g.cool = 0;
    g.cos = Math.cos(g.yaw); g.sin = Math.sin(g.yaw);
    m.root.position.copy(g.pos); m.root.rotation.y = g.yaw;
    m.root.updateMatrixWorld(true);
    g.hit = [];
    g.solids = [];
    if (!B.trap) {
      m.root.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.wood = true; o.userData.surface = B.wood ? 'wood' : 'dirt'; o.userData.gadget = g;
        this.map.solidMeshes.push(o); g.solids.push(o);
      });
      if (this.physics) {
        const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: this.physics.materials.ground, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: GROUP.RAGDOLL | GROUP.DEBRIS });
        body.addShape(new CANNON.Box(new CANNON.Vec3(B.w / 2, B.h / 2, Math.max(0.16, B.d / 2))), new CANNON.Vec3(0, B.h / 2, 0));
        body.position.set(g.pos.x, g.pos.y, g.pos.z);
        body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), g.yaw);
        this.physics.world.addBody(body);
        g.body = body;
      }
      // you: a row of small boxes along it (colliders are axis-aligned)
      g.colliders = [];
      const n = Math.ceil(B.w / 0.3), half = Math.max(0.12, B.d / 2);
      for (let i = 0; i < n; i++) {
        const lx = -B.w / 2 + (i + 0.5) * (B.w / n);
        for (const lz of B.d > 0.4 ? [-half / 2, half / 2] : [0]) {
          const x = g.pos.x + lx * g.cos + lz * g.sin, z = g.pos.z - lx * g.sin + lz * g.cos;
          const r = B.d > 0.4 ? 0.2 : 0.16;
          g.colliders.push(this.map.addCollider(new THREE.Vector3(x - r, g.pos.y, z - r), new THREE.Vector3(x + r, g.pos.y + B.h, z + r), { walk: false, surface: B.wood ? 'wood' : 'dirt' }));
        }
      }
    } else {
      m.root.traverse((o) => { if (o.isMesh) { o.userData.metal = true; o.userData.gadget = g; } });
      g.hit = [m.root.children[0]];
      g.hits = new Map();   // zombie -> time until it can be hurt by it again
    }
    this.showDamage(g);
    this.scene.add(m.root);
    this.list.push(g);
    this.audio.play(g.kind === 'sandbags' ? 'sandbag' : 'wood');
    this.onPlace?.(g);
    return g;
  }

  /** Planks fall off (bags burst) as a barricade takes a beating. */
  showDamage(g) {
    if (g.B.trap) return false;
    const m = g.model, parts = g.kind === 'boards' ? m.planks : m.rows;
    const left = Math.max(1, Math.ceil(parts.length * g.hp / g.max));
    if (left === g.stage) return false;
    const first = g.stage < 0;
    g.stage = left;
    parts.forEach((p, i) => { p.visible = i < left; });
    if (!first) { this.gore?.dust(g.pos.clone().add(_v.set(0, g.B.h * 0.6, 0)), _d.set(g.sin, 0.4, g.cos), 14); }
    return !first;
  }

  /** A barricade loses hp (host). */
  damage(g, amount, { by = null } = {}) {
    if (g.dead || !g.B || g.B.trap) return;
    g.hp -= amount;
    if (g.hp <= 0) { this.smash(g); return; }
    if (this.showDamage(g)) { this.fx(g.kind === 'boards' ? 'woodBreak' : 'sandbag', g.pos); this.onChange?.(g); }
  }

  smash(g) {
    if (g.dead) return;
    this.gore?.dust(g.pos.clone().add(_v.set(0, g.B.h * 0.5, 0)), _d.set(0, 1, 0), 30);
    this.fx(g.kind === 'boards' ? 'woodBreak' : 'sandbag', g.pos, true);
    this.remove(g);
  }

  /** A sound, quieter the further it is from you. */
  playAt(snd, p) {
    const e = this.ear?.();
    const d = e ? Math.hypot(e.x - p.x, e.z - p.z) : 0;
    if (d < 40) this.audio.play(snd, clamp(1.25 - d / 22, 0.1, 1));
  }

  /** A sound (and dust) here and on the friends' screens. */
  fx(snd, p, big = false) {
    this.playAt(snd, p);
    if (big && snd === 'woodBreak') this.audio.play('wood', 0.7);
    if (this.host) this.onFx?.(snd, p, big);
  }
  /** A friend's game: the host's effect. */
  remoteFx(snd, p, big) {
    const at = new THREE.Vector3(p[0], p[1], p[2]);
    this.playAt(snd, at);
    if (big) this.gore?.dust(at.clone().setY(at.y + 0.6), _d.set(0, 1, 0), 30);
  }

  /** A blast near a barricade knocks it about (host). */
  blast(c) {
    if (!this.host) return;
    for (const g of [...this.list]) {
      if (!g.B || g.B.trap) continue;
      const d = Math.hypot(c.x - g.pos.x, c.z - g.pos.z, (c.y - g.pos.y - g.B.h / 2) * 0.7);
      if (d < 4.5) this.damage(g, 420 * (1 - d / 4.5));
    }
  }

  /** Where p is relative to the barricade: x along it, z across it. */
  local(g, p, out = _m) {
    const dx = p.x - g.pos.x, dz = p.z - g.pos.z;
    return out.set(dx * g.cos - dz * g.sin, p.y - g.pos.y, dx * g.sin + dz * g.cos);
  }

  remove(g) {
    if (g.dead) return;
    g.dead = true;
    this.scene.remove(g.model.root);
    if (g.collider) this.map.removeCollider(g.collider);
    if (g.colliders) for (const c of g.colliders) this.map.removeCollider(c);
    if (g.solids) for (const o of g.solids) { const i = this.map.solidMeshes.indexOf(o); if (i >= 0) this.map.solidMeshes.splice(i, 1); }
    if (g.body) this.physics.world.removeBody(g.body);
    this.list = this.list.filter((x) => x !== g);
    this.onRemove?.(g);
  }

  clear() { for (const g of [...this.list]) this.remove(g); }
  byId(id) { return this.list.find((g) => g.id === id); }

  /** A bullet sets a mine off; a sentry takes the hit and carries on. */
  shot(g, b) { if (g.kind === 'mine' && this.host && !g.dead && g.armT <= 0) this.blow(g, b.owner || g.owner); }

  blow(g, owner = g.owner) {
    if (g.dead) return;
    const p = g.pos.clone().add(_v.set(0, 0.12, 0));
    this.remove(g);
    this.explosives?.explode(p, owner);
    this.onBlow?.(p);
  }

  zombies() {
    const zs = this.ragdolls.list.filter((r) => r.zombie && !r.hidden && !r.removed && r.health.alive);
    const more = this.extraFoes?.();     // VS Undead: the boss
    if (more) for (const f of more) zs.push(f);
    return zs;
  }

  /** host = this game runs the gadgets (the friends' copies only aim). */
  update(dt, host = true) {
    this.host = host;
    if (!this.list.length) return;
    const zs = this.zombies();
    for (const g of [...this.list]) {
      g.age += dt;
      if (g.kind === 'mine') this.updateMine(g, dt, zs, host);
      else if (g.kind === 'sentry') this.updateSentry(g, dt, zs, host);
      else if (g.B.trap) this.updateSpikes(g, dt, zs, host);
      else this.updateBarricade(g, dt, zs, host);
    }
    // the blows land a moment after the lunge starts
    for (const b of this.bashes) {
      b.t -= dt;
      if (b.t <= 0 && !b.g.dead) { this.damage(b.g, b.dmg); if (!b.g.dead) this.fx(b.g.kind === 'boards' ? 'wood' : 'sandbag', b.g.pos); }
    }
    this.bashes = this.bashes.filter((b) => b.t > 0 && !b.g.dead);
  }

  /** Host: the zombies pressed up against it claw and shoulder it down; fire eats the boards. */
  updateBarricade(g, dt, zs, host) {
    if (!host) return;
    const B = g.B;
    for (const z of zs) {
      const pel = z.parts.pelvis?.body?.position;
      if (!pel) continue;
      const l = this.local(g, pel, _v);
      if (Math.abs(l.x) > B.w / 2 + 0.25 || Math.abs(l.z) > B.d / 2 + 0.75 || l.y < -0.6 || l.y > B.h + 1.6) continue;
      if (z.brute) { this.smash(g); return; }      // the boss goes straight through
      const br = z.brain;
      if (!br || br.stun > 0 || br.screamT > 0) continue;
      // only when what it is after is on the other side (or it is boxed in right behind it)
      if (!br.prey && !br.noise) continue;
      const tgt = br.prey ? br.preyPos : br.noise.pos;
      const lt = this.local(g, tgt, _d);
      if (Math.sign(lt.z) === Math.sign(l.z) && Math.abs(lt.z) > B.d / 2 + 0.3) continue;
      const riot = z.elite === 'riot' || z.armor?.shield;
      if (br.state === 'stand' && br.attackT < 0 && br.attackCd <= 0) {
        br.attackT = 0; br.bitDone = true;
        this.bashes.push({ g, t: 0.3, dmg: (riot ? 55 : 22) * (br.rage > 0 ? 1.3 : 1) * (z.elite === 'crawl' ? 0.7 : 1) });
      } else if (br.state === 'crawl' && br.attackCd <= 0) {
        br.attackCd = 1.3;
        this.bashes.push({ g, t: 0.1, dmg: 14 });
      }
    }
    // a molotov's fire under the boards burns them down
    if (B.wood && this.explosives?.fires?.length) {
      for (const f of this.explosives.fires) {
        if (f.ghost) continue;
        let k = 0;
        for (const lx of [-B.w / 3, 0, B.w / 3]) k = Math.max(k, this.explosives.inFire(f, g.pos.x + lx * g.cos, g.pos.y + 0.1, g.pos.z - lx * g.sin));
        if (k > 0) { this.damage(g, 45 * k * dt); g.burnT = 0.5; }
      }
    }
  }

  /** Host: zombies that walk over it get their feet torn up, slow down, and sometimes go over. */
  updateSpikes(g, dt, zs, host) {
    if (!host) return;
    const B = g.B;
    for (const [z, t] of g.hits) { if (t - dt <= 0) g.hits.delete(z); else g.hits.set(z, t - dt); }
    for (const z of zs) {
      if (z.brute || g.hits.has(z) || !z.brain) continue;
      for (const n of ['footL', 'footR', 'shinL', 'shinR', 'chest']) {
        const part = z.parts[n];
        if (!part || part.removed) continue;
        const l = this.local(g, part.body.position, _v);
        if (Math.abs(l.x) > B.w / 2 + 0.05 || Math.abs(l.z) > B.d / 2 + 0.05 || l.y > 0.45 || l.y < -0.3) continue;
        this.spike(g, z, n);
        break;
      }
      if (g.dead) return;
    }
  }

  spike(g, z, partName) {
    g.hits.set(z, 0.9);
    const h = z.health, br = z.brain;
    const legs = partName === 'chest' ? ['chest', 'abdomen'] : partName.endsWith('L') ? ['footL', 'shinL'] : ['footR', 'shinR'];
    for (const n of legs) {
      const p = h.parts[n];
      if (!p || !p.attached) continue;
      p.tissue = Math.max(0, p.tissue - (n === 'chest' || n === 'abdomen' ? 16 : 24));
      if (n.startsWith('shin') && Math.random() < 0.25) p.tendon = true;
    }
    h.lastHitTime = h.time; h.lastHitPart = legs[0];
    br.slowT = 2.2;
    if (br.state === 'stand' && Math.random() < 0.3) br.fall?.();
    const bp = z.parts[legs[0]]?.body?.position;
    if (bp) this.gore?.spray(new THREE.Vector3(bp.x, bp.y, bp.z), _d.set(0, 1, 0), 10, { speed: 1.6 });
    this.fx('spike', g.pos);
    g.hp--;
    if (g.hp <= 0) { this.fx('woodBreak', g.pos); this.remove(g); }
    else this.onChange?.(g);
  }

  updateMine(g, dt, zs, host) {
    g.armT -= dt;
    const blink = g.trip >= 0 ? Math.sin(g.age * 40) > 0 : g.armT > 0 ? Math.sin(g.age * 8) > 0 : (g.age % 1.6) < 0.08;
    g.model.led.material = g.armT > 0 || g.trip >= 0 ? M.ledRed : M.led;
    g.model.led.visible = blink;
    if (!host || g.armT > 0) return;
    if (g.trip >= 0) { g.trip -= dt; if (g.trip < 0) this.blow(g); return; }
    for (const z of zs) {
      for (const n of ['pelvis', 'footL', 'footR']) {
        const b = z.parts[n]?.body;
        if (!b || z.parts[n].removed) continue;
        if (Math.hypot(b.position.x - g.pos.x, b.position.z - g.pos.z) < 1.35 && b.position.y - g.pos.y < 1.3) {
          g.trip = 0.22; this.audio.play('pin'); return;
        }
      }
    }
  }

  updateSentry(g, dt, zs, host) {
    const m = g.model;
    g.seekT -= dt; g.cool -= dt; g.flashT += dt;
    const eye = _m.copy(g.pos).add(_v.set(0, 0.74, 0));
    if (g.seekT <= 0 && g.ammo > 0) {
      g.seekT = 0.25;
      let best = null, bestD = SENTRY_RANGE;
      for (const z of zs) {
        const part = z.parts.chest && !z.parts.chest.removed ? z.parts.chest : z.parts.pelvis;
        const p = part.body.position;
        const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
        if (d >= bestD) continue;
        // only what it can see
        _d.set(p.x - eye.x, p.y - eye.y, p.z - eye.z).normalize();
        this.ray.set(eye, _d); this.ray.far = d - 0.3;
        if (this.ray.intersectObjects(this.map.solidMeshes, false).length) continue;
        best = z; bestD = d;
      }
      g.target = best;
    }
    const t = g.target;
    if (t && (t.removed || !t.health.alive)) g.target = null;
    let aligned = false;
    if (g.target) {
      const head = g.target.parts.head && !g.target.parts.head.removed && g.target.health.parts.head.attached ? g.target.parts.head : g.target.parts.chest;
      const p = head.body.position;
      const wantYaw = Math.atan2(-(p.x - eye.x), -(p.z - eye.z));
      const wantPitch = Math.atan2(p.y - eye.y, Math.hypot(p.x - eye.x, p.z - eye.z));
      let dy = wantYaw - g.aimYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      g.aimYaw += clamp(dy, -6 * dt, 6 * dt);
      g.aimPitch += (wantPitch - g.aimPitch) * damp(10, dt);
      aligned = Math.abs(dy) < 0.06;
      if (host && aligned && g.cool <= 0 && g.ammo > 0) this.fire(g, p);
    } else g.aimYaw += dt * 0.4 * Math.sin(g.age * 0.5);
    m.yaw.rotation.y = g.aimYaw;
    m.pitch.rotation.x = g.aimPitch;
    m.flash.intensity = g.flashT < 0.04 ? 14 : 0;
    m.led.material = g.ammo > 0 ? M.led : M.ledRed;
    m.led.visible = g.ammo > 0 || (g.age % 0.5) < 0.25;
    if (host && g.ammo <= 0) {
      if (g.emptyT < 0) { g.emptyT = 0; this.audio.play('dry'); }
      g.emptyT += dt;
      if (g.emptyT > 6) this.remove(g);
    }
  }

  fire(g, at) {
    g.cool = SENTRY_RATE; g.ammo--; g.flashT = 0;
    const from = g.model.muzzle.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(at.x, at.y, at.z).sub(from).normalize();
    dir.x += (Math.random() - 0.5) * 0.035; dir.y += (Math.random() - 0.5) * 0.03; dir.z += (Math.random() - 0.5) * 0.035;
    dir.normalize();
    this.ballistics?.fire(from.clone().addScaledVector(dir, 0.05), dir, from, { energy: 0.95, impulse: 8, speed: 600, range: 60, life: 1, size: 0.8, glowSize: 0.05, owner: g.owner, bot: true, snd: 'turret' });
    this.audio.play('turret');
    this.onShot?.(g);
  }

  record(g) {
    const r = { id: g.id, k: g.kind, p: [g.pos.x, g.pos.y, g.pos.z], y: g.yaw, o: g.owner, a: g.ammo };
    if (g.B) r.h = Math.round(g.hp);
    return r;
  }

  /** A friend's game: the host's record of one it already has. */
  sync(g, r) {
    if (!g.B || r.h === undefined || r.h === g.hp) return;
    g.hp = r.h;
    this.showDamage(g);
  }
}

/**
 * The tool for placing a mine or a sentry gun: hold it out, look at the ground in front of you and
 * left click to put it down.
 */
export class PlaceTool {
  constructor(kind, { mainCamera, mainScene, player, audio, environment, map, onPlace, gadgets }) {
    this.kind = kind;
    const B = BARRICADE[kind];
    this.B = B;
    this.name = kind === 'mine' ? 'Proximity Mine' : kind === 'sentry' ? 'Sentry Gun' : B.name;
    this.short = kind === 'mine' ? 'Mine' : kind === 'sentry' ? 'Sentry' : kind === 'boards' ? 'Boards' : kind === 'sandbags' ? 'Bags' : 'Spikes';
    this.vsOnly = true;
    this.pool = kind === 'mine' ? 'mine' : kind === 'sentry' ? 'turret' : B.pool;
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.map = map; this.onPlace = onPlace; this.gadgets = gadgets;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    if (kind === 'mine') {
      this.model = buildMine().root;
      this.model.rotation.set(0.75, 0.2, 0);
      this.model.scale.setScalar(0.6);
    } else if (kind === 'sentry') {
      // folded up in its carry case
      const root = new THREE.Group();
      root.add(mesh([part(new THREE.BoxGeometry(0.34, 0.2, 0.18), 0, 0, 0)], M.olive));
      root.add(mesh([part(new THREE.BoxGeometry(0.16, 0.03, 0.03), 0, 0.12, 0), part(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), 0.05, 0.03, 0.1, 0, 0, Math.PI / 2), part(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), 0.05, -0.03, 0.1, 0, 0, Math.PI / 2)], M.dark));
      root.rotation.set(0.1, 0.35, 0);
      this.model = root;
    } else if (kind === 'boards') {
      // a bundle of planks with a hammer through the strap
      const root = new THREE.Group();
      root.add(mesh([part(new THREE.BoxGeometry(0.5, 0.04, 0.12), 0, 0, 0), part(new THREE.BoxGeometry(0.5, 0.04, 0.12), 0.02, 0.045, 0.01, 0, 0.05, 0), part(new THREE.BoxGeometry(0.5, 0.04, 0.12), -0.01, 0.09, -0.005, 0, -0.04, 0)], M.wood));
      root.add(mesh([part(new THREE.BoxGeometry(0.02, 0.14, 0.13), 0.12, 0.045, 0), part(new THREE.BoxGeometry(0.02, 0.14, 0.13), -0.12, 0.045, 0)], M.dark));
      root.rotation.set(0.35, 0.3, 0.05);
      root.scale.setScalar(0.6);
      this.model = root;
    } else if (kind === 'sandbags') {
      const root = new THREE.Group();
      const it = part(new THREE.SphereGeometry(1, 10, 6), 0, 0, 0); it.matrix.scale(new THREE.Vector3(0.2, 0.11, 0.14));
      root.add(mesh([it], M.bag));
      root.rotation.set(0.2, 0.3, 0);
      root.scale.setScalar(0.8);
      this.model = root;
    } else {
      this.model = buildSpikes().root;
      this.model.scale.setScalar(0.24);
      this.model.rotation.set(0.9, 0.2, 0);
    }
    this.pivot.add(this.model);
    this.arms = new BlockArms(this.scene, { handSize: 0.064 });
    this.raise = 0; this.drawing = true;
    this.sway = new Sway(player);
    this.cool = 0; this.placeT = 9;
    this.ray = new THREE.Raycaster();
    this.spot = null;
    // barricades: a see-through copy where it would go
    if (B && mainScene) {
      this.ghost = buildBarricade(kind).root;
      this.ghost.traverse((o) => { if (o.isMesh) { o.material = M.ghost; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; } });
      this.ghost.visible = false;
      mainScene.add(this.ghost);
    }
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() {}
  get controls() {
    const what = { mine: 'Put the mine down (it arms after a second)', sentry: 'Set up the sentry gun', boards: 'Put the barricade up where the outline shows', sandbags: 'Stack the sandbags where the outline shows', spikes: 'Lay the spike trap where the outline shows' }[this.kind];
    return [['Left click', what]];
  }
  status() {
    const sub = {
      mine: ' · goes off when a zombie steps near', sentry: ' · 180 rounds, shoots zombies it sees',
      boards: ' · blocks them until they claw it down', sandbags: ' · waist high: shoot over it', spikes: ' · tears up their feet and slows them',
    }[this.kind];
    return { title: this.name, sub: `${AMMO.label(this.pool)} left${sub}` };
  }
  crosshair() { return { gap: 6, dot: true }; }

  /** Where it would go: the ground in front of you (a barricade stands across your view). */
  findSpot() {
    const cam = this.mainCamera, p = this.player;
    const fwd = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    const d = this.kind === 'mine' ? 1.6 : this.kind === 'sentry' ? 1.8 : this.kind === 'spikes' ? 1.9 : this.kind === 'sandbags' ? 1.9 : 1.8;
    const at = new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z).addScaledVector(fwd, d);
    this.ray.set(at, new THREE.Vector3(0, -1, 0)); this.ray.far = 3;
    const hit = this.ray.intersectObjects(this.map.solidMeshes, false)[0];
    if (!hit || hit.point.y > p.pos.y + 0.4 || hit.point.y < p.pos.y - 1.2) return null;
    if (hit.object.userData.gadget) return null;      // not on top of another barricade
    // something in the way between you and the spot
    this.ray.set(cam.getWorldPosition(new THREE.Vector3()), at.clone().sub(cam.position).normalize()); this.ray.far = at.distanceTo(cam.position);
    if (this.ray.intersectObjects(this.map.solidMeshes, false).some((h) => h.distance < this.ray.far - 0.1)) return null;
    const B = this.B;
    if (B) {
      // flat enough under both ends, and not into a wall or another barricade
      const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
      for (const k of [-0.45, 0.45]) {
        const e = at.clone().addScaledVector(side, k * B.w);
        this.ray.set(e, new THREE.Vector3(0, -1, 0)); this.ray.far = 3;
        const h = this.ray.intersectObjects(this.map.solidMeshes, false)[0];
        if (!h || Math.abs(h.point.y - hit.point.y) > 0.35 || h.object.userData.gadget) return null;
        this.ray.set(at.clone().setY(hit.point.y + 0.5), side.clone().multiplyScalar(Math.sign(k))); this.ray.far = B.w / 2;
        if (this.ray.intersectObjects(this.map.solidMeshes, false).length) return null;
      }
      for (const g of this.gadgets?.list || []) if (Math.hypot(g.pos.x - hit.point.x, g.pos.z - hit.point.z) < (g.B ? 0.9 : 0.6)) return null;
    }
    return { pos: hit.point.clone(), yaw: p.yaw };
  }

  update(dt, input, active) {
    const shown = active;
    active = active && this.raise > 0.9;
    this.cool -= dt; this.placeT += dt;
    const have = AMMO.has(this.pool);
    let spot = null;
    if (this.ghost) {
      spot = shown && have ? this.findSpot() : null;
      this.ghost.visible = !!spot && this.placeT > 0.3;
      if (spot) { this.ghost.position.copy(spot.pos); this.ghost.rotation.y = spot.yaw; }
    }
    if (active && input.mousePressed[0] && this.cool <= 0) {
      const plural = { mine: 'mines', sentry: 'sentry guns', boards: 'barricades', sandbags: 'sandbags', spikes: 'spike traps' }[this.kind];
      if (!have) { this.audio.play('deny'); this.say?.(`No ${plural} left`); }
      else {
        const s = spot || this.findSpot();
        if (!s) { this.audio.play('deny'); this.say?.(this.B ? 'Look at clear, flat ground with room for it' : 'Look at clear ground in front of you'); }
        else { AMMO.take(this.pool, 1); this.onPlace(this.kind, s.pos, s.yaw); this.cool = 0.6; this.placeT = 0; }
      }
    }
    // pose: held low in both hands; dips when you put one down
    const sw = this.sway.update(dt, { rate: 9 });
    const dr = drawOffset(this.raise, this.drawing);
    const dip = this.placeT < 0.5 ? Math.sin((this.placeT / 0.5) * Math.PI) : 0;
    this.model.visible = have || this.placeT < 0.25;
    const big = this.kind !== 'mine';
    this.pivot.position.set(0.04 + sw.x + sw.bobX + dr.x, (big ? -0.2 : -0.14) + sw.y + sw.bobY + sw.idle + dr.y - dip * 0.15, (big ? -0.5 : -0.42) + dr.z + dip * 0.05);
    this.pivot.rotation.set(dr.rx + sw.y + dip * 0.4, sw.x, dr.rz);
    this.pivot.updateMatrixWorld(true);
    const w = this.kind === 'boards' ? 0.14 : this.kind === 'sandbags' ? 0.15 : big ? 0.19 : 0.13;
    this.arms.set('right', this.pivot.localToWorld(new THREE.Vector3(w, -0.03, 0.02)), { roll: 0.5, visible: this.model.visible });
    this.arms.set('left', this.pivot.localToWorld(new THREE.Vector3(-w, -0.03, 0.02)), { roll: -0.5, visible: this.model.visible });
  }

  /** Put away: the outline goes too. */
  hideGhost() { if (this.ghost) this.ghost.visible = false; }
}
