import * as THREE from 'three';
import { clamp, damp, lerp, viewmodelToWorld, drawOffset } from '../core/util.js';
import { BlockArms, anchorPos } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';
import { buildBow, buildArrow } from './modelsNew.js';
import { AMMO } from './ammo.js';

const HIP = [-0.12, -0.1, -0.56];
const DRAW_TIME = 0.85;      // s to full draw
const NOCK_TIME = 0.55;      // s to put the next arrow on the string
const _v = new THREE.Vector3(), _h = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/**
 * Recurve bow. Hold left click to draw (the longer you hold, up to full draw, the faster and
 * harder the arrow flies) and let go to loose it. Right click while drawn lets it down again.
 * Arrows are real: they arc, they stay stuck in what they hit (bodies too, and they move with
 * them), and a full-draw arrow through an arm or a leg with a wall right behind pins it there.
 */
export class Bow {
  constructor({ mainCamera, player, audio, environment, onFire }) {
    this.name = 'Bow';
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.onFire = onFire;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.bow = buildBow();
    this.bow.root.scale.setScalar(0.72);
    this.bow.root.rotation.y = -0.22;      // turned a little, so the curve of the limbs shows
    this.pivot.add(this.bow.root);
    this.model = this.bow;
    this.arrow = buildArrow();
    this.pivot.add(this.arrow);
    this.arms = new BlockArms(this.scene, { handSize: 0.052, shoulderRight: [0.24, -0.42, 0.12], shoulderLeft: [-0.3, -0.46, 0.02] });
    this.raise = 0; this.drawing = true;
    this.sway = new Sway(player);
    this.draw = 0;           // 0..1
    this.held = 0;           // s at full draw (the arm starts to shake after a while)
    this.nockT = 0;          // > 0: putting an arrow on
    this.loosed = 9;         // s since the last arrow left
    this.pulling = false;
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() { this.nockT = 0; }
  get controls() { return [['Left click (hold)', 'Draw, let go to shoot'], ['Right click', 'Let the string down']]; }
  status() { return null; }
  ammo() { return { mag: this.nockT > 0 || !AMMO.has('arrow') ? 0 : 1, chamber: '', reserve: AMMO.label('arrow'), name: 'Bow · arrows', low: !AMMO.has('arrow', 3) }; }
  crosshair() { return { gap: 10 - this.draw * 7, dot: true }; }

  update(dt, input, active) {
    const p = this.player;
    const ready = active && this.raise > 0.9;
    this.loosed += dt;
    if (this.nockT > 0) {
      this.nockT -= dt;
      if (this.nockT <= 0 && AMMO.has('arrow')) this.audio.play('arrowNock');
    }
    const canDraw = ready && this.nockT <= 0 && AMMO.has('arrow') && !p.sprinting;
    const hold = canDraw && input.mouseDown[0];
    if (hold && !this.pulling) { this.pulling = true; this.audio.play('bowDraw'); }
    if (this.pulling && !input.mouseDown[0]) {
      // let go: loose it (a barely drawn string just drops the arrow back)
      this.pulling = false;
      if (this.draw > 0.15 && ready) this.loose();
    }
    if (this.pulling && input.mouseDown[2]) { this.pulling = false; }
    this.draw = this.pulling ? Math.min(1, this.draw + dt / DRAW_TIME) : Math.max(0, this.draw - dt * 3.5);
    this.held = this.draw >= 1 ? this.held + dt : 0;
    // a little zoom at full draw
    if (this.raise > 0) { p.aiming = this.draw > 0.6; p.aimFov = 0.86; this.ownsFov = true; }
    else if (this.ownsFov) { p.aimFov = undefined; this.ownsFov = false; }
    this.animate(dt);
  }

  loose() {
    const k = this.draw;
    AMMO.take('arrow', 1);
    const cam = this.mainCamera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const dir = cam.getWorldDirection(new THREE.Vector3());
    // holding at full draw too long: the aim wavers
    const wob = Math.min(0.02, Math.max(0, this.held - 2.5) * 0.006);
    if (wob) dir.add(_v.set((Math.random() - 0.5) * wob, (Math.random() - 0.5) * wob, (Math.random() - 0.5) * wob)).normalize();
    this.pivot.updateMatrixWorld(true);
    const from = viewmodelToWorld(this.arrow.localToWorld(_a.set(0, 0, -0.7)), this.camera, cam, new THREE.Vector3());
    this.onFire(origin, dir, from, { arrow: true, energy: 0.3 + 0.72 * k, impulse: 2 + 6 * k, speed: 22 + 58 * k, range: 220, life: 7, size: 1 });
    this.audio.play('bowShoot');
    this.player.addRecoil?.(0.004, 0);
    this.draw = 0; this.held = 0;
    this.nockT = NOCK_TIME; this.loosed = 0;
    if (!AMMO.has('arrow')) this.say?.('No arrows left');
  }

  animate(dt) {
    const p = this.player, b = this.bow;
    const sw = this.sway.update(dt, { heavy: 1.0, rate: 7 });
    const dr = drawOffset(this.raise, this.drawing);
    this.sprint = lerp(this.sprint || 0, p.sprinting ? 1 : 0, damp(8, dt));
    const k = this.draw, s = this.sprint;
    const shake = this.held > 2.5 ? Math.min(0.004, (this.held - 2.5) * 0.002) : 0;
    const twang = this.loosed < 0.25 ? Math.sin(this.loosed * 70) * (0.25 - this.loosed) * 0.03 : 0;
    this.pivot.position.set(
      HIP[0] + k * 0.07 + sw.x + sw.bobX * (1 - k * 0.7) + dr.x + (Math.random() - 0.5) * shake,
      HIP[1] + k * 0.04 + sw.y + sw.bobY * (1 - k * 0.7) + sw.idle + dr.y - s * 0.08 + (Math.random() - 0.5) * shake,
      HIP[2] + dr.z + s * 0.05,
    );
    // canted at rest, more upright at full draw
    this.pivot.rotation.set(dr.rx - s * 0.3 + sw.y, sw.x + s * 0.4, dr.rz + 0.38 * (1 - k) + 0.14 + twang, 'YXZ');
    b.setDraw(k, 0.34);
    // turn the whole bow so the arrow (nock -> rest) points at the crosshair, far ahead
    for (let i = 0; i < 2; i++) {
      this.pivot.updateMatrixWorld(true);
      const n = anchorPos(b.nock, _a), r = anchorPos(b.arrowRest, _b);
      const have = r.sub(n).normalize(), want = _h.set(0, 0, -25).sub(n).normalize();
      this.pivot.quaternion.premultiply(_q.setFromUnitVectors(have, want));
    }
    this.pivot.updateMatrixWorld(true);
    // the arrow lies on the rest with its nock on the string
    const nocked = this.nockT <= 0 && AMMO.has('arrow');
    this.arrow.visible = nocked || this.nockT < NOCK_TIME * 0.5;
    const nockP = this.pivot.worldToLocal(anchorPos(b.nock, _a));
    const restP = this.pivot.worldToLocal(anchorPos(b.arrowRest, _b));
    const back = nocked ? 0 : clamp(this.nockT / (NOCK_TIME * 0.5)) * 0.3;
    _v.copy(restP).sub(nockP).normalize();
    this.arrow.position.copy(nockP).addScaledVector(_v, -back);
    this.arrow.quaternion.setFromUnitVectors(_h.set(0, 0, -1), _v);
    // left hand on the grip, right hand on the string (back past the cheek at full draw: out of view)
    this.arms.set('left', anchorPos(b.root, _h).add(_v.set(-0.01, -0.012, 0.012)), { roll: -0.15, fist: true });
    const nockPos = anchorPos(b.nock, _a);
    if (!nocked) nockPos.lerp(_v.set(0.2, -0.3, -0.25), Math.sin(clamp(1 - this.nockT / NOCK_TIME) * Math.PI));
    this.arms.set('right', nockPos.add(_v.set(0.02, -0.03, 0.02)), { roll: 0.9, fist: true, visible: nockPos.z < -0.1 });
  }
}
