import * as THREE from 'three';
import { AUTO_GUNS } from '../weapon/autogun.js';

/**
 * VS Undead: the merchant's workbench. Parts for the guns you own (each player's own, for the rest
 * of the game): a suppressor (quieter: only the zombies close by hear it), an extended magazine,
 * and a 4x scope for the assault rifle.
 */
export const WORKBENCH = [
  { id: 'wb_supp_pistol', gun: 'M1911', up: 'supp', name: 'M1911 suppressor', desc: 'Screws onto the muzzle. A soft cough instead of a bang: only the zombies close by come for the noise.', cost: 450 },
  { id: 'wb_mag_pistol', gun: 'M1911', up: 'mag', name: 'M1911 extended magazine', desc: '12 rounds in the magazine instead of 7.', cost: 400 },
  { id: 'wb_supp_smg', gun: 'Submachine Gun', up: 'supp', name: 'SMG suppressor', desc: 'Quiet full auto: only the zombies close by hear it.', cost: 700 },
  { id: 'wb_mag_smg', gun: 'Submachine Gun', up: 'mag', name: 'SMG drum magazine', desc: '48 rounds instead of 32.', cost: 650 },
  { id: 'wb_supp_rifle', gun: 'Assault Rifle', up: 'supp', name: 'Rifle suppressor', desc: 'Only the zombies close by hear your shots.', cost: 800 },
  { id: 'wb_mag_rifle', gun: 'Assault Rifle', up: 'mag', name: 'Rifle extended magazine', desc: '45 rounds instead of 30.', cost: 750 },
  { id: 'wb_scope_rifle', gun: 'Assault Rifle', up: 'scope', name: 'Rifle 4x scope', desc: 'Swaps the red dot for a scope: aiming zooms right in and holds the shots tighter.', cost: 900 },
  { id: 'wb_mag_autoshotgun', gun: 'Combat Shotgun', up: 'mag', name: 'Combat Shotgun big box magazine', desc: '12 shells instead of 8.', cost: 800 },
];
export const WB_BY_ID = Object.fromEntries(WORKBENCH.map((w) => [w.id, w]));

const MAT = {
  can: new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.55, metalness: 0.6 }),
  ring: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.4, metalness: 0.8 }),
  inside: new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.BackSide }),
  lens: new THREE.MeshStandardMaterial({ color: 0x2a4a5a, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.25 }),
};
export const WORKBENCH_MATERIALS = MAT;

/** A suppressor can on a muzzle: along -Z from it. */
function buildCan(len, r) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16).rotateX(Math.PI / 2), MAT.can);
  body.position.z = -len / 2;
  g.add(body);
  for (const z of [-0.004, -len + 0.004]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.008, 16).rotateX(Math.PI / 2), MAT.ring);
    ring.position.z = z; g.add(ring);
  }
  return g;
}

/** A 4x scope around the red dot's spot: an open tube (you look through it) with a bell at the front. */
function buildScope(y) {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.2, 18, 1, true).rotateX(Math.PI / 2), MAT.can);
  tube.position.set(0, y, -0.08);
  const inside = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.2, 18, 1, true).rotateX(Math.PI / 2), MAT.inside);
  inside.position.copy(tube.position);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.021, 0.05, 18, 1, true).rotateX(Math.PI / 2), MAT.can);
  bell.position.set(0, y, -0.2);
  const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 18, 1, true).rotateX(Math.PI / 2), MAT.ring);
  eye.position.set(0, y, 0.025);
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10), MAT.ring);
  turret.position.set(0, y + 0.027, -0.08);
  const mounts = [-0.03, -0.13].map((z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.012), MAT.can); m.position.set(0, y - 0.024, z); return m; });
  // a cross-hair on the far lens (the red dot stays in the middle of it)
  const hair = new THREE.Group();
  for (const [w, h] of [[0.038, 0.0007], [0.0007, 0.038]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x000000 })); hair.add(m); }
  hair.position.set(0, y, -0.175);
  g.add(tube, inside, bell, eye, turret, ...mounts, hair);
  return g;
}

/** Fit one part on this game's copy of the gun (the look, and what it does). */
export function applyUpgrade(tool, up) {
  if (!tool) return;
  tool.wb ||= {};
  if (tool.wb[up]) return;
  tool.wb[up] = true;
  const auto = !!tool.S?.rpm && AUTO_GUNS[tool.kind];
  const setS = (patch) => { tool.S = { ...tool.S, ...patch }; if (tool.baseS) tool.baseS = { ...tool.baseS, ...patch }; };
  if (up === 'supp') {
    const kind = tool.kind;
    const can = buildCan(kind === 'rifle' ? 0.17 : kind === 'smg' ? 0.15 : 0.12, kind === 'rifle' ? 0.017 : kind === 'smg' ? 0.018 : 0.014);
    tool.gun.muzzle.add(can);
    tool.wbParts = [...(tool.wbParts || []), can];
    tool.flash.position.z = -(kind === 'rifle' ? 0.19 : kind === 'smg' ? 0.17 : 0.13);
    if (auto) setS({ quiet: true, sound: 'suppressed' });
    else tool.quiet = true;
  } else if (up === 'mag') {
    if (auto) {
      const mag = Math.round(AUTO_GUNS[tool.kind].mag * 1.5);
      setS({ mag: tool.power ? mag * 2 : mag });
      if (tool.baseS) tool.baseS = { ...tool.baseS, mag };
      for (const m of [tool.gun.mag, tool.handMag]) if (m) m.scale.y = 1.4;
    } else {
      tool.magSize = 12;
      if (tool.gun.mag) tool.gun.mag.scale.y = 1.35;
    }
  } else if (up === 'scope' && auto) {
    const scope = buildScope(AUTO_GUNS[tool.kind].sightY);
    tool.gun.root.add(scope);
    tool.wbParts = [...(tool.wbParts || []), scope];
    setS({ fov: 0.4, ads: tool.S.ads * 0.5 });
  }
}

/** A new game: the guns as they came. */
export function clearUpgrades(tool) {
  if (!tool?.wb) return;
  for (const p of tool.wbParts || []) p.removeFromParent();
  tool.wbParts = [];
  if (tool.S?.rpm && AUTO_GUNS[tool.kind]) {
    tool.S = AUTO_GUNS[tool.kind];
    if (tool.mag > tool.S.mag) tool.mag = tool.S.mag;
    for (const m of [tool.gun.mag, tool.handMag]) if (m) m.scale.y = 1;
    tool.flash.position.z = -0.04;
  } else {
    tool.quiet = false;
    if (tool.magSize) { tool.magSize = 7; if (tool.mag > 7) tool.mag = 7; }
    if (tool.gun.mag) tool.gun.mag.scale.y = 1;
    tool.flash.position.z = -0.035;
  }
  tool.wb = null;
}
