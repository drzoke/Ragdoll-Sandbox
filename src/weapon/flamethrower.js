import * as THREE from 'three';
import { HandTool } from './handtool.js';
import { buildFlamethrower } from './modelsTools.js';
import { flameTexture } from './throwables.js';
import { puffTexture } from './explosives.js';
import { AMMO } from './ammo.js';
import { rand, clamp } from '../core/util.js';
import { WORLD } from '../world/world.js';

const RANGE = 7.5;            // how far the burning stream reaches (m)
const CONE = 0.2;             // half-angle of what it burns (rad)
const FUEL_RATE = 9;          // fuel used per second of fire (a tank is 100)
const RELOAD = 1.7;           // s to clip on a new tank
const MAX_PUFFS = 140;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3();

/**
 * Flamethrower. Hold left click: a roaring stream of burning fuel that sets alight everything in
 * front of you (bodies catch fire and keep burning, zombies burn down, crates and barrels go up),
 * licks along walls and leaves burning patches on the ground. A tank lasts about 11 seconds;
 * R clips on a new one. Right click: a short puff that lights the pilot (scares ragdolls).
 *
 * Every game draws its own player's stream; the burning goes through the host's game (run 'burn').
 */
export class Flamethrower extends HandTool {
  constructor(o) {
    super(o, { hip: [0.16, -0.19, -0.36], ads: [0.1, -0.17, -0.34], heavy: 1.3 });
    this.name = 'Flamethrower';
    this.short = 'Flamer';
    this.mainScene = o.mainScene;
    this.G = o.game;                  // { ragdolls, explosives, hazards, map, gore, ballistics } (read when needed)
    this.mount(buildFlamethrower());
    this.fuel = 100;
    this.reloadT = 0;
    this.firing = false;
    this.fireT = 0;
    this.tick2 = 0; this.groundT = 0;
    this.puffs = [];
    this.flameTex = flameTexture();
    this.smokeTex = puffTexture(false);
    this.hotTex = puffTexture(true);
    // the glow on everything in front of you while it fires
    this.light = new THREE.PointLight(0xff8a30, 0, 12, 1.6);
    this.mainScene.add(this.light);
    this.ray = new THREE.Raycaster();
  }

  get controls() { return [['Left click (hold)', 'Spray fire'], ['Right click', 'Pilot puff'], ['R', 'New fuel tank']]; }
  touch() { return { fire: ['Burn', 'fire'], alt: ['Puff', 'throw'], reload: ['Refuel', 'reload'] }; }
  ammo() { return { mag: Math.ceil(this.fuel), chamber: '%', reserve: AMMO.label('fuel'), name: 'Flamethrower · fuel', low: this.fuel < 20 }; }
  crosshair() { return { gap: 8 }; }
  refill() { this.fuel = 100; this.reloadT = 0; }

  tick(dt, input, ready, active, wdt) {
    const wantFire = ready && input.mouseDown[0] && this.reloadT <= 0 && !this.player.sprinting;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      const u = 1 - this.reloadT / RELOAD;
      this.extra.y = -Math.sin(Math.min(1, u) * Math.PI) * 0.12;
      this.extra.rx = -Math.sin(Math.min(1, u) * Math.PI) * 0.5;
      if (this.reloadT <= 0) {
        const got = AMMO.take('fuel', Math.ceil(100 - this.fuel));
        this.fuel = Math.min(100, this.fuel + got);
        this.audio.play('magIn');
      }
    } else { this.extra.y *= 0.8; this.extra.rx *= 0.8; }
    if (ready && input.wasPressed('KeyR') && this.fuel < 99 && this.reloadT <= 0 && AMMO.has('fuel')) { this.reloadT = RELOAD; this.audio.play('magOut'); this.firing = false; }
    if (ready && input.mousePressed[2] && this.reloadT <= 0) this.puff();
    const on = wantFire && this.fuel > 0;
    if (wantFire && this.fuel <= 0 && !this.dryTold) { this.dryTold = true; this.audio.play('dry'); this.say?.(AMMO.has('fuel') ? 'Out of fuel: press R for a new tank' : 'Out of fuel'); }
    if (!wantFire) this.dryTold = false;
    if (on && !this.firing) this.audio.play('ignite', 0.6);
    this.firing = on;
    if (on) {
      this.fuel = Math.max(0, this.fuel - FUEL_RATE * dt);
      this.fireT += dt;
      this.emit(dt);
      this.tick2 -= dt;
      if (this.tick2 <= 0) { this.tick2 = 0.12; this.burnAhead(); }
      this.kick.x += (Math.random() - 0.5) * 0.002;
      this.player.addRecoil?.(0.0006, (Math.random() - 0.5) * 0.0006);
    } else this.fireT = 0;
    this.audio.flame?.(on ? 1 : 0);
    // the pilot flickers
    const pl = this.model.pilot;
    pl.scale.setScalar(on ? 1.6 + Math.random() * 0.5 : 0.8 + Math.sin(this.time * 20) * 0.15);
    this.updatePuffs(wdt);
    this.light.intensity = on ? 7 + Math.random() * 3 : Math.max(0, this.light.intensity - dt * 40);
    if (on) this.light.position.copy(this.aim().origin).addScaledVector(this.aim().dir, 2.5);
  }

  /** How far the stream gets before a wall (or the floor) stops it. */
  reach(origin, dir) {
    const G = this.G;
    this.ray.set(origin, dir); this.ray.far = RANGE;
    const hit = this.ray.intersectObjects(G.map.solidMeshes, false)[0];
    return hit ? { d: hit.distance, hit } : { d: RANGE, hit: null };
  }

  emit(dt) {
    const { origin, dir } = this.aim();
    const from = this.muzzleWorld(_v);
    const { d } = this.reach(origin, dir);
    const n = Math.min(6, Math.ceil(dt * 70));
    for (let i = 0; i < n; i++) {
      if (this.puffs.length >= MAX_PUFFS) { const old = this.puffs.shift(); this.mainScene.remove(old.s); }
      const hot = Math.random() < 0.75;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: hot ? this.flameTex : this.smokeTex, color: hot ? 0xffb070 : 0x3a3430, blending: hot ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, transparent: true, opacity: 0 }));
      const spread = _w.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.09);
      const vel = dir.clone().add(spread).normalize().multiplyScalar(rand(11, 15));
      s.position.copy(from).addScaledVector(vel, rand(0, 0.015));
      s.material.rotation = Math.random() * Math.PI * 2;
      this.mainScene.add(s);
      this.puffs.push({ s, vel, age: 0, life: (d / 13) * rand(0.9, 1.15) + (hot ? 0.12 : 0.55), hot, stop: d, travel: 0, size: rand(0.12, 0.2) });
    }
  }

  updatePuffs(dt) {
    for (const p of this.puffs) {
      p.age += dt;
      const k = p.age / p.life;
      if (p.travel < p.stop) {
        const step = p.vel.length() * dt;
        p.s.position.addScaledVector(p.vel, dt);
        p.travel += step;
        if (p.travel >= p.stop) { p.vel.multiplyScalar(0.08); p.vel.y += 1.5; }   // splashed on a wall: it spreads and rises
      } else p.s.position.addScaledVector(p.vel, dt);
      p.vel.y += (p.hot ? 2.2 : 1.2) * dt;       // hot gas rises
      p.vel.multiplyScalar(1 - dt * 0.9);
      const grow = p.size + k * (p.hot ? 1.2 : 1.8);
      p.s.scale.set(grow, grow, 1);
      p.s.material.opacity = p.hot ? 0.95 * (1 - k) * Math.min(1, p.age * 30) : 0.35 * Math.sin(Math.min(1, k) * Math.PI);
      if (p.hot) p.s.material.color.setRGB(1, 0.75 - k * 0.35, 0.45 - k * 0.35);
      p.s.material.rotation += dt * 2;
    }
    const keep = [];
    for (const p of this.puffs) { if (p.age < p.life) keep.push(p); else { this.mainScene.remove(p.s); p.s.material.dispose(); } }
    this.puffs = keep;
  }

  /** Everything in the cone in front of you, up to the wall, catches fire (the host's game does the burning). */
  burnAhead() {
    const G = this.G;
    const { origin, dir } = this.aim();
    const { d, hit } = this.reach(origin, dir);
    const parts = [];
    for (const r of G.ragdolls.list) {
      if (r.hidden || r.removed) continue;
      let best = null, bestA = CONE;
      for (const name of ['head', 'chest', 'abdomen', 'pelvis', 'thighL', 'thighR', 'upperArmL', 'upperArmR', 'shinL', 'shinR']) {
        const p = r.parts[name];
        if (!p || p.removed) continue;
        const q = p.body.position;
        _d.set(q.x - origin.x, q.y - origin.y, q.z - origin.z);
        const dist = _d.length();
        if (dist > d + 0.4 || dist < 0.2) continue;
        const ang = Math.acos(clamp(_d.dot(dir) / dist, -1, 1)) - 0.25 / dist;   // big parts up close count
        if (ang < bestA) { bestA = ang; best = name; }
      }
      if (best) parts.push({ ragdoll: r, part: best });
    }
    for (const p of parts.slice(0, 6)) this.act('burn', p);
    // the boss: a roast for it too
    const boss = G.boss?.();
    if (boss?.targetable) {
      this.ray.set(origin, dir); this.ray.far = d + 0.3;
      const bh = this.ray.intersectObjects(boss.model.meshes, false)[0];
      if (bh) boss.onMelee(5, bh.object.userData.zone, bh.point.clone(), dir.clone());
    }
    // the ground (or a wall's foot) catches: a patch of burning fuel now and then
    this.groundT -= 0.12;
    if (hit && this.groundT <= 0) {
      const p = hit.point;
      const floor = hit.face && Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y) > 0.6;
      const at = floor ? p.clone() : p.clone().addScaledVector(dir, -0.3).setY(G.map.groundAt(p.x, p.z, p.y + 0.2));
      if (at.y > p.y - 2.5) { this.groundT = 0.9; this.act('patch', { p: at, d: dir.clone().setY(0) }); }
    }
    // crates and barrels in the stream
    const end = origin.clone().addScaledVector(dir, d);
    this.act('hazard', { p: end });
  }

  run(name, a) {
    const G = this.G, ex = G.explosives;
    const owner = WORLD.actor || 0;
    if (name === 'burn') {
      const r = a.ragdoll;
      if (!r || r.removed) return null;
      ex.setOnFire(r, 7, false, owner);
      r.lastBy = owner;
      r.health.burn(a.part, 0.05);
      r.health.burningT = Math.max(r.health.burningT || 0, 7);
      if (Math.random() < 0.3) G.gore.addBruise(r, a.part, r.parts[a.part].group.position.clone(), 0.5, { burn: true });
      if (!r.zombie && r.health.alive) r.brain?.scare?.(0.6);
    } else if (name === 'patch') {
      const p = a.p;
      if (ex.fires.some((f) => f.at.distanceTo(p) < 1.6 && f.age < f.life - 2)) return null;
      if (ex.fires.length > 5) return null;
      ex.molotov(p, owner, a.d, { spread: true, seed: 1 + Math.floor(Math.random() * 9999) });
    } else if (name === 'hazard') {
      const H = G.hazards;
      for (const h of H?.list || []) if (!h.dead && h.burnT < 0 && h.pos.distanceTo(a.p) < 1.4) H.ignite(h);
    }
    return null;
  }

  puff() {
    if (this.fuel < 2) { this.audio.play('dry'); return; }
    this.fuel -= 1.5;
    this.audio.play('whoosh');
    const save = this.puffs.length;
    this.emit(0.06);
    for (let i = save; i < this.puffs.length; i++) this.puffs[i].life *= 0.35;
    this.G.ragdolls.alert(this.aim().origin, 10, 0.3, 'blast');
  }
}
