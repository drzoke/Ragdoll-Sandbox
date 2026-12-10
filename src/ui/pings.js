import * as THREE from 'three';
import { ELITE_NAMES } from '../mode/elites.js';

// Co-op pings and radio callouts. Middle click marks the spot (or the zombie, crate, barrel...)
// you're looking at for everyone in the room: a marker with its name and how far it is. Y opens
// the callouts (1-6): a radio chirp, the line in the chat and a bubble over your head for a few
// seconds. They're short text callouts, not recorded voices.

export const CALLOUTS = ['Help!', 'Reloading!', 'Follow me', 'Thanks!', 'Need ammo', 'Watch out!'];
const PING_FOR = 8, CALL_FOR = 4;
const _v = new THREE.Vector3();

export class Pings {
  constructor({ camera, audio, chat, map, ballistics, player, getName }) {
    Object.assign(this, { camera, audio, chat, map, ballistics, player, getName });
    this.layer = document.createElement('div');
    this.layer.id = 'pings';
    document.body.appendChild(this.layer);
    this.menu = document.createElement('div');
    this.menu.id = 'callouts';
    this.menu.className = 'hidden';
    this.menu.innerHTML = `<b>Callouts</b>${CALLOUTS.map((c, i) => `<div><kbd>${i + 1}</kbd>${c}</div>`).join('')}<small><kbd>Y</kbd> or <kbd>Esc</kbd> close</small>`;
    document.body.appendChild(this.menu);
    this.marks = [];
    this.ray = new THREE.Raycaster();
    this.open = false;
    this.send = null;       // (msg) => the room (main.js)
    this.cool = 0;
    this.extra = null;      // () => [{ mesh list, label }] things the game can name (the merchant, crates)
  }

  /** What's under the crosshair, and what to call it. */
  look() {
    const cam = this.camera;
    cam.getWorldPosition(_v);
    this.ray.set(_v.clone(), cam.getWorldDirection(new THREE.Vector3()));
    this.ray.far = 150;
    const list = [...this.ballistics.targets()];
    const named = this.extra?.() || [];
    for (const n of named) for (const m of n.meshes) list.push(m);
    const hit = this.ray.intersectObjects(list, true)[0];
    if (!hit) return null;
    let o = hit.object, label = null;
    while (o && !label) {
      const ud = o.userData;
      if (ud.ragdoll) {
        const r = ud.ragdoll;
        if (r.zombie) label = r.health.alive ? (r.elite ? ELITE_NAMES[r.elite] || 'Zombie' : 'Zombie') : null;
        else label = r.name || 'Ragdoll';
        if (!label) label = 'Over here';
      } else if (ud.brute) label = ud.brute.fight?.title || 'Boss';
      else if (ud.hazard) label = ud.hazard.k === 'barrel' ? 'Fuel barrel' : ud.hazard.k === 'pump' ? 'Gas pump' : 'Crate';
      else if (ud.gadget) label = ud.gadget.B?.name || (ud.gadget.kind === 'mine' ? 'Mine' : 'Sentry gun');
      else if (ud.pingName) label = ud.pingName;
      o = o.parent;
    }
    if (!label) for (const n of named) if (n.meshes.includes(hit.object) || n.meshes.some((m) => isChild(hit.object, m))) label = n.label;
    return { point: hit.point.clone(), label: label || (hit.distance > 25 ? 'Going here' : 'Over here') };
  }

  /** Middle click: mark it for the room. */
  ping() {
    if (this.cool > 0) return;
    const l = this.look();
    if (!l) { this.audio.play('deny'); return; }
    this.cool = 0.4;
    const msg = { k: 'p', p: [+l.point.x.toFixed(2), +l.point.y.toFixed(2), +l.point.z.toFixed(2)], l: l.label };
    if (this.send) this.send(msg); else this.show({ ...msg, n: this.getName?.() || 'You', c: '#ffd166', me: true });
  }

  /** A callout from the list. */
  call(i) {
    if (this.cool > 0 || !CALLOUTS[i]) return;
    this.cool = 0.6;
    const P = this.player.pos;
    const msg = { k: 'c', i, p: [+P.x.toFixed(2), +(P.y + 2.05).toFixed(2), +P.z.toFixed(2)] };
    if (this.send) this.send(msg); else this.show({ ...msg, n: this.getName?.() || 'You', c: '#ffd166', me: true });
    this.toggle(false);
  }

  toggle(on = !this.open) {
    this.open = on;
    this.menu.classList.toggle('hidden', !on);
  }

  /** Someone's ping or callout (ours too, back from the host). */
  show(m) {
    const at = new THREE.Vector3(...(m.p || [0, 0, 0]));
    if (m.k === 'p') {
      // one marker per player: a new ping moves it
      this.drop((x) => x.who === m.id && x.kind === 'p');
      const el = document.createElement('div');
      el.className = 'ping';
      el.style.setProperty('--c', m.c || '#fff');
      el.innerHTML = `<i></i><b></b><span></span>`;
      el.querySelector('b').textContent = `${String(m.l || 'Over here').slice(0, 24)}`;
      el.querySelector('span').textContent = m.n || '';
      this.layer.appendChild(el);
      this.marks.push({ el, pos: at, t: PING_FOR, who: m.id, kind: 'p', dist: el.querySelector('span'), name: m.n || '' });
      this.audio.play('ping');
    } else if (m.k === 'c') {
      const text = CALLOUTS[m.i] || '';
      if (!text) return;
      this.chat?.add(`${m.n || 'You'} (radio)`, m.c, text);
      this.audio.play('radio');
      if (m.me) return;
      this.drop((x) => x.who === m.id && x.kind === 'c');
      const el = document.createElement('div');
      el.className = 'ping call';
      el.style.setProperty('--c', m.c || '#fff');
      el.innerHTML = `<b></b>`;
      el.querySelector('b').textContent = text;
      this.layer.appendChild(el);
      this.marks.push({ el, pos: at, t: CALL_FOR, who: m.id, kind: 'c', follow: m.id });
    }
  }

  drop(fn) {
    for (const x of this.marks.filter(fn)) { x.el.remove(); x.t = 0; }
    this.marks = this.marks.filter((x) => x.t > 0);
  }

  clear() { this.drop(() => true); this.toggle(false); }

  /** Every frame: the keys, and the markers placed over the 3D view. */
  update(dt, input, playing, avatarPos) {
    this.cool -= dt;
    if (playing) {
      if (input.mousePressed[1]) this.ping();
      if (input.wasPressed('KeyY')) this.toggle();
      if (this.open) {
        for (let i = 0; i < CALLOUTS.length; i++) if (input.wasPressed(`Digit${i + 1}`)) { input.pressed.delete(`Digit${i + 1}`); this.call(i); }
        if (input.wasPressed('Escape')) this.toggle(false);
      }
    } else if (this.open) this.toggle(false);
    if (!this.marks.length) return;
    const cam = this.camera, w = innerWidth, h = innerHeight;
    const me = cam.getWorldPosition(new THREE.Vector3());
    for (const x of this.marks) {
      x.t -= dt;
      if (x.follow && avatarPos) { const p = avatarPos(x.follow); if (p) x.pos.set(p.x, p.y + 2.05, p.z); }
      _v.copy(x.pos).project(cam);
      const behind = _v.z > 1;
      let sx = (_v.x * 0.5 + 0.5) * w, sy = (-_v.y * 0.5 + 0.5) * h;
      if (behind) { sx = w - sx; sy = h - 40; }
      const edge = behind || sx < 30 || sx > w - 30 || sy < 30 || sy > h - 30;
      sx = Math.min(w - 30, Math.max(30, sx)); sy = Math.min(h - 30, Math.max(30, sy));
      if (x.kind === 'c' && edge) { x.el.style.display = 'none'; continue; }
      x.el.style.display = '';
      x.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      x.el.classList.toggle('edge', edge);
      x.el.style.opacity = Math.min(1, x.t * 2).toFixed(2);
      if (x.dist) x.dist.textContent = `${x.name ? x.name + ' · ' : ''}${Math.round(me.distanceTo(x.pos))} m`;
    }
    this.marks = this.marks.filter((x) => { if (x.t <= 0) { x.el.remove(); return false; } return true; });
  }
}

function isChild(o, root) { for (let p = o; p; p = p.parent) if (p === root) return true; return false; }
