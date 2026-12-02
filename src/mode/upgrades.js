import * as THREE from 'three';
import { ARM_MATERIALS } from '../weapon/arms.js';
import { mergeGeometries } from '../world/build.js';

/**
 * VS Undead upgrades: the merchant's perks (each player's own, for the rest of the game) and the
 * Power Machine that turns up every tenth wave and powers up the gun in your hands.
 */
export const PERKS = [
  { id: 'p_tough', name: 'Tough Skin', icon: '♥', desc: 'Your health goes up to 150.', cost: 1500 },
  { id: 'p_quick', name: 'Quick Hands', icon: '⟳', desc: 'Reload, pump and work the bolt about 45% faster.', cost: 1200 },
  { id: 'p_fleet', name: 'Fleet Foot', icon: '»', desc: 'Walk and run 15% faster.', cost: 900 },
  { id: 'p_hollow', name: 'Hollow Points', icon: '✸', desc: 'Your bullets and arrows hit 25% harder.', cost: 1800 },
  { id: 'p_regen', name: 'Second Heart', icon: '✚', desc: 'Your health comes back twice as fast.', cost: 800 },
  { id: 'p_plate', name: 'Ceramic Plates', icon: '⬢', desc: 'Your armour builds itself back up to 40 when you aren\'t being hurt.', cost: 1000 },
  { id: 'p_scav', name: 'Scavenger', icon: '⚒', desc: 'Half as much ammo again from every supply crate.', cost: 700 },
  { id: 'p_medic', name: 'Field Medic', icon: '✙', desc: 'Get friends up twice as fast, and they come back with 70 health instead of 40.', cost: 800, coop: true },
  { id: 'p_will', name: 'Will to Live', icon: '⌛', desc: 'When you\'re down you last 70 seconds instead of 40.', cost: 600, coop: true },
];
export const PERK_BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));

// ---------------------------------------------------------------- the Power Machine
export const POWER_COST = 4000;
export const POWER_NAMES = {
  'M1911': 'Hellfire 1911', 'Remington 870': 'Thunder 870', 'Submachine Gun': 'Hornet', 'Assault Rifle': 'Storm Rifle',
  'M24 Sniper': 'Widowmaker', 'Combat Shotgun': 'Devastator', 'Flintlock Musket': 'Cannon of Ruin', 'Bow': 'Viper Bow',
  'Minigun': 'Annihilator', 'Machete': 'Moonblade', 'Chainsaw': 'Reaper Saw',
};
export const POWER_DAMAGE = 1.7, POWER_RELOAD = 1.4, POWER_RPM = 1.3, POWER_MAG = 2;

const SKIP = new Set(Object.values(ARM_MATERIALS));
const POWER_TINT = new THREE.Color(0x9a5cff), POWER_GLOW = new THREE.Color(0x7a2cff);

/** Power up a tool (each game, for its own player): the look, and what it does better. */
export function powerUp(tool) {
  if (tool.power) return;
  tool.power = true;
  tool.powerMats = [];
  // the look: everything but your hands goes a deep violet and glows
  tool.scene?.traverse((o) => {
    if (!o.isMesh || !o.material || o.userData.prePower) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => SKIP.has(m) || !m.isMeshStandardMaterial || m.transparent)) return;
    o.userData.prePower = o.material;
    const swap = (m) => {
      const c = m.clone();
      c.color = m.color.clone().lerp(POWER_TINT, 0.45);
      c.emissive = POWER_GLOW.clone();
      c.emissiveIntensity = 0.35;
      c.metalness = Math.min(1, m.metalness + 0.2);
      tool.powerMats.push(c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  // what it does: faster reloads, and the automatic guns fire faster from twice the magazine
  for (const a of [tool.anim, tool.anim2].filter(Boolean)) a.reloadSpeed = POWER_RELOAD;
  if (tool.S?.rpm) {
    tool.baseS = tool.S;
    tool.S = { ...tool.S, rpm: tool.S.rpm * POWER_RPM, mag: tool.S.mag * POWER_MAG };
  }
  if (!tool.ammoBase && tool.ammo) {
    tool.ammoBase = tool.ammo;
    tool.ammo = function () {
      const a = tool.ammoBase.call(this);
      if (a && this.power) a.name = `${POWER_NAMES[this.name] || this.name} · powered up`;
      return a;
    };
  }
}

/** Back to normal (a new game). */
export function powerDown(tool) {
  if (!tool.power) return;
  tool.power = false;
  tool.scene?.traverse((o) => { if (o.userData.prePower) { o.material = o.userData.prePower; delete o.userData.prePower; } });
  for (const m of tool.powerMats || []) m.dispose();
  tool.powerMats = null;
  for (const a of [tool.anim, tool.anim2].filter(Boolean)) a.reloadSpeed = 1;
  if (tool.baseS) { tool.S = tool.baseS; tool.baseS = null; if (tool.mag > tool.S.mag) tool.mag = tool.S.mag; }
}

/** The glow pulses (every frame, for the powered tools). */
export function pulsePower(tools, t) {
  const k = 0.3 + 0.18 * Math.sin(t * 4);
  for (const tool of tools) if (tool.power) for (const m of tool.powerMats || []) m.emissiveIntensity = k;
}

const P = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => ({ geo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)) });

/** The Power Machine: an iron cabinet with a violet core, coils on top and a slot for your gun. Faces +Z. */
export function buildPowerMachine() {
  const M = {
    iron: new THREE.MeshStandardMaterial({ color: 0x2c2d33, roughness: 0.45, metalness: 0.8 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x7a6236, roughness: 0.4, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0d0d12, roughness: 0.6 }),
    core: new THREE.MeshStandardMaterial({ color: 0x7a40e0, emissive: 0x7a2cff, emissiveIntensity: 1.4, roughness: 0.2 }),
    coil: new THREE.MeshStandardMaterial({ color: 0xb07a3a, roughness: 0.35, metalness: 0.9 }),
  };
  const root = new THREE.Group();
  const add = (mat, parts) => { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.castShadow = true; m.receiveShadow = true; root.add(m); return m; };
  const body = add(M.iron, [
    P(new THREE.BoxGeometry(1.5, 1.6, 0.95), 0, 0.8, 0),
    P(new THREE.BoxGeometry(1.62, 0.12, 1.06), 0, 0.06, 0),
    P(new THREE.BoxGeometry(1.62, 0.1, 1.06), 0, 1.65, 0),
    P(new THREE.BoxGeometry(0.5, 0.5, 0.5), 0, 1.95, -0.05),
  ]);
  add(M.trim, [
    ...[-0.76, 0.76].map((x) => P(new THREE.BoxGeometry(0.06, 1.6, 0.06), x, 0.8, 0.49)),
    P(new THREE.BoxGeometry(1.2, 0.05, 0.05), 0, 0.42, 0.5), P(new THREE.BoxGeometry(1.2, 0.05, 0.05), 0, 1.38, 0.5),
    P(new THREE.TorusGeometry(0.33, 0.03, 6, 20), 0, 0.92, 0.48),
  ]);
  add(M.dark, [P(new THREE.BoxGeometry(0.9, 0.16, 0.08), 0, 0.28, 0.47), P(new THREE.CircleGeometry(0.3, 20), 0, 0.92, 0.476)]);
  const core = add(M.core, [P(new THREE.SphereGeometry(0.2, 18, 12), 0, 0.92, 0.42), P(new THREE.BoxGeometry(0.8, 0.06, 0.02), 0, 0.28, 0.515)]);
  const coils = add(M.coil, [
    ...[-0.42, 0.42].flatMap((x) => [0, 1, 2, 3, 4].map((i) => P(new THREE.TorusGeometry(0.1, 0.022, 6, 14), x, 1.78 + i * 0.07, 0, Math.PI / 2))),
    ...[-0.42, 0.42].map((x) => P(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), x, 1.9, 0)),
    ...[-0.42, 0.42].map((x) => P(new THREE.SphereGeometry(0.07, 12, 8), x, 2.18, 0)),
  ]);
  const light = new THREE.PointLight(0xa060ff, 0, 9, 1.5);
  light.position.set(0, 1.2, 0.9);
  root.add(light);
  // the arc between the coils
  const arcGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()));
  const arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0xe0c8ff, transparent: true, opacity: 0.9 }));
  root.add(arc);
  return { root, body, core, coils, light, arc, M };
}
