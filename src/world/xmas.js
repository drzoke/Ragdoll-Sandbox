import * as THREE from 'three';
import { mergeGeometries } from './build.js';
import { batch } from '../ragdoll/batcher.js';

/**
 * Christmas (December, or whenever "Christmas decorations" is on in Settings): snow falling
 * around you (not indoors), snow lying on the ground, a Santa hat on everyone (ragdolls, zombies,
 * players, the merchant and the Big Brute) and a decorated Christmas tree with presents on every
 * map, the Dead Field included.
 */

// ---------------------------------------------------------------- materials
const M = {
  red: new THREE.MeshStandardMaterial({ color: 0xc8182a, roughness: 0.85 }),
  fur: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 1 }),
  needles: new THREE.MeshStandardMaterial({ color: 0x1f5a2e, roughness: 0.9, flatShading: true }),
  needlesSnow: new THREE.MeshStandardMaterial({ color: 0xeef3f7, roughness: 0.95, flatShading: true }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.95 }),
  pot: new THREE.MeshStandardMaterial({ color: 0x8a1c22, roughness: 0.6 }),
  star: new THREE.MeshStandardMaterial({ color: 0xffd95a, emissive: 0xffb820, emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.4 }),
  ballRed: new THREE.MeshStandardMaterial({ color: 0xd01c2a, roughness: 0.22, metalness: 0.55 }),
  ballGold: new THREE.MeshStandardMaterial({ color: 0xe0b040, roughness: 0.22, metalness: 0.7 }),
  ballBlue: new THREE.MeshStandardMaterial({ color: 0x2a5fd6, roughness: 0.22, metalness: 0.55 }),
  ballSilver: new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.18, metalness: 0.8 }),
  bulbA: new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffc860, emissiveIntensity: 2.5 }),
  bulbB: new THREE.MeshStandardMaterial({ color: 0xffd0d0, emissive: 0xff4050, emissiveIntensity: 2.5 }),
  bulbC: new THREE.MeshStandardMaterial({ color: 0xd0e8ff, emissive: 0x50a0ff, emissiveIntensity: 2.5 }),
  giftA: new THREE.MeshStandardMaterial({ color: 0x2f7d3c, roughness: 0.6 }),
  giftB: new THREE.MeshStandardMaterial({ color: 0xb8212e, roughness: 0.6 }),
  giftC: new THREE.MeshStandardMaterial({ color: 0x2a4f9e, roughness: 0.6 }),
  ribbon: new THREE.MeshStandardMaterial({ color: 0xf0d060, roughness: 0.4, metalness: 0.3 }),
};
export const XMAS_MATERIALS = M;
const P = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)) });

// ---------------------------------------------------------------- the Santa hat
let hatGeo = null;
/** The hat's two shapes (red cone with a drooping tip, white fur band and pom-pom), sized for a ragdoll's head. Faces +Z, droops back. */
function hatGeometry() {
  if (hatGeo) return hatGeo;
  const cone = new THREE.ConeGeometry(0.108, 0.26, 16, 8, true);
  cone.translate(0, 0.13, 0);
  // the tip flops over backwards
  const pos = cone.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), u = y / 0.26;
    pos.setZ(i, pos.getZ(i) - u * u * 0.13);
    pos.setY(i, y * (1 - u * 0.22));
  }
  cone.computeVertexNormals();
  const tip = new THREE.Vector3(0, 0.26 * 0.78, -0.13);
  const band = new THREE.TorusGeometry(0.106, 0.03, 8, 22).rotateX(Math.PI / 2);
  const pom = new THREE.SphereGeometry(0.038, 10, 8).translate(tip.x, tip.y - 0.01, tip.z - 0.01);
  hatGeo = { red: mergeGeometries([P(cone)]), white: mergeGeometries([P(band), P(pom)]) };
  return hatGeo;
}

/**
 * Put a Santa hat on something. parent: the head's joint or group; at: where the top of the head
 * is (in parent space); scale: 1 for a ragdoll's head; yaw: Math.PI for models facing -Z;
 * root: batch it with the ragdolls (instanced) under this root. Returns the hat (a Group).
 */
export function addHat(parent, { at = [0, 0.07, -0.012], scale = 1, yaw = 0, tilt = -0.25, root = null } = {}) {
  const g = hatGeometry();
  const hat = new THREE.Group();
  hat.position.set(...at); hat.rotation.set(tilt, yaw, 0, 'YXZ'); hat.scale.setScalar(scale);
  for (const [geo, mat] of [[g.red, M.red], [g.white, M.fur]]) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    hat.add(m);
    if (root) batch(m, root);
  }
  hat.userData.xmasHat = true;
  parent.add(hat);
  return hat;
}

// ---------------------------------------------------------------- the tree
/** A decorated Christmas tree (about 3.4 m) with lights, baubles, a star and presents. Returns { root, star, bulbs }. */
export function buildTree(seed = 1) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const root = new THREE.Group();
  const layers = [[1.3, 1.25, 0.95], [1.05, 1.1, 1.55], [0.8, 0.95, 2.1], [0.55, 0.8, 2.6], [0.32, 0.6, 3.0]];
  const needles = [], snow = [];
  for (const [r, h, y] of layers) {
    needles.push(P(new THREE.ConeGeometry(r, h, 11, 1), 0, y, 0, 0, rnd() * 3));
    snow.push(P(new THREE.ConeGeometry(r * 0.55, h * 0.32, 11, 1), 0, y + h * 0.36, 0, 0, rnd() * 3));
  }
  const balls = { ballRed: [], ballGold: [], ballBlue: [], ballSilver: [] }, keys = Object.keys(balls);
  for (let i = 0; i < 34; i++) {
    const L = layers[Math.floor(rnd() * 4)];
    const [r, h, y] = L, v = rnd() * 0.8 + 0.05;          // how far down the cone
    const a = rnd() * Math.PI * 2, rr = r * v + 0.04;
    balls[keys[i % 4]].push(P(new THREE.SphereGeometry(0.065, 10, 8), Math.cos(a) * rr, y + h / 2 - h * v - 0.02, Math.sin(a) * rr));
  }
  // a string of lights spiralling down
  const bulbs = { bulbA: [], bulbB: [], bulbC: [] }, bk = Object.keys(bulbs);
  for (let i = 0; i < 60; i++) {
    const u = i / 60, y = 3.05 - u * 2.55;
    const r = 0.15 + u * 1.2;
    const a = u * Math.PI * 2 * 4.5;
    bulbs[bk[i % 3]].push(P(new THREE.SphereGeometry(0.03, 6, 5), Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const parts = [
    [M.trunk, [P(new THREE.CylinderGeometry(0.13, 0.16, 0.7, 10), 0, 0.35, 0)]],
    [M.pot, [P(new THREE.CylinderGeometry(0.34, 0.27, 0.34, 14), 0, 0.17, 0)]],
    [M.needles, needles], [M.needlesSnow, snow],
    ...keys.map((k) => [M[k], balls[k]]), ...bk.map((k) => [M[k], bulbs[k]]),
  ];
  // presents underneath
  const gifts = { giftA: [], giftB: [], giftC: [] }, ribbon = [];
  const spots = [[0.85, 0.35, 0.4], [-0.75, 0.6, 0.32], [0.3, -0.9, 0.36], [-0.5, -0.6, 0.28], [1.0, -0.4, 0.24], [-1.05, 0.05, 0.3]];
  spots.forEach(([x, z, sz], i) => {
    const yaw = rnd() * 1.5, h = sz * (0.8 + rnd() * 0.5);
    gifts[['giftA', 'giftB', 'giftC'][i % 3]].push(P(new THREE.BoxGeometry(sz, h, sz), x, h / 2, z, 0, yaw));
    ribbon.push(P(new THREE.BoxGeometry(sz + 0.01, h + 0.01, 0.05), x, h / 2, z, 0, yaw), P(new THREE.BoxGeometry(0.05, h + 0.01, sz + 0.01), x, h / 2, z, 0, yaw));
    ribbon.push(P(new THREE.TorusGeometry(0.05, 0.016, 5, 10), x, h + 0.03, z, 0, yaw));
  });
  parts.push(...Object.keys(gifts).map((k) => [M[k], gifts[k]]), [M.ribbon, ribbon]);
  for (const [mat, items] of parts) {
    if (!items.length) continue;
    const m = new THREE.Mesh(mergeGeometries(items), mat);
    m.castShadow = mat !== M.bulbA && mat !== M.bulbB && mat !== M.bulbC; m.receiveShadow = true;
    root.add(m);
  }
  // the star on top
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.08 : 0.2; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const starGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 1 });
  starGeo.center();
  const star = new THREE.Mesh(starGeo, M.star);
  star.position.y = 3.42;
  root.add(star);
  return { root, star };
}

// ---------------------------------------------------------------- falling snow
function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,.75)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** Snowflakes in a box that moves with the camera; they fall, drift and wrap around (all on the GPU). */
class Snowfall {
  constructor(scene) {
    this.box = new THREE.Vector3(44, 22, 44);
    this.uniforms = {
      uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: this.box },
      uSize: { value: 0.09 }, uScale: { value: 400 }, uOpacity: { value: 0.9 }, uMap: { value: flakeTexture() }, uFar: { value: 24 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uTime, uSize, uScale, uFar; uniform vec3 uCenter, uBox;
        attribute float aRand;
        varying float vFade;
        void main() {
          vec3 p = position * uBox;
          p.y -= uTime * (0.7 + aRand * 0.6);
          p.x += sin(uTime * 0.55 + aRand * 23.0) * 0.6 + uTime * 0.25;
          p.z += cos(uTime * 0.43 + aRand * 17.0) * 0.6;
          vec3 lo = uCenter - uBox * vec3(0.5, 0.35, 0.5);
          p = lo + mod(p - lo, uBox);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          vFade = clamp(1.0 - (length(p - uCenter) - uFar * 0.6) / (uFar * 0.4), 0.0, 1.0) * clamp((d - 0.9) * 1.2, 0.0, 1.0);
          gl_PointSize = uSize * (0.7 + aRand * 0.6) * uScale / max(d, 0.1);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform float uOpacity;
        varying float vFade;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), t.a * uOpacity * vFade);
          if (gl_FragColor.a < 0.02) discard;
        }`,
    });
    this.scene = scene;
    this.points = null;
    this.setCount(3000);
  }

  setCount(n) {
    if (this.points && this.n === n) return;
    this.n = n;
    if (this.points) { this.scene.remove(this.points); this.points.geometry.dispose(); }
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random(); pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.random(); rnd[i] = Math.random(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.scene.add(this.points);
  }
}

/** Patchy snow lying on the ground: a soft white noise texture over a big plane just above y = 0. */
function snowGroundTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  // soft white blobs (wrapped at the edges so it tiles)
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 8 + Math.random() * 34, a = 0.18 + Math.random() * 0.3;
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      grd.addColorStop(0, `rgba(255,255,255,${a})`); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- the Big Brute's Santa suit
const SUIT = {
  boot: new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.55 }),
  buckle: new THREE.MeshStandardMaterial({ color: 0xe8b64a, roughness: 0.3, metalness: 0.85 }),
  beard: new THREE.MeshStandardMaterial({ color: 0xeeeae2, roughness: 1, flatShading: true }),
};
/**
 * Dress the Brute for Christmas (once; on: whether it's wearing it): a red coat with a white fur
 * hem, collar, front strip and cuffs, red trousers, a black belt with a gold buckle, black boots,
 * a big white beard and moustache, and a Santa hat. The suit's pieces are hit targets like the rest of it.
 */
export function dressBrute(model, BM, on = true) {
  if (!model.suit) {
    const bp = (geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)) });
    const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
    const cap = (r, len, s = 12) => new THREE.CapsuleGeometry(r, len, 4, s);
    const ring = (r, t) => new THREE.TorusGeometry(r, t, 7, 22).rotateX(Math.PI / 2);
    const meshes = [];
    const part = (parent, byMat, zone) => {
      for (const [mat, geos] of byMat) {
        if (!geos.length) continue;
        const m = new THREE.Mesh(mergeGeometries(geos), mat);
        m.castShadow = true; m.receiveShadow = true;
        m.userData.brute = model; m.userData.zone = zone;
        parent.add(m); meshes.push(m);
      }
    };
    const k = 1.06;   // the coat sits just over the body
    // the coat over the torso (same shapes as the body, a little bigger)
    const coat = [
      [0, 0.28, -0.02, 0.46, 0.36, 0.39], [0, 0.78, 0.02, 0.7316, 0.4836, 0.5084],
      [0.27, 0.86, -0.38, 0.315, 0.216, 0.165], [-0.27, 0.86, -0.38, 0.315, 0.216, 0.165],
      [0, 1.06, 0.12, 0.546, 0.231, 0.357], [0, 0.72, 0.34, 0.532, 0.399, 0.228],
    ];
    // where the front of the coat is (x = 0) at a height, for the fur strip down the middle
    const front = (y) => {
      let z = 0;
      for (const [cx, cy, cz, rx, ry, rz] of coat) {
        const u = 1 - (cx / (rx * k)) ** 2 - ((y - cy) / (ry * k)) ** 2;
        if (u > 0) z = Math.min(z, cz - rz * k * Math.sqrt(u));
      }
      return z;
    };
    const strip = [];
    for (let y = -0.02; y <= 1.0; y += 0.045) strip.push(bp(ball(0.07, 10, 6), 0, y, front(y) + 0.008, 0, 0, 0, 1.25, 1, 0.5));
    part(model.spine, [
      [M.red, coat.map(([cx, cy, cz, rx, ry, rz], i) => bp(ball(1, 18, 12), cx, cy, cz, i === 2 || i === 3 ? 0.2 : 0, 0, 0, rx * k, ry * k, rz * k))],
      [M.fur, [
        bp(ring(0.43, 0.085), 0, -0.07, -0.02, 0, 0, 0, 1.12, 1, 0.98),        // hem
        bp(ring(0.25, 0.085), 0, 1.13, -0.25, -0.35, 0, 0, 1.15, 1, 1),         // collar
        ...strip,
      ]],
    ], 'body');
    part(model.hips, [[SUIT.buckle, [bp(new THREE.BoxGeometry(0.24, 0.18, 0.03), 0, 0.22, -0.395)]], [SUIT.boot, [bp(new THREE.BoxGeometry(0.1, 0.08, 0.035), 0, 0.22, -0.41)]]], 'body');
    // sleeves and cuffs, boots
    for (const s of [1, -1]) {
      const A = model.arms[s > 0 ? 'R' : 'L'], L = model.legs[s > 0 ? 'R' : 'L'];
      part(A.sh, [[M.red, [bp(ball(0.34), 0.04 * s, 0.05, 0, 0, 0, 0, 1.05 * k, k, k), bp(cap(0.22 * k, 0.36), 0.02 * s, -0.36, 0, 0, 0, 0, 1.1, 1, 1.05)]]], 'body');
      part(A.elbow, [
        [M.red, [bp(cap(0.2 * k, 0.18), 0, -0.14, 0), bp(cap(0.25 * k, 0.1), 0, -0.34, -0.01, 0, 0, 0, 1.05, 1, 1)]],
        [M.fur, [bp(ring(0.255, 0.075), 0, -0.6, -0.01, 0, 0, 0, 1.05, 1, 1)]],
      ], 'body');
      part(L.knee, [
        [SUIT.boot, [bp(cap(0.2, 0.14), 0, -0.52, 0.01)]],
        [M.fur, [bp(ring(0.205, 0.06), 0, -0.3, 0.01)]],
      ], 'body');
      part(L.ankle, [[SUIT.boot, [bp(new THREE.BoxGeometry(0.37, 0.18, 0.59), 0, -0.02, -0.1), bp(ball(0.14, 8, 6), 0, 0.02, 0.1)]]], 'body');
    }
    // the beard (on the jaw, so it swings when it roars), moustache, sideburns and bushy eyebrows
    part(model.jaw, [[SUIT.beard, [
      bp(ball(0.24, 10, 8), 0, -0.2, -0.3, 0, 0, 0, 1.05, 1.25, 0.6),
      bp(ball(0.15, 8, 6), 0.17, -0.1, -0.23, 0, 0, 0, 0.8, 1.2, 0.9), bp(ball(0.15, 8, 6), -0.17, -0.1, -0.23, 0, 0, 0, 0.8, 1.2, 0.9),
      bp(ball(0.14, 8, 6), 0.1, -0.38, -0.31), bp(ball(0.14, 8, 6), -0.1, -0.38, -0.31),
      bp(new THREE.ConeGeometry(0.17, 0.34, 8), 0, -0.52, -0.3, Math.PI, 0, 0),
    ]]], 'body');
    part(model.neck, [[SUIT.beard, [
      bp(ball(0.09, 8, 6), 0.085, 0.1, -0.275, 0, 0, -0.35, 1.35, 0.55, 0.6), bp(ball(0.09, 8, 6), -0.085, 0.1, -0.275, 0, 0, 0.35, 1.35, 0.55, 0.6),
      bp(new THREE.BoxGeometry(0.06, 0.24, 0.22), 0.215, 0.16, -0.1), bp(new THREE.BoxGeometry(0.06, 0.24, 0.22), -0.215, 0.16, -0.1),
      bp(new THREE.BoxGeometry(0.15, 0.05, 0.06), 0.11, 0.34, -0.32, 0, 0, -0.15), bp(new THREE.BoxGeometry(0.15, 0.05, 0.06), -0.11, 0.34, -0.32, 0, 0, 0.15),
    ]]], 'head');
    const hat = addHat(model.neck, { at: [0, 0.43, -0.03], scale: 2.4, yaw: Math.PI, tilt: -0.2 });
    // the abs and the wounds on the chest would poke through the coat
    const under = [];
    for (const [j, mats] of [[model.spine, [BM.skinDark, BM.wound]], ...Object.values(model.arms).flatMap((a) => [[a.sh, [BM.wound]], [a.elbow, [BM.skinDark]]]), ...Object.values(model.legs).map((l) => [l.hip, [BM.wound]])]) {
      for (const m of j.children) if (m.isMesh && mats.includes(m.material)) under.push(m);
    }
    model.suit = { meshes, hat, under, colors: { trousers: BM.trousers.color.getHex(), belt: BM.belt.color.getHex() } };
  }
  const S = model.suit;
  if (S.on === on) return;
  S.on = on;
  for (const m of S.meshes) m.visible = on;
  S.hat.visible = on;
  for (const m of S.under) m.visible = !on;
  // the suit's pieces are hit targets only while it's on
  model.meshes = model.meshes.filter((m) => !S.meshes.includes(m));
  if (on) model.meshes.push(...S.meshes);
  BM.trousers.color.setHex(on ? 0xb3172a : S.colors.trousers);
  BM.belt.color.setHex(on ? 0x141110 : S.colors.belt);
}

// ---------------------------------------------------------------- the season
/** Where each map's tree goes: [x, y, z, yaw]. */
const TREE_SPOTS = { range: [-9, 0, 2, 0.3], tower: [-7.5, 0.12, 13.5, 0.2], cemetery: [5.5, 0, -6.5, 0], highway: [-2, 0, -17, 0] };
const FLAKES = { minimum: 900, verylow: 1300, low: 2000, medium: 3200, high: 4500, ultra: 5500 };

export class Christmas {
  /** get: { ragdolls() (the list), avatars() (other players' figures), merchant(), brute() (the boss's model, if any) } */
  constructor({ scene, camera, map, settings, brute, get }) {
    this.scene = scene; this.camera = camera; this.map = map; this.settings = settings;
    this.BM = brute; this.get = get;
    this.on = settings.get('christmas') !== false;
    this.snow = new Snowfall(scene);
    this.hats = [];         // hats on things that stay around (players' figures, the merchant)
    this.time = 0; this.indoorT = 0; this.indoors = false; this.snowAlpha = 1;
    this.ray = new THREE.Raycaster(); this.ray.far = 40;
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.95, alphaMap: snowGroundTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.groundMat.alphaMap.repeat.set(36, 36);
    this.setQuality(settings.get('graphics'));
    settings.onChange((k, v) => {
      if (k === 'christmas') { this.on = v !== false; this.apply(); }
      if (k === 'graphics') this.setQuality(v);
    });
  }

  setQuality(level) { this.snow.setCount(FLAKES[level] || 3000); this.snow.uniforms.uScale.value = innerHeight * 0.55; }

  apply() {
    const on = this.on;
    this.snow.points.visible = on;
    for (const h of this.hats) { h.hat.visible = on; for (const m of h.hide || []) m.visible = !on; }
    if (this.deco) this.deco.visible = on;
    for (const r of this.get.ragdolls()) if (r.xmasHat) r.xmasHat.visible = on && !r.outfitHat;
    const b = this.get.brute?.();
    if (b?.suit) dressBrute(b, this.BM, on);
  }

  /** After a map is built: the tree and the snow on the ground (both go with the map when it unloads). */
  decorate(map) {
    const id = map.def?.id;
    const g = new THREE.Group();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0.012; ground.receiveShadow = true; ground.renderOrder = 1;
    g.add(ground);
    this.star = null; this.treeLight = null;
    const spot = TREE_SPOTS[id];
    if (spot) {
      const [x, y, z, yaw] = spot;
      const t = buildTree(id.length);
      t.root.position.set(x, y, z); t.root.rotation.y = yaw;
      g.add(t.root);
      this.star = t.star;
      const L = this.treeLight = new THREE.PointLight(0xffd8a0, 4, 7, 1.6);
      L.position.set(x, y + 2.2, z);
      g.add(L);
      map.solid(x, y + 1.6, z, 0.9, 3.2, 0.9, { surface: 'wood', body: 'xmas' });
      const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 3.2, 8), new THREE.MeshBasicMaterial({ visible: false }));
      pick.position.set(x, y + 1.6, z); pick.userData.surface = 'wood';
      g.add(pick); map.solidMeshes.push(pick);
    }
    map.add(g, { grime: false });
    this.deco = g;
    g.visible = this.on;
  }

  /** Every frame: hats on anyone new, the snow following you (and stopping indoors), twinkling lights. */
  update(dt) {
    this.time += dt;
    const on = this.on;
    // a hat for every ragdoll and zombie (over the helmet if it has one)
    for (const r of this.get.ragdolls()) {
      if (r.removed) continue;
      const helm = !!r.armor?.helmet;
      if (!r.xmasHat) { r.xmasHat = addHat(r.parts.head.group, { tilt: -0.3, root: r.root }); r.xmasHat.visible = on; r.xmasHelm = null; }
      // a hat of their own (outfits) stays on instead
      const own = !!r.outfitHat;
      if (own !== !!r.xmasOwn) { r.xmasOwn = own; r.xmasHat.visible = on && !own; }
      if (r.xmasHelm !== helm) {
        r.xmasHelm = helm;
        r.xmasHat.position.set(0, helm ? 0.098 : 0.07, helm ? -0.03 : -0.012);
        r.xmasHat.scale.setScalar(helm ? 1.2 : 1);
      }
    }
    // other players' figures: the hat takes the place of the cap
    for (const av of this.get.avatars?.() || []) {
      if (av.xmasHat || !av.meshes?.[5]) continue;
      const capM = av.meshes[5], p = capM.position;
      av.xmasHat = addHat(av.neck, { at: [p.x, p.y + 0.045, p.z - 0.01], tilt: -0.3, root: av.root });
      const h = { hat: av.xmasHat, hide: [capM, av.meshes[6]] };
      this.hats.push(h);
      av.xmasHat.visible = on; for (const m of h.hide) m.visible = !on;
    }
    if (this.hats.length > 24) this.hats = this.hats.filter((h) => h.hat.parent && h.hat.parent.parent);
    const mer = this.get.merchant?.();
    if (mer && !mer.xmasHat) {
      mer.xmasHat = addHat(mer.body, { at: [0, 1.73, 0.08], scale: 1.95, yaw: Math.PI, tilt: -0.3 });
      mer.xmasHat.visible = on;
      this.hats.push({ hat: mer.xmasHat });
    }
    const b = this.get.brute?.();
    if (b && !b.suit) dressBrute(b, this.BM, on);
    if (!on) return;
    // the snow: around the camera, faded out under a roof
    const cam = this.camera.getWorldPosition(_v);
    this.snow.uniforms.uCenter.value.copy(cam);
    this.snow.uniforms.uTime.value = this.time;
    this.indoorT -= dt;
    if (this.indoorT <= 0) {
      this.indoorT = 0.25;
      this.ray.set(cam, UP);
      this.indoors = this.ray.intersectObjects(this.map.solidMeshes, false).length > 0;
    }
    this.snowAlpha += ((this.indoors || this.hold ? 0 : 1) - this.snowAlpha) * Math.min(1, dt * 3);
    this.snow.uniforms.uOpacity.value = 0.9 * this.snowAlpha;
    this.snow.points.visible = this.snowAlpha > 0.01;
    // the tree: twinkling lights and a turning star
    const tw = (k) => 1.4 + 1.6 * (0.5 + 0.5 * Math.sin(this.time * 2.2 + k));
    M.bulbA.emissiveIntensity = tw(0); M.bulbB.emissiveIntensity = tw(2.1); M.bulbC.emissiveIntensity = tw(4.2);
    if (this.star) this.star.rotation.y += dt * 0.8;
    if (this.treeLight) this.treeLight.intensity = 3.4 + 0.6 * Math.sin(this.time * 2.2);
  }
}
const _v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
