import * as THREE from 'three';
import { clamp, damp, lerp, Spring, drawOffset, viewmodelToWorld } from '../core/util.js';
import { BlockArms } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';

const _v = new THREE.Vector3();

/**
 * What the newer hand-held items share (flamethrower, crossbow, tranquilizer gun, pose tool, trap
 * kit): their own viewmodel scene, the model on a pivot that sways, bobs, kicks and plays the draw
 * animation, and the blocky hands on two anchors of the model (anchors.grip and anchors.fore).
 *
 * Subclasses set this.name, build the model (a { root, anchors, muzzle } object) and call
 * this.mount(model), then do their own work in tick(dt, input, ready) and call this.animate(dt).
 */
export class HandTool {
  constructor({ mainCamera, player, audio, environment }, { hip = [0.15, -0.16, -0.42], ads = null, heavy = 1 } = {}) {
    this.player = player; this.audio = audio; this.mainCamera = mainCamera;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.arms = new BlockArms(this.scene);
    this.sway = new Sway(player);
    this.kick = new Spring(220, 18);
    this.hip = hip; this.adsPos = ads; this.heavy = heavy;
    this.raise = 0; this.drawing = true;
    this.ads = 0; this.time = 0; this.sprint = 0;
    this.extra = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };   // per-frame offsets a subclass adds (reload dips...)
  }

  mount(model) {
    this.model = model;
    this.pivot.add(model.root);
    model.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  status() { return null; }
  ammo() { return null; }
  crosshair() { return { gap: 2 }; }
  refill() {}
  /** Multiplayer: a friend's game hands `run` work to the host's game (see net.js toolAct). */
  act(name, a) { return this.remote ? this.remote(this, name, a) : this.run(name, a); }
  run() { return null; }

  update(dt, input, active, wdt = dt) {
    this.time += dt;
    const ready = active && this.raise > 0.9;
    this.tick(dt, input, ready, active, wdt);
    this.animate(dt);
  }

  tick() {}

  /** Where the eye is and where it looks (the main camera). */
  aim() {
    const cam = this.mainCamera;
    return { origin: cam.getWorldPosition(new THREE.Vector3()), dir: cam.getWorldDirection(new THREE.Vector3()) };
  }

  /** The muzzle (or nozzle) in the world, for effects that start at the item. */
  muzzleWorld(out = new THREE.Vector3()) {
    this.pivot.updateMatrixWorld(true);
    return viewmodelToWorld(this.model.muzzle.getWorldPosition(_v), this.camera, this.mainCamera, out);
  }

  animate(dt) {
    const p = this.player, e = this.extra;
    const ads = this.ads;
    const sw = this.sway.update(dt, { ads, heavy: this.heavy });
    const dr = drawOffset(this.raise, this.drawing);
    this.sprint = lerp(this.sprint, p.sprinting && ads < 0.1 ? 1 : 0, damp(8, dt));
    const s = this.sprint;
    const k = this.kick.update(dt);
    const h = this.hip, a = this.adsPos || h;
    const bx = lerp(h[0], a[0], ads), by = lerp(h[1], a[1], ads), bz = lerp(h[2], a[2], ads);
    this.pivot.position.set(
      bx + sw.x + sw.bobX + dr.x + e.x - s * 0.04,
      by + sw.y + sw.bobY + sw.idle + dr.y + e.y - s * 0.05 - p.crouch * 0.01,
      bz + dr.z + e.z + k * 0.01 + s * 0.04,
    );
    this.pivot.rotation.set(dr.rx + sw.y * 1.4 - k * 0.04 + e.rx - s * 0.25, sw.x * 1.4 + e.ry + s * 0.5, dr.rz + sw.x + e.rz, 'YXZ');
    this.pivot.updateMatrixWorld(true);
    const an = this.model.anchors;
    if (an.grip) this.arms.setOn('right', an.grip, { roll: 0.15, fist: true });
    if (an.fore) this.arms.setOn('left', an.fore, { roll: -0.35, fist: true });
    else this.arms.left.g.visible = false;
  }
}

/** A box of the given size and material at (x, y, z) inside parent. */
export function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
/** A cylinder along Z (radius r, length len) at (x, y, z). */
export function tube(parent, r, len, mat, x = 0, y = 0, z = 0, seg = 12, r2 = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, seg).rotateX(Math.PI / 2), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function anchor(parent, x, y, z) { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; }
export { clamp };
