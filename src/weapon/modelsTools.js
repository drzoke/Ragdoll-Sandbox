import * as THREE from 'three';
import { box, tube, anchor } from './handtool.js';
import { buildGadget } from './grab.js';

// Models of the Alpha 1.2 items: the flamethrower, the crossbow (and its bolts), the gravity gun,
// the tranquilizer gun (and its darts), the pose tool and the trap kit. All face -Z (muzzle
// forward), sized for the first-person view (the toolbox previews scale them to fit).

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.2, ...o });
export const TOOL_MATERIALS = {
  steel: std(0x6c7178, { roughness: 0.35, metalness: 0.8 }),
  dark: std(0x24272b, { roughness: 0.6, metalness: 0.5 }),
  black: std(0x15171a, { roughness: 0.7, metalness: 0.2 }),
  red: std(0xa4221c, { roughness: 0.45, metalness: 0.35 }),
  yellow: std(0xd9a21b, { roughness: 0.5, metalness: 0.2 }),
  wood: std(0x6b4527, { roughness: 0.7, metalness: 0 }),
  brass: std(0xb08a3a, { roughness: 0.35, metalness: 0.85 }),
  rope: std(0xc7a76a, { roughness: 0.95, metalness: 0 }),
  orange: std(0xe0661a, { roughness: 0.45, metalness: 0.25 }),
  green: std(0x3f6b3a, { roughness: 0.6, metalness: 0.2 }),
  white: std(0xd8dde2, { roughness: 0.4, metalness: 0.05 }),
  pilot: new THREE.MeshStandardMaterial({ color: 0x5aa8ff, emissive: 0x3d8cff, emissiveIntensity: 2.2, roughness: 0.3 }),
  glowCyan: new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x40e0ff, emissiveIntensity: 1.6, roughness: 0.2 }),
  glowGreen: new THREE.MeshStandardMaterial({ color: 0x9dff9a, emissive: 0x30d060, emissiveIntensity: 1.2, roughness: 0.25 }),
  dart: std(0xff3b6b, { roughness: 0.6, metalness: 0 }),
};
const M = TOOL_MATERIALS;

/** Flamethrower: fuel tank under the gun, a long nozzle with a blue pilot flame. */
export function buildFlamethrower() {
  const root = new THREE.Group();
  box(root, 0.06, 0.08, 0.36, M.dark, 0, 0, 0);                    // body
  tube(root, 0.022, 0.5, M.steel, 0, 0.02, -0.4);                  // barrel
  tube(root, 0.034, 0.1, M.black, 0, 0.02, -0.66, 12, 0.03);       // nozzle shroud
  const tank = tube(root, 0.055, 0.3, M.red, 0, -0.095, -0.08, 16); // fuel tank
  tube(root, 0.058, 0.02, M.steel, 0, -0.095, -0.23); tube(root, 0.058, 0.02, M.steel, 0, -0.095, 0.07);
  box(root, 0.012, 0.04, 0.012, M.brass, 0.0, -0.03, -0.2);         // valve
  const valve = tube(root, 0.02, 0.012, M.yellow, 0.035, -0.04, -0.2, 10); valve.rotation.set(0, Math.PI / 2, 0);
  box(root, 0.035, 0.11, 0.045, M.black, 0, -0.08, 0.12, 0.25);    // grip
  box(root, 0.03, 0.08, 0.04, M.black, 0, -0.04, -0.33, -0.1);    // fore grip
  box(root, 0.05, 0.06, 0.16, M.dark, 0, 0.01, 0.24);              // stock block
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), M.pilot);
  pilot.position.set(0, -0.012, -0.72);
  root.add(pilot);
  const muzzle = anchor(root, 0, 0.02, -0.73);
  return { root, tank, pilot, muzzle, anchors: { grip: anchor(root, 0, -0.1, 0.13), fore: anchor(root, 0, -0.07, -0.33) } };
}

/** A crossbow bolt: a short shaft with a broad head and vanes (or a rope bolt: a hook and a yellow line spool). */
export function buildBolt(rope = false) {
  const g = new THREE.Group();
  tube(g, 0.006, 0.42, M.dark, 0, 0, -0.21, 6);
  const head = new THREE.Mesh(new THREE.ConeGeometry(rope ? 0.016 : 0.012, 0.05, rope ? 3 : 4).rotateX(-Math.PI / 2), rope ? M.brass : M.steel);
  head.position.z = -0.44; g.add(head);
  for (let i = 0; i < 3; i++) { const v = box(g, 0.002, 0.026, 0.06, rope ? M.yellow : M.red, 0, 0, -0.03); v.rotation.z = (i / 3) * Math.PI * 2; v.position.set(Math.sin(v.rotation.z) * 0.01, Math.cos(v.rotation.z) * 0.01, -0.03); }
  if (rope) tube(g, 0.012, 0.03, M.rope, 0, 0, -0.06, 8);
  return g;
}

/** Crossbow: a stock with a rail, a recurved prod across the front and a string. */
export function buildCrossbow() {
  const root = new THREE.Group();
  box(root, 0.05, 0.05, 0.5, M.wood, 0, 0, -0.05);                  // stock / tiller
  box(root, 0.04, 0.09, 0.16, M.wood, 0, -0.04, 0.24, 0.15);         // butt
  box(root, 0.03, 0.09, 0.04, M.black, 0, -0.07, 0.05, 0.3);         // grip
  box(root, 0.02, 0.012, 0.42, M.steel, 0, 0.031, -0.09);            // rail
  // the prod: two limbs that bend back (the string's ends follow them)
  const prod = new THREE.Group(); prod.position.set(0, 0.02, -0.3); root.add(prod);
  const limbs = [];
  for (const s of [1, -1]) {
    const L = new THREE.Group(); L.position.x = 0.02 * s; prod.add(L);
    const seg = box(L, 0.26, 0.022, 0.03, M.dark, 0.13 * s, 0, 0);
    seg.rotation.y = 0;
    limbs.push({ g: L, s, seg });
  }
  const tip = (s) => anchor(prod, 0.27 * s, 0, 0.02);
  const tips = [tip(1), tip(-1)];
  // the string: two thin boxes from each tip to the nock point (reshaped every frame)
  const strMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.9 });
  const strings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 1).translate(0, 0, 0.5), strMat); root.add(m); return m; });
  const nock = anchor(root, 0, 0.04, -0.05);
  box(root, 0.03, 0.02, 0.05, M.black, 0, 0.045, 0.05);              // trigger box / latch
  const spool = tube(root, 0.026, 0.028, M.rope, 0.045, -0.005, -0.18, 12); spool.rotation.set(0, Math.PI / 2, 0);
  const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 6, 16, Math.PI), M.steel);
  stirrup.position.set(0, 0.02, -0.33); stirrup.rotation.set(Math.PI / 2, 0, 0); root.add(stirrup);
  const bolt = buildBolt(false); bolt.position.set(0, 0.045, 0.0); root.add(bolt);
  const ropeBolt = buildBolt(true); ropeBolt.position.copy(bolt.position); ropeBolt.visible = false; root.add(ropeBolt);
  const muzzle = anchor(root, 0, 0.045, -0.45);
  const out = { root, prod, limbs, tips, strings, nock, bolt, ropeBolt, spool, muzzle, anchors: { grip: anchor(root, 0, -0.1, 0.07), fore: anchor(root, 0, -0.03, -0.18) } };
  out.setDraw = (k) => {
    // cocked: the limbs bend back and the string sits on the latch; loosed: straight across
    for (const l of limbs) l.g.rotation.y = -l.s * 0.32 * k;
    out.nock.position.z = -0.29 + 0.24 * k;
    root.updateMatrixWorld(true);
    const n = out.nock.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 2; i++) {
      const t = tips[i].getWorldPosition(new THREE.Vector3());
      const s = strings[i];
      root.worldToLocal(t); const nl = root.worldToLocal(n.clone());
      s.position.copy(t);
      s.scale.z = t.distanceTo(nl);
      s.lookAt(root.localToWorld(nl.clone()));
    }
  };
  out.setDraw(1);
  return out;
}

/** Gravity gun: the grab tool's body, in black and orange with a hot orange glow. */
export function buildGravGun() {
  const g = buildGadget();
  g.root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m === g.glowMat) return;
    const c = m.color?.getHex?.();
    if (m.emissive && m.emissive.getHex() !== 0) {
      const n = m.clone(); n.color.setHex(0xffb070); n.emissive.setHex(0xff7a1a); o.material = n;
    } else if (c === 0xd9dde2) {
      o.material = M.orange;
    } else if (c === 0x5b6067) o.material = M.dark;
  });
  g.glowMat = g.glowMat.clone(); g.glowMat.emissive.setHex(0xffa040); g.glowMat.color.setHex(0xffe0c0);
  g.core.material = g.glowMat;
  g.coils.forEach((c) => { c.material = c.material.clone(); c.material.emissive.setHex(0xff8a2a); c.material.color.setHex(0xd88a50); });
  g.strip.material = g.strip.material.clone(); g.strip.material.emissive.setHex(0xff7a1a);
  return g;
}

/** A tranquilizer dart: a needle, a little barrel and a pink tuft. */
export function buildDart() {
  const g = new THREE.Group();
  tube(g, 0.0012, 0.03, M.steel, 0, 0, -0.035, 5);
  tube(g, 0.006, 0.035, M.brass, 0, 0, -0.005, 8);
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.03, 8).rotateX(Math.PI / 2), M.dart);
  tuft.position.z = 0.025; g.add(tuft);
  return g;
}

/** Tranquilizer gun: a long-barrelled CO2 pistol with a dart in the breech. */
export function buildTranq() {
  const root = new THREE.Group();
  box(root, 0.032, 0.05, 0.16, M.green, 0, 0, 0);
  tube(root, 0.011, 0.26, M.black, 0, 0.012, -0.2, 10);
  tube(root, 0.014, 0.02, M.steel, 0, 0.012, -0.33, 10);
  tube(root, 0.011, 0.11, M.steel, 0, -0.028, -0.12, 10);           // CO2 cartridge
  box(root, 0.03, 0.1, 0.045, M.black, 0, -0.065, 0.055, 0.22);      // grip
  box(root, 0.008, 0.03, 0.035, M.dark, 0, -0.035, -0.0, 0);        // trigger guard
  box(root, 0.006, 0.012, 0.006, M.steel, 0, 0.032, -0.31);          // front sight
  box(root, 0.02, 0.01, 0.01, M.steel, 0, 0.03, 0.06);              // rear sight
  const breech = anchor(root, 0, 0.012, -0.02);
  const dart = buildDart(); dart.position.copy(breech.position); dart.scale.setScalar(0.9); root.add(dart);
  const muzzle = anchor(root, 0, 0.012, -0.34);
  return { root, dart, breech, muzzle, anchors: { grip: anchor(root, 0, -0.09, 0.06), fore: anchor(root, -0.012, -0.07, 0.03) } };
}

/** Pose tool: a puppeteer's remote with a glowing ring on a short mast. */
export function buildPoser() {
  const root = new THREE.Group();
  box(root, 0.05, 0.04, 0.16, M.white, 0, 0, 0);
  box(root, 0.036, 0.1, 0.045, M.dark, 0, -0.06, 0.05, 0.2);
  tube(root, 0.006, 0.12, M.steel, 0, 0.01, -0.13, 8);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 8, 24), M.glowCyan);
  ring.position.set(0, 0.01, -0.21); root.add(ring);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.014), M.glowCyan);
  gem.position.copy(ring.position); root.add(gem);
  for (let i = 0; i < 3; i++) box(root, 0.008, 0.004, 0.008, [M.red, M.yellow, M.glowGreen][i], -0.012 + i * 0.012, 0.022, 0.03);
  const muzzle = anchor(root, 0, 0.01, -0.22);
  return { root, ring, gem, muzzle, anchors: { grip: anchor(root, 0, -0.09, 0.055), fore: null } };
}

/** Trap kit: a builder's tablet with a wiring spool. */
export function buildTrapKit() {
  const root = new THREE.Group();
  box(root, 0.2, 0.012, 0.14, M.yellow, 0, 0, 0, -0.5);
  const screen = box(root, 0.17, 0.004, 0.11, M.glowGreen, 0, 0.004, 0.0, -0.5);
  box(root, 0.03, 0.03, 0.03, M.black, 0.11, -0.01, 0.02, -0.5);
  const spool = tube(root, 0.02, 0.03, M.red, -0.11, -0.01, 0.02, 10); spool.rotation.set(0, Math.PI / 2, 0);
  const muzzle = anchor(root, 0, 0.02, -0.08);
  return { root, screen, muzzle, anchors: { grip: anchor(root, 0.09, -0.03, 0.05), fore: anchor(root, -0.09, -0.03, 0.05) } };
}
