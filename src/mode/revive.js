import * as THREE from 'three';

/**
 * VS Undead with friends: getting friends back. A friend who is down (crawling, bleeding out) gets
 * back up with bandages; a friend who is dead comes back with a revive syringe (green), down, and
 * then needs bandages too. Hold E on them for each.
 *
 * Each game looks after its own player: what you carry, the prompt, the hold. The host passes the
 * syringe or the bandages on to the friend who is down, whose own game gets up.
 */
const HOLD = { syringe: 1.6, bandage: 2.4 };
const REACH = 2.4;
const _v = new THREE.Vector3(), _f = new THREE.Vector3();
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Revives {
  constructor(mode) {
    this.mode = mode;
    this.G = mode.G;
    this.kit = { syringe: 0, bandage: 0 };
    this.hold = 0; this.holdId = null;
    this.tags = new Map();
    const hud = document.getElementById('hud');
    this.ui = document.createElement('div');
    this.ui.id = 'vs-revive';
    this.ui.className = 'hidden';
    this.ui.innerHTML = '<span></span><div class="vs-rbar"><i></i></div>';
    this.kitEl = document.createElement('div');
    this.kitEl.id = 'vs-kit';
    this.kitEl.className = 'hidden';
    hud.append(this.ui, this.kitEl);
  }

  reset() { this.kit = { syringe: 0, bandage: 0 }; this.hold = 0; this.holdId = null; this.renderKit(); }

  get coop() { return this.mode.players().length > 1; }

  /** Friends who are down or dead (every game: from their own flags). dead: needs a syringe first. */
  downed() {
    const out = [];
    const fight = this.mode.phase === 'wave' || this.mode.phase === 'boss';
    for (const p of this.G.net.players.values()) {
      const s = p.buf?.[p.buf.length - 1];
      if (!s || !(s.flags & 24)) continue;
      const dead = !(s.flags & 16);
      if (dead && !fight) continue;
      const pos = p._dpos || (p._dpos = new THREE.Vector3());
      pos.set(s.x, s.y, s.z);
      out.push({ id: p.id, name: p.name || 'Friend', pos, dead });
    }
    return out;
  }

  renderKit() {
    const k = this.kit, show = this.mode.active && this.coop && (k.syringe > 0 || k.bandage > 0);
    this.kitEl.classList.toggle('hidden', !show);
    const html = `<span class="syr"><i></i>${k.syringe}</span><span class="band"><i></i>${k.bandage}</span>`;
    if (show && this.kitEl.innerHTML !== html) this.kitEl.innerHTML = html;
  }

  update(dt) {
    const G = this.G, mode = this.mode;
    const list = this.mode.active && this.coop ? this.downed() : [];
    this.updateTags(list);
    let target = null;
    this.target = null;
    if (!G.vitals.dead && !mode.shopOpen && list.length) {
      // the one you're looking at, close enough to reach
      const cam = G.camera;
      cam.getWorldDirection(_f);
      let best = 0;
      for (const d of list) {
        _v.copy(d.pos).setY(d.pos.y + 0.25).sub(cam.position);
        const dist = Math.hypot(d.pos.x - G.player.pos.x, d.pos.z - G.player.pos.z);
        if (dist > REACH) continue;
        const dot = _v.normalize().dot(_f);
        if (dot > 0.55 && dot > best) { best = dot; target = d; }
      }
    }
    this.target = target;
    if (!target) { this.hold = 0; this.holdId = null; this.ui.classList.add('hidden'); return; }
    const kind = target.dead ? 'syringe' : 'bandage';
    const have = this.kit[kind];
    const name = esc(target.name);
    let text;
    if (!have) text = kind === 'syringe' ? `${name} is dead: a <b class="syr">revive syringe</b> brings them back (the merchant has them)` : `${name} is down: you need <b>bandages</b> to get them up`;
    else text = kind === 'syringe' ? `<kbd>E</kbd> Hold to bring ${name} back with the <b class="syr">revive syringe</b>` : `<kbd>E</kbd> Hold to bandage ${name} up`;
    const span = this.ui.firstChild;
    if (span.innerHTML !== text) span.innerHTML = text;
    this.ui.classList.remove('hidden');
    this.ui.classList.toggle('need', !have);
    if (have && G.input.isDown('KeyE')) {
      if (this.holdId !== target.id + kind) { this.holdId = target.id + kind; this.hold = 0; G.audio.play(kind === 'syringe' ? 'zip' : 'tape', 0.6); }
      this.hold += dt * mode.reviveMul();
      if (this.hold >= HOLD[kind]) { this.done(target, kind); this.hold = 0; this.holdId = null; }
    } else { this.hold = 0; this.holdId = null; }
    this.ui.querySelector('i').style.transform = `scaleX(${Math.min(1, this.hold / HOLD[kind]).toFixed(3)})`;
  }

  /** The hold is done: the syringe or the bandages are used up, and the host passes them on. */
  done(target, kind) {
    const mode = this.mode, G = this.G;
    this.kit[kind]--;
    this.renderKit();
    G.audio.play(kind === 'syringe' ? 'inject' : 'bandage', 1);
    const hp = mode.perks.has('p_medic') ? 70 : 40;
    mode.pop(kind === 'syringe' ? `${target.name} is back, but down: bandage them up` : `${target.name} is back up`, 'info');
    if (mode.host) this.deliver(target.id, kind, mode.me(), hp);
    else G.net.vsRequest({ rv: { id: target.id, k: kind, hp } });
  }

  /** Host: pass it on to whoever is down (maybe the host). */
  deliver(id, kind, by, hp) {
    const mode = this.mode;
    mode.addPts(by, 40, kind === 'syringe' ? 'Brought back +40' : 'Revive +40');
    if (id === mode.me()) this.receive(kind, by, hp);
    else this.G.net.sendTo(id, { rv: kind, by, hp });
  }

  /** My own game: a friend got to me. */
  receive(kind, by, hp = 40) {
    const V = this.G.vitals, who = this.mode.names()[by] || 'A friend';
    if (kind === 'syringe') { if (V.reviveDown()) this.mode.pop(`${who} brought you back: now you need bandages`, 'big'); }
    else if (V.downed) { V.getUp(Math.max(10, Math.min(100, +hp || 40))); this.mode.pop(`${who} got you back up`, 'big'); }
  }

  /** A tag over each friend who is down (red) or dead (grey, needs a syringe). */
  updateTags(list) {
    const G = this.G, cam = G.camera, W = innerWidth, H = innerHeight;
    const ids = new Set(list.map((d) => d.id));
    for (const [id, el] of this.tags) if (!ids.has(id)) { el.remove(); this.tags.delete(id); }
    for (const d of list) {
      let el = this.tags.get(d.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'vs-downtag';
        el.innerHTML = '<i></i><b></b><span></span>';
        document.getElementById('hud').appendChild(el);
        this.tags.set(d.id, el);
      }
      _v.copy(d.pos).setY(d.pos.y + 0.9).project(cam);
      const behind = _v.z > 1;
      const x = clamp01((_v.x + 1) / 2) * W, y = clamp01((1 - _v.y) / 2) * H;
      el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
      el.classList.toggle('dead', d.dead);
      el.classList.toggle('behind', behind);
      const dist = Math.round(G.player.pos.distanceTo(d.pos));
      const t1 = esc(d.name), t2 = d.dead ? `dead · ${dist} m` : `down · ${dist} m`;
      if (el.children[1].textContent !== d.name) el.children[1].innerHTML = t1;
      if (el.children[2].textContent !== t2) el.children[2].textContent = t2;
    }
  }

  clear() { for (const el of this.tags.values()) el.remove(); this.tags.clear(); this.ui.classList.add('hidden'); this.kitEl.classList.add('hidden'); }
}

const clamp01 = (v) => Math.max(0.03, Math.min(0.97, v));
