import * as THREE from 'three';
import { rand, clamp } from '../core/util.js';

// Co-op objectives in VS Undead, on top of some waves:
//   escort (waves 4, 11, 18...): a survivor turns up and follows the nearest player. Get them to
//     the red flare alive for a big bonus. The wave doesn't end until they're safe or dead.
//   rescue (waves 8, 16, 32...): the radio says a chopper is coming. Hold out until it lands, then
//     everyone get in it (stand on the landing zone) and you escape: you win. If you don't make it,
//     it leaves after a while and the fight goes on.
// The host runs them; friends get { k, st, t, x, z, ... } in the VS state and draw the flare,
// the landing zone and the chopper themselves.

const ESCORT_PTS = 400, ESCORT_FOLLOW = 1.9;
const CHOPPER_IN = 75, LAND_FOR = 25, FLY_T = 7, LZ_R = 4.5, BOARD_T = 2;
const _v = new THREE.Vector3();

export function objectiveFor(w) {
  if (w % 3 === 0) return null;                          // boss waves stay boss waves
  if (w % 8 === 0) return 'rescue';
  if (w % 7 === 4) return 'escort';
  return null;
}

/** A small helicopter: cabin, tail boom, skids, two rotors. */
function buildChopper() {
  const root = new THREE.Group();
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.3, ...o });
  const body = mat(0x3d4a35), dark = mat(0x1d2024), glass = mat(0x223038, { roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.7 });
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; root.add(o); return o; };
  add(new THREE.BoxGeometry(2.2, 1.8, 4.2), body, 0, 1.6, 0);
  add(new THREE.BoxGeometry(2.0, 1.2, 1.2), glass, 0, 1.8, 2.4);
  add(new THREE.BoxGeometry(2.24, 1.3, 2.0), dark, 0, 1.5, -0.2);                 // the open side doors
  add(new THREE.BoxGeometry(0.5, 0.6, 5.5), body, 0, 2.0, -4.6);
  add(new THREE.BoxGeometry(0.12, 1.4, 0.9), body, 0, 2.7, -7.1);
  for (const s of [1, -1]) {
    add(new THREE.BoxGeometry(0.12, 0.12, 4.4), dark, s * 1.2, 0.06, 0.2);
    add(new THREE.BoxGeometry(0.1, 0.7, 0.1), dark, s * 1.15, 0.4, 1.2, 0, 0, s * 0.2);
    add(new THREE.BoxGeometry(0.1, 0.7, 0.1), dark, s * 1.15, 0.4, -0.8, 0, 0, s * 0.2);
  }
  add(new THREE.CylinderGeometry(0.2, 0.3, 0.5, 10), dark, 0, 2.75, 0);
  const rotor = new THREE.Group(); rotor.position.set(0, 3.05, 0); root.add(rotor);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 5.4), dark); b.position.z = 2.7; const arm = new THREE.Group(); arm.rotation.y = (i / 4) * Math.PI * 2; arm.add(b); rotor.add(arm); }
  const tail = new THREE.Group(); tail.position.set(0.3, 2.6, -7.1); root.add(tail);
  for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.12), dark); b.rotation.x = i * Math.PI / 2; tail.add(b); }
  const beacon = new THREE.PointLight(0xff2020, 0, 14, 2); beacon.position.set(0, 2.6, -1); root.add(beacon);
  const spot = new THREE.SpotLight(0xfff2d0, 0, 60, 0.45, 0.5, 1.2); spot.position.set(0, 0.6, 2.2); root.add(spot); root.add(spot.target); spot.target.position.set(0, -10, 6);
  return { root, rotor, tail, beacon, spot };
}

/** The flare at the escort's exit, or on the landing zone: a red light, smoke, a ring on the ground. */
function buildMarker(color, r) {
  const root = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.18, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; root.add(ring);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 8), new THREE.MeshStandardMaterial({ color: 0xb02018, emissive: color, emissiveIntensity: 2 }));
  stick.position.y = 0.12; root.add(stick);
  const light = new THREE.PointLight(color, 3, 16, 1.6); light.position.y = 0.6; root.add(light);
  return { root, ring, light };
}

export class Objectives {
  constructor(mode) {
    this.mode = mode; this.G = mode.G;
    this.ob = null;
    this.vis = null;
  }

  get host() { return this.mode.host; }
  get active() { return !!this.ob && !this.ob.done; }
  /** The wave can't end yet (the survivor is still out there, the chopper hasn't been). */
  holding() { return this.active; }

  // ---------------------------------------------------------------- host
  begin(w) {
    this.clear();
    const kind = objectiveFor(w);
    if (!kind) return;
    const spot = this.openSpot(kind === 'rescue' ? 14 : 22, kind === 'rescue' ? 22 : 30, kind === 'rescue' ? 5 : 1.5);
    if (!spot) return;
    if (kind === 'escort') {
      const c = this.centre();
      const at = this.openSpotNear(c, 2.5, 4) || c;
      const r = this.G.ragdolls.spawn([at.x, 0, at.z], rand(0, 6.28), { name: 'Survivor' });
      r.survivor = true;
      r.brain.speedMul = 1.9; r.brain.turnRate = 4;
      this.ob = { k: 'escort', st: 'go', t: 0, x: spot.x, z: spot.z, r, sid: r.netId ?? 0 };
      this.say('Get the survivor to the red flare alive', 'big');
    } else {
      this.ob = { k: 'rescue', st: 'wait', t: CHOPPER_IN, x: spot.x, z: spot.z, board: 0 };
      this.say(`A chopper is coming for you: hold out ${CHOPPER_IN} s`, 'big');
    }
    this.mode.banner(kind === 'escort' ? 'Escort the survivor' : 'Rescue is coming', kind === 'escort' ? 'They follow the nearest of you. Get them to the red flare alive.' : `Hold out until the chopper lands (${CHOPPER_IN} s), then get to the landing zone.`, 4.2);
    this.mode.dirty = true;
  }

  say(text, kind = 'info') { for (const id of this.mode.players()) this.mode.sendPop(id, text, kind); }

  centre() {
    const ps = this.mode.peoplePos(), c = new THREE.Vector3();
    for (const p of ps) c.add(p);
    return ps.length ? c.multiplyScalar(1 / ps.length).setY(0) : c;
  }

  /** Somewhere open on the ground, rmin..rmax from the players (and inside the map). */
  openSpot(rmin, rmax, clear) {
    const c = this.centre(), b = this.G.map.bounds;
    // the first open spot; if there's none, settle for a tighter one closer in
    for (const [lo, cl] of [[rmin, clear], [rmin * 0.7, clear * 0.7], [rmin * 0.5, clear * 0.45]]) {
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2, R = rand(lo, rmax);
        const x = clamp(c.x + Math.cos(a) * R, b.minX + 4, b.maxX - 4), z = clamp(c.z + Math.sin(a) * R, b.minZ + 4, b.maxZ - 4);
        if (Math.hypot(x - c.x, z - c.z) < lo * 0.7) continue;
        if (this.mode.blocked(x, z, cl) || this.G.map.groundAt(x, z, 50) > 0.3) continue;
        return { x, z };
      }
    }
    return null;
  }
  openSpotNear(c, rmin, rmax) {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, R = rand(rmin, rmax);
      const x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R;
      if (!this.mode.blocked(x, z, 0.6)) return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  update(dt) {
    const ob = this.ob;
    if (!ob) return;
    if (this.host && !ob.done) {
      if (ob.k === 'escort') this.escort(ob, dt);
      else this.rescue(ob, dt);
      // the dead keep coming while it lasts
      const m = this.mode;
      if (m.phase === 'wave' && m.toSpawn === 0) {
        this.trickle = (this.trickle || 0) - dt;
        if (this.trickle <= 0) { this.trickle = rand(2.5, 4); m.toSpawn++; m.left++; m.dirty = true; }
      }
    } else if (!this.host && ob.st !== 'done') ob.t = ob.k === 'rescue' ? Math.max(0, ob.t - dt) : ob.t + dt;
    this.draw(dt);
  }

  escort(ob, dt) {
    const r = ob.r, G = this.G;
    if (!r || r.removed || !r.health.alive) { this.finish(false, 'The survivor didn\'t make it'); return; }
    ob.t += dt;
    const p = r.bodyPos('pelvis');
    const toExit = Math.hypot(ob.x - p.x, ob.z - p.z);
    ob.d = Math.round(toExit);
    if (toExit < 2.2) {
      for (const id of this.mode.players()) this.mode.addPts(id, ESCORT_PTS, `Survivor rescued +${ESCORT_PTS}`);
      this.finish(true, 'The survivor made it out');
      // they leave: off into the fog
      r.health.log('Rescued', 'info');
      setTimeout(() => { if (!r.removed) G.ragdolls.remove(r); }, 2500);
      return;
    }
    // follow the nearest player (and head for the flare when someone is close to it)
    this.followT = (this.followT || 0) - dt;
    if (this.followT > 0) return;
    this.followT = 0.4;
    let best = null, bd = 1e9;
    for (const q of this.mode.peoplePos()) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
    const br = r.brain;
    if (!best) { br.target = null; return; }
    const exitNear = Math.hypot(best.x - ob.x, best.z - ob.z) < 6;
    const goal = exitNear ? _v.set(ob.x, 0, ob.z) : _v.set(best.x, 0, best.z);
    const gd = Math.hypot(goal.x - p.x, goal.z - p.z);
    if (!exitNear && gd < ESCORT_FOLLOW) { br.target = null; br.idleTimer = 1; return; }
    const k = exitNear ? 1 : (gd - ESCORT_FOLLOW * 0.8) / gd;
    br.target = new THREE.Vector3(p.x + (goal.x - p.x) * k, 0, p.z + (goal.z - p.z) * k);
    br.home.copy(br.target);
  }

  rescue(ob, dt) {
    ob.t -= dt;
    if (ob.st === 'wait' && ob.t <= 0) { ob.st = 'land'; ob.t = LAND_FOR + FLY_T; this.say('The chopper is landing: everyone to the landing zone!', 'big'); this.mode.dirty = true; }
    else if (ob.st === 'land') {
      const landed = ob.t < LAND_FOR;
      // everyone still standing on the pad for a moment: you're out
      const ps = this.mode.peopleList();
      const on = ps.length && ps.every((q) => Math.hypot(q.pos.x - ob.x, q.pos.z - ob.z) < LZ_R);
      ob.board = landed && on ? ob.board + dt : 0;
      if (ob.board >= BOARD_T) { this.extract(); return; }
      if (ob.t <= 0) { ob.st = 'leave'; ob.t = FLY_T; this.say('The chopper left without you', 'big'); this.mode.dirty = true; }
    } else if (ob.st === 'leave' && ob.t <= 0) this.finish(false, null);
  }

  /** You got out: the game is won. */
  extract() {
    const m = this.mode;
    this.ob.st = 'out'; this.ob.t = FLY_T;
    m.won = true;
    for (const id of m.players()) m.addPts(id, 1000, 'Extracted +1000');
    this.finish(true, null);
    m.setPhase('over'); m.dirty = true;
  }

  finish(ok, text) {
    const ob = this.ob;
    if (!ob || ob.done) return;
    ob.done = true; ob.ok = ok;
    if (ob.st !== 'out' && ob.k === 'rescue') ob.st = 'done';
    if (text) this.say(text, ok ? 'big' : 'info');
    this.mode.dirty = true;
  }

  clear() {
    if (this.ob?.r && !this.ob.r.removed && this.ob.k === 'escort' && this.ob.r.health.alive) this.G.ragdolls.remove(this.ob.r);
    this.ob = null;
    if (this.vis) { for (const o of Object.values(this.vis)) if (o?.root) this.G.scene.remove(o.root); this.vis = null; }
    this.trickle = 0;
  }

  // ---------------------------------------------------------------- the network
  record() {
    const ob = this.ob;
    if (!ob) return null;
    return { k: ob.k, st: ob.st, t: +ob.t.toFixed(1), x: +ob.x.toFixed(2), z: +ob.z.toFixed(2), d: ob.d || 0, done: ob.done ? 1 : 0, ok: ob.ok ? 1 : 0, b: +(ob.board || 0).toFixed(1) };
  }
  apply(o) {
    if (!o) { if (this.ob) this.clear(); return; }
    if (!this.ob || this.ob.k !== o.k || this.ob.x !== o.x) { this.clear(); this.ob = { ...o }; }
    Object.assign(this.ob, { st: o.st, t: o.t, d: o.d, done: !!o.done, ok: !!o.ok, board: o.b });
  }

  // ---------------------------------------------------------------- every game: what you see
  hudLine() {
    const ob = this.ob;
    if (!ob || ob.done) return '';
    if (ob.k === 'escort') return `Escort the survivor to the flare${ob.d ? ` · ${ob.d} m` : ''}`;
    if (ob.st === 'wait') return `Chopper in ${Math.ceil(ob.t)} s`;
    if (ob.st === 'land') return ob.t > LAND_FOR ? 'The chopper is landing' : `Get to the chopper! ${Math.ceil(ob.t)} s${ob.board > 0 ? ' · boarding' : ''}`;
    return '';
  }

  draw(dt) {
    const ob = this.ob, G = this.G;
    if (!ob) return;
    if (!this.vis) {
      this.vis = {};
      if (ob.k === 'escort') this.vis.flare = buildMarker(0xff3020, 2.2);
      else { this.vis.flare = buildMarker(0x30ff60, LZ_R); this.vis.heli = buildChopper(); }
      for (const o of Object.values(this.vis)) G.scene.add(o.root);
      this.vis.flare.root.position.set(ob.x, G.map.groundAt(ob.x, ob.z, 50), ob.z);
    }
    const f = this.vis.flare;
    f.root.visible = !ob.done || ob.st === 'leave';
    f.light.intensity = 2.5 + Math.sin(performance.now() * 0.02) * 0.8 + Math.random() * 0.5;
    this.smokeT = (this.smokeT || 0) - dt;
    if (this.smokeT <= 0 && f.root.visible) {
      this.smokeT = 0.25;
      this.mode.smoke?.puff(f.root.position.clone().setY(0.3), new THREE.Vector3(rand(-0.2, 0.2), rand(1, 1.6), rand(-0.2, 0.2)), { size: 0.4, grow: 2.2, life: 3.5, opacity: 0.3, color: ob.k === 'escort' ? 0xc04030 : 0x50a060 });
    }
    const h = this.vis.heli;
    if (!h) return;
    // the chopper: comes in from far off, settles on the pad, lifts off again
    let y = 60, k = 0, show = true;
    if (ob.st === 'wait') show = false;
    else if (ob.st === 'land') { k = clamp((ob.t - LAND_FOR) / FLY_T); y = 0 + k * k * 60; }
    else if (ob.st === 'leave' || ob.st === 'out' || ob.st === 'done') { k = 1 - clamp(ob.t / FLY_T); y = k * k * 60; show = ob.st === 'leave' || ob.st === 'out'; if (ob.st === 'out' && this.host) { ob.t = Math.max(0, ob.t - dt); } }
    h.root.visible = show;
    if (!show) return;
    h.root.position.set(ob.x + k * 40, G.map.groundAt(ob.x, ob.z, 50) + y, ob.z + k * 60);
    h.root.rotation.y = Math.PI + 0.6;
    h.rotor.rotation.y += dt * 28;
    h.tail.rotation.x += dt * 40;
    h.beacon.intensity = (performance.now() % 1000) < 120 ? 6 : 0;
    h.spot.intensity = 30;
    this.thud = (this.thud || 0) - dt;
    const d = G.player.pos.distanceTo(h.root.position);
    if (this.thud <= 0 && d < 90) { this.thud = 0.11; G.audio.play('thud', clamp(0.5 - d / 180, 0.05, 0.5)); }
  }
}
