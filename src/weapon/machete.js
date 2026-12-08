import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { damp, lerp, drawOffset } from '../core/util.js';
import { Clip, ClipPlayer } from './anim.js';
import { BlockArms } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';
import { buildMachete } from './modelsMedical.js';
import { buildKatana, buildBat } from './modelsMelee.js';
import { settings } from '../settings.js';

/**
 * The three blades / clubs that share this swing: how far they reach, how hard they cut, and
 * what they sound like. power: [base, random extra] for a slash; a cut's depth grows with it.
 */
export const MELEE = {
  machete: { name: 'Machete', reach: 1.95, stabReach: 1.75, power: [0.82, 0.18], stabPower: 0.95, speed: 1, boss: [36, 42], snd: 'slice', swing: 'swing', sub: 'Slash · Stab',
    controls: [['Left click', 'Slash (cuts deeper on the same spot)'], ['Right click', 'Stab (deep, into organs)']] },
  katana: { name: 'Katana', reach: 2.3, stabReach: 2.05, power: [2.3, 0.5], stabPower: 1.5, speed: 0.92, boss: [55, 60], snd: 'katana', swing: 'swingHeavy', sub: 'Slash · Thrust', kick: 1.25,
    controls: [['Left click', 'Slash (a limb or the head comes off in one or two cuts)'], ['Right click', 'Thrust (straight through)']] },
  bat: { name: 'Baseball Bat', reach: 2.05, stabReach: 1.6, power: [1.15, 0.3], stabPower: 0.5, speed: 0.8, boss: [30, 12], snd: 'bat', swing: 'swingHeavy', sub: 'Swing · Shove', blunt: true, kick: 1.4,
    controls: [['Left click', 'Swing (knocks them flat; to the head it caves the skull in)'], ['Right click', 'Shove with the handle (pushes them back)']] },
};
// Hand position (camera space) and blade orientation: [blade direction xyz, edge direction xyz].
const IDLE_P = [0.17, -0.2, -0.42];
const IDLE_R = [-0.22, 0.88, -0.42, -0.92, 0.05, -0.38];
const GUARD_L = [-0.18, -0.25, -0.42];

const CLIPS = {
  // forehand: from up behind the right shoulder, across to the lower left
  slashA: new Clip('slashA', 0.62, {
    pos: [[0, IDLE_P], [0.13, [0.29, 0.0, -0.3]], [0.21, [0.08, -0.12, -0.6]], [0.3, [-0.2, -0.32, -0.46]], [0.62, IDLE_P]],
    rot: [[0, IDLE_R], [0.13, [0.45, 0.65, 0.6, -0.75, 0.2, -0.65]], [0.21, [-0.6, 0.15, -0.8, -0.8, -0.3, 0.5]], [0.3, [-0.9, -0.3, 0.2, 0.1, -0.95, 0.3]], [0.62, IDLE_R]],
    l: [[0, GUARD_L], [0.13, [-0.2, -0.22, -0.46]], [0.3, [-0.26, -0.36, -0.3]], [0.62, GUARD_L]],
    look: [[0, 0], [0.13, 0.025], [0.24, -0.04], [0.55, 0]],
  }, [[0.11, 'swing'], [0.2, 'hit']]),
  // backhand: from the left, edge leading to the right
  slashB: new Clip('slashB', 0.62, {
    pos: [[0, IDLE_P], [0.13, [-0.12, 0.0, -0.34]], [0.21, [0.03, -0.12, -0.6]], [0.3, [0.26, -0.3, -0.46]], [0.62, IDLE_P]],
    rot: [[0, IDLE_R], [0.13, [-0.55, 0.65, 0.45, 0.7, 0.2, -0.7]], [0.21, [0.6, 0.15, -0.8, 0.8, -0.3, 0.5]], [0.3, [0.9, -0.3, 0.2, -0.1, -0.95, 0.3]], [0.62, IDLE_R]],
    l: [[0, GUARD_L], [0.13, [-0.24, -0.3, -0.34]], [0.62, GUARD_L]],
    look: [[0, 0], [0.13, -0.02], [0.24, 0.035], [0.55, 0]],
  }, [[0.11, 'swing'], [0.2, 'hit']]),
  // thrust straight ahead, edge down
  stab: new Clip('stab', 0.58, {
    pos: [[0, IDLE_P], [0.13, [0.19, -0.15, -0.28]], [0.2, [0.05, -0.12, -0.72]], [0.28, [0.05, -0.12, -0.7]], [0.58, IDLE_P]],
    rot: [[0, IDLE_R], [0.13, [0.02, 0.1, -1, 0, -1, -0.1]], [0.28, [0.0, 0.08, -1, 0, -1, -0.08]], [0.58, IDLE_R]],
    l: [[0, GUARD_L], [0.13, [-0.16, -0.22, -0.44]], [0.58, GUARD_L]],
    look: [[0, 0], [0.13, 0.012], [0.21, -0.02], [0.5, 0]],
  }, [[0.12, 'swing'], [0.19, 'hit']]),
};

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _h = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Vector3(), _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

/**
 * Machete. Left click slashes (forehand, then backhand): long bleeding cuts that get deeper on
 * the same spot, can cut tendons and arteries and, with dismemberment on, chop through limbs and
 * the neck. Right click stabs deep into the body (organs). Blood builds up on the blade.
 */
export class Machete {
  constructor({ mainCamera, player, audio, environment, gore, hud, targets, onTarget, kind = 'machete' }) {
    this.kind0 = kind;
    this.spec = MELEE[kind];
    this.name = this.spec.name;
    if (kind !== 'machete') this.vsOnly = true;
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.gore = gore; this.hud = hud;
    this.targets = targets; this.onTarget = onTarget;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.hand = new THREE.Group(); this.scene.add(this.hand);
    this.model = kind === 'katana' ? buildKatana() : kind === 'bat' ? buildBat() : buildMachete();
    this.model.root.position.y = kind === 'machete' ? -0.01 : kind === 'bat' ? 0.02 : -0.02;
    this.hand.add(this.model.root);
    this.arms = new BlockArms(this.scene, { handSize: 0.064, shoulderRight: [0.25, -0.42, -0.1], shoulderLeft: [-0.25, -0.42, -0.1] });
    this.raise = 0; this.drawing = true;
    this.anim = new ClipPlayer();
    this.anim.speed = this.spec.speed;
    this.next = 'slashA';
    this.queued = null;
    this.sway = new Sway(player);
    this.time = 0;
    this.blood = 0;
    this.raycaster = new THREE.Raycaster();
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() { this.blood = 0; }
  get controls() { return this.spec.controls; }
  status() { return { title: this.spec.name, sub: this.spec.sub }; }
  crosshair() { return { gap: 3, dot: true }; }

  update(dt, input, active) {
    this.time += dt;
    const ready = active && this.raise > 0.9;
    if (ready) {
      if (input.mousePressed[0]) this.queued = 'slash';
      if (input.mousePressed[2]) this.queued = 'stab';
      // holding the button keeps swinging
      if (!this.queued && !this.anim.clip && input.mouseDown[0]) this.queued = 'slash';
    }
    const clip = this.anim.clip;
    const canChain = !clip || this.anim.time > 0.44;
    if (this.queued && canChain && !this.player.sprinting) {
      if (this.queued === 'slash') { this.kind = 'slash'; this.dirSide = this.next === 'slashA' ? -1 : 1; this.anim.play(CLIPS[this.next], (e) => this.onEvent(e)); this.next = this.next === 'slashA' ? 'slashB' : 'slashA'; }
      else { this.kind = 'stab'; this.anim.play(CLIPS.stab, (e) => this.onEvent(e)); this.next = 'slashA'; }
      this.queued = null;
    }
    if (!ready) this.queued = null;
    this.anim.update(dt);
    this.blood = Math.max(0, this.blood - dt * 0.004);
    this.model.bloodMat.opacity = Math.min(0.9, this.blood);
    this.animate(dt);
  }

  onEvent(e) {
    if (e === 'swing') this.audio.play(this.kind === 'stab' && this.spec.blunt ? 'swing' : this.spec.swing);
    if (e === 'hit') this.strike();
  }

  /** The blade's path: a fan of rays swept across the swing (or one straight ray for a stab). */
  findHit() {
    const cam = this.mainCamera;
    cam.getWorldPosition(_o);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const list = this.targets();
    const tryRay = (dir, far) => {
      this.raycaster.set(_o, dir); this.raycaster.far = far;
      return this.raycaster.intersectObjects(list, false)[0] || null;
    };
    if (this.kind === 'stab') return { hit: tryRay(fwd, this.spec.stabReach), dir: fwd, along: fwd.clone() };
    // the blade sweeps across the view: what's under the crosshair is hit first, then whatever is
    // closest to it along the swing (so a wide swing still connects with a near miss)
    const along = right.clone().multiplyScalar(this.dirSide).addScaledVector(up, -0.35).normalize();
    const offsets = [0];
    for (let i = 1; i <= 6; i++) offsets.push(i * 0.085, -i * 0.085);
    for (const a of offsets) {
      const dir = fwd.clone().addScaledVector(right, Math.tan(a)).addScaledVector(up, Math.tan(-a * 0.3 * this.dirSide)).normalize();
      const hit = tryRay(dir, this.spec.reach);
      if (hit) return { hit, dir, along };
    }
    return { hit: null };
  }

  strike() {
    const { hit, dir, along } = this.findHit();
    const stab = this.kind === 'stab';
    const side = this.dirSide || 1;
    this.player.addRecoil(-0.003, side * 0.004);
    if (!hit) return;
    const ud = hit.object.userData;
    const S = this.spec;
    const power = stab ? S.stabPower : S.power[0] + Math.random() * S.power[1];
    if (ud.brute) {
      // VS Undead's Big Brute
      ud.brute.fight?.onMelee(stab ? S.boss[1] : S.boss[0], ud.zone, hit.point.clone(), dir.clone());
      this.audio.play(S.blunt ? 'bat' : stab ? 'stab' : S.snd);
      this.hud.hitMarker(ud.zone === 'head');
      this.blood = Math.min(0.95, this.blood + 0.25);
      this.recoilKick = 0.8;
      return;
    }
    if (ud.ragdoll && (!ud.ragdoll.parts[ud.part] || ud.ragdoll.parts[ud.part].removed)) return;
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
    const what = ud.ragdoll ? { ragdoll: ud.ragdoll, part: ud.part, armor: ud.armor || null } : ud.gib ? { gib: ud.gib } : ud.grenade ? { grenade: ud.grenade } : ud.button ? { button: ud.button } : null;
    const res = what ? this.act('cut', { ...what, point: hit.point.clone(), dir: dir.clone(), along: along.clone(), normal: n, power, kind: this.kind }) : null;
    if (ud.armor) {
      // blade on a helmet or plate: it bounces off with a clang (a bat rings it)
      this.audio.play('clang');
      if (S.blunt) this.audio.play('bat');
      this.onTarget?.(ud.ragdoll);
      this.recoilKick = 1;
      return;
    }
    if (ud.ragdoll && S.blunt) {
      this.audio.play(stab ? 'thud' : 'bat');
      if (res?.crack) this.audio.play('bone');
      this.hud.hitMarker(!!res?.head);
      this.onTarget?.(ud.ragdoll);
      if (!stab) this.blood = Math.min(0.95, this.blood + (res?.head ? 0.3 : 0.1));
      this.player.shake = Math.min(1, (this.player.shake || 0) + (stab ? 0.12 : 0.3));
      this.recoilKick = stab ? 0.5 : 0.9;
    } else if (ud.ragdoll) {
      this.audio.play(stab ? 'stab' : S.snd);
      if (res?.bones.length) this.audio.play('bone');
      this.hud.hitMarker(!!res && (res.organs.length > 0 || res.vessels.length > 0 || res.dismember));
      this.onTarget?.(ud.ragdoll);
      this.blood = Math.min(0.95, this.blood + (stab ? 0.35 : 0.25));
      this.player.shake = Math.min(1, (this.player.shake || 0) + 0.18);
      this.recoilKick = 0.6;
    } else if (ud.gib) this.audio.play('slice');
    else if (ud.grenade) this.audio.play('clink');
    else if (ud.button) this.audio.play('clang');
    else {
      // steel on concrete
      const wn = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      if (ud.wood || S.blunt) { this.audio.play(S.blunt ? 'bat' : 'wood'); this.gore.dust(hit.point, wn, 7); }
      else { this.audio.play('clang'); this.gore.sparks(hit.point, wn, 10); this.gore.dust(hit.point, wn, 5); }
      this.recoilKick = 1.2 * (S.kick || 1);
    }
  }

  /** What a hit does to the world. Multiplayer, as a friend: `remote` sends it to the host's game, which runs it. */
  act(name, a) { return this.remote ? this.remote(this, name, a) : this.run(name, a); }

  run(name, a) {
    if (name !== 'cut') return null;
    const { dir, along, power } = a, stab = a.kind === 'stab';
    if (a.ragdoll && a.armor) {
      const r = a.ragdoll, ar = r.armor[a.armor];
      if (ar) ar.hp = Math.max(0, ar.hp - 4);
      r.health.blunt(a.part, 0.3, { helmet: a.armor === 'helmet' });
      const b = r.parts[a.part].body;
      b.applyImpulse(new CANNON.Vec3(dir.x * 6, dir.y * 6, dir.z * 6), new CANNON.Vec3(a.point.x - b.position.x, a.point.y - b.position.y, a.point.z - b.position.z));
      r.brain.onPunch(a.part, dir, false);
      this.gore.armorHit(r, a.part, a.point, a.normal, 0.02);
      return null;
    }
    if (a.ragdoll && this.spec.blunt) return this.club(a);
    if (a.ragdoll) {
      const r = a.ragdoll, part = r.parts[a.part];
      if (!part || part.removed) return null;
      const g = part.group;
      const inv = g.quaternion.clone().invert();
      const localEntry = a.point.clone().sub(g.position).applyQuaternion(inv);
      const localDir = dir.clone().applyQuaternion(inv);
      const res = r.health.cut(a.part, localEntry, localDir, power, a.kind, { dismember: settings.get('dismemberment') });
      const push = stab ? dir.clone() : along.clone().multiplyScalar(0.75).addScaledVector(dir, 0.5).normalize();
      r.hitImpulse(a.part, a.point, push, stab ? 7 : 5.5);
      this.gore.bladeWound(r, res, a.point, dir, along);
      if (res.opened) this.gore.openPart(r, a.part, res.wound);
      if (res.dismember && r.sever(a.part).length) {
        this.gore.onSever(r, a.part);
        part.body.applyImpulse(new CANNON.Vec3(along.x * 3, along.y * 3 + 1.5, along.z * 3));
      }
      // chopped right through the body
      if (res.split && r.sever(res.split).length) this.gore.onSever(r, res.split, dir);
      // a cut Achilles tendon or hamstring drops it
      if (res.tendon && /shin|thigh/.test(res.tendon) && r.brain.state === 'stand') r.brain.fall();
      return res;
    }
    if (a.gib) a.gib.body.applyImpulse(new CANNON.Vec3(dir.x * 1.5, dir.y * 1.5 + 0.5, dir.z * 1.5));
    else if (a.grenade) a.grenade.body.applyImpulse(new CANNON.Vec3(dir.x * 1.4, 0.6, dir.z * 1.4));
    else if (a.button) a.button.press();
    return null;
  }

  /**
   * The bat: a heavy blow that bruises and cracks bones, knocks them off their feet, and to the head
   * caves the skull in (a zombie's brain takes two to four good swings). The shove only pushes.
   */
  club(a) {
    const r = a.ragdoll, part = r.parts[a.part], h = r.health;
    if (!part || part.removed) return null;
    const jab = a.kind === 'stab', p = a.power, dir = a.dir;
    const head = a.part === 'head';
    const out = { head, crack: false };
    if (a.armor) {
      const ar = r.armor?.[a.armor];
      if (ar) ar.hp = Math.max(0, ar.hp - (jab ? 3 : 10));
      h.blunt(a.part, jab ? 0.4 : 0.95, { helmet: a.armor === 'helmet' });
    } else {
      h.punch(a.part, jab ? 0.4 : p * 1.3);
      if (!jab) this.gore.addBruise(r, a.part, a.point, 0.9);
    }
    if (head && !jab) {
      const brain = h.organs.brain, skull = h.bones.skull;
      const k = a.armor === 'helmet' ? 0.35 : 1;
      if (skull) {
        skull.integrity = Math.max(0, skull.integrity - 32 * p * k);
        if (!skull.fractured && skull.integrity < 55) { skull.fractured = true; out.crack = true; h.log('Skull caved in'); }
      }
      if (brain) {
        const was = brain.hp;
        brain.hp = Math.max(0, brain.hp - 32 * p * k * (skull?.fractured ? 1.35 : 1));
        if (was > 0 && brain.hp <= 0) h.log('Brain destroyed');
      }
      if (k === 1) this.gore.spray(a.point.clone(), dir.clone().negate().setY(0.4), skull?.fractured ? 14 : 5, { speed: 2.2 });
    } else if (!jab && !a.armor && Math.random() < 0.25 * p) {
      // a limb or a rib gives
      for (const b of [...Object.values(h.bones)].filter((x) => x.part === a.part && !x.fractured && !x.spine)) {
        b.integrity = Math.max(0, b.integrity - 50); if (b.integrity < 55) { b.fractured = true; out.crack = true; h.log(`${b.name} broken`); } break;
      }
    }
    h.lastHitTime = h.time; h.lastHitPart = a.part;
    const push = jab ? dir.clone().setY(0.1).normalize() : a.along.clone().multiplyScalar(0.55).addScaledVector(dir, 0.65).normalize();
    r.hitImpulse(a.part, a.point, push, jab ? 10 : 15 * p);
    if (r.brain) {
      const leg = /thigh|shin|foot/.test(a.part);
      const down = Math.random() < (jab ? 0.3 : head ? 0.65 : leg ? 0.75 : 0.45);
      if (r.brain.state === 'stand' && down) r.brain.fall();
      else r.brain.onPunch?.(a.part, dir, down);
      if (jab) { r.brain.stagger = 0.6; r.brain.root?.addScaledVector?.(dir.clone().setY(0).normalize(), 0.35); }
    }
    return out;
  }

  animate(dt) {
    const a = this.anim;
    const sw = this.sway.update(dt, { rate: 9 });
    const dr = drawOffset(this.raise, this.drawing);
    this.recoilKick = Math.max(0, (this.recoilKick || 0) - dt * 7);
    this.sprint = lerp(this.sprint || 0, this.player.sprinting ? 1 : 0, damp(8, dt));
    const breathe = Math.sin(this.time * 1.7) * 0.003;
    // right hand + blade
    const p = a.sample('pos', IDLE_P), q = a.sample('rot', IDLE_R);
    // a blade stopped by something hard is knocked back a little
    const kick = this.recoilKick * 0.04;
    this.hand.position.set(
      p[0] + sw.x + sw.bobX + dr.x,
      p[1] + sw.y + sw.bobY + sw.idle + breathe + dr.y - this.sprint * 0.08 - this.player.crouch * 0.01,
      p[2] + dr.z + kick + this.sprint * 0.05
    );
    _b.set(q[0], q[1], q[2]).normalize();
    _e.set(q[3], q[4], q[5]);
    _e.addScaledVector(_b, -_e.dot(_b)).normalize();
    _z.crossVectors(_e, _b);
    _m.makeBasis(_e, _b, _z);
    this.hand.quaternion.setFromRotationMatrix(_m);
    // holster / draw tips the blade down out of view; sprinting carries it low
    this.hand.rotateX(dr.rx * 0.8 - this.sprint * 0.5);
    this.hand.rotateZ(dr.rz);
    this.arms.set('right', this.hand.position, { fist: true, roll: 0.3 });
    const l = a.sample('l', GUARD_L);
    _h.set(l[0] + sw.x * 0.6 + sw.bobX, l[1] + sw.y + sw.bobY + breathe * 0.7 + dr.y - this.sprint * 0.12, l[2] + dr.z);
    this.arms.set('left', _h, { fist: true, roll: 0.25 });
  }
}
