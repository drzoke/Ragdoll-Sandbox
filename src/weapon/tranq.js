import * as THREE from 'three';
import { HandTool } from './handtool.js';
import { buildTranq, buildDart } from './modelsTools.js';
import { AMMO } from './ammo.js';
import { clamp } from '../core/util.js';

const LOAD_T = 1.0;           // s to push the next dart into the breech
const _q = new THREE.Quaternion();

/** A dart in flight (and stuck in something): tip where an arrow's tip is. */
function dartModel() {
  const g = new THREE.Group();
  const d = buildDart();
  d.scale.setScalar(1.4);
  d.position.z = -0.7;
  g.add(d);
  return g;
}

/**
 * Tranquilizer gun. Left click fires a dart (it arcs a little, so lead long shots); right click
 * aims down the sights. A dart in a ragdoll puts it to sleep within a few seconds (it sways, sags
 * and drops, out cold for about half a minute; three or more darts slow the breathing
 * dangerously). A zombie burns through it fast: it drops for a few seconds, then gets up slower.
 * One dart at a time: it loads the next one by itself.
 */
export class TranqGun extends HandTool {
  constructor(o) {
    super(o, { hip: [0.13, -0.13, -0.33], ads: [0, -0.072, -0.26] });
    this.name = 'Tranquilizer Gun';
    this.short = 'Tranq';
    this.onFire = o.onFire;
    this.ragdolls = o.ragdolls;
    this.mount(buildTranq());
    this.loaded = true; this.loadT = 0;
    this.ray = new THREE.Raycaster();
  }

  get controls() { return [['Left click', 'Fire a dart'], ['Right click (hold)', 'Aim']]; }
  touch() { return { fire: ['Fire', 'fire'], alt: ['Aim', 'aim', 'aim'] }; }
  ammo() { return { mag: this.loaded ? 1 : 0, chamber: '', reserve: AMMO.label('dart'), name: 'Tranquilizer · darts', low: !AMMO.has('dart', 3) }; }
  crosshair() { return { gap: this.ads > 0.6 ? 0 : 2, ads: this.ads > 0.6, dot: true }; }
  refill() { this.loaded = true; this.loadT = 0; }

  tick(dt, input, ready) {
    const p = this.player;
    const aiming = ready && input.mouseDown[2] && !p.sprinting;
    this.ads += ((aiming ? 1 : 0) - this.ads) * Math.min(1, dt * 12);
    if (this.raise > 0) { p.aiming = this.ads > 0.5; p.aimFov = 0.78; this.ownsFov = true; }
    else if (this.ownsFov) { p.aimFov = undefined; this.ownsFov = false; }
    if (!this.loaded) {
      this.loadT += dt;
      const u = clamp(this.loadT / LOAD_T);
      this.extra.rz = Math.sin(u * Math.PI) * 0.5; this.extra.y = -Math.sin(u * Math.PI) * 0.04;
      this.model.dart.visible = u > 0.55;
      if (u >= 1 && AMMO.has('dart')) { this.loaded = true; this.audio.play('clipIn'); }
    } else { this.extra.rz *= 0.8; this.extra.y *= 0.8; this.model.dart.visible = true; }
    if (ready && input.mousePressed[0] && !p.sprinting) {
      if (this.loaded && AMMO.has('dart')) this.fire();
      else if (!AMMO.has('dart')) { this.audio.play('dry'); this.say?.('No darts left'); }
    }
  }

  fire() {
    AMMO.take('dart', 1);
    const { origin, dir } = this.aim();
    if (this.ads < 0.5) dir.add(new THREE.Vector3((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.02)).normalize();
    const from = this.muzzleWorld(new THREE.Vector3());
    const opts = { arrow: true, energy: 0.1, impulse: 0.4, speed: 62, range: 140, life: 4, size: 1, quiet: true, model: dartModel };
    if (this.remote) {
      // a friend: the host's game doses whoever the dart is headed for
      this.ray.set(origin, dir); this.ray.far = 80;
      const hit = this.ray.intersectObjects(this.ragdolls.meshes(), false)[0];
      if (hit?.object.userData.ragdoll) this.act('dose', { ragdoll: hit.object.userData.ragdoll, part: hit.object.userData.part });
    } else opts.onLand = (hit) => { const ud = hit.object.userData; if (ud.ragdoll && !ud.armor) this.act('dose', { ragdoll: ud.ragdoll, part: ud.part }); };
    this.onFire(origin, dir, from, opts);
    this.audio.play('click', 0.9); this.audio.play('whoosh', 0.35);
    this.kick.kick(-3);
    this.player.addRecoil?.(0.006, 0);
    this.loaded = false; this.loadT = 0;
  }

  /** The host's game: a dart went in. */
  run(name, a) {
    if (name !== 'dose') return null;
    const r = a.ragdoll;
    if (!r || r.removed) return null;
    const h = r.health;
    h.sedative = Math.min(3.2, (h.sedative || 0) + 1);
    if (r.zombie) {
      h.log('Tranquilizer dart: it staggers and drops', 'info');
    } else if (h.alive) {
      h.log(h.sedative > 2.4 ? 'Another dart: breathing slows dangerously' : h.sedative > 1.2 ? 'Another dart: deeply sedated' : 'Tranquilizer dart: getting drowsy', h.sedative > 2.4 ? 'warn' : 'info');
      r.brain?.scare?.(0.3);
    }
    return null;
  }
}
