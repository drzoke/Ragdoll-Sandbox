import * as THREE from 'three';
import * as CANNON from '../../lib/cannon-es.js';
import { HandTool } from './handtool.js';
import { buildPoser } from './modelsTools.js';
import { basePose } from '../ragdoll/brain.js';
import { WORLD } from '../world/world.js';

const STATIC = CANNON.Body.STATIC, DYNAMIC = CANNON.Body.DYNAMIC;

/** The poses R cycles through. Angles in radians (see basePose in ragdoll/brain.js). */
export const POSES = [
  ['Stand', {}],
  ['T-pose', { shoulderL: [0, 1.55], shoulderR: [0, 1.55], elbowL: 0, elbowR: 0 }],
  ['Wave', { shoulderR: [0.3, 2.5], elbowR: 1.3, headYaw: -0.2 }],
  ['Hero', { shoulderR: [3.0, 0.1], elbowR: 0, shoulderL: [0.1, 0.25], elbowL: 1.6, hipL: [0.45, 0.06], kneeL: 0.5, chest: -0.1, neck: -0.15 }],
  ['Run', { hipL: [0.9, 0.02], kneeL: 1.3, hipR: [-0.45, 0.02], kneeR: 0.35, shoulderL: [-0.6, 0.12], shoulderR: [0.9, 0.12], elbowL: 1.4, elbowR: 1.4, spine: 0.15 }],
  ['Sit', { hipL: [1.5, 0.08], hipR: [1.5, 0.08], kneeL: 1.5, kneeR: 1.5, shoulderL: [0.5, 0.1], shoulderR: [0.5, 0.1], elbowL: 0.9, elbowR: 0.9 }],
  ['Kneel', { hipL: [1.4, 0.05], kneeL: 1.55, hipR: [0, 0.05], kneeR: 1.6, ankleR: 0.5, neck: 0.25, shoulderL: [0.3, 0.1], shoulderR: [0.3, 0.1], elbowL: 0.6, elbowR: 0.6 }],
  ['Hands up', { shoulderL: [2.6, 0.6], shoulderR: [2.6, 0.6], elbowL: 1.2, elbowR: 1.2 }],
  ['Thinker', { hipL: [1.5, 0.15], hipR: [1.5, 0.15], kneeL: 1.6, kneeR: 1.6, spine: 0.35, chest: 0.3, neck: 0.25, shoulderR: [1.4, 0.05], elbowR: 2.4, shoulderL: [0.6, 0.1], elbowL: 1.2 }],
];

/** Every body of a ragdoll (or just one part) stops in place, or lets go again. */
function setFixed(body, on) {
  if (on) {
    if (body.type === STATIC) return;
    body._mass0 = body.mass;
    body.velocity.set(0, 0, 0); body.angularVelocity.set(0, 0, 0);
    body.type = STATIC; body.mass = 0;
  } else {
    if (body.type !== STATIC || body._mass0 == null) return;
    body.type = DYNAMIC; body.mass = body._mass0; body._mass0 = null;
    body.wakeUp();
  }
  body.updateMassProperties();
  body.aabbNeedsUpdate = true;
}

export function freezeRagdoll(r, on) {
  if (!r || r.removed) return;
  if (on) r.wake();
  r.frozen = !!on;
  for (const n in r.parts) { const p = r.parts[n]; if (!p.removed) setFixed(p.body, on || !!p.pinned); }
  if (!on) r.wake();
}

export function pinPart(r, name, on) {
  const p = r?.parts[name];
  if (!p || p.removed) return;
  p.pinned = !!on;
  if (!r.frozen) { r.wake(); setFixed(p.body, on); }
  r.pinned = Object.values(r.parts).some((q) => q.pinned && !q.removed);
}

/** Lets go of every frozen and pinned ragdoll (the Clear button, a new map). */
export function releaseAll(ragdolls) {
  for (const r of ragdolls.list) {
    if (!r.frozen && !r.pinned) continue;
    for (const n in r.parts) r.parts[n].pinned = false;
    r.pinned = false;
    freezeRagdoll(r, false);
  }
}

/**
 * Pose tool (the ragdoll puppeteer). Left click a ragdoll freezes it exactly as it is, mid-fall
 * or mid-stride (click again to let it go). Right click pins just the part under the crosshair in
 * the air, so the rest dangles from it: pin a hand and pose the rest with the Grab tool. R puts the
 * ragdoll you are looking at into the next pose (T-pose, wave, hero, run, sit...) and freezes it.
 * F lets every frozen and pinned ragdoll go.
 */
export class PoseTool extends HandTool {
  constructor(o) {
    super(o, { hip: [0.14, -0.14, -0.34] });
    this.name = 'Pose Tool';
    this.short = 'Pose';
    this.ragdolls = o.ragdolls;
    this.mount(buildPoser());
    this.ray = new THREE.Raycaster(); this.ray.far = 40;
    this.poseIx = 0;
    this.glow = 0;
    this.hover = null;
  }

  get controls() { return [['Left click', 'Freeze / unfreeze a ragdoll'], ['Right click', 'Pin / unpin one body part'], ['R', 'Next pose (and freeze)'], ['F', 'Let every ragdoll go']]; }
  touch() { return { fire: ['Freeze', 'fire'], alt: ['Pin', 'grab'], reload: ['Pose', 'reload'], inspect: ['Free all', 'inspect'] }; }
  status() {
    const r = this.hover;
    const next = `R: ${POSES[this.poseIx][0]}`;
    if (!r) return { title: 'Pose Tool', sub: next };
    return { title: 'Pose Tool', sub: `${r.name}${r.frozen ? ' · frozen' : r.pinned ? ' · pinned' : ''} · ${next}` };
  }
  crosshair() { return { gap: this.hover ? 1 : 3, dot: true }; }

  look() {
    const { origin, dir } = this.aim();
    this.ray.set(origin, dir);
    const hit = this.ray.intersectObjects(this.ragdolls.meshes(), false)[0];
    const ud = hit?.object.userData;
    return ud?.ragdoll && !ud.ragdoll.removed ? { r: ud.ragdoll, part: ud.part } : null;
  }

  tick(dt, input, ready) {
    const t = ready ? this.look() : null;
    this.hover = t?.r || null;
    this.glow += ((t ? 1 : 0.3) - this.glow) * Math.min(1, dt * 10);
    this.model.ring.scale.setScalar(1 + 0.15 * Math.sin(this.time * 6) * this.glow);
    this.model.gem.rotation.y += dt * (1 + 4 * this.glow);
    this.extra.z *= 0.85;
    if (!ready) return;
    const zap = () => { this.audio.play('zap', 0.35); this.kick.kick(-1.5); this.extra.z = 0.02; };
    if (input.mousePressed[0] && t) { this.act('freeze', { ragdoll: t.r }); zap(); }
    if (input.mousePressed[2] && t) { this.act('pin', { ragdoll: t.r, part: t.part }); zap(); }
    if (input.wasPressed('KeyR') && t) { this.act('pose', { ragdoll: t.r, pose: this.poseIx, yaw: this.player.yaw ?? 0 }); this.poseIx = (this.poseIx + 1) % POSES.length; zap(); }
    if (input.wasPressed('KeyF')) { this.act('free', {}); this.audio.play('whoosh', 0.4); }
  }

  run(name, a) {
    const r = a.ragdoll;
    if (name === 'free') { releaseAll(this.ragdolls); return null; }
    if (!r || r.removed) return null;
    if (name === 'freeze') freezeRagdoll(r, !r.frozen);
    else if (name === 'pin') pinPart(r, a.part, !r.parts[a.part]?.pinned);
    else if (name === 'pose') this.pose(r, POSES[a.pose % POSES.length][1], a.yaw);
    return null;
  }

  /** Stand the ragdoll up in a pose where it is, facing whoever posed it, and freeze it there. */
  pose(r, over, yaw) {
    freezeRagdoll(r, false);
    const pose = { ...basePose(), ...over };
    const c = r.bodyPos('pelvis');
    const ground = WORLD.map?.groundAt ? WORLD.map.groundAt(c.x, c.z, c.y + 0.5) : 0;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    r.placeInPose(pose, new THREE.Vector3(c.x, ground + 1.2, c.z), q);
    // drop it so the lowest part just touches the floor
    let low = Infinity;
    for (const n in r.parts) { const p = r.parts[n]; if (!p.removed) low = Math.min(low, p.body.position.y - 0.06); }
    const dy = ground + 0.01 - low;
    for (const n in r.parts) { const b = r.parts[n].body; b.position.y += dy; b.previousPosition?.copy(b.position); b.interpolatedPosition?.copy(b.position); }
    r.sync();
    freezeRagdoll(r, true);
  }
}
