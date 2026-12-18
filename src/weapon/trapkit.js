import * as THREE from 'three';
import { HandTool } from './handtool.js';
import { buildTrapKit } from './modelsTools.js';
import { buildTrap, TRAP_KINDS, TRAP_ORDER, TRAP_MATERIALS } from '../world/traps.js';
import { WORLD } from '../world/world.js';

const REACH = 9;

/**
 * Trap Kit: builds the traps in world/traps.js. A ghost shows where the trap goes (green: fits,
 * red: no room); left click builds it there, facing away from you. R picks the next trap. A new
 * trap is wired to the last switch you built or picked (right click a switch to pick it, right
 * click a trap to wire it to that switch or unwire it). F takes apart the trap you look at.
 * Press E on a switch to turn it on and off.
 */
export class TrapKit extends HandTool {
  constructor(o) {
    super(o, { hip: [0.02, -0.15, -0.33] });
    this.name = 'Trap Kit';
    this.short = 'Traps';
    this.traps = o.traps; this.map = o.map; this.mainScene = o.mainScene;
    this.mount(buildTrapKit());
    this.kind = 0;
    this.activeSwitch = 0;
    this.ray = new THREE.Raycaster();
    this.ghosts = {};
    this.spot = null;
    this.look = null;
  }

  get kindName() { return TRAP_ORDER[this.kind]; }
  get controls() { return [['Left click', `Build: ${TRAP_KINDS[this.kindName].name}`], ['R', 'Next trap'], ['Right click', 'Wire a trap to the switch / pick a switch'], ['F', 'Take apart'], ['E on a switch', 'On / off']]; }
  touch() { return { fire: ['Build', 'fire'], alt: ['Wire', 'grab'], reload: ['Next', 'reload'], inspect: ['Remove', 'inspect'] }; }
  status() {
    const K = TRAP_KINDS[this.kindName];
    const sw = this.traps.byId(this.activeSwitch);
    return { title: K.name, sub: `${K.text}${sw ? ' · wired to your switch' : ''}` };
  }
  crosshair() { return { gap: 3, dot: true }; }

  ghost(kind) {
    if (this.ghosts[kind]) return this.ghosts[kind];
    const m = buildTrap(kind).root;
    m.traverse((o) => { if (o.isMesh) { o.material = TRAP_MATERIALS.ghost; o.castShadow = false; o.receiveShadow = false; o.raycast = () => {}; } });
    m.visible = false;
    this.mainScene.add(m);
    return (this.ghosts[kind] = m);
  }
  hideGhosts() { for (const k in this.ghosts) this.ghosts[k].visible = false; }

  /** Where the trap would go: the floor you look at, within reach. */
  findSpot() {
    const { origin, dir } = this.aim();
    this.ray.set(origin, dir); this.ray.far = REACH;
    const hit = this.ray.intersectObjects(this.map.solidMeshes, false)[0];
    let p = null;
    if (hit && hit.face && hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y > 0.7) p = hit.point.clone();
    else if (dir.y < -0.05) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < REACH && (!hit || hit.distance > t)) p = origin.clone().addScaledVector(dir, t);
    }
    if (!p) return null;
    p.y = this.map.groundAt(p.x, p.z, p.y + 0.3);
    return p;
  }

  /** The trap under the crosshair. */
  findTrap() {
    const { origin, dir } = this.aim();
    this.ray.set(origin, dir); this.ray.far = REACH + 2;
    const meshes = this.traps.list.flatMap((t) => t.solids);
    const hit = this.ray.intersectObjects(meshes, false)[0];
    return hit?.object.userData.trap || null;
  }

  tick(dt, input, ready) {
    this.extra.y *= 0.85;
    if (!ready) { this.hideGhosts(); return; }
    if (input.wasPressed('KeyR')) { this.kind = (this.kind + 1) % TRAP_ORDER.length; this.audio.play('click'); this.say?.(TRAP_KINDS[this.kindName].name); }
    const kind = this.kindName;
    const yaw = (this.player.yaw ?? 0) + Math.PI;
    this.look = this.findTrap();
    this.spot = this.look ? null : this.findSpot();
    this.hideGhosts();
    if (this.spot) {
      const g = this.ghost(kind);
      const ok = this.traps.fits(kind, this.spot);
      g.visible = true; g.position.copy(this.spot); g.rotation.y = yaw;
      g.traverse((o) => { if (o.isMesh) o.material = ok ? TRAP_MATERIALS.ghost : TRAP_MATERIALS.ghostBad; });
      if (input.mousePressed[0]) {
        if (!ok) { this.audio.play('deny'); this.say?.('No room there'); }
        else {
          const sw = kind === 'switch' ? 0 : (this.traps.byId(this.activeSwitch) ? this.activeSwitch : 0);
          if (kind === 'switch' && this.remote) this.pickAfter = Math.max(0, ...this.traps.list.map((x) => x.id));
          this.act('place', { kind, p: this.spot.clone(), yaw, wire: sw });
          this.audio.play('magIn'); this.extra.y = -0.04; this.kick.kick(-2);
        }
      }
    } else if (input.mousePressed[0] && !this.look) this.audio.play('deny');
    if (this.pickAfter != null) {
      const s = this.traps.list.find((x) => x.kind === 'switch' && x.id > this.pickAfter);
      if (s) { this.activeSwitch = s.id; this.pickAfter = null; }
    }
    const t = this.look;
    if (t && input.mousePressed[2]) {
      if (t.kind === 'switch') { this.activeSwitch = this.activeSwitch === t.id ? 0 : t.id; this.say?.(this.activeSwitch ? 'Switch picked: new traps are wired to it' : 'Switch unpicked'); this.audio.play('beep'); }
      else {
        const sw = this.traps.byId(this.activeSwitch) ? this.activeSwitch : 0;
        if (!sw && !t.wire) { this.say?.('Right click a switch first (or build one)'); this.audio.play('deny'); }
        else { this.act('wire', { id: t.id, sw: t.wire === sw ? 0 : sw }); this.audio.play('zip'); this.say?.(t.wire === sw ? 'Unwired: it runs by itself' : 'Wired to the switch'); }
      }
    }
    if (t && input.wasPressed('KeyF')) { this.act('remove', { id: t.id }); this.audio.play('wood'); this.extra.y = -0.03; }
  }

  run(name, a) {
    const T = this.traps;
    if (name === 'place') {
      if (!TRAP_KINDS[a.kind] || !T.fits(a.kind, a.p)) return null;
      if (T.list.length >= 40) return { say: 'That\'s a lot of traps: take some apart first' };
      const t = T.place(a.kind, a.p, a.yaw, { wire: a.wire || 0 });
      if (t?.kind === 'switch' && !WORLD.actor) this.activeSwitch = t.id;
      T.onChange?.();
      return t?.kind === 'switch' ? { say: 'Switch built: the traps you build next are wired to it' } : null;
    }
    if (name === 'remove') { const t = T.byId(a.id); if (t) { T.remove(t); T.onChange?.(); } return null; }
    if (name === 'wire') { T.wire(a.id, a.sw); return null; }
    if (name === 'toggle') { T.toggle(a.id); return null; }
    return null;
  }
}
