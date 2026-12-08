import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from '../core/physics.js';
import { canvasTexture, rand, clamp } from '../core/util.js';
import { GRENADE_DAMPING } from './grenade.js';
import { buildGrenade } from './grenadeModel.js';
import { THROWABLES, flameTexture } from './throwables.js';
import { settings } from '../settings.js';

const FUSE = 3.0;        // s (world time: slow motion stretches it)
const RADIUS = 6.5;      // blast radius (m)
const SHRAPNEL = 48;        // random fragments (plus ones that are aimed at nearby bodies)
const BURN_RADIUS = 2.6;    // fireball heat (m)
// molotov fire: a patch that spreads out where the bottle breaks, and burns for a while
const FIRE = { radius: 2.2, life: 10, grow: 1.1, playerDps: 14, burnFor: 6 };
const FLASH_RANGE = 16;     // a flashbang blinds and stuns up to here (m)

// ---------------------------------------------------------------- textures
export function puffTexture(hot) {
  return canvasTexture(128, 128, (g, w, h) => {
    for (let i = 0; i < (hot ? 7 : 11); i++) {
      const a = Math.random() * Math.PI * 2, d = Math.random() * w * 0.17, r = w * (0.2 + Math.random() * 0.17);
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      if (hot) { grd.addColorStop(0, 'rgba(255,255,240,0.9)'); grd.addColorStop(0.35, 'rgba(255,220,140,0.55)'); grd.addColorStop(1, 'rgba(255,140,40,0)'); }
      else { grd.addColorStop(0, 'rgba(255,255,255,0.5)'); grd.addColorStop(0.55, 'rgba(235,235,235,0.28)'); grd.addColorStop(1, 'rgba(220,220,220,0)'); }
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }
  });
}
function flashTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,250,1)'); grd.addColorStop(0.18, 'rgba(255,240,190,0.85)'); grd.addColorStop(0.5, 'rgba(255,170,70,0.25)'); grd.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}
function ringTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.75, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Thrown grenades and their explosions: the live grenades (physics balls with a fuse), the
 * flying spoons, and every explosion effect (flash, fireball, smoke, dust, sparks, shock ring,
 * scorch marks), blast damage, knockback and shrapnel.
 */
export class Explosives {
  constructor({ scene, physics, ragdolls, gore, map, audio, player, camera }) {
    Object.assign(this, { scene, physics, ragdolls, gore, map, audio, player, camera });
    this.ballistics = null; // set after construction (shrapnel)
    this.live = [];
    this.spoons = [];
    this.fx = [];           // sprites with an update function
    this.smoulder = [];     // burnt body parts giving off smoke for a few seconds
    this.byBody = new Map(); // physics body -> live grenade
    this.raycaster = new THREE.Raycaster();
    this.tex = { fire: puffTexture(true), smoke: puffTexture(false), flash: flashTexture(), ring: ringTexture() };
    this.template = buildGrenade();
    this.template.pinGroup.visible = false;
    this.template.spoon.visible = false;
    this.templates = { frag: this.template };
    this.fires = [];          // molotov fire patches
    this.burning = new Map(); // ragdoll -> { t, acc, flames }
    this.tex.flame = flameTexture();
    // fire light (made up front: adding lights later makes every material recompile)
    this.fireLights = [0, 1].map(() => { const L = new THREE.PointLight(0xff8a30, 0, 14, 1.7); scene.add(L); return L; });
    this.blind = 0; this.blindHold = 0;    // a flashbang in your eyes
    this.whiteout = null;
    this.light = new THREE.PointLight(0xffa64a, 0, 45, 1.6);
    scene.add(this.light);
    this.lightT = 9;
    // sparks / burning fragments
    this.maxSparks = 400;
    this.sparkPos = new Float32Array(this.maxSparks * 3);
    this.sparkCol = new Float32Array(this.maxSparks * 3);
    this.sparks = [];
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
    sg.setDrawRange(0, 0);
    this.sparkPoints = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.07, map: this.tex.flash, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sparkPoints.frustumCulled = false;
    scene.add(this.sparkPoints);
  }

  meshes() { return this.live.flatMap((g) => g.mesh.children.filter((o) => o.isMesh && o.visible)); }

  // ---------------------------------------------------------------- grenades
  /** The model a kind of throwable is drawn with (pin and lever off). */
  templateFor(type) {
    if (this.templates[type]) return this.templates[type];
    const t = THROWABLES[type].build();
    t.pinGroup.visible = false; t.spoon.visible = false;
    if (t.flame) t.flame.visible = true;     // a molotov flies with its rag burning
    return (this.templates[type] = t);
  }

  throwGrenade(pos, vel, spin, owner = 0, type = 'frag') {
    if (!THROWABLES[type]) type = 'frag';
    const spec = THROWABLES[type];
    const tpl = this.templateFor(type);
    const mesh = tpl.root.clone(true);
    mesh.traverse((o) => { o.userData = {}; });
    const body = new CANNON.Body({
      mass: spec.mass, material: this.physics.materials.grenade, linearDamping: GRENADE_DAMPING, angularDamping: 0.35,
      collisionFilterGroup: GROUP.DEBRIS, collisionFilterMask: GROUP.STATIC | GROUP.RAGDOLL | GROUP.DEBRIS,
    });
    body.addShape(new CANNON.Sphere(spec.radius));
    body.reportContacts = true;      // update() reads its contacts (world.contacts) to settle it on the floor
    body.position.set(pos.x, pos.y, pos.z);
    body.velocity.set(vel.x, vel.y, vel.z);
    body.angularVelocity.set(spin.x, spin.y, spin.z);
    this.physics.world.addBody(body);
    const g = { mesh, body, fuse: type === 'frag' ? FUSE : spec.fuse, lastClink: 0, smokeT: 0, owner, type, age: 0, dir: new THREE.Vector3(vel.x, 0, vel.z) };
    if (type === 'molotov') g.flame = mesh.getObjectByName('flame');
    if (type === 'sticky') { g.lamp = mesh.getObjectByName('lamp'); if (g.lamp) g.lamp.material = g.lamp.material.clone(); }
    this.byBody.set(body, g);
    // the ball mesh is what bullets / fists / the grab tool find
    mesh.traverse((o) => { if (o.isMesh) o.userData.grenade = g; });
    body.addEventListener('collide', (e) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const now = performance.now();
      if (g.remote || g.dead) return;
      // a molotov breaks on the first real knock; a sticky bomb sticks to whatever it touches
      if (type === 'molotov' && v > 1.2 && g.age > 0.04) { g.fuse = 0; return; }
      if (type === 'sticky' && !g.stuck && g.age > 0.03) { this.stick(g, e.body, e.contact); return; }
      if (v > 1 && now - g.lastClink > 90) { g.lastClink = now; this.audio.play(v > 3 ? 'clink' : 'thud'); }
    });
    this.scene.add(mesh);
    this.live.push(g);
    return g;
  }

  /**
   * A sticky bomb touched something: it stays there. On a ragdoll it rides along on that body part
   * (the physics body is taken out and the bomb follows the part); on the world it just stops.
   */
  stick(g, other, contact) {
    let part = null;
    if (other && other.mass > 0) {
      for (const r of this.ragdolls.list) {
        for (const [name, p] of Object.entries(r.parts)) if (p.body === other && !p.removed) { part = { r, name }; break; }
        if (part) break;
      }
      if (!part) return;      // a loose gib or a can: it bounces off
    }
    g.stuck = true;
    this.audio.play('stick');
    const b = g.body;
    if (part) {
      const pb = part.r.parts[part.name].body;
      const q = new THREE.Quaternion(pb.quaternion.x, pb.quaternion.y, pb.quaternion.z, pb.quaternion.w);
      const inv = q.clone().invert();
      g.stuckTo = { r: part.r, name: part.name, off: new THREE.Vector3(b.position.x - pb.position.x, b.position.y - pb.position.y, b.position.z - pb.position.z).applyQuaternion(inv), q: new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).premultiply(inv) };
    }
    // no more bouncing: frozen where it is (it follows its body part in update())
    b.type = CANNON.Body.KINEMATIC;
    b.mass = 0; b.updateMassProperties();
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    b.collisionResponse = false;
  }

  /** The spoon flies off when the grenade leaves the hand. */
  spawnSpoon(pos, vel) {
    const m = this.template.spoon.clone(true);
    m.visible = true;
    m.position.copy(pos);
    this.scene.add(m);
    this.spoons.push({ mesh: m, vel: vel.clone(), spin: new THREE.Vector3(rand(-20, 20), rand(-20, 20), rand(-20, 20)), rest: false, age: 0 });
    if (this.spoons.length > 12) { const s = this.spoons.shift(); this.scene.remove(s.mesh); }
    this.audio.play('spoon');
  }

  // ---------------------------------------------------------------- explosion
  detonate(g) {
    if (g.dead) return;
    g.dead = true;
    const p = new THREE.Vector3(g.body.position.x, g.body.position.y, g.body.position.z);
    this.physics.world.removeBody(g.body);
    this.byBody.delete(g.body);
    this.scene.remove(g.mesh);
    this.live = this.live.filter((x) => x !== g);
    if (g.type === 'molotov') this.molotov(p, g.owner, g.dir, { seed: g.seed });
    else if (g.type === 'flash') this.flashbang(p, g.owner);
    else this.explode(p, g.owner);
  }

  // ---------------------------------------------------------------- molotov fire
  /**
   * The bottle breaks: burning fuel splashes out and spreads into a patch of fire (longer in the
   * direction it was flying), which burns anything standing in it and sets bodies alight.
   * ghost: a friend's copy of the host's fire (it only burns you; the host's game does the rest).
   */
  molotov(c, owner = 0, dir = null, { ghost = false, seed = 0, spread = false, gen = 0 } = {}) {
    const ground = this.gore.particles.surfaceHeight(c.x, c.y + 0.1, c.z);
    const at = new THREE.Vector3(c.x, ground, c.z);
    const d = dir && dir.lengthSq() > 1e-4 ? dir.clone().setY(0).normalize() : new THREE.Vector3(0, 0, 1);
    // spread: burning fuel from a barrel, or a grass fire creeping on (no bottle, no glass)
    if (!spread) this.audio.play('bottle');
    const ear = this.camera.position.distanceTo(at);
    this.audio.play('ignite', spread ? Math.max(0.08, Math.min(0.7, 1 - ear / 30)) : 1);
    // the splash: the main pool and a few tongues of fire running on ahead of it
    let s = (seed || 1) * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const side = new THREE.Vector3(-d.z, 0, d.x);
    const spots = [{ p: at.clone(), r: FIRE.radius, delay: 0 }];
    for (let i = 0; i < 4; i++) {
      const fwd = 0.9 + i * 0.75 + rnd() * 0.5, lat = (rnd() - 0.5) * 1.8;
      const p = at.clone().addScaledVector(d, fwd).addScaledVector(side, lat);
      p.y = this.gore.particles.surfaceHeight(p.x, ground + 0.3, p.z);
      spots.push({ p, r: FIRE.radius * (0.65 - i * 0.08), delay: 0.12 + i * 0.12 });
    }
    if (spread) for (const sp of spots) sp.r *= 0.85;
    const fire = { at, spots, age: 0, life: FIRE.life * (spread ? 0.9 : 1), owner, ghost, flames: [], tick: 0, light: null, gen, dir: d.clone() };
    // flames: sprites spread over the patch, each flickering and rising
    for (const sp of spots) {
      const n = sp === spots[0] ? 16 : 7;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * sp.r * 0.85;
        const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.flame, color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
        f.position.set(sp.p.x + Math.cos(a) * rr, sp.p.y, sp.p.z + Math.sin(a) * rr);
        f.userData = { base: f.position.clone(), ph: rnd() * 10, size: 0.5 + rnd() * 0.7, delay: sp.delay + rnd() * 0.25, d: rr / sp.r };
        this.scene.add(f);
        fire.flames.push(f);
      }
    }
    // a burst of fire on impact
    for (let i = 0; i < (spread ? 0 : 10); i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.fire, blending: THREE.AdditiveBlending, color: new THREE.Color(1, 0.7, 0.35), transparent: true, depthWrite: false, opacity: 0.9 }));
      const vel = new THREE.Vector3(rand(-1, 1), rand(0.5, 1.6), rand(-1, 1)).multiplyScalar(rand(1.5, 3.5)).addScaledVector(d, 2);
      sp.position.copy(at).setY(ground + 0.3);
      this.scene.add(sp);
      this.fx.push({ s: sp, life: rand(0.5, 0.9), age: 0, fn: (f, k, dt) => { sp.position.addScaledVector(vel, dt); vel.multiplyScalar(1 - dt * 3); sp.scale.setScalar(0.8 + k * 1.8); sp.material.opacity = 0.85 * (1 - k); } });
    }
    // glass
    for (let i = 0; i < (spread ? 0 : 40) && this.sparks.length < this.maxSparks; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(2, 6));
      this.sparks.push({ p: at.clone().setY(ground + 0.1), v, life: rand(0.3, 0.8), age: 0, floor: ground + 0.01 });
    }
    const free = this.fireLights.find((L) => !this.fires.some((f) => f.light === L)) || this.fireLights[0];
    fire.light = free;
    free.position.copy(at).setY(ground + 0.8).addScaledVector(d, 1);
    this.fires.push(fire);
    if (!ghost) this.ragdolls.alert(at, 20, 0.4, 'blast');
    // scorched ground under it
    for (const sp of spots) this.gore.decals.addScorch(new THREE.Vector3(sp.p.x, sp.p.y, sp.p.z), UP, sp.r * 0.9, 0.7);
    this.onFire?.(at, d, seed, owner);
    return fire;
  }

  /** Is (x, y, z) inside a fire patch right now? Returns how deep (0 = no, 1 = in the middle). */
  inFire(fire, x, y, z) {
    const grow = Math.min(1, fire.age / FIRE.grow);
    const fade = fire.age > fire.life - 1.5 ? (fire.life - fire.age) / 1.5 : 1;
    let best = 0;
    for (const sp of fire.spots) {
      if (fire.age < sp.delay) continue;
      if (y < sp.p.y - 0.4 || y > sp.p.y + 1.6) continue;
      const r = sp.r * grow * Math.max(0.3, fade);
      const d = Math.hypot(x - sp.p.x, z - sp.p.z);
      if (d < r) best = Math.max(best, 1 - (d / r) * 0.6);
    }
    return best;
  }

  /** A body catches fire (or keeps burning a while longer). ghost: just the flames (a friend's copy). */
  setOnFire(r, t = FIRE.burnFor, ghost = false, owner = 0) {
    if (!r || r.removed) return;
    let b = this.burning.get(r);
    if (!b) {
      b = { t: 0, acc: 0, flames: [], ghost, owner };
      for (let i = 0; i < 5; i++) {
        const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.flame, color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
        f.userData.part = ['chest', 'abdomen', 'head', 'thighL', 'upperArmR'][i];
        f.userData.ph = Math.random() * 10;
        this.scene.add(f);
        b.flames.push(f);
      }
      this.burning.set(r, b);
      if (!ghost) this.onIgnite?.(r, t);
    } else if (!ghost && b.t < t - 1) this.onIgnite?.(r, t);
    b.t = Math.max(b.t, t);
    b.owner = owner || b.owner;
    if (!ghost) b.ghost = false;
  }

  updateFire(dt) {
    const P = this.player;
    for (const fire of this.fires) {
      fire.age += dt;
      const grow = Math.min(1, fire.age / FIRE.grow);
      const fade = fire.age > fire.life - 1.5 ? Math.max(0, (fire.life - fire.age) / 1.5) : 1;
      const t = fire.age;
      for (const f of fire.flames) {
        const u = f.userData;
        if (t < u.delay) continue;
        const on = Math.min(1, (t - u.delay) * 4) * fade * (u.d <= grow + 0.05 ? 1 : 0);
        const flick = 0.75 + 0.25 * Math.sin(t * 13 + u.ph) * Math.sin(t * 7.3 + u.ph * 2);
        const h = u.size * flick * (1 - u.d * 0.35);
        f.scale.set(h * 0.65, h, 1);
        f.position.set(u.base.x + Math.sin(t * 2 + u.ph) * 0.04, u.base.y + h * 0.42, u.base.z);
        f.material.opacity = 0.9 * on;
      }
      if (fire.light) fire.light.intensity = 9 * fade * Math.min(1, t * 3) * (0.8 + 0.2 * Math.sin(t * 17) * Math.sin(t * 5.3));
      // smoke
      fire.smokeT = (fire.smokeT || 0) - dt;
      if (fire.smokeT <= 0 && fade > 0.2) { fire.smokeT = 0.18; const sp = fire.spots[Math.floor(Math.random() * fire.spots.length)]; this.wisp(sp.p.clone().add(new THREE.Vector3(rand(-0.6, 0.6), 0.9, rand(-0.6, 0.6))), 0.3); }
      // it burns you (every game burns its own player)
      if (fade > 0 && this.inFire(fire, P.pos.x, P.pos.y, P.pos.z) > 0) this.fireHurt = (this.fireHurt || 0) + dt * fade;
      // and the bodies standing in it (the host's game)
      fire.tick -= dt;
      if (!fire.ghost && fire.tick <= 0 && fade > 0.1) {
        fire.tick = 0.25;
        for (const r of this.ragdolls.list) {
          if (r.removed || r.hidden) continue;
          for (const n of ['footL', 'footR', 'shinL', 'shinR', 'pelvis', 'chest']) {
            const p = r.parts[n];
            if (!p || p.removed) continue;
            const q = p.body.position;
            if (this.inFire(fire, q.x, q.y, q.z) > 0) { this.setOnFire(r, FIRE.burnFor, false, fire.owner); break; }
          }
        }
      }
    }
    // the burns come in small bites (not a hurt sound every frame)
    if (this.fireHurt >= 0.33) { P.hurt?.(FIRE.playerDps * this.fireHurt, { kind: 'fire' }); this.fireHurt = 0; }
    for (const fire of this.fires) {
      if (fire.age < fire.life) continue;
      for (const f of fire.flames) { this.scene.remove(f); f.material.dispose(); }
      if (fire.light) fire.light.intensity = 0;
      fire.dead = true;
    }
    this.fires = this.fires.filter((f) => !f.dead);
    // burning bodies: flames on them, smoke, and the burns (the host's game)
    for (const [r, b] of this.burning) {
      b.t -= dt;
      const gone = r.removed || b.t <= 0;
      for (const f of b.flames) {
        const part = r.parts[f.userData.part];
        if (gone || !part || part.removed) { f.visible = false; continue; }
        f.visible = true;
        const k = Math.min(1, b.t / 1.2);
        const s = (0.45 + 0.2 * Math.sin(this.fxTime * 11 + f.userData.ph)) * k;
        f.scale.set(s * 0.7, s, 1);
        f.position.copy(part.group.position).add(_v.set(Math.sin(this.fxTime * 3 + f.userData.ph) * 0.04, s * 0.35, 0));
      }
      if (gone) {
        if (r.health) r.health.burningT = 0;
        for (const f of b.flames) { this.scene.remove(f); f.material.dispose(); }
        this.burning.delete(r);
        continue;
      }
      b.acc += dt;
      if (b.acc < 0.3) continue;
      b.acc = 0;
      const chest = r.parts.chest;
      if (chest && !chest.removed) this.wisp(chest.group.position, 0.3);
      if (b.ghost || !r.health) continue;
      // skin burns where the flames are, and the fire eats into the body (a zombie burns down in the end)
      const names = ['chest', 'abdomen', 'pelvis', 'thighL', 'thighR', 'upperArmL', 'upperArmR', 'head'];
      const n = names[Math.floor(Math.random() * names.length)];
      const part = r.parts[n];
      if (!part || part.removed) continue;
      r.lastBy = b.owner ?? 0;
      const h = r.health;
      h.burningT = b.t;
      h.burn(n, 0.09);
      if (Math.random() < 0.4) this.gore.addBruise(r, n, part.group.position.clone(), 0.5, { burn: true });
      if (h.undead) {
        for (const t of ['chest', 'abdomen', 'pelvis']) {
          const P2 = h.parts[t];
          if (!P2) continue;
          const dmg = 12;
          if (P2.tissue > 0) P2.tissue = Math.max(0, P2.tissue - dmg); else P2.overkill = (P2.overkill || 0) + dmg;
        }
      }
      // it spreads to the ones crowding round it
      const cp = chest?.body.position;
      if (cp) {
        for (const o of this.ragdolls.list) {
          if (o === r || o.removed || this.burning.has(o)) continue;
          const oc = o.parts.chest?.body.position;
          if (oc && Math.hypot(oc.x - cp.x, oc.z - cp.z) < 0.75 && Math.random() < 0.35) this.setOnFire(o, FIRE.burnFor * 0.8, false, b.owner);
        }
      }
    }
  }

  // ---------------------------------------------------------------- flashbang
  /**
   * A blinding flash and a bang. Whoever has it in view goes white for a few seconds (worse the
   * closer it is and the more you were looking at it); zombies and ragdolls that saw it are stunned.
   * ghost: a friend's copy (only the flash and what it does to you).
   */
  flashbang(c, owner = 0, { ghost = false } = {}) {
    const T = this.tex;
    const dist = this.camera.position.distanceTo(c);
    this.audio.play('flashbang', Math.max(0.3, 1.2 - dist / 40));
    this.player.addShake?.(Math.max(0, 1 - dist / 25) * 0.6);
    this.light.position.copy(c).add(new THREE.Vector3(0, 0.3, 0));
    this.lightT = 0; this.lightFlash = true;
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flash, blending: THREE.AdditiveBlending, color: new THREE.Color(1, 1, 1), transparent: true, depthWrite: false }));
    fl.position.copy(c);
    this.scene.add(fl);
    this.fx.push({ s: fl, life: 0.25, age: 0, fn: (f, k) => { fl.scale.setScalar(5 + k * 4); fl.material.opacity = 1 - k; } });
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.smoke, color: new THREE.Color(0.75, 0.75, 0.75), transparent: true, depthWrite: false, opacity: 0 }));
      const vel = new THREE.Vector3(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).multiplyScalar(rand(0.6, 1.6));
      s.position.copy(c);
      this.scene.add(s);
      this.fx.push({ s, life: rand(2, 3.5), age: 0, fn: (f, k, dt) => { s.position.addScaledVector(vel, dt); vel.multiplyScalar(1 - dt * 1.5); s.scale.setScalar(0.5 + k * 1.8); s.material.opacity = 0.35 * (1 - k); } });
    }
    // you: how much of it you took in (distance, where you were looking, anything in between)
    const eye = this.camera.getWorldPosition(new THREE.Vector3());
    const to = c.clone().sub(eye), d = to.length();
    if (d < FLASH_RANGE) {
      const look = this.camera.getWorldDirection(new THREE.Vector3()).dot(to.normalize());
      this.raycaster.set(eye, to); this.raycaster.far = d;
      const cover = this.raycaster.intersectObjects(this.map.solidMeshes, false).some((hh) => hh.distance < d - 0.2);
      this.raycaster.far = Infinity;
      const k = cover ? 0 : Math.pow(1 - d / FLASH_RANGE, 0.8) * (0.3 + 0.7 * Math.max(0, look));
      if (k > 0.05) {
        this.blind = Math.max(this.blind, Math.min(1, k * 1.6));
        this.blindHold = Math.max(this.blindHold, k * 3);
        this.audio.play('ring', Math.min(1, k * 1.5));
      }
    }
    if (ghost) return;
    this.ragdolls.alert(c, 30, 0.5, 'blast');
    // bodies that saw it: zombies stand there blinded, people drop
    for (const r of this.ragdolls.list) {
      if (r.removed || r.hidden || !r.health?.alive) continue;
      const hp = r.parts.head?.body.position;
      if (!hp) continue;
      const hd = _v.set(hp.x, hp.y, hp.z).distanceTo(c);
      if (hd > FLASH_RANGE * 0.8) continue;
      this.raycaster.set(c, _d.copy(_v).sub(c).normalize()); this.raycaster.far = hd;
      const cover = this.raycaster.intersectObjects(this.map.solidMeshes, false).some((hh) => hh.distance < hd - 0.2);
      this.raycaster.far = Infinity;
      if (cover) continue;
      const k = 1 - hd / (FLASH_RANGE * 0.8);
      r.lastBy = owner;
      if (r.brain?.zombie) r.brain.stun = Math.max(r.brain.stun || 0, 2 + 4.5 * k);
      else if (k > 0.35) r.brain?.fall?.();
      if (hd < 2) r.health.blast?.('chest', 0.08, { dismember: false });
    }
    this.onFlash?.(c, owner);
  }

  /** A white screen that fades as your eyes recover. */
  updateBlind(dt) {
    if (this.blind <= 0 && !this.whiteout) return;
    if (!this.whiteout) {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;background:#fff;pointer-events:none;z-index:40;opacity:0;';
      document.body.appendChild(el);
      this.whiteout = el;
    }
    if (this.blindHold > 0) this.blindHold -= dt;
    else this.blind = Math.max(0, this.blind - dt * 0.35);
    this.whiteout.style.opacity = String(Math.min(1, this.blind * 1.05));
  }

  explode(c, owner = 0) {
    this.explodeVisual(c, false);
    this.blast(c, owner);
    this.map.onBlast?.(c);   // windows nearby shatter
    this.ragdolls.alert(c, 45, 0.7, 'blast');
    // shrapnel: the casing breaks into hundreds of fragments. Fire a spread of random ones, plus
    // the share of the cloud that would land on each nearby body part (more the closer it is).
    if (this.ballistics) {
      const frag = (d) => this.ballistics.fire(c.clone().addScaledVector(d, 0.05), d, null,
        { energy: rand(0.4, 0.72), impulse: 3.2, size: 0.4, glowSize: 0.03, speed: rand(260, 420), range: 40, life: 0.45, fragment: true, owner });
      for (let i = 0; i < SHRAPNEL; i++) frag(new THREE.Vector3(rand(-1, 1), rand(-0.45, 0.9), rand(-1, 1)).normalize());
      for (const r of this.ragdolls.list) {
        for (const part of Object.values(r.parts)) {
          if (part.removed) continue;
          const b = part.body;
          const d = _v.set(b.position.x, b.position.y, b.position.z).distanceTo(c);
          if (d > 10) continue;
          const sz = part.def.shape === 'sphere' ? 1 : part.def.size[0] * part.def.size[1] * 22;
          const expected = Math.min(5, 1.6 * sz / Math.max(0.25, d * d));
          const n = Math.floor(expected + Math.random());
          for (let i = 0; i < n; i++) {
            const t = new THREE.Vector3(b.position.x + rand(-0.05, 0.05), b.position.y + rand(-0.08, 0.08), b.position.z + rand(-0.05, 0.05));
            frag(t.sub(c).normalize());
          }
        }
      }
    }
  }

  /**
   * What an explosion looks, sounds and feels like where you stand (bang, fireball, scorch marks,
   * camera shake, getting hurt and shoved), without the damage to ragdolls. In multiplayer a
   * friend's game shows the host's explosions with this; fragments = random shrapnel tracers.
   */
  explodeVisual(c, fragments = false) {
    const dist = this.camera.position.distanceTo(c);
    this.audio.boom(dist);
    this.effects(c);
    this.scorch(c);
    if (fragments && this.ballistics) {
      for (let i = 0; i < SHRAPNEL; i++) {
        const d = new THREE.Vector3(rand(-1, 1), rand(-0.45, 0.9), rand(-1, 1)).normalize();
        this.ballistics.fire(c.clone().addScaledVector(d, 0.05), d, null,
          { energy: 0, impulse: 0, size: 0.4, glowSize: 0.03, speed: rand(260, 420), range: 40, life: 0.45, fragment: true, replay: true, ghost: true });
      }
    }
    // camera shake + a shove if you're close
    const k = clamp(1 - dist / 40);
    this.player.addShake?.(k * k * 2 + 0.1);
    // shrapnel and the blast hurt you too (a floor or wall in between soaks most of it)
    if (dist < 7.5) {
      const eye = this.camera.position;
      this.raycaster.set(c, _d.copy(eye).sub(c).normalize()); this.raycaster.far = dist;
      const cover = this.raycaster.intersectObjects(this.map.solidMeshes, false).some((hh) => hh.distance < dist - 0.3 && hh.distance > 0.05);
      this.raycaster.far = Infinity;
      this.player.hurt?.(Math.pow(1 - dist / 7.5, 1.5) * 140 * (cover ? 0.15 : 1), { kind: 'blast' });
    }
    if (dist < 4.5) {
      _d.copy(this.player.pos).sub(c).setY(0).normalize();
      const push = (4.5 - dist) * 2.2;
      this.player.vel.x += _d.x * push; this.player.vel.z += _d.z * push;
      this.player.vel.y = Math.max(this.player.vel.y, push * 0.5);
    }
  }

  /** Flash, fireball, black smoke, dust ring, sparks and a shock ring on the ground. */
  effects(c) {
    const T = this.tex;
    const ground = this.gore.particles.surfaceHeight(c.x, c.y + 0.05, c.z);
    const low = c.y - ground < 1.2;
    this.light.position.copy(c).add(new THREE.Vector3(0, 0.4, 0));
    this.lightT = 0;

    const sprite = (map, blending, color, opacity) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, blending, color, transparent: true, depthWrite: false, opacity }));
      s.material.rotation = Math.random() * Math.PI * 2;
      this.scene.add(s);
      return s;
    };
    const add = (s, life, fn) => this.fx.push({ s, life, age: 0, fn });

    // white-hot flash
    const fl = sprite(T.flash, THREE.AdditiveBlending, new THREE.Color(1, 0.95, 0.85), 1);
    fl.position.copy(c);
    add(fl, 0.12, (f, k) => { fl.scale.setScalar(3.6 + k * 2.6); fl.material.opacity = 0.85 * (1 - k); });
    // white-hot core: a few small, very fast puffs in the first instant
    for (let i = 0; i < 6; i++) {
      const s = sprite(T.fire, THREE.AdditiveBlending, new THREE.Color(1, 0.95, 0.8), 1);
      const d = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize();
      const life = rand(0.12, 0.2);
      s.position.copy(c);
      add(s, life, (f, k, dt) => { s.position.addScaledVector(d, dt * 9 * (1 - k)); s.scale.setScalar(0.8 + k * 2.4); s.material.opacity = 0.9 * (1 - k); });
    }
    // fireball: several hot puffs that swell, rise and cool from yellow to dark red
    for (let i = 0; i < 20; i++) {
      const s = sprite(T.fire, THREE.AdditiveBlending, new THREE.Color(1, 0.8, 0.45), 0.9);
      const off = new THREE.Vector3(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.1, 0.8));
      const vel = off.clone().multiplyScalar(rand(4, 8)).add(new THREE.Vector3(0, rand(0.8, 2.2), 0));
      const size = rand(1.6, 3.0), life = rand(0.4, 0.75);
      s.position.copy(c).add(off);
      add(s, life, (f, k, dt) => {
        s.position.addScaledVector(vel, dt); vel.multiplyScalar(1 - dt * 6);
        s.scale.setScalar(size * (0.35 + 0.65 * Math.sqrt(k)) * 1.3);
        const col = s.material.color;
        col.setRGB(1, lerp(0.85, 0.3, k), lerp(0.5, 0.06, k));
        s.material.opacity = 0.75 * (1 - k) * (1 - k * 0.4);
      });
    }
    // black smoke: billows up and spreads, lingers for a few seconds
    // (TNT / Comp B leaves a dark grey-black cloud, mixed with brown dust when it goes off low)
    for (let i = 0; i < 30; i++) {
      const dusty = low && i % 3 === 0;
      const shade = dusty ? rand(0.22, 0.34) : rand(0.07, 0.2);
      const s = sprite(T.smoke, THREE.NormalBlending, dusty ? new THREE.Color(shade, shade * 0.9, shade * 0.78) : new THREE.Color(shade, shade * 0.97, shade * 0.94), 0);
      const dir = new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize();
      const vel = dir.clone().multiplyScalar(rand(2, 6)).add(new THREE.Vector3(0, rand(0.8, 2.2), 0));
      const size = rand(2.2, 4.2), life = rand(5, 9), delay = rand(0.03, 0.18);
      s.position.copy(c).addScaledVector(dir, 0.2);
      s.userData.spin = rand(-0.4, 0.4);
      add(s, life, (f, k, dt) => {
        if (f.age < delay) return;
        s.position.addScaledVector(vel, dt); vel.multiplyScalar(1 - dt * 2.2); vel.y += dt * 0.15;
        s.position.y = Math.max(ground + size * 0.25, s.position.y);
        s.material.rotation += s.userData.spin * dt;
        s.scale.setScalar(size * (0.45 + 1.2 * Math.sqrt(k)));
        s.material.opacity = Math.min(1, (f.age - delay) * 8) * 0.85 * (1 - k) * (1 - k);
      });
    }
    // the hot cloud keeps rising: a column of smoke that climbs for a few seconds
    for (let i = 0; i < 8; i++) {
      const shade = rand(0.1, 0.2);
      const s = sprite(T.smoke, THREE.NormalBlending, new THREE.Color(shade, shade * 0.97, shade * 0.94), 0);
      const vel = new THREE.Vector3(rand(-0.4, 0.4), rand(2.2, 4.2), rand(-0.4, 0.4));
      const size = rand(2, 3.4), life = rand(6, 9.5), delay = rand(0.1, 0.45);
      s.position.copy(c).add(new THREE.Vector3(rand(-0.3, 0.3), 0.3, rand(-0.3, 0.3)));
      s.userData.spin = rand(-0.3, 0.3);
      add(s, life, (f, k, dt) => {
        if (f.age < delay) return;
        s.position.addScaledVector(vel, dt); vel.multiplyScalar(1 - dt * 0.45);
        s.material.rotation += s.userData.spin * dt;
        s.scale.setScalar(size * (0.5 + 1.5 * Math.sqrt(k)));
        s.material.opacity = Math.min(1, (f.age - delay) * 5) * 0.6 * (1 - k) * (1 - k);
      });
    }
    // ground dust thrown out in a ring
    if (low) {
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + rand(-0.2, 0.2);
        const s = sprite(T.smoke, THREE.NormalBlending, new THREE.Color(0.44, 0.41, 0.36), 0);
        const vel = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(rand(7, 13));
        s.position.set(c.x, ground + 0.3, c.z);
        const size = rand(1.4, 2.6), life = rand(2.2, 3.6);
        add(s, life, (f, k, dt) => {
          s.position.addScaledVector(vel, dt); vel.multiplyScalar(1 - dt * 3.5); s.position.y += dt * 0.25;
          s.scale.setScalar(size * (0.5 + 1.4 * k));
          s.material.opacity = Math.min(1, f.age * 10) * 0.5 * (1 - k);
        });
      }
      // shock ring flat on the ground
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: T.ring, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe2b8 }));
      ring.position.set(c.x, ground + 0.03, c.z);
      this.scene.add(ring);
      add(ring, 0.38, (f, k) => { ring.scale.setScalar(0.5 + k * 17); ring.material.opacity = (1 - k) * 0.6; });
    }
    // sparks / burning bits
    for (let i = 0; i < 150 && this.sparks.length < this.maxSparks; i++) {
      const d = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1.2), rand(-1, 1)).normalize();
      this.sparks.push({ p: c.clone(), v: d.multiplyScalar(rand(6, 24)), life: rand(0.3, 1.5), age: 0, floor: ground + 0.01 });
    }
    this.gore.dust(c.clone().setY(ground + 0.02), UP, 70);
  }

  /** Black residue on the floor under the blast and on any wall or block face close by. */
  scorch(c) {
    const ground = this.gore.particles.surfaceHeight(c.x, c.y + 0.05, c.z);
    const h = c.y - ground;
    if (h < 1.8) this.gore.decals.addScorch(new THREE.Vector3(c.x, ground, c.z), UP, (1.6 + Math.random() * 0.4) * (1 - h / 2.6), 1 - h / 2);
    for (const col of [...this.map.near(c.x - 2.5, c.y - 2.5, c.z - 2.5, c.x + 2.5, c.y + 2.5, c.z + 2.5)]) {
      if (col.off) continue;
      const q = _v.set(clamp(c.x, col.min.x, col.max.x), clamp(c.y, col.min.y, col.max.y), clamp(c.z, col.min.z, col.max.z));
      const d = q.distanceTo(c);
      if (d < 1e-4 || d > 2.4) continue;
      // which face is it: the axis where the centre is furthest outside the box
      const out = [c.x < col.min.x ? col.min.x - c.x : c.x > col.max.x ? c.x - col.max.x : 0,
        c.y < col.min.y ? col.min.y - c.y : c.y > col.max.y ? c.y - col.max.y : 0,
        c.z < col.min.z ? col.min.z - c.z : c.z > col.max.z ? c.z - col.max.z : 0];
      const ax = out.indexOf(Math.max(...out));
      if (ax === 1 && c.y > col.max.y && h < 1.8 && ground >= col.max.y - 0.01) continue; // already the floor scorch
      const n = new THREE.Vector3();
      n.setComponent(ax, (ax === 0 ? c.x : ax === 1 ? c.y : c.z) < col.min.getComponent(ax) ? -1 : 1);
      const k = 1 - d / 2.4;
      const pt = q.clone();
      // on a side face, centre the mark a little above a blast at floor level
      if (ax !== 1) pt.y = clamp(Math.max(pt.y, c.y + 0.3), col.min.y, col.max.y - 0.1);
      // don't let it hang far past the edges of the face (the bottom edge meets the floor, so that one is fine)
      let edge = Infinity;
      for (let a = 0; a < 3; a++) {
        if (a === ax) continue;
        const lo = pt.getComponent(a) - col.min.getComponent(a), hi = col.max.getComponent(a) - pt.getComponent(a);
        edge = Math.min(edge, hi, a === 1 && col.min.y <= ground + 0.01 ? Infinity : lo);
      }
      const radius = Math.min(0.5 + 1.0 * k, edge + 0.22);
      if (radius > 0.15) this.gore.decals.addScorch(pt, n, radius, k);
    }
  }

  /** Damage, bruises, soot and knockback on every ragdoll part in range; pushes gibs and grenades. */
  blast(c, owner = 0) {
    this.onBlast?.(c, owner);      // VS Undead: the boss
    const dismember = settings.get('dismemberment');
    for (const r of [...this.ragdolls.list]) {
      const todo = [];
      let any = false;
      for (const [name, part] of Object.entries(r.parts)) {
        if (part.removed) continue;
        const b = part.body;
        _v.set(b.position.x, b.position.y, b.position.z);
        const d = _v.distanceTo(c);
        if (d > RADIUS) continue;
        // walls and blocks shield from the blast
        _d.copy(_v).sub(c).normalize();
        this.raycaster.set(c, _d); this.raycaster.far = d;
        const blocked = this.raycaster.intersectObjects(this.map.solidMeshes, false).some((hh) => hh.distance < d - 0.12 && hh.distance > 0.05);
        let k = Math.pow(1 - d / RADIUS, 2) * (blocked ? 0.2 : 1);
        if (d < 0.6) k = Math.max(k, 1 - d * 0.15);
        if (k < 0.01) continue;
        any = true;
        r.lastBy = owner;
        // armour soaks up part of the blast (and keeps the fireball off the skin)
        const covered = (r.armor?.vest && !r.armor.vest.broken && (name === 'chest' || name === 'abdomen')) || (r.armor?.helmet && !r.armor.helmet.dropped && name === 'head');
        // knockback: a velocity kick away from the blast (light limbs and the heavy torso both fly)
        const dir = _d.clone().addScaledVector(UP, 0.35).normalize();
        const dv = Math.min(24, 30 * k);
        b.velocity.x += dir.x * dv; b.velocity.y += dir.y * dv; b.velocity.z += dir.z * dv;
        b.angularVelocity.x += rand(-1, 1) * 18 * k; b.angularVelocity.y += rand(-1, 1) * 18 * k; b.angularVelocity.z += rand(-1, 1) * 18 * k;
        const res = r.health.blast(name, covered ? k * 0.7 : k, { dismember });
        const face = _v.clone().addScaledVector(_d, -0.08);
        this.gore.addBruise(r, name, face, Math.min(1, k * 1.6));
        if (k > 0.22) this.gore.addBruise(r, name, face, k, { soot: true });
        // heat from the fireball: burns on the side facing it, and the part smoulders for a bit
        const heat = blocked ? 0 : Math.pow(clamp(1 - d / BURN_RADIUS), 1.2) * (covered ? 0.35 : 1);
        if (heat > 0.03) {
          r.health.burn(name, heat);
          if (heat > 0.12) this.gore.addBruise(r, name, face.clone().add(new THREE.Vector3(rand(-0.03, 0.03), rand(-0.03, 0.03), rand(-0.03, 0.03))), Math.min(1, heat * 1.3), { burn: true });
          if (heat > 0.3) this.smoulder.push({ r, name, t: 1.5 + heat * 4, acc: 0 });
        }
        if (res.fractured && k > 0.3) this.gore.impactBlood(_v.clone(), 6 + k * 10);
        todo.push({ name, res, dir });
      }
      if (!any) continue;
      r.brain.fall();
      // body parts that are blown off or apart
      let blown = 0;
      for (const { name, res, dir } of todo) {
        const part = r.parts[name];
        if (!part || part.removed) continue;
        if (res.explode && blown < 6) { blown++; this.gore.explodePart(r, name, dir); }
        else if (res.sever && r.sever(name).length) { this.gore.onSever(r, name); part.body.velocity.y += 3; }
      }
    }
    for (const gib of this.gore.gibs) {
      const b = gib.body; _v.set(b.position.x, b.position.y, b.position.z);
      const d = _v.distanceTo(c); if (d > RADIUS) continue;
      _d.copy(_v).sub(c).normalize().addScaledVector(UP, 0.4);
      const dv = 28 * (1 - d / RADIUS) ** 2;
      b.velocity.x += _d.x * dv; b.velocity.y += _d.y * dv; b.velocity.z += _d.z * dv;
    }
    for (const g of [...this.live]) {
      const b = g.body; _v.set(b.position.x, b.position.y, b.position.z);
      const d = _v.distanceTo(c); if (d > RADIUS) continue;
      _d.copy(_v).sub(c).normalize().addScaledVector(UP, 0.4);
      const dv = 14 * (1 - d / RADIUS) ** 2;
      b.velocity.x += _d.x * dv; b.velocity.y += _d.y * dv; b.velocity.z += _d.z * dv;
    }
  }

  // ---------------------------------------------------------------- update
  /** dt = world (time-scaled) seconds. */
  update(dt) {
    // A grenade isn't a smooth ball (lever, fuse head, rough casing) and the floor is rough
    // concrete: once it's resting on something it stops rolling within a short distance
    // instead of sliding away like a marble.
    if (this.live.length) {
      const grounded = new Set();
      for (const c of this.physics.world.contacts) {
        // ni points from bi to bj: the surface pushes the grenade along -ni (if it's bi) or +ni
        const g = this.byBody.get(c.bi) || this.byBody.get(c.bj);
        if (!g) continue;
        const upY = this.byBody.get(c.bi) === g ? -c.ni.y : c.ni.y;
        if (upY > 0.55) grounded.add(g);
      }
      for (const g of grounded) {
        const b = g.body, v = b.velocity, w = b.angularVelocity;
        const k = Math.exp(-5.5 * dt), kw = Math.exp(-7 * dt);
        v.x *= k; v.z *= k;
        w.x *= kw; w.y *= kw; w.z *= kw;
        if (Math.hypot(v.x, v.z) < 0.12 && Math.abs(v.y) < 0.3) { v.x = v.z = 0; w.set(0, 0, 0); }
      }
    }
    this.fxTime = (this.fxTime || 0) + dt;
    for (const g of [...this.live]) {
      g.age += dt;
      // a sticky bomb on a body part rides along with it
      const st = g.stuckTo;
      if (st) {
        const p = st.r.parts[st.name];
        if (st.r.removed || !p || p.removed) { g.stuckTo = null; g.body.type = CANNON.Body.DYNAMIC; g.body.mass = THROWABLES.sticky.mass; g.body.updateMassProperties(); g.body.collisionResponse = true; }
        else {
          const pb = p.body, q = _q.set(pb.quaternion.x, pb.quaternion.y, pb.quaternion.z, pb.quaternion.w);
          const w = _v.copy(st.off).applyQuaternion(q);
          g.body.position.set(pb.position.x + w.x, pb.position.y + w.y, pb.position.z + w.z);
          const gq = q.clone().multiply(st.q);
          g.body.quaternion.set(gq.x, gq.y, gq.z, gq.w);
        }
      }
      if (!g.stuck && g.body.velocity.lengthSquared() > 1) g.dir.set(g.body.velocity.x, 0, g.body.velocity.z);
      g.mesh.position.set(g.body.position.x, g.body.position.y, g.body.position.z);
      g.mesh.quaternion.set(g.body.quaternion.x, g.body.quaternion.y, g.body.quaternion.z, g.body.quaternion.w);
      if (!g.remote) g.fuse -= dt;     // a friend's copy of the host's grenade goes off when the host's does
      if (g.type === 'molotov') {
        // the rag burns in flight
        if (g.flame) { const f = 0.8 + Math.random() * 0.4; g.flame.scale.set(0.05 * f, 0.085 * f, 1); }
      } else if (g.type === 'sticky') {
        // a red light blinking faster and faster, with a beep
        const left = Math.max(0, g.remote ? THROWABLES.sticky.fuse - g.age : g.fuse), rate = left < 1 ? 8 : left < 2 ? 4 : 2;
        const on = Math.sin(g.age * rate * Math.PI * 2) > 0.3;
        if (g.lamp) g.lamp.material.emissiveIntensity = on ? 4 : 0;
        if (on && !g.wasOn) this.audio.play('beep', Math.max(0.15, 1 - this.camera.position.distanceTo(g.mesh.position) / 25));
        g.wasOn = on;
      } else {
        // thin smoke wisp from the burning fuse
        g.smokeT -= dt;
        if (g.smokeT <= 0) { g.smokeT = 0.07; this.wisp(g.mesh.position); }
      }
      if (g.fuse <= 0) this.detonate(g);
    }
    this.updateFire(dt);
    this.updateBlind(dt);
    for (const s of this.spoons) {
      if (s.rest) continue;
      s.age += dt;
      s.vel.y -= 9.81 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt; s.mesh.rotation.y += s.spin.y * dt; s.mesh.rotation.z += s.spin.z * dt;
      const floor = this.gore.particles.surfaceHeight(s.mesh.position.x, s.mesh.position.y, s.mesh.position.z) + 0.004;
      if (s.mesh.position.y < floor) {
        s.mesh.position.y = floor;
        if (Math.abs(s.vel.y) > 0.8) { s.vel.y *= -0.3; s.vel.x *= 0.5; s.vel.z *= 0.5; s.spin.multiplyScalar(0.4); this.audio.play('casing'); }
        else { s.rest = true; s.mesh.rotation.set(0, Math.random() * 6.28, Math.PI / 2); }
      }
    }
    for (const sm of this.smoulder) {
      sm.t -= dt; sm.acc += dt;
      const part = sm.r.parts[sm.name];
      if (sm.r.removed || !part || part.removed) { sm.t = 0; continue; }
      if (sm.acc > 0.12) { sm.acc = 0; this.wisp(part.group.position, 0.45); }
    }
    this.smoulder = this.smoulder.filter((sm) => sm.t > 0);
    for (const f of this.fx) {
      f.age += dt;
      const k = Math.min(1, f.age / f.life);
      f.fn(f, k, dt);
      if (f.age >= f.life) { this.scene.remove(f.s); f.s.material.dispose(); f.dead = true; }
    }
    this.fx = this.fx.filter((f) => !f.dead);
    // flash light
    this.lightT += dt;
    this.light.intensity = this.lightT < 0.35 ? 300 * Math.pow(1 - this.lightT / 0.35, 2.2) * (this.lightFlash ? 2.5 : 1) : 0;
    if (this.lightT >= 0.35) this.lightFlash = false;
    this.light.color.setHex(this.lightFlash ? 0xf4f6ff : 0xffa64a);
    // sparks
    let n = 0;
    for (const s of this.sparks) {
      s.age += dt;
      if (s.age >= s.life) continue;
      s.v.y -= 9.81 * dt; s.v.multiplyScalar(1 - dt * 1.5);
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < s.floor) { s.p.y = s.floor; s.v.y *= -0.3; s.v.x *= 0.6; s.v.z *= 0.6; }
      const k = 1 - s.age / s.life;
      this.sparkPos[n * 3] = s.p.x; this.sparkPos[n * 3 + 1] = s.p.y; this.sparkPos[n * 3 + 2] = s.p.z;
      this.sparkCol[n * 3] = 1 * k; this.sparkCol[n * 3 + 1] = 0.55 * k * k; this.sparkCol[n * 3 + 2] = 0.15 * k * k * k;
      n++;
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life);
    const sg = this.sparkPoints.geometry;
    sg.setDrawRange(0, n);
    sg.attributes.position.needsUpdate = true; sg.attributes.color.needsUpdate = true;
  }

  wisp(pos, shade = 0.75) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.smoke, color: new THREE.Color(shade, shade, shade * 0.98), transparent: true, depthWrite: false, opacity: 0 }));
    s.position.copy(pos).add(new THREE.Vector3(0, 0.05, 0));
    this.scene.add(s);
    const vel = new THREE.Vector3(rand(-0.05, 0.05), rand(0.25, 0.45), rand(-0.05, 0.05));
    this.fx.push({ s, life: 1.4, age: 0, fn: (f, k, dt) => { s.position.addScaledVector(vel, dt); s.scale.setScalar(0.06 + k * 0.3); s.material.opacity = 0.35 * (1 - k) * Math.min(1, f.age * 10); } });
  }

  /** Take one grenade away without it going off. */
  removeGrenade(g) {
    this.physics.world.removeBody(g.body);
    this.byBody.delete(g.body);
    this.scene.remove(g.mesh);
    this.live = this.live.filter((x) => x !== g);
  }

  clear() {
    for (const g of this.live) { this.physics.world.removeBody(g.body); this.scene.remove(g.mesh); }
    this.live = [];
    this.byBody.clear();
    for (const s of this.spoons) this.scene.remove(s.mesh);
    this.spoons = [];
    this.smoulder = [];
    for (const fire of this.fires) { for (const f of fire.flames) { this.scene.remove(f); f.material.dispose(); } if (fire.light) fire.light.intensity = 0; }
    this.fires = [];
    for (const b of this.burning.values()) for (const f of b.flames) { this.scene.remove(f); f.material.dispose(); }
    this.burning.clear();
    this.blind = 0; this.blindHold = 0;
    if (this.whiteout) this.whiteout.style.opacity = '0';
  }
}

function lerp(a, b, t) { return a + (b - a) * t; }
