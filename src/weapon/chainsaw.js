import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { damp, lerp, drawOffset } from '../core/util.js';
import { BlockArms, anchorPos } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';
import { buildChainsaw } from './modelsNew.js';
import { settings } from '../settings.js';

const REACH = 1.55;          // m from the eye, along the view
const TICK = 0.05;           // s between cuts while the chain is in something
const HIP = [0.22, -0.25, -0.46];

const _o = new THREE.Vector3(), _v = new THREE.Vector3(), _h = new THREE.Vector3(), _q = new THREE.Quaternion();

/**
 * Chainsaw. It idles while you hold it; hold left click to rev it and push it forward, and
 * whatever the running chain touches it cuts into, right where it touches. It tears through
 * flesh fast and bone slower, throwing blood and bits out of the cut, and keeps going until it
 * is through: a hand, a foot, the forearm or the whole arm (depending on where it bites), the
 * head at the neck, the top of the head, or the body in two at the waist or under the ribs, with
 * the organs falling out. On armour it throws sparks until the plate gives.
 */
export class Chainsaw {
  constructor({ mainCamera, player, audio, environment, gore, hud, targets, onTarget }) {
    this.name = 'Chainsaw';
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.gore = gore; this.hud = hud;
    this.targets = targets; this.onTarget = onTarget;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.model = buildChainsaw();
    this.pivot.add(this.model.root);
    this.arms = new BlockArms(this.scene, { handSize: 0.056, shoulderRight: [0.3, -0.48, -0.02], shoulderLeft: [-0.3, -0.46, -0.06] });
    this.raise = 0; this.drawing = true;
    this.sway = new Sway(player);
    this.time = 0;
    this.rev = 0;          // 0 idle .. 1 full throttle
    this.bite = 0;         // chain loaded in something (sound, shake)
    this.push = 0;         // pushed out in front while cutting
    this.chainPos = 0;
    this.blood = 0;
    this.acc = 0;
    this.started = false;
    this.contact = null;
    this.raycaster = new THREE.Raycaster();
    this.smoke = [];
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() { this.blood = 0; }
  get controls() { return [['Left click (hold)', 'Rev and cut: hold it on a body and it cuts through where it touches']]; }
  status() { return { title: 'Chainsaw', sub: this.bite > 0.3 ? 'Cutting' : this.rev > 0.3 ? 'Revving' : 'Idling' }; }
  crosshair() { return { gap: 4, dot: true }; }

  update(dt, input, active) {
    this.time += dt;
    const ready = active && this.raise > 0.9;
    // pulled into life as you take it out
    if (active && this.raise > 0.2 && !this.started) { this.started = true; this.audio.play('sawStart'); this.startT = 0.45; }
    if (!active) this.started = false;
    this.startT = Math.max(0, (this.startT || 0) - dt);
    const trig = ready && input.mouseDown[0] && !this.player.sprinting;
    this.rev += ((trig ? 1 : 0) - this.rev) * damp(trig ? 8 : 3.5, dt);
    this.push += ((trig ? 1 : 0) - this.push) * damp(trig ? 7 : 5, dt);
    // cutting: a few times a second while the trigger is held
    if (trig) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= TICK && n++ < 4) { this.acc -= TICK; this.cut(TICK); }
    } else { this.acc = 0; this.contact = null; }
    if (!this.contact) this.bite = Math.max(0, this.bite - dt * 4);
    // the chain runs round the bar
    this.chainPos += dt * (0.4 + this.rev * 5.5) * (1 - this.bite * 0.35);
    this.model.chain.set(this.chainPos % 1);
    this.blood = Math.max(0, this.blood - dt * 0.003);
    this.model.bloodMat.opacity = Math.min(0.85, this.blood);
    // engine
    const on = active && this.raise > 0.05 && this.startT <= 0;
    this.audio.motor('saw', on ? 1 : 0, 0.55 + this.rev * 0.95, this.bite);
    if (this.bite > 0.2) this.player.shake = Math.min(0.5, Math.max(this.player.shake || 0, 0.12 + this.bite * 0.2));
    this.animate(dt);
  }

  /** What the bar is in: rays from the eye along the view (the bar sticks out ahead of you). */
  findHit() {
    const cam = this.mainCamera;
    cam.getWorldPosition(_o);
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const list = this.targets();
    const reach = REACH + this.push * 0.15;
    let best = null;
    for (const [a, b] of [[0, 0], [0.05, -0.04], [-0.05, -0.04], [0, -0.09], [0.09, -0.07], [-0.08, 0.04], [0.06, 0.05]]) {
      const dir = fwd.clone().addScaledVector(right, a).addScaledVector(up, b).normalize();
      this.raycaster.set(_o, dir); this.raycaster.far = reach;
      const hit = this.raycaster.intersectObjects(list, false)[0];
      if (hit && (!best || hit.distance < best.hit.distance)) best = { hit, dir };
      if (best && a === 0 && b === 0) break;       // under the crosshair wins
    }
    return best;
  }

  cut(k) {
    const found = this.findHit();
    if (!found) { this.contact = null; return; }
    const { hit, dir } = found;
    const ud = hit.object.userData;
    this.contact = hit;
    this.bite = Math.min(1, this.bite + 0.35);
    if (ud.brute) {
      // VS Undead's Big Brute
      ud.brute.fight?.onMelee(130 * k, ud.zone, hit.point.clone(), dir.clone());
      this.hud.hitMarker(ud.zone === 'head');
      this.blood = Math.min(0.9, this.blood + 0.04);
      this.gore.spray(hit.point, dir.clone().negate().add(new THREE.Vector3(0, 0.4, 0)), 14, { speed: 3.5, spread: 0.5, size: 0.016 });
      return;
    }
    if (ud.ragdoll && (!ud.ragdoll.parts[ud.part] || ud.ragdoll.parts[ud.part].removed)) return;
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
    // the line of the cut: across the body part (its own X axis)
    let along = new THREE.Vector3(1, 0, 0);
    if (ud.ragdoll) along.applyQuaternion(ud.ragdoll.parts[ud.part].group.quaternion);
    else along.set(0, -1, 0);
    const what = ud.ragdoll ? { ragdoll: ud.ragdoll, part: ud.part, armor: ud.armor || null } : ud.gib ? { gib: ud.gib } : ud.grenade ? { grenade: ud.grenade } : ud.button ? { button: ud.button } : null;
    const res = what ? this.act('saw', { ...what, point: hit.point.clone(), dir: dir.clone(), along, normal: n, k }) : null;
    if (ud.armor) {
      this.gore.sparks(hit.point, n, 6);
      if (Math.random() < 0.35) this.audio.play('clang', 0.5);
      this.player.addRecoil(0.002, (Math.random() - 0.5) * 0.004);
      return;
    }
    if (ud.ragdoll) {
      if (Math.random() < 0.3) this.audio.play('splat', 0.7);
      if (res?.bones?.length && Math.random() < 0.5) this.audio.play('sawBone');
      if (Math.random() < 0.25) this.hud.hitMarker(!!res && (res.organs?.length > 0 || res.vessels?.length > 0));
      this.onTarget?.(ud.ragdoll);
      this.blood = Math.min(0.9, this.blood + 0.03);
      this.player.addRecoil((Math.random() - 0.4) * 0.003, (Math.random() - 0.5) * 0.004);
    } else if (!what) {
      // steel chain on concrete
      this.gore.sparks(hit.point, n, 7);
      if (Math.random() < 0.3) this.gore.dust(hit.point, n, 3);
      if (Math.random() < 0.25) this.audio.play('clang', 0.35);
      this.player.addRecoil(0.003 * (Math.random() - 0.3), (Math.random() - 0.5) * 0.006);
    }
  }

  /** What a cut does to the world. Multiplayer, as a friend: `remote` sends it to the host's game, which runs it. */
  act(name, a) { return this.remote ? this.remote(this, name, a) : this.run(name, a); }

  run(name, a) {
    if (name !== 'saw') return null;
    const k = Math.min(0.1, Math.max(0.01, a.k || TICK));
    const { dir } = a;
    if (a.ragdoll && a.armor) {
      // grinding on a helmet or a plate: it gives in the end, and comes off in pieces
      const r = a.ragdoll, ar = r.armor[a.armor];
      if (!ar) return null;
      ar.hp = Math.max(0, ar.hp - 140 * k);
      r.health.blunt(a.part, 0.05, { helmet: a.armor === 'helmet' });
      const b = r.parts[a.part].body;
      b.applyImpulse(new CANNON.Vec3(dir.x * 1.2 + rnd(1.2), dir.y * 1.2 + rnd(1.2), dir.z * 1.2 + rnd(1.2)), new CANNON.Vec3(a.point.x - b.position.x, a.point.y - b.position.y, a.point.z - b.position.z));
      this.gore.sparks(a.point, a.normal, 5);
      if (ar.hp <= 0) {
        r.health.log(`${{ helmet: 'Helmet', vest: 'Vest', shield: 'Shield' }[a.armor] || 'Armour'} sawn through`, 'warn');
        this.gore.sparks(a.point, a.normal, 30);
        r.removeArmor(a.armor);
      }
      return null;
    }
    if (a.ragdoll) {
      const r = a.ragdoll, part = r.parts[a.part];
      if (!part || part.removed) return null;
      const g = part.group;
      const inv = _q.copy(g.quaternion).invert();
      const localEntry = a.point.clone().sub(g.position).applyQuaternion(inv);
      const localDir = dir.clone().applyQuaternion(inv);
      const res = r.health.saw(a.part, localEntry, localDir, k, { dismember: settings.get('dismemberment') });
      this.gore.sawWound(r, { partName: a.part, wound: res.wound, fresh: res.fresh, bone: res.bones.length > 0, organ: res.organs.length > 0 }, a.point, dir, a.along);
      // the body bucks and shakes on the chain
      const b = part.body;
      b.applyImpulse(new CANNON.Vec3(dir.x * 0.9 + rnd(1.6), dir.y * 0.9 + rnd(1.6) - 0.4, dir.z * 0.9 + rnd(1.6)), new CANNON.Vec3(a.point.x - b.position.x, a.point.y - b.position.y, a.point.z - b.position.z));
      r.flinch[a.part] = 0.35;
      if (Math.random() < 0.2) r.brain.onHit(a.part, dir);
      if (res.explode) this.gore.explodePart(r, a.part, dir);
      else if (res.dismember && r.sever(res.dismember).length) {
        this.gore.onSever(r, res.dismember, dir);
        const off = r.parts[res.dismember].body;
        off.applyImpulse(new CANNON.Vec3(dir.x * 3, 1.5, dir.z * 3));
        if (r.brain.state === 'stand' && /thigh|shin|foot|abdomen/.test(res.dismember)) r.brain.fall?.();
      }
      return res;
    }
    if (a.gib) {
      a.gib.body.applyImpulse(new CANNON.Vec3(dir.x * 0.6 + rnd(0.6), 0.8, dir.z * 0.6 + rnd(0.6)));
      this.gore.spray(a.point, new THREE.Vector3(0, 0.6, 0), 8, { speed: 2.5, spread: 0.6, size: 0.012 });
    } else if (a.grenade) a.grenade.body.applyImpulse(new CANNON.Vec3(dir.x * 1.2, 0.6, dir.z * 1.2));
    else if (a.button) a.button.press();
    return null;
  }

  animate(dt) {
    const m = this.model;
    const sw = this.sway.update(dt, { heavy: 1.3, rate: 8 });
    const dr = drawOffset(this.raise, this.drawing);
    this.sprint = lerp(this.sprint || 0, this.player.sprinting ? 1 : 0, damp(8, dt));
    // engine vibration: a fine buzz at idle, a hard judder when the chain bites
    const vib = 0.0012 + this.rev * 0.0015 + this.bite * 0.006;
    const jx = (Math.random() - 0.5) * vib, jy = (Math.random() - 0.5) * vib;
    const p = this.push, s = this.sprint;
    this.pivot.position.set(
      HIP[0] - p * 0.04 + sw.x + sw.bobX + dr.x + jx,
      HIP[1] + p * 0.03 + sw.y + sw.bobY + sw.idle + dr.y - s * 0.06 - this.player.crouch * 0.01 + jy,
      HIP[2] - p * 0.1 + dr.z + s * 0.04 + this.bite * 0.02
    );
    this.pivot.rotation.set(
      0.2 + p * 0.05 + dr.rx - s * 0.45 + sw.y * 1.2 + jy * 4,
      0.4 - p * 0.12 + sw.x * 1.2 + s * 0.4,
      -0.12 + dr.rz + jx * 4,
      'YXZ'
    );
    this.pivot.updateMatrixWorld(true);
    this.arms.set('right', anchorPos(m.rearGrip, _h), { roll: 0.25 });
    this.arms.set('left', anchorPos(m.frontGrip, _v), { roll: -0.3 });
  }
}

const rnd = (s) => (Math.random() - 0.5) * 2 * s;
