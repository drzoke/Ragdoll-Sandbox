import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { canvasTexture } from '../core/util.js';
import { BoxBatch, mergeGeometries } from './build.js';

// VS Undead's second map: Last Stop, a gas station and an all-night diner on an empty highway at
// night. Pumps under a lit canopy (they blow up), a convenience store you can get into and onto
// (the stairs round the side go up to the roof), the diner across the lot, wrecked cars on the
// road, two billboards and the tall sodium lamps the Stalker likes to sit on. Dry grass all round.

const HALF = 40;
const FOG = 0x0f1218;

let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const r = (a, b) => a + rnd() * (b - a);

// where things are (x, z): the road runs along x
const ROAD = { z0: 16, z1: 28 };
const LOT = { x0: -27, x1: 13, z0: -13, z1: 16 };
const STORE = { x0: -24, x1: -8, z0: -22, z1: -12, h: 4.2 };
const DINER = { x0: 11, x1: 27, z0: -21, z1: -9, h: 4 };
const CANOPY = { x0: -16, x1: 2, z0: -2, z1: 8, y: 5 };
// the stairs up the east side of the store: 15 steps of 0.3 m, climbing towards -z
const STAIR = { x0: -7.85, x1: -6.55, z0: -12.6, step: 0.5, rise: 0.3, n: 15 };
const STAIR_TOP_Z = STAIR.z0 - STAIR.n * STAIR.step;
const ROOF_Y = STORE.h + 0.25;

function groundTexture() {
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#3a3520'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      const x = Math.random() * w, y = Math.random() * h, rr = 30 + Math.random() * 140;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      const c = Math.random() < 0.5 ? '52,42,28' : Math.random() < 0.5 ? '30,30,20' : '74,64,38';
      gr.addColorStop(0, `rgba(${c},${0.25 + Math.random() * 0.35})`); gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 3 + Math.random() * 9, a = Math.random() * Math.PI;
      const v = 70 + Math.random() * 60;
      g.strokeStyle = `rgba(${v + 35},${v + 25},${v * 0.5},${0.18 + Math.random() * 0.3})`;
      g.lineWidth = 1 + Math.random();
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, { repeat: true });
}

function asphaltTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#2a2b2d'; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    // cracks and tar patches
    g.strokeStyle = 'rgba(10,10,10,0.55)'; g.lineWidth = 1.4;
    for (let i = 0; i < 14; i++) {
      let x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(12,12,12,${0.2 + Math.random() * 0.25})`; g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 70, 14 + Math.random() * 40); }
  }, { repeat: true });
}

function concreteTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#6d6c67'; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    // slab joints, oil stains
    g.strokeStyle = 'rgba(30,30,28,0.6)'; g.lineWidth = 2;
    for (const p of [0, w / 2]) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
    for (let i = 0; i < 12; i++) {
      const x = Math.random() * w, y = Math.random() * h, rr = 10 + Math.random() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(20,18,15,${0.25 + Math.random() * 0.3})`); gr.addColorStop(1, 'rgba(20,18,15,0)');
      g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }, { repeat: true });
}

function tuftTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x0 = w * (0.2 + Math.random() * 0.6), lean = (Math.random() - 0.5) * 60, top = h * (0.05 + Math.random() * 0.45);
      const v = 80 + Math.random() * 70;
      g.strokeStyle = `rgb(${v + 40},${v + 28},${v * 0.5})`;
      g.lineWidth = 2 + Math.random() * 2;
      g.beginPath(); g.moveTo(x0, h); g.quadraticCurveTo(x0 + lean * 0.3, (h + top) / 2, x0 + lean, top); g.stroke();
    }
  });
}

/** Neon on a dark board: the text glows (used as an emissive map). */
function signTexture(lines, { w = 512, h = 160, color = '#ff3c6e', bg = '#120a10', font = 'bold 92px sans-serif' } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach(([text, f, c], i) => {
      g.font = f || font;
      g.shadowColor = c || color; g.shadowBlur = 18;
      g.fillStyle = c || color;
      g.fillText(text, w / 2, h * (lines.length === 1 ? 0.5 : 0.3 + i * 0.45));
    });
  });
}

function billboardTexture(kind) {
  return canvasTexture(512, 224, (g, w, h) => {
    if (kind === 0) {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#d9a63a'); gr.addColorStop(1, '#a8402a');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff3d8'; g.font = 'bold 54px sans-serif'; g.textAlign = 'left';
      g.fillText('LAST STOP', 26, 80);
      g.font = 'bold 30px sans-serif'; g.fillText('GAS · FOOD · COFFEE', 26, 128);
      g.fillStyle = '#2a1a12'; g.font = 'bold 24px sans-serif'; g.fillText('NEXT EXIT  ·  OPEN 24 HOURS', 26, 182);
    } else {
      g.fillStyle = '#20384d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8eef2'; g.font = 'bold 50px sans-serif'; g.textAlign = 'left';
      g.fillText('MOTEL 9 MILES', 26, 84);
      g.font = 'bold 28px sans-serif'; g.fillStyle = '#ffd35a'; g.fillText('VACANCY  ·  POOL  ·  TV', 26, 140);
    }
    // weathering
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 1 + Math.random() * 3); }
    g.fillStyle = 'rgba(60,40,30,0.35)'; for (let i = 0; i < 6; i++) g.fillRect(Math.random() * w, 0, 3 + Math.random() * 6, h);
  });
}

const inRect = (x, z, R, m = 0) => x > R.x0 - m && x < R.x1 + m && z > R.z0 - m && z < R.z1 + m;

export const HIGHWAY = {
  id: 'highway',
  name: 'Last Stop',
  desc: 'A gas station and an all-night diner on an empty highway at night.',
  hidden: true,                 // VS Undead only: not in the Maps list
  vs: true,
  sky: FOG,
  fog: [8, 62],
  fogDay: [12, 85],
  timeCore: 'night',
  far: 170,
  bounds: HALF,
  wallHeight: 20,
  sun: 0.55, sunColor: 0x8ea4d6, sunDir: [26, 48, -30],
  hemi: 0.62, hemiSky: 0x48546e, hemiGround: 0x24221c, env: 0.14,
  playerSpawn: { pos: [-7, 0, 10.5], yaw: 0 },
  ragdollSpawn: { pos: [0, 0, -30], yaw: 0 },
  merchantSpot: { pos: [5, 0, -4], yaw: -Math.PI / 2 },
  merchantFrom: [46, 0, -4],
  powerSpot: [-21, 0, 4], powerYaw: Math.PI / 2,
  noRagdoll: true,
  perchHide: 'up on the lamp posts and billboards', perchIn: 'up on the lamps', perchGo: 'the lamp posts',     // (the Stalker)
  dryGrass: true,
  buttons: [],
  /** Where a grass fire can't creep: the road, the lot and the buildings. */
  bareGround(x, z) { return (z > ROAD.z0 - 0.5 && z < ROAD.z1 + 0.5) || inRect(x, z, LOT, 0.5) || inRect(x, z, STORE, 0.5) || inRect(x, z, DINER, 0.5); },
  /**
   * Zombies after someone on the store roof go round to the stairs (and back down the same way).
   * (x, y, z) = the zombie's feet, (tx, ty, tz) = its prey's. Returns a point to head for, or null.
   */
  route(x, y, z, tx, ty, tz) {
    const mx = (STAIR.x0 + STAIR.x1) / 2;
    const gapZ = STAIR_TOP_Z - 0.9;                       // the opening in the low roof wall
    const atStairs = x > STAIR.x0 - 0.5 && x < STAIR.x1 + 0.6 && z < STAIR.z0 + 1.6 && z > STAIR_TOP_Z - 2.3;
    const roof = (px, py) => py > 2.5 && px < STORE.x1 - 0.4 && px > STORE.x0;
    const zRoof = roof(x, y), pRoof = roof(tx, ty);
    if (pRoof && !zRoof) {                                // up the stairs, then in through the gap
      if (atStairs) return y > 3.6 && z < STAIR_TOP_Z + 0.3 ? { x: STORE.x1 - 1.4, z: gapZ } : { x: mx, z: STAIR_TOP_Z - 1 };
      if (y < 1) return { x: mx, z: STAIR.z0 + 1.2 };
      return null;
    }
    if (zRoof && ty < y - 1.5) return x < STORE.x1 - 1.6 ? { x: STORE.x1 - 1.2, z: gapZ } : { x: mx, z: gapZ };   // out through the gap
    if (!zRoof && atStairs && y > 0.5 && ty < y - 1.5) return { x: mx, z: STAIR.z0 + 2 };                       // and down
    return null;
  },



  build(map) {
    seed = 11;
    const add = (o) => map.add(o);
    const proxy = map.cluster();
    const B = new BoxBatch();
    const solid = (mat, x, y, z, w, h, d, o = {}) => {
      if (mat) B.add(mat, x, y, z, w, h, d, o.tile ? { tile: o.tile } : {});
      map.solid(x, y, z, w, h, d, { proxy, surface: o.surface || 'concrete', walk: !!o.walk, body: o.body || 'hw' });
    };
    const M = {
      wall: new THREE.MeshStandardMaterial({ color: 0xb9ae98, roughness: 0.9 }),
      wallDark: new THREE.MeshStandardMaterial({ color: 0x6f675a, roughness: 0.9 }),
      diner: new THREE.MeshStandardMaterial({ color: 0xc8cbc6, roughness: 0.45, metalness: 0.5 }),
      dinerStripe: new THREE.MeshStandardMaterial({ color: 0x9b2a2a, roughness: 0.6 }),
      roof: new THREE.MeshStandardMaterial({ color: 0x45464a, roughness: 0.95 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, metalness: 0.4 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x7d8288, roughness: 0.45, metalness: 0.7 }),
      rust: new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.9, metalness: 0.3 }),
      canopy: new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.6 }),
      canopyRed: new THREE.MeshStandardMaterial({ color: 0xb3261c, roughness: 0.55 }),
      lightPanel: new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff0d0, emissiveIntensity: 2.2 }),
      sodium: new THREE.MeshStandardMaterial({ color: 0xffc46a, emissive: 0xffa040, emissiveIntensity: 2.6 }),
      shelf: new THREE.MeshStandardMaterial({ color: 0x8c8f94, roughness: 0.6, metalness: 0.4 }),
      goods: new THREE.MeshStandardMaterial({ color: 0xc4573a, roughness: 0.8 }),
      goods2: new THREE.MeshStandardMaterial({ color: 0x3a7ac4, roughness: 0.8 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.7 }),
      tile: new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.5 }),
      booth: new THREE.MeshStandardMaterial({ color: 0x8c1f22, roughness: 0.55 }),
      counter: new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.35, metalness: 0.3 }),
      line: new THREE.MeshStandardMaterial({ color: 0xd8d4c4, roughness: 0.8 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xd2a326, roughness: 0.8 }),
      dumpster: new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 0.7, metalness: 0.4 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.1, metalness: 0.6 }),
      burnt: new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.95, metalness: 0.2 }),
      carA: new THREE.MeshStandardMaterial({ color: 0x5a6e7c, roughness: 0.45, metalness: 0.6 }),
      carB: new THREE.MeshStandardMaterial({ color: 0x7c3a2e, roughness: 0.45, metalness: 0.6 }),
      carC: new THREE.MeshStandardMaterial({ color: 0xa69a7c, roughness: 0.45, metalness: 0.6 }),
      fence: new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.5, metalness: 0.6 }),
    };

    // ---- the ground: dry grass, the road and the lot
    const tex = groundTexture(); tex.repeat.set(200 / 7, 200 / 7);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, color: 0xb0a890 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.userData.surface = 'dirt';
    add(floor); map.floor = floor; map.solidMeshes.push(floor);
    const asphalt = asphaltTexture(); asphalt.repeat.set(120 / 8, 12 / 8);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(120, ROAD.z1 - ROAD.z0), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9 }));
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0.016, (ROAD.z0 + ROAD.z1) / 2); road.receiveShadow = true; road.userData.surface = 'concrete';
    add(road); map.solidMeshes.push(road);
    const conc = concreteTexture(); conc.repeat.set((LOT.x1 - LOT.x0) / 6, (LOT.z1 - LOT.z0) / 6);
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(LOT.x1 - LOT.x0, LOT.z1 - LOT.z0), new THREE.MeshStandardMaterial({ map: conc, roughness: 0.85 }));
    lot.rotation.x = -Math.PI / 2; lot.position.set((LOT.x0 + LOT.x1) / 2, 0.018, (LOT.z0 + LOT.z1) / 2); lot.receiveShadow = true; lot.userData.surface = 'concrete';
    add(lot); map.solidMeshes.push(lot);
    // road markings: the double yellow, the dashed lanes, the edge lines
    const P = new BoxBatch();
    for (const dz of [-0.12, 0.12]) P.add(M.yellow, 0, 0.022, (ROAD.z0 + ROAD.z1) / 2 + dz, 120, 0.004, 0.12);
    for (const z of [ROAD.z0 + 0.35, ROAD.z1 - 0.35]) P.add(M.line, 0, 0.022, z, 120, 0.004, 0.14);
    for (const z of [ROAD.z0 + 3, ROAD.z1 - 3]) for (let x = -60; x < 60; x += 9) P.add(M.line, x, 0.022, z, 3.2, 0.004, 0.13);
    // parking bays along the store and the diner
    for (let x = -26; x < 12; x += 3) if (x < -9 || x > 9) P.add(M.line, x, 0.024, -10.5, 0.12, 0.004, 4.5);
    for (const m of P.build({ castShadow: false })) add(m);

    // dry grass tufts, off the road and the lot (one instanced draw)
    const tuftMat = new THREE.MeshStandardMaterial({ map: tuftTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, color: 0xa69a7a });
    const planes = [];
    for (let i = 0; i < 3; i++) planes.push({ geo: new THREE.PlaneGeometry(0.7, 0.5).translate(0, 0.25, 0), matrix: new THREE.Matrix4().makeRotationY((i / 3) * Math.PI) });
    const N = 2200;
    const tufts = new THREE.InstancedMesh(mergeGeometries(planes), tuftMat, N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < N * 3 && n < N; i++) {
      p.set(r(-HALF - 6, HALF + 6), 0, r(-HALF - 6, HALF + 6));
      if (HIGHWAY.bareGround(p.x, p.z)) continue;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r(0, Math.PI));
      const k = r(0.6, 1.5);
      s.set(k, k * r(0.7, 1.3), k);
      tufts.setMatrixAt(n++, m4.compose(p, q, s));
    }
    tufts.count = n;
    tufts.frustumCulled = false;
    add(tufts); map.decor.push(tufts);

    // ---- the canopy over the pumps, lit underneath
    const C = CANOPY, cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2;
    B.add(M.canopy, cx, C.y + 0.25, cz, C.x1 - C.x0, 0.5, C.z1 - C.z0);
    B.add(M.canopyRed, cx, C.y + 0.25, C.z1 + 0.01, C.x1 - C.x0 + 0.02, 0.36, 0.02);
    B.add(M.canopyRed, cx, C.y + 0.25, C.z0 - 0.01, C.x1 - C.x0 + 0.02, 0.36, 0.02);
    B.add(M.canopyRed, C.x0 - 0.01, C.y + 0.25, cz, 0.02, 0.36, C.z1 - C.z0);
    B.add(M.canopyRed, C.x1 + 0.01, C.y + 0.25, cz, 0.02, 0.36, C.z1 - C.z0);
    map.solid(cx, C.y + 0.25, cz, C.x1 - C.x0, 0.5, C.z1 - C.z0, { proxy, surface: 'metal', walk: true, body: 'canopy' });
    for (const x of [C.x0 + 2, C.x1 - 2]) for (const z of [C.z0 + 2, C.z1 - 2]) solid(M.canopy, x, C.y / 2, z, 0.45, C.y, 0.45, { surface: 'metal' });
    for (let x = C.x0 + 2; x < C.x1 - 1; x += 3.4) for (const z of [C.z0 + 2.5, C.z1 - 2.5]) B.add(M.lightPanel, x, C.y - 0.005, z, 1.6, 0.02, 0.6);
    const canopyLight = new THREE.PointLight(0xfff0d8, 22, 22, 1.4);
    canopyLight.position.set(cx, C.y - 0.6, cz);
    add(canopyLight);
    // the pump islands (the pumps themselves are hazards: see the end)
    for (const z of [1.2, 4.8]) solid(M.wallDark, -7, 0.1, z, 10.5, 0.2, 1.4, { walk: true });
    // a price sign on a pole by the road
    const priceTex = signTexture([['GAS', 'bold 56px sans-serif', '#ffe9c0'], ['3.99', 'bold 64px monospace', '#ff5a3a']], { w: 256, h: 256, bg: '#15171b' });
    solid(M.trim, -24, 3.5, 13.5, 0.3, 7, 0.3, { surface: 'metal' });
    const priceMat = new THREE.MeshStandardMaterial({ map: priceTex, emissive: 0xffffff, emissiveMap: priceTex, emissiveIntensity: 0.9 });
    const price = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 0.25), [M.trim, M.trim, M.trim, M.trim, priceMat, priceMat]);
    price.position.set(-24, 7.6, 13.5); add(price);

    // ---- the convenience store: walls with a door and two big windows, the roof you can stand on
    const S = STORE, sh = S.h, t = 0.3;
    const sxm = (S.x0 + S.x1) / 2, szm = (S.z0 + S.z1) / 2;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(S.x1 - S.x0, S.z1 - S.z0), M.floor);
    fl.rotation.x = -Math.PI / 2; fl.position.set(sxm, 0.03, szm); fl.receiveShadow = true; fl.userData.surface = 'concrete';
    add(fl); map.solidMeshes.push(fl);
    // back and side walls
    solid(M.wall, sxm, sh / 2, S.z0 + t / 2, S.x1 - S.x0, sh, t);
    solid(M.wall, S.x0 + t / 2, sh / 2, szm, t, sh, S.z1 - S.z0);
    solid(M.wall, S.x1 - t / 2, sh / 2, szm, t, sh, S.z1 - S.z0);
    // the front: window | door | window, with a sill and a header
    const fz = S.z1 - t / 2;
    const front = [[S.x0, -22.6, 'wall'], [-22.6, -18.4, 'window'], [-18.4, -17.2, 'wall'], [-17.2, -15.6, 'door'], [-15.6, -14.4, 'wall'], [-14.4, -9.6, 'window'], [-9.6, S.x1, 'wall']];
    for (const [a, b, k] of front) {
      const w = b - a, x = (a + b) / 2;
      if (k === 'wall') solid(M.wall, x, sh / 2, fz, w, sh, t);
      else if (k === 'window') { solid(M.wall, x, 0.5, fz, w, 1, t); solid(M.wall, x, (2.5 + sh) / 2, fz, w, sh - 2.5, t); B.add(M.trim, x, 1.02, fz, w, 0.05, t + 0.06); }
      else solid(M.wall, x, (2.3 + sh) / 2, fz, w, sh - 2.3, t);
    }
    B.add(M.canopyRed, sxm, sh - 0.4, S.z1 + 0.02, S.x1 - S.x0, 0.6, 0.06);     // the red band over the front
    // the roof: a slab with a low wall round it (a gap where the stairs come up)
    solid(M.roof, sxm, sh + 0.125, szm, S.x1 - S.x0, 0.25, S.z1 - S.z0, { walk: true });
    const pt = 0.2, ph = 0.55;
    solid(M.wallDark, sxm, ROOF_Y + ph / 2, S.z0 + pt / 2, S.x1 - S.x0, ph, pt);
    solid(M.wallDark, sxm, ROOF_Y + ph / 2, S.z1 - pt / 2, S.x1 - S.x0, ph, pt);
    solid(M.wallDark, S.x0 + pt / 2, ROOF_Y + ph / 2, szm, pt, ph, S.z1 - S.z0);
    const gap0 = STAIR_TOP_Z - 1.8, gap1 = STAIR_TOP_Z + 0.2;      // the opening at the top of the stairs
    solid(M.wallDark, S.x1 - pt / 2, ROOF_Y + ph / 2, (S.z1 + gap1) / 2, pt, ph, S.z1 - gap1);
    if (gap0 > S.z0) solid(M.wallDark, S.x1 - pt / 2, ROOF_Y + ph / 2, (gap0 + S.z0) / 2, pt, ph, gap0 - S.z0);
    // a rooftop AC unit to hide behind
    solid(M.metal, -19, ROOF_Y + 0.6, -18, 2, 1.2, 1.4, { walk: true, surface: 'metal' });
    // inside: two rows of shelves, the counter by the door, a cooler at the back
    for (const z of [-16.2, -19]) {
      solid(M.shelf, -19, 0.8, z, 6, 1.6, 0.7, { surface: 'metal' });
      for (let x = -21.6; x < -16.4; x += 0.55) for (const y of [0.45, 0.95, 1.4]) B.add(rnd() < 0.5 ? M.goods : M.goods2, x + r(-0.05, 0.05), y, z + (rnd() < 0.5 ? -0.25 : 0.25), 0.36, 0.28, 0.18);
    }
    solid(M.counter, -12.5, 0.55, -14.2, 3.4, 1.1, 0.8);
    solid(M.glass, -10, 1.1, -21.3, 3.2, 2.2, 0.8, { surface: 'metal' });
    const storeLight = new THREE.PointLight(0xdfffe8, 7, 14, 1.6);
    storeLight.position.set(-16, sh - 0.4, -17);
    add(storeLight);
    for (const x of [-21, -16, -11]) B.add(M.lightPanel, x, sh - 0.02, -17, 1.8, 0.04, 0.4);
    // the stairs up the east side, with a rail on the outside
    // (the steps are for you and for the bullets; bodies get one smooth slope under them instead, so a
    // zombie's feet don't catch on every step edge and trip it up)
    const smx = (STAIR.x0 + STAIR.x1) / 2;
    const sw = STAIR.x1 - STAIR.x0;
    for (let i = 0; i < STAIR.n; i++) {
      const top = (i + 1) * STAIR.rise, z = STAIR.z0 - (i + 0.5) * STAIR.step;
      B.add(M.wallDark, smx, top / 2, z, sw, top, STAIR.step);
      map.solid(smx, top / 2, z, sw, top, STAIR.step, { proxy, player: false, physics: false });
      // what you (and the zombies) walk on: three small steps for each one you see, so the climb is smooth
      for (let k = 0; k < 3; k++) {
        const h = (i + 1) * STAIR.rise + (k - 1) * STAIR.rise / 3, d = STAIR.step / 3, zz = STAIR.z0 - i * STAIR.step - (k + 0.5) * d;
        map.addCollider(new THREE.Vector3(STAIR.x0, 0, zz - d / 2), new THREE.Vector3(STAIR.x1, h, zz + d / 2), { walk: true, surface: 'concrete' });
      }
    }
    {
      const run = STAIR.n * STAIR.step, rise = STAIR.n * STAIR.rise, th = Math.atan2(rise, run), len = Math.hypot(run, rise), thick = 0.3;
      const nY = Math.cos(th), nZ = Math.sin(th);
      const slope = map.compound('hw-stairs');
      slope.addShape(new CANNON.Box(new CANNON.Vec3((STAIR.x1 - STAIR.x0) / 2, thick / 2, len / 2)),
        new CANNON.Vec3(smx, rise / 2 + 0.12 - nY * thick / 2, STAIR.z0 - run / 2 - nZ * thick / 2),      // (level with what you walk on)
        new CANNON.Quaternion().setFromEuler(th, 0, 0));
    }
    const landingY = STAIR.n * STAIR.rise;
    solid(M.wallDark, (STORE.x1 + STAIR.x1) / 2, landingY / 2, STAIR_TOP_Z - 1, STAIR.x1 - STORE.x1, landingY, 2, { walk: true });     // (right up against the store: no gap)
    const railX = STAIR.x1 + 0.05;
    for (let i = 0; i <= STAIR.n; i += 3) B.add(M.metal, railX, i * STAIR.rise + 0.5, STAIR.z0 - i * STAIR.step, 0.05, 1, 0.05);
    const railLen = Math.hypot(STAIR.n * STAIR.step, STAIR.n * STAIR.rise);
    B.add(M.metal, railX, STAIR.n * STAIR.rise / 2 + 1, STAIR.z0 - STAIR.n * STAIR.step / 2, 0.05, 0.05, railLen);
    // (the rail's slope: one long bar set at the stair angle)
    {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, railLen), M.metal);
      bar.position.set(railX, STAIR.n * STAIR.rise / 2 + 1, STAIR.z0 - STAIR.n * STAIR.step / 2);
      bar.rotation.x = Math.atan2(STAIR.n * STAIR.rise, STAIR.n * STAIR.step);
      add(bar);
    }

    // ---- the diner: a long chrome box with windows on the lot side, booths inside, neon on the roof
    const D = DINER, dh = D.h;
    const dxm = (D.x0 + D.x1) / 2, dzm = (D.z0 + D.z1) / 2;
    const dfl = new THREE.Mesh(new THREE.PlaneGeometry(D.x1 - D.x0, D.z1 - D.z0), M.tile);
    dfl.rotation.x = -Math.PI / 2; dfl.position.set(dxm, 0.03, dzm); dfl.receiveShadow = true; dfl.userData.surface = 'concrete';
    add(dfl); map.solidMeshes.push(dfl);
    solid(M.diner, dxm, dh / 2, D.z0 + t / 2, D.x1 - D.x0, dh, t, { surface: 'metal' });
    solid(M.diner, D.x1 - t / 2, dh / 2, dzm, t, dh, D.z1 - D.z0, { surface: 'metal' });
    // west wall with the door
    const wx = D.x0 + t / 2;
    for (const [a, b, k] of [[D.z0, -15.8, 'wall'], [-15.8, -14.2, 'door'], [-14.2, D.z1, 'wall']]) {
      const w = b - a, z = (a + b) / 2;
      if (k === 'wall') solid(M.diner, wx, dh / 2, z, t, dh, w, { surface: 'metal' });
      else solid(M.diner, wx, (2.3 + dh) / 2, z, t, dh - 2.3, w, { surface: 'metal' });
    }
    // north wall: a row of windows looking out over the lot
    const nz = D.z1 - t / 2;
    solid(M.diner, dxm, 0.5, nz, D.x1 - D.x0, 1, t, { surface: 'metal' });
    solid(M.diner, dxm, (2.4 + dh) / 2, nz, D.x1 - D.x0, dh - 2.4, t, { surface: 'metal' });
    for (let x = D.x0 + 0.15; x <= D.x1 - 0.1; x += 3.2) solid(M.diner, x, 1.7, nz, 0.3, 1.4, t, { surface: 'metal' });
    for (const z of [D.z1 + 0.02, D.z0 - 0.02]) B.add(M.dinerStripe, dxm, 0.75, z, D.x1 - D.x0, 0.22, 0.04);
    B.add(M.dinerStripe, D.x0 - 0.02, 0.75, dzm, 0.04, 0.22, D.z1 - D.z0);
    solid(M.roof, dxm, dh + 0.12, dzm, D.x1 - D.x0 + 0.3, 0.24, D.z1 - D.z0 + 0.3, { walk: true });
    // inside: booths along the windows, the counter with stools, the kitchen pass at the back
    for (let x = D.x0 + 1.6; x < D.x1 - 1; x += 3.2) {
      solid(M.booth, x - 0.85, 0.5, D.z1 - 1.1, 0.5, 1, 1.4);
      solid(M.booth, x + 0.85, 0.5, D.z1 - 1.1, 0.5, 1, 1.4);
      solid(M.counter, x, 0.72, D.z1 - 1.1, 1.0, 0.06, 1.1);
      B.add(M.trim, x, 0.36, D.z1 - 1.1, 0.12, 0.72, 0.12);
    }
    solid(M.counter, dxm + 1, 0.55, -15.5, 11, 1.1, 0.8);
    for (let x = dxm - 4; x < dxm + 6; x += 1.4) { B.add(M.booth, x, 0.72, -14.5, 0.42, 0.1, 0.42); B.add(M.metal, x, 0.36, -14.5, 0.08, 0.72, 0.08); }
    solid(M.metal, dxm + 1, 1, D.z0 + 0.8, 12, 2, 0.9, { surface: 'metal' });
    const dinerLight = new THREE.PointLight(0xffe6c0, 7, 16, 1.5);
    dinerLight.position.set(dxm, dh - 0.4, dzm);
    add(dinerLight);
    for (let x = D.x0 + 2; x < D.x1 - 1; x += 4) B.add(M.lightPanel, x, dh - 0.02, dzm, 0.5, 0.04, 2.5);
    // the neon on the roof
    const neonTex = signTexture([['DINER', 'bold 110px sans-serif', '#ff3c6e']], { w: 512, h: 160 });
    const neonMat = new THREE.MeshStandardMaterial({ color: 0x220a12, emissive: 0xffffff, emissiveMap: neonTex, emissiveIntensity: 2.2, map: neonTex });
    const neon = new THREE.Mesh(new THREE.BoxGeometry(6, 1.9, 0.2), [M.trim, M.trim, M.trim, M.trim, neonMat, neonMat]);
    neon.position.set(dxm, dh + 1.5, D.z1 - 0.6); add(neon);
    const openTex = signTexture([['OPEN 24 HRS', 'bold 70px sans-serif', '#4af0ff']], { w: 512, h: 110 });
    const openMat = new THREE.MeshStandardMaterial({ color: 0x07141a, emissive: 0xffffff, emissiveMap: openTex, emissiveIntensity: 1.8, map: openTex });
    const open = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 0.1), [M.trim, M.trim, M.trim, M.trim, openMat, openMat]);
    open.position.set(D.x0 + 3, 3.1, D.z1 + 0.12); add(open);
    for (const x of [dxm - 2.6, dxm + 2.6]) B.add(M.trim, x, dh + 0.5, D.z1 - 0.6, 0.12, 0.8, 0.12);
    const neonLight = new THREE.PointLight(0xff3c6e, 9, 18, 1.5);
    neonLight.position.set(dxm, dh + 1.2, D.z1 + 1.5);
    add(neonLight);
    // a dumpster round the back
    solid(M.dumpster, D.x1 + 1.6, 0.7, -12, 1.6, 1.4, 2.6, { surface: 'metal', walk: true });

    // ---- sodium lamps (the Stalker sits up on these) and the two billboards
    map.perches = [];
    const lamps = [[-27.5, 14.5], [13.5, 14.5], [-27.5, -14], [13.5, -6.5], [-2, -26], [32, 30.5], [-34, 30.5], [0, 30.5]];
    const lampLights = [];
    for (const [x, z] of lamps) {
      const hh = 7.5;
      solid(M.metal, x, hh / 2, z, 0.22, hh, 0.22, { surface: 'metal' });
      const dir = z > 20 ? -1 : 1;     // the arm reaches over the road / the lot
      B.add(M.metal, x, hh, z + dir * 0.8, 0.12, 0.12, 1.7);
      B.add(M.trim, x, hh - 0.08, z + dir * 1.55, 0.4, 0.16, 0.65);
      B.add(M.sodium, x, hh - 0.17, z + dir * 1.55, 0.32, 0.02, 0.5);
      map.perches.push({ x, z, h: hh, top: new THREE.Vector3(x, hh + 0.1, z) });
      lampLights.push([x, hh - 0.3, z + dir * 1.55]);
    }
    // only a few of them cast real light (lights are expensive): the lot and the road
    for (const i of [0, 1, 3, 5]) {
      const [x, y, z] = lampLights[i];
      const L = new THREE.PointLight(0xffa850, 11, 20, 1.4);
      L.position.set(x, y, z);
      add(L);
    }
    const boards = [[-20, 33.5, 0], [21, 33.5, 1]];
    for (const [x, z, k] of boards) {
      for (const ox of [-2.6, 2.6]) solid(M.rust, x + ox, 3.6, z, 0.3, 7.2, 0.3, { surface: 'metal' });
      solid(M.trim, x, 7.1, z - 0.5, 8.6, 0.12, 1.2, { surface: 'metal', walk: true });      // the catwalk
      const bt = billboardTexture(k);
      const bm = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.8 });
      const board = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.6, 0.2), [M.trim, M.trim, M.trim, M.trim, M.trim, bm]);
      // (face 5 is the -z side: it looks back at the station)
      board.position.set(x, 9, z);
      add(board);
      map.solid(x, 9, z, 8.4, 3.6, 0.2, { proxy, surface: 'metal', body: 'hw' });
      map.perches.push({ x, z: z - 0.5, h: 7.2, top: new THREE.Vector3(x + 1.5, 7.2, z - 0.5) });
      for (const ox of [-3, 0, 3]) B.add(M.trim, x + ox, 7.3, z - 1.2, 0.14, 0.14, 0.4);
    }

    // ---- the guardrail on the far side of the road, wrecked cars
    for (let x = -HALF; x < HALF; x += 2) B.add(M.metal, x, 0.4, ROAD.z1 + 1.4, 0.12, 0.8, 0.12);
    B.add(M.metal, 0, 0.7, ROAD.z1 + 1.32, HALF * 2, 0.3, 0.06);
    map.solid(0, 0.45, ROAD.z1 + 1.4, HALF * 2, 0.9, 0.3, { proxy, surface: 'metal', body: 'hw' });
    const car = (x, z, yaw, mat, burnt = false) => {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const at = (ox, oz) => [x + ox * c + oz * sn, z - ox * sn + oz * c];
      const part = (pm, ox, y, oz, l, h, w) => { const [px, pz] = at(ox, oz); B.add(pm, px, y, pz, l, h, w, { yaw }); };
      const body = burnt ? M.burnt : mat;
      part(body, 0, 0.62, 0, 4.4, 0.66, 1.84);
      part(burnt ? M.burnt : M.glass, -0.25, 1.2, 0, 2.3, 0.56, 1.64);
      part(body, -0.25, 1.5, 0, 2.15, 0.06, 1.52);
      part(M.trim, 2.18, 0.45, 0, 0.08, 0.22, 1.78); part(M.trim, -2.18, 0.45, 0, 0.08, 0.22, 1.78);
      for (const ox of [-1.38, 1.38]) for (const oz of [-0.84, 0.84]) {
        if (burnt && rnd() < 0.4) continue;
        const [px, pz] = at(ox, oz);
        B.addGeo(M.tire, new THREE.CylinderGeometry(0.5, 0.5, 1, 12), new THREE.Matrix4().compose(new THREE.Vector3(px, 0.34, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, yaw, 0, 'YXZ')), new THREE.Vector3(0.68, 0.24, 0.68)));
      }
      // its collision: a few boxes along it (colliders are axis-aligned)
      for (const ox of [-1.5, 0, 1.5]) { const [px, pz] = at(ox, 0); map.solid(px, 0.75, pz, 1.5, 1.5, 1.5, { proxy, surface: 'metal', walk: true, body: 'cars' }); }
    };
    car(-30, 21.5, 0.15, M.carA);
    car(-14, 24.6, Math.PI + 0.05, M.carB, true);
    car(6, 19.4, 0.6, M.carC);
    car(22, 23, Math.PI - 0.3, M.carA, true);
    car(34, 19, 0.05, M.carB);
    car(-18, -6.5, Math.PI / 2, M.carC);          // left at the store
    car(9.5, 4, 0.2, M.carA, true);                // burnt out on the lot

    // ---- chain-link fence along the back of the lots
    const linkTex = canvasTexture(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(170,175,180,0.9)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
    }, { repeat: true });
    const linkMat = new THREE.MeshStandardMaterial({ map: linkTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 });
    const fenceZ = -HALF + 1;
    for (let x = -HALF; x <= HALF; x += 3) B.add(M.fence, x, 1, fenceZ, 0.07, 2, 0.07);
    B.add(M.fence, 0, 1.98, fenceZ, HALF * 2, 0.05, 0.05);
    const linkGeo = new THREE.PlaneGeometry(HALF * 2, 1.9);
    linkTex.repeat.set(HALF * 2 / 0.3, 1.9 / 0.3);
    const link = new THREE.Mesh(linkGeo, linkMat); link.position.set(0, 0.98, fenceZ); add(link);
    for (const x of [-HALF + 1, HALF - 1]) {
      for (let z = -HALF; z <= ROAD.z0 - 2; z += 3) B.add(M.fence, x, 1, z, 0.07, 2, 0.07);
      const len = ROAD.z0 - 2 + HALF;
      const side = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.9), linkMat);
      side.rotation.y = Math.PI / 2; side.position.set(x, 0.98, -HALF + len / 2); add(side);
      B.add(M.fence, x, 1.98, -HALF + len / 2, 0.05, 0.05, len);
    }

    for (const m of B.build()) add(m);

    // ---- what blows up and burns: the pumps, fuel barrels, crates and pallets
    for (const z of [1.2, 4.8]) for (const x of [-10, -4]) map.hazard('pump', x, z, 0, 0.2);
    for (const [k, x, z, yaw] of [['barrel', -25.6, -23.2, 0], ['barrel', -24.9, -23.8, 0.4], ['crate', -26.2, -24.4, 0.2], ['crate', -23.2, -24.2, -0.3],
      ['barrel', 28.6, -10.6, 0], ['crate', 28.6, -14.4, 0.4], ['crate', 28.4, -15.4, -0.1], ['barrel', 9.2, -21.6, 0],
      ['barrel', -3.6, -11.2, 0], ['crate', -4.6, -11.6, 0.3], ['barrel', 14.6, 10.5, 0], ['crate', 15.6, 11.2, 0.5], ['barrel', -29, 4, 0], ['barrel', -28.6, 3.2, 0.5],
      ['crate', 19, 2, 0.2], ['barrel', 30, 6, 0]]) map.hazardIfClear(k, x, z, yaw);

    // the lights hum and flicker a little
    let tt = 0;
    map.updaters.push((dt) => {
      tt += dt;
      storeLight.intensity = 7 * (Math.sin(tt * 37) > 0.97 ? 0.35 : 1);
      neonLight.intensity = 9 * (0.9 + 0.1 * Math.sin(tt * 11));
      neonMat.emissiveIntensity = 2.2 * (Math.sin(tt * 0.7) > 0.985 ? 0.2 : 1);
    });
  },
};
