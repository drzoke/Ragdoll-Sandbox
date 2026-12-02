import * as THREE from 'three';
import { clamp, damp, lerp, viewmodelToWorld, drawOffset } from '../core/util.js';
import { BlockArms } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';
import { buildSnowball } from './modelsNew.js';
import { AMMO } from './ammo.js';

const HOLD = [0.15, -0.15, -0.42];
const WIND = 0.28;           // s to wind up
const REPACK = 0.45;         // s to pack the next one
const _v = new THREE.Vector3(), _h = new THREE.Vector3();

/**
 * Snowballs. Left click throws one (hold to wind up for a harder throw), right click lobs it.
 * They don't hurt anyone: a hit shoves the body part, now and then knocks someone over (a head
 * shot more often), and bursts into a puff of snow.
 */
export class SnowballTool {
  constructor({ mainCamera, player, audio, environment, onFire }) {
    this.name = 'Snowball';
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.onFire = onFire;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.model = buildSnowball();
    this.model.root.scale.setScalar(1.15);
    this.pivot.add(this.model.root);
    this.arms = new BlockArms(this.scene, { handSize: 0.064 });
    this.raise = 0; this.drawing = true;
    this.sway = new Sway(player);
    this.wind = 0;           // 0..1 arm back
    this.throwT = 9;         // s since the last throw
    this.packT = 0;
    this.lob = false;
    this.holding = false;
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() { this.packT = 0; }
  get controls() { return [['Left click (hold)', 'Wind up and throw'], ['Right click', 'Lob it']]; }
  status() { return null; }
  ammo() { return AMMO.finite ? { mag: AMMO.count('snow'), chamber: '', reserve: '', name: 'Snowballs', low: !AMMO.has('snow', 3) } : null; }
  crosshair() { return { gap: 8, dot: true }; }

  update(dt, input, active) {
    const p = this.player;
    const ready = active && this.raise > 0.9;
    this.throwT += dt;
    if (this.packT > 0) { this.packT -= dt; if (this.packT <= 0 && AMMO.has('snow')) this.audio.play('snowPack'); }
    const can = ready && this.packT <= 0 && AMMO.has('snow');
    if (can && !this.holding && (input.mouseDown[0] || input.mouseDown[2])) { this.holding = true; this.lob = !input.mouseDown[0]; }
    if (this.holding) {
      this.wind = Math.min(1, this.wind + dt / WIND);
      const down = this.lob ? input.mouseDown[2] : input.mouseDown[0];
      if (!down || !ready) { this.holding = false; if (ready) this.throw(); }
    } else this.wind = Math.max(0, this.wind - dt * 4);
    this.animate(dt);
  }

  throw() {
    const cam = this.mainCamera;
    AMMO.take('snow', 1);
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const k = 0.55 + this.wind * 0.45;
    if (this.lob) dir.y += 0.35;
    dir.normalize();
    this.pivot.updateMatrixWorld(true);
    const from = viewmodelToWorld(this.model.root.getWorldPosition(_v), this.camera, cam, new THREE.Vector3());
    const speed = this.lob ? 10 : 13 + 13 * k;
    // a little of your own speed goes with it
    const pv = this.player.vel;
    const v = dir.clone().multiplyScalar(speed);
    if (pv) { v.x += pv.x; v.z += pv.z; }
    const s = v.length();
    this.onFire(origin.addScaledVector(dir, 0.3), v.divideScalar(s), from, { snowball: true, energy: 0, impulse: 2.2 + 2.5 * k, speed: s, range: 120, life: 6, size: 1 });
    this.audio.play('snowThrow');
    this.wind = 0; this.throwT = 0; this.packT = REPACK;
  }

  animate(dt) {
    const sw = this.sway.update(dt, { heavy: 0.8, rate: 8 });
    const dr = drawOffset(this.raise, this.drawing);
    this.sprint = lerp(this.sprint || 0, this.player.sprinting ? 1 : 0, damp(8, dt));
    const w = this.wind, t = this.throwT;
    // follow-through after a throw, then the next one comes up from below
    const follow = t < 0.3 ? Math.sin((t / 0.3) * Math.PI) : 0;
    const pack = this.packT > 0 ? clamp(this.packT / REPACK) : 0;
    const lob = this.lob ? 1 : 0;
    this.pivot.position.set(
      HOLD[0] + sw.x + sw.bobX + dr.x + w * (0.14 - lob * 0.08) - follow * 0.12,
      HOLD[1] + sw.y + sw.bobY + sw.idle + dr.y + w * (0.1 - lob * 0.22) - follow * 0.1 - pack * 0.3 - this.sprint * 0.05,
      HOLD[2] + dr.z + w * 0.06 - follow * 0.22,
    );
    this.pivot.rotation.set(dr.rx + w * 0.4, sw.x, dr.rz, 'YXZ');
    this.model.root.visible = AMMO.has('snow') && pack < 0.95 && t > 0.08;
    this.model.root.rotation.y += dt * 0.2;
    this.pivot.updateMatrixWorld(true);
    this.arms.set('right', this.model.root.getWorldPosition(_h).add(_v.set(0.012, -0.035, 0.03)), { roll: 0.3, fist: false });
    // the left hand helps pack it, then points the way
    const lh = _v.set(-0.2 + pack * 0.24, -0.26 + pack * 0.05 - w * 0.02, -0.44 + pack * 0.02 - w * 0.1);
    this.arms.set('left', lh, { roll: -0.4, fist: pack > 0.2 });
  }
}
