import * as THREE from 'three';
import { canvasTexture } from '../core/util.js';

// The VS Undead menu's backdrop: a campfire at night in a clearing of dead trees, with a ragdoll
// sitting by it warming its hands for every player in the room (their colour on the hat and the
// scarf, their name above). When a game starts the fire goes out and the clearing goes dark.
// A scene of its own, drawn instead of the game world while the VS Undead menu is up.

const R = 1.75;            // seats: how far from the fire
const SEATS = [0, -0.75, 0.75, -1.45, 1.45, -2.25];      // angle round the fire (0 = the far side)
const GREY = 0xb9bec4, JOINT = 0x1d1f22;

let seed = 5;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function glowTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,220,150,1)'); gr.addColorStop(0.25, 'rgba(255,150,60,.55)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function smokeTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(160,160,165,.55)'); gr.addColorStop(1, 'rgba(160,160,165,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function groundTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#2a2a20'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 90;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = Math.random() < 0.5 ? '45,38,26' : '28,30,22';
      gr.addColorStop(0, `rgba(${c},.5)`); gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 5000; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 3 + Math.random() * 7, a = Math.random() * Math.PI, v = 60 + Math.random() * 50;
      g.strokeStyle = `rgba(${v + 30},${v + 22},${v * 0.5},${0.15 + Math.random() * 0.25})`;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, { repeat: true });
}
function tagTexture(name, color, ready) {
  const tex = canvasTexture(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 60px sans-serif';
    g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 10;
    g.fillStyle = color; g.fillText(name, w / 2, 52);
    if (ready !== null) {
      g.font = 'bold 40px sans-serif';
      g.fillStyle = ready ? '#8fe36a' : '#c9ced4';
      g.fillText(ready ? '✔ READY' : 'NOT READY', w / 2, 122);
    }
  });
  return tex;
}

/** A ragdoll (grey segments, black joints) sitting on a log, hands out to the fire. */
function buildSitter(color) {
  const grey = new THREE.MeshStandardMaterial({ color: GREY, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: JOINT, roughness: 0.4 });
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const root = new THREE.Group();
  const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const cap = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 10);
  const ball = new THREE.SphereGeometry(0.055, 12, 8);
  const seatY = 0.46;
  // hips and legs: thighs forward along +z (towards the fire), shins down
  const hips = new THREE.Group(); hips.position.set(0, seatY + 0.06, 0); root.add(hips);
  add(hips, new THREE.BoxGeometry(0.3, 0.14, 0.18), grey, 0, 0, 0);
  for (const s of [-1, 1]) {
    add(hips, ball, dark, s * 0.1, -0.05, 0.04);
    const thigh = add(hips, cap(0.06, 0.32), grey, s * 0.1, -0.05, 0.24); thigh.rotation.x = Math.PI / 2;
    add(hips, ball, dark, s * 0.1, -0.05, 0.44);
    const shin = add(hips, cap(0.052, 0.3), grey, s * 0.1, -0.27, 0.47); shin.rotation.x = 0.12;
    add(hips, new THREE.BoxGeometry(0.09, 0.07, 0.2), grey, s * 0.1, -0.47, 0.55);
  }
  // torso, leaning in a little
  const torso = new THREE.Group(); torso.position.set(0, 0.07, 0); torso.rotation.x = 0.28; hips.add(torso);
  add(torso, new THREE.BoxGeometry(0.26, 0.18, 0.16), grey, 0, 0.12, 0);
  const chest = add(torso, new THREE.BoxGeometry(0.34, 0.24, 0.2), grey, 0, 0.34, 0);
  add(torso, new THREE.TorusGeometry(0.085, 0.035, 8, 16), cloth, 0, 0.48, 0).rotation.x = Math.PI / 2;   // the scarf
  const neck = new THREE.Group(); neck.position.set(0, 0.5, 0); torso.add(neck);
  const head = add(neck, new THREE.SphereGeometry(0.115, 18, 14), grey, 0, 0.14, 0.01);
  const hat = add(neck, new THREE.SphereGeometry(0.122, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), cloth, 0, 0.16, 0.005);
  add(neck, new THREE.TorusGeometry(0.115, 0.022, 8, 18), cloth, 0, 0.165, 0.005).rotation.x = Math.PI / 2;
  add(neck, new THREE.SphereGeometry(0.035, 10, 8), cloth, 0, 0.29, -0.01);       // the bobble
  // arms: out in front, forearms up towards the fire
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.21, 0.42, 0); torso.add(sh);
    add(sh, ball, dark, 0, 0, 0);
    const up = new THREE.Group(); up.rotation.set(-0.95, 0, s * 0.18); sh.add(up);
    add(up, cap(0.05, 0.2), grey, 0, -0.15, 0);
    const el = new THREE.Group(); el.position.set(0, -0.3, 0); up.add(el);
    add(el, ball, dark, 0, 0, 0);
    const fore = new THREE.Group(); fore.rotation.x = -1.05; el.add(fore);
    add(fore, cap(0.045, 0.18), grey, 0, -0.13, 0);
    add(fore, new THREE.BoxGeometry(0.08, 0.1, 0.035), grey, 0, -0.29, 0);
    arms.push({ up, fore, s });
  }
  return { root, torso, neck, chest, arms, hat, mats: [grey, dark, cloth] };
}

export class Camp {
  constructor({ audio }) {
    this.audio = audio;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 200);
    this.time = 0;
    this.fire = 1;             // 1 = burning, 0 = out
    this.outT = -1;            // > = 0: it's being put out
    this.onOut = null;
    this.sitters = new Map();  // id -> { model, tag, seat }
    this.built = false;
  }

  build() {
    if (this.built) return;
    this.built = true;
    seed = 5;
    const S = this.scene;
    const sky = 0x06090f;
    S.background = new THREE.Color(sky);
    S.fog = new THREE.Fog(sky, 7, 26);
    S.add(new THREE.HemisphereLight(0x33405a, 0x141210, 0.55));
    const moon = new THREE.DirectionalLight(0x8ea4d6, 0.35);
    moon.position.set(-8, 14, -10);
    S.add(moon);
    // the ground and some dry grass
    const tex = groundTexture(); tex.repeat.set(10, 10);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, color: 0x9a9384 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.add(ground);
    const bark = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 1 });
    const blades = new THREE.MeshStandardMaterial({ color: 0x5e5638, roughness: 1, side: THREE.DoubleSide });
    const bladeGeo = new THREE.PlaneGeometry(0.05, 0.4).translate(0, 0.2, 0);
    const N = 900;
    const grass = new THREE.InstancedMesh(bladeGeo, blades, N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, d = 2.6 + Math.sqrt(rnd()) * 16;
      p.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5));
      const k = 0.6 + rnd() * 0.9; sc.set(k, k, k);
      grass.setMatrixAt(i, m4.compose(p, q, sc));
    }
    S.add(grass);
    // bare trees round the clearing
    const branch = (parent, len, r, depth) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r, len, 6).translate(0, len / 2, 0), bark);
      g.add(m); parent.add(g);
      if (depth > 0) for (let i = 0; i < 2 + (rnd() < 0.5 ? 1 : 0); i++) {
        const c = branch(g, len * (0.55 + rnd() * 0.2), r * 0.6, depth - 1);
        c.position.y = len * (0.55 + rnd() * 0.4);
        c.rotation.set((rnd() - 0.5) * 1.6, rnd() * Math.PI * 2, (rnd() - 0.5) * 1.6);
      }
      return g;
    };
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.3, d = 7 + rnd() * 9;
      const t = branch(S, 2.4 + rnd() * 1.6, 0.16 + rnd() * 0.08, 3);
      t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      t.rotation.y = rnd() * Math.PI * 2;
    }
    // stars and the moon
    const starPos = [];
    for (let i = 0; i < 700; i++) {
      const a = rnd() * Math.PI * 2, e = 0.12 + rnd() * 1.3;
      starPos.push(Math.cos(a) * Math.cos(e) * 90, Math.sin(e) * 90, Math.sin(a) * Math.cos(e) * 90);
    }
    const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3)),
      new THREE.PointsMaterial({ color: 0xdfe6f0, size: 0.35, sizeAttenuation: true, fog: false }));
    S.add(stars);
    const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), new THREE.MeshBasicMaterial({ color: 0xdfe4ea, fog: false }));
    moonDisc.position.set(-30, 40, -60); moonDisc.lookAt(0, 0, 0); S.add(moonDisc);

    // the fire: a ring of stones, crossed logs, flames, a glow, embers
    const stone = new THREE.MeshStandardMaterial({ color: 0x4d4b48, roughness: 0.95 });
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13 + rnd() * 0.05, 0), stone);
      st.position.set(Math.cos(a) * 0.52, 0.06, Math.sin(a) * 0.52); st.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); st.scale.y = 0.7;
      S.add(st);
    }
    this.logMat = new THREE.MeshStandardMaterial({ color: 0x3a2716, roughness: 0.9, emissive: 0xff5a10, emissiveIntensity: 0.25 });
    for (let i = 0; i < 4; i++) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.75, 8), this.logMat);
      lg.rotation.set(Math.PI / 2 - 0.45, (i / 4) * Math.PI * 2, 0, 'YXZ');
      lg.position.set(Math.cos((i / 4) * Math.PI * 2) * 0.12, 0.17, -Math.sin((i / 4) * Math.PI * 2) * 0.12);
      S.add(lg);
    }
    this.flames = [];
    const flameGeo = new THREE.ConeGeometry(0.16, 0.6, 10, 1, true).translate(0, 0.3, 0);
    for (const [x, z, s, c] of [[0, 0, 1, 0xff7a1a], [0.07, 0.05, 0.75, 0xffb43a], [-0.07, -0.03, 0.7, 0xffd36a], [0.02, -0.08, 0.55, 0xff9a2a]]) {
      const f = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      f.position.set(x, 0.12, z);
      f.userData = { s, ph: rnd() * 10 };
      S.add(f); this.flames.push(f);
    }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
    this.glow.position.set(0, 0.45, 0); this.glow.scale.set(2.4, 2.4, 1);
    S.add(this.glow);
    this.light = new THREE.PointLight(0xff8a3a, 9, 14, 1.6);
    this.light.position.set(0, 0.7, 0);
    S.add(this.light);
    // embers: points that rise and fade, and smoke for when it's put out
    const EN = 40;
    this.embers = { pos: new Float32Array(EN * 3), v: [], life: new Float32Array(EN) };
    for (let i = 0; i < EN; i++) { this.embers.v.push(new THREE.Vector3()); this.embers.life[i] = rnd() * 2; }
    const eg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.embers.pos, 3));
    this.emberPts = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.045, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    S.add(this.emberPts);
    this.smokeTex = smokeTexture();
    this.smoke = [];
    // log benches round the fire, one per seat
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.95 });
    for (const a of SEATS) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.9, 10), benchMat);
      const rr = R - 0.05;
      b.position.set(Math.sin(a) * rr, 0.28, -Math.cos(a) * rr);
      b.rotation.order = 'YXZ';
      b.rotation.set(0, -a, Math.PI / 2);
      b.castShadow = true;
      S.add(b);
    }
  }

  /** Who sits by the fire: [{ id, name, color, ready }] (ready: null when there's no lobby). */
  setPeople(list) {
    this.build();
    const keep = new Set();
    list.slice(0, SEATS.length).forEach((p, i) => {
      keep.add(p.id);
      let s = this.sitters.get(p.id);
      if (!s || s.color !== p.color) {
        if (s) this.dropSitter(s);
        const model = buildSitter(p.color);
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
        tag.scale.set(1.1, 0.34, 1);
        model.root.add(tag); tag.position.set(0, 1.62, 0.05);
        this.scene.add(model.root);
        s = { model, tag, color: p.color, key: '' , ph: Math.random() * 10 };
        this.sitters.set(p.id, s);
      }
      const key = `${p.name}|${p.ready}`;
      if (s.key !== key) { s.key = key; s.tag.material.map?.dispose(); s.tag.material.map = tagTexture(p.name, p.color, p.ready); s.tag.material.needsUpdate = true; }
      const a = SEATS[i];
      // sitting on the bench, facing the fire
      s.model.root.position.set(Math.sin(a) * (R - 0.05), 0, -Math.cos(a) * (R - 0.05));
      s.model.root.rotation.y = -a;
    });
    for (const [id, s] of this.sitters) if (!keep.has(id)) { this.dropSitter(s); this.sitters.delete(id); }
  }
  dropSitter(s) {
    this.scene.remove(s.model.root);
    s.model.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of s.model.mats) m.dispose();
    s.tag.material.map?.dispose(); s.tag.material.dispose();
  }

  /** The fire burns again (back at the menu). */
  relight() { this.build(); this.fire = 1; this.outT = -1; this.onOut = null; }

  /** Put the fire out; then call done (about 2 s later, once it's dark). */
  douse(done) {
    this.build();
    if (this.outT >= 0) { this.onOut = done; return; }
    this.outT = 0; this.onOut = done;
    this.audio?.play('sizzle', 0.7);
    this.audio?.play('whoosh', 0.4);
  }
  get dousing() { return this.outT >= 0 && this.onOut !== null; }

  update() {
    if (!this.built) return;
    // its own clock (real time): the fire takes as long to go out on a slow computer as on a fast one
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - (this.last || now)) / 1000));
    this.last = now;
    this.time += dt;
    const t = this.time;
    if (this.outT >= 0) {
      this.outT += dt;
      this.fire = Math.max(0, 1 - this.outT / 1.1);
      if (this.outT < 1.2 && Math.random() < dt * 14) this.puff(0.55);
      if (this.outT > 2.1 && this.onOut) { const cb = this.onOut; this.onOut = null; cb(); }
    }
    const k = this.fire;
    const flick = 0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 7.3 + 1);
    for (const f of this.flames) {
      const u = f.userData;
      const s = u.s * k * (0.85 + 0.2 * Math.sin(t * 9 + u.ph) + 0.1 * Math.sin(t * 23 + u.ph * 2));
      f.scale.set(Math.max(0.001, s * (0.9 + 0.1 * Math.sin(t * 13 + u.ph))), Math.max(0.001, s), Math.max(0.001, s));
      f.rotation.y = t * 0.8 + u.ph;
      f.visible = k > 0.02;
    }
    this.glow.material.opacity = 0.9 * k * flick;
    this.glow.scale.setScalar(2.4 * (0.9 + 0.1 * flick));
    this.light.intensity = 9 * k * flick;
    this.logMat.emissiveIntensity = 0.25 * k * flick + 0.04 * (1 - k) * (0.5 + 0.5 * Math.sin(t * 2));   // the embers glow a bit after
    // embers
    const E = this.embers;
    for (let i = 0; i < E.life.length; i++) {
      E.life[i] -= dt;
      if (E.life[i] <= 0) {
        if (k < 0.3) { E.pos[i * 3 + 1] = -10; continue; }
        E.life[i] = 1 + Math.random() * 1.4;
        E.pos[i * 3] = (Math.random() - 0.5) * 0.3; E.pos[i * 3 + 1] = 0.25; E.pos[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
        E.v[i].set((Math.random() - 0.5) * 0.3, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3);
      }
      E.v[i].x += Math.sin(t * 3 + i) * dt * 0.4;
      E.pos[i * 3] += E.v[i].x * dt; E.pos[i * 3 + 1] += E.v[i].y * dt; E.pos[i * 3 + 2] += E.v[i].z * dt;
    }
    this.emberPts.geometry.attributes.position.needsUpdate = true;
    if (k > 0.5 && Math.random() < dt * 2) this.puff(0.25);
    // smoke
    for (const s of this.smoke) {
      s.t += dt;
      s.sp.position.addScaledVector(s.v, dt);
      s.sp.scale.setScalar(s.size * (1 + s.t * 0.9));
      s.sp.material.opacity = s.op * Math.max(0, 1 - s.t / s.life);
    }
    for (const s of this.smoke.filter((x) => x.t >= x.life)) { this.scene.remove(s.sp); s.sp.material.dispose(); }
    this.smoke = this.smoke.filter((x) => x.t < x.life);
    // the sitters: breathing, rubbing their hands, looking about now and then
    for (const s of this.sitters.values()) {
      const m = s.model, ph = s.ph;
      m.torso.rotation.x = 0.28 + 0.015 * Math.sin(t * 1.6 + ph);
      m.neck.rotation.y = 0.35 * Math.sin(t * 0.23 + ph) * Math.max(0, Math.sin(t * 0.11 + ph * 3));
      m.neck.rotation.x = 0.12 + 0.05 * Math.sin(t * 0.7 + ph);
      for (const a of m.arms) {
        a.fore.rotation.x = -1.05 + 0.12 * Math.sin(t * 5 + ph + (a.s > 0 ? Math.PI : 0)) * k;
        a.up.rotation.z = a.s * (0.18 + 0.05 * Math.sin(t * 5 + ph) * k);
      }
    }
  }

  puff(op) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, color: 0x6a6a70, transparent: true, depthWrite: false, opacity: op }));
    sp.position.set((Math.random() - 0.5) * 0.3, 0.35, (Math.random() - 0.5) * 0.3);
    this.scene.add(sp);
    this.smoke.push({ sp, t: 0, life: 2.5 + Math.random() * 1.5, v: new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.55 + Math.random() * 0.3, (Math.random() - 0.5) * 0.2), size: 0.4, op });
  }

  /** Draw it: a slow drift round the fire, with the fire to the right of the menu. */
  render(renderer, aspect) {
    const t = this.time, cam = this.camera;
    if (cam.aspect !== aspect) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
    const ang = 0.35 + Math.sin(t * 0.05) * 0.18;
    const d = 5.2 + Math.sin(t * 0.07) * 0.3;
    cam.position.set(Math.sin(ang) * d, 1.65 + Math.sin(t * 0.09) * 0.12, Math.cos(ang) * d);
    const right = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
    cam.lookAt(new THREE.Vector3(0, 0.6, 0).addScaledVector(right, -1.3 * (aspect > 1.2 ? 1 : 0.15)));
    renderer.clear();
    renderer.render(this.scene, cam);
  }
}
