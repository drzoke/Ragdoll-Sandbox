import * as THREE from 'three';
import { BossFight } from './boss.js';
import { rand, clamp } from '../core/util.js';

/**
 * The Tank (a VS Undead boss, in turn with the Big Brute and the Stalker): the Brute's bigger,
 * grey cousin with red eyes. It swipes, slams and charges like the Brute, but instead of roaring
 * up minions it grabs a body (one of the dead lying around, or a zombie it pulls up from the
 * ground) and throws it at you. A thrown body that lands on you hurts and knocks you flat.
 */
const THROW_SPEED = 17;
const HIT_R = 1.5, HIT_DMG = 26;
const _v = new THREE.Vector3();

let MATS = null;
function tankMaterials() {
  if (MATS) return MATS;
  MATS = {
    skin: new THREE.MeshStandardMaterial({ color: 0x7b7f80, roughness: 0.85 }),
    skinDark: new THREE.MeshStandardMaterial({ color: 0x55595b, roughness: 0.88 }),
    trousers: new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.95 }),
    eyes: new THREE.MeshStandardMaterial({ color: 0xff4030, emissive: 0xff2010, emissiveIntensity: 3.5 }),
  };
  return MATS;
}
export const TANK_MATERIALS = tankMaterials();

export class TankFight extends BossFight {
  constructor(mode) {
    super(mode);
    this.title = 'Tank';
    this.netKey = 'tk';
    this.hint = 'Aim for the head. It throws the dead at you: keep moving.';
    this.roarEvery = [6.5, 9];
    // grey skin, dark trousers, red eyes; a size bigger
    const T = tankMaterials();
    const swap = { 0x75825f: T.skin, 0x56604a: T.skinDark, 0x2f2a22: T.trousers };
    this.model.root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.emissive && m.emissiveIntensity > 1) o.material = T.eyes;
      else if (m.color && swap[m.color.getHex()]) o.material = swap[m.color.getHex()];
    });
    this.model.root.scale.setScalar(1.15);
    this.thrown = [];
    this.ui.bar.querySelector('b').textContent = this.title;
  }

  begin(info) {
    super.begin(info);
    this.model.root.scale.setScalar(1.15);
    this.thrown = [];
  }

  clear() { super.clear(); this.thrown = []; }

  /** The roar's move (host): grab a body and throw it at whoever it's after. */
  roarMove() {
    const G = this.G, mode = this.mode;
    const T = this.target && this.people().find((p) => p.id === this.target.id);
    if (!T) return;
    const f = _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const hand = this.pos.clone().addScaledVector(f, 1.3).setY(this.pos.y + 3.0);
    // a corpse close by, or a fresh zombie dragged up out of the ground
    let r = null, bd = 6;
    for (const x of G.ragdolls.list) {
      if (x.removed || x.hidden || x.health.alive || this.thrown.some((t) => t.r === x)) continue;
      const p = x.parts.pelvis?.body?.position;
      if (!p) continue;
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (d < bd) { bd = d; r = x; }
    }
    if (!r) {
      const before = new Set(G.ragdolls.list);
      if (mode.minionsAlive() < 8 && mode.spawnZombie({ at: hand.clone().setY(0), minion: true })) r = G.ragdolls.list.find((x) => !before.has(x)) || null;
    }
    if (!r) return;
    r.wake?.();
    // where you'll be: lead a moving target a little
    const aim = T.pos.clone();
    const d = Math.hypot(aim.x - hand.x, aim.z - hand.z);
    const t = clamp(d / THROW_SPEED, 0.45, 1.6);
    const vx = (aim.x - hand.x) / t, vz = (aim.z - hand.z) / t, vy = (aim.y + 0.6 - hand.y + 0.5 * 9.82 * t * t) / t;
    const c = r.bodyPos('pelvis');
    for (const n in r.parts) {
      const p = r.parts[n];
      if (p.removed) continue;
      const b = p.body;
      b.position.set(hand.x + b.position.x - c.x, hand.y + b.position.y - c.y, hand.z + b.position.z - c.z);
      b.previousPosition?.copy(b.position);
      b.velocity.set(vx + rand(-0.4, 0.4), vy + rand(-0.3, 0.3), vz + rand(-0.4, 0.4));
      b.angularVelocity.set(rand(-6, 6), rand(-6, 6), rand(-6, 6));
    }
    r.sync?.();
    if (r.brain?.state === 'stand') r.brain.fall?.();
    this.thrown.push({ r, t: 0, hit: new Set() });
    G.audio.play('throw', this.near(1)); G.audio.play('roar', this.near(0.7));
    for (const id of mode.players()) mode.sendPop?.(id, 'The Tank threw a body!', 'info');
  }

  update(dt) {
    super.update(dt);
    if (!this.host || !this.thrown.length) return;
    // thrown bodies: whoever they land on gets flattened
    const G = this.G, ppl = this.people();
    for (const th of this.thrown) {
      th.t += dt;
      const r = th.r;
      if (r.removed || th.t > 3) { th.done = true; continue; }
      const c = r.bodyPos('chest');
      const sp = r.parts.chest?.body?.velocity;
      if (!sp || Math.hypot(sp.x, sp.y, sp.z) < 4) { if (th.t > 0.6) th.done = true; continue; }
      for (const p of ppl) {
        if (th.hit.has(p.id)) continue;
        if (Math.hypot(p.pos.x - c.x, p.pos.z - c.z) > HIT_R || Math.abs(p.pos.y + 0.9 - c.y) > 1.6) continue;
        th.hit.add(p.id);
        const kb = [sp.x * 0.6, 4.5, sp.z * 0.6];
        if (p.me) { G.vitals.hurt(HIT_DMG, { kind: 'zombie' }); this.knock(kb); }
        else { G.net.hurtFriend(p.id, HIT_DMG, { kind: 'zombie', from: c.clone() }); G.net.sendTo(p.id, { kb }); }
        G.audio.play('punchHard', this.near(1));
      }
    }
    this.thrown = this.thrown.filter((t) => !t.done);
  }
}
