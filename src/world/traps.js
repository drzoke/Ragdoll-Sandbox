import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from '../core/physics.js';
import { mergeGeometries } from './build.js';
import { clamp, rand } from '../core/util.js';
import { settings } from '../settings.js';

// Traps and contraptions you build with the Trap Kit: a spike wall that slams forward, a big fan
// that blows everything away (and chops what touches the blades), a meat grinder, a springboard
// and a switch. A trap wired to a switch only runs while the switch is on (a springboard fires
// each time it is pressed); one without a wire runs all the time.
//
// The host's game runs them (damage, pushes, launches); every game draws them and animates them
// from the list the host sends (record / apply).

const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0x6d737a, roughness: 0.35, metalness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.55, metalness: 0.6 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xd9a826, roughness: 0.55, metalness: 0.2 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb3261c, roughness: 0.5, metalness: 0.3 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6e4f32, roughness: 0.85 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.9 }),
  blood: new THREE.MeshStandardMaterial({ color: 0x4a0606, roughness: 0.4, metalness: 0.1 }),
  on: new THREE.MeshBasicMaterial({ color: 0x40ff60 }),
  off: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
  ghost: new THREE.MeshBasicMaterial({ color: 0x60ff90, transparent: true, opacity: 0.3, depthWrite: false }),
  ghostBad: new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.3, depthWrite: false }),
};
export const TRAP_MATERIALS = M;

const part = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)) });
const mesh = (items, mat) => { const m = new THREE.Mesh(mergeGeometries(items), mat); m.castShadow = true; m.receiveShadow = true; return m; };
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

/** What each kind is: its footprint (w across, d deep, local +z = the way it faces) and name. */
export const TRAP_KINDS = {
  spikewall: { name: 'Spike wall', w: 2.0, d: 0.5, h: 1.7, text: 'Slams a board of spikes forward' },
  fan: { name: 'Fan', w: 1.9, d: 0.6, h: 2.0, text: 'Blows everything away; the blades chop' },
  grinder: { name: 'Meat grinder', w: 1.7, d: 1.7, h: 1.45, text: 'Pulls in and grinds whatever falls in' },
  spring: { name: 'Springboard', w: 1.3, d: 1.3, h: 0.25, text: 'Launches whatever steps on it' },
  switch: { name: 'Switch', w: 0.5, d: 0.5, h: 1.2, text: 'Turns the traps wired to it on and off' },
};
export const TRAP_ORDER = ['spikewall', 'fan', 'grinder', 'spring', 'switch'];

// ---------------------------------------------------------------- models
export function buildSpikeWall() {
  const K = TRAP_KINDS.spikewall, root = new THREE.Group();
  root.add(mesh([part(B(0.14, K.h, 0.14), -K.w / 2, K.h / 2, -0.15), part(B(0.14, K.h, 0.14), K.w / 2, K.h / 2, -0.15),
    part(B(K.w + 0.14, 0.12, 0.14), 0, K.h, -0.15), part(B(0.1, 0.1, 0.7), -K.w / 2, 0.05, -0.3), part(B(0.1, 0.1, 0.7), K.w / 2, 0.05, -0.3)], M.dark));
  const plate = new THREE.Group(); root.add(plate);
  plate.add(mesh([part(B(K.w - 0.2, K.h - 0.25, 0.08), 0, K.h / 2 + 0.02, 0)], M.wood));
  plate.add(mesh([part(B(K.w - 0.18, 0.08, 0.1), 0, 0.3, 0.01), part(B(K.w - 0.18, 0.08, 0.1), 0, K.h - 0.2, 0.01)], M.steel));
  const items = [], cone = new THREE.ConeGeometry(0.03, 0.3, 6);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) items.push(part(cone, -K.w / 2 + 0.25 + i * ((K.w - 0.5) / 5), 0.3 + j * ((K.h - 0.55) / 4), 0.18, Math.PI / 2));
  const spikes = mesh(items, M.steel); plate.add(spikes);
  // pistons behind it
  const rods = mesh([part(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), -0.5, K.h / 2, -0.3, Math.PI / 2), part(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), 0.5, K.h / 2, -0.3, Math.PI / 2)], M.steel);
  plate.add(rods);
  root.add(mesh([part(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 10), -0.5, K.h / 2, -0.55, Math.PI / 2), part(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 10), 0.5, K.h / 2, -0.55, Math.PI / 2),
    part(B(1.3, 0.12, 0.1), 0, K.h / 2, -0.66)], M.yellow));
  return { root, plate, spikes };
}

export function buildFan() {
  const root = new THREE.Group();
  root.add(mesh([part(B(1.3, 0.1, 0.7), 0, 0.05, 0), part(B(0.12, 1.0, 0.12), 0, 0.55, -0.1)], M.dark));
  const head = new THREE.Group(); head.position.set(0, 1.15, 0); root.add(head);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.06, 8, 32), M.yellow); ring.castShadow = true; head.add(ring);
  const cage = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; cage.push(part(B(0.02, 1.62, 0.02), 0, 0, 0.12, 0, 0, a)); }
  head.add(mesh(cage, M.steel));
  head.add(mesh([part(new THREE.CylinderGeometry(0.2, 0.24, 0.4, 14), 0, 0, -0.22, Math.PI / 2)], M.dark));
  const blades = new THREE.Group(); head.add(blades);
  const bl = [];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const it = part(B(0.26, 0.7, 0.02), Math.cos(a + Math.PI / 2) * 0.4, Math.sin(a + Math.PI / 2) * 0.4, 0, 0.35, 0, a); bl.push(it); }
  blades.add(mesh(bl, M.steel));
  blades.add(mesh([part(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12), 0, 0, 0.02, Math.PI / 2)], M.red));
  return { root, head, blades };
}

export function buildGrinder() {
  const K = TRAP_KINDS.grinder, root = new THREE.Group();
  const w = K.w, t = 0.08, h = K.h;
  // legs and the hopper (an open box from 0.45 m up)
  const legs = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) legs.push(part(B(0.12, 0.5, 0.12), x * (w / 2 - 0.1), 0.25, z * (w / 2 - 0.1)));
  root.add(mesh(legs, M.dark));
  root.add(mesh([part(B(w, h - 0.45, t), 0, (h + 0.45) / 2, -w / 2 + t / 2), part(B(w, h - 0.45, t), 0, (h + 0.45) / 2, w / 2 - t / 2),
    part(B(t, h - 0.45, w), -w / 2 + t / 2, (h + 0.45) / 2, 0), part(B(t, h - 0.45, w), w / 2 - t / 2, (h + 0.45) / 2, 0)], M.steel));
  root.add(mesh([part(B(w + 0.06, 0.06, 0.12), 0, h, -w / 2), part(B(w + 0.06, 0.06, 0.12), 0, h, w / 2), part(B(0.12, 0.06, w), -w / 2, h, 0), part(B(0.12, 0.06, w), w / 2, h, 0)], M.yellow));
  root.add(mesh([part(B(w - 0.1, 0.06, w - 0.1), 0, 0.48, 0)], M.blood));
  // the chute out the front, and the motor on the side
  root.add(mesh([part(B(0.5, 0.05, 0.6), 0, 0.36, w / 2 + 0.22, -0.45), part(B(0.05, 0.16, 0.6), -0.25, 0.42, w / 2 + 0.22, -0.45), part(B(0.05, 0.16, 0.6), 0.25, 0.42, w / 2 + 0.22, -0.45)], M.steel));
  root.add(mesh([part(B(0.4, 0.45, 0.5), w / 2 + 0.22, 0.75, 0), part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), w / 2 + 0.06, 0.75, 0, 0, 0, Math.PI / 2)], M.red));
  // two toothed rollers inside
  const rollers = [];
  const toothed = [part(new THREE.CylinderGeometry(0.17, 0.17, w - 0.2, 12), 0, 0, 0, 0, 0, Math.PI / 2)];
  for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) { const a = (j / 6) * Math.PI * 2; toothed.push(part(B(0.06, 0.12, 0.06), -w / 2 + 0.25 + i * ((w - 0.5) / 6), Math.cos(a) * 0.2, Math.sin(a) * 0.2, a)); }
  const geo = mergeGeometries(toothed);
  for (const z of [-0.2, 0.2]) {
    const r = new THREE.Mesh(geo, M.steel); r.position.set(0, 0.72, z); root.add(r); rollers.push(r);
  }
  return { root, rollers };
}

export function buildSpring() {
  const K = TRAP_KINDS.spring, root = new THREE.Group();
  root.add(mesh([part(B(K.w, 0.06, K.d), 0, 0.03, 0)], M.dark));
  const plate = new THREE.Group(); plate.position.set(0, 0.1, -K.d / 2); root.add(plate);
  const top = [part(B(K.w - 0.06, 0.06, K.d - 0.06), 0, 0.03, K.d / 2)];
  plate.add(mesh(top, M.yellow));
  const stripes = [];
  for (let i = 0; i < 4; i++) stripes.push(part(B(0.12, 0.01, K.d - 0.1), -K.w / 2 + 0.25 + i * 0.27, 0.065, K.d / 2, 0, 0, 0));
  plate.add(mesh(stripes, M.dark));
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16), M.steel);
  const coils = new THREE.Group(); coils.position.set(0, 0.06, 0.1); root.add(coils);
  for (let i = 0; i < 3; i++) { const c = coil.clone(); c.rotation.x = Math.PI / 2; c.position.y = i * 0.04; coils.add(c); }
  return { root, plate, coils };
}

export function buildSwitch() {
  const root = new THREE.Group();
  root.add(mesh([part(B(0.36, 1.0, 0.24), 0, 0.5, 0), part(B(0.44, 0.06, 0.32), 0, 0.03, 0)], M.dark));
  root.add(mesh([part(B(0.3, 0.3, 0.04), 0, 0.82, 0.13)], M.yellow));
  const lever = new THREE.Group(); lever.position.set(0, 0.82, 0.16); root.add(lever);
  lever.add(mesh([part(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), 0, 0.15, 0)], M.steel));
  lever.add(mesh([part(new THREE.SphereGeometry(0.05, 10, 8), 0, 0.32, 0)], M.red));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M.off); lamp.position.set(0, 1.05, 0); root.add(lamp);
  return { root, lever, lamp };
}

const BUILDERS = { spikewall: buildSpikeWall, fan: buildFan, grinder: buildGrinder, spring: buildSpring, switch: buildSwitch };
export function buildTrap(kind) { return BUILDERS[kind](); }

// ---------------------------------------------------------------- the system
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _l = new THREE.Vector3(), _q = new THREE.Quaternion();
const FAN_RANGE = 10, FAN_PUSH = 26, FAN_R = 0.85;
const SPIKE_PERIOD = 2.6, SPIKE_OUT = 0.85;

export class Traps {
  constructor({ scene, map, physics, ragdolls, gore, audio, player }) {
    this.scene = scene; this.map = map; this.physics = physics; this.ragdolls = ragdolls; this.gore = gore; this.audio = audio; this.player = player;
    this.list = [];
    this.nextId = 1;
    this.host = true;
    this.onChange = null;     // host: the list changed (multiplayer sends it)
    this.onToggle = null;     // a friend pressed a switch: ask the host
    this.wires = new THREE.Group(); scene.add(this.wires);
    this.push = { kind: 'push', items: [] };
    this.unprog = physics.addProgram(this);
    this.scanT = 0;
  }

  physicsProgram() { return this.push.items.length ? this.push : null; }

  byId(id) { return this.list.find((t) => t.id === id); }
  switchOf(t) { return t.wire ? this.byId(t.wire) : null; }
  /** Running: its switch is on (or it has none). */
  powered(t) { const s = this.switchOf(t); return s ? s.on : true; }

  /** Local position of p in the trap's frame (x across, y up, z the way it faces). */
  local(t, p, out = _l) {
    const dx = p.x - t.pos.x, dz = p.z - t.pos.z;
    return out.set(dx * t.cos - dz * t.sin, p.y - t.pos.y, dx * t.sin + dz * t.cos);
  }
  toWorld(t, lx, ly, lz, out = _v) { return out.set(t.pos.x + lx * t.cos + lz * t.sin, t.pos.y + ly, t.pos.z - lx * t.sin + lz * t.cos); }
  facing(t, out = _d) { return out.set(t.sin, 0, t.cos); }

  /** Is there room for one here? (not inside a wall, not on top of another trap) */
  fits(kind, pos) {
    const K = TRAP_KINDS[kind], r = Math.max(K.w, K.d) / 2;
    for (const t of this.list) if (Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) < r + Math.max(t.K.w, t.K.d) / 2 - 0.2) return false;
    const hits = this.map.near(pos.x - r + 0.15, pos.y + 0.2, pos.z - r + 0.15, pos.x + r - 0.15, pos.y + K.h, pos.z + r - 0.15);
    return !hits.some((c) => !c.off && c.max.y > pos.y + 0.25);
  }

  place(kind, pos, yaw, { id = 0, wire = 0, on = false } = {}) {
    const K = TRAP_KINDS[kind];
    if (!K) return null;
    const t = { id: id || this.nextId++, kind, K, pos: pos.clone(), yaw, wire, on, cos: Math.cos(yaw), sin: Math.sin(yaw), phase: 0, spin: 0, cool: 0, hits: new Map(), grind: new Map(), colliders: [], bodies: [], solids: [] };
    this.nextId = Math.max(this.nextId, t.id + 1);
    t.model = buildTrap(kind);
    t.model.root.position.copy(pos); t.model.root.rotation.y = yaw;
    this.scene.add(t.model.root);
    t.model.root.traverse((o) => { if (o.isMesh) { o.userData.trap = t; o.userData.metal = true; } });
    this.solidify(t);
    if (kind === 'switch') this.makeSwitch(t);
    this.list.push(t);
    this.drawWires();
    return t;
  }

  /** Colliders for you, static (or moving) bodies for the ragdolls, and meshes bullets hit. */
  solidify(t) {
    const K = t.K, map = this.map;
    const box = (lx, lz, hw, hd, y0, y1, walk = false) => {
      // axis-aligned for you: the footprint of a rotated box
      const c = Math.abs(t.cos), s = Math.abs(t.sin);
      const ex = hw * c + hd * s, ez = hw * s + hd * c;
      const p = this.toWorld(t, lx, 0, lz, new THREE.Vector3());
      t.colliders.push(map.addCollider(new THREE.Vector3(p.x - ex, t.pos.y + y0, p.z - ez), new THREE.Vector3(p.x + ex, t.pos.y + y1, p.z + ez), { walk, surface: 'metal' }));
    };
    const body = (lx, ly, lz, hw, hh, hd, type = CANNON.Body.STATIC) => {
      const b = new CANNON.Body({ mass: 0, type, material: this.physics.materials.ground, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: GROUP.RAGDOLL | GROUP.DEBRIS });
      b.addShape(new CANNON.Box(new CANNON.Vec3(hw, hh, hd)));
      const p = this.toWorld(t, lx, ly, lz, new THREE.Vector3());
      b.position.set(p.x, p.y, p.z);
      b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), t.yaw);
      this.physics.world.addBody(b);
      t.bodies.push(b);
      return b;
    };
    if (t.kind === 'spikewall') {
      box(0, -0.3, K.w / 2 + 0.07, 0.3, 0, K.h);
      body(0, K.h / 2, -0.4, K.w / 2, K.h / 2, 0.12);
      t.plateBody = body(0, K.h / 2 + 0.02, 0, K.w / 2 - 0.1, K.h / 2 - 0.14, 0.06, CANNON.Body.KINEMATIC);
    } else if (t.kind === 'fan') {
      box(0, -0.05, 0.85, 0.3, 0, 2.0);
      body(0, 1.1, -0.15, 0.85, 0.95, 0.2);
    } else if (t.kind === 'grinder') {
      const w = K.w / 2;
      for (const [lx, lz, hw, hd] of [[0, -w + 0.04, w, 0.06], [0, w - 0.04, w, 0.06], [-w + 0.04, 0, 0.06, w], [w - 0.04, 0, 0.06, w]]) { box(lx, lz, hw, hd, 0, K.h); body(lx, (K.h + 0.45) / 2, lz, hw, (K.h - 0.45) / 2, hd); }
      body(0, 0.45, 0, w, 0.04, w);
    } else if (t.kind === 'spring') {
      box(0, 0, K.w / 2, K.d / 2, 0, 0.16, true);
      body(0, 0.08, 0, K.w / 2, 0.08, K.d / 2);
    } else if (t.kind === 'switch') {
      box(0, 0, 0.2, 0.14, 0, 1.0);
      body(0, 0.5, 0, 0.18, 0.5, 0.12);
    }
    t.model.root.updateMatrixWorld(true);
    t.model.root.traverse((o) => { if (o.isMesh && o.material !== M.on && o.material !== M.off) { map.solidMeshes.push(o); t.solids.push(o); } });
  }

  /** A switch is something you look at and press E on. */
  makeSwitch(t) {
    const it = {
      meshes: [], trap: t,
      prompt: () => `Switch ${t.on ? 'off' : 'on'} (${this.list.filter((x) => x.wire === t.id).length} wired)`,
      press: () => this.press(t),
    };
    t.model.root.traverse((o) => { if (o.isMesh) { o.userData.interact = it; it.meshes.push(o); } });
    t.interact = it;
    this.map.interactables.push(it);
    this.showSwitch(t);
  }

  showSwitch(t) {
    if (t.kind !== 'switch') return;
    t.model.lamp.material = t.on ? M.on : M.off;
    t.model.lever.rotation.x = t.on ? 0.7 : -0.7;
  }

  /** E on a switch: the host flips it; a friend asks the host. */
  press(t) {
    this.audio.play('click');
    if (!this.host) { this.onToggle?.(t.id); return; }
    this.toggle(t.id);
  }

  toggle(id) {
    const t = this.byId(id);
    if (!t || t.kind !== 'switch') return;
    t.on = !t.on;
    this.showSwitch(t);
    this.audio.play(t.on ? 'beepGood' : 'beep', 0.6);
    // springboards on this switch fire each time it is pressed
    for (const x of this.list) if (x.wire === t.id && x.kind === 'spring') x.fire = true;
    this.onChange?.();
  }

  /** Wire a trap to a switch (or take the wire off with sw = 0). */
  wire(id, sw) {
    const t = this.byId(id);
    if (!t || t.kind === 'switch') return;
    t.wire = sw && this.byId(sw)?.kind === 'switch' ? sw : 0;
    this.drawWires();
    this.onChange?.();
  }

  remove(t) {
    if (!t || t.dead) return;
    t.dead = true;
    this.scene.remove(t.model.root);
    for (const c of t.colliders) this.map.removeCollider(c);
    for (const b of t.bodies) this.physics.world.removeBody(b);
    for (const o of t.solids) { const i = this.map.solidMeshes.indexOf(o); if (i >= 0) this.map.solidMeshes.splice(i, 1); }
    if (t.interact) { const i = this.map.interactables.indexOf(t.interact); if (i >= 0) this.map.interactables.splice(i, 1); }
    this.list = this.list.filter((x) => x !== t);
    for (const x of this.list) if (x.wire === t.id) x.wire = 0;
    this.drawWires();
  }

  /** Everything goes (a new map, Clear). The colliders went with the old map already when reload is true. */
  clear() { for (const t of [...this.list]) this.remove(t); this.push.items.length = 0; }

  drawWires() {
    for (const c of [...this.wires.children]) { c.geometry.dispose(); this.wires.remove(c); }
    const mat = this.wireMat || (this.wireMat = new THREE.LineBasicMaterial({ color: 0xd83a20 }));
    for (const t of this.list) {
      const s = this.switchOf(t);
      if (!s) continue;
      const a = s.pos, b = t.pos, pts = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        pts.push(new THREE.Vector3(a.x + (b.x - a.x) * u + Math.sin(u * 9) * 0.06, Math.max(a.y, b.y) + 0.03, a.z + (b.z - a.z) * u + Math.cos(u * 7) * 0.06));
      }
      this.wires.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }
  }

  // ---------------------------------------------------------------- multiplayer
  record() { return this.list.map((t) => ({ i: t.id, k: t.kind, p: [+t.pos.x.toFixed(3), +t.pos.y.toFixed(3), +t.pos.z.toFixed(3)], y: +t.yaw.toFixed(4), w: t.wire, o: t.on ? 1 : 0 })); }
  apply(list) {
    if (!list) return;
    const ids = new Set(list.map((r) => r.i));
    for (const t of [...this.list]) if (!ids.has(t.id)) this.remove(t);
    for (const r of list) {
      let t = this.byId(r.i);
      if (!t) t = this.place(r.k, new THREE.Vector3(...r.p), r.y, { id: r.i, wire: r.w, on: !!r.o });
      if (!t) continue;
      if (t.kind === 'switch' && t.on !== !!r.o) { t.on = !!r.o; this.showSwitch(t); }
      t.wire = r.w;
    }
    this.drawWires();
  }

  // ---------------------------------------------------------------- running them
  update(dt, host = true) {
    this.host = host;
    this.push.items.length = 0;
    if (!this.list.length) return;
    this.scanT -= dt;
    const scan = this.scanT <= 0;
    if (scan) this.scanT = 0.1;
    for (const t of this.list) {
      const on = this.powered(t);
      t.cool -= dt;
      if (t.kind === 'spikewall') this.spikeWall(t, dt, on);
      else if (t.kind === 'fan') this.fan(t, dt, on);
      else if (t.kind === 'grinder') this.grinder(t, dt, on);
      else if (t.kind === 'spring') this.spring(t, dt, on);
    }
  }

  /** Every part of every ragdoll (that is still on), with its local position in t's frame. */
  *parts(t, reach) {
    for (const r of this.ragdolls.list) {
      if (r.removed || r.hidden) continue;
      const c = r.parts.pelvis?.body?.position;
      if (c && Math.hypot(c.x - t.pos.x, c.z - t.pos.z) > reach + 1.5) continue;
      for (const name in r.parts) {
        const p = r.parts[name];
        if (p.removed) continue;
        yield { r, name, p, l: this.local(t, p.body.position, new THREE.Vector3()) };
      }
    }
  }

  playAt(snd, p, vol = 1) {
    const e = this.player?.pos;
    const d = e ? Math.hypot(e.x - p.x, e.z - p.z) : 0;
    if (d < 40) this.audio.play(snd, clamp((1.25 - d / 22) * vol, 0.08, 1));
  }

  /** A board of spikes on two pistons: out fast, a moment there, back slowly. */
  spikeWall(t, dt, on) {
    if (on || t.phase > 0) t.phase += dt;
    if (t.phase >= SPIKE_PERIOD) t.phase = on ? t.phase - SPIKE_PERIOD : 0;
    const u = t.phase;
    const out = u < 0.14 ? u / 0.14 : u < 0.55 ? 1 : u < 1.5 ? 1 - (u - 0.55) / 0.95 : 0;
    const prev = t.out || 0;
    t.out = out;
    t.model.plate.position.z = out * SPIKE_OUT;
    // the moving board pushes what is in front of it
    const b = t.plateBody, p = this.toWorld(t, 0, t.K.h / 2 + 0.02, out * SPIKE_OUT);
    const vz = dt > 0 ? (out - prev) * SPIKE_OUT / dt : 0;
    b.position.set(p.x, p.y, p.z);
    b.velocity.set(t.sin * vz, 0, t.cos * vz);
    if (prev === 0 && out > 0) this.playAt('slam', t.pos, 0.7);
    if (u > 0.2 && t.hits.size) t.hits.clear();
    if (!this.host || out <= prev || u > 0.2) return;
    // thrusting: whatever the spikes reach gets impaled
    const f = this.facing(t, new THREE.Vector3());
    const front = out * SPIKE_OUT + 0.08;
    for (const { r, name, p: part, l } of this.parts(t, 2)) {
      if (Math.abs(l.x) > t.K.w / 2 - 0.1 || l.y < 0.15 || l.y > t.K.h || l.z < front - 0.15 || l.z > front + 0.45) continue;
      const k = t.hits.get(r) || 0;
      if (k >= 2) continue;
      t.hits.set(r, k + 1);
      this.impale(r, name, part, f);
    }
  }

  impale(r, name, part, dir) {
    const g = part.group, pos = part.body.position;
    const point = new THREE.Vector3(pos.x, pos.y, pos.z).addScaledVector(dir, -0.08);
    const inv = _q.copy(g.quaternion).invert();
    const localEntry = point.clone().sub(g.position).applyQuaternion(inv);
    const localDir = dir.clone().applyQuaternion(inv);
    const res = r.health.cut(name, localEntry, localDir, 0.85, 'stab', { dismember: false });
    r.hitImpulse(name, point, dir, 16);
    if (res?.wound) this.gore.bladeWound(r, res, point, dir, new THREE.Vector3(0, 1, 0));
    this.gore.spray(point, dir.clone().setY(0.3), 14, { speed: 2.5 });
    if (r.brain?.state === 'stand') r.brain.fall?.();
    this.playAt('stab', pos);
  }

  /** The fan: a stream of air out the front; parts that touch the blades are chopped. */
  fan(t, dt, on) {
    t.spin = clamp(t.spin + (on ? dt * 0.8 : -dt * 0.5), 0, 1);
    t.model.blades.rotation.z += t.spin * dt * 38;
    if (t.spin > 0.05) this.hum(t, dt);
    if (t.spin < 0.1) return;
    const f = this.facing(t, new THREE.Vector3());
    const hub = this.toWorld(t, 0, 1.15, 0, new THREE.Vector3());
    const pushAt = (body, pos, mul = 1) => {
      const l = this.local(t, pos);
      if (l.z < 0 || l.z > FAN_RANGE) return 0;
      const rr = Math.hypot(l.x, l.y - 1.15), spread = FAN_R + l.z * 0.18;
      if (rr > spread) return 0;
      const k = t.spin * (1 - l.z / FAN_RANGE) * (1 - 0.5 * rr / spread) * mul;
      if (body) this.push.items.push({ b: body, a: { x: f.x * FAN_PUSH * k, y: 3.5 * k, z: f.z * FAN_PUSH * k } });
      return k;
    };
    // you get blown back too (in every game: it's your own body)
    const pl = this.player;
    if (pl?.vel && pl.pos) {
      const k = pushAt(null, _v.set(pl.pos.x, pl.pos.y + 0.9, pl.pos.z), 1);
      if (k > 0) { pl.vel.x += f.x * 14 * k * dt; pl.vel.z += f.z * 14 * k * dt; }
    }
    if (!this.host) return;
    for (const b of this.physics.world.bodies) {
      if (b.type !== 1 || (b.collisionFilterGroup & (GROUP.RAGDOLL | GROUP.DEBRIS)) === 0) continue;
      const dx = b.position.x - hub.x, dz = b.position.z - hub.z;
      if (dx * dx + dz * dz > (FAN_RANGE + 1) * (FAN_RANGE + 1)) continue;
      pushAt(b, b.position, b.collisionFilterGroup & GROUP.RAGDOLL ? 1 : 0.7);
    }
    // the blades
    if (t.spin < 0.5) return;
    for (const { r, name, p: part, l } of this.parts(t, 1.2)) {
      if (l.z < -0.1 || l.z > 0.4 || Math.hypot(l.x, l.y - 1.15) > 0.8) continue;
      const key = `${name}`;
      const cd = t.hits.get(r)?.[key] || 0;
      if (cd > performance.now()) continue;
      (t.hits.get(r) || t.hits.set(r, {}).get(r))[key] = performance.now() + 250;
      const pos = part.body.position, g = part.group;
      const point = new THREE.Vector3(pos.x, pos.y, pos.z);
      const along = new THREE.Vector3(-(l.y - 1.15), l.x, 0).normalize();
      const alongW = new THREE.Vector3(along.x * t.cos, along.y, -along.x * t.sin);
      const inv = _q.copy(g.quaternion).invert();
      const res = r.health.cut(name, point.clone().sub(g.position).applyQuaternion(inv), f.clone().negate().applyQuaternion(inv), 0.55, 'slash', { dismember: settings.get('dismemberment') });
      r.hitImpulse(name, point, f.clone().addScaledVector(alongW, 0.8).normalize(), 9);
      if (res?.wound) this.gore.bladeWound(r, res, point, f, alongW);
      this.gore.spray(point, f.clone().addScaledVector(alongW, 1.5), 22, { speed: 4 });
      if (res?.dismember && r.sever(name).length) this.gore.onSever(r, name, f);
      this.playAt('slice', point);
    }
  }

  hum(t, dt) {
    t.humT = (t.humT || 0) - dt;
    if (t.humT > 0) return;
    t.humT = 0.45;
    this.playAt('whoosh', t.pos, 0.25 * t.spin);
  }

  /** The grinder: what falls in is pulled down onto the rollers and chewed up, part by part. */
  grinder(t, dt, on) {
    t.spin = clamp(t.spin + (on ? dt * 1.5 : -dt), 0, 1);
    for (const [i, r] of t.model.rollers.entries()) r.rotation.x += (i ? -1 : 1) * t.spin * dt * 9;
    if (t.spin > 0.05) {
      t.humT = (t.humT || 0) - dt;
      if (t.humT <= 0) { t.humT = 0.3; this.playAt('rumble', t.pos, 0.35 * t.spin); }
    }
    if (!this.host || t.spin < 0.4) return;
    const w = t.K.w / 2 - 0.1;
    const down = new THREE.Vector3(0, -1, 0);
    const front = this.facing(t, new THREE.Vector3());
    let chewing = false;
    for (const { r, name, p: part, l } of this.parts(t, 1.5)) {
      if (Math.abs(l.x) > w || Math.abs(l.z) > w || l.y < 0.3 || l.y > t.K.h + 0.3) continue;
      // pulled in and down toward the rollers
      this.push.items.push({ b: part.body, a: { x: -(l.x * t.cos + l.z * t.sin) * 3, y: -14, z: -(-l.x * t.sin + l.z * t.cos) * 3 } });
      if (l.y > 0.95) continue;
      chewing = true;
      const key = r, g = t.grind.get(key) || {};
      g[name] = (g[name] || 0) + dt * t.spin;
      t.grind.set(key, g);
      const pos = part.body.position, point = new THREE.Vector3(pos.x, pos.y, pos.z);
      if (Math.random() < dt * 8) {
        const gp = part.group, inv = _q.copy(gp.quaternion).invert();
        const res = r.health.saw(name, point.clone().sub(gp.position).applyQuaternion(inv), down.clone().applyQuaternion(inv), 0.08, { dismember: settings.get('dismemberment') });
        this.gore.sawWound(r, { partName: name, wound: res.wound, fresh: res.fresh, bone: res.bones.length > 0, organ: res.organs.length > 0 }, point, down, front);
        r.flinch[name] = 0.35;
      }
      if (g[name] > 1.1 && name !== 'pelvis' && settings.get('dismemberment')) {
        g[name] = -9;
        this.gore.explodePart(r, name, front);
        this.playAt('splat', point);
      }
    }
    if (chewing) {
      const out = this.toWorld(t, 0, 0.42, t.K.d / 2 + 0.5, new THREE.Vector3());
      if (Math.random() < dt * 20) this.gore.spray(out, front.clone().setY(-0.3), 6, { speed: 2.2, spread: 0.3 });
      t.chewT = (t.chewT || 0) - dt;
      if (t.chewT <= 0) { t.chewT = 0.18; this.playAt(Math.random() < 0.5 ? 'bone' : 'flesh', t.pos, 0.8); }
    }
    for (const [r] of t.grind) if (r.removed) t.grind.delete(r);
  }

  /** The springboard: launches whatever is on it (or, wired to a switch, when it is pressed). */
  spring(t, dt, on) {
    t.flip = Math.max(0, (t.flip || 0) - dt * 2.2);
    const a = t.flip > 0.7 ? (1 - t.flip) / 0.3 : t.flip / 0.7;
    t.model.plate.rotation.x = -a * 0.9;
    t.model.coils.scale.y = 1 + a * 5;
    const wired = !!t.wire;
    let go = t.fire; t.fire = false;
    const K = t.K, inside = (l) => Math.abs(l.x) < K.w / 2 && Math.abs(l.z) < K.d / 2 && l.y > -0.1 && l.y < 0.75;
    const pl = this.player;
    const meOn = pl?.pos && inside(this.local(t, pl.pos, new THREE.Vector3()));
    const rags = new Set();
    if (this.host || meOn) {
      for (const { r, l } of this.parts(t, 1)) if (inside(l)) rags.add(r);
    }
    if (!wired && t.cool <= 0 && (rags.size || meOn)) go = true;
    if (!go || t.cool > 0) return;
    t.cool = 1.4; t.flip = 1;
    this.playAt('slam', t.pos); this.playAt('whoosh', t.pos, 0.8);
    const f = this.facing(t, new THREE.Vector3());
    if (meOn && pl.vel) { pl.vel.y = 15; pl.vel.x += f.x * 7; pl.vel.z += f.z * 7; pl.onGround = false; pl.launchedAt = performance.now(); }
    if (!this.host) return;
    for (const r of rags) {
      r.wake();
      for (const n in r.parts) { const b = r.parts[n].body; if (r.parts[n].removed || b.type !== 1) continue; b.velocity.set(f.x * 6 + rand(-0.5, 0.5), 14 + rand(-0.5, 0.5), f.z * 6 + rand(-0.5, 0.5)); }
      if (r.brain?.state === 'stand') r.brain.fall?.();
    }
  }
}
