import * as THREE from 'three';
import { damp, lerp, drawOffset } from '../core/util.js';
import { BlockArms, anchorPos } from './arms.js';
import { viewmodelScene, Sway } from './viewmodel.js';
import { PIECES, PIECE, COLORS, MAX_PIECES, pieceGeometry, pieceBounds } from '../world/builder.js';
import { WORLD } from '../world/world.js';

const REACH = 14;
const SNAP = 0.5;
const HIP = [0.2, -0.27, -0.46];
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _h = new THREE.Vector3(), _b = new THREE.Box3();
const snap = (v, s = SNAP) => Math.round(v / s) * s;

/**
 * Map Editor: build on any map. A see-through copy of the piece shows where it will go (green:
 * it fits, red: it doesn't); it sits on whatever you look at, snapped to a half-metre grid.
 * Left click builds it, right click takes away the piece you look at, the wheel picks the piece,
 * R turns it, F changes its colour, Backspace undoes your last piece (Shift+Backspace twice:
 * clear everything). What you build stays on that map (saved in this browser) and everyone in a
 * multiplayer room sees it.
 */
export class MapEditor {
  constructor({ mainCamera, player, audio, environment, mainScene, layer, hud }) {
    this.name = 'Map Editor';
    this.player = player; this.audio = audio; this.mainCamera = mainCamera; this.layer = layer; this.hud = hud;
    this.wheelLock = true;
    const vm = viewmodelScene(environment);
    this.scene = vm.scene; this.camera = vm.camera;
    this.pivot = new THREE.Group(); this.scene.add(this.pivot);
    this.model = buildTablet();
    this.pivot.add(this.model.root);
    this.arms = new BlockArms(this.scene, { handSize: 0.056, shoulderRight: [0.3, -0.48, 0.02], shoulderLeft: [-0.3, -0.48, 0.02] });
    this.raise = 0; this.drawing = true;
    this.sway = new Sway(player);
    this.sel = 0; this.rot = 0; this.color = 0;
    this.raycaster = new THREE.Raycaster();
    // the ghost: the piece where it will go
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x5fe08a, transparent: true, opacity: 0.38, depthWrite: false });
    this.ghostEdge = new THREE.LineBasicMaterial({ color: 0xb8ffd0, transparent: true, opacity: 0.9 });
    this.ghost = new THREE.Group(); this.ghost.visible = false; mainScene.add(this.ghost);
    this.ghostKind = null;
    // the piece you would delete
    this.delBox = new THREE.Box3Helper(new THREE.Box3(), 0xff5a4a); this.delBox.visible = false; mainScene.add(this.delBox);
    this.target = null;
    this.clearArm = 0;
    this.panel = this.buildPanel();
    this.pulse = 0;
  }

  resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
  refill() {}
  get controls() {
    return [['Left click', 'Build the piece'], ['Right click', 'Remove the piece you look at'], ['Mouse wheel', 'Pick a piece'], ['R', 'Turn it'], ['F', 'Change its colour'], ['Backspace', 'Undo your last piece'], ['Shift + Backspace', 'Clear everything (press twice)']];
  }
  status() { return null; }
  crosshair() { return { gap: 5, dot: true }; }

  act(name, a) { return this.remote ? this.remote(this, name, a) : this.run(name, a); }

  /** The host's game (or yours alone) does the building. */
  run(name, a) {
    const L = this.layer, by = WORLD.actor || 0;
    if (name === 'place') {
      if (L.count >= MAX_PIECES) return { say: `That's the limit (${MAX_PIECES} pieces)` };
      const p = { k: a.k, x: +a.x, y: +a.y, z: +a.z, r: a.r | 0, c: a.c | 0 };
      if (!PIECE[p.k] || !L.fits(p)) return null;
      const got = L.add(p);
      if (got) L.history.push({ id: got.id, by });
      return null;
    }
    if (name === 'del') { L.remove(a.id); return null; }
    if (name === 'undo') {
      for (let i = L.history.length - 1; i >= 0; i--) {
        const h = L.history[i];
        if (h.by !== by) continue;
        L.history.splice(i, 1);
        if (L.remove(h.id)) return null;
      }
      return { say: 'Nothing to undo' };
    }
    if (name === 'clear') { L.clear(); return null; }
    return null;
  }

  say(text) { this.hud?.toast(text); }

  update(dt, input, active) {
    const ready = active && this.raise > 0.9;
    this.panel.classList.toggle('hidden', !(active && this.raise > 0.3));
    if (!ready) { this.ghost.visible = false; this.delBox.visible = false; this.animate(dt); return; }
    // picking
    if (input.wheel) { this.sel = (this.sel + (input.wheel > 0 ? 1 : -1) + PIECES.length) % PIECES.length; this.audio.play('click'); this.renderPanel(); }
    if (input.wasPressed('KeyR')) { this.rot = (this.rot + 1) % 4; this.audio.play('click'); }
    if (input.wasPressed('KeyF')) { this.color = (this.color + 1) % COLORS.length; this.audio.play('click'); this.renderPanel(); }
    if (input.wasPressed('Backspace')) {
      if (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) {
        if (this.clearArm > 0) { this.act('clear', {}); this.clearArm = 0; this.audio.play('pop'); this.say('Cleared everything you built here'); }
        else { this.clearArm = 2.5; this.audio.play('deny'); this.say('Press Shift + Backspace again to clear everything built on this map'); }
      } else { this.act('undo', {}); this.audio.play('click'); }
    }
    this.clearArm = Math.max(0, this.clearArm - dt);
    // where it goes
    const t = this.findSpot();
    this.target = t;
    this.updateGhost(t);
    if (input.mousePressed[0]) {
      if (t && t.ok) {
        this.act('place', { k: PIECES[this.sel].k, x: t.p.x, y: t.p.y, z: t.p.z, r: this.rot, c: this.color });
        this.audio.play('place');
        this.pulse = 1;
      } else this.audio.play('deny');
    }
    if (input.mousePressed[2]) {
      if (t?.del != null) { this.act('del', { id: t.del }); this.audio.play('pop'); this.pulse = 1; }
      else this.audio.play('deny');
    }
    this.pulse = Math.max(0, this.pulse - dt * 4);
    this.renderCount();
    this.animate(dt);
  }

  /** The spot under the crosshair: where the piece would go, if it fits, and what you'd delete. */
  findSpot() {
    const cam = this.mainCamera, L = this.layer, map = L.map;
    if (!map) return null;
    const o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
    this.raycaster.set(o, d); this.raycaster.far = REACH;
    const hit = this.raycaster.intersectObjects(map.solidMeshes, false)[0];
    const def = PIECES[this.sel];
    const odd = this.rot % 2 === 1;
    const w = odd ? def.size[2] : def.size[0], h = def.size[1], dd = odd ? def.size[0] : def.size[2];
    let base, del = null;
    if (hit) {
      del = L.idOf(hit.object);
      _n.copy(hit.face?.normal || _v.set(0, 1, 0)).transformDirection(hit.object.matrixWorld);
      const p = hit.point;
      if (_n.y > 0.6) base = new THREE.Vector3(p.x, p.y, p.z);
      else if (_n.y < -0.6) base = new THREE.Vector3(p.x, p.y - h, p.z);
      else {
        // against a side: next to it, on the same level as the piece you clicked (or the floor)
        const ax = Math.abs(_n.x) > Math.abs(_n.z);
        base = new THREE.Vector3(p.x + (ax ? Math.sign(_n.x) * w / 2 : 0), 0, p.z + (ax ? 0 : Math.sign(_n.z) * dd / 2));
        const e = del != null ? L.pieces.get(del) : null;
        base.y = e ? e.data.y : Math.max(0, map.groundAt(base.x, base.z, p.y + 0.05));
      }
    } else {
      // nothing in reach: on the floor out in front
      const far = o.clone().addScaledVector(d, 6);
      base = new THREE.Vector3(far.x, map.groundAt(far.x, far.z, o.y), far.z);
    }
    // snap: the piece's edges on the half-metre grid
    const sx = (v, size) => { const off = (size / 2) % SNAP; return snap(v - off) + off; };
    base.x = sx(base.x, w); base.z = sx(base.z, dd);
    base.y = Math.max(0, Math.round(base.y / 0.05) * 0.05);
    const p = { k: def.k, x: base.x, y: base.y, z: base.z, r: this.rot, c: this.color };
    let ok = L.fits(p) && L.count < MAX_PIECES;
    // not inside you
    pieceBounds(p, _b);
    const pl = this.player.pos;
    if (ok && pl.x > _b.min.x - 0.3 && pl.x < _b.max.x + 0.3 && pl.z > _b.min.z - 0.3 && pl.z < _b.max.z + 0.3 && pl.y < _b.max.y && pl.y + 1.8 > _b.min.y) ok = false;
    if (ok && !map.inBounds(p.x, p.z, 0.5)) ok = false;
    return { p, ok, del };
  }

  updateGhost(t) {
    const def = PIECES[this.sel];
    if (this.ghostKind !== def.k) {
      this.ghost.clear();
      const geo = pieceGeometry(def.k);
      this.ghost.add(new THREE.Mesh(geo, this.ghostMat));
      this.ghost.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), this.ghostEdge));
      this.ghostKind = def.k;
    }
    this.ghost.visible = !!t;
    if (t) {
      this.ghost.position.set(t.p.x, t.p.y + 0.003, t.p.z);
      this.ghost.rotation.y = this.rot * Math.PI / 2;
      this.ghostMat.color.set(t.ok ? 0x5fe08a : 0xff5a4a);
      this.ghostEdge.color.set(t.ok ? 0xb8ffd0 : 0xffb0a8);
    }
    const e = t?.del != null ? this.layer.pieces.get(t.del) : null;
    this.delBox.visible = !!e;
    if (e) pieceBounds(e.data, this.delBox.box).expandByScalar(0.02);
  }

  // ---------------------------------------------------------------- the palette at the bottom
  buildPanel() {
    const el = document.createElement('div');
    el.id = 'editor-panel';
    el.className = 'hidden';
    document.body.appendChild(el);
    // touch screens: tap a piece to pick it (no wheel there)
    el.addEventListener('pointerdown', (e) => {
      const i = [...el.querySelectorAll('.ed-pieces span')].indexOf(e.target.closest('span'));
      if (i >= 0) { this.sel = i; this.audio.play('click'); this.renderPanel(); }
    });
    this.renderPanel(el);
    return el;
  }
  renderPanel(el = this.panel) {
    if (!el) return;
    const col = COLORS[this.color];
    el.innerHTML = `<div class="ed-pieces">${PIECES.map((p, i) => `<span class="${i === this.sel ? 'on' : ''}">${p.name}</span>`).join('')}</div>
      <div class="ed-info"><i style="background:${PIECES[this.sel].fixed !== undefined ? COLORS[PIECES[this.sel].fixed].hex : col.hex}"></i><b>${PIECES[this.sel].fixed !== undefined ? 'Wood' : col.name}</b>
      <span class="ed-keys">Wheel: piece · R: turn · F: colour · Right click: remove · Backspace: undo</span><span class="ed-count"></span></div>`;
    this.countEl = el.querySelector('.ed-count');
    this.lastCount = -1;
  }
  renderCount() {
    const n = this.layer.count;
    if (n !== this.lastCount && this.countEl) { this.countEl.textContent = `${n} / ${MAX_PIECES}`; this.lastCount = n; }
  }

  animate(dt) {
    const sw = this.sway.update(dt, { heavy: 0.8, rate: 8 });
    const dr = drawOffset(this.raise, this.drawing);
    this.sprint = lerp(this.sprint || 0, this.player.sprinting ? 1 : 0, damp(8, dt));
    const k = this.pulse;
    this.pivot.position.set(HIP[0] + sw.x + sw.bobX + dr.x, HIP[1] + sw.y + sw.bobY + sw.idle + dr.y - this.sprint * 0.06 - k * 0.01, HIP[2] + dr.z + k * 0.02);
    this.pivot.rotation.set(dr.rx - this.sprint * 0.3 + 0.6, -0.3 + sw.x, dr.rz + 0.05, 'YXZ');
    this.model.screen.material.emissiveIntensity = 0.9 + k * 1.5;
    this.pivot.updateMatrixWorld(true);
    this.arms.set('right', anchorPos(this.model.gripR, _h), { roll: 0.4 });
    this.arms.set('left', anchorPos(this.model.gripL, _v), { roll: -0.6 });
  }
}

/** A chunky handheld builder: a dark case with a glowing blue screen and two grips. */
function buildTablet() {
  const root = new THREE.Group(); root.name = 'Builder';
  const dark = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.6, metalness: 0.3 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.5, metalness: 0.2 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x0b2a44, emissive: 0x2f8fff, emissiveIntensity: 0.9, roughness: 0.3 }));
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.025), dark);
  root.add(body);
  screen.position.set(0, 0.005, 0.0131); root.add(screen);
  // a little grid on the screen
  const lines = [];
  for (let i = -3; i <= 3; i++) { lines.push(i * 0.02, -0.045, 0, i * 0.02, 0.05, 0, -0.075, i * 0.014, 0, 0.075, i * 0.014, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const grid = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.5 }));
  grid.position.set(0, 0.005, 0.0135); root.add(grid);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0x5fe08a, emissive: 0x5fe08a, emissiveIntensity: 0.8 }));
  cube.position.set(0.02, 0.01, 0.03); cube.rotation.set(0.5, 0.7, 0); root.add(cube);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.04), trim);
    h.position.set(s * 0.115, -0.01, -0.01); root.add(h);
  }
  const gripR = new THREE.Object3D(); gripR.position.set(0.125, -0.02, -0.02); root.add(gripR);
  const gripL = new THREE.Object3D(); gripL.position.set(-0.125, -0.02, -0.02); root.add(gripL);
  // the screen faces you
  root.rotation.x = 0;
  return { root, screen, gripR, gripL, cube };
}
