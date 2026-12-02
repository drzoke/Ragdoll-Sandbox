import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, damp, Spring, lerp, viewmodelToWorld, drawOffset } from '../core/util.js';
import { muzzleFlashTexture } from './model1911.js';
import { Casings } from './casings.js';
import { BlockArms, anchorPos } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';
import { buildMinigun } from './modelsNew.js';
import { buildSmallCasing } from './modelAuto.js';
import { AMMO } from './ammo.js';

const BOX = 300;              // rounds in the ammo box
const RPM = 1500;             // once the barrels are up to speed
const SPIN_UP = 0.55;         // s from standing to firing speed
const HIP = [0.16, -0.3, -0.44];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _h = new THREE.Vector3();

/**
 * Minigun: six barrels that have to spin up before it fires (hold right click to keep them
 * spinning), then a solid stream of rifle rounds. 300 rounds in the box, a long reload. The
 * barrels glow as they heat up through a long burst, and it shakes you all the way.
 */
export class Minigun {
  constructor({ mainScene, mainCamera, player, audio, environment, onFire }) {
    this.name = 'Minigun'; this.short = 'Minigun';
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.onFire = onFire;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.gun = buildMinigun();
    this.gun.root.scale.setScalar(0.9);
    this.pivot.add(this.gun.root);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: muzzleFlashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.scale.setScalar(0.16); this.flash.visible = false;
    this.gun.muzzle.add(this.flash);
    this.flashLightVM = new THREE.PointLight(0xffb060, 0, 1.8, 2); this.scene.add(this.flashLightVM);
    this.worldFlash = new THREE.PointLight(0xffa850, 0, 12, 2); mainScene.add(this.worldFlash);
    this.arms = new BlockArms(this.scene, { handSize: 0.052, shoulderRight: [0.32, -0.5, 0.1], shoulderLeft: [-0.34, -0.5, 0.0] });
    this.casings = new Casings(mainScene, null, audio, { build: () => buildSmallCasing(0.05, 0.0048), rest: 0.005 });
    this.raise = 0; this.drawing = true;
    this.spin = 0;             // barrel speed 0..1
    this.angle = 0;
    this.heat = 0;
    this.mag = BOX;
    this.cooldown = 0; this.fireT = 9; this.burst = 0;
    this.reloadT = 0;
    this.kick = new Spring(260, 16);
    this.sway = new Sway(player);
    this.wasSpinning = false;
  }

  get busy() { return this.reloadT > 0; }
  get state() { return this.reloadT > 0 ? 'reload' : this.spin > 0.95 ? 'spinning' : 'idle'; }
  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() { this.mag = BOX; this.reloadT = 0; }
  get controls() { return [['Left click (hold)', 'Spin up and fire'], ['Right click (hold)', 'Keep the barrels spinning'], ['R', 'Reload (new ammo box)']]; }
  status() { return null; }
  ammo() { return { mag: this.mag, chamber: '', reserve: AMMO.label('rifle'), name: 'Minigun · 5.56 mm belt', low: this.mag <= 40 }; }
  crosshair() { return { gap: 14 + Math.min(16, this.burst * 0.4) }; }

  update(dt, input, active, worldDt = dt) {
    const p = this.player;
    const ready = active && this.raise > 0.9;
    this.fireT += dt; this.cooldown -= dt;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.mag += AMMO.take('rifle', BOX - this.mag); this.audio.play('magIn'); this.audio.play('boltPull'); }
    }
    const trig = ready && input.mouseDown[0] && !p.sprinting && this.reloadT <= 0;
    const wantSpin = trig || (ready && input.mouseDown[2] && this.reloadT <= 0);
    if (wantSpin && !this.wasSpinning && this.spin < 0.5) this.audio.play('spinUp');
    if (!wantSpin && this.wasSpinning && this.spin > 0.5) this.audio.play('spinDown');
    this.wasSpinning = wantSpin;
    this.spin = clamp(this.spin + (wantSpin ? dt / SPIN_UP : -dt / 1.4));
    this.angle += dt * this.spin * 40;
    this.gun.barrels.rotation.z = this.angle;
    // fire once it's up to speed
    if (trig && this.spin > 0.85) {
      if (this.mag <= 0) {
        if (this.fireT > 0.4) { this.audio.play('dry'); this.fireT = 0; if (AMMO.has('rifle')) this.reload(); }
      } else {
        let n = 0;
        if (this.cooldown < -0.1) this.cooldown = 0;
        while (this.cooldown <= 0 && this.mag > 0 && n++ < 6) this.fire();
      }
    } else this.burst = Math.max(0, this.burst - dt * 30);
    if (ready && input.wasPressed('KeyR')) this.reload();
    this.heat = clamp(this.heat + (this.fireT < 0.06 ? dt * 0.12 : -dt * 0.08));
    this.gun.hotMat.emissiveIntensity = Math.max(0, this.heat - 0.25) * 2.2;
    this.audio.motor('spin', active && this.spin > 0.02 ? Math.min(1, this.spin * 1.4) : 0, this.spin);
    if (this.spin > 0.5 && this.fireT < 0.1) p.shake = Math.min(0.6, Math.max(p.shake || 0, 0.25));
    this.animate(dt);
    this.casings.update(worldDt);
  }

  reload() {
    if (this.reloadT > 0 || this.mag >= BOX) return;
    if (!AMMO.has('rifle')) { this.audio.play('deny'); this.say?.('No 5.56 rounds left'); return; }
    this.reloadT = 3.2;
    this.audio.play('magOut');
    if (this.mag > 0 && AMMO.finite) AMMO.give('rifle', this.mag);
    this.mag = 0;
  }

  fire() {
    this.mag--;
    this.cooldown += 60 / RPM;
    this.fireT = 0; this.burst++;
    const cam = this.mainCamera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const right = _v.set(1, 0, 0).applyQuaternion(cam.quaternion), up = _v2.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const spread = 0.022 + Math.min(1, this.burst / 40) * 0.018 + clamp(this.player.speed2D / CONFIG.player.walkSpeed) * 0.012;
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const d = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    this.onFire(origin, d, this.muzzleWorld(new THREE.Vector3()), { energy: 1.2, impulse: 11, speed: 850, range: 150, life: 1.4, size: 1.1, glowSize: 0.08 });
    this.player.addRecoil(0.0035 * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 0.006);
    this.kick.kick(0.9);
    this.audio.play('minigun');
    this.flash.material.rotation = Math.random() * Math.PI * 2;
    this.flash.scale.setScalar(0.13 + Math.random() * 0.08);
    if (this.mag % 2 === 0) this.eject();
    if (this.mag === 0 && AMMO.has('rifle')) setTimeout(() => { if (this.raise > 0.9) this.reload(); }, 400);
  }

  eject() {
    const cam = this.mainCamera;
    this.pivot.updateMatrixWorld(true);
    const pos = this.gun.eject.getWorldPosition(new THREE.Vector3()).applyMatrix4(cam.matrixWorld);
    const vel = new THREE.Vector3(2 + Math.random(), 0.6 + Math.random(), 0.3 + Math.random() * 0.4).applyQuaternion(cam.quaternion);
    vel.x += this.player.vel.x; vel.z += this.player.vel.z;
    this.casings.spawn(pos, vel);
  }

  muzzleWorld(out = new THREE.Vector3()) {
    this.pivot.updateMatrixWorld(true);
    return viewmodelToWorld(this.gun.muzzle.getWorldPosition(_v), this.camera, this.mainCamera, out);
  }

  animate(dt) {
    const g = this.gun, p = this.player;
    const ft = this.fireT, flashOn = ft < 0.03;
    this.flash.visible = flashOn;
    this.flashLightVM.intensity = flashOn ? 3 : 0;
    this.flashLightVM.position.set(0.05, -0.05, -1.0);
    this.worldFlash.intensity = flashOn ? 60 : 0;
    if (flashOn) this.worldFlash.position.copy(this.mainCamera.position).addScaledVector(this.mainCamera.getWorldDirection(_v), 1.2);
    const sw = this.sway.update(dt, { heavy: 1.6, rate: 6 });
    const kb = this.kick.update(dt);
    const dr = drawOffset(this.raise, this.drawing);
    this.sprint = lerp(this.sprint || 0, p.sprinting ? 1 : 0, damp(8, dt));
    const rl = this.reloadT > 0 ? Math.sin(Math.min(1, (3.2 - this.reloadT) / 3.2) * Math.PI) : 0;
    const shakeA = this.spin > 0.5 && ft < 0.08 ? 0.004 : 0;
    this.pivot.position.set(
      HIP[0] + sw.x + sw.bobX + dr.x + (Math.random() - 0.5) * shakeA,
      HIP[1] + sw.y + sw.bobY + sw.idle + dr.y - this.sprint * 0.06 - rl * 0.08 + (Math.random() - 0.5) * shakeA,
      HIP[2] + kb * 0.012 + dr.z + this.sprint * 0.04
    );
    this.pivot.rotation.set(0.03 + dr.rx - this.sprint * 0.35 + sw.y * 1.2 + rl * 0.35, 0.06 + sw.x * 1.2 + this.sprint * 0.5 + rl * 0.5, dr.rz + sw.x, 'YXZ');
    this.pivot.updateMatrixWorld(true);
    this.arms.set('right', anchorPos(g.rearGrip, _h), { roll: 0.2 });
    this.arms.set('left', anchorPos(g.topGrip, _v2), { roll: -1.4 });
  }
}
