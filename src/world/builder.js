import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP } from '../core/physics.js';
import { makeGridTexture, mergeGeometries, worldBox } from './build.js';
import { trackMaterials } from '../materials.js';

/**
 * Things you build with the Map Editor, laid over whatever map is loaded: blocks, walls, floors,
 * pillars, stairs and ramps, in a few colours, snapped to a half-metre grid and turned in quarter
 * turns. Each piece is a real part of the map: you walk on it, bullets hit it, ragdolls fall on
 * it and blood lands on it.
 *
 * A piece is plain data { id, k (kind), x, y (bottom), z, r (quarter turns), c (colour index) },
 * so a layout saves as it is (per map, in this browser) and goes to friends in multiplayer.
 */
export const PIECES = [
  { k: 'block1', name: 'Block', size: [1, 1, 1] },
  { k: 'block2', name: 'Big block', size: [2, 2, 2] },
  { k: 'slab', name: 'Floor', size: [4, 0.25, 4] },
  { k: 'wall', name: 'Wall', size: [4, 3, 0.3] },
  { k: 'lowwall', name: 'Low wall', size: [2, 1, 0.3] },
  { k: 'pillar', name: 'Pillar', size: [0.5, 3, 0.5] },
  { k: 'stairs', name: 'Stairs', size: [2, 2, 3] },
  { k: 'ramp', name: 'Ramp', size: [2, 1, 4], wedge: true },
  { k: 'kicker', name: 'Jump ramp', size: [3, 1.5, 4], wedge: true },
  { k: 'crate', name: 'Crate', size: [1, 1, 1], fixed: 7 },
];
export const PIECE = Object.fromEntries(PIECES.map((p) => [p.k, p]));
export const COLORS = [
  { name: 'Concrete', hex: '#b4b7ba' }, { name: 'White', hex: '#eef0f2' }, { name: 'Dark', hex: '#4a4e54' },
  { name: 'Red', hex: '#c9493f' }, { name: 'Blue', hex: '#3f74c9' }, { name: 'Green', hex: '#4f9a52' },
  { name: 'Yellow', hex: '#e0b83a' }, { name: 'Wood', hex: '#9a7146' },
];
export const MAX_PIECES = 400;
const STEP = 0.25;            // stairs: one step
const RAMP_STEP = 0.1;        // ramps: walked as fine steps

let TEX = null;
const MATS = [];
/** One material per colour (a light grid texture tinted), shared by every piece. */
export function pieceMaterial(c) {
  if (!TEX) { TEX = makeGridTexture('#ffffff', 'rgba(40,44,48,0.16)', 'rgba(30,33,36,0.3)'); }
  if (!MATS[c]) {
    const hex = COLORS[c]?.hex || COLORS[0].hex;
    MATS[c] = new THREE.MeshStandardMaterial({ color: hex, map: TEX, roughness: c === 7 ? 0.75 : 0.85, metalness: 0 });
    trackMaterials(MATS[c]);
  }
  return MATS[c];
}

/**
 * The boxes a piece is made of, in its own space (bottom centre at the origin, unturned):
 * [cx, cy, cz, w, h, d]. Stairs and ramps are many thin steps (that is what you walk on).
 */
function boxesOf(k) {
  const [W, H, D] = PIECE[k].size;
  if (k === 'stairs') {
    const n = Math.round(H / STEP), depth = D / n, out = [];
    for (let i = 0; i < n; i++) { const h = (i + 1) * STEP; out.push([0, h / 2, -D / 2 + depth * (i + 0.5), W, h, depth]); }
    return out;
  }
  if (PIECE[k].wedge) {
    const n = Math.round(H / RAMP_STEP), depth = D / n, out = [];
    for (let i = 0; i < n; i++) { const h = (i + 1) * RAMP_STEP; out.push([0, h / 2, -D / 2 + depth * (i + 0.5), W, h, depth]); }
    return out;
  }
  return [[0, H / 2, 0, W, H, D]];
}

/** What a piece looks like (in its own space): merged boxes, or a smooth wedge for a ramp. */
const GEO = {};
export function pieceGeometry(k) {
  if (GEO[k]) return GEO[k];
  const [W, H, D] = PIECE[k].size;
  let g;
  if (PIECE[k].wedge) {
    // a wedge rising towards +Z
    const x = W / 2, z = D / 2;
    const v = [
      // slope
      -x, 0, -z, x, 0, -z, x, H, z, -x, 0, -z, x, H, z, -x, H, z,
      // back (high end)
      -x, 0, z, -x, H, z, x, H, z, -x, 0, z, x, H, z, x, 0, z,
      // bottom
      -x, 0, -z, -x, 0, z, x, 0, z, -x, 0, -z, x, 0, z, x, 0, -z,
      // sides
      x, 0, -z, x, 0, z, x, H, z, -x, 0, -z, -x, H, z, -x, 0, z,
    ];
    // wind every triangle outwards (away from the wedge's centre)
    const cy = H / 3, cz = z / 3;
    for (let t = 0; t < v.length; t += 9) {
      const a = new THREE.Vector3(v[t], v[t + 1], v[t + 2]), b = new THREE.Vector3(v[t + 3], v[t + 4], v[t + 5]), c = new THREE.Vector3(v[t + 6], v[t + 7], v[t + 8]);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      const m = a.clone().add(b).add(c).divideScalar(3).sub(new THREE.Vector3(0, cy, cz));
      if (n.dot(m) < 0) for (let k = 0; k < 3; k++) { const tmp = v[t + 3 + k]; v[t + 3 + k] = v[t + 6 + k]; v[t + 6 + k] = tmp; }
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    // UVs in metres (4 m per texture repeat), from the face's own directions
    g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, uv = [];
    for (let i = 0; i < P.count; i++) {
      const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i));
      const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
      if (nx > 0.5) uv.push(pz / 4, py / 4); else if (ny > 0.9) uv.push(px / 4, pz / 4); else if (ny > 0.1) uv.push(px / 4, Math.hypot(pz, py) / 4); else uv.push(px / 4, py / 4);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  } else if (k === 'crate') {
    // a box with a frame of planks round each face
    const items = [{ geo: worldBox(0.92, 0.92, 0.92, 1), matrix: new THREE.Matrix4().makeTranslation(0, 0.5, 0) }];
    const t = 0.1;
    for (const [sx, sy, sz, w, h, d] of [
      [0, 0.04, 0.5, 1, t, t], [0, 0.96, 0.5, 1, t, t], [0, 0.04, -0.5, 1, t, t], [0, 0.96, -0.5, 1, t, t],
      [0.5, 0.04, 0, t, t, 1], [0.5, 0.96, 0, t, t, 1], [-0.5, 0.04, 0, t, t, 1], [-0.5, 0.96, 0, t, t, 1],
      [0.5, 0.5, 0.5, t, 1, t], [-0.5, 0.5, 0.5, t, 1, t], [0.5, 0.5, -0.5, t, 1, t], [-0.5, 0.5, -0.5, t, 1, t],
    ]) items.push({ geo: worldBox(Math.min(w, 1) - (w === 1 ? 0 : 0), h, d, 1), matrix: new THREE.Matrix4().makeTranslation(sx * 0.96, sy, sz * 0.96) });
    g = mergeGeometries(items);
  } else {
    g = mergeGeometries(boxesOf(k).map(([x, y, z, w, h, d]) => ({ geo: worldBox(w, h, d, 4), matrix: new THREE.Matrix4().makeTranslation(x, y, z) })));
  }
  g.computeBoundingBox(); g.computeBoundingSphere();
  return (GEO[k] = g);
}

/** A piece's boxes in the world (axis-aligned: quarter turns only). */
export function worldBoxes(p) {
  const r = ((p.r % 4) + 4) % 4;
  const c = [1, 0, -1, 0][r], s = [0, 1, 0, -1][r];
  return boxesOf(p.k).map(([x, y, z, w, h, d]) => {
    // turn by r quarter turns about Y (same as rotation.y = r·π/2)
    const rx = x * c + z * s, rz = -x * s + z * c;
    const odd = r % 2 === 1;
    return { x: p.x + rx, y: p.y + y, z: p.z + rz, w: odd ? d : w, h, d: odd ? w : d };
  });
}

/** The whole piece's bounds in the world. */
export function pieceBounds(p, out = new THREE.Box3()) {
  const [W, H, D] = PIECE[p.k].size, odd = ((p.r % 4) + 4) % 2 === 1;
  const w = odd ? D : W, d = odd ? W : D;
  out.min.set(p.x - w / 2, p.y, p.z - d / 2); out.max.set(p.x + w / 2, p.y + H, p.z + d / 2);
  return out;
}

const _b = new THREE.Box3(), _b2 = new THREE.Box3();

export class BuildLayer {
  constructor({ physics }) {
    this.physics = physics;
    this.map = null;
    this.pieces = new Map();     // id -> { data, mesh, colliders, body }
    this.nextId = 1;
    this.onChange = null;        // (op) multiplayer: { a: 'add', p } | { a: 'del', id } | { a: 'clear' } | { a: 'all', list }
    this.onAfter = null;         // after any change (wake sleeping bodies)
    this.history = [];           // your own placements, for undo
  }

  get count() { return this.pieces.size; }
  list() { return [...this.pieces.values()].map((e) => ({ ...e.data })); }

  /** A map was (re)built: put its pieces back (from this browser, unless a host sends them). */
  attach(map, list = null) {
    this.map = map;
    this.pieces.clear();
    this.history = [];
    const saved = list ?? this.loadSaved(map.def?.id);
    for (const p of saved || []) this.add(p, { silent: true, nosave: true });
  }

  key(id) { return `ragdoll-sandbox-build-v1:${id}`; }
  loadSaved(id) {
    if (!id || this.noSave) return [];
    try { return JSON.parse(localStorage.getItem(this.key(id)) || '[]'); } catch { return []; }
  }
  save() {
    if (this.noSave || !this.map?.def?.id) return;
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => { try { localStorage.setItem(this.key(this.map.def.id), JSON.stringify(this.list())); } catch { /* full */ } }, 300);
  }

  /** Does a piece fit there (not inside another piece)? */
  fits(p, ignore = null) {
    pieceBounds(p, _b); _b.expandByScalar(-0.02);
    for (const e of this.pieces.values()) {
      if (e.data.id === ignore) continue;
      if (_b.intersectsBox(pieceBounds(e.data, _b2))) return false;
    }
    return true;
  }

  /** Build a piece. Returns its record (or null if it can't go there). */
  add(raw, { silent = false, nosave = false } = {}) {
    const map = this.map;
    if (!map || !PIECE[raw.k]) return null;
    if (this.pieces.size >= MAX_PIECES) return null;
    const p = { id: raw.id || this.nextId, k: raw.k, x: +raw.x || 0, y: Math.max(0, +raw.y || 0), z: +raw.z || 0, r: ((raw.r | 0) % 4 + 4) % 4, c: Math.max(0, Math.min(COLORS.length - 1, raw.c | 0)) };
    if (PIECE[p.k].fixed !== undefined) p.c = PIECE[p.k].fixed;
    if (this.pieces.has(p.id)) this.remove(p.id, { silent: true, nosave: true });
    this.nextId = Math.max(this.nextId, p.id + 1);
    const mesh = new THREE.Mesh(pieceGeometry(p.k), pieceMaterial(p.c));
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.y = p.r * Math.PI / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.surface = p.k === 'crate' ? 'wood' : 'concrete';
    mesh.userData.buildId = p.id;
    mesh.updateMatrixWorld(true);
    map.root.add(mesh);
    map.solidMeshes.push(mesh);
    // what you walk on, and what ragdolls and bits land on
    const body = new CANNON.Body({
      mass: 0, type: CANNON.Body.STATIC, material: this.physics.materials.ground,
      collisionFilterGroup: GROUP.STATIC, collisionFilterMask: GROUP.RAGDOLL | GROUP.DEBRIS,
    });
    const colliders = [];
    for (const b of worldBoxes(p)) {
      body.addShape(new CANNON.Box(new CANNON.Vec3(b.w / 2, b.h / 2, b.d / 2)), new CANNON.Vec3(b.x, b.y, b.z));
      colliders.push(map.addCollider(new THREE.Vector3(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2), new THREE.Vector3(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2), { walk: true, surface: mesh.userData.surface }));
    }
    body.userData = { build: p.id };
    this.physics.world.addBody(body);
    map.bodies.push(body);
    this.pieces.set(p.id, { data: p, mesh, colliders, body });
    if (!silent) { this.onChange?.({ a: 'add', p }); this.onAfter?.(); }
    if (!nosave) this.save();
    return p;
  }

  remove(id, { silent = false, nosave = false } = {}) {
    const e = this.pieces.get(id);
    if (!e) return false;
    const map = this.map;
    e.mesh.removeFromParent();
    const i = map.solidMeshes.indexOf(e.mesh); if (i >= 0) map.solidMeshes.splice(i, 1);
    for (const c of e.colliders) map.removeCollider(c);
    this.physics.world.removeBody(e.body);
    const j = map.bodies.indexOf(e.body); if (j >= 0) map.bodies.splice(j, 1);
    this.pieces.delete(id);
    if (!silent) { this.onChange?.({ a: 'del', id }); this.onAfter?.(); }
    if (!nosave) this.save();
    return true;
  }

  clear({ silent = false } = {}) {
    for (const id of [...this.pieces.keys()]) this.remove(id, { silent: true, nosave: true });
    this.history = [];
    if (!silent) this.onChange?.({ a: 'clear' });
    this.save();
  }

  /** Replace everything (a friend getting the host's layout). */
  setAll(list) {
    for (const id of [...this.pieces.keys()]) this.remove(id, { silent: true, nosave: true });
    for (const p of list || []) this.add(p, { silent: true, nosave: true });
  }

  /** A change from the host's game (multiplayer). */
  apply(op) {
    if (op.a === 'add') this.add(op.p, { silent: true, nosave: true });
    else if (op.a === 'del') this.remove(op.id, { silent: true, nosave: true });
    else if (op.a === 'clear') this.setAll([]);
    else if (op.a === 'all') this.setAll(op.list);
  }

  idOf(obj) { return obj?.userData?.buildId ?? null; }
}
