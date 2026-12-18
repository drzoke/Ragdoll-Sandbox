import * as THREE from 'three';
import { settings } from '../settings.js';
import { WORLD } from '../world/world.js';
import { VEHICLE_KINDS } from '../vehicle/models.js';
import { PRESETS, PRESET_IDS, HAT_IDS, DEFAULT_CUSTOM, cleanOutfit, outfitFor } from '../ragdoll/outfits.js';

const $ = (id) => document.getElementById(id);
export const MAX_RAGDOLLS = 12;
export const MAX_VEHICLES = 6;

const TEMPER = { brave: 0.35, normal: 1, timid: 1.7 };

// The head on each card: the ragdoll is a plain gray ball, the zombie a rotting green one.
const HEADS = {
  ragdoll: `<svg viewBox="0 0 100 100"><defs><radialGradient id="hg-r" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#b4b8bc"/><stop offset=".6" stop-color="#83878c"/><stop offset="1" stop-color="#5d6064"/></radialGradient></defs>
    <circle cx="50" cy="50" r="34" fill="url(#hg-r)"/></svg>`,
  zombie: `<svg viewBox="0 0 100 100"><defs><radialGradient id="hg-z" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#a3b98c"/><stop offset=".6" stop-color="#748a5f"/><stop offset="1" stop-color="#4b5c3d"/></radialGradient>
    <clipPath id="hc-z"><circle cx="50" cy="50" r="34"/></clipPath></defs>
    <circle cx="50" cy="50" r="34" fill="url(#hg-z)"/>
    <g clip-path="url(#hc-z)">
      <ellipse cx="34" cy="66" rx="9" ry="6" fill="#4e5f3f" opacity=".55"/><ellipse cx="66" cy="30" rx="7" ry="5" fill="#4e5f3f" opacity=".5"/>
      <path d="M28 70l7-9 6 3 4-6 5 3-2 9-8 2-6 6z" fill="#7d1410" opacity=".85"/><path d="M33 74v14M42 70v10" stroke="#7d1410" stroke-width="3" stroke-linecap="round"/>
      <circle cx="70" cy="58" r="5" fill="#8e1a12" opacity=".9"/><circle cx="76" cy="64" r="2.2" fill="#8e1a12"/><circle cx="64" cy="66" r="1.6" fill="#8e1a12"/>
      <path d="M58 22c4 2 8 1 10-2" stroke="#3a2a22" stroke-width="1.6" fill="none" opacity=".6"/>
    </g>
    <circle cx="40" cy="46" r="4.2" fill="#ece7a6"/><circle cx="60" cy="46" r="4.2" fill="#ece7a6"/>
    <circle cx="40" cy="46" r="1.4" fill="#59551e"/><circle cx="60" cy="46" r="1.4" fill="#59551e"/></svg>`,
};

// vehicles: little side views on their cards
HEADS.truck = `<svg viewBox="0 0 100 100"><path d="M8 62h10l4-8h20V36h26l12 14h10v12h-4" fill="#8f2a20"/><path d="M8 62v-8h34v8z" fill="#7a241b"/><path d="M50 40h17l9 10H50z" fill="#24323c"/><rect x="6" y="60" width="90" height="6" rx="2" fill="#2a2b2e"/>
    <circle cx="26" cy="68" r="9" fill="#151515"/><circle cx="26" cy="68" r="4.5" fill="#8a8f95"/><circle cx="78" cy="68" r="9" fill="#151515"/><circle cx="78" cy="68" r="4.5" fill="#8a8f95"/><rect x="90" y="54" width="5" height="4" fill="#fff3c8"/></svg>`;
HEADS.buggy = `<svg viewBox="0 0 100 100"><path d="M20 60h62l8-10H70L58 38H38l-8 10H16z" fill="none" stroke="#d8641c" stroke-width="4" stroke-linejoin="round"/><path d="M16 60h74v-6H16z" fill="#d8641c"/><rect x="40" y="46" width="14" height="10" fill="#2b2723"/>
    <circle cx="26" cy="66" r="11" fill="#151515"/><circle cx="26" cy="66" r="5" fill="#8a8f95"/><circle cx="80" cy="66" r="11" fill="#151515"/><circle cx="80" cy="66" r="5" fill="#8a8f95"/></svg>`;
HEADS.cart = `<svg viewBox="0 0 100 100"><path d="M14 30h8l8 34h52l6-28H26" fill="none" stroke="#b8bcc2" stroke-width="4" stroke-linejoin="round"/><path d="M30 44h56M32 54h52M42 36v28M56 36v28M70 36v28" stroke="#b8bcc2" stroke-width="2"/><path d="M8 28h14" stroke="#c23a2c" stroke-width="6" stroke-linecap="round"/><circle cx="36" cy="76" r="6" fill="#151515"/><circle cx="78" cy="76" r="6" fill="#151515"/><path d="M30 64l6 12M82 64l-4 12" stroke="#b8bcc2" stroke-width="3"/></svg>`;

const KINDS = [
  { id: 'ragdoll', name: 'Ragdoll', type: 'Human', cat: 'humans', text: 'The gray test subject. Wanders around, bleeds, breaks and passes out like a real body. Classic behaviour ignores you; V2 (experimental) notices you, puts its hands up, ducks and runs.' },
  { id: 'zombie', name: 'Zombie', type: 'Undead', cat: 'undead', text: 'Shambles after the nearest living person on its floor (you too), arms out, and claws and bites. It feels no pain and doesn\'t bleed out: destroy the brain or take the head off. Anyone it bites gets infected and comes back as a zombie after they die.' },
];
for (const [id, k] of Object.entries(VEHICLE_KINDS)) KINDS.push({ id, name: k.name, type: 'Vehicle', cat: 'vehicles', vehicle: true, text: `${k.text} Look at it and press E to get in: W/S drive, A/D steer, Space handbrake, C switches the camera, left click honks, E gets out.` });
const CATS = [['all', 'All'], ['humans', 'Humans'], ['undead', 'Undead'], ['vehicles', 'Vehicles']];

/**
 * Spawn menu (B, or the person button on touch screens), laid out like the toolbox: pick Ragdoll
 * or Zombie from the cards (categories on the right), set how many, armour, behaviour and where
 * below, then Spawn (or double click the card). Also removes everyone or cleans up blood.
 * The choices are remembered between visits.
 */
export class SpawnMenu {
  constructor({ ragdolls, camera, map, audio, hud, onOpenChange, onRemoveAll, onCleanUp }) {
    this.ragdolls = ragdolls; this.camera = camera; this.map = map; this.audio = audio; this.hud = hud;
    this.onOpenChange = onOpenChange; this.onRemoveAll = onRemoveAll; this.onCleanUp = onCleanUp;
    this.isOpen = false;
    this.el = $('spawnmenu');
    this.raycaster = new THREE.Raycaster();
    this.opts = {
      kind: ['zombie', 'truck', 'buggy', 'cart'].includes(settings.get('spawnKind')) ? settings.get('spawnKind') : 'ragdoll',
      count: settings.get('spawnCount') || 1,
      helmet: !!settings.get('spawnHelmet'),
      vest: !!settings.get('spawnVest'),
      where: settings.get('spawnWhere') || 'look',
      temper: settings.get('spawnTemper') || 'normal',
      behavior: settings.get('spawnBehavior') === 'v2' ? 'v2' : 'classic',
      outfit: PRESET_IDS.includes(settings.get('spawnOutfit')) ? settings.get('spawnOutfit') : 'none',
      custom: cleanOutfit(settings.get('spawnCustom')) || { ...DEFAULT_CUSTOM },
    };
    this.cat = 'all';
    const grid = $('spawn-grid');
    grid.innerHTML = KINDS.map((k) => `<button class="tool-card spawn-card" data-kind="${k.id}" data-cat="${k.cat}">
        <span class="key"></span><div class="pv"><div class="head">${HEADS[k.id]}</div></div><b>${k.name}</b><small>${k.type}</small></button>`).join('');
    $('spawn-cats').innerHTML = CATS.map(([id, label]) => `<button data-cat="${id}">${label}<span>${id === 'all' ? KINDS.length : KINDS.filter((k) => k.cat === id).length}</span></button>`).join('');
    this.el.addEventListener('click', (e) => this.onClick(e));
    // the custom outfit's colour pickers (no re-render while picking)
    this.el.addEventListener('input', (e) => {
      const f = e.target.dataset?.col;
      if (!f) return;
      this.opts.custom[f] = e.target.value;
      settings.set('spawnCustom', { ...this.opts.custom });
      const sw = this.el.querySelector(`.outfit-chip[data-v="custom"] i`);
      if (sw) sw.style.background = this.swatch(this.opts.custom);
    });
    grid.addEventListener('dblclick', (e) => { const c = e.target.closest('[data-kind]'); if (c) { this.pick(c.dataset.kind); this.spawn(); this.close(); } });
    this.render();
  }

  onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    this.audio.unlock();
    if (b.dataset.kind) { this.pick(b.dataset.kind); return; }
    if (b.dataset.cat && b.closest('#spawn-cats')) { this.cat = b.dataset.cat; this.audio.play('click'); this.render(); return; }
    if (b.dataset.hat || b.dataset.sleeves) {
      if (b.dataset.hat) this.opts.custom.hat = b.dataset.hat; else this.opts.custom.sleeves = b.dataset.sleeves;
      settings.set('spawnCustom', { ...this.opts.custom });
      this.audio.play('click');
      this.render();
      return;
    }
    if (b.dataset.opt) {
      const k = b.dataset.opt;
      if (k === 'helmet' || k === 'vest') this.opts[k] = !this.opts[k];
      else this.opts[k] = k === 'count' ? Number(b.dataset.v) : b.dataset.v;
      settings.set(`spawn${k[0].toUpperCase()}${k.slice(1)}`, this.opts[k]);
      this.audio.play('click');
      this.render();
    } else if (b.id === 'sm-spawn') { this.spawn(); this.close(); }
    else if (b.id === 'sm-clear') { this.onRemoveAll?.(); this.render(); }
    else if (b.id === 'sm-clear-v') { this.onRemoveVehicles?.(); setTimeout(() => this.render(), 300); }
    else if (b.id === 'sm-clean') { this.onCleanUp?.(); }
    else if (b.id === 'sm-close') this.close();
  }

  pick(kind) {
    if (this.opts.kind !== kind) { this.opts.kind = kind; settings.set('spawnKind', kind); }
    this.audio.play('click');
    this.render();
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.render();
    this.onOpenChange?.(true);
  }
  close() { if (!this.isOpen) return; this.isOpen = false; this.el.classList.add('hidden'); this.onOpenChange?.(false); }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  render() {
    const o = this.opts, k = KINDS.find((x) => x.id === o.kind);
    const alive = this.ragdolls.list.filter((r) => !r.hidden);
    const nz = alive.filter((r) => r.zombie).length, nr = alive.length - nz;
    const vl = this.vehicles?.list || [];
    for (const c of this.el.querySelectorAll('.spawn-card')) {
      const id = c.dataset.kind, n = VEHICLE_KINDS[id] ? vl.filter((v) => v.kind === id).length : id === 'zombie' ? nz : nr;
      c.classList.toggle('picked', id === o.kind);
      c.classList.toggle('hidden', this.cat !== 'all' && c.dataset.cat !== this.cat);
      c.querySelector('.key').textContent = n ? `${n} in world` : '';
    }
    for (const c of $('spawn-cats').querySelectorAll('button')) c.classList.toggle('on', c.dataset.cat === this.cat);
    const seg0 = (opt, list) => `<div class="seg">${list.map(([v, label]) => `<button data-opt="${opt}" data-v="${v}" class="${String(o[opt]) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
    if (k.vehicle) {
      $('sm-info').innerHTML = `
      <div class="sm-desc"><b>${k.name}</b><span class="tag">${k.type}</span><p>${k.text}</p></div>
      <div class="sm-opts2"><div><h3>Where</h3>${seg0('where', [['look', 'Where I look'], ['front', 'In front'], ['spawn', 'Spawn point']])}</div></div>
      <button id="sm-spawn" class="sm-go">Spawn ${k.name.toLowerCase()}</button>
      <div class="sm-row"><button id="sm-clear-v">Remove vehicles</button><button id="sm-clean">Clean up blood</button></div>
      <p class="note" id="sm-count">${vl.length} vehicle${vl.length === 1 ? '' : 's'} in the world (up to ${MAX_VEHICLES}).</p>`;
      return;
    }
    const seg = (opt, list) => `<div class="seg">${list.map(([v, label]) => `<button data-opt="${opt}" data-v="${v}" class="${String(o[opt]) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
    const human = o.kind === 'ragdoll';
    const many = o.count > 1, noun = human ? (many ? 'ragdolls' : 'ragdoll') : (many ? 'zombies' : 'zombie');
    $('sm-info').innerHTML = `
      <div class="sm-desc"><b>${k.name}</b><span class="tag">${k.type}</span><p>${k.text}</p></div>
      <div class="sm-opts2">
        <div><h3>How many</h3>${seg('count', [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [8, '8']])}</div>
        <div><h3>Where</h3>${seg('where', [['look', 'Where I look'], ['front', 'In front'], ['spawn', 'Spawn point']])}</div>
        <div><h3>Armour</h3><div class="chips"><button data-opt="helmet" class="${o.helmet ? 'on' : ''}">Helmet</button><button data-opt="vest" class="${o.vest ? 'on' : ''}">Vest</button></div></div>
        ${human ? `<div><h3>Behaviour</h3>${seg('behavior', [['classic', 'Classic'], ['v2', 'V2 <i class="exp">experimental</i>']])}</div>` : ''}
        ${human && o.behavior === 'v2' ? `<div><h3>Temperament</h3>${seg('temper', [['brave', 'Brave'], ['normal', 'Normal'], ['timid', 'Timid']])}</div>` : ''}
        <div class="sm-outfit"><h3>Outfit</h3><div class="chips outfits">${PRESET_IDS.map((id) => `<button data-opt="outfit" data-v="${id}" class="outfit-chip ${o.outfit === id ? 'on' : ''}"><i style="background:${this.swatchFor(id)}"></i>${id === 'none' ? 'None' : id === 'random' ? 'Random' : id === 'custom' ? 'Custom' : PRESETS[id].name}</button>`).join('')}</div>
        ${o.outfit === 'custom' ? this.customHtml() : ''}</div>
      </div>
      <button id="sm-spawn" class="sm-go">Spawn ${many ? `${o.count} ` : ''}${noun}</button>
      <div class="sm-row"><button id="sm-clear">Remove everyone</button><button id="sm-clean">Clean up blood</button></div>
      <p class="note" id="sm-count">${nr} ragdoll${nr === 1 ? '' : 's'} and ${nz} zombie${nz === 1 ? '' : 's'} in the world (up to ${MAX_RAGDOLLS} in all).</p>`;
  }

  /** A little two-tone swatch (shirt over trousers) for an outfit's chip. */
  swatch(of) { return of ? `linear-gradient(${of.shirt} 0 55%, ${of.pants} 55% 100%)` : 'linear-gradient(#8a8d91, #6b6e72)'; }
  swatchFor(id) {
    if (id === 'random') return 'conic-gradient(#e05252, #e0b852, #52e07a, #52a6e0, #a552e0, #e05252)';
    if (id === 'custom') return this.swatch(this.opts.custom);
    return this.swatch(PRESETS[id]);
  }
  customHtml() {
    const c = this.opts.custom;
    const col = (f, label) => `<label class="oc"><input type="color" data-col="${f}" value="${c[f]}"><span>${label}</span></label>`;
    return `<div class="outfit-custom">
      <div class="oc-row">${col('shirt', 'Shirt')}${col('pants', 'Trousers')}${col('shoes', 'Shoes')}${col('skin', 'Skin')}${col('hatColor', 'Hat')}</div>
      <div class="oc-row"><span class="oc-l">Hat</span><div class="seg">${HAT_IDS.map(([id, l]) => `<button data-hat="${id}" class="${c.hat === id ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="oc-row"><span class="oc-l">Sleeves</span><div class="seg"><button data-sleeves="long" class="${c.sleeves === 'long' ? 'on' : ''}">Long</button><button data-sleeves="short" class="${c.sleeves === 'short' ? 'on' : ''}">Short</button></div></div>
    </div>`;
  }

  /** Is this spot clear of walls and props (with a margin), on the floor at height y? */
  free(x, y, z, m = 0.45) {
    const b = this.map.bounds;
    if (x < b.minX + 1 || x > b.maxX - 1 || z < b.minZ + 1 || z > b.maxZ - 1) return false;
    const list = this.map.near(x - m, y + 0.06, z - m, x + m, y + 1.7, z + m);
    for (const c of list) {
      if (c.off) continue;
      if (x > c.min.x - m && x < c.max.x + m && z > c.min.z - m && z < c.max.z + m && c.max.y > y + 0.06 && c.min.y < y + 1.7) return false;
    }
    return true;
  }

  /** Where the first one goes (a point on a floor). */
  anchor() {
    const cam = this.camera;
    const eye = cam.getWorldPosition(new THREE.Vector3());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const flat = fwd.clone().setY(0).normalize();
    const feet = WORLD.groundAt(eye.x, eye.z, eye.y);
    if (this.opts.where === 'spawn') return new THREE.Vector3(...this.map.ragdollSpawn.pos);
    if (this.opts.where === 'front') { const p = eye.clone().addScaledVector(flat, 3); p.y = feet; return this.backOff(p, flat, feet); }
    // where you look: the floor point under the crosshair (up to 30 m), stepping back from walls
    this.raycaster.set(eye, fwd); this.raycaster.far = 30;
    const hit = this.raycaster.intersectObjects(this.map.solidMeshes, false)[0];
    const n = hit?.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
    let p;
    if (hit && n && n.y > 0.7 && hit.point.y < eye.y) p = hit.point.clone();      // a floor
    else { p = hit ? hit.point.clone() : eye.clone().addScaledVector(fwd, 6); p.y = feet; }
    p.y = WORLD.groundAt(p.x, p.z, p.y + 0.3);
    p = this.backOff(p, flat, p.y);
    const toEye = eye.clone().setY(0).sub(p.clone().setY(0));
    if (toEye.length() < 1.2) p.addScaledVector(flat, 1.2 - toEye.length());
    return p;
  }

  /** Come back towards you until there is clear floor. */
  backOff(p, flat, y) {
    const back = flat.clone().negate();
    for (let i = 0; i < 40 && !this.free(p.x, y, p.z); i++) p.addScaledVector(back, 0.3);
    p.y = y;
    return p;
  }

  /** A car or buggy where you look, side on, with the driver's door towards you. */
  spawnVehicle() {
    const kind = this.opts.kind, k = VEHICLE_KINDS[kind];
    const list = this.vehicles?.list || [];
    if (list.length >= MAX_VEHICLES) { this.audio.play('deny'); this.hud.toast(`There are already ${MAX_VEHICLES} vehicles. Remove some first.`); return null; }
    const eye = this.camera.getWorldPosition(new THREE.Vector3());
    const flat = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const p = this.anchor();
    // far enough from you, and clear of walls and other cars
    if (p.clone().setY(0).distanceTo(eye.clone().setY(0)) < k.length * 0.7 + 1.5) p.addScaledVector(flat, k.length * 0.7 + 1.5 - p.clone().setY(0).distanceTo(eye.clone().setY(0)));
    const clear = (q) => this.free(q.x, q.y, q.z, k.length / 2 + 0.2) && !list.some((v) => v.pos.distanceTo(q) < (v.k.length + k.length) / 2 + 0.4);
    for (let i = 0; i < 30 && !clear(p); i++) { p.addScaledVector(flat, i % 2 ? -0.6 * i : 0.6 * i); }
    p.y = WORLD.groundAt(p.x, p.z, p.y + 0.6);
    const toward = eye.clone().setY(0).sub(p.clone().setY(0)).normalize();
    const yaw = Math.atan2(-toward.z, toward.x);
    if (this.remoteSpawnVehicle) this.remoteSpawnVehicle(kind, p, yaw);
    else this.vehicles?.spawn(kind, p, yaw);
    this.audio.play('button');
    this.hud.toast(`Spawned a ${k.name.toLowerCase()}: look at it and press E to drive`);
    return p;
  }

  spawn() {
    if (VEHICLE_KINDS[this.opts.kind]) return this.spawnVehicle();
    const o = this.opts, zombie = o.kind === 'zombie';
    const room = MAX_RAGDOLLS - this.ragdolls.list.filter((r) => !r.hidden).length;
    if (room <= 0) { this.audio.play('deny'); this.hud.toast(`There are already ${MAX_RAGDOLLS} bodies. Remove some first.`); return; }
    const n = Math.min(o.count, room);
    const eye = this.camera.getWorldPosition(new THREE.Vector3());
    const a = this.anchor();
    const toward = eye.clone().setY(0).sub(a.clone().setY(0)).normalize();
    const side = new THREE.Vector3(toward.z, 0, -toward.x);
    const spawned = [];
    for (let i = 0; i < n; i++) {
      // a row across your view (and a second row behind it for big groups)
      const row = i < 5 ? 0 : 1, k = row ? i - 5 : i, inRow = row ? n - 5 : Math.min(5, n);
      const off = (k - (inRow - 1) / 2) * 0.95;
      const p = a.clone().addScaledVector(side, off).addScaledVector(toward, -row * 1.1);
      for (let j = 0; j < 12 && !this.free(p.x, a.y, p.z, 0.35); j++) p.addScaledVector(toward, 0.35);
      const y = WORLD.groundAt(p.x, p.z, a.y + 0.4);
      const yaw = Math.atan2(eye.x - p.x, eye.z - p.z) + (Math.random() - 0.5) * 0.3;
      const opts = { armor: { helmet: o.helmet, vest: o.vest }, behavior: zombie ? 'classic' : o.behavior, zombie, outfit: outfitFor(o.outfit, o.custom) };
      const fear = !zombie && o.behavior === 'v2' ? TEMPER[o.temper] || 1 : 0;
      // multiplayer, as a friend: the host's game spawns them
      if (this.remoteSpawn) { spawned.push({ p: [p.x, y, p.z], y: yaw, o: opts, fm: fear }); continue; }
      const r = this.ragdolls.spawn([p.x, y, p.z], yaw, opts);
      if (fear) r.brain.fearMul = fear;
      spawned.push(r);
    }
    if (this.remoteSpawn) this.remoteSpawn(spawned);
    this.audio.play('button');
    if (zombie) this.audio.play('groan', 0.8);
    const what = [o.helmet && 'helmet', o.vest && 'vest'].filter(Boolean).join(' and ');
    const noun = zombie ? 'zombie' : `${o.behavior === 'v2' ? 'V2 ' : ''}ragdoll`;
    this.hud.toast(`Spawned ${n} ${noun}${n > 1 ? 's' : ''}${what ? ` with ${what}` : ''}${n < o.count ? ` (max ${MAX_RAGDOLLS})` : ''}`);
    return spawned;
  }
}
