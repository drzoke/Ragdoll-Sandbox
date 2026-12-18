import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GrabTool } from './grab.js';
import { buildGravGun } from './modelsTools.js';
import { clamp } from '../core/util.js';

const GG = {
  range: 26,          // it pulls things in from this far
  hold: 2.6,          // and holds them this far in front of you (the wheel moves it)
  minDist: 1.6, maxDist: 6,
  maxForce: 9000,
  launch: 34,         // m/s on a launch
  punt: 22,           // m/s on a punt
  puntRange: 12,
};
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

/**
 * Gravity gun (in the spirit of the classic physics-game tool, its own design here): an orange
 * field gun. Right click yanks a whole ragdoll, a body part or a gib to a point just in front of
 * you and holds it there weightless; left click launches it hard enough to break bones on the
 * wall it hits, or, holding nothing, punts whatever is in front of you away with a blast of the
 * field. The wheel (or R / F) holds it nearer or further.
 *
 * Built on the grab tool: the same beam joint and physics program, with a stronger pull, a
 * fully weightless hold and much harder throws.
 */
export class GravityGun extends GrabTool {
  constructor(o) {
    super(o);
    this.name = 'Gravity Gun';
    this.short = 'Grav Gun';
    this.isGrab = true;
    // its own body: orange and black
    this.pivot.remove(this.gadget.root);
    this.gadget = buildGravGun();
    this.gadget.root.scale.setScalar(0.5);
    this.gadget.root.position.set(0, 0, 0.04);
    this.pivot.add(this.gadget.root);
    this.gadget.root.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    const anchor = (x, y, z) => { const a = new THREE.Object3D(); a.position.set(x, y, z); this.gadget.root.add(a); return a; };
    this.anchors = { grip: anchor(0, -0.112, 0.05), front: anchor(-0.05, -0.085, -0.14) };
    this.gadget.root.add(this.vmLight);
    this.vmLight.color.setHex(0xffa050);
    this.worldLight.color.setHex(0xffa050);
    for (const b of [this.beam, this.glow, this.halo]) b.mat.uniforms.tint.value.setRGB(1, 0.55, 0.2);
  }

  get controls() {
    return [['Right click', this.held ? 'Drop' : 'Pull and hold'], ['Left click', this.held ? 'Launch' : 'Punt'], ['Wheel or R / F', 'Hold closer / further']];
  }
  touch() {
    return this.held
      ? { fire: ['Launch', 'throw'], alt: ['Drop', 'grab'], reload: ['Closer', 'closer', 'hold'], inspect: ['Further', 'farther', 'hold'] }
      : { fire: ['Punt', 'throw'], alt: ['Pull', 'grab'] };
  }
  status() {
    if (!this.held) return { title: 'GRAVITY GUN', sub: 'Nothing held' };
    const h = this.held;
    return { title: 'HOLDING', sub: h.kind === 'gib' ? 'Chunk' : `${h.ragdoll.name} · ${h.ragdoll.health.parts[h.part].label}` };
  }

  grab(t) {
    const b = t.body;
    _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert();
    // held by the middle of what you hit (it spins less)
    const local = _v.set(t.point.x - b.position.x, t.point.y - b.position.y, t.point.z - b.position.z).applyQuaternion(_q).multiplyScalar(0.3);
    this.anchor.position.set(t.point.x, t.point.y, t.point.z);
    this.anchor.velocity.set(0, 0, 0);
    this.anchorTarget.copy(t.point);
    const joint = new CANNON.PointToPointConstraint(this.anchor, new CANNON.Vec3(0, 0, 0), b, new CANNON.Vec3(local.x, local.y, local.z), GG.maxForce);
    joint.collideConnected = true; joint.skipCollide = true;
    this.physics.world.addConstraint(joint);
    this.held = { ...t, local: local.clone(), joint };
    this.held.set = t.kind === 'ragdoll' ? this.connectedSet(t.ragdoll, t.part) : [b];
    this.dist = GG.hold;
    if (t.kind === 'ragdoll') { t.ragdoll.wake?.(); if (t.ragdoll.health.parts[t.part].attached) t.ragdoll.grabbed = true; if (t.ragdoll.brain?.state === 'stand') t.ragdoll.brain.fall?.(); }
    for (const body of this.held.set) body.wakeUp?.();
    this.addOutlines(this.held);
    this.act('grab', t.kind === 'ragdoll' ? { ragdoll: t.ragdoll, part: t.part, point: t.point.clone(), distance: t.distance } : { gib: t.gib, point: t.point.clone(), distance: t.distance });
    this.audio.play('grab');
    this.audio.play('whoosh', 0.6);
    this.kick.kick(-6);
  }

  throw() {
    const h = this.held;
    if (!h) return;
    const { dir } = this.aim();
    this.release(true);
    this.act('throw', { dir: dir.clone() });
    for (const b of h.set) {
      b.velocity.x = dir.x * GG.launch; b.velocity.y = dir.y * GG.launch + 1.5; b.velocity.z = dir.z * GG.launch;
    }
    h.body.angularVelocity.x += (Math.random() - 0.5) * 12;
    h.body.angularVelocity.z += (Math.random() - 0.5) * 12;
    if (h.kind === 'ragdoll') h.ragdoll.health.log('Launched by the gravity gun', 'warn');
    this.audio.play('throw'); this.audio.play('whoosh');
    this.flashBeam(h.body.position);
    this.kick.kick(20);
    this.player.addRecoil(0.035, 0);
    this.player.blastShake = Math.max(this.player.blastShake || 0, 0.25);
  }

  punt() {
    const t = super.pickTarget(GG.puntRange);
    const { origin, dir } = this.aim();
    this.kick.kick(14);
    this.player.addRecoil(0.02, 0);
    if (!t) { this.audio.play('whoosh'); this.flashBeam(origin.clone().addScaledVector(dir, 4)); return; }
    this.act('punt', t.kind === 'ragdoll' ? { ragdoll: t.ragdoll, part: t.part, point: t.point.clone(), distance: t.distance, dir: dir.clone() } : { gib: t.gib, point: t.point.clone(), distance: t.distance, dir: dir.clone() });
    const bodies = t.kind === 'ragdoll' ? this.connectedSet(t.ragdoll, t.part) : [t.body];
    const k0 = GG.punt * (1 - 0.45 * (t.distance / GG.puntRange));
    for (const b of bodies) {
      const k = (b === t.body ? 1.4 : 1) * k0;
      b.velocity.x += dir.x * k; b.velocity.y += dir.y * k + 2.5; b.velocity.z += dir.z * k;
      b.wakeUp?.();
    }
    if (t.kind === 'ragdoll') {
      t.ragdoll.wake?.();
      t.ragdoll.brain.onHit(t.part, dir);
      t.ragdoll.brain.fall?.();
    }
    this.audio.play('throw');
    this.flashBeam(t.point);
  }

  update(dt, input, active) {
    super.update(dt, input, active);
    // the held thing sits just in front of you (the grab tool's own range rules are wider)
    if (this.held) this.dist = clamp(this.dist, GG.minDist, GG.maxDist);
  }

  pickTarget(range) { return super.pickTarget(Math.max(range, GG.range)); }

  physicsProgram() {
    const p = super.physicsProgram();
    if (p) p.holdComp = 1;
    return p;
  }
}
