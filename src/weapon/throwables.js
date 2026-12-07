import * as THREE from 'three';

// The other things you can throw (procedural models, real-world scale in metres). Each returns the
// same parts as buildGrenade (root, body, spoon, pinGroup, ring, ringPoint) so the throwing hand
// (GrenadeTool) and Explosives can use any of them.
//
//  molotov  – a glass bottle of fuel with a rag stuffed in the neck. The left hand lights the rag
//             instead of pulling a pin; it breaks where it lands and the fire spreads out.
//  flash    – a stun grenade: a perforated steel can with a pin and a lever. A blinding flash and a
//             bang 1.5 seconds after it leaves your hand.
//  sticky   – a puck-shaped charge with a tacky pad and a blinking light. It sticks to whatever it
//             hits (a wall, the floor, a zombie, a riot shield) and goes off 3 seconds later.

const std = (color, roughness = 0.6, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/** A pin and a pull ring on the -X side, at height y (shared by the flashbang and the sticky bomb). */
function pinAndRing(root, y, steel) {
  const pinGroup = new THREE.Group();
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.028, 8).rotateZ(Math.PI / 2), steel);
  pin.position.set(-0.004, y, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.00135, 8, 26), steel);
  ring.position.set(-0.027, y - 0.006, 0);
  ring.rotation.set(0, Math.PI / 2 - 0.35, 0.5);
  pinGroup.add(pin, ring);
  root.add(pinGroup);
  const ringPoint = new THREE.Object3D(); ringPoint.position.set(-0.035, y - 0.01, 0); root.add(ringPoint);
  return { pinGroup, ring, ringPoint };
}

/** A lever (spoon) down the +X side of a can of radius r, from height top to bottom. */
function lever(root, r, top, bottom, mat) {
  const spoon = new THREE.Group();
  const up = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.012), mat);
  up.position.set(r * 0.4, top + 0.002, 0);
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.003, top - bottom, 0.011), mat);
  side.position.set(r + 0.002, (top + bottom) / 2, 0);
  spoon.add(up, side);
  root.add(spoon);
  return spoon;
}

export function buildMolotov() {
  const glass = std(0x6b8f5a, 0.08, 0.05, { transparent: true, opacity: 0.55 });
  const fuel = std(0x9a6a1c, 0.2, 0, { transparent: true, opacity: 0.85 });
  const rag = std(0xc9bfa8, 0.95);
  const root = new THREE.Group(); root.name = 'Molotov';
  // bottle: body, shoulder and neck (origin = the middle of the body)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.035, 0.13, 20), glass);
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.034, 0.04, 20), glass);
  shoulder.position.y = 0.085;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.014, 0.05, 16), glass);
  neck.position.y = 0.13;
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.032, 0.1, 18), fuel);
  liquid.position.y = -0.013;
  // the rag stuffed in the neck, hanging out over the side
  const ragIn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.035, 10), rag);
  ragIn.position.y = 0.165;
  const ragOut = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.006), rag);
  ragOut.position.set(-0.016, 0.16, 0); ragOut.rotation.z = 0.5;
  root.add(body, shoulder, neck, liquid, ragIn, ragOut);
  // the rag's flame (lit by the left hand before the throw)
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTexture(), color: 0xffc070, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flame.scale.set(0.04, 0.07, 1);
  flame.position.set(-0.01, 0.2, 0);
  flame.visible = false; flame.name = 'flame';
  root.add(flame);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  const ringPoint = new THREE.Object3D(); ringPoint.position.set(-0.03, 0.17, 0); root.add(ringPoint);
  return { root, body, spoon: new THREE.Group(), pinGroup: new THREE.Group(), ring: ringPoint, ringPoint, flame, materials: {} };
}

export function buildFlashbang() {
  const can = std(0x3a3d40, 0.45, 0.4), cap = std(0x6c7075, 0.35, 0.7), steel = std(0x9a9da2, 0.28, 0.95);
  const band = std(0xd8d2b0, 0.6);
  const root = new THREE.Group(); root.name = 'Flashbang';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 22), can);
  root.add(body);
  for (const y of [-0.048, 0.048]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.0232, 0.0232, 0.008, 22), cap); e.position.y = y; root.add(e); }
  // rows of vent holes
  const hole = new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 8).rotateZ(Math.PI / 2);
  const dark = std(0x0c0d0e, 0.9);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + row * 0.2;
      const h = new THREE.Mesh(hole, dark);
      h.position.set(Math.cos(a) * 0.0215, -0.025 + row * 0.022, Math.sin(a) * 0.0215);
      h.rotation.y = -a;
      root.add(h);
    }
  }
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0222, 0.0222, 0.008, 22), band);
  stripe.position.y = 0.034;
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.018, 16), cap);
  fuse.position.y = 0.06;
  root.add(stripe, fuse);
  const spoon = lever(root, 0.022, 0.07, 0.0, cap);
  const { pinGroup, ring, ringPoint } = pinAndRing(root, 0.064, steel);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { root, body, spoon, pinGroup, ring, ringPoint, materials: {} };
}

export function buildSticky() {
  const shell = std(0x2d3a2a, 0.55, 0.2), pad = std(0x5c3a1e, 0.9), steel = std(0x9a9da2, 0.28, 0.95);
  const lamp = std(0x400606, 0.4, 0, { emissive: 0xff1a10, emissiveIntensity: 0 });
  const root = new THREE.Group(); root.name = 'Sticky Bomb';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.038, 24), shell);
  root.add(body);
  // the tacky pad underneath
  const goo = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.01, 20), pad);
  goo.position.y = -0.023;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.012, 20), std(0x22281f, 0.5, 0.3));
  top.position.y = 0.024;
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), lamp);
  light.position.set(0.012, 0.031, 0.008); light.name = 'lamp';
  root.add(goo, top, light);
  const { pinGroup, ring, ringPoint } = pinAndRing(root, 0.032, steel);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { root, body, spoon: new THREE.Group(), pinGroup, ring, ringPoint, lamp, materials: {} };
}

let flameTex = null;
/** A soft flame: white-yellow at the bottom, orange, fading out at the tip. */
export function flameTexture() {
  if (flameTex) return flameTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 5; i++) {
    const x = 32 + (Math.random() - 0.5) * 10, y = 84 + Math.random() * 10, rw = 16 + Math.random() * 6;
    const grd = g.createRadialGradient(x, y, 2, x, y - 30, 56);
    grd.addColorStop(0, 'rgba(255,250,220,0.9)'); grd.addColorStop(0.25, 'rgba(255,190,80,0.7)'); grd.addColorStop(0.6, 'rgba(255,90,20,0.35)'); grd.addColorStop(1, 'rgba(200,40,0,0)');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(x, y - 24, rw, 54, 0, 0, Math.PI * 2); g.fill();
  }
  flameTex = new THREE.CanvasTexture(c);
  flameTex.colorSpace = THREE.SRGBColorSpace;
  return flameTex;
}

/** Every kind of throwable: its model, its ammo pool, its fuse (s; molotovs break on impact instead). */
export const THROWABLES = {
  frag: { name: 'Grenade', ammo: 'grenade', fuse: 3.0, radius: 0.034, mass: 0.4 },
  molotov: { name: 'Molotov', ammo: 'molotov', fuse: 6.0, radius: 0.04, mass: 0.6, build: buildMolotov },
  flash: { name: 'Flashbang', ammo: 'flash', fuse: 1.5, radius: 0.026, mass: 0.35, build: buildFlashbang },
  sticky: { name: 'Sticky Bomb', ammo: 'sticky', fuse: 3.0, radius: 0.036, mass: 0.45, build: buildSticky },
};
