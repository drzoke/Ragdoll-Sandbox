import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Models for the chainsaw, the minigun, the bow (and its arrows) and the snowball. Each faces -Z
 * (forward, into the screen) with the right hand's grip at the origin unless noted.
 */

const std = (color, roughness = 0.6, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
};

// ------------------------------------------------------------------ chainsaw
/**
 * A gas chainsaw: orange engine housing with the rear handle (right hand) and a wrap-around front
 * handle (left hand), a long guide bar and a chain that runs round it (chain.offset moves it).
 */
export function buildChainsaw() {
  const M = {
    orange: std(0xe5641c, 0.5, 0.05),
    black: std(0x1a1b1e, 0.7, 0.1),
    dark: std(0x33363b, 0.45, 0.6),
    bar: std(0x9ea4aa, 0.3, 0.9),
    chain: std(0x2a2b2e, 0.35, 0.85),
    white: std(0xeeeeee, 0.6),
    blood: new THREE.MeshStandardMaterial({ color: 0x5a0606, roughness: 0.25, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
  const root = new THREE.Group(); root.name = 'Chainsaw';
  const body = new THREE.Group(); root.add(body);
  // rear handle: the grip runs front to back, closed by a loop underneath
  body.add(mesh(new RoundedBoxGeometry(0.03, 0.034, 0.12, 2, 0.01), M.black, 0, 0, 0.02));
  body.add(mesh(new RoundedBoxGeometry(0.028, 0.06, 0.024, 2, 0.008), M.black, 0, -0.035, 0.075));
  body.add(mesh(new RoundedBoxGeometry(0.028, 0.03, 0.11, 2, 0.008), M.black, 0, -0.06, 0.03));
  body.add(mesh(new THREE.BoxGeometry(0.008, 0.018, 0.03), M.dark, 0, -0.022, -0.005));         // trigger
  // engine housing
  const hx = -0.02, hz = -0.13;
  body.add(mesh(new RoundedBoxGeometry(0.11, 0.12, 0.2, 3, 0.022), M.orange, hx, -0.05, hz));
  body.add(mesh(new RoundedBoxGeometry(0.112, 0.05, 0.16, 2, 0.015), M.black, hx, 0.012, hz - 0.01));   // top cover
  for (let i = 0; i < 5; i++) body.add(mesh(new THREE.BoxGeometry(0.003, 0.03, 0.1), M.dark, hx + 0.057, -0.05 + (i - 2) * 0.008, hz + 0.02, 0, 0, 0));
  body.add(mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.02, 18).rotateZ(Math.PI / 2), M.dark, hx - 0.064, -0.05, hz + 0.02));   // starter
  body.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8).rotateZ(Math.PI / 2), M.black, hx - 0.08, -0.05, hz + 0.02));    // pull cord handle
  body.add(mesh(new THREE.BoxGeometry(0.004, 0.022, 0.12), M.white, hx + 0.056, -0.015, hz));          // stripe
  body.add(mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.03, 10), M.dark, hx + 0.02, -0.1, hz - 0.06));   // exhaust
  // front wrap handle: a loop of tube over the top and down the left side
  const loop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(hx + 0.06, -0.1, hz - 0.03), new THREE.Vector3(hx + 0.065, 0.02, hz - 0.03), new THREE.Vector3(hx + 0.02, 0.07, hz - 0.035),
    new THREE.Vector3(hx - 0.05, 0.06, hz - 0.04), new THREE.Vector3(hx - 0.085, 0.0, hz - 0.045), new THREE.Vector3(hx - 0.08, -0.08, hz - 0.045),
  ]);
  body.add(mesh(new THREE.TubeGeometry(loop, 24, 0.011, 8), M.black));
  // chain brake guard in front of the front handle
  body.add(mesh(new RoundedBoxGeometry(0.1, 0.07, 0.008, 2, 0.003), M.black, hx, 0.035, hz - 0.075, -0.25));
  // guide bar: flat steel plate with a rounded tip, sticking out the front
  const barLen = 0.42, barH = 0.056, by = -0.065, bz0 = hz - 0.09;
  const bar = new THREE.Group();
  bar.position.set(hx + 0.062, by, bz0 + 0.06);
  body.add(bar);
  const plate = mesh(new THREE.BoxGeometry(0.006, barH, barLen), M.bar, 0, 0, -barLen / 2);
  const tip = mesh(new THREE.CylinderGeometry(barH / 2, barH / 2, 0.006, 20).rotateZ(Math.PI / 2), M.bar, 0, 0, -barLen);
  const bloodPlate = mesh(new THREE.BoxGeometry(0.0075, barH * 0.9, barLen * 0.75), M.blood, 0, 0, -barLen * 0.6);
  bar.add(plate, tip, bloodPlate);
  // the chain: teeth that run along the top edge, round the tip and back underneath
  const teeth = [];
  const tg = new THREE.BoxGeometry(0.01, 0.01, 0.014);
  const N = 44, r = barH / 2 + 0.004;
  const loopLen = barLen * 2 + Math.PI * r;
  const placeTooth = (t, m) => {
    let d = ((t % 1) + 1) % 1 * loopLen;
    if (d < barLen) { m.position.set(0, r, -d); m.rotation.set(0, 0, 0); return; }
    d -= barLen;
    if (d < Math.PI * r) { const a = d / r; m.position.set(0, Math.cos(a) * r, -barLen - Math.sin(a) * r); m.rotation.set(-a, 0, 0); return; }
    d -= Math.PI * r;
    m.position.set(0, -r, -barLen + d); m.rotation.set(Math.PI, 0, 0);
  };
  for (let i = 0; i < N; i++) { const m = new THREE.Mesh(tg, M.chain); bar.add(m); teeth.push(m); }
  const chain = { offset: 0, set(o) { this.offset = o; for (let i = 0; i < N; i++) placeTooth(i / N + o, teeth[i]); } };
  chain.set(0);
  // where the hands go, and the tip and the middle of the bar (for the cut)
  const rearGrip = new THREE.Object3D(); rearGrip.position.set(0, 0, 0.02); body.add(rearGrip);
  const frontGrip = new THREE.Object3D(); frontGrip.position.set(hx - 0.085, 0.0, hz - 0.045); body.add(frontGrip);
  const barTip = new THREE.Object3D(); barTip.position.set(0, 0, -barLen); bar.add(barTip);
  const barMid = new THREE.Object3D(); barMid.position.set(0, 0, -barLen * 0.5); bar.add(barMid);
  const exhaust = new THREE.Object3D(); exhaust.position.set(hx + 0.02, -0.12, hz - 0.06); body.add(exhaust);
  for (const o of root.children) o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  return { root, body, bar, chain, rearGrip, frontGrip, barTip, barMid, exhaust, materials: M, bloodMat: M.blood };
}

// ------------------------------------------------------------------ minigun
/**
 * A six-barrel rotary gun carried at the hip: a cluster of barrels (barrels.rotation.z spins
 * them), the motor housing, a top carry handle (left hand), a rear spade grip (right hand) and an
 * ammo box on the left with a belt feeding in.
 */
export function buildMinigun() {
  const M = {
    gun: std(0x2b2d31, 0.42, 0.75),
    dark: std(0x17181a, 0.55, 0.5),
    olive: std(0x4c5434, 0.75, 0.1),
    brass: std(0xc9a14a, 0.3, 0.9),
    hot: std(0x2b2d31, 0.42, 0.75, { emissive: 0xff4a10, emissiveIntensity: 0 }),
  };
  const root = new THREE.Group(); root.name = 'Minigun';
  // spade grip at the back (origin), motor housing in front of it
  root.add(mesh(new RoundedBoxGeometry(0.03, 0.09, 0.03, 2, 0.008), M.dark, 0, -0.02, 0.02));
  root.add(mesh(new RoundedBoxGeometry(0.11, 0.11, 0.2, 3, 0.02), M.gun, 0, 0.04, -0.1));
  root.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 16).rotateX(Math.PI / 2), M.dark, 0, 0.04, -0.22));
  // carry handle on top
  const handle = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.09, -0.06), new THREE.Vector3(0, 0.15, -0.1), new THREE.Vector3(0, 0.155, -0.2), new THREE.Vector3(0, 0.1, -0.24)]);
  root.add(mesh(new THREE.TubeGeometry(handle, 16, 0.011, 8), M.dark));
  // barrels
  const barrels = new THREE.Group();
  barrels.position.set(0, 0.04, -0.26);
  root.add(barrels);
  const L = 0.5;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    barrels.add(mesh(new THREE.CylinderGeometry(0.009, 0.009, L, 8).rotateX(Math.PI / 2), M.hot, Math.cos(a) * 0.028, Math.sin(a) * 0.028, -L / 2));
  }
  for (const z of [-0.04, -0.25, -0.46]) barrels.add(mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 16).rotateX(Math.PI / 2), M.gun, 0, 0, z));
  barrels.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, L, 8).rotateX(Math.PI / 2), M.dark, 0, 0, -L / 2));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.04, -0.26 - L - 0.01); root.add(muzzle);
  // ammo box and feed chute on the left, with a belt of rounds
  root.add(mesh(new RoundedBoxGeometry(0.1, 0.13, 0.16, 2, 0.01), M.olive, -0.12, -0.04, -0.12));
  const chute = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.09, 0.03, -0.12), new THREE.Vector3(-0.07, 0.08, -0.16), new THREE.Vector3(-0.03, 0.08, -0.2)]);
  root.add(mesh(new THREE.TubeGeometry(chute, 12, 0.018, 8), M.dark));
  const belt = new THREE.Group();
  for (let i = 0; i < 6; i++) belt.add(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.04, 6).rotateZ(Math.PI / 2), M.brass, -0.12 + i * 0.006, 0.035 + i * 0.008, -0.12 - i * 0.012));
  root.add(belt);
  const rearGrip = new THREE.Object3D(); rearGrip.position.set(0, -0.02, 0.02); root.add(rearGrip);
  const topGrip = new THREE.Object3D(); topGrip.position.set(0, 0.155, -0.15); root.add(topGrip);
  const eject = new THREE.Object3D(); eject.position.set(0.06, 0.02, -0.14); root.add(eject);
  for (const o of root.children) o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  return { root, barrels, muzzle, rearGrip, topGrip, eject, materials: M, hotMat: M.hot };
}

// ------------------------------------------------------------------ bow and arrows
const ARROW_MAT = {
  shaft: std(0x9a7448, 0.6),
  head: std(0x5a5f66, 0.35, 0.85),
  fletch: std(0xd23a2a, 0.8, 0, { side: THREE.DoubleSide }),
  fletch2: std(0xf2efe6, 0.8, 0, { side: THREE.DoubleSide }),
};
export const BOW_MATERIALS = ARROW_MAT;
let arrowGeo = null;
/** One arrow, 0.75 m: point at -Z (0, 0, -0.75 is the tip), nock at the origin. Geometries are shared. */
export function buildArrow() {
  if (!arrowGeo) {
    arrowGeo = {
      shaft: new THREE.CylinderGeometry(0.0042, 0.0042, 0.72, 6).rotateX(Math.PI / 2).translate(0, 0, -0.36),
      head: new THREE.ConeGeometry(0.0085, 0.045, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.74),
      fletch: new THREE.PlaneGeometry(0.018, 0.08).translate(0.009, 0, -0.06),
      nock: new THREE.CylinderGeometry(0.005, 0.005, 0.014, 6).rotateX(Math.PI / 2).translate(0, 0, 0.004),
    };
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(arrowGeo.shaft, ARROW_MAT.shaft), new THREE.Mesh(arrowGeo.head, ARROW_MAT.head), new THREE.Mesh(arrowGeo.nock, ARROW_MAT.fletch2));
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(arrowGeo.fletch, i ? ARROW_MAT.fletch2 : ARROW_MAT.fletch);
    f.rotation.z = (i / 3) * Math.PI * 2;
    g.add(f);
  }
  return g;
}

/**
 * A recurve bow held upright in the left hand (grip at the origin): the limbs bend back further as
 * it's drawn (setDraw(0..1)), and the string comes back to the nock point.
 */
export function buildBow() {
  const M = { wood: std(0x6b3f22, 0.55, 0.05), dark: std(0x2a1c12, 0.7), grip: std(0x1e1f22, 0.85), string: new THREE.LineBasicMaterial({ color: 0xe8e2d0 }) };
  const root = new THREE.Group(); root.name = 'Bow';
  root.add(mesh(new RoundedBoxGeometry(0.03, 0.12, 0.034, 2, 0.01), M.grip, 0, 0, 0));
  const limbs = [];
  for (const s of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(0, s * 0.055, 0); root.add(pivot);
    // a limb in a few segments curving back at the tip
    const pts = [];
    for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(new THREE.Vector3(0, s * u * 0.52, -0.08 * Math.sin(u * Math.PI * 0.55) + 0.06 * u * u * u)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const limb = mesh(new THREE.TubeGeometry(curve, 16, 0.011, 6), M.wood);
    limb.scale.set(1.5, 1, 1);
    pivot.add(limb);
    const tipPos = pts[6].clone();
    const tip = new THREE.Object3D(); tip.position.copy(tipPos); pivot.add(tip);
    limbs.push({ pivot, tip, s });
  }
  // the string: tip - nock - tip
  const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
  const string = new THREE.Line(sg, M.string);
  string.frustumCulled = false;
  root.add(string);
  const nock = new THREE.Object3D(); root.add(nock);
  const arrowRest = new THREE.Object3D(); arrowRest.position.set(-0.016, 0.01, 0); root.add(arrowRest);
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const bow = {
    root, limbs, string, nock, arrowRest, materials: M, draw: 0,
    setDraw(k, pull = 0.5) {
      this.draw = k;
      for (const l of limbs) l.pivot.rotation.x = l.s * k * 0.22;
      root.updateMatrixWorld(true);
      limbs[0].tip.getWorldPosition(_a); limbs[1].tip.getWorldPosition(_b);
      root.worldToLocal(_a); root.worldToLocal(_b);
      nock.position.set(0, 0.01, 0.09 + k * pull);
      const p = string.geometry.attributes.position;
      p.setXYZ(0, _a.x, _a.y, _a.z); p.setXYZ(1, nock.position.x, nock.position.y, nock.position.z); p.setXYZ(2, _b.x, _b.y, _b.z);
      p.needsUpdate = true;
    },
  };
  for (const o of root.children) o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  bow.setDraw(0);
  return bow;
}

// ------------------------------------------------------------------ snowball
export const SNOW_MAT = std(0xf4f7fb, 0.95);
let snowGeo = null;
/** A packed snowball, a little lumpy (radius 0.045). */
export function snowballGeometry() {
  if (snowGeo) return snowGeo;
  const g = new THREE.IcosahedronGeometry(0.045, 2), p = g.attributes.position, v = new THREE.Vector3();
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    let f = seen.get(key); if (f === undefined) { f = 0.9 + Math.random() * 0.18; seen.set(key, f); }
    v.multiplyScalar(f); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  snowGeo = g;
  return g;
}
export function buildSnowball() {
  const root = new THREE.Group(); root.name = 'Snowball';
  root.add(new THREE.Mesh(snowballGeometry(), SNOW_MAT));
  return { root };
}
