import * as THREE from 'three';
import { canvasTexture } from '../core/util.js';
import { BoxBatch } from './build.js';

// Mercy General: a small, abandoned hospital at the edge of town. Inside: the lobby with the
// reception desk and rows of waiting chairs, a long corridor, a ward of beds behind curtains and an
// operating room under a big lamp. Outside: the ambulance bay under a canopy, the parking lot with a
// few cars, a helipad, and oxygen tanks that go up like barrels. A sandbox map, and (as
// "Mercy General (night)") a VS Undead map.

const HALF = 40;
// the building (x, z): one storey, the front faces +z
const H = { x0: -22, x1: 22, z0: -24, z1: 4, h: 3.8 };
const WALL = 0.25;
const CORR = { z0: -6, z1: -2.4 };             // the corridor runs along x
const OR = { x0: -22, x1: -8 };                // operating room (back left)
const WARD = { x0: -8, x1: 22 };               // the ward (back right)
const LOBBY = { x1: -4 };                      // the lobby (front left); front right is offices
const PAD = { x: 24, z: 22, r: 6 };            // the helipad out on the lot
const BAY = { x0: -8, x1: 8, z0: 4, z1: 12 };  // the ambulance bay canopy

function tileTexture(base = '#d9dcd8', line = 'rgba(90,96,100,0.35)', n = 4) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const k = (Math.random() - 0.5) * 10; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
    g.putImageData(img, 0, 0);
    g.strokeStyle = line; g.lineWidth = 2;
    for (let i = 0; i <= n; i++) { const p = (i / n) * w; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
    // grime and old stains
    for (let i = 0; i < 10; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 8 + Math.random() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(70,60,40,${0.08 + Math.random() * 0.12})`); gr.addColorStop(1, 'rgba(70,60,40,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, { repeat: true });
}

function asphaltTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#34363a'; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 24; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(12,12,12,0.5)'; g.lineWidth = 1.3;
    for (let i = 0; i < 12; i++) {
      let x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
  }, { repeat: true });
}

function signTexture() {
  return canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#f4f6f5'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4231c'; g.fillRect(18, 24, 80, 80);
    g.fillStyle = '#fff'; g.fillRect(48, 34, 20, 60); g.fillRect(28, 54, 60, 20);
    g.fillStyle = '#1d3b5c'; g.font = 'bold 54px sans-serif'; g.textBaseline = 'middle';
    g.fillText('MERCY GENERAL', 118, 52);
    g.font = 'bold 26px sans-serif'; g.fillStyle = '#c4231c'; g.fillText('EMERGENCY', 120, 100);
  });
}

function padTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#3d4044'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#e8e4d8'; g.lineWidth = 16; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 30, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#e8e4d8'; g.font = 'bold 300px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('H', w / 2, h / 2 + 10);
  });
}

function hospitalMap(id, { vs = false } = {}) {
  const def = {
    id,
    name: vs ? 'Mercy General' : 'Hospital',
    desc: vs
      ? 'An abandoned hospital at night: hold the lobby, the long corridor or the operating room, or run for the helipad.'
      : 'Mercy General, a small abandoned hospital: a lobby, a long corridor, a ward of beds, an operating room, the ambulance bay and a helipad on the lot.',
    sky: vs ? 0x101318 : 0x9fb3c4,
    fog: vs ? [10, 70] : [40, 170],
    fogDay: vs ? [14, 90] : undefined,
    far: vs ? 180 : 400,
    bounds: HALF,
    wallHeight: 20,
    playerSpawn: { pos: [0, 0, 18], yaw: 0 },
    ragdollSpawn: { pos: [-10, 0, 1.8], yaw: 0 },
    buttons: vs ? [] : [{ pos: [-21.3, 0, -0.9], yaw: Math.PI / 2 }, { pos: [-21.3, 0, 0.3], yaw: Math.PI / 2 }],
    build(map) { buildHospital(map, def); },
  };
  if (vs) Object.assign(def, {
    hidden: true, vs: true, timeCore: 'night', noRagdoll: true,
    sun: 0.5, sunColor: 0x8ea4d6, sunDir: [26, 48, -30],
    hemi: 0.6, hemiSky: 0x48546e, hemiGround: 0x24221c, env: 0.14,
    merchantSpot: { pos: [6, 0, 15], yaw: -Math.PI / 2 },
    merchantFrom: [46, 0, 15],
    powerSpot: [-14, 0, 15], powerYaw: Math.PI / 2,
    perchHide: 'up on the roof edge and the light poles', perchIn: 'up on the light poles', perchGo: 'the light poles',
  });
  return def;
}

function buildHospital(map, def) {
  const add = (o) => map.add(o);
  const proxy = map.cluster();
  const B = new BoxBatch();
  const solid = (mat, x, y, z, w, h, d, o = {}) => {
    if (mat) B.add(mat, x, y, z, w, h, d, o.tile ? { tile: o.tile } : {});
    map.solid(x, y, z, w, h, d, { proxy, surface: o.surface || 'concrete', walk: !!o.walk, body: o.body || 'hosp' });
  };
  const M = {
    wall: new THREE.MeshStandardMaterial({ color: 0xe4e2da, roughness: 0.85 }),
    wallIn: new THREE.MeshStandardMaterial({ color: 0xc9dcd6, roughness: 0.85 }),
    stripe: new THREE.MeshStandardMaterial({ color: 0x3e7f8a, roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x2d3034, roughness: 0.6, metalness: 0.4 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xaab0b6, roughness: 0.35, metalness: 0.8 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xd8dcd8, roughness: 0.9, side: THREE.DoubleSide }),
    sheet: new THREE.MeshStandardMaterial({ color: 0xdfe8ee, roughness: 0.9 }),
    curtain: new THREE.MeshStandardMaterial({ color: 0x8fb8c0, roughness: 0.9, side: THREE.DoubleSide }),
    green: new THREE.MeshStandardMaterial({ color: 0x5f8f7a, roughness: 0.8 }),
    desk: new THREE.MeshStandardMaterial({ color: 0x8a6d4e, roughness: 0.7 }),
    chair: new THREE.MeshStandardMaterial({ color: 0x2f5b8a, roughness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc4231c, roughness: 0.55 }),
    panel: new THREE.MeshStandardMaterial({ color: 0xf6fff8, emissive: 0xeefff4, emissiveIntensity: def.vs ? 1.6 : 0.9 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfffef2, emissive: 0xfffbe0, emissiveIntensity: 2.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x23323c, roughness: 0.08, metalness: 0.6 }),
    line: new THREE.MeshStandardMaterial({ color: 0xe6e2d2, roughness: 0.8 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xd8b02a, roughness: 0.7 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }),
    carA: new THREE.MeshStandardMaterial({ color: 0x4b6378, roughness: 0.45, metalness: 0.6 }),
    carB: new THREE.MeshStandardMaterial({ color: 0x8b8f86, roughness: 0.45, metalness: 0.6 }),
    amb: new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.5, metalness: 0.3 }),
    grass: new THREE.MeshStandardMaterial({ color: def.vs ? 0x2c3324 : 0x5f7a45, roughness: 1 }),
  };

  // ---- the ground: grass all round, the lot in front, tiles inside
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), M.grass);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.userData.surface = 'dirt';
  add(floor); map.floor = floor; map.solidMeshes.push(floor);
  const at = asphaltTexture(); at.repeat.set(76 / 8, 30 / 8);
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(76, 30), new THREE.MeshStandardMaterial({ map: at, roughness: 0.9 }));
  lot.rotation.x = -Math.PI / 2; lot.position.set(0, 0.015, 19); lot.receiveShadow = true; lot.userData.surface = 'concrete';
  add(lot); map.solidMeshes.push(lot);
  const tt = tileTexture(); tt.repeat.set((H.x1 - H.x0) / 2, (H.z1 - H.z0) / 2);
  const tiles = new THREE.Mesh(new THREE.PlaneGeometry(H.x1 - H.x0, H.z1 - H.z0), new THREE.MeshStandardMaterial({ map: tt, roughness: 0.35, metalness: 0.05 }));
  tiles.rotation.x = -Math.PI / 2; tiles.position.set((H.x0 + H.x1) / 2, 0.02, (H.z0 + H.z1) / 2); tiles.receiveShadow = true; tiles.userData.surface = 'concrete';
  add(tiles); map.solidMeshes.push(tiles);
  // parking bays and the helipad
  const P = new BoxBatch();
  for (let x = -34; x <= 14; x += 3) P.add(M.line, x, 0.022, 27.5, 0.12, 0.004, 5);
  P.add(M.yellow, 0, 0.022, BAY.z1 + 0.3, BAY.x1 - BAY.x0, 0.004, 0.2);
  for (const m of P.build({ castShadow: false })) add(m);
  const pad = new THREE.Mesh(new THREE.CircleGeometry(PAD.r, 48), new THREE.MeshStandardMaterial({ map: padTexture(), transparent: true, roughness: 0.85 }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(PAD.x, 0.03, PAD.z); pad.receiveShadow = true; add(pad);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; B.add(M.lamp, PAD.x + Math.cos(a) * (PAD.r + 0.3), 0.06, PAD.z + Math.sin(a) * (PAD.r + 0.3), 0.18, 0.12, 0.18); }

  // ---- the building: outer walls with a door and windows, the roof
  const { x0, x1, z0, z1, h } = H, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, t = WALL;
  solid(M.wall, xm, h / 2, z0 + t / 2, x1 - x0, h, t);
  solid(M.wall, x0 + t / 2, h / 2, zm, t, h, z1 - z0);
  // the east wall has a side door into the ward
  solid(M.wall, x1 - t / 2, h / 2, (z0 - 12) / 2, t, h, -12 - z0);
  solid(M.wall, x1 - t / 2, h / 2, (z1 - 9.6) / 2, t, h, z1 + 9.6);
  solid(M.wall, x1 - t / 2, (2.3 + h) / 2, -10.8, t, h - 2.3, 2.4);
  // the front: wall, windows, the wide entrance under the canopy, windows, wall
  const front = [[x0, -18, 'wall'], [-18, -10, 'window'], [-10, -2.2, 'wall'], [-2.2, 2.2, 'door'], [2.2, 6, 'wall'], [6, 16, 'window'], [16, x1, 'wall']];
  for (const [a, b, k] of front) {
    const w = b - a, x = (a + b) / 2;
    if (k === 'wall') solid(M.wall, x, h / 2, z1 - t / 2, w, h, t);
    else if (k === 'window') { solid(M.wall, x, 0.45, z1 - t / 2, w, 0.9, t); solid(M.wall, x, (2.4 + h) / 2, z1 - t / 2, w, h - 2.4, t); B.add(M.glass, x, 1.65, z1 - t / 2, w, 1.5, 0.04); }
    else solid(M.wall, x, (2.6 + h) / 2, z1 - t / 2, w, h - 2.6, t);
  }
  // the windows are glass you can see out of, and bullets go through (not solid)
  for (const [a, b, k] of front) if (k === 'window') { const w = b - a; map.solid((a + b) / 2, 1.65, z1 - t / 2, w, 1.5, t, { proxy: null, physics: true, player: true }); }
  B.add(M.stripe, xm, 0.25, z1 + 0.01, x1 - x0, 0.5, 0.02);
  // the roof over all of it (rain doesn't get in)
  solid(M.roof, xm, h + 0.15, zm, x1 - x0 + 0.4, 0.3, z1 - z0 + 0.4, { walk: true });
  B.add(M.trim, xm, h + 0.35, z1 + 0.2, x1 - x0 + 0.4, 0.12, 0.12);
  B.add(M.ceiling, xm, h - 0.006, zm, x1 - x0 - 0.1, 0.01, z1 - z0 - 0.1);      // the ceiling tiles
  // the sign over the entrance
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture(), emissive: 0xffffff, emissiveMap: signTexture(), emissiveIntensity: def.vs ? 0.55 : 0.1 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 0.2), [M.trim, M.trim, M.trim, M.trim, signMat, M.trim]);
  sign.position.set(0, h + 1.4, z1 - 0.3); add(sign);
  B.add(M.trim, -3, h + 0.6, z1 - 0.3, 0.12, 0.6, 0.12); B.add(M.trim, 3, h + 0.6, z1 - 0.3, 0.12, 0.6, 0.12);

  // ---- inside: the corridor walls (with doorways), the rooms
  const door = 1.6;
  // back of the corridor: OR | ward, each with a doorway
  const backWall = (a, b, doors) => {
    let cur = a;
    for (const d of [...doors, b + door]) {
      const end = Math.min(b, d - door / 2);
      if (end > cur) solid(M.wallIn, (cur + end) / 2, h / 2, CORR.z0 - t / 2, end - cur, h, t);
      if (d <= b) solid(M.wallIn, d, (2.3 + h) / 2, CORR.z0 - t / 2, door, h - 2.3, t);
      cur = d + door / 2;
    }
  };
  backWall(x0 + t, x1 - t, [-15, 0, 14]);
  // between the OR and the ward
  solid(M.wallIn, OR.x1, h / 2, (z0 + CORR.z0) / 2, t, h, CORR.z0 - z0);
  // front of the corridor: the lobby is open to it; the offices have a wall with a door
  solid(M.wallIn, (LOBBY.x1 + 7) / 2 + 0.6, h / 2, CORR.z1 + t / 2, 7 - LOBBY.x1 + 1.2, h, t);
  solid(M.wallIn, (8.6 + x1) / 2, h / 2, CORR.z1 + t / 2, x1 - 8.6, h, t);
  solid(M.wallIn, 7.8, (2.3 + h) / 2, CORR.z1 + t / 2, door, h - 2.3, t);
  solid(M.wallIn, LOBBY.x1, h / 2, (CORR.z1 + z1) / 2, t, h, z1 - CORR.z1 - 2.4);    // lobby | offices
  // a stripe along the corridor walls
  B.add(M.stripe, 0, 1.0, CORR.z0 + 0.01, x1 - x0, 0.12, 0.02);
  B.add(M.stripe, 9, 1.0, CORR.z1 - 0.01, 26, 0.12, 0.02);
  // ceiling lights all through
  for (let x = x0 + 3; x < x1; x += 5) B.add(M.panel, x, h - 0.02, (CORR.z0 + CORR.z1) / 2, 1.4, 0.04, 0.5);
  for (let x = x0 + 3; x < x1; x += 6) for (const z of [-11, -18]) B.add(M.panel, x, h - 0.02, z, 1.4, 0.04, 0.5);
  for (const [x, z] of [[-17, -0.5], [-10, 1.2], [5, 0], [15, 0]]) B.add(M.panel, x, h - 0.02, z, 1.4, 0.04, 0.5);

  // lobby: the reception desk, rows of waiting chairs, a plant
  solid(M.desk, -12, 0.55, -0.6, 4.4, 1.1, 0.8);
  B.add(M.white, -12, 1.12, -0.6, 4.6, 0.05, 0.95);
  solid(M.desk, -14.6, 0.55, 0.4, 0.8, 1.1, 2.2);
  for (const z of [1.8, 3.0]) for (let x = -20.5; x < -15; x += 0.7) { solid(M.chair, x, 0.23, z, 0.55, 0.46, 0.5, { walk: true }); B.add(M.chair, x, 0.66, z + 0.24, 0.55, 0.5, 0.06); }
  solid(M.trim, -21, 0.35, 3.2, 0.6, 0.7, 0.6, { walk: true });
  B.add(M.green, -21, 1.0, 3.2, 0.9, 0.8, 0.9);

  // the ward: beds along both walls, each with curtains, a drip stand and a cabinet
  const bed = (x, z, ry) => {
    const zf = ry ? -1 : 1;
    solid(M.steel, x, 0.3, z, 1.0, 0.6, 2.1, { walk: true, surface: 'metal' });
    B.add(M.sheet, x, 0.64, z, 0.96, 0.1, 2.0);
    B.add(M.white, x, 0.74, z - zf * 0.75, 0.7, 0.12, 0.38);           // pillow
    B.add(M.steel, x, 0.95, z - zf * 1.05, 1.0, 0.7, 0.05);             // headboard
    solid(M.white, x + 0.85, 0.4, z - zf * 0.8, 0.45, 0.8, 0.45, { walk: true });   // cabinet
    B.add(M.steel, x - 0.75, 0.9, z - zf * 0.7, 0.03, 1.8, 0.03);      // drip stand
    B.add(M.sheet, x - 0.75, 1.75, z - zf * 0.7, 0.12, 0.2, 0.05);
    // curtains on a rail (just visuals: you can walk and shoot through)
    B.add(M.steel, x + 0.65, 2.5, z, 0.03, 0.03, 2.4);
    B.add(M.curtain, x + 0.65, 1.6, z + 0.6, 0.02, 1.7, 1.2);
  };
  for (let x = WARD.x0 + 2.5; x < WARD.x1 - 1.5; x += 3.2) { bed(x, -22.4 + 1.05 + 0.3, 0); bed(x, CORR.z0 - 1.6 - 0.3, 1); }
  solid(M.desk, 18, 0.55, -14, 0.8, 1.1, 3);      // the nurses' station
  B.add(M.white, 18, 1.12, -14, 0.95, 0.05, 3.2);

  // the operating room: the table under the big lamp, carts, an instrument tray
  solid(M.steel, -15, 0.45, -15.5, 0.8, 0.9, 2.2, { walk: true, surface: 'metal' });
  B.add(M.green, -15, 0.93, -15.5, 0.82, 0.06, 2.1);
  B.add(M.steel, -15, h - 0.4, -15.5, 0.06, 0.8, 0.06);
  B.add(M.steel, -15, h - 0.85, -15.5, 1.3, 0.14, 1.0);
  B.add(M.lamp, -15, h - 0.93, -15.5, 1.1, 0.03, 0.8);
  solid(M.steel, -12.6, 0.45, -16.2, 0.8, 0.9, 0.5, { walk: true, surface: 'metal' });
  B.add(M.white, -12.6, 0.91, -16.2, 0.7, 0.02, 0.4);
  solid(M.steel, -19, 0.6, -21.5, 2.4, 1.2, 0.6, { surface: 'metal' });      // the cabinets at the back
  B.add(M.glass, -19, 0.8, -21.18, 2.2, 0.8, 0.02);
  // the anaesthesia machine on its stand, a monitor, the scrub sink along the side wall, a gurney
  solid(M.trim, -17.4, 0.7, -14.2, 0.7, 1.4, 0.6, { surface: 'metal' });
  B.add(M.glass, -17.4, 1.55, -14.2, 0.6, 0.4, 0.05);
  B.add(M.steel, -12.8, 1.2, -14.4, 0.04, 2.4, 0.04);
  B.add(M.trim, -12.8, 2.0, -14.4, 0.5, 0.35, 0.1);
  solid(M.steel, -21.4, 0.5, -11, 0.7, 1.0, 4, { surface: 'metal' });
  B.add(M.white, -21.4, 1.02, -11, 0.72, 0.04, 4.02);
  solid(M.steel, -11, 0.45, -9, 0.7, 0.9, 2, { walk: true, surface: 'metal' });
  B.add(M.sheet, -11, 0.92, -9, 0.66, 0.06, 1.9);
  const orLight = new THREE.SpotLight(0xfffbea, def.vs ? 40 : 18, 9, 0.7, 0.5, 1.4);
  orLight.position.set(-15, h - 0.9, -15.5); orLight.target.position.set(-15, 0, -15.5);
  add(orLight); add(orLight.target);

  // ---- the ambulance bay: a canopy on posts, an ambulance parked under it
  const by = 3.4, bx = (BAY.x0 + BAY.x1) / 2, bz = (BAY.z0 + BAY.z1) / 2;
  solid(M.white, bx, by + 0.2, bz, BAY.x1 - BAY.x0, 0.4, BAY.z1 - BAY.z0, { walk: true });
  B.add(M.red, bx, by + 0.2, BAY.z1 + 0.01, BAY.x1 - BAY.x0, 0.3, 0.02);
  for (const x of [BAY.x0 + 0.4, BAY.x1 - 0.4]) solid(M.trim, x, by / 2, BAY.z1 - 0.4, 0.3, by, 0.3, { surface: 'metal' });
  for (let x = BAY.x0 + 2; x < BAY.x1; x += 4) B.add(M.panel, x, by - 0.01, bz, 1.4, 0.03, 0.5);
  const ambulance = (cx, cz, yaw) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at2 = (ox, oz) => [cx + ox * c + oz * s, cz - ox * s + oz * c];
    const box = (mat, ox, y, oz, w, hh, d) => { const [px, pz] = at2(ox, oz); B.addGeo(mat, new THREE.BoxGeometry(w, hh, d), new THREE.Matrix4().compose(new THREE.Vector3(px, y, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1))); };
    box(M.amb, 0, 1.45, -0.6, 2.2, 2.2, 3.8);        // the box at the back
    box(M.amb, 0, 1.05, 2.0, 2.1, 1.4, 1.6);         // the cab
    box(M.glass, 0, 1.4, 2.82, 1.9, 0.6, 0.04);
    box(M.red, 0, 1.2, -0.6, 2.22, 0.3, 3.82);       // the red band
    box(M.red, 0, 2.62, 1.0, 1.2, 0.14, 0.3);        // the light bar
    for (const [ox, oz] of [[1.05, 1.9], [-1.05, 1.9], [1.05, -1.6], [-1.05, -1.6]]) { const [px, pz] = at2(ox, oz); B.addGeo(M.tire, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), new THREE.Matrix4().compose(new THREE.Vector3(px, 0.42, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, Math.PI / 2, 'YXZ')), new THREE.Vector3(1, 1, 1))); }
    for (const oz of [-1.4, 0.2, 1.8]) { const [px, pz] = at2(0, oz); map.solid(px, 1.25, pz, 1.9, 2.5, 1.9, { proxy, surface: 'metal', walk: true, body: 'cars' }); }
  };
  ambulance(-3.6, 8.2, Math.PI);
  // two cars on the lot
  const car = (cx, cz, yaw, mat) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const box = (m, ox, y, oz, w, hh, d) => B.addGeo(m, new THREE.BoxGeometry(w, hh, d), new THREE.Matrix4().compose(new THREE.Vector3(cx + ox * c + oz * s, y, cz - ox * s + oz * c), q, new THREE.Vector3(1, 1, 1)));
    box(mat, 0, 0.6, 0, 1.8, 0.7, 4.3); box(mat, 0, 1.2, -0.2, 1.6, 0.6, 2.2); box(M.glass, 0, 1.2, 0.92, 1.5, 0.48, 0.04);
    for (const oz of [-1.3, 0, 1.3]) map.solid(cx + oz * s, 0.7, cz + oz * c, 1.5, 1.4, 1.5, { proxy, surface: 'metal', walk: true, body: 'cars' });
  };
  car(-25, 27.5, 0.05, M.carA);
  car(-16, 27.6, Math.PI - 0.08, M.carB);
  car(8, 27.4, 0.1, M.carB);

  // light poles round the lot (the Stalker sits on them in VS Undead)
  map.perches = [];
  for (const [x, z] of [[-30, 14], [-12, 32], [10, 14], [32, 32], [34, 6]]) {
    solid(M.trim, x, 3.5, z, 0.22, 7, 0.22, { surface: 'metal' });
    B.add(M.trim, x, 7.05, z + 0.6, 0.3, 0.1, 1.4);
    B.add(M.lamp, x, 6.98, z + 1.0, 0.5, 0.04, 0.4);
    map.perches.push({ x, z, h: 7.2, top: new THREE.Vector3(x, 7.2, z) });
  }
  // a low hedge along the lot's edge and a bench out front
  for (const [x, z, w, d] of [[-36, 19, 0.8, 30], [-20, 5.2, 4, 0.8], [16, 5.2, 8, 0.8]]) solid(M.green, x, 0.45, z, w, 0.9, d, { walk: true, surface: 'dirt' });
  solid(M.desk, 12, 0.25, 6.4, 2, 0.5, 0.6, { walk: true });

  for (const m of B.build()) add(m);

  // ---- lights: soft fill inside, the bay, and (at night) the lot
  const inside = [[-14, 1.6, 0], [0, 1.6, -4.2], [14, 1.6, -4.2], [6, 1.6, -15], [-14, 1.6, -14]];
  for (const [x, y, z] of inside) { const l = new THREE.PointLight(0xe8fff2, def.vs ? 5 : 3, 14, 1.6); l.position.set(x, y + 1.6, z); add(l); }
  const bayLight = new THREE.PointLight(0xfff0d8, def.vs ? 9 : 4, 16, 1.5); bayLight.position.set(0, by - 0.5, bz); add(bayLight);
  let flick = 0;
  map.updaters.push((dt) => { flick += dt; M.panel.emissiveIntensity = (def.vs ? 1.6 : 0.9) * (Math.sin(flick * 31) > 0.985 ? 0.25 : 1); });

  // ---- things that blow up and burn: oxygen tanks (barrels) and supply crates
  for (const [k, x, z, yaw] of [['barrel', -20.8, -22.6, 0], ['barrel', -20, -22.9, 0.4], ['crate', 20.8, -2.9, 0.1], ['crate', 20.6, 1.0, 0.3],
    ['barrel', -5.6, 9.8, 0], ['crate', 9.6, 9.8, 0.2], ['barrel', 30, 24, 0], ['crate', -30, 24, 0.4], ['barrel', 20, -22.8, 0]]) map.hazardIfClear(k, x, z, yaw);
}

export const HOSPITAL = hospitalMap('hospital');
export const HOSPITAL_VS = hospitalMap('hospital_vs', { vs: true });
