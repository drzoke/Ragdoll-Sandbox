import * as THREE from 'three';
import { mergeGeometries } from '../world/build.js';
import { batch, setDrawMaterial, fxMaterial } from './batcher.js';

/**
 * Clothes for ragdolls (and zombies): a shirt, trousers, shoes, a skin tone and a hat, each in
 * any colour. The body part meshes switch to one shared material whose colour is set per
 * instance (see batcher.js), so a crowd in different clothes still draws in a few calls.
 *
 * An outfit is plain data: { shirt, pants, shoes, skin, hat, hatColor, sleeves } (colours as
 * '#rrggbb'; hat: 'none' | 'cap' | 'beanie' | 'tophat' | 'hardhat' | 'cowboy'; sleeves: 'long' |
 * 'short'), so it goes through saves and multiplayer as it is.
 */
export const CLOTH = fxMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0 });
export const CLOTH_JOINT = fxMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.05 });
export const OUTFIT_MATERIALS = { CLOTH, CLOTH_JOINT };

export const PRESETS = {
  none: null,
  casual: { name: 'Casual', shirt: '#3d6fb6', pants: '#2c3a52', shoes: '#ececec', skin: '#d9a77f', hat: 'cap', hatColor: '#c0392b', sleeves: 'short' },
  office: { name: 'Office', shirt: '#e9edf2', pants: '#262a31', shoes: '#1a1410', skin: '#c48a64', hat: 'none', hatColor: '#222222', sleeves: 'long' },
  worker: { name: 'Worker', shirt: '#f07a1c', pants: '#3b4a63', shoes: '#4a3524', skin: '#e3b590', hat: 'hardhat', hatColor: '#f2c21b', sleeves: 'long' },
  soldier: { name: 'Soldier', shirt: '#5a6440', pants: '#4f5838', shoes: '#22201c', skin: '#a8714f', hat: 'beanie', hatColor: '#3f4630', sleeves: 'long' },
  prisoner: { name: 'Prisoner', shirt: '#f26b1d', pants: '#f26b1d', shoes: '#e6e6e6', skin: '#8d5a3c', hat: 'none', hatColor: '#222222', sleeves: 'short' },
  doctor: { name: 'Doctor', shirt: '#7fc3c9', pants: '#7fc3c9', shoes: '#f2f2f2', skin: '#efc4a0', hat: 'none', hatColor: '#7fc3c9', sleeves: 'short' },
  cowboy: { name: 'Cowboy', shirt: '#9b3b2a', pants: '#36507a', shoes: '#5a3a20', skin: '#d39a72', hat: 'cowboy', hatColor: '#8a5a32', sleeves: 'long' },
  gentleman: { name: 'Gentleman', shirt: '#1d1f24', pants: '#1d1f24', shoes: '#0f0f10', skin: '#f0cfae', hat: 'tophat', hatColor: '#121214', sleeves: 'long' },
};
export const PRESET_IDS = ['none', 'casual', 'office', 'worker', 'soldier', 'prisoner', 'doctor', 'cowboy', 'gentleman', 'random', 'custom'];
export const HAT_IDS = [['none', 'None'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['hardhat', 'Hard hat'], ['tophat', 'Top hat'], ['cowboy', 'Cowboy']];
export const DEFAULT_CUSTOM = { shirt: '#2f8f5b', pants: '#2c3440', shoes: '#1c1c1c', skin: '#d9a77f', hat: 'none', hatColor: '#c0392b', sleeves: 'long' };

const HEX = /^#[0-9a-f]{6}$/i;
/** A safe copy of an outfit (from a save, a friend's game or the menu); null for none. */
export function cleanOutfit(o) {
  if (!o || typeof o !== 'object') return null;
  const c = (v, d) => (typeof v === 'string' && HEX.test(v) ? v : d);
  const d = DEFAULT_CUSTOM;
  return {
    shirt: c(o.shirt, d.shirt), pants: c(o.pants, d.pants), shoes: c(o.shoes, d.shoes), skin: c(o.skin, d.skin),
    hat: HAT_IDS.some(([id]) => id === o.hat) ? o.hat : 'none', hatColor: c(o.hatColor, d.hatColor), sleeves: o.sleeves === 'short' ? 'short' : 'long',
  };
}

/** Something different each time: one of the looks, or random colours. */
export function randomOutfit() {
  const looks = Object.values(PRESETS).filter(Boolean);
  if (Math.random() < 0.5) return cleanOutfit(looks[Math.floor(Math.random() * looks.length)]);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const hsl = (h, s, l) => `#${new THREE.Color().setHSL(h, s, l).getHexString()}`;
  return cleanOutfit({
    shirt: hsl(Math.random(), 0.35 + Math.random() * 0.45, 0.3 + Math.random() * 0.35),
    pants: pick(['#2c3a52', '#262a31', '#3b4a63', '#4f5838', '#5a4632', '#7a7d82', '#1d1f24']),
    shoes: pick(['#1a1410', '#ececec', '#4a3524', '#22201c']),
    skin: pick(['#f0cfae', '#e3b590', '#d39a72', '#c48a64', '#a8714f', '#8d5a3c', '#6b4129']),
    hat: pick(['none', 'none', 'cap', 'beanie', 'hardhat', 'tophat', 'cowboy']),
    hatColor: hsl(Math.random(), 0.5, 0.35),
    sleeves: pick(['long', 'short']),
  });
}

/** The outfit the spawn menu's choice stands for (a fresh random one each call for 'random'). */
export function outfitFor(choice, custom) {
  if (choice === 'random') return randomOutfit();
  if (choice === 'custom') return cleanOutfit(custom || DEFAULT_CUSTOM);
  return cleanOutfit(PRESETS[choice]);
}

// which piece of clothing covers each body part
function slotOf(name, o) {
  if (name === 'head' || name.startsWith('hand')) return 'skin';
  if (name.startsWith('lowerArm')) return o.sleeves === 'short' ? 'skin' : 'shirt';
  if (name === 'chest' || name === 'abdomen' || name.startsWith('upperArm')) return 'shirt';
  if (name.startsWith('foot')) return 'shoes';
  return 'pants';      // pelvis, thighs, shins
}

// ---------------------------------------------------------------- hats
let HAT_GEO = null;
function hatGeometry() {
  if (HAT_GEO) return HAT_GEO;
  const P = (g, x = 0, y = 0, z = 0, rx = 0) => { if (rx) g.rotateX(rx); g.translate(x, y, z); return g; };
  const M = (...gs) => mergeGeometries(gs.map((geo) => ({ geo })));
  // all sized for a 0.105 m head, the crown at y ≈ 0.07 above the head's centre
  const capDome = new THREE.SphereGeometry(0.108, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  HAT_GEO = {
    cap: M(P(capDome, 0, 0.012, -0.004), P(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 18, 1, false, -Math.PI / 2, Math.PI), 0, 0.02, 0.09)),
    beanie: M(P(new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, 0.012, -0.004), P(new THREE.TorusGeometry(0.104, 0.014, 6, 20), 0, 0.022, -0.004, Math.PI / 2)),
    hardhat: M(P(new THREE.SphereGeometry(0.118, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.03, -0.004), P(new THREE.CylinderGeometry(0.135, 0.14, 0.01, 20), 0, 0.03, 0.004), P(new THREE.BoxGeometry(0.018, 0.03, 0.22), 0, 0.14, -0.004)),
    tophat: M(P(new THREE.CylinderGeometry(0.078, 0.082, 0.17, 18), 0, 0.15, -0.006), P(new THREE.CylinderGeometry(0.135, 0.135, 0.01, 22), 0, 0.068, -0.006)),
    cowboy: M(P(new THREE.CylinderGeometry(0.07, 0.09, 0.09, 16), 0, 0.105, -0.006), P(new THREE.CylinderGeometry(0.19, 0.2, 0.01, 24), 0, 0.064, -0.006), P(new THREE.TorusGeometry(0.19, 0.012, 6, 24), 0, 0.072, -0.006, Math.PI / 2)),
  };
  return HAT_GEO;
}
const BAND = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });

/**
 * Dress a ragdoll (o = an outfit, or null to go back to the plain gray). Zombies keep their
 * rotting skin where the skin shows.
 */
export function applyOutfit(r, o) {
  o = cleanOutfit(o);
  r.outfit = o;
  if (r.outfitHat) { r.outfitHat.removeFromParent(); r.outfitHat = null; }
  if (!o) {
    for (const p of Object.values(r.parts)) {
      if (p.mesh.userData.baseMat) setDrawMaterial(p.mesh, p.mesh.userData.baseMat);
      if (p.ball?.userData.baseMat) setDrawMaterial(p.ball, p.ball.userData.baseMat);
    }
    return;
  }
  for (const [name, p] of Object.entries(r.parts)) {
    if (!p.mesh.userData.baseMat) p.mesh.userData.baseMat = p.mesh.userData.drawMat || p.mesh.material;
    if (p.ball && !p.ball.userData.baseMat) p.ball.userData.baseMat = p.ball.userData.drawMat || p.ball.material;
    const slot = slotOf(name, o);
    if (slot === 'skin' && r.zombie) { setDrawMaterial(p.mesh, p.mesh.userData.baseMat); continue; }
    setDrawMaterial(p.mesh, CLOTH);
    p.mesh.userData.fx = { color: new THREE.Color(o[slot]), opacity: 1, emissive: 0 };
    // the joint ball under a piece of clothing takes its colour, a little darker
    if (p.ball && slot !== 'skin') {
      setDrawMaterial(p.ball, CLOTH_JOINT);
      p.ball.userData.fx = { color: new THREE.Color(o[slot]).multiplyScalar(0.72), opacity: 1, emissive: 0 };
    } else if (p.ball && r.zombie) setDrawMaterial(p.ball, p.ball.userData.baseMat);
    else if (p.ball) { setDrawMaterial(p.ball, CLOTH_JOINT); p.ball.userData.fx = { color: new THREE.Color(o.skin).multiplyScalar(0.8), opacity: 1, emissive: 0 }; }
  }
  if (o.hat !== 'none') {
    const head = r.parts.head;
    const hat = new THREE.Group();
    const m = new THREE.Mesh(hatGeometry()[o.hat], CLOTH);
    m.castShadow = true;
    m.userData.fx = { color: new THREE.Color(o.hatColor), opacity: 1, emissive: 0 };
    hat.add(m);
    if (o.hat === 'tophat' || o.hat === 'cowboy') {
      const band = new THREE.Mesh(BAND_GEO(o.hat), BAND);
      hat.add(band); batch(band, r.root);
    }
    hat.position.set(0, 0.0, -0.004);
    hat.rotation.x = o.hat === 'cap' ? -0.06 : -0.1;
    // over a helmet it doesn't fit: the helmet wins
    hat.visible = !r.armor?.helmet;
    head.group.add(hat);
    batch(m, r.root);
    r.outfitHat = hat;
  }
}
const bandGeo = {};
function BAND_GEO(kind) {
  if (bandGeo[kind]) return bandGeo[kind];
  const g = kind === 'tophat' ? new THREE.CylinderGeometry(0.0805, 0.0825, 0.024, 18).translate(0, 0.087, -0.006) : new THREE.CylinderGeometry(0.087, 0.09, 0.018, 16).translate(0, 0.072, -0.006);
  return (bandGeo[kind] = g);
}
