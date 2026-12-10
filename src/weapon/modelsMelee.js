import * as THREE from 'three';
import { canvasTexture } from '../core/util.js';

// The katana and the baseball bat (real-world scale, metres). Like the machete: origin = the
// middle of the grip, the blade (or barrel) points up +Y, a blade's edge faces +X.

function smearTexture() {
  return canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    for (let i = 0; i < 30; i++) {
      const x = Math.random() * w, y = h * (0.25 + Math.random() * 0.75), len = 8 + Math.random() * 46;
      g.globalAlpha = 0.35 + Math.random() * 0.6;
      g.beginPath(); g.ellipse(x, y, 2 + Math.random() * 8, len / 2, (Math.random() - 0.5) * 0.4, 0, Math.PI * 2); g.fill();
    }
  }, { srgb: false });
}

/** A katana: a long, gently curved blade with a bright edge, a round guard, a wrapped grip. */
export function buildKatana() {
  const steel = new THREE.MeshStandardMaterial({ color: 0xc4c9ce, roughness: 0.22, metalness: 0.95 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf0f3f5, roughness: 0.12, metalness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const wrap = new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.9 });
  const ray = new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 0.4, metalness: 0.85 });
  const root = new THREE.Group(); root.name = 'Katana';
  // grip: white ray skin under a black diamond wrap
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0155, 0.25, 10).scale(1, 1, 0.8), ray);
  grip.position.y = -0.03; root.add(grip);
  for (let i = 0; i < 9; i++) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.0158, 0.0035, 4, 10), wrap);
    w.rotation.x = Math.PI / 2; w.rotation.y = (i % 2 ? 0.35 : -0.35);
    w.scale.set(1, 0.8, 1);
    w.position.y = -0.14 + i * 0.027; root.add(w);
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.015, 0.018, 10).scale(1, 1, 0.8), brass);
  cap.position.y = -0.162; root.add(cap);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 10).scale(1, 1, 0.8), brass);
  collar.position.y = 0.1; root.add(collar);
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.007, 20).scale(1, 1, 0.85), new THREE.MeshStandardMaterial({ color: 0x23211e, roughness: 0.45, metalness: 0.8 }));
  tsuba.position.y = 0.114; root.add(tsuba);
  const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.028, 0.011), brass);
  habaki.position.set(0.002, 0.13, 0); root.add(habaki);
  // the blade: 70 cm with a slight curve back towards the spine, a sharp angled point
  const L = 0.7, bow = 0.028;
  const sh = new THREE.Shape();
  sh.moveTo(-0.013, 0);
  sh.lineTo(0.014, 0);
  sh.quadraticCurveTo(0.014 - bow * 0.6, L * 0.55, 0.011 - bow, L * 0.9);
  sh.lineTo(-0.004 - bow, L);
  sh.quadraticCurveTo(-0.012 - bow, L * 0.93, -0.013 - bow, L * 0.88);
  sh.quadraticCurveTo(-0.013 - bow * 0.6, L * 0.5, -0.013, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0014, bevelSegments: 2, curveSegments: 20 });
  geo.translate(0, 0.143, -0.002);
  root.add(new THREE.Mesh(geo, steel));
  const edgeShape = new THREE.Shape();
  edgeShape.moveTo(0.006, 0.004);
  edgeShape.lineTo(0.0145, 0.004);
  edgeShape.quadraticCurveTo(0.0145 - bow * 0.6, L * 0.55, 0.0115 - bow, L * 0.9);
  edgeShape.lineTo(-0.003 - bow, L - 0.004);
  edgeShape.lineTo(0.002 - bow, L * 0.9);
  edgeShape.quadraticCurveTo(0.006 - bow * 0.6, L * 0.55, 0.006, 0.004);
  for (const z of [0.0034, -0.0034]) {
    const e = new THREE.Mesh(new THREE.ShapeGeometry(edgeShape, 18), edgeMat);
    e.position.set(0, 0.143, z);
    root.add(e);
  }
  const bloodMat = new THREE.MeshStandardMaterial({ color: 0x5a0606, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0, alphaMap: smearTexture(), depthWrite: false });
  const blood = new THREE.Mesh(geo, bloodMat);
  blood.scale.set(1.01, 1, 1.25);
  root.add(blood);
  return { root, bloodMat };
}

/** A wooden baseball bat with black tape on the handle (and a few nicks from use). */
export function buildBat() {
  const wood = new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: 0.55 });
  const tape = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.85 });
  const root = new THREE.Group(); root.name = 'Baseball Bat';
  // the profile turned round: knob, thin handle, the long taper out to the barrel, rounded end
  const pts = [[0, -0.135], [0.022, -0.135], [0.024, -0.125], [0.016, -0.115], [0.0135, -0.06], [0.0135, 0.1], [0.016, 0.22], [0.024, 0.36], [0.031, 0.5], [0.0335, 0.62], [0.0335, 0.69], [0.03, 0.71], [0.018, 0.72], [0, 0.722]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 16);
  const bat = new THREE.Mesh(geo, wood);
  root.add(bat);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0152, 0.0152, 0.2, 12), tape);
  grip.position.y = -0.02; root.add(grip);
  const bloodMat = new THREE.MeshStandardMaterial({ color: 0x5a0606, roughness: 0.4, transparent: true, opacity: 0, alphaMap: smearTexture(), depthWrite: false });
  const blood = new THREE.Mesh(geo, bloodMat);
  blood.scale.set(1.04, 1, 1.04);
  root.add(blood);
  return { root, bloodMat };
}
