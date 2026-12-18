import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from '../config.js';
import { settings } from '../settings.js';
import { clamp } from '../core/util.js';
import { buildArrow, snowballGeometry, SNOW_MAT } from './modelsNew.js';
import { batch } from '../ragdoll/batcher.js';
import { ARMOR_NAMES } from '../ragdoll/ragdoll.js';

const W = CONFIG.weapon;
const _dir = new THREE.Vector3();

// Tracer streak: bright head fading to a transparent tail (uv.y runs tail -> head).
const tracerMat = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(1.0, 0.62, 0.22) } },
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`uniform vec3 color; varying vec2 vUv;
    void main() { float a = pow(vUv.y, 1.4); vec3 c = mix(color, vec3(1.0, 0.97, 0.85), a * a); gl_FragColor = vec4(c, a * 0.95); }`,
  transparent: true, depthWrite: false,
});
// soft glow around the slug (so a bullet is visible in slow motion)
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(0.25, 'rgba(255,170,70,0.75)'); grd.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const glowMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false });
const tracerGeo = new THREE.CylinderGeometry(0.008, 0.0025, 1, 6, 1, true).translate(0, -0.5, 0); // head at origin, tail at -Y
const slugGeo = new THREE.CapsuleGeometry(0.0075, 0.012, 3, 8);
const slugMat = new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 0.9, roughness: 0.3, emissive: 0x331100 });
const UP = new THREE.Vector3(0, 1, 0), BACK = new THREE.Vector3(0, 0, -1);
const MAX_STUCK = 60;   // arrows left sticking out of things
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

/**
 * Bullets are real projectiles (≈260 m/s, .45 ACP): they travel, drop a little, can be watched in
 * slow motion, and resolve hits along each frame's path segment, including penetration through
 * several body parts.
 */
export class Ballistics {
  constructor({ scene, ragdolls, gore, map, buttons, audio, hud }) {
    this.scene = scene;
    this.ragdolls = ragdolls; this.gore = gore; this.map = map; this.buttons = buttons; this.audio = audio; this.hud = hud;
    this.raycaster = new THREE.Raycaster();
    this.lastTarget = null;
    this.bullets = [];
    this.speed = 260;
    // shotgun pellets: how fast they lose power (m), their strength, and the point-blank rule
    // (pellets on one part from closer than pointBlankRange); VS Undead makes them weaker
    this.pelletRange = 30; this.pelletMul = 1; this.pointBlankN = 4; this.pointBlankRange = 4.5;
  }

  targets() {
    return [
      ...this.ragdolls.meshes(),
      ...this.map.solidMeshes,
      ...this.buttons.flatMap((b) => b.meshes),
      ...this.gore.gibs.map((g) => g.mesh),
      ...(this.explosives ? this.explosives.meshes() : []),
      ...(this.vehicles ? this.vehicles.meshes() : []),
      ...(this.extraTargets ? this.extraTargets() : []),
    ];
  }

  /** What bullets hit besides the ragdolls (built once per update). */
  staticTargets() {
    const out = this._static || (this._static = []);
    out.length = 0;
    for (const m of this.map.solidMeshes) out.push(m);
    for (const b of this.buttons) for (const m of b.meshes) out.push(m);
    for (const gb of this.gore.gibs) out.push(gb.mesh);
    if (this.explosives) for (const m of this.explosives.meshes()) out.push(m);
    if (this.vehicles) for (const m of this.vehicles.meshes()) out.push(m);
    if (this.extraTargets) for (const m of this.extraTargets()) out.push(m);
    return out;
  }

  /**
   * The targets for one bullet this frame: only the ragdolls near its path (a horde of zombies is
   * hundreds of body part meshes), plus everything else.
   */
  targetsFor(b, dt, statics) {
    const out = this._near || (this._near = []);
    out.length = 0;
    const ax = b.pos.x, ay = b.pos.y, az = b.pos.z;
    const dx = b.vel.x * dt, dy = b.vel.y * dt, dz = b.vel.z * dt;
    const len2 = dx * dx + dy * dy + dz * dz || 1e-9;
    for (const r of this.ragdolls.list) {
      if (r.hidden || r.removed) continue;
      const p = r.parts.pelvis.body.position;
      let t = ((p.x - ax) * dx + (p.y - ay) * dy + (p.z - az) * dz) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ax + dx * t - p.x, ey = ay + dy * t - p.y, ez = az + dz * t - p.z;
      // body parts torn off can be anywhere: those ragdolls are always checked
      if (ex * ex + ey * ey + ez * ez > 6.25 && !r.health.decapitated && Object.values(r.health.parts).every((hp) => hp.attached)) continue;
      for (const m of r.meshes()) out.push(m);
    }
    for (const m of statics) out.push(m);
    return out;
  }

  /**
   * Fire a projectile from origin along dir. visualFrom = muzzle position for the tracer start.
   * opts: energy (0..1, penetration and damage), impulse (push on the body part), size (visual
   * scale), speed (m/s), pellet (shotgun pellet: blows blood out of the far side), shot (shared
   * object for all pellets of one shot), range, life (s).
   */
  fire(origin, dir, visualFrom, opts = {}) {
    const { energy = 1, impulse = W.impulse, size = 1, speed = this.speed, pellet = false, fragment = false, shot = null, range = W.range, life = 1.5, glowSize = 0.075 } = opts;
    // ghost: only the tracer (a friend's copy of the host's game in multiplayer: the host works out the hits)
    const ghost = !!(opts.ghost || this.ghostAll);
    // a gunshot scares every ragdoll in earshot (once per shotgun shot)
    const arrow = !!opts.arrow, snow = !!opts.snowball;
    if (!ghost && !fragment && !this.silent && !arrow && !snow && !(shot && shot.alerted)) { if (shot) shot.alerted = true; this.ragdolls.alert(origin, opts.quiet ? 9 : 32, 0.13, 'shot'); }   // a suppressor: only the close ones hear it
    if (arrow || snow) {
      // an arrow or a snowball: a real object flying (no tracer)
      const obj = opts.model ? opts.model() : arrow ? buildArrow() : new THREE.Mesh(snowballGeometry(), SNOW_MAT);
      obj.castShadow = true;
      this.scene.add(obj);
      this.bullets.push({
        pos: origin.clone(), vel: dir.clone().multiplyScalar(speed), energy, impulse, pellet: false, fragment: false, shot: null, range, life, size, traveled: 0, age: 0, bloody: 0,
        skip: new Set(), offset: visualFrom ? visualFrom.clone().sub(origin) : new THREE.Vector3(), tracer: obj, slug: null, dead: false,
        ghost, mine: !!opts.mine, owner: opts.owner || 0, bot: false, arrow, snow, spin: Math.random() * 6,
        onLand: opts.onLand || null, model: opts.model || null,
      });
      return;
    }
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);
    tracer.frustumCulled = false;
    const slug = new THREE.Mesh(slugGeo, slugMat);
    tracer.add(slug);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(glowSize);
    slug.add(glow);
    tracer.userData.width = size;
    this.scene.add(tracer);
    this.bullets.push({
      pos: origin.clone(), vel: dir.clone().multiplyScalar(speed), energy, impulse, pellet, fragment, shot, range, life, size, traveled: 0, age: 0, bloody: 0,
      skip: new Set(), offset: visualFrom ? visualFrom.clone().sub(origin) : new THREE.Vector3(), tracer, slug, dead: false,
      ghost, mine: !!opts.mine, owner: opts.owner || 0, bot: !!opts.bot,
    });
  }

  /** Avoid stacking a dozen identical sounds in one frame (shotgun pellets, shrapnel). */
  sound(name) {
    const now = performance.now();
    this.soundT = this.soundT || {};
    if (now - (this.soundT[name] || 0) < 25) return;
    this.soundT[name] = now;
    this.audio.play(name);
  }

  /** dt = world (time-scaled) seconds, realDt = wall-clock seconds (for streak length). */
  update(dt, realDt) {
    this.updatePins();
    const statics = this.bullets.length ? this.staticTargets() : null;
    for (const b of this.bullets) {
      if (b.dead) continue;
      const targets = this.targetsFor(b, dt, statics);
      b.age += dt;
      b.lastDt = dt;
      b.vel.y -= 9.81 * dt;
      let remaining = b.vel.length() * dt;
      let guard = 0;
      while (remaining > 1e-5 && !b.dead && guard++ < 6) {
        _dir.copy(b.vel).normalize();
        this.raycaster.set(b.pos, _dir);
        this.raycaster.far = remaining;
        const hit = this.raycaster.intersectObjects(targets, false).find((h) => !b.skip.has(h.object));
        if (!hit) { b.pos.addScaledVector(_dir, remaining); b.traveled += remaining; break; }
        b.pos.copy(hit.point);
        b.traveled += hit.distance;
        remaining -= hit.distance;
        const exit = b.snow ? this.snowHit(b, hit, _dir.clone()) : b.ghost ? this.ghostHit(b, hit, _dir) : this.processHit(b, hit, _dir.clone());
        if (!exit) { if (b.arrow) this.stickArrow(b, hit, _dir.clone()); b.onLand?.(hit, _dir.clone(), b); b.dead = true; break; }
        // penetrated: continue from the exit point with what energy is left
        remaining = Math.max(0, remaining - exit.distanceTo(b.pos));
        b.pos.copy(exit);
        b.vel.multiplyScalar(Math.sqrt(Math.max(0.05, b.energy)));
      }
      if (b.age > b.life || b.traveled > b.range) b.dead = true;
      this.updateVisual(b, realDt);
    }
    for (const b of this.bullets) if (b.dead) this.scene.remove(b.tracer);
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  updateVisual(b, realDt) {
    if (b.arrow || b.snow) {
      const fade = Math.max(0, 1 - b.traveled / 4);
      b.tracer.position.copy(b.pos).addScaledVector(b.offset, fade);
      if (b.arrow) b.tracer.quaternion.setFromUnitVectors(BACK, _dir.copy(b.vel).normalize());
      else b.tracer.rotation.set(b.age * 9 + b.spin, b.age * 5, 0);
      return;
    }
    // Tracer starts at the muzzle and converges onto the true path over the first few metres.
    const fade = Math.max(0, 1 - b.traveled / 6);
    const head = b.pos.clone().addScaledVector(b.offset, fade);
    const speed = b.vel.length();
    // Streak = motion blur over one world-time frame: long at full speed, a short glowing
    // trail behind the visible slug in slow motion.
    const len = Math.min(b.traveled + 0.01, Math.max(0.14, speed * Math.max(b.lastDt, 1 / 2000) * 0.7), 3);
    b.tracer.position.copy(head);
    b.tracer.quaternion.setFromUnitVectors(UP, _dir.copy(b.vel).normalize());
    const wd = b.size;
    b.tracer.scale.set(wd, len, wd);
    b.slug.scale.set(1, 1 / len, 1); // keep the bullet itself real-size
    b.slug.position.set(0, 0, 0);
  }

  /** Hit marker for whoever fired: you, or (multiplayer, hosting) the friend whose shot it was. */
  marker(b, organ) {
    if (b.owner && this.onRemoteMarker) this.onRemoteMarker(b.owner, organ);
    else this.hud.hitMarker(organ);
  }

  /**
   * A tracer with no damage (a friend's view of a shot: the host's game works out what it did and
   * sends the wounds). Stops at what it meets, goes on through windows. Returns where it goes on, or null.
   */
  ghostHit(b, hit, dir) {
    const ud = hit.object.userData;
    if (ud.glass) { b.skip.add(hit.object); return hit.point.clone().addScaledVector(dir, 0.15); }
    if (ud.brute) {
      ud.brute.fight?.onBullet(b, hit, dir, ud.zone, true);
      if (b.mine) this.sound('flesh');
      return null;
    }
    if (ud.ragdoll) {
      if (b.mine) { this.lastTarget = ud.ragdoll; this.sound(ud.armor ? 'clink' : 'flesh'); }
      return null;
    }
    if (b.mine && !b.fragment) this.sound(ud.grenade ? 'clink' : ud.vehicle ? 'clang' : 'concrete');
    return null;
  }

  /**
   * A shotgun up close puts most of its pellets into one spot: the wound is one big hole rather
   * than eight small ones. When 4+ pellets of one shot land on the same part from under ~4.5 m,
   * a hand, foot or head is blown apart, an arm or leg is torn off, and the torso is opened up.
   */
  pointBlank(r, partName, part, shot, res) {
    const parts = shot.parts || (shot.parts = new Map());
    const n = (parts.get(part) || 0) + 1;
    parts.set(part, n);
    if (n !== this.pointBlankN || res.explode) return;
    const h = r.health, hp = h.parts[partName];
    const torso = /chest|abdomen|pelvis/.test(partName);
    h.log(`Point-blank shotgun wound (${hp.label.toLowerCase()})`);
    h.shock = Math.min(100, (h.shock || 0) + 18);
    if (!settings.get('dismemberment')) { if (res.wound) { res.wound.rate += 3; res.wound.arterial = true; } return; }
    if (torso) {
      if (res.wound) { res.wound.rate += 7; res.wound.arterial = true; }
      if (!hp.opened && res.wound) { hp.opened = true; res.opened = true; }
      hp.overkill = (hp.overkill || 0) + 18;
    } else if (partName === 'head' || /hand|foot/.test(partName) || !hp.attached) {
      res.explode = true;
    } else {
      res.dismember = true;
    }
  }

  /**
   * Bullet into a helmet or vest. Intact armour stops pistol rounds, pellets and shrapnel (the body
   * behind still takes a hard blow); each stop wears it down, and worn-out armour lets rounds
   * through with less energy. Returns the point to continue from, or null when stopped.
   */
  armorHit(b, hit, dir) {
    const ud = hit.object.userData;
    const r = ud.ragdoll, a = r.armor?.[ud.armor];
    const part = r.parts[ud.part];
    if (!a || !part || part.removed) return null;
    if ((b.pellet || b.fragment) && !b.slowed) {
      b.slowed = true;
      b.energy *= b.pellet ? clamp(1.15 - b.traveled / this.pelletRange, 0.3, 1.15) * this.pelletMul : clamp(1.1 - b.traveled / 22, 0.35, 1.1);
    }
    const helmet = ud.armor === 'helmet', shield = ud.armor === 'shield';
    const name = ARMOR_NAMES[ud.armor] || 'Vest';
    const wear = (b.pellet ? 6 : b.fragment ? 7 : 26) * b.energy * (helmet ? 1.25 : 1);
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
    // a helmet can still be punched through by a full-power round now and then (angle, weak spot)
    // rifle rounds (sniper, musket ball) usually go straight through
    const full = !b.pellet && !b.fragment;
    // a riot shield is thick polycarbonate: only a rifle round gets through now and then
    const pierce = shield ? full && b.energy > 1.7 && Math.random() < 0.35
      : a.broken || (full && b.energy > 1.7 && Math.random() < (helmet ? 0.75 : 0.9)) || (helmet && full && b.energy > 0.8 && Math.random() < 0.12);
    a.hp = Math.max(0, a.hp - wear);
    if (shield && a.hp <= 0) {
      // it shatters and falls apart: the body behind is open now
      r.health.log('Shield shattered', 'warn');
      this.gore.sparks?.(hit.point, n, 26);
      this.sound('crash');
      r.removeArmor('shield');
      b.skip.add(hit.object);
      return hit.point.clone().addScaledVector(dir, 0.002);
    }
    if (a.hp <= 0 && !a.broken) { a.broken = true; r.health.log(`${name} broken: rounds go through now`, 'warn'); }
    if (!b.owner) this.lastTarget = r;
    if (pierce) {
      b.energy *= 0.7;
      b.skip.add(hit.object);
      this.sound('clink');
      this.gore.armorHit(r, ud.part, hit.point, n, 0.022);
      return hit.point.clone().addScaledVector(dir, 0.002);
    }
    // stopped: the impact still knocks the part and bruises what is under it
    const k = clamp(b.energy * (b.pellet ? 0.22 : b.fragment ? 0.2 : 0.75), 0, 1) * (shield ? 0.12 : 1);
    r.health.blunt(ud.part, k, { helmet });
    r.lastBy = b.owner || 0;
    if (!b.pellet && !b.fragment) r.health.log(`${name} stopped a round`, 'info');
    r.hitImpulse(ud.part, hit.point, dir, b.impulse * b.energy * 0.85);
    this.gore.armorHit(r, ud.part, hit.point, n, b.pellet || b.fragment ? 0.018 : 0.03);
    if (k > 0.3) this.gore.addBruise(r, ud.part, hit.point, k * 0.6);
    this.sound(helmet || shield ? 'clink' : 'thud');
    if (b.size >= 0.9 || b.pellet) this.marker(b, false);
    if (b.pellet && b.shot) {
      const n2 = (b.shot.hits.get(r) || 0) + 1;
      b.shot.hits.set(r, n2);
      if (n2 === 5 && r.brain.state === 'stand') r.brain.fall();
    }
    return null;
  }

  /** Apply a hit. Returns the exit point if the bullet keeps going, otherwise null. */
  processHit(b, hit, dir) {
    const obj = hit.object;
    const ud = obj.userData;
    if (ud.armor) return this.armorHit(b, hit, dir);
    if (ud.brute) {
      // VS Undead's Big Brute: one big body, no anatomy; the bullet stops in it
      if ((b.pellet || b.fragment) && !b.slowed) {
        b.slowed = true;
        b.energy *= b.pellet ? clamp(1.15 - b.traveled / this.pelletRange, 0.3, 1.15) * this.pelletMul : clamp(1.1 - b.traveled / 22, 0.35, 1.1);
      }
      ud.brute.fight?.onBullet(b, hit, dir, ud.zone);
      b.bloody = 1;
      this.sound('flesh');
      if (b.size >= 0.9 || b.pellet) this.marker(b, ud.zone === 'head');
      return null;
    }
    if (ud.ragdoll) {
      const r = ud.ragdoll;
      const partName = ud.part;
      const part = r.parts[partName];
      if (!part || part.removed) return null;
      // shotgun pellets and shrapnel shed speed quickly: full power up close, weak at range
      if ((b.pellet || b.fragment) && !b.slowed) {
        b.slowed = true;
        b.energy *= b.pellet ? clamp(1.15 - b.traveled / this.pelletRange, 0.3, 1.15) * this.pelletMul : clamp(1.1 - b.traveled / 22, 0.35, 1.1);
      }
      const energy = b.energy;
      const inv = part.group.quaternion.clone().invert();
      const localEntry = hit.point.clone().sub(part.group.position).applyQuaternion(inv);
      const localDir = dir.clone().applyQuaternion(inv);
      const res = r.health.bulletHit(partName, localEntry, localDir, energy, { dismember: settings.get('dismemberment') && !b.arrow });
      if (b.arrow) { res.explode = false; res.dismember = false; res.opened = false; res.exit = false; }
      r.lastBy = b.owner || 0;
      this.onRagdollHit?.(r, b, res, partName);
      if (b.pellet && b.shot && b.traveled < this.pointBlankRange) this.pointBlank(r, partName, part, b.shot, res);
      r.hitImpulse(partName, hit.point, dir, b.impulse * energy);
      this.gore.bulletWound(r, res, hit.point, dir);
      if (b.pellet) {
        this.gore.pelletSpatter(r, partName, hit.point, dir);
        // several pellets into the body at once knock the ragdoll off its feet
        if (b.shot) {
          const n = (b.shot.hits.get(r) || 0) + 1;
          b.shot.hits.set(r, n);
          if (n === 4 && r.brain.state === 'stand') r.brain.fall();
        }
      }
      b.bloody = 1;
      this.sound(res.bones.length ? 'bone' : 'flesh');
      if (b.size >= 0.9 || b.pellet || b.arrow) this.marker(b, res.organs.length > 0 || res.vessels.length > 0);
      if (!b.owner) this.lastTarget = r;
      if (res.explode) {
        this.gore.explodePart(r, partName, dir);
        return null;
      }
      if (res.opened) this.gore.openPart(r, partName, res.wound);
      if (res.dismember && r.sever(partName).length) {
        this.gore.onSever(r, partName);
        part.body.applyImpulse(new CANNON.Vec3(dir.x * 6, dir.y * 6 + 2, dir.z * 6));
      }
      if (!res.exit) return null;
      b.energy = res.energyOut;
      b.skip.add(part.mesh); if (part.ball) b.skip.add(part.ball);
      const exitLocal = localEntry.clone().addScaledVector(localDir, res.exitT + 0.005);
      return exitLocal.applyQuaternion(part.group.quaternion).add(part.group.position);
    }
    if (ud.grenade) {
      // a bullet sets off a live grenade
      this.sound('clink');
      this.explosives?.detonate(ud.grenade);
      return null;
    }
    if (ud.button) { ud.button.press(); this.sound('concrete'); return null; }
    if (ud.wood) {
      // a barricade: splinters (or a puff of sand) and the bullet stops in it
      const n = hit.face ? hit.face.normal.clone().transformDirection(obj.matrixWorld) : dir.clone().negate();
      this.gore.dust(hit.point, n, b.pellet ? 2 : 6);
      this.sound(ud.surface === 'wood' ? 'wood' : 'concrete');
      ud.onShot?.(b, hit);
      return null;
    }
    if (ud.vehicle || ud.metal) {
      // a car (or a crate, a mine): sparks and a clang
      const n = hit.face ? hit.face.normal.clone().transformDirection(obj.matrixWorld) : dir.clone().negate();
      this.gore.sparks(hit.point, n, b.pellet || b.fragment ? 3 : 8);
      this.sound('clang');
      ud.onShot?.(b, hit);
      return null;
    }
    if (ud.glass) {
      // a window: it shatters and the bullet carries on through, a little slower
      this.map.glass?.shot(ud.glass, dir);
      b.energy *= 0.9;
      b.skip.add(obj);
      return hit.point.clone().addScaledVector(dir, 0.15);
    }
    if (ud.gib) {
      const gb = ud.gib.body;
      gb.applyImpulse(new CANNON.Vec3(dir.x * 1.5, dir.y * 1.5 + 0.5, dir.z * 1.5));
      this.gore.spray(hit.point, dir, 10, { speed: 2 });
      b.bloody = 1;
      return null;
    }
    const n = hit.face ? hit.face.normal.clone().transformDirection(obj.matrixWorld) : new THREE.Vector3(0, 1, 0);
    this.gore.bulletImpactWorld(hit.point, n);
    if (b.bloody) this.gore.bloodyImpactWorld(hit.point, n, dir, b.pellet ? 0.6 : 1);
    if (!b.arrow) this.sound('concrete');
    return null;
  }

  /**
   * A snowball: no wound, only a shove (and now and then it knocks someone over), and a puff of
   * snow wherever it lands. Same on every screen (the shove is the host's).
   */
  snowHit(b, hit, dir) {
    const ud = hit.object.userData;
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
    this.gore.snowPuff?.(hit.point, n, dir);
    this.sound('snowHit');
    if (b.ghost) { if (ud.ragdoll && b.mine) this.lastTarget = ud.ragdoll; return null; }
    if (ud.ragdoll) {
      const r = ud.ragdoll, part = r.parts[ud.part];
      if (!part || part.removed) return null;
      r.hitImpulse(ud.part, hit.point, dir, b.impulse);
      r.wake?.();
      if (!b.owner) this.lastTarget = r;
      const head = ud.part === 'head';
      if (r.brain?.state === 'stand' && Math.random() < (head ? 0.35 : 0.1)) r.brain.fall();
      else r.brain?.flinch?.(ud.part, dir);
      this.marker(b, false);
      return null;
    }
    if (ud.brute) { ud.brute.fight?.onSnow?.(b, hit, dir); return null; }
    if (ud.button) { ud.button.press(); return null; }
    if (ud.gib) { ud.gib.body.applyImpulse(new CANNON.Vec3(dir.x * 0.8, dir.y * 0.8 + 0.3, dir.z * 0.8)); return null; }
    return null;
  }

  /**
   * An arrow stays where it went in: in the body part (it moves with it), or in the wall. A strong
   * shot through an arm or a leg with a wall right behind it pins that limb to the wall.
   */
  stickArrow(b, hit, dir) {
    const ud = hit.object.userData;
    const stuck = this.stuck || (this.stuck = []);
    let parent = null, pos = null, q = null, root = null;
    if (ud.ragdoll && !ud.armor) {
      const r = ud.ragdoll, part = r.parts[ud.part];
      if (!part || part.removed || r.removed) return;
      parent = part.group; root = r.root;
      _q.copy(part.group.quaternion).invert();
      // it goes in a hand's width or so
      const depth = 0.05 + Math.min(0.12, b.energy * 0.12);
      // the arrow's origin is its nock end: the tip goes `depth` past the entry point
      pos = hit.point.clone().addScaledVector(dir, depth - 0.75).sub(part.group.position).applyQuaternion(_q);
      q = new THREE.Quaternion().setFromUnitVectors(BACK, dir.clone().applyQuaternion(_q));
      if (!b.ghost && b.energy > 0.55) this.pinToWall(r, ud.part, part, hit.point, dir);
    } else if (!ud.ragdoll && !ud.brute && !ud.gib && !ud.grenade && !ud.vehicle && !ud.metal && !ud.glass && !ud.button && !ud.armor) {
      parent = this.scene;
      pos = hit.point.clone().addScaledVector(dir, 0.06 + Math.min(0.1, b.energy * 0.1) - 0.75);
      q = new THREE.Quaternion().setFromUnitVectors(BACK, dir);
      this.audio.play('arrowHit');
    }
    if (!parent) { if (ud.armor || ud.metal || ud.vehicle) this.sound('clink'); return; }
    const a = b.model ? b.model() : buildArrow();
    a.position.copy(pos); a.quaternion.copy(q);
    a.userData.disposable = false;
    parent.add(a);
    a.updateMatrixWorld(true);
    // drawn with the ragdolls' instanced batches: 60 arrows don't cost 400 draw calls
    a.traverse((m) => { if (m.isMesh) { m.castShadow = false; batch(m, root); } });
    stuck.push(a);
    while (stuck.length > MAX_STUCK) stuck.shift().removeFromParent();
  }

  /** The host's game: a limb shot through into a wall close behind stays pinned there. */
  pinToWall(r, partName, part, point, dir) {
    if (/^(pelvis|abdomen|chest)$/.test(partName)) return;
    this.raycaster.set(point, dir); this.raycaster.far = 0.45;
    const wall = this.raycaster.intersectObjects(this.map.solidMeshes, false)[0];
    if (!wall) return;
    const pins = this.pins || (this.pins = []);
    if (pins.filter((p) => p.r === r).length >= 2) return;
    const b = part.body;
    _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert();
    const local = point.clone().sub(_dir.set(b.position.x, b.position.y, b.position.z)).applyQuaternion(_q);
    const anchor = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
    const at = wall.point.clone().addScaledVector(dir, -0.04);
    anchor.position.set(at.x, at.y, at.z);
    const world = this.physics.world;
    world.addBody(anchor);
    const joint = new CANNON.PointToPointConstraint(anchor, new CANNON.Vec3(0, 0, 0), b, new CANNON.Vec3(local.x, local.y, local.z), 900);
    joint.collideConnected = true; joint.skipCollide = true;
    world.addConstraint(joint);
    pins.push({ r, part, anchor, joint });
    r.wake?.();
    r.health.log(`${partName.replace(/[LR]$/, '').replace(/([A-Z])/g, ' $1').toLowerCase()} pinned to the wall`, 'warn');
  }

  /** A ragdoll is going away: let go of its pins first. */
  dropPins(r) {
    if (!this.pins?.length) return;
    this.pins = this.pins.filter((p) => {
      if (p.r !== r) return true;
      this.physics.world.removeConstraint(p.joint); this.physics.world.removeBody(p.anchor);
      return false;
    });
  }

  /** Pins let go when their ragdoll or limb is gone. */
  updatePins() {
    if (!this.pins?.length) return;
    this.pins = this.pins.filter((p) => {
      if (!p.r.removed && !p.part.removed && !p.r.hidden) return true;
      this.physics.world.removeConstraint(p.joint); this.physics.world.removeBody(p.anchor);
      return false;
    });
  }

  clearStuck() {
    for (const a of this.stuck || []) a.removeFromParent();
    this.stuck = [];
    for (const p of this.pins || []) { this.physics.world.removeConstraint(p.joint); this.physics.world.removeBody(p.anchor); }
    this.pins = [];
  }

  clear() { for (const b of this.bullets) this.scene.remove(b.tracer); this.bullets = []; this.clearStuck(); }
}
