import * as THREE from 'three';
import { mergeGeometries } from '../world/build.js';
import { rand, clamp } from '../core/util.js';

/**
 * VS Undead's second boss: the Stalker. A tall, thin, pale thing that crawls on four long spider
 * legs, leaps over whatever is in its way and hides at the top of the trees.
 *
 * When it hides, a 15 second timer shows: find it up in the trees and shoot it, and it falls out
 * and lies stunned on its back for a few seconds (it takes extra damage then). If nobody finds it in
 * time it pounces on one of you from the tree, and that always hits.
 *
 * Like the Big Brute (boss.js), every game shows it and the host's game runs it. Anim codes on the
 * wire are the indexes in ANIMS. Faces -Z.
 */
const ANIMS = ['emerge', 'crawl', 'leap', 'swipe', 'climb', 'perch', 'pounce', 'fall', 'stunned', 'die', 'shriek', 'hop'];
const LEAPS = new Set(['leap', 'climb', 'hop', 'pounce', 'fall']);
const SPEED = 4.4, TURN = 3.4;
const SWIPE_RANGE = 2.4, SWIPE_HIT = 3.1, SWIPE_DMG = 18;
const LEAP_MIN = 6.5, LEAP_MAX = 15, LEAP_DMG = 22;
export const HIDE_TIME = 15;
const POUNCE_DMG = 42, STUN_T = 3.8, DIE_T = 6.5, SHRIEK_T = 1.3;
const E = { eyes: 0.8, shriek: 1.4, jump: 2.7, land: 3.55, EMERGE: 5.0 };    // the entrance
const RADIUS = 0.6;
const L1 = 0.82, L2 = 1.02;   // thigh and shin
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();
const _hip = new THREE.Vector3(), _t = new THREE.Vector3(), _dir = new THREE.Vector3(), _hint = new THREE.Vector3(), _zero = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ss = (u) => u * u * (3 - 2 * u);

const M = {
  skin: new THREE.MeshStandardMaterial({ color: 0x5e5850, roughness: 0.62 }),
  skinDark: new THREE.MeshStandardMaterial({ color: 0x2e2925, roughness: 0.75 }),
  bone: new THREE.MeshStandardMaterial({ color: 0x9a907c, roughness: 0.5 }),
  mouth: new THREE.MeshStandardMaterial({ color: 0x1c0606, roughness: 0.6 }),
  claw: new THREE.MeshStandardMaterial({ color: 0x241e1a, roughness: 0.35, metalness: 0.2 }),
  eyes: new THREE.MeshStandardMaterial({ color: 0x500800, emissive: 0xff1a00, emissiveIntensity: 4 }),
};
export const STALKER_MATERIALS = M;

const P = (geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)) });
const ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cap = (r, len, s = 8) => new THREE.CapsuleGeometry(r, len, 3, s);
const cone = (r, h, s = 5) => new THREE.ConeGeometry(r, h, s);

function part(parent, byMat, model, zone) {
  for (const [mat, geos] of byMat) {
    if (!geos.length) continue;
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.brute = model; m.userData.zone = zone;
    parent.add(m);
    model.meshes.push(m);
  }
}
function joint(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// legs: where they join the body (body space), where the feet stand (root space), which side
const LEGS = [
  { hip: [-0.15, 0.02, -0.34], rest: [-0.72, 0, -0.9], side: -1, front: true },
  { hip: [0.15, 0.02, -0.34], rest: [0.72, 0, -0.9], side: 1, front: true },
  { hip: [-0.13, 0.02, 0.4], rest: [-0.7, 0, 0.82], side: -1, front: false },
  { hip: [0.13, 0.02, 0.4], rest: [0.7, 0, 0.82], side: 1, front: false },
];

export class StalkerModel {
  constructor() {
    this.meshes = [];
    const root = this.root = new THREE.Group();
    root.scale.setScalar(1.15);
    const body = this.body = joint(root, 0, 0.8, 0);
    // ---- a long thin ribcage, a pinched waist, a small hind end; spine knobs along the top
    const ribs = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.TorusGeometry(0.17 - i * 0.006, 0.011, 4, 12, Math.PI * 1.4);
      ribs.push(P(g, 0, 0.0, -0.36 + i * 0.085, 0, 0, Math.PI * 0.8, 1, 0.85, 1));
    }
    part(body, [
      [M.skin, [
        P(ball(0.16), 0, 0.01, -0.16, 0, 0, 0, 0.95, 0.85, 1.9),            // chest
        P(cap(0.07, 0.3), 0, 0.02, 0.18, Math.PI / 2),                      // the waist
        P(ball(0.14), 0, 0.03, 0.44, 0, 0, 0, 0.9, 0.8, 1.35),              // hind end
      ]],
      [M.bone, [
        ...ribs,
        ...[-0.46, -0.34, -0.22, -0.1, 0.02, 0.14, 0.26, 0.38, 0.5].map((z, i) => P(cone(0.022, 0.07 + (i % 2) * 0.02), 0, 0.15 - Math.abs(z) * 0.06, z, -0.35)),
      ]],
      [M.skinDark, [P(box(0.06, 0.02, 0.5), 0, -0.12, -0.12)]],
    ], this, 'body');
    // ---- the neck reaches forward, the long head at the end of it
    const neck = this.neck = joint(body, 0, 0.1, -0.44);
    part(neck, [[M.skin, [P(cap(0.045, 0.28), 0, 0.06, -0.15, Math.PI / 2 - 0.5)]], [M.bone, [P(cone(0.02, 0.06), 0, 0.12, -0.1, -0.4), P(cone(0.018, 0.05), 0, 0.17, -0.2, -0.4)]]], this, 'body');
    const head = this.head = joint(neck, 0, 0.16, -0.3);
    // a long bare skull: deep sockets, four red eyes, a jaw full of needles
    part(head, [
      [M.skin, [P(ball(0.13), 0, 0.03, -0.07, 0, 0, 0, 0.8, 0.78, 1.6), P(ball(0.1, 10, 6), 0, 0.085, -0.15, 0, 0, 0, 1, 0.32, 0.9), P(ball(0.05, 8, 6), 0, 0.07, 0.08, 0, 0, 0, 1.4, 1, 1.2)]],
      [M.skinDark, [P(ball(0.05, 8, 6), 0.065, 0.035, -0.2, 0, 0, 0, 1, 0.8, 1.1), P(ball(0.05, 8, 6), -0.065, 0.035, -0.2, 0, 0, 0, 1, 0.8, 1.1)]],
      [M.mouth, [P(box(0.13, 0.06, 0.22), 0, -0.05, -0.14)]],
      [M.bone, [-0.05, -0.025, 0, 0.025, 0.05].map((x) => P(cone(0.009, 0.06, 4), x, -0.05, -0.23 + Math.abs(x) * 0.6, Math.PI))],
    ], this, 'head');
    const eyes = new THREE.Mesh(mergeGeometries([
      P(ball(0.026, 10, 8), 0.062, 0.04, -0.235), P(ball(0.026, 10, 8), -0.062, 0.04, -0.235),
      P(ball(0.017, 8, 6), 0.088, 0.01, -0.19), P(ball(0.017, 8, 6), -0.088, 0.01, -0.19),
    ]), M.eyes.clone());
    eyes.userData.brute = this; eyes.userData.zone = 'head';
    head.add(eyes); this.meshes.push(eyes);
    this.eyes = eyes;
    const jaw = this.jaw = joint(head, 0, -0.06, -0.02);
    part(jaw, [
      [M.skinDark, [P(ball(0.09), 0, -0.03, -0.13, 0, 0, 0, 0.85, 0.32, 1.75)]],
      [M.bone, [-0.055, -0.03, -0.01, 0.01, 0.03, 0.055].map((x) => P(cone(0.009, 0.06, 4), x, 0.015, -0.24 + Math.abs(x) * 0.6))],
    ], this, 'head');
    // ---- four long legs: thigh up to a high knee, shin down to a hooked claw
    const thighGeo = mergeGeometries([P(cap(0.04, L1 - 0.06), 0, L1 / 2, 0), P(ball(0.052, 8, 6), 0, L1, 0)]);
    const shinGeo = mergeGeometries([P(new THREE.CylinderGeometry(0.036, 0.013, L2 - 0.06, 7), 0, (L2 - 0.06) / 2, 0), P(ball(0.02, 6, 4), 0, L2 - 0.06, 0)]);
    const clawGeo = mergeGeometries([P(cone(0.018, 0.13, 5), 0, L2 + 0.0, 0)]);
    this.legs = LEGS.map((d) => {
      const thigh = new THREE.Group(), shin = new THREE.Group();
      root.add(thigh, shin);
      for (const [g, geo, mat] of [[thigh, thighGeo, M.skin], [shin, shinGeo, M.skin], [shin, clawGeo, M.claw]]) {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = true; m.userData.brute = this; m.userData.zone = 'leg';
        g.add(m); this.meshes.push(m);
      }
      return { ...d, thigh, shin, hipV: new THREE.Vector3(...d.hip), restV: new THREE.Vector3(...d.rest), foot: new THREE.Vector3(), knee: new THREE.Vector3(), world: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), stepT: -1, init: false };
    });
    this.flinch = 0;
    this.glow = 4;
  }

  setGlow(k) { if (Math.abs(this.glow - k) > 0.01) { this.glow = k; this.eyes.material.emissiveIntensity = k; } }

  /**
   * Pose it. p: body height, pitch, roll; head pitch and turn; jaw; feet: for each leg either a
   * target in root space, or null (it walks: the foot stays planted and steps when it falls behind).
   */
  apply(p, dt, moving) {
    const root = this.root, body = this.body;
    // the body eases between poses (the feet ease on their own)
    const c = this.cur || (this.cur = { y: p.y, pitch: 0, roll: 0, headX: 0, headY: 0, headX2: 0, jaw: 0, knees: 1 });
    const k = Math.min(1, dt * 12);
    for (const key of ['y', 'pitch', 'headX', 'headY', 'headX2', 'jaw', 'knees']) c[key] += ((p[key] ?? (key === 'knees' ? 1 : 0)) - c[key]) * k;
    c.roll += wrap((p.roll || 0) - c.roll) * k;
    body.position.y = c.y;
    body.rotation.set(c.pitch + this.flinch * 0.2, 0, c.roll);
    this.neck.rotation.set(c.headX, c.headY, 0);
    this.head.rotation.set(c.headX2 - this.flinch * 0.3, 0, 0);
    this.jaw.rotation.x = 0.1 + c.jaw * 0.8;
    root.updateMatrixWorld(true);
    body.updateMatrix();
    _m.copy(root.matrixWorld).invert();
    const stepping = this.legs.filter((l) => l.stepT >= 0);
    for (const l of this.legs) {
      const hip = _hip.copy(l.hipV).applyMatrix4(body.matrix);
      const target = p.feet?.[this.legs.indexOf(l)];
      if (!l.init) { l.world.copy(l.restV).applyMatrix4(root.matrixWorld); l.init = true; }
      if (target) {
        // posed: the foot goes to where the pose puts it (in root space)
        _t.copy(target).applyMatrix4(root.matrixWorld);
        l.world.lerp(_t, Math.min(1, dt * 14));
        l.stepT = -1;
      } else {
        // walking: plant the feet, step when one falls too far behind (never two neighbours at once)
        const rest = _t.copy(l.restV).applyMatrix4(root.matrixWorld);
        if (l.stepT >= 0) {
          l.stepT += dt / 0.16;
          const u = Math.min(1, l.stepT);
          l.world.lerpVectors(l.from, l.to, ss(u));
          l.world.y += Math.sin(u * Math.PI) * 0.28;
          if (u >= 1) { l.stepT = -1; this.onStep?.(l); }
        } else {
          const far = l.world.distanceTo(rest);
          const busy = stepping.some((o) => o !== l && (o.side === l.side || o.front === l.front));
          if ((far > 0.5 || (far > 0.12 && !moving)) && !busy) {
            l.stepT = 0; l.from.copy(l.world);
            l.to.copy(rest).addScaledVector(this.vel || _zero, 0.14);
            l.to.y = this.groundY?.(l.to.x, l.to.z) ?? 0;
            stepping.push(l);
          }
        }
      }
      // two-bone IK in root space: the knee goes up and out
      const foot = l.foot.copy(l.world).applyMatrix4(_m);
      const dir = _dir.copy(foot).sub(hip);
      let d = dir.length();
      const maxD = L1 + L2 - 0.01;
      if (d > maxD) { dir.multiplyScalar(maxD / d); foot.copy(hip).add(dir); d = maxD; }
      d = Math.max(d, 0.25);
      dir.normalize();
      const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const hint = _hint.set(l.side * 0.75, c.knees, l.front ? -0.15 : 0.15);
      hint.addScaledVector(dir, -hint.dot(dir)).normalize();
      l.knee.copy(hip).addScaledVector(dir, a).addScaledVector(hint, h);
      l.thigh.position.copy(hip);
      l.thigh.quaternion.setFromUnitVectors(UP, _t.copy(l.knee).sub(hip).normalize());
      l.shin.position.copy(l.knee);
      l.shin.quaternion.setFromUnitVectors(UP, _t.copy(foot).sub(l.knee).normalize());
    }
  }
}

/** The pose for an animation at time t (o: walk phase, which leg swipes, a leap's progress). */
function stalkerPose(anim, t, o = {}) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const breathe = Math.sin(t * 2.2) * 0.02;
  switch (anim) {
    case 'swipe': {
      const s = o.side || 1, i = s < 0 ? 0 : 1;
      const up = ss(clamp(t / 0.32)), down = ss(clamp((t - 0.32) / 0.14)), back = ss(clamp((t - 0.55) / 0.35));
      const raise = up * (1 - back);
      const feet = [null, null, null, null];
      const f = V(s * 0.35, 1.55, -1.1).lerp(V(-s * 0.05, 0.15, -1.55), down).lerp(V(s * 0.72, 0, -0.9), back);
      feet[i] = f;
      return { y: 0.8 + 0.25 * raise, pitch: 0.4 * raise - 0.15 * down * (1 - back), headX: -0.2 * raise, jaw: 0.7 * raise, feet };
    }
    case 'shriek': {
      const k = ss(clamp(t / 0.3)) * (1 - ss(clamp((t - SHRIEK_T + 0.25) / 0.25)));
      return { y: 0.8 + 0.3 * k, pitch: 0.5 * k, headX: 0.35 * k, headX2: 0.25 * k, headY: Math.sin(t * 40) * 0.05 * k, jaw: k,
        feet: [V(-0.6, 0.2 * k, -1.1), V(0.6, 0.2 * k, -1.1), V(-0.72, 0, 0.7), V(0.72, 0, 0.7)] };
    }
    case 'leap': case 'climb': case 'hop': case 'pounce': {
      const u = clamp(o.u ?? 0);
      const crouch = 1 - ss(clamp(u / 0.12)), land = ss(clamp((u - 0.85) / 0.15));
      const pitch = (0.35 - 0.7 * u) * (1 - crouch);
      const reach = anim === 'pounce' ? 1.3 : 1;
      return { y: 0.25 + 0.2 * (1 - crouch) - 0.1 * land, pitch, jaw: anim === 'pounce' ? 1 : 0.4, headX: anim === 'pounce' ? 0.2 : 0,
        feet: [V(-0.45 * reach, -0.35 + 0.3 * land, -1.15 * reach), V(0.45 * reach, -0.35 + 0.3 * land, -1.15 * reach), V(-0.4, -0.3 + 0.2 * land, 1.1), V(0.4, -0.3 + 0.2 * land, 1.1)] };
    }
    case 'perch': {
      // crouched in the fork, head down towards you, the legs hooked round the branches
      return { y: 0.32 + breathe, pitch: -0.4, headX: 0.25, headY: Math.sin(t * 0.55) * 0.7, headX2: Math.sin(t * 0.9) * 0.1, jaw: 0.05, knees: 1,
        feet: [V(-0.5, -0.4, -0.55), V(0.5, -0.35, -0.6), V(-0.42, -0.75, 0.4), V(0.42, -0.85, 0.3)] };
    }
    case 'fall': {
      return { y: 0.5, pitch: Math.sin(t * 7) * 0.6, roll: t * 8, jaw: 1, knees: 1,
        feet: [V(-0.5, 0.6, -0.6), V(0.5, 0.7, -0.5), V(-0.5, 0.5, 0.5), V(0.5, 0.65, 0.6)] };
    }
    case 'stunned': {
      const flip = 1 - ss(clamp((t - STUN_T + 0.6) / 0.6));
      const tw = (i) => Math.sin(t * 13 + i * 1.7) * 0.18 * flip;
      if (flip < 0.02) return stalkerPose('crawl', t, o);
      return { y: 0.32 + 0.4 * (1 - flip), pitch: 0, roll: Math.PI * flip, jaw: 0.6 * flip + 0.1, headX: -0.3 * flip, knees: flip > 0.5 ? -0.6 : 1,
        feet: [V(-0.55, 0.9 + tw(0), -0.7), V(0.55, 0.95 + tw(1), -0.65), V(-0.5, 0.85 + tw(2), 0.6), V(0.5, 0.9 + tw(3), 0.65)].map((f, i) => f.lerp(V(...LEGS[i].rest), 1 - flip)) };
    }
    case 'die': {
      const flip = ss(clamp(t / 0.8)), curl = ss(clamp((t - 0.6) / 2));
      const tw = (i) => Math.sin(t * 16 + i * 2) * 0.15 * (1 - curl);
      return { y: 0.8 - 0.5 * flip, pitch: 0, roll: Math.PI * flip, jaw: 0.9 - 0.5 * curl, headX: -0.4 * flip, knees: -0.6,
        feet: [V(-0.3, 0.75 + tw(0), -0.35), V(0.3, 0.8 + tw(1), -0.3), V(-0.28, 0.7 + tw(2), 0.3), V(0.28, 0.75 + tw(3), 0.35)].map((f, i) => f.lerp(V(...LEGS[i].rest), 1 - flip)) };
    }
    default: {   // crawl / idle
      const sp = o.speed || 0;
      return { y: 0.8 + breathe + Math.sin((o.walkPh || 0) * 2) * 0.03 * sp, pitch: -0.1 - 0.08 * sp, headX: 0.3, headY: Math.sin(t * 0.8) * 0.25 * (1 - sp), headX2: Math.sin(t * 1.3) * 0.08, jaw: 0.08 + Math.max(0, Math.sin(t * 0.7)) * 0.1, feet: null };
    }
  }
}

/** A point along a leap from a to b with apex h above the straight line. */
function arc(out, a, b, h, u) { return out.lerpVectors(a, b, u).setY(a.y + (b.y - a.y) * u + 4 * h * u * (1 - u)); }

export class StalkerFight {
  constructor(mode) {
    this.mode = mode;
    this.G = mode.G;
    this.title = 'The Stalker';
    this.model = new StalkerModel();
    this.model.fight = this;
    this.model.groundY = (x, z) => this.G.map.groundAt(x, z, 3);
    this.model.vel = new THREE.Vector3();
    this.model.onStep = (l) => { if (this.near(1) > 0.5 && Math.random() < 0.6) this.G.audio.play('skitter', this.near(0.35)); };
    this.model.root.visible = false;
    this.G.scene.add(this.model.root);
    this.active = false;
    this.pos = new THREE.Vector3(); this.shown = new THREE.Vector3(); this.netPos = new THREE.Vector3(); this.lastShown = new THREE.Vector3();
    this.yaw = 0; this.netYaw = 0;
    this.hp = 1; this.max = 1;
    this.anim = 'crawl'; this.at = 0; this.walkPh = 0; this.speed = 0; this.side = 1;
    this.cine = false; this.cineT = 0;
    this.L = { a: new THREE.Vector3(), b: new THREE.Vector3(), dur: 1, h: 1 };
    this.light = new THREE.PointLight(0xc0d0ff, 0, 8, 1.6);
    this.G.scene.add(this.light);
    this.buildUi();
    const head = { body: { position: new THREE.Vector3() }, removed: false };
    const chest = { body: { position: new THREE.Vector3() }, removed: false };
    const feet = { body: { position: new THREE.Vector3() }, removed: false };
    this.foe = { brute: true, removed: false, hidden: false, zombie: true, parts: { head, chest, pelvis: feet, footL: feet, footR: feet }, health: { alive: true, parts: { head: { attached: true } } } };
  }

  buildUi() {
    // the health bar and the cutscene bars are the Brute's (only one boss at a time)
    const b = this.mode.brute;
    this.ui = { bar: b.ui.bar, cine: b.ui.cine };
    this.ui.hunt = document.createElement('div');
    this.ui.hunt.id = 'vs-hunt';
    this.ui.hunt.className = 'hidden';
    this.ui.hunt.innerHTML = `<b>15</b><span>The Stalker is hiding ${this.G.map.def?.perchHide || 'in the treetops'}. Find it and shoot it before it finds you.</span>`;
    document.getElementById('hud').appendChild(this.ui.hunt);
  }

  get host() { return this.mode.host; }
  get alive() { return this.active && this.anim !== 'die'; }
  /** Sentries and mines can't see it while it hides (or during its entrance). */
  get targetable() { return this.alive && this.anim !== 'emerge' && this.anim !== 'perch' && this.anim !== 'climb' && this.anim !== 'hop'; }
  get hidden() { return this.anim === 'perch'; }

  // ================================================================ start and end
  begin({ x, z, yaw, hp, max, wave, t }) {
    const m = this.model, G = this.G;
    this.active = true;
    const perches = G.map.perches || [];
    const tree = perches[t] || { top: new THREE.Vector3(x + 4, 5, z + 4), x: x + 4, z: z + 4 };
    this.tree = t; this.lastTree = t;
    this.introFrom = tree.top.clone().add(new THREE.Vector3(0, 0.25, 0));
    this.landAt = new THREE.Vector3(x, G.map.groundAt(x, z, 3), z);
    this.pos.copy(this.introFrom); this.shown.copy(this.pos); this.netPos.copy(this.pos); this.lastShown.copy(this.pos);
    this.yaw = this.netYaw = yaw;
    this.hp = hp; this.max = max; this.shownHp = hp;
    this.fired = new Set();
    this.setAnim('emerge');
    for (const l of m.legs) l.init = false;
    m.root.visible = true;
    m.root.position.copy(this.pos); m.root.rotation.y = yaw;
    m.setGlow(0);
    this.foe.health.alive = true; this.foe.removed = false;
    this.swipeCd = 0; this.leapCd = 3; this.hideCd = 32; this.seekT = 0; this.target = null;
    this.hideAt = [0.68, 0.34];
    this.hitPts = {}; this.sendT = 0; this.enraged = false; this.hops = 0;
    this.ui.bar.querySelector('b').textContent = this.title;
    this.ui.cine.querySelector('.vs-cine-title b').textContent = this.title;
    this.ui.cine.querySelector('.vs-cine-title span').textContent = `Wave ${wave} boss`;
    this.startCine();
  }

  clear() {
    if (!this.active && !this.model.root.visible) return;
    this.active = false;
    this.model.root.visible = false;
    this.light.intensity = 0;
    this.foe.health.alive = false; this.foe.removed = true;
    this.ui.bar.classList.add('hidden');
    this.ui.bar.classList.remove('dying');
    this.ui.hunt.classList.add('hidden');
    document.body.classList.remove('vs-hunting');
    this.endCine(true);
  }

  setAnim(a) {
    if (a === this.anim && a !== 'swipe' && !LEAPS.has(a)) return;
    const prev = this.anim;
    this.anim = a; this.at = 0;
    this.onAnim(a, prev);
  }

  /** Every game: sounds and messages when an animation starts. */
  onAnim(a, prev) {
    const A = this.G.audio, mode = this.mode;
    if (a === 'shriek') { A.play('shriek', this.near(1.1)); this.G.player.blastShake = Math.max(this.G.player.blastShake || 0, 0.3 * this.near(1)); }
    else if (a === 'swipe') A.play('hiss', this.near(0.8));
    else if (a === 'leap' || a === 'hop' || a === 'climb') A.play('whoosh', this.near(0.7));
    else if (a === 'pounce') { A.play('shriek', 1.2); this.G.player.blastShake = Math.max(this.G.player.blastShake || 0, 0.5); }
    else if (a === 'perch') A.play('hiss', this.near(0.5));
    else if (a === 'fall') { A.play('shriek', this.near(0.9)); if (prev === 'perch') mode.pop('Found it! It fell: hit it while it\'s down', 'big'); }
    else if (a === 'die') { A.play('bossDown', this.near(1)); this.ui.bar.classList.add('dying'); }
  }

  near(v) { const d = this.G.player.pos.distanceTo(this.shown); return v * clamp(14 / (d + 6), 0.2, 1.2); }

  // ================================================================ the entrance
  startCine() {
    this.cine = true; this.cineT = 0;
    this.ui.cine.classList.remove('hidden', 'titled');
    document.body.classList.add('vs-cine');
    this.mode.closeShop();
    const d = _v.copy(this.landAt).sub(this.introFrom).setY(0);
    if (d.lengthSq() < 0.01) d.set(0, 0, 1);
    d.normalize();
    this.camAt = this.landAt.clone().addScaledVector(d, 4.2).add(new THREE.Vector3(-d.z * 1.6, 0, d.x * 1.6)).setY(1.15);
    this.camLook = this.introFrom.clone();
  }

  endCine(quiet = false) {
    if (!this.cine) return;
    this.cine = false;
    this.ui.cine.classList.add('hidden');
    document.body.classList.remove('vs-cine');
    if (!quiet) this.mode.banner('Bring it down', `It leaps and it hides ${this.G.map.def?.perchIn || 'in the trees'}. Keep looking up.`, 4);
  }

  updateCine(dt) {
    this.cineT += dt;
    const t = this.cineT;
    if (this.G.input.wasPressed('Space') && t > 1) this.endCine();
    if (t >= E.EMERGE + 0.2 || this.anim !== 'emerge') this.endCine();
    if (!this.cine) return;
    if (t > E.shriek && !this.ui.cine.classList.contains('titled')) this.ui.cine.classList.add('titled');
    const cam = this.G.camera;
    // look at it (smoothly), and push in once it has landed
    const want = _v.copy(this.shown).add(_w.set(0, t > E.land ? 0.9 : 0.4, 0));
    this.camLook.lerp(want, Math.min(1, dt * (t > E.jump && t < E.land ? 9 : 4)));
    const push = ss(clamp((t - E.land) / 1.4));
    cam.position.copy(this.camAt).lerp(_w.copy(this.landAt).setY(0.9), push * 0.3);
    const shake = (this.shake = Math.max(0, (this.shake || 0) - dt * 1.8)) * 0.1;
    cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake;
    _m.lookAt(cam.position, this.camLook, UP);
    cam.quaternion.setFromRotationMatrix(_m);
    cam.updateMatrixWorld();
  }

  /** Where it is during the entrance (every game, from the same timeline). */
  emergePos(out) {
    const t = this.at;
    if (t < E.jump) return out.copy(this.introFrom);
    if (t < E.land) return arc(out, this.introFrom, this.landAt, 1.6, (t - E.jump) / (E.land - E.jump));
    return out.copy(this.landAt);
  }

  emergePose(t) {
    if (t < E.shriek) {
      const p = stalkerPose('perch', t);
      return p;
    }
    if (t < E.jump) {
      const p = stalkerPose('shriek', t - E.shriek);
      p.y -= 0.35; p.feet = stalkerPose('perch', t).feet;
      return p;
    }
    if (t < E.land) return stalkerPose('leap', t, { u: (t - E.jump) / (E.land - E.jump) });
    // landed: crouched low, then it rises and hisses
    const rise = ss(clamp((t - E.land - 0.4) / 0.8));
    const p = stalkerPose('crawl', t);
    p.y = 0.3 + 0.5 * rise; p.jaw = 0.8 * (1 - rise) + 0.1; p.headX = 0.3 * (1 - rise);
    p.feet = LEGS.map((l) => new THREE.Vector3(...l.rest).multiplyScalar(1.15 - 0.15 * rise));
    return p;
  }

  // ================================================================ every frame, every game
  update(dt) {
    if (!this.active) return;
    const m = this.model;
    this.at += dt;
    if (this.host) this.think(dt);
    else if (this.anim === 'emerge') this.emergePos(this.pos);
    else if (LEAPS.has(this.anim)) {
      // a friend: the same arc as the host
      const L = this.L;
      arc(this.pos, L.a, L.b, L.h, clamp(this.at / L.dur));
      this.yaw += wrap(this.netYaw - this.yaw) * Math.min(1, dt * 10);
    } else {
      const k = Math.min(1, dt * 10);
      this.pos.lerp(this.netPos, k);
      this.yaw += wrap(this.netYaw - this.yaw) * k;
      this.walkPh += dt * this.speed * 2.6;
    }
    this.shown.copy(this.pos);
    // the pose
    m.flinch = Math.max(0, m.flinch - dt * 4);
    const a = this.anim;
    let p;
    if (a === 'emerge') {
      p = this.emergePose(this.at);
      if (this.at > E.eyes && !this.fired.has('eyes')) { this.fired.add('eyes'); this.G.audio.play('hiss', this.near(0.7)); }
      if (this.at > E.shriek && !this.fired.has('shriek')) { this.fired.add('shriek'); this.G.audio.play('shriek', this.near(1.2)); this.shake = 1; }
      if (this.at > E.jump && !this.fired.has('jump')) { this.fired.add('jump'); this.G.audio.play('whoosh', this.near(0.8)); }
      if (this.at > E.land && !this.fired.has('land')) { this.fired.add('land'); this.G.audio.play('thud', this.near(1)); this.dust(this.landAt, 10); this.shake = 1.2; }
    } else if (LEAPS.has(a) && a !== 'fall') p = stalkerPose(a, this.at, { u: this.at / this.L.dur });
    else p = stalkerPose(a, this.at, { walkPh: this.walkPh, speed: this.speed, side: this.side });
    m.vel.copy(this.shown).sub(this.lastShown).multiplyScalar(1 / Math.max(dt, 1e-3)).setY(0);
    this.lastShown.copy(this.shown);
    m.root.position.copy(this.shown);
    m.root.rotation.y = this.yaw;
    if (a === 'die') {
      const sink = ss(clamp((this.at - 4) / 2.4));
      m.root.position.y -= sink * 1.2;
      if (this.at > DIE_T) m.root.visible = false;
    }
    m.apply(p, dt, this.speed > 0.15 && !LEAPS.has(a));
    // the eyes: out while it hides (a glint now and then gives it away), lit otherwise
    let glow = 4;
    if (a === 'perch') glow = (this.at % 3.1) < 0.18 ? 2.6 : 0.12;
    else if (a === 'emerge') glow = this.at < E.eyes ? 0 : Math.min(4, (this.at - E.eyes) * 6) * (Math.random() < 0.05 ? 0.3 : 1);
    else if (a === 'die') glow = 4 * (1 - clamp(this.at / 1.5));
    else if (this.enraged) glow = 5 + Math.sin(this.at * 10);
    m.setGlow(glow);
    this.light.position.copy(this.shown).add(_v.set(0, 2.2, 0));
    this.light.intensity = !m.root.visible || a === 'perch' || a === 'hop' || a === 'climb' ? 0 : this.cine ? 7 : a === 'die' ? 2.5 * (1 - clamp(this.at / DIE_T)) : 2.5;
    // the health bar and the hunt timer
    const shownHp = (this.shownHp += (this.hp - this.shownHp) * Math.min(1, dt * 3));
    const showBar = a !== 'emerge' || this.at > E.shriek;
    this.ui.bar.classList.toggle('hidden', !showBar || (a === 'die' && this.at > 2.5));
    if (showBar) {
      this.ui.bar.querySelector('i').style.width = `${(100 * clamp(this.hp / this.max)).toFixed(1)}%`;
      this.ui.bar.querySelector('u').style.width = `${(100 * clamp(shownHp / this.max)).toFixed(1)}%`;
      this.ui.bar.classList.toggle('rage', this.enraged);
    }
    const hunting = a === 'perch' || a === 'climb' || a === 'hop';
    this.ui.hunt.classList.toggle('hidden', !hunting);
    document.body.classList.toggle('vs-hunting', hunting);
    if (hunting) {
      const left = a === 'perch' ? Math.max(0, HIDE_TIME - this.at) : HIDE_TIME;
      const n = String(Math.ceil(left));
      const b = this.ui.hunt.firstChild;
      if (b.textContent !== n) {
        b.textContent = n;
        if (a === 'perch' && left < 5.5 && left > 0) this.G.audio.play('beep', 0.6);
      }
      this.ui.hunt.classList.toggle('low', left < 5.5);
      // a creak or a click from up there now and then: listen
      this.creakT = (this.creakT ?? 2) - dt;
      if (a === 'perch' && this.creakT <= 0) { this.creakT = rand(2.5, 4.5); this.G.audio.play('skitter', this.near(0.5)); }
    }
    // the sentries and mines: where its head, chest and feet are
    const f = this.foe.parts;
    m.head.getWorldPosition(f.head.body.position);
    m.body.getWorldPosition(f.chest.body.position);
    f.pelvis.body.position.copy(this.shown).setY(this.shown.y + 0.2);
    this.foe.health.alive = this.alive;
    // you can't walk through it
    const P = this.G.player.pos;
    if (this.alive && a !== 'emerge' && !LEAPS.has(a) && a !== 'perch' && this.shown.y < 0.6) {
      const dx = P.x - this.shown.x, dz = P.z - this.shown.z, d = Math.hypot(dx, dz);
      if (d < RADIUS + 0.35 && d > 1e-3 && P.y < 1.6) { const push = (RADIUS + 0.35 - d) / d; P.x += dx * push; P.z += dz * push; }
    }
    if (this.cine) this.updateCine(dt);
  }

  dust(p, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.mode.smoke.puff(new THREE.Vector3(p.x + Math.cos(a) * 0.5, p.y + 0.1, p.z + Math.sin(a) * 0.5), new THREE.Vector3(Math.cos(a) * 1.8, 0.3, Math.sin(a) * 1.8), { size: 0.45, grow: 2.4, life: 1.8, opacity: 0.35, color: 0x5d4e3b });
    }
  }

  // ================================================================ the host: the fight
  people() { return this.mode.brute.people(); }

  /** A leap from where it is to b (apex h above the line), taking dur seconds. */
  startLeap(anim, b, h, dur) {
    const L = this.L;
    L.a.copy(this.pos); L.b.copy(b); L.h = h; L.dur = dur;
    this.setAnim(anim);
    this.send(true);
  }

  /** The treetops it can hide in: away from everyone, not too deep in the fog. */
  pickTree(from, maxD = 30) {
    const perches = this.G.map.perches || [];
    const ppl = this.people();
    const ok = [];
    perches.forEach((t, i) => {
      if (i === this.tree) return;
      const dp = ppl.length ? Math.min(...ppl.map((p) => Math.hypot(p.pos.x - t.x, p.pos.z - t.z))) : 20;
      const df = Math.hypot(from.x - t.x, from.z - t.z);
      if (dp > 9 && dp < 26 && df < maxD) ok.push(i);
    });
    if (!ok.length) perches.forEach((t, i) => { if (i !== this.tree) ok.push(i); });
    return ok.length ? ok[Math.floor(Math.random() * ok.length)] : -1;
  }

  think(dt) {
    const a = this.anim, G = this.G;
    this.sendT -= dt;
    if (a === 'emerge') {
      this.emergePos(this.pos);
      if (this.at >= E.EMERGE) { this.pos.copy(this.landAt); this.setAnim('crawl'); this.send(true); }
      else if (this.sendT <= 0) this.send();
      return;
    }
    if (a === 'die') { if (this.sendT <= 0) this.send(); return; }
    this.enraged = this.hp < this.max * 0.35;
    const rage = this.enraged ? 1.2 : 1;
    this.swipeCd -= dt; this.leapCd -= dt; this.hideCd -= dt; this.seekT -= dt;
    const ppl = this.people();
    if (this.seekT <= 0 || (this.target && !ppl.some((p) => p.id === this.target.id))) {
      this.seekT = 1;
      let best = null, bd = 1e9;
      for (const p of ppl) { const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z); if (d < bd) { bd = d; best = p; } }
      this.target = best;
    }
    const T = this.target && ppl.find((p) => p.id === this.target.id);
    let want = this.yaw, dist = 99;
    if (T) {
      const dx = T.pos.x - this.pos.x, dz = T.pos.z - this.pos.z;
      dist = Math.hypot(dx, dz);
      want = Math.atan2(-dx, -dz);
    }
    const diff = wrap(want - this.yaw);
    let moving = 0;
    if (LEAPS.has(a)) {
      const L = this.L;
      if (a === 'pounce') {
        // it always gets you: the landing follows its prey
        const prey = ppl.find((p) => p.id === this.prey) || T;
        if (prey) { L.b.set(prey.pos.x, prey.pos.y, prey.pos.z); this.yaw += clamp(wrap(Math.atan2(-(L.b.x - this.pos.x), -(L.b.z - this.pos.z)) - this.yaw), -6 * dt, 6 * dt); }
      } else if (a !== 'fall') this.yaw += clamp(wrap(Math.atan2(-(L.b.x - L.a.x), -(L.b.z - L.a.z)) - this.yaw), -8 * dt, 8 * dt);
      const u = clamp(this.at / L.dur);
      arc(this.pos, L.a, L.b, L.h, u);
      if (u >= 1) this.landed(a, ppl);
    } else if (a === 'perch') {
      // facing whoever is closest, waiting
      this.yaw += clamp(diff, -0.6 * dt, 0.6 * dt);
      if (this.at >= HIDE_TIME) this.startPounce(ppl);
    } else if (a === 'stunned') {
      if (this.at >= STUN_T) { this.setAnim('crawl'); this.leapCd = 1.5; this.send(true); }
    } else if (a === 'shriek') {
      this.yaw += clamp(diff, -2 * dt, 2 * dt);
      if (this.at >= SHRIEK_T) this.goHide();
    } else if (a === 'swipe') {
      this.yaw += clamp(diff, -1.5 * dt, 1.5 * dt);
      if (this.at > 0.4 && !this.hitDone) { this.hitDone = true; this.swipeHit(); }
      if (this.at > 0.9 / rage) { this.setAnim('crawl'); this.swipeCd = rand(0.4, 0.9) / rage; this.send(true); }
    } else {
      // crawling after the nearest of you
      this.yaw += clamp(diff, -TURN * rage * dt, TURN * rage * dt);
      const due = this.hideAt.length && this.hp < this.max * this.hideAt[0];
      if ((due || this.hideCd <= 0) && G.map.perches?.length) {
        if (due) this.hideAt.shift();
        this.hideCd = rand(38, 50);
        this.setAnim('shriek'); this.send(true);
      } else if (T && dist < SWIPE_RANGE && this.swipeCd <= 0 && Math.abs(diff) < 0.8) {
        this.side = Math.random() < 0.5 ? 1 : -1; this.hitDone = false;
        this.setAnim('swipe'); this.send(true);
      } else if (T && dist > LEAP_MIN && dist < LEAP_MAX && this.leapCd <= 0 && Math.abs(diff) < 0.6) {
        // leap at them, landing just short
        const k = (dist - 1.3) / dist;
        const b = _v.set(this.pos.x + (T.pos.x - this.pos.x) * k, 0, this.pos.z + (T.pos.z - this.pos.z) * k);
        b.y = G.map.groundAt(b.x, b.z, 3);
        this.leapCd = rand(3.5, 6) / rage;
        this.startLeap('leap', b.clone(), 1.2 + dist * 0.08, 0.5 + dist * 0.045);
      } else if (T && dist > SWIPE_RANGE - 0.6) {
        moving = SPEED * rage * clamp(1.3 - Math.abs(diff), 0.25, 1);
        // something in the way (a tree, the fence, a crate): over it
        if (this.leapCd < 2.5 && this.blockedAhead()) {
          const f = _w.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
          for (const R of [4, 5.5, 3]) {
            const b = _v.copy(this.pos).addScaledVector(f, R);
            if (!this.mode.blocked(b.x, b.z, 0.7) && this.inField(b)) {
              b.y = G.map.groundAt(b.x, b.z, 3);
              this.leapCd = 2.5;
              this.startLeap('leap', b.clone(), 2.2, 0.75);
              moving = 0;
              break;
            }
          }
        }
      }
    }
    this.speed += ((moving ? 1 : 0) - this.speed) * Math.min(1, dt * 5);
    if (moving && this.anim === 'crawl') {
      this.pos.addScaledVector(_v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), moving * dt);
      this.walkPh += dt * moving * 2.6;
      this.collide();
      this.pos.y = G.map.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.6);
    }
    if (this.sendT <= 0) this.send();
  }

  inField(p) { const b = this.G.map.bounds; return p.x > b.minX + 1.5 && p.x < b.maxX - 1.5 && p.z > b.minZ + 1.5 && p.z < b.maxZ - 1.5; }

  blockedAhead() {
    const f = _w.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const c = _v.copy(this.pos).addScaledVector(f, 1.3);
    return this.mode.blocked(c.x, c.z, 0.45) || !this.inField(c);
  }

  collide() {
    const G = this.G, b = G.map.bounds, p = this.pos, r = 0.55;
    p.x = clamp(p.x, b.minX + 1.5, b.maxX - 1.5); p.z = clamp(p.z, b.minZ + 1.5, b.maxZ - 1.5);
    for (const c of G.map.near(p.x - r, 0.2, p.z - r, p.x + r, 2.5, p.z + r)) {
      if (c.off || c.max.y < 0.4) continue;
      const ox = Math.min(p.x + r - c.min.x, c.max.x - (p.x - r)), oz = Math.min(p.z + r - c.min.z, c.max.z - (p.z - r));
      if (ox <= 0 || oz <= 0) continue;
      if (ox < oz) p.x += p.x < (c.min.x + c.max.x) / 2 ? -ox : ox;
      else p.z += p.z < (c.min.z + c.max.z) / 2 ? -oz : oz;
    }
  }

  /** It shrieked: up into a tree, then a tree or two further, then still. A few of the dead come. */
  goHide() {
    const i = this.pickTree(this.pos, 40);
    if (i < 0) { this.setAnim('crawl'); return; }
    this.tree = i;
    const t = this.G.map.perches[i];
    const d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
    this.hops = Math.random() < 0.6 ? 1 : 2;
    this.startLeap('climb', t.top.clone().add(_v.set(0, 0.25, 0)), 2 + d * 0.06, 0.8 + d * 0.035);
    const n = 2 + Math.floor(Math.random() * 2);
    let got = 0;
    for (let k = 0; k < n; k++) if (this.mode.spawnZombie({ minion: true })) got++;
    for (const id of this.mode.players()) this.mode.sendPop(id, got ? `It went for ${this.G.map.def?.perchGo || 'the trees'}. ${got} of the dead came out of the fog` : `It went for ${this.G.map.def?.perchGo || 'the trees'}`, 'info');
  }

  landed(a, ppl) {
    const G = this.G;
    if (a === 'leap') {
      this.landHit(ppl);
      this.setAnim('crawl');
      this.send(true);
      if (G.net.host) G.net.emit({ t: 'vs', fx: 'land', p: [+this.pos.x.toFixed(2), +this.pos.y.toFixed(2), +this.pos.z.toFixed(2)] });
      this.landFx(this.pos);
    } else if (a === 'climb' || a === 'hop') {
      if (this.hops > 0) {
        this.hops--;
        const i = this.pickTree(this.pos, 22);
        if (i >= 0) {
          this.tree = i;
          const t = G.map.perches[i];
          const d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
          this.startLeap('hop', t.top.clone().add(_v.set(0, 0.25, 0)), 1.2 + d * 0.04, 0.6 + d * 0.03);
          return;
        }
      }
      this.setAnim('perch');
      this.send(true);
    } else if (a === 'pounce') {
      this.pounceHit(ppl);
      this.setAnim('crawl');
      this.swipeCd = 0.8; this.leapCd = 3;
      this.send(true);
      if (G.net.host) G.net.emit({ t: 'vs', fx: 'land', p: [+this.pos.x.toFixed(2), +this.pos.y.toFixed(2), +this.pos.z.toFixed(2)] });
      this.landFx(this.pos);
    } else if (a === 'fall') {
      this.setAnim('stunned');
      this.send(true);
      if (G.net.host) G.net.emit({ t: 'vs', fx: 'land', p: [+this.pos.x.toFixed(2), +this.pos.y.toFixed(2), +this.pos.z.toFixed(2)] });
      this.landFx(this.pos);
    }
  }

  /** Every game: it comes down hard. */
  landFx(p) {
    this.dust(p, 8);
    this.G.audio.play('thud', this.near(1));
    this.G.player.blastShake = Math.max(this.G.player.blastShake || 0, 0.35 * this.near(1));
  }

  /** Time's up: it drops on one of you. Whoever it picked can't get away. */
  startPounce(ppl) {
    if (!ppl.length) { this.startLeap('leap', _v.set(this.pos.x + 2, 0, this.pos.z + 2).setY(this.G.map.groundAt(this.pos.x + 2, this.pos.z + 2, 3)).clone(), 1, 0.9); return; }
    const prey = ppl[Math.floor(Math.random() * ppl.length)];
    this.prey = prey.id;
    this.startLeap('pounce', new THREE.Vector3(prey.pos.x, prey.pos.y, prey.pos.z), 1.5, 0.85);
    for (const id of this.mode.players()) this.mode.sendPop(id, id === prey.id ? 'It found you' : 'It found someone', 'big');
  }

  hurtPerson(p, dmg, kb) {
    const G = this.G;
    if (p.me) { G.vitals.hurt(dmg, { kind: 'zombie' }); this.knock(kb); }
    else { G.net.hurtFriend(p.id, dmg, { kind: 'zombie', from: this.pos.clone().setY(1) }); G.net.sendTo(p.id, { kb }); }
  }

  pounceHit(ppl) {
    const prey = ppl.find((p) => p.id === this.prey);
    if (!prey) return;
    const f = _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.hurtPerson(prey, POUNCE_DMG * (this.enraged ? 1.15 : 1) * (0.9 + 0.1 * (this.mode.wave / 6)), [f.x * 8, 4, f.z * 8]);
    this.G.audio.play('punchHard', this.near(1.2));
    this.prey = null;
  }

  landHit(ppl) {
    for (const p of ppl) {
      const d = _w.set(p.pos.x - this.pos.x, 0, p.pos.z - this.pos.z);
      const dist = d.length();
      if (dist > 1.9) continue;
      d.normalize();
      this.hurtPerson(p, LEAP_DMG * (this.enraged ? 1.15 : 1), [d.x * 7, 4, d.z * 7]);
    }
  }

  swipeHit() {
    const f = _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).clone();
    let any = false;
    for (const p of this.people()) {
      const d = _w.set(p.pos.x - this.pos.x, 0, p.pos.z - this.pos.z);
      const dist = d.length();
      if (dist > SWIPE_HIT || dist < 1e-3) continue;
      if (d.normalize().dot(f) < 0.3) continue;
      any = true;
      this.hurtPerson(p, SWIPE_DMG * (this.enraged ? 1.2 : 1), [d.x * 6, 3, d.z * 6]);
    }
    this.G.audio.play(any ? 'slice' : 'swing', this.near(1));
    this.send(true);
  }

  knock(kb) { this.mode.brute.knock(kb); }

  /** Host: shot (or hit) while hiding: it falls out of the tree. */
  knockDown() {
    if (this.anim !== 'perch' && this.anim !== 'hop' && this.anim !== 'climb') return;
    const g = _v.set(this.pos.x + rand(-0.8, 0.8), 0, this.pos.z + rand(-0.8, 0.8));
    g.y = this.G.map.groundAt(g.x, g.z, this.pos.y - 0.5);
    const h = Math.max(0.5, this.pos.y - g.y);
    this.startLeap('fall', g.clone(), 0.3, Math.sqrt((2 * h) / 9.8) + 0.1);
  }

  // ---------------------------------------------------------------- what hits it (every game)
  onBullet(b, hit, dir, zone, ghost = false) {
    if (!this.alive) return;
    const G = this.G;
    G.gore.spray(hit.point, dir.clone().negate().add(_v.set(0, 0.35, 0)), b.pellet ? 3 : 8, { speed: 2, spread: 0.6, size: 0.016, volume: 0.6 });
    this.model.flinch = Math.min(1, this.model.flinch + (b.pellet ? 0.08 : 0.22));
    if (ghost || !this.host) return;
    this.damage(14 * b.energy * (b.bot ? 0.4 : 1), zone, b.owner);
  }

  onSnow(b) { if (this.host && this.alive) { this.knockDown(); this.model.flinch = 1; } }

  onMelee(amount, zone, point, dir) {
    if (!this.alive) return;
    amount *= this.mode.meleeMul();
    this.G.gore.spray(point, dir.clone().negate().add(_v.set(0, 0.3, 0)), 6, { speed: 1.6, spread: 0.6, size: 0.016, volume: 0.6 });
    this.model.flinch = Math.min(1, this.model.flinch + 0.25);
    if (this.host) this.damage(amount, zone, this.mode.me());
    else this.G.net.vsRequest({ bm: { a: Math.min(60, amount), z: zone } });
  }

  onBlast(c, owner) {
    if (!this.alive || !this.host) return;
    const d = c.distanceTo(_v.copy(this.shown).setY(this.shown.y + 0.8));
    if (d > 6) return;
    const k = Math.pow(1 - d / 6, 1.6);
    this.damage(240 * k, 'body', owner);
    this.model.flinch = 1;
  }

  damage(amount, zone, owner) {
    if (!this.alive || this.anim === 'emerge') return 0;
    const id = owner || this.mode.me();
    let dmg = amount * (zone === 'head' ? 2.3 : zone === 'leg' ? 0.7 : 1);
    if (this.anim === 'stunned') dmg *= 1.6;          // on its back: it's open
    if (this.hidden || this.anim === 'hop' || this.anim === 'climb') {
      // found it: down it comes (and a bonus for whoever spotted it)
      if (this.anim === 'perch') this.mode.addPts(id, 60, 'Found the Stalker +60');
      this.knockDown();
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.model.flinch = Math.min(1, this.model.flinch + dmg / 40);
    const got = this.hitPts[id] || 0;
    if (got < 150) { const n = Math.min(150 - got, zone === 'head' ? 4 : 2); this.hitPts[id] = got + n; this.mode.addPts(id, n); }
    if (this.hp <= 0) {
      if (LEAPS.has(this.anim)) { const g = this.pos.clone(); g.y = this.G.map.groundAt(g.x, g.z, g.y); this.pos.copy(g); }
      this.setAnim('die');
      this.send(true);
      this.mode.bossDown(this, id);
    }
    return dmg;
  }

  send(now = false) {
    if (!this.G.net.host) return;
    this.sendT = 0.1;
    const L = this.L, f = (v) => +v.toFixed(2);
    const s = [f(this.pos.x), f(this.pos.y), f(this.pos.z), +this.yaw.toFixed(3), ANIMS.indexOf(this.anim), f(this.at), Math.round(this.hp), Math.round(this.max), this.enraged ? 1 : 0, f(this.speed), this.side];
    if (LEAPS.has(this.anim)) s.push(f(L.a.x), f(L.a.y), f(L.a.z), f(L.b.x), f(L.b.y), f(L.b.z), f(L.dur), f(L.h));
    this.G.net.emit({ t: 'vs', st: s });
  }

  onNet(s) {
    if (!this.active) return;
    const [x, y, z, yaw, ai, at, hp, max, rage, speed, side] = s;
    this.netPos.set(x, y, z); this.netYaw = yaw;
    const anim = ANIMS[ai] || 'crawl';
    if (s.length > 11) { const L = this.L; L.a.set(s[11], s[12], s[13]); L.b.set(s[14], s[15], s[16]); L.dur = s[17]; L.h = s[18]; }
    if (anim !== this.anim || (at < this.at - 0.3 && (anim === 'swipe' || LEAPS.has(anim)))) {
      if (this.anim === 'emerge' || this.anim === 'perch' || anim === 'perch') this.pos.copy(this.netPos);
      this.side = side; this.setAnim(anim); this.at = at;
    } else if (Math.abs(at - this.at) > 0.6) this.at = at;
    if (hp < this.hp) this.model.flinch = Math.min(1, this.model.flinch + (this.hp - hp) / 40);
    this.hp = hp; this.max = max; this.enraged = !!rage; this.speed = speed;
  }
}
