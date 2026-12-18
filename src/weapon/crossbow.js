import * as THREE from 'three';
import { HandTool } from './handtool.js';
import { buildCrossbow, buildBolt, TOOL_MATERIALS } from './modelsTools.js';
import { AMMO } from './ammo.js';
import { clamp } from '../core/util.js';

const COCK_T = 1.25;          // s to span the bow again after a shot
const MAX_ROPES = 12;
const MAX_LEN = 24;           // a rope longer than this snaps when it's tied
const SEGS = 10;              // segments drawn per rope
const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** A bolt as a projectile (and stuck in something): shifted so its tip is where an arrow's is. */
function boltModel(rope) {
  const g = new THREE.Group();
  const b = buildBolt(rope);
  b.position.z = -0.31;
  g.add(b);
  return g;
}

/**
 * Ropes tied between two points by the crossbow's rope bolts: a body part to a wall, a body to a
 * body, a wall to a wall (a washing line to hang them on). In the physics a rope is a one-sided
 * distance limit (core/programs.js 'rope'); here it's drawn as a sagging line of short segments.
 */
export class Ropes {
  constructor({ scene, physics, ragdolls }) {
    Object.assign(this, { scene, physics, ragdolls });
    this.list = [];
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 5).translate(0, 0.5, 0), TOOL_MATERIALS.rope, MAX_ROPES * SEGS);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    scene.add(this.mesh);
    this._unsub = physics.addProgram(this);
  }

  /** end = { body, local } on a body, or { point } fixed in the world. */
  tie(a, b) {
    const pa = this.endPos(a, _a), pb = this.endPos(b, _b);
    const L = pa.distanceTo(pb);
    if (L > MAX_LEN || L < 0.15) return null;
    const rope = { a, b, L: L * 0.98 };
    this.list.push(rope);
    while (this.list.length > MAX_ROPES) this.list.shift();
    for (const e of [a, b]) if (e.ragdoll) { e.ragdoll.wake?.(); e.ragdoll.roped = (e.ragdoll.roped || 0) + 1; }
    return rope;
  }

  cut(rope) {
    this.list = this.list.filter((r) => r !== rope);
    for (const e of [rope.a, rope.b]) if (e.ragdoll) e.ragdoll.roped = Math.max(0, (e.ragdoll.roped || 1) - 1);
  }
  cutLast() { const r = this.list[this.list.length - 1]; if (r) this.cut(r); return !!r; }
  clear() { for (const r of [...this.list]) this.cut(r); }

  endPos(e, out) {
    if (e.point) return out.copy(e.point);
    const b = e.body;
    _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    return out.copy(e.local).applyQuaternion(_q).add(_m.set(b.position.x, b.position.y, b.position.z));
  }

  alive(e) { return e.point || (e.body?.world && !(e.ragdoll && (e.ragdoll.removed || e.ragdoll.parts[e.part]?.removed))); }

  physicsProgram() {
    if (!this.list.length) return null;
    return {
      kind: 'rope',
      ropes: this.list.map((r) => ({ a: r.a.body || null, la: r.a.local || null, pa: r.a.point || null, b: r.b.body || null, lb: r.b.local || null, pb: r.b.point || null, L: r.L })),
    };
  }

  update() {
    for (const r of [...this.list]) if (!this.alive(r.a) || !this.alive(r.b)) this.cut(r);
    let n = 0;
    const m = new THREE.Matrix4(), s = new THREE.Vector3(), q = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), d = new THREE.Vector3();
    for (const r of this.list) {
      const a = this.endPos(r.a, new THREE.Vector3()), b = this.endPos(r.b, new THREE.Vector3());
      const len = a.distanceTo(b);
      // slack hangs down in a curve (deeper the slacker the rope)
      const sag = Math.sqrt(Math.max(0, r.L * r.L - len * len)) * 0.5;
      for (let i = 0; i < SEGS; i++) {
        const u0 = i / SEGS, u1 = (i + 1) / SEGS;
        p0.lerpVectors(a, b, u0); p0.y -= sag * 4 * u0 * (1 - u0);
        p1.lerpVectors(a, b, u1); p1.y -= sag * 4 * u1 * (1 - u1);
        d.subVectors(p1, p0);
        const l = d.length();
        q.setFromUnitVectors(_up, l > 1e-6 ? d.multiplyScalar(1 / l) : _up);
        m.compose(p0, q, s.set(1, l, 1));
        this.mesh.setMatrixAt(n++, m);
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * Crossbow. Left click looses a heavy bolt (it flies true, goes deep, and pins a limb to the wall
 * behind it); the bow spans itself again after each shot. Right click looses a rope bolt: the
 * first one fixes one end of a rope where it hits (a body part, a wall, the floor), the next one
 * ties the other end, so you can string a ragdoll up from a wall or tie two of them together.
 * F cuts the last rope, R cuts them all.
 */
export class Crossbow extends HandTool {
  constructor(o) {
    super(o, { hip: [0.14, -0.15, -0.4], ads: [0, -0.098, -0.3], heavy: 1.1 });
    this.name = 'Crossbow';
    this.onFire = o.onFire;
    this.ropes = o.ropes;
    this.mount(buildCrossbow());
    this.cocked = 1; this.cockT = 0;
    this.pending = null;         // the first end of a rope, waiting for the second
    this.hint = '';
  }

  get controls() { return [['Left click', 'Bolt'], ['Right click', this.pending ? 'Rope bolt: tie the other end' : 'Rope bolt: fix one end'], ['F', 'Cut the last rope'], ['R', 'Cut every rope']]; }
  touch() { return { fire: ['Bolt', 'fire'], alt: ['Rope', 'grab'], reload: ['Cut all', 'reload'], inspect: ['Cut', 'inspect'] }; }
  ammo() { return { mag: this.cocked >= 1 && AMMO.has('bolt') ? 1 : 0, chamber: this.pending ? 'rope' : '', reserve: AMMO.label('bolt'), name: `Crossbow · bolts${this.ropes.list.length ? ` · ${this.ropes.list.length} rope${this.ropes.list.length > 1 ? 's' : ''}` : ''}`, low: !AMMO.has('bolt', 3) }; }
  crosshair() { return { gap: this.ads > 0.5 ? 0 : 3, dot: true, ads: this.ads > 0.7 }; }
  refill() { this.cocked = 1; this.cockT = 0; }

  tick(dt, input, ready) {
    const p = this.player;
    if (this.cocked < 1) {
      this.cockT += dt;
      const u = clamp(this.cockT / COCK_T);
      // tip it down, haul the string back onto the latch
      this.extra.rx = -Math.sin(u * Math.PI) * 0.55; this.extra.y = -Math.sin(u * Math.PI) * 0.06;
      this.cocked = u >= 1 ? 1 : u * 0.999;
      if (u > 0.5 && !this.clicked) { this.clicked = true; this.audio.play('boltBack'); }
      if (u >= 1) { this.audio.play('clipIn'); this.clicked = false; }
    } else { this.extra.rx *= 0.8; this.extra.y *= 0.8; }
    this.model.setDraw(this.cocked >= 1 ? 1 : clamp((this.cockT / COCK_T - 0.4) / 0.5));
    const loaded = this.cocked >= 1 && AMMO.has('bolt');
    this.model.bolt.visible = loaded && !this.pending;
    this.model.ropeBolt.visible = loaded && !!this.pending;
    if (!ready) return;
    if (input.wasPressed('KeyF')) { if (this.ropes.cutLast()) { this.audio.play('slice'); this.say?.('Rope cut'); } else if (this.pending) { this.pending = null; this.say?.('Rope dropped'); } }
    if (input.wasPressed('KeyR') && (this.ropes.list.length || this.pending)) { this.ropes.clear(); this.pending = null; this.audio.play('slice'); this.say?.('Every rope cut'); }
    if (!loaded || p.sprinting) return;
    if (input.mousePressed[0]) this.loose(false);
    else if (input.mousePressed[2]) this.loose(true);
  }

  loose(rope) {
    AMMO.take('bolt', 1);
    const { origin, dir } = this.aim();
    const from = this.muzzleWorld(new THREE.Vector3());
    const opts = { arrow: true, energy: 0.95, impulse: 7, speed: 78, range: 260, life: 6, size: 1, model: () => boltModel(rope) };
    if (rope) opts.onLand = (hit, d) => this.landRope(hit, d);
    this.onFire(origin, dir, from, opts);
    this.audio.play('bowShoot'); this.audio.play('click', 0.6);
    this.kick.kick(-5);
    this.player.addRecoil?.(0.01, 0);
    this.cocked = 0; this.cockT = 0;
    if (!AMMO.has('bolt')) this.say?.('No bolts left');
  }

  /** A rope bolt hit something: one end of a rope, or the other. */
  landRope(hit, dir) {
    const ud = hit.object.userData;
    let end = null;
    if (ud.ragdoll && !ud.armor) {
      const r = ud.ragdoll, part = r.parts[ud.part];
      if (!part || part.removed || r.removed) return;
      const b = part.body;
      _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert();
      end = { ragdoll: r, part: ud.part, body: b, local: hit.point.clone().sub(_a.set(b.position.x, b.position.y, b.position.z)).applyQuaternion(_q) };
    } else if (ud.gib?.body) {
      const b = ud.gib.body;
      end = { body: b, local: new THREE.Vector3() };
    } else if (!ud.brute && !ud.vehicle && !ud.grenade && !ud.button && !ud.glass) {
      end = { point: hit.point.clone().addScaledVector(dir, -0.02) };
    }
    if (!end) { this.say?.('The rope bolt didn\'t catch'); return; }
    if (!this.pending) { this.pending = end; this.say?.('One end fixed: shoot another rope bolt where the other end goes'); return; }
    const a = this.pending;
    this.pending = null;
    if (a.body && a.body === end.body) { this.say?.('Both ends on the same thing'); return; }
    const rope = this.ropes.tie(a, end);
    this.audio.play(rope ? 'tape' : 'deny');
    this.say?.(rope ? 'Rope tied' : `Too far apart for one rope (${MAX_LEN} m at most)`);
  }
}
