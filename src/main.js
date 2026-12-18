import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Input } from './core/input.js';
import { Physics } from './core/physics.js';
import { Audio } from './core/audio.js';
import { GameMap } from './world/map.js';
import { MAPS, MAP_BY_ID } from './world/maps.js';
import { PressButton } from './world/button.js';
import { PlayerController } from './player/controller.js';
import { Pistol } from './weapon/pistol.js';
import { Ballistics } from './weapon/ballistics.js';
import { Gore } from './gore/gore.js';
import { RagdollManager } from './ragdoll/manager.js';
import { HUD } from './ui/hud.js';
import { GrabTool } from './weapon/grab.js';
import { Shotgun } from './weapon/shotgun.js';
import { Sniper } from './weapon/sniper.js';
import { Musket } from './weapon/musket.js';
import { Fists } from './weapon/fists.js';
import { Machete } from './weapon/machete.js';
import { Chainsaw } from './weapon/chainsaw.js';
import { Minigun } from './weapon/minigun.js';
import { Bow } from './weapon/bow.js';
import { SnowballTool } from './weapon/snowball.js';
import { MapEditor } from './weapon/editor.js';
import { BuildLayer } from './world/builder.js';
import { Medkit } from './weapon/medkit.js';
import { Defibrillator } from './weapon/defib.js';
import { SpawnMenu } from './ui/spawnmenu.js';
import { FloorPicker } from './ui/floorpicker.js';
import { TitleScene } from './ui/title.js';
import { Camp } from './ui/camp.js';
import { PLAYER_COLORS } from './net/avatar.js';
import { GrenadeTool } from './weapon/grenade.js';
import { Explosives } from './weapon/explosives.js';
import { ThrowArc } from './weapon/trajectory.js';
import { ARM_MATERIALS } from './weapon/arms.js';
import { Toolbox } from './weapon/toolbox.js';
import { Graphics } from './graphics.js';
import { watchForUpdates } from './ui/update.js';
import { settings } from './settings.js';
import { trackMaterials } from './materials.js';
import { updateBatches, batchStats } from './ragdoll/batcher.js';
import { GRAY as RAGDOLL_GRAY, BLACK as RAGDOLL_BLACK, ZOMBIE_SKIN, ZOMBIE_JOINT, ARMOR_MATERIALS } from './ragdoll/ragdoll.js';
import { IS_TOUCH, IS_IOS, IS_STANDALONE } from './core/device.js';
import { TouchControls } from './ui/touch.js';
import { PlayerVitals } from './player/vitals.js';
import { benchmark, LEVEL_NAMES, savePerfCap } from './core/bench.js';
import { Net } from './net/net.js';
import { Chat } from './ui/chat.js';
import { Pings } from './ui/pings.js';
import { Vehicles } from './vehicle/vehicles.js';
import { Saves } from './ui/saves.js';
import { AutoGun } from './weapon/autogun.js';
import { AUTO_MATERIALS } from './weapon/modelAuto.js';
import { Gadgets, PlaceTool, GADGET_MATERIALS } from './mode/gadgets.js';
import { Hazards, HAZARD_MATERIALS } from './world/hazards.js';
import { WORKBENCH_MATERIALS } from './mode/workbench.js';
import { LoadingScreen } from './ui/loading.js';
import { Inventory } from './ui/inventory.js';
import { UndeadMode } from './mode/undead.js';
import { PROP_MATERIALS } from './mode/props.js';
import { Christmas, XMAS_MATERIALS } from './world/xmas.js';
import { Atmosphere, TIMES as SKY_TIMES } from './world/sky.js';
import { BRUTE_MATERIALS } from './mode/brute.js';
import { Flamethrower } from './weapon/flamethrower.js';
import { Crossbow, Ropes } from './weapon/crossbow.js';
import { GravityGun } from './weapon/gravgun.js';
import { TranqGun } from './weapon/tranq.js';
import { PoseTool } from './weapon/poser.js';
import { TrapKit } from './weapon/trapkit.js';
import { Traps, TRAP_MATERIALS } from './world/traps.js';
import { TOOL_MATERIALS } from './weapon/modelsTools.js';

const IS_SAFARI = /^((?!chrome|chromium|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent);
// macOS: full screen moves the window to its own Space with an animation, and browsers drop (or
// refuse) the mouse lock during it. Cmd+W can't be blocked on a Mac anyway, so play in the window.
const IS_MAC = /Macintosh|Mac OS X/.test(navigator.userAgent) && !IS_TOUCH;

// ------------------------------------------------------------------ loading screen
const loader = window.__loader || { set() {} };
const frameYield = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
async function stage(p, text) { loader.set(p, text); await frameYield(); }
// ---- hardware check: test the GPU and CPU, recommend a graphics preset ----
await stage(0.6, 'Testing your GPU and CPU');
const hw = benchmark();
const hwLine = `${hw.gpu} · ${hw.cores} CPU threads${hw.memory ? ` · ${hw.memory} GB` : ''}`;
document.getElementById('ld-hw')?.replaceChildren(`${hwLine}  →  Recommended: ${LEVEL_NAMES[hw.level]}`);
let autoGraphics = false;
if (!settings.get('graphicsChosen') && settings.get('graphics') !== hw.level) { settings.set('graphics', hw.level); autoGraphics = true; }
console.info('[hardware]', JSON.stringify(hw));
await stage(0.62, 'Starting renderer');

// ------------------------------------------------------------------ renderer / scene
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
renderer.autoClear = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CONFIG.player.fov, innerWidth / innerHeight, 0.03, 600);
scene.add(camera);

// ------------------------------------------------------------------ systems
const input = new Input(canvas);
const audio = new Audio();
const physics = new Physics();
const startMap = MAP_BY_ID[settings.get('map')]?.hidden ? MAPS[0] : MAP_BY_ID[settings.get('map')] || MAPS[0];
await stage(0.68, `Building the map: ${startMap.name}`);
const map = new GameMap(scene, physics, renderer);
// Christmas: snow, Santa hats and a tree on every map (Settings can switch it off)
const christmas = new Christmas({ scene, camera, map, settings, brute: BRUTE_MATERIALS,
  get: { ragdolls: () => ragdolls.list, avatars: () => [...net.players.values()].map((p) => p.avatar).filter(Boolean), merchant: () => undead?.merchant, brute: () => undead?.brute?.model } });
// what you build with the Map Editor goes back on each map as it loads
const build = new BuildLayer({ physics });
build.onAfter = () => { for (const r of ragdolls.list) r.wake?.(); };
map.afterBuild = (m) => { christmas.decorate(m); build.attach(m); };
map.load(startMap);
// time of day and weather (Maps in the menu; VS Undead runs its own night)
const sky = new Atmosphere({ scene, camera, map, audio, settings });
sky.onMapLoaded(startMap);
let skyShareT = 10;
/** The sandbox's sky as picked under Maps (a friend in a room gets the host's; VS Undead runs its own). */
function applySky(blend = 0) {
  if (net.guest || undead?.active) return;
  const t = settings.get('skyTime') || 'day';
  sky.set({ hour: t === 'cycle' ? undefined : SKY_TIMES[t] ?? 12, cycle: t === 'cycle', weather: settings.get('skyWeather') || 'clear', blood: 0 }, blend);
  shareSky(blend);
}
/** Host: the room's sky (on a change, and now and then while the day and night cycle runs). */
function shareSky(b = 0) { net.emit({ t: 'sky', ...sky.record(), b }); }
const player = new PlayerController(camera, map, physics);
player.spawnAt(map.playerSpawn.pos, map.playerSpawn.yaw);
await stage(0.74, 'Preparing blood & gore');
const gore = new Gore(scene, physics, map, audio);
const ragdolls = new RagdollManager(scene, physics, gore);
const hud = new HUD(scene);
const graphics = new Graphics({ renderer, scene, camera, map, gore });
// multiplayer (see net/net.js): what it uses of the game, read when needed
build.onChange = (op) => net.emit({ t: 'build', op });     // a host's building goes to the room
const net = new Net({
  scene, camera, physics, ragdolls, gore, hud, audio, settings,
  get player() { return player; }, get ballistics() { return ballistics; }, get explosives() { return explosives; }, get grab() { return grab; },
  get tools() { return tools; }, get hazards() { return hazards; }, get traps() { return traps; }, get toolbox() { return toolbox; }, get build() { return build; }, get vitals() { return vitals; }, get spawnMenu() { return spawnMenu; }, get buttons() { return buttons; }, get vehicles() { return vehicles; }, get sky() { return sky; },
  version: document.getElementById('version')?.textContent.trim() || 'dev',
  getMap: () => map, loadMap: (id) => loadMap(id), cleanUp: (silent) => cleanUp(silent), removeAll: () => removeAllRagdolls(),
  timeScale: () => world.timeScale,
  onJoined: () => { timeIndex = TIME_STEPS.indexOf(1); },
  hurtMe: (dmg, opts) => { if (playing && !titleMode) vitals.hurt(dmg, opts); },
  onLeft: () => { shownTimeScale = world.timeScale; hud.setTimeScale(world.timeScale); applySky(2); },
  onChat: (m) => chat.add(m.n, m.c, m.s),
  onPing: (m) => pings.show({ ...m, me: m.id === net.me?.id }),
  onLobby: (p, m) => onLobbyMsg(p, m),
  onSystem: (text) => chat.system(text),
  onVs: (e) => undead.onVs(e),
  onVsMe: (m) => undead.onMine(m),
  onVsRequest: (p, d) => undead.onRequest(p, d),
  canThrow: () => true,
});
// multiplayer chat: T or Enter while in a room (the game's keys are off while you type)
const chat = new Chat({
  audio, onSend: (text) => net.sendChat(text),
  onOpenChange: (open) => { input.clear(); input.enabled = playing && !open; },
});

// the Respawn and Clean up buttons: rebuilt for each map, at the spots it gives (same array)
const buttons = [];
function makeButtons() {
  buttons.length = 0;
  const [a, b] = map.buttonSpots;
  // (multiplayer, as a friend: the press goes to the host's game)
  if (a) buttons.push(new PressButton({ map, position: a.pos, yaw: a.yaw, label: 'RESPAWN', sub: 'Press E · new ragdoll', prompt: 'Respawn ragdoll', color: 0xd8302a,
    onPress: () => { audio.play('button'); if (net.guest) { net.requestPress(0); pistol.refill(); return; } grab.release(); ragdolls.respawn(); pistol.refill(); hud.toast('Ragdoll respawned'); } }));
  if (b) buttons.push(new PressButton({ map, position: b.pos, yaw: b.yaw, label: 'CLEAN UP', sub: 'Press E · blood & gibs', prompt: 'Clean up blood', color: 0x2a7bd8,
    onPress: () => { audio.play('button'); if (net.guest) { net.requestCleanUp(); return; } cleanUp(); } }));
}
makeButtons();

let hazards = null;     // the barrels and crates (made further down)
function cleanUp(silent = false) {
  if (grab.held?.kind === 'gib') grab.release();
  gore.clear(); ballistics.clear(); explosives.clear(); pistol.casings.clear(); shotgun.hulls.clear(); sniper.casings.clear(); musket.smoke.clear(); minigun.casings.clear();
  map.onCleanUp?.();   // e.g. broken windows go back in
  hazards?.reset();    // and the barrels and crates
  if (title) title.dirty = true;   // the title screen's blood went too: rebuild it next time
  if (!silent) hud.toast('Cleaned up');
  net.cleanedUp();
}
function removeAllRagdolls() {
  if (net.guest) { net.requestRemoveAll(); return; }
  grab.release();
  const n = ragdolls.list.filter((r) => !r.hidden).length;
  ragdolls.clear(ragdolls.keep);
  hud.toast(n ? `Removed ${n} ragdoll${n > 1 ? 's' : ''}` : 'No ragdolls to remove');
}

await stage(0.8, 'Loading weapons');
const ballistics = new Ballistics({ scene, ragdolls, gore, map, buttons, audio, hud });
ballistics.physics = physics;
ragdolls.onDispose = (r) => ballistics.dropPins(r);
// your own shots: VS Undead's Hollow Points perk and a powered-up gun hit harder
const myShot = (opts = {}) => (undead?.active ? { ...opts, energy: (opts.energy ?? 1) * undead.shotMul() } : opts);
const pistol = new Pistol({
  mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment,
  onFire: (o, d, muzzle, opts) => ballistics.fire(o, d, muzzle, myShot(opts)),
});
const grab = new GrabTool({ mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment, physics, ragdolls, gore, hud });
const shotgun = new Shotgun({
  mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment,
  onFire: (o, d, muzzle, opts) => ballistics.fire(o, d, muzzle, myShot(opts)),
});
const sniper = new Sniper({
  mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment,
  onFire: (o, d, muzzle, opts) => ballistics.fire(o, d, muzzle, myShot(opts)),
});
const musket = new Musket({
  mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment,
  onFire: (o, d, muzzle, opts) => ballistics.fire(o, d, muzzle, myShot(opts)),
});
const explosives = new Explosives({ scene, physics, ragdolls, gore, map, audio, player, camera });
explosives.ballistics = ballistics;
ballistics.explosives = explosives;
const fists = new Fists({ mainCamera: camera, player, audio, environment: scene.environment, gore, hud, targets: () => ballistics.targets() });
// close-range tools: they hit the same things bullets do, and show their target in the x-ray
const near = { mainCamera: camera, player, audio, environment: scene.environment, gore, hud, targets: () => ballistics.targets(), onTarget: (r) => { ballistics.lastTarget = r; } };
const machete = new Machete(near);
const katana = new Machete({ ...near, kind: 'katana' }), bat = new Machete({ ...near, kind: 'bat' });
const chainsaw = new Chainsaw(near);
const medkit = new Medkit(near);
const defib = new Defibrillator({ ...near, mainScene: scene });
const throwRay = new THREE.Raycaster();
const throwArc = new ThrowArc(scene, () => [...map.solidMeshes, ...ragdolls.meshes()]);
const throwOpts = {
  mainCamera: camera, player, audio, environment: scene.environment, arc: throwArc,
  onThrow: (pos, vel, spin, { right, type = 'frag' }) => {
    // never spawn the grenade inside a wall you're standing against
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const to = pos.clone().sub(eye);
    throwRay.set(eye, to.clone().normalize()); throwRay.far = to.length() + 0.08;
    const hit = throwRay.intersectObjects(map.solidMeshes, false)[0];
    if (hit) pos.copy(hit.point).addScaledVector(to.normalize(), -0.1);
    // only the frag and the flashbang have a lever that flies off
    const lever = type === 'frag' || type === 'flash';
    const spoonPos = lever ? pos.clone().add(new THREE.Vector3(0, 0.05, 0)) : null, spoonVel = lever ? vel.clone().multiplyScalar(0.35).addScaledVector(right, 1.8).add(new THREE.Vector3(0, 2.2, 0)) : null;
    if (net.guest) { net.requestThrow(pos, vel, spin, spoonPos, spoonVel, type); return; }   // the host's game throws it
    explosives.throwGrenade(pos, vel, spin, 0, type);
    if (lever) explosives.spawnSpoon(spoonPos, spoonVel);
  },
};
const grenade = new GrenadeTool(throwOpts);
const molotov = new GrenadeTool({ ...throwOpts, type: 'molotov' }), flashbang = new GrenadeTool({ ...throwOpts, type: 'flash' }), sticky = new GrenadeTool({ ...throwOpts, type: 'sticky' });
const throwTools = [grenade, molotov, flashbang, sticky];
// VS Undead: the merchant's guns, the mines and the sentry gun
const autoOpts = { mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment, onFire: (o, d, muzzle, opts) => ballistics.fire(o, d, muzzle, myShot(opts)) };
const rifle = new AutoGun('rifle', autoOpts), smg = new AutoGun('smg', autoOpts), autoShotgun = new AutoGun('autoshotgun', autoOpts);
let undead = null;     // VS Undead (made further down)
const gadgets = new Gadgets({ scene, map, ragdolls, audio });
gadgets.explosives = explosives; gadgets.ballistics = ballistics;
gadgets.physics = physics; gadgets.gore = gore; gadgets.ear = () => player.pos;
// fuel barrels, crates and gas pumps on the maps: they blow up and burn
hazards = new Hazards({ scene, map, physics, audio, gore, explosives, ragdolls, player });
hazards.onNet = (e) => net.emit({ t: 'hz', ...e });
hazards.load(map.hazardSpots);
const placeOpts = { mainCamera: camera, mainScene: scene, gadgets, player, audio, environment: scene.environment, map, onPlace: (kind, pos, yaw) => undead.placeGadget(kind, pos, yaw) };
const mineTool = new PlaceTool('mine', placeOpts), sentryTool = new PlaceTool('sentry', placeOpts);
const boardsTool = new PlaceTool('boards', placeOpts), sandbagTool = new PlaceTool('sandbags', placeOpts), spikeTool = new PlaceTool('spikes', placeOpts);
const minigun = new Minigun(autoOpts), bow = new Bow(autoOpts), snowball = new SnowballTool(autoOpts);
const editor = new MapEditor({ ...autoOpts, layer: build, hud });
// Alpha 1.2: the flamethrower, the rope crossbow, the gravity gun, the tranquilizer gun, the pose tool and the trap kit
const ropes = new Ropes({ scene, physics, ragdolls });
const traps = new Traps({ scene, map, physics, ragdolls, gore, audio, player });
traps.onChange = () => { if (net.host) net.emit({ t: 'traps', l: traps.record() }); };
const G12 = { ragdolls, explosives, get hazards() { return hazards; }, map, gore, ballistics, boss: () => (undead?.active ? undead.boss : null) };
const flamer = new Flamethrower({ ...autoOpts, game: G12 });
const crossbow = new Crossbow({ ...autoOpts, ropes });
const gravGun = new GravityGun({ mainScene: scene, mainCamera: camera, player, audio, environment: scene.environment, physics, ragdolls, gore, hud });
const tranq = new TranqGun({ ...autoOpts, ragdolls });
const poser = new PoseTool({ ...autoOpts, ragdolls });
const trapKit = new TrapKit({ ...autoOpts, traps, map });
traps.onToggle = (id) => trapKit.act('toggle', { id });
const newTools = [flamer, crossbow, gravGun, tranq, poser, trapKit];
for (const t of [rifle, smg, autoShotgun, mineTool, sentryTool, boardsTool, sandbagTool, spikeTool, pistol, shotgun, sniper, musket, minigun, bow, snowball, ...newTools]) t.say = (text) => hud.toast(text);
ballistics.extraTargets = () => { const g = gadgets.meshes(); return undead?.boss?.alive ? g.concat(undead.boss.model.meshes) : g; };
// Materials whose detail follows the graphics preset
trackMaterials(RAGDOLL_GRAY); trackMaterials(RAGDOLL_BLACK, { grime: false }); trackMaterials(ZOMBIE_SKIN, { grime: false }); trackMaterials(ZOMBIE_JOINT, { grime: false });
trackMaterials(pistol.gun.root); trackMaterials(grab.gadget.root); trackMaterials(shotgun.gun.root); trackMaterials(sniper.gun.root); trackMaterials(sniper.mag); trackMaterials(musket.gun.root); for (const t of throwTools) trackMaterials(t.model.root);
trackMaterials(explosives.template.root);
for (const g of [rifle, smg, autoShotgun]) trackMaterials(g.gun.root);
for (const m of [...Object.values(AUTO_MATERIALS), ...Object.values(GADGET_MATERIALS), ...Object.values(HAZARD_MATERIALS), ...Object.values(WORKBENCH_MATERIALS), ...Object.values(PROP_MATERIALS)]) trackMaterials(m);
trackMaterials(machete.model.root); trackMaterials(katana.model.root); trackMaterials(bat.model.root); trackMaterials(chainsaw.model.root); trackMaterials(minigun.gun.root); trackMaterials(bow.bow.root); trackMaterials(bow.arrow); trackMaterials(snowball.model.root, { grime: false }); trackMaterials(medkit.left); trackMaterials(medkit.right); trackMaterials(defib.pr.root); trackMaterials(defib.pl.root);
for (const m of Object.values(ARMOR_MATERIALS)) trackMaterials(m);
for (const m of Object.values(XMAS_MATERIALS)) trackMaterials(m, { grime: false });
for (const m of [...Object.values(TOOL_MATERIALS), ...Object.values(TRAP_MATERIALS)]) if (m.isMeshStandardMaterial) trackMaterials(m);
trackMaterials(ARM_MATERIALS.skin, { grime: false }); trackMaterials(ARM_MATERIALS.sleeve); trackMaterials(ARM_MATERIALS.cuff);
graphics.apply(settings.get('graphics'));
grab.setQuality(settings.get('graphics')); gravGun.setQuality?.(settings.get('graphics'));
const tools = [fists, pistol, shotgun, sniper, musket, grenade, molotov, flashbang, sticky, grab, machete, katana, bat, medkit, defib, rifle, smg, autoShotgun, mineTool, sentryTool, boardsTool, sandbagTool, spikeTool, chainsaw, minigun, bow, snowball, editor, ...newTools];
const toolbox = new Toolbox(tools, { audio, start: 0, onOpenChange: (open) => onToolboxChange(open) });
// multiplayer, as a friend: only the guns for now
toolbox.canUse = (t) => net.toolAllowed(t);
toolbox.onDenied = (t) => hud.toast(`${t.short || t.name}: not in multiplayer yet (friends can use the guns for now)`);

await stage(0.86, 'Spawning ragdoll');
ragdolls.spawn();
const spawnMenu = new SpawnMenu({ ragdolls, camera, map, audio, hud, onOpenChange: (open) => onToolboxChange(open), onRemoveAll: removeAllRagdolls,
  onCleanUp: () => { if (net.guest) net.requestCleanUp(); else cleanUp(); } });
await stage(0.88, 'Setting the scene');
const title = new TitleScene({ scene, ragdolls, gore, ballistics, physics, camera });
title.ensure();
title.setActive(true);
map.setTitleMode(true);
trackMaterials(title.prop.root);

// ---- maps: switching clears the world and starts you at the new map's entrance ----
/** Things a map's moving parts need (elevator rides carry you, ragdolls and gibs along). */
const floorPicker = new FloorPicker({ audio, onOpenChange: (open) => onToolboxChange(open) });
map.ctx = { player, ragdolls, gore, grab, audio, hud, input, camera, get playing() { return playing && !toolboxOpen; },
  pickFloor: (opts) => { toolbox.close(); spawnMenu.close(); floorPicker.open(opts); } };
function loadMap(id) {
  const def = MAP_BY_ID[id];
  if (!def) return;
  grab.release();
  vehicles.clear();
  gadgets.clear();
  ropes.clear(); traps.clear();
  ragdolls.clear(ragdolls.keep);
  cleanUp(true);
  map.load(def);
  hazards.load(map.hazardSpots);
  sky.onMapLoaded(def);
  makeButtons();
  player.spawnAt(map.playerSpawn.pos, map.playerSpawn.yaw);
  if (graphics.passes?.ssr) graphics.passes.ssr.selects = [map.floor].filter(Boolean);
  camera.far = def.far || 600; camera.updateProjectionMatrix();
  if (!net.guest && !def.noRagdoll) ragdolls.respawn();      // a friend in a room gets the host's ragdolls
  if (!net.guest && !def.hidden) settings.set('map', id);
  net.mapLoaded(id);
  target = null; ballistics.lastTarget = null;
  vitals.reset();
  resetDrs();
  undead?.onMapLoaded(id);
}

/** Is there a roof over this spot? (rain doesn't reach under it) */
function rainCovered(x, y, z) {
  const list = map.near(x - 0.02, y + 0.25, z - 0.02, x + 0.02, y + 80, z + 0.02);
  for (const c of list) if (!c.off && c.min.y > y + 0.2 && x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z) return true;
  return false;
}

// ---- your health: zombies, long falls and blasts hurt; at 0 you respawn at the map start ----
const vitals = new PlayerVitals({
  player, audio,
  onDeath: () => { grab.release(); floorPicker.close(); vehicles.exit(true); },
  onRespawn: () => { player.spawnAt(map.playerSpawn.pos, map.playerSpawn.yaw); },
});
player.onLand = (speed, height) => { if (performance.now() - (player.launchedAt || -1e9) < 5000) { player.launchedAt = 0; return; } if (height > 4.5 && !player.script && playing && !titleMode) vitals.hurt((height - 4.5) * 7.5, { kind: 'fall' }); };
player.hurt = (dmg, opts) => { if (playing && !titleMode) vitals.hurt(dmg, opts); };
ragdolls.hurtPlayer = (dmg, opts) => {
  if (opts?.who?.remote) { net.hurtFriend(opts.who.id, dmg, opts); return; }    // multiplayer: a zombie got a friend
  if (playing && !titleMode) vitals.hurt(dmg, opts);
};
camera.far = startMap.far || 600; camera.updateProjectionMatrix();

// ---- vehicles (spawn menu, Vehicles): E to get in and out ----
const vehicles = new Vehicles({ scene, physics, map, player, camera, audio, hud, ragdolls, gore, vitals });
vehicles.myId = () => (net.active ? net.me.id : 1);
vehicles.isHost = () => !net.guest;
ballistics.vehicles = vehicles;
vehicles.explosives = explosives;
{ // a blast also wrecks cars (host)
  const boom = explosives.explode.bind(explosives);
  explosives.explode = (c, owner = 0) => { boom(c, owner); if (!net.guest) vehicles.blast(c); };
}
spawnMenu.vehicles = vehicles;
spawnMenu.onRemoveVehicles = () => {
  if (net.guest) { net.requestRemoveVehicles(); return; }
  const n = vehicles.list.length;
  vehicles.clear();
  hud.toast(n ? `Removed ${n} vehicle${n > 1 ? 's' : ''}` : 'No vehicles to remove');
};

// ---- VS Undead (see mode/undead.js): co-op zombie waves on the Dead Field ----
undead = new UndeadMode({
  scene, camera, map, ragdolls, player, vitals, audio, hud, net, toolbox, tools, pistol, explosives, ballistics, gadgets, hazards, physics, settings, gore, input,
  loadMap: (id) => loadMap(id),
  setOverlay: (open) => onToolboxChange(open),
  exitToTitle: () => loading.run({ sub: 'Back to the sandbox' }, () => showTitle(), ['Burying the dead', 'Preparing the shaders', 'Almost there']),
  titleMode: () => titleMode,
});
gadgets.onRemove = () => { undead.dirty = true; };
gadgets.onChange = () => { undead.dirty = true; };
gadgets.onFx = (snd, p, big) => net.emit({ t: 'vs', fx: 'gx', s: snd, p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], b: big ? 1 : 0 });
sky.isHost = () => !net.guest;
sky.onBolt = (b) => net.emit({ t: 'sky', bolt: b });
undead.sky = sky;
undead.shareSky = (b) => shareSky(b);
undead.applySky = (b) => applySky(b);
applySky(0);
// ---- the loading screen for VS Undead (in and out): no frozen picture while the Dead Field builds ----
const loading = new LoadingScreen({ renderer, scene, camera, tools });
undead.onFriendEnter = () => loading.after({ sub: 'Entering the Dead Field' });
undead.onFriendLeave = () => loading.after({ sub: 'Back to the sandbox' });
// ---- the inventory (I): your figure with its armour, ammo, points and items ----
const inventory = new Inventory({ toolbox, tools, vitals, net, settings, audio, setOverlay: (open) => onToolboxChange(open), get undead() { return undead; } });
explosives.onBlast = (c, owner) => { hazards.blast(c); if (undead.active) { undead.boss?.onBlast(c, owner); gadgets.blast(c); } };
gadgets.extraFoes = () => (undead.boss?.targetable ? [undead.boss.foe] : null);
gadgets.onBlow = (p) => net.emit({ t: 'boom', id: -1, p: [p.x, p.y, p.z] });
// co-op pings (middle click) and radio callouts (Y, then 1-6)
const pings = new Pings({ camera, audio, chat, map, ballistics, player, getName: () => 'You' });
pings.send = (m) => { if (net.active) net.sendPing(m); else pings.show({ ...m, n: 'You', c: '#ffd166', me: true }); };
pings.extra = () => {
  if (!undead.active) return [];
  const out = [{ meshes: [undead.merchant.root], label: 'Merchant' }];
  if (undead.power?.root?.visible) out.push({ meshes: [undead.power.root], label: 'Power Machine' });
  for (const v of undead.views.values()) out.push({ meshes: [v.model.root], label: 'Supply crate' });
  return out;
};
/** The VS Undead map picked in the Maps menu. */
const vsMapId = () => (MAP_BY_ID[settings.get('vsMap')]?.vs ? settings.get('vsMap') : 'cemetery');
/** Out of VS Undead, back to a sandbox map. */
function leaveUndead() {
  if (!undead.active) return;
  undead.stop();
  if (!net.guest && map.def?.vs) loadMap(MAP_BY_ID[settings.get('map')] && !MAP_BY_ID[settings.get('map')].hidden ? settings.get('map') : MAPS[0].id);
}
// The VS Undead menu: the title screen switches over to it (and back with Sandbox). Behind it a
// campfire (ui/camp.js) with a ragdoll by it for everyone in the room. Alone, Play shows the map
// cards and a card starts the game; in a room, Play opens the lobby (Multiplayer): everyone readies
// up, the host picks the map and presses Start. Then the fire goes out and the game loads.
let zmMenu = false;
const camp = new Camp({ audio });
const lobby = { ready: new Set(), map: null, live: false };     // live: a game was started from it
function setZombieMenu(on) {
  zmMenu = on;
  menu.classList.toggle('zm', on && menu.classList.contains('title'));
  closePanel();
  if (on) { camp.relight(); renderLobby(); }
  lobbyShare();
}
const inRoom = () => net.active && !net.joining;
const lobbyMap = () => (MAP_BY_ID[lobby.map]?.vs ? lobby.map : vsMapId());
function lobbyPeople() {
  if (!inRoom()) return [{ id: 0, name: mpName(), color: PLAYER_COLORS[0], ready: null }];
  return [{ ...net.me }, ...net.players.values()].sort((a, b) => a.id - b.id).map((p) => ({ id: p.id, name: p.name, color: p.color, ready: lobby.live ? null : lobby.ready.has(p.id), host: p.id === 1, me: p.id === net.me?.id }));
}
/** Host: who is ready, which map, and whether the VS Undead menu is up (friends switch to it too). */
function lobbyShare() {
  if (!net.host) return;
  for (const id of [...lobby.ready]) if (id !== net.me.id && !net.players.has(id)) lobby.ready.delete(id);
  net.lobbySend({ s: { r: [...lobby.ready], m: lobbyMap(), z: zmMenu && titleMode ? 1 : 0 } });
}
function onLobbyMsg(p, m) {
  if (p) {                                         // host: a friend readied up (or not)
    if (m.r) lobby.ready.add(p.id); else lobby.ready.delete(p.id);
    lobbyShare(); renderLobby();
    return;
  }
  if (m.s) {                                       // friend: the host's lobby
    lobby.ready = new Set(m.s.r || []); lobby.map = m.s.m;
    if (m.s.z && titleMode && !zmMenu) setZombieMenu(true);
    renderLobby();
  }
  if (m.go) {                                      // friend: the host started: the fire goes out
    lobby.ready.clear(); lobby.live = true;
    net.hostLink?.grace?.(45000);                  // the host's game goes quiet while it builds the map
    if (titleMode && zmMenu) { closePanel(); menu.classList.add('zm-out'); camp.douse(() => menu.classList.remove('zm-out')); }
    renderLobby();
  }
}
/** Start VS Undead on a map: lock the mouse (inside the click), the fire goes out, then it loads. */
function startVs(vsId) {
  settings.set('vsMap', vsId);
  vehicles.exit(true);
  closePanel();
  lobby.ready.clear(); lobby.live = true;
  document.getElementById('play').click();       // the mouse lock has to be asked for inside the click
  const load = () => loading.run({ sub: `Entering ${vsId === 'cemetery' ? 'the Dead Field' : MAP_BY_ID[vsId].name}` }, () => undead.start(vsId), vsId === 'highway' ? ['Fuelling the pumps', 'Waking the dead', 'Switching on the neon'] : vsId === 'hospital_vs' ? ['Mopping the corridors', 'Waking the dead', 'Clearing the helipad'] : ['Digging up the Dead Field', 'Waking the dead', 'Lighting the lanterns']);
  if (zmMenu) camp.douse(load); else load();
}
document.getElementById('vs-play').addEventListener('click', () => { audio.unlock(); audio.play('click'); setZombieMenu(true); });
document.getElementById('zm-back').addEventListener('click', () => { audio.unlock(); audio.play('click'); setZombieMenu(false); });
document.getElementById('zm-play').addEventListener('click', () => { audio.unlock(); audio.play('click'); openPanel(inRoom() ? 'mp' : 'vsmaps'); });
document.getElementById('zm-join').addEventListener('click', () => { audio.unlock(); audio.play('click'); document.getElementById('play').click(); });
// the lobby (the Multiplayer tab of the VS Undead menu, in a room)
const lobbyEl = { maps: document.getElementById('lobby-maps'), list: document.getElementById('lobby-players'), ready: document.getElementById('lobby-ready'), start: document.getElementById('lobby-start'), note: document.getElementById('lobby-note') };
function renderLobby() {
  const people = lobbyPeople();
  camp.setPeople(people);
  document.querySelector('#zm-play em').textContent = inRoom() ? 'lobby' : 'pick a map';
  if (!inRoom()) return;
  const cur = lobbyMap(), host = net.host;
  lobbyEl.maps.innerHTML = MAPS.filter((m) => m.vs).map((m) => `<button class="lobby-map${m.id === cur ? ' on' : ''}" data-lmap="${m.id}"${host ? '' : ' disabled'}><div class="art">${MAP_ART[m.id] || ''}</div><b>${m.name}</b></button>`).join('');
  lobbyEl.list.innerHTML = people.map((p) => `<li><i style="background:${esc(p.color)}"></i>${esc(p.name)}${p.host ? ' <em>host</em>' : ''}${p.me ? ' <em>you</em>' : ''}<span class="${p.ready ? 'rdy' : 'nrdy'}">${p.ready ? '✔ Ready' : 'Not ready'}</span></li>`).join('');
  const meReady = lobby.ready.has(net.me?.id);
  lobbyEl.ready.textContent = meReady ? 'Not ready' : 'Ready up';
  lobbyEl.ready.classList.toggle('on', meReady);
  const waiting = people.filter((p) => !p.ready).length;
  lobbyEl.start.classList.toggle('hidden', !host);
  lobbyEl.start.disabled = waiting > 0 || undead.active;
  lobbyEl.note.textContent = undead.active ? 'A game is on: join it from the menu.' : host
    ? (waiting ? `Waiting for ${waiting} ${waiting === 1 ? 'player' : 'players'} to ready up.` : 'Everyone is ready: press Start.')
    : (waiting ? 'Ready up. The host picks the map and starts the game.' : 'Everyone is ready: waiting for the host to start.');
}
lobbyEl.ready.addEventListener('click', () => {
  audio.unlock(); audio.play('click');
  const id = net.me?.id, on = !lobby.ready.has(id);
  if (on) lobby.ready.add(id); else lobby.ready.delete(id);
  if (net.host) lobbyShare(); else net.lobbyReady(on);
  renderLobby();
});
lobbyEl.maps.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lmap]');
  if (!b || !net.host) return;
  audio.unlock(); audio.play('click');
  lobby.map = b.dataset.lmap; settings.set('vsMap', lobby.map);
  lobbyShare(); renderLobby();
});
lobbyEl.start.addEventListener('click', () => {
  audio.unlock();
  if (!net.host || lobbyPeople().some((p) => !p.ready) || undead.active) { audio.play('deny'); return; }
  audio.play('click');
  const m = lobbyMap();
  net.lobbySend({ go: 1, m });
  startVs(m);
});
const VS_TAGS = {
  cemetery: ['Open field', 'Thick fog', 'Dead trees', 'Dry grass burns'],
  highway: ['Gas pumps blow up', 'A roof to hold', 'Store and diner', 'Dry grass burns'],
  hospital_vs: ['Indoor fighting', 'Long corridor', 'Helipad', 'Oxygen tanks blow up'],
};
function renderVsMaps() {
  const last = vsMapId();
  document.getElementById('vs-map-list').innerHTML = MAPS.filter((m) => m.vs).map((m) => `<button class="map-card" data-vsmap="${m.id}">
    <div class="art">${MAP_ART[m.id] || ''}</div><div class="txt"><b>${m.name}${m.id === last ? ' <span class="cur">last played</span>' : ''}</b><p>${m.desc}</p>
    <div class="tags">${(VS_TAGS[m.id] || []).map((t) => `<span>${t}</span>`).join('')}</div></div></button>`).join('');
}
document.getElementById('vs-map-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-vsmap]');
  if (!b) return;
  audio.unlock();
  if (net.guest) { audio.play('deny'); hud.toast('Only the host can start VS Undead in this room'); return; }
  audio.play('click');
  startVs(b.dataset.vsmap);
});

// ------------------------------------------------------------------ menu / pointer lock
const menu = document.getElementById('menu');
const lockWarn = document.getElementById('lockwarn');
let playing = false;
let freeMouse = false; // fallback when pointer lock is unavailable (e.g. sandboxed iframe)

let toolboxOpen = false;       // toolbox or spawn menu open (the mouse is free)
// Title screen (cinematic camera on the corpse scene) until you press Play; after that Esc opens
// the pause menu, which has a Main menu button back to the title screen.
let titleMode = true;
const playLabel = document.querySelector('#play span');
function setMenuMode(mode) {
  menu.classList.toggle('title', mode === 'title');
  menu.classList.toggle('zm', mode === 'title' && zmMenu);
  if (mode === 'title' && zmMenu) { lobby.live = false; camp.relight(); renderLobby(); }
  menu.classList.toggle('pause', mode === 'pause');
  document.body.classList.toggle('title', mode === 'title');
  playLabel.textContent = mode === 'title' ? 'Play' : 'Resume';
}
function setPlaying(p) {
  playing = p;
  input.enabled = p;
  menu.classList.toggle('hidden', p);
  if (p) {
    if (titleMode) { titleMode = false; title.setActive(false); map.setTitleMode(false); setMenuMode("pause"); vitals.reset(); }
    closePanel();
  } else { chat.close(); input.clear(); toolbox.close(); spawnMenu.close(); floorPicker.close(); }
  touch.setPlaying(p);
}
function showTitle() {
  vehicles.exit(true);
  leaveUndead();
  titleMode = true;
  vitals.reset();
  if (document.pointerLockElement) document.exitPointerLock();
  setPlaying(false);
  title.ensure();
  title.setActive(true);
  map.setTitleMode(true);
  setMenuMode('title');
  closePanel();
}
// side panels: Settings, Controls, What's new
const panel = document.getElementById('m-panel');
const PANEL_TITLES = { vsmaps: 'Pick a map', maps: 'Maps', saves: 'Saves', mp: 'Multiplayer', settings: 'Settings', keys: 'Controls', news: "What's new" };
// map picker: a card per map (picture, name, what's there); picking one loads it and starts playing
const MAP_ART = {
  blank: '<svg viewBox="0 0 160 90"><rect width="160" height="90" fill="#8d949b"/><path d="M0 50h160v40H0z" fill="#6f767d"/><g stroke="#5f666d" stroke-width="1"><path d="M0 58h160M0 68h160M0 80h160M20 50L-10 90M50 50l-15 40M80 50v40M110 50l15 40M140 50l30 40"/></g><g fill="none" stroke="#5fe08a" stroke-width="2" stroke-dasharray="4 3"><rect x="62" y="30" width="26" height="24"/></g><rect x="92" y="38" width="16" height="16" fill="#c9493f"/><rect x="48" y="42" width="12" height="12" fill="#3f74c9"/><path d="M110 54l20-14v14z" fill="#e0b83a"/></svg>',
  range: '<svg viewBox="0 0 160 90"><rect width="160" height="90" fill="#8d949b"/><path d="M0 52h160v38H0z" fill="#6f767d"/><g stroke="#5f666d" stroke-width="1"><path d="M0 60h160M0 70h160M0 82h160M20 52L-10 90M50 52l-15 38M80 52v38M110 52l15 38M140 52l30 38"/></g><rect x="22" y="40" width="22" height="16" fill="#c9ccd0"/><rect x="104" y="34" width="34" height="22" fill="#b8bcc1"/><path d="M60 56h14v-5h12v-5h12v10" fill="#d6d9dc"/><circle cx="78" cy="38" r="4" fill="#7f8286"/><rect x="74" y="42" width="8" height="12" rx="2" fill="#7f8286"/></svg>',
  tower: '<svg viewBox="0 0 160 90"><defs><linearGradient id="mt-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fb7c9"/><stop offset="1" stop-color="#d4dde3"/></linearGradient></defs><rect width="160" height="90" fill="url(#mt-sky)"/><g fill="#8a96a1"><rect x="4" y="44" width="18" height="40"/><rect x="24" y="52" width="14" height="32"/><rect x="118" y="40" width="16" height="44"/><rect x="136" y="50" width="20" height="34"/></g><rect x="56" y="8" width="44" height="76" fill="#3e5566"/><g fill="#7fa3bb" opacity=".8">' + Array.from({ length: 18 }, (_, i) => `<rect x="59" y="${11 + i * 4}" width="38" height="2.4"/>`).join('') + '</g><rect x="76" y="2" width="2" height="7" fill="#5a6670"/><circle cx="77" cy="2" r="1.4" fill="#e0414f"/><rect x="40" y="62" width="14" height="22" fill="#9aa4ad"/><rect x="102" y="58" width="14" height="26" fill="#9aa4ad"/><rect y="84" width="160" height="6" fill="#4b5157"/></svg>',
};
// the VS Undead maps (the map cards in the VS Undead menu)
const HOSPITAL_ART = (night) => `<svg viewBox="0 0 160 90"><rect width="160" height="90" fill="${night ? '#0d121a' : '#a9c0d2'}"/><rect y="62" width="160" height="28" fill="${night ? '#24282c' : '#4a4e52'}"/><g stroke="${night ? '#6a6e66' : '#d8d4c8'}" stroke-width="1"><path d="M10 80v8M24 80v8M38 80v8M52 80v8"/></g><rect x="14" y="30" width="104" height="32" fill="${night ? '#9da19c' : '#e4e2da'}"/><rect x="14" y="58" width="104" height="4" fill="#3e7f8a"/><rect x="12" y="28" width="108" height="3" fill="#55585c"/><g fill="${night ? '#d8f6e6' : '#23323c'}" opacity="${night ? '.75' : '.9'}"><rect x="20" y="40" width="20" height="10"/><rect x="88" y="40" width="22" height="10"/></g><rect x="58" y="44" width="16" height="18" fill="#1d2024"/><rect x="48" y="38" width="36" height="3" fill="#f2f2ee"/><rect x="48" y="16" width="36" height="10" fill="#f4f6f5"/><rect x="50" y="17.5" width="7" height="7" fill="#c4231c"/><path d="M53.5 18.5v5M51 21h5" stroke="#fff" stroke-width="1.6"/><text x="71" y="24" font-family="sans-serif" font-size="5.5" font-weight="bold" fill="#1d3b5c" text-anchor="middle">MERCY</text><ellipse cx="138" cy="76" rx="16" ry="5" fill="#3d4044"/><text x="138" y="78.5" font-family="sans-serif" font-size="7" font-weight="bold" fill="#e8e4d8" text-anchor="middle">H</text><rect x="36" y="64" width="22" height="9" rx="1" fill="#f1efe8"/><rect x="36" y="67" width="22" height="2" fill="#c4231c"/></svg>`;
MAP_ART.hospital = HOSPITAL_ART(false);
MAP_ART.hospital_vs = HOSPITAL_ART(true);
MAP_ART.cemetery = '<svg viewBox="0 0 160 90"><defs><linearGradient id="mc-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1420"/><stop offset=".7" stop-color="#2a3442"/><stop offset="1" stop-color="#4a5260"/></linearGradient><linearGradient id="mc-fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5c6674" stop-opacity="0"/><stop offset="1" stop-color="#6c7480" stop-opacity=".85"/></linearGradient></defs><rect width="160" height="90" fill="url(#mc-sky)"/><circle cx="122" cy="20" r="8" fill="#d9dfe6" opacity=".85"/><g fill="none" stroke="#151a20" stroke-width="2" stroke-linecap="round"><path d="M30 70V38M30 50l-9-10M30 46l8-12M38 34l4-6M21 40l-4-5"/><path d="M118 72V44M118 54l10-9M118 50l-7-10M128 45l3-6"/><path d="M76 66V50M76 56l-5-6M76 54l5-5" stroke-width="1.4"/></g><rect y="58" width="160" height="32" fill="#2c3024"/><g stroke="#6e6440" stroke-width="1.2">' + Array.from({ length: 40 }, (_, i) => `<path d="M${(i * 37) % 160} ${64 + (i * 13) % 24}l${i % 2 ? 2 : -2} -5"/>`).join('') + '</g><g stroke="#1c1f22" stroke-width="1.4"><path d="M0 60h50M6 56v8M18 56v8M30 56v8M42 56v8"/></g><rect y="44" width="160" height="34" fill="url(#mc-fog)"/><g fill="#6f9a5a"><circle cx="64" cy="64" r="2.2"/><circle cx="96" cy="66" r="2"/></g><g stroke="#6f9a5a" stroke-width="2" stroke-linecap="round"><path d="M64 66v8M62 68l-3 3M66 68l3 3M96 68v7M94 70l-3 2M98 70l3 2"/></g></svg>';
MAP_ART.highway = '<svg viewBox="0 0 160 90"><defs><linearGradient id="mh-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1019"/><stop offset="1" stop-color="#24303e"/></linearGradient><radialGradient id="mh-glow" cx=".5" cy="0" r=".8"><stop offset="0" stop-color="#fff4dc" stop-opacity=".55"/><stop offset="1" stop-color="#fff4dc" stop-opacity="0"/></radialGradient></defs><rect width="160" height="90" fill="url(#mh-sky)"/><g fill="#e8eef4" opacity=".7"><circle cx="20" cy="10" r=".7"/><circle cx="60" cy="6" r=".6"/><circle cx="140" cy="14" r=".7"/><circle cx="100" cy="9" r=".5"/></g><rect y="62" width="160" height="28" fill="#2b2c2e"/><path d="M0 76h160" stroke="#c99f2e" stroke-width="1.2"/><g stroke="#cfcbbe" stroke-width="1"><path d="M8 84h14M40 84h14M72 84h14M104 84h14M136 84h14"/></g><rect x="6" y="40" width="42" height="22" fill="#a89e88"/><rect x="6" y="40" width="42" height="4" fill="#b3261c"/><rect x="12" y="49" width="12" height="9" fill="#d8f2e0" opacity=".75"/><rect x="28" y="50" width="6" height="12" fill="#2b2d31"/><path d="M50 62V44h1v18M52 44l6 -4" stroke="#6a6a6a" fill="none"/><rect x="56" y="30" width="56" height="6" fill="#e8e6e0"/><rect x="56" y="34" width="56" height="2" fill="#b3261c"/><rect x="56" y="36" width="56" height="26" fill="url(#mh-glow)"/><g fill="#e8e6e0"><rect x="62" y="36" width="2.4" height="26"/><rect x="104" y="36" width="2.4" height="26"/></g><g><rect x="72" y="50" width="5" height="10" fill="#f2f2ee"/><rect x="72" y="50" width="5" height="2.4" fill="#b3261c"/><rect x="90" y="50" width="5" height="10" fill="#f2f2ee"/><rect x="90" y="50" width="5" height="2.4" fill="#b3261c"/></g><rect x="118" y="44" width="38" height="18" rx="2" fill="#b9bcb8"/><rect x="118" y="54" width="38" height="2" fill="#9b2a2a"/><g fill="#ffe6c0" opacity=".7"><rect x="121" y="47" width="7" height="5"/><rect x="131" y="47" width="7" height="5"/><rect x="141" y="47" width="7" height="5"/></g><rect x="124" y="34" width="26" height="8" fill="#220a12"/><text x="137" y="40.5" font-family="sans-serif" font-size="6.5" font-weight="bold" fill="#ff3c6e" text-anchor="middle">DINER</text><path d="M2 76l10-2 2 2-2 2z" fill="#5a6e7c"/><rect x="20" y="66" width="20" height="6" rx="1.5" fill="#1c1a19"/><circle cx="114" cy="57" r="2.5" fill="#b02a20"/><rect x="111.5" y="57" width="5" height="5" fill="#b02a20"/></svg>';
function renderMaps() {
  const cur = map.def?.id;
  document.getElementById('map-list').innerHTML = MAPS.filter((m) => !m.hidden).map((m) => `<button class="map-card${m.id === cur ? ' on' : ''}" data-map="${m.id}">
    <div class="art">${MAP_ART[m.id] || ''}</div><div class="txt"><b>${m.name}${m.id === cur ? ' <span class="cur">current</span>' : ''}</b><p>${m.desc}</p></div></button>`).join('');
}
document.getElementById('map-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-map]');
  if (!b) return;
  audio.unlock();
  if (net.guest) { audio.play('deny'); hud.toast('Only the host can change the map in this room'); return; }
  audio.play('click');
  const go = () => {
    if (undead.active) leaveUndead();
    if (b.dataset.map !== map.def?.id) { loadMap(b.dataset.map); hud.toast(`Loaded ${MAP_BY_ID[b.dataset.map].name}`); }
    renderMaps();
  };
  closePanel();
  document.getElementById('play').click();
  if (undead.active) loading.run({ sub: `Off to ${MAP_BY_ID[b.dataset.map].name}` }, go, ['Burying the dead', 'Preparing the shaders', 'Almost there']);
  else go();
});
let panelName = null;
function openPanel(name) {
  if (panelName === name) { closePanel(); return; }
  panelName = name;
  if (name === 'maps') renderMaps();
  if (name === 'vsmaps') renderVsMaps();
  if (name === 'mp') renderMp();
  if (name === 'saves') saves.render();
  panel.classList.remove('hidden');
  document.getElementById('m-panel-title').textContent = PANEL_TITLES[name];
  for (const t of panel.querySelectorAll('.tab')) t.classList.toggle('hidden', t.id !== `tab-${name}`);
  for (const b of menu.querySelectorAll('.m-btn[data-panel]')) b.classList.toggle('on', b.dataset.panel === name);
  panel.querySelector('.m-panel-body').scrollTop = 0;
}
function closePanel() {
  panelName = null;
  panel.classList.add('hidden');
  for (const b of menu.querySelectorAll('.m-btn[data-panel]')) b.classList.remove('on');
}
for (const b of menu.querySelectorAll('.m-btn[data-panel]')) b.addEventListener('click', () => { audio.unlock(); audio.play('click'); openPanel(b.dataset.panel); });
document.getElementById('m-panel-close').addEventListener('click', () => closePanel());
document.getElementById('to-title').addEventListener('click', () => {
  audio.play('click');
  if (undead.active && !net.guest) loading.run({ sub: 'Back to the sandbox' }, () => showTitle(), ['Burying the dead', 'Preparing the shaders', 'Almost there']);
  else showTitle();
});
setMenuMode('title');

// ---- saves: scenes kept in this browser (menu, Saves) ----
let thumbWanted = null;     // a picture of the next frame, for a save
const saves = new Saves({
  audio, hud,
  mapName: (id) => MAP_BY_ID[id]?.name || id,
  canSave: () => (titleMode ? 'Start playing first: then save from the pause menu (Esc).' : undead.active ? 'VS Undead games can\'t be saved.' : ''),
  canLoad: () => (net.guest ? 'Only the host can load a scene in a room.' : undead.active ? 'Leave VS Undead first (Main menu).' : ''),
  capture: () => captureScene(),
  apply: (data) => applyScene(data),
  thumb: (cb) => { thumbWanted = cb; },
});
/** Everything a save keeps: the map, the bodies (pose, wounds, health), the vehicles and you. */
function captureScene() {
  const glass = map.glass ? map.glass.panes.filter((p) => p.broken).map((p) => p.i) : [];
  return {
    v: 1, map: map.def?.id, ts: timeIndex,
    player: { p: [player.pos.x, player.pos.y, player.pos.z], yaw: player.yaw, pitch: player.pitch },
    rags: ragdolls.list.filter((r) => !r.hidden && !r.removed).map((r) => net.ragdollRecord(r, true)),
    vehicles: vehicles.list.map((v) => vehicles.record(v)),
    glass,
  };
}
function applyScene(d) {
  if (!MAP_BY_ID[d.map]) return;
  vehicles.exit(true);
  loadMap(d.map);                       // a clean map (and its default ragdoll, removed next)
  ragdolls.clear(ragdolls.keep);
  for (const rec of d.rags || []) {
    const r = net.buildRagdoll(rec, false);
    // anyone who wasn't standing starts on the ground and works out what to do from there
    if (rec.hs?.x?.s && rec.hs.x.s !== 'stand') r.brain.fall?.();
  }
  for (const v of d.vehicles || []) vehicles.spawn(v.k, new THREE.Vector3(...v.p), v.y, { color: v.c });
  const glass = map.glass;
  if (glass && d.glass?.length) { const a = glass.audio; glass.audio = null; for (const i of d.glass) { const p = glass.panes[i]; if (p) glass.breakPane(p, null, 0.5); } glass.audio = a; }
  if (d.player) { player.spawnAt(d.player.p, d.player.yaw); player.pitch = player.targetPitch = d.player.pitch || 0; }
  if (!net.active && TIME_STEPS[d.ts] !== undefined) { timeIndex = d.ts; hud.setTimeScale(world.timeScale); }
  net.resync();
  closePanel();
  document.getElementById('play').click();
}
// "Last session": saved when the page is closed or hidden
function autoSave() { if (!titleMode && !net.guest && !undead.active && (ragdolls.list.some((r) => !r.hidden) || vehicles.list.length)) saves.save('auto', '', { auto: true, quiet: true }); }
addEventListener('pagehide', autoSave);
document.addEventListener('visibilitychange', () => { if (document.hidden) autoSave(); });

// ---- multiplayer: host a room or join one with its code ----
const mpEl = {
  name: document.getElementById('mp-name'), code: document.getElementById('mp-code'), off: document.getElementById('mp-off'), on: document.getElementById('mp-on'),
  room: document.getElementById('mp-room-code'), list: document.getElementById('mp-players'), status: document.getElementById('mp-status'),
  host: document.getElementById('mp-host'), join: document.getElementById('mp-join'), leave: document.getElementById('mp-leave'), copy: document.getElementById('mp-copy'),
  hud: document.getElementById('mp-hud'),
};
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
mpEl.name.value = settings.get('mpName') || '';
const mpName = () => mpEl.name.value.trim().slice(0, 16) || 'Player';
function renderMp() {
  const on = net.active && !net.joining;
  mpEl.off.classList.toggle('hidden', net.active);
  mpEl.on.classList.toggle('hidden', !on);
  mpEl.host.disabled = mpEl.join.disabled = !!net.status && /…$/.test(net.status);
  mpEl.status.textContent = net.status;
  mpEl.status.classList.toggle('hidden', !net.status);
  if (on) {
    mpEl.room.textContent = net.code || '';
    const me = { ...net.me, me: true };
    const all = [me, ...net.players.values()].sort((a, b) => a.id - b.id);
    mpEl.list.innerHTML = all.map((p) => `<li><i style="background:${esc(p.color)}"></i>${esc(p.name)}${p.id === 1 ? ' <em>host</em>' : ''}${p.me ? ' <em>you</em>' : ''}</li>`).join('');
  }
  mpEl.name.disabled = net.active;
  document.getElementById('chat').classList.toggle('hidden', !on);
  if (!net.active) { chat.close(); chat.clear(); }
  // the little indicator in the corner while in a room
  mpEl.hud.classList.toggle('hidden', !on);
  if (on) mpEl.hud.textContent = `Room ${net.code} · ${net.playerCount} player${net.playerCount > 1 ? 's' : ''}${net.guest ? ` · ${net.ping.toFixed(0)} ms` : ''}`;
}
net.onChange = () => { renderMp(); if (!net.active) lobby.ready.clear(); renderLobby(); lobbyShare(); };
setInterval(() => { if (net.guest) renderMp(); }, 2000);   // the ping
mpEl.name.addEventListener('change', () => settings.set('mpName', mpEl.name.value.trim().slice(0, 16)));
mpEl.host.addEventListener('click', () => { audio.unlock(); audio.play('click'); net.hostRoom(mpName()); });
const doJoin = () => { audio.unlock(); audio.play('click'); net.joinRoom(mpEl.code.value, mpName()); };
mpEl.join.addEventListener('click', doJoin);
mpEl.code.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') doJoin(); });
mpEl.name.addEventListener('keydown', (e) => e.stopPropagation());
mpEl.code.addEventListener('input', () => { const p = mpEl.code.selectionStart; mpEl.code.value = mpEl.code.value.toUpperCase(); mpEl.code.setSelectionRange(p, p); });
mpEl.leave.addEventListener('click', () => { audio.play('click'); net.leave(); });
// touch screens: tap the room indicator to chat
mpEl.hud.addEventListener('click', () => { if (touch.active && playing && net.active) chat.open(); });
mpEl.copy.addEventListener('click', () => {
  audio.play('click');
  navigator.clipboard?.writeText(net.code || '').then(() => { mpEl.copy.textContent = 'Copied'; setTimeout(() => { mpEl.copy.textContent = 'Copy'; }, 1500); }).catch(() => {});
});
// a link with ?join=CODE fills the code in
{ const j = new URLSearchParams(location.search).get('join'); if (j) mpEl.code.value = j.toUpperCase(); }
addEventListener('beforeunload', () => { if (net.active) net.leave(); });

// ---- touch controls (phones and tablets, played sideways) ----
/** X-ray button on touch screens: off -> 3D -> flat -> off. */
// X (or the touch X-ray button) cycles: open (in the last used view) -> the other view -> closed.
let xraySwitched = false;
function cycleXray() {
  if (!hud.xrayOpen) { xraySwitched = false; hud.toggleXray(); }
  else if (!xraySwitched) { xraySwitched = true; settings.set('xrayMode', settings.get('xrayMode') === 'flat' ? 'dynamic' : 'flat'); }
  else hud.toggleXray();
}
const touch = new TouchControls({
  input, toolbox, mouseSensitivity: CONFIG.player.mouseSensitivity, isAiming: () => player.aiming,
  onPause: () => setPlaying(false), onXray: cycleXray, onSpawn: () => { toolbox.close(); spawnMenu.toggle(); }, onToolbox: () => { spawnMenu.close(); toolbox.toggle(); },
  onEditDone: () => menu.classList.remove('hidden'),
});
sniper.isTouch = () => touch.active;
// Auto: start from the device check, then follow the input actually used (a finger on the
// screen turns touch controls on; keys or a real mouse turn them off).
let autoTouch = IS_TOUCH;
// earlier versions could switch touch controls on for computers by mistake: undo that once
if (!settings.get('touchFixed1')) { if (!IS_TOUCH && settings.get('touchControls') === 'on') settings.set('touchControls', 'auto'); settings.set('touchFixed1', true); }
const touchWanted = () => settings.get('touchControls') === 'on' || (settings.get('touchControls') === 'auto' && autoTouch);
function setAutoTouch(v) {
  if (autoTouch === v || settings.get('touchControls') !== 'auto' || touch.editing) return;
  autoTouch = v;
  // switching controls mid-game: pause, so Play starts the right way (mouse lock or touch)
  if (playing) { if (document.pointerLockElement) document.exitPointerLock(); setPlaying(false); }
  applyTouchMode();
}
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setAutoTouch(true); else if (e.pointerType === 'mouse') setAutoTouch(false); }, true);
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) setAutoTouch(false); }, true);
addEventListener('keydown', (e) => { if (!e.repeat && e.key !== 'Unidentified') setAutoTouch(false); }, true);
function applyTouchMode() {
  touch.setActive(touchWanted());
  document.getElementById('play-note').textContent = !touch.active
    ? (IS_MAC || IS_SAFARI
      ? 'The mouse is locked to the game while you play, so it can\'t slide onto another screen. Press Esc to get it back.'
      : "The game plays in fullscreen so keys like Ctrl+W can't close it by accident. Hold Esc to leave fullscreen.")
    : IS_IOS && !IS_STANDALONE
      ? 'Play with your phone sideways. For true full screen on iPhone, tap Share, then Add to Home Screen, and play from the icon.'
      : 'Play with your phone sideways. The game goes full screen when you tap Play. The pause button is at the top left.';
}
applyTouchMode();
document.getElementById('hotbar').addEventListener('click', (e) => {
  const s = e.target.closest('.slot');
  if (s && playing && !toolboxOpen) toolbox.select(Number(s.dataset.i));
});
document.getElementById('tb-close').addEventListener('click', () => toolbox.close());
document.getElementById('touch-edit').addEventListener('click', () => {
  audio.unlock();
  if (!touch.active) settings.set('touchControls', 'on');
  menu.classList.add('hidden');
  touch.startEdit();
});

// Mouse lock. It has to be requested straight from the click (no waiting first: Safari and some
// Chrome versions refuse it once the click's "user gesture" has been used up by going full screen).
// If the browser refuses, the menu stays up and the next click tries again; only a page inside a
// frame that can never lock the mouse falls back to playing with a free cursor.
const IN_FRAME = (() => { try { return window.top !== window; } catch { return true; } })();
let lockedAt = 0;
let lockFails = 0;
function lockPointer() {
  freeMouse = false;
  try {
    const req = canvas.requestPointerLock();
    if (req && req.catch) req.catch((e) => onLockFailed(e));
  } catch (e) { onLockFailed(e); }
}
function onLockFailed(err) {
  if (err) console.warn('[pointer lock]', err?.name, err?.message);
  if (touch.active || document.pointerLockElement === canvas) return;
  lockFails++;
  if (IN_FRAME && lockFails >= 2) {
    // embedded page that can't lock the mouse: play with a free cursor
    freeMouse = true;
    lockWarn.textContent = "This page can't lock the mouse. Open the game in its own browser tab to look around properly.";
    lockWarn.classList.remove('hidden');
    setPlaying(true);
    return;
  }
  lockWarn.textContent = `The browser didn't lock the mouse that time${err?.name ? ` (${err.name})` : ''}. Click Play again, inside the game window.`;
  lockWarn.classList.remove('hidden');
  setPlaying(false);
}

// The toolbox frees the mouse so cards can be clicked; closing it re-locks.
function onToolboxChange(open) {
  toolboxOpen = open;
  if (open) { input.clear(); if (document.pointerLockElement) document.exitPointerLock(); }
  else {
    input.clear();
    if (playing && !freeMouse && !document.pointerLockElement) {
      // Re-lock straight away (Tab/click count as a user gesture). If the browser refuses, fall
      // back to the pause menu so one click on Play resumes.
      // (skipped if another overlay opened in the meantime, e.g. Tab -> B)
      Promise.resolve().then(() => { if (!toolboxOpen && playing) return canvas.requestPointerLock(); }).catch(() => setPlaying(false));
    }
  }
}
addEventListener('keydown', (e) => {
  if (!playing || e.repeat || chat.isOpen) return;
  if ((e.code === 'KeyT' || e.code === 'Enter' || e.code === 'NumpadEnter') && net.active && !toolboxOpen) { e.preventDefault(); chat.open(); return; }
  if (e.code === 'KeyI' && !inventory.isOpen && !toolbox.isOpen && !spawnMenu.isOpen && !undead.shopOpen && !undead.boss?.cine) { e.preventDefault(); inventory.open(); return; }
  if (inventory.isOpen) return;
  if (e.code === 'Tab') { e.preventDefault(); if (spawnMenu.isOpen) spawnMenu.close(); toolbox.toggle(); }
  if (e.code === 'KeyB') { if (undead.active) { if (!spawnMenu.isOpen) { audio.play('deny'); hud.toast('No spawn menu in VS Undead'); } return; } if (toolbox.isOpen) toolbox.close(); spawnMenu.toggle(); }
});

// ---- settings ----
const GFX_NOTES = {
  minimum: 'Pure performance and nothing else: the lowest resolution, no shadows or reflections, the fewest blood drops and simple ragdoll shapes up close. Use it when every other preset still stutters.',
  verylow: 'For slow computers and older phones: half resolution, no shadows, far fewer blood drops and simpler materials. Looks rougher but runs the fastest.',
  low: 'No shadows, lower resolution and fewer blood drops. Runs on almost anything.',
  medium: 'Sharp sun shadows and full resolution.',
  high: 'Adds soft shadows, ambient occlusion (darkening where objects meet), glow on bright lights, and dirt and wear on models.',
  ultra: 'Everything in High, plus reflections on the floor, fine surface detail on models and stronger reflections.',
};
const GFX_GPU = {
  minimum: ['Anything that runs WebGL 2', 'Anything that runs WebGL 2'],
  verylow: ['Any graphics chip that runs WebGL 2', 'Intel HD 4000 or better'],
  low: ['Any graphics chip from the last 10 years (Intel HD 4000, Chromebooks)', 'Intel UHD 620 or better'],
  medium: ['Intel UHD 620 / AMD Radeon Vega 8', 'Intel Iris Xe / NVIDIA GTX 1050'],
  high: ['NVIDIA GTX 1050 Ti / AMD RX 570', 'NVIDIA GTX 1660 / AMD RX 5600 XT'],
  ultra: ['NVIDIA GTX 1660 Super / AMD RX 5600 XT', 'NVIDIA RTX 3060 / AMD RX 6700 XT or better'],
};
function syncSettingsUI() {
  for (const seg of menu.querySelectorAll('.seg[data-setting]')) {
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === settings.get(seg.dataset.setting));
  }
  for (const cb of menu.querySelectorAll('input[type=checkbox][data-setting]')) cb.checked = !!settings.get(cb.dataset.setting);
  for (const rg of menu.querySelectorAll('input[type=range][data-setting]')) {
    rg.value = settings.get(rg.dataset.setting);
    const out = rg.parentElement.querySelector('output');
    if (out) out.textContent = `${Number(rg.value).toFixed(2).replace(/0$/, '')}${rg.dataset.unit ?? '×'}`;
  }
  const hasCustom = !!settings.get('touchCustom');
  menu.querySelector('[data-setting="touchLayout"] [data-v="custom"]').classList.toggle('hidden', !hasCustom);
  const lvl = settings.get('graphics');
  document.getElementById('gfx-note').textContent = GFX_NOTES[lvl];
  document.getElementById('gfx-gpu').innerHTML = `<div><span>Minimum GPU</span><b>${GFX_GPU[lvl][0]}</b></div><div><span>Recommended GPU</span><b>${GFX_GPU[lvl][1]}</b></div>`;
  // what the hardware check found
  for (const b of menu.querySelectorAll('.seg[data-setting="graphics"] button')) b.classList.toggle('rec', b.dataset.v === hw.level);
  document.getElementById('gfx-rec').innerHTML = `<div><span>This device</span><b>${hwLine.replace(/[<>&]/g, '')}</b></div>
    <div class="rec-row"><span>Recommended: <b>${LEVEL_NAMES[hw.level]}</b>${hw.notes.length ? ` (${hw.notes.join(', ')})` : ''}</span>${lvl !== hw.level ? '<button id="gfx-use-rec">Use recommended</button>' : '<em>In use</em>'}</div>`;
  document.getElementById('gfx-use-rec')?.addEventListener('click', () => { settings.set('graphics', hw.level); settings.set('graphicsChosen', false); });
}
for (const seg of menu.querySelectorAll('.seg[data-setting]')) {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (seg.dataset.setting.startsWith('sky')) {
      if (net.guest) { audio.play('deny'); hud.toast('Only the host can change the time and weather in this room'); return; }
      if (undead.active) { audio.play('deny'); hud.toast('VS Undead has its own night and weather'); return; }
    }
    if (seg.dataset.setting === 'graphics') settings.set('graphicsChosen', true);
    settings.set(seg.dataset.setting, b.dataset.v); audio.unlock(); audio.play('click');
  });
}
for (const cb of menu.querySelectorAll('input[type=checkbox][data-setting]')) cb.addEventListener('change', () => settings.set(cb.dataset.setting, cb.checked));
for (const rg of menu.querySelectorAll('input[type=range][data-setting]')) rg.addEventListener('input', () => settings.set(rg.dataset.setting, Number(rg.value)));
settings.onChange((k, v) => {
  syncSettingsUI();
if (autoGraphics) setTimeout(() => hud.toast(`Graphics set to ${LEVEL_NAMES[hw.level]} for this device (change it in Settings)`), 1200);
  if (k === 'skyTime' || k === 'skyWeather') applySky(k === 'skyTime' ? 4 : 6);
  if (k === 'graphics') { graphics.apply(v); grab.setQuality(v); gravGun.setQuality?.(v); toolbox.setQuality(v); resize(); }
  if (k === 'touchControls') applyTouchMode();
});
syncSettingsUI();

// Fullscreen + Keyboard Lock (Chrome/Edge): lets the game receive Ctrl, Ctrl+W, Esc etc.
// instead of the browser acting on them. Silently skipped where unsupported (Firefox, iframes).
async function enterFullscreenWithKeyLock() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (navigator.keyboard?.lock) { await navigator.keyboard.lock(); input.keyboardLocked = true; }
  } catch { /* not allowed here */ }
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) { input.keyboardLocked = false; navigator.keyboard?.unlock?.(); }
});

/** Phones: full screen (where the browser allows it) and lock the screen sideways. */
async function enterMobileFullscreen() {
  try {
    if (!document.fullscreenElement) await (document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }) || document.documentElement.webkitRequestFullscreen?.());
  } catch { /* iPhone Safari: no fullscreen API (Add to Home Screen instead) */ }
  try { await screen.orientation?.lock?.('landscape'); } catch { /* not supported / not fullscreen */ }
}

document.getElementById('play').addEventListener('click', async () => {
  audio.unlock();
  if (touch.active) {
    freeMouse = true;
    setPlaying(true);
    enterMobileFullscreen();
    return;
  }
  // Both start inside the click. Safari drops the mouse lock when it switches to full screen,
  // so it plays in the window (Cmd+W can't be blocked on a Mac anyway).
  lockPointer();
  if (!IS_SAFARI && !IS_MAC) enterFullscreenWithKeyLock();
});
// Clicking the game while it's paused because the lock was lost locks it again.
canvas.addEventListener('mousedown', () => { if (!touch.active && playing && !freeMouse && document.pointerLockElement !== canvas) lockPointer(); });
document.addEventListener('pointerlockchange', () => {
  if (touch.active) return;
  if (document.pointerLockElement === canvas) { lockFails = 0; lockedAt = performance.now(); lockWarn.classList.add('hidden'); setPlaying(true); if (toolboxOpen) { toolbox.close(); spawnMenu.close(); floorPicker.close(); } }
  else if (!freeMouse && !toolboxOpen) {
    setPlaying(false);
    // lost straight away (not by Esc): the browser or the OS took it back, e.g. while switching
    // to full screen. One more click on Play locks it for good.
    if (performance.now() - lockedAt < 1500) {
      lockWarn.textContent = 'The mouse lock was released by the browser. Click Play once more to lock it.';
      lockWarn.classList.remove('hidden');
    }
  }
});
document.addEventListener('pointerlockerror', () => onLockFailed());
addEventListener('keydown', (e) => {
  if (!playing) return;
  // With the keyboard locked the browser no longer handles Esc for us.
  if (e.code === 'Escape') {
    if (toolboxOpen) { toolbox.close(); spawnMenu.close(); floorPicker.close(); return; }
    if (document.pointerLockElement) document.exitPointerLock();
    else setPlaying(false);
  }
  if (e.ctrlKey || e.metaKey) e.preventDefault();
});
// Safety net: browsers won't let a page block Ctrl+W, but they will ask before closing it.
addEventListener('beforeunload', (e) => { if (playing) { e.preventDefault(); e.returnValue = ''; } });

// ------------------------------------------------------------------ resize
function resize() {
  const w = innerWidth, h = innerHeight;
  graphics.resize();
  camera.aspect = w / h; camera.updateProjectionMatrix();
  for (const t of tools) t.resize(w / h);
}
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ interaction
const centerRay = new THREE.Raycaster();
const screenCentre = new THREE.Vector2(0, 0);
let debugOn = false;
const debug = { timeScale: 1 }; // set to 0 from the console to freeze the simulation
let target = null;
let fps = 60;
let lastFocused = null;
let lookedRagdoll = null;
// what the ragdolls know about you: where you are, whether a weapon is out and what it points at
const playerInfo = { isPlayer: true, pos: new THREE.Vector3(), armed: false, melee: false, aimedAt: null };
function updatePlayerInfo() {
  // hosting: zombies go after the friends too (and you, while you play)
  playerInfo.name = net.active ? net.me.name : null;
  ragdolls.players = net.host ? [...(titleMode || !playing ? [] : [playerInfo]), ...net.friendInfos()] : null;
  if (titleMode || !playing) { ragdolls.player = null; return; }
  const t = toolbox.active, out = t.raise > 0.6 && !vehicles.driving;
  playerInfo.pos.copy(player.pos);
  playerInfo.alive = !vitals.dead;
  playerInfo.armed = out && (t === pistol || t === shotgun || t === sniper || t === musket || t === machete || t === chainsaw || throwTools.includes(t) || t === minigun || t === bow || t instanceof AutoGun);
  playerInfo.melee = out && (t === machete || t === fists || t === chainsaw);
  playerInfo.aimedAt = lookedRagdoll;
  ragdolls.player = playerInfo;
}

// ---- time warp: world time scale (the player and weapons stay real-time) ----
const TIME_STEPS = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2, 3];
let timeIndex = TIME_STEPS.indexOf(1);
const world = { get timeScale() { return TIME_STEPS[timeIndex]; } };
let shownTimeScale = 1;
function setTimeIndex(i) {
  const ni = Math.max(0, Math.min(TIME_STEPS.length - 1, i));
  if (ni === timeIndex) { audio.play('deny'); return; }
  audio.play(ni < timeIndex ? 'timeSlow' : 'timeFast');
  timeIndex = ni;
  hud.setTimeScale(world.timeScale);
}

function updateInteraction(dt) {
  centerRay.setFromCamera(screenCentre, camera);
  centerRay.far = CONFIG.player.interactRange;
  // buttons and the map's own things (elevator, ladder); walls in front of them block the look
  let focused = null, label = '';
  if (!titleMode && !player.script) {
    const meshes = buttons.flatMap((b) => b.meshes);
    for (const it of map.interactables) if (it.enabled !== false) meshes.push(...it.meshes);
    const hit = centerRay.intersectObjects([...meshes, ...map.solidMeshes], false)[0];
    focused = hit ? hit.object.userData.button || hit.object.userData.interact || null : null;
    label = focused ? (typeof focused.prompt === 'function' ? focused.prompt() : focused.prompt) : '';
    if (!label) focused = null;
  }
  hud.setPrompt(focused ? `<b>E</b>${label}` : '');
  if (focused && input.wasPressed('KeyE')) focused.press();
  lastFocused = focused;
  for (const b of buttons) b.update(dt, b === focused);
  for (const it of map.interactables) it.update?.(dt, it === focused);

  centerRay.far = 60;
  // the title screen's corpse (hidden) never shows up in the X-ray or as a target
  let looked = ragdolls.pick(centerRay);
  if (looked?.hidden) looked = null;
  lookedRagdoll = looked;
  const live = ragdolls.list.filter((r) => !r.hidden);
  if (looked) target = looked;
  if (ballistics.lastTarget && !live.includes(ballistics.lastTarget)) ballistics.lastTarget = null;
  if (!looked && ballistics.lastTarget) target = ballistics.lastTarget;
  if (target && !live.includes(target)) target = live[0] || null;
  if (!target) target = live[0] || null;
}

// ---- FPS check: if the game runs too slowly while you play, step the graphics down ----
// (only while it's on the recommended preset; if you picked one yourself it just suggests it)
const fpsWatch = { t: 0, frames: 0, warm: 0, steps: 0, hinted: false };
settings.onChange((k) => { if (k === 'graphics') { fpsWatch.warm = 0; fpsWatch.t = 0; fpsWatch.frames = 0; } });
function watchFps(_dt, now) {
  // real time between frames (the game's dt is capped, which would hide a very slow frame rate)
  const dt = fpsWatch.last ? Math.min(1, (now - fpsWatch.last) / 1000) : 0;
  fpsWatch.last = now;
  if (!playing || document.hidden || debug.timeScale === 0) { fpsWatch.warm = 0; return; }
  fpsWatch.warm += dt;
  if (fpsWatch.warm < 4) { fpsWatch.t = 0; fpsWatch.frames = 0; return; }   // skip loading hitches
  fpsWatch.t += dt; fpsWatch.frames++;
  if (fpsWatch.t < 6) return;
  const avg = fpsWatch.frames / fpsWatch.t;
  fpsWatch.t = 0; fpsWatch.frames = 0;
  const lvl = settings.get('graphics'), order = ['minimum', 'verylow', 'low', 'medium', 'high', 'ultra'], i = order.indexOf(lvl);
  if (avg >= 40 || i <= 0) return;
  // never drops to Minimum by itself: that one is only picked by hand
  if (!settings.get('graphicsChosen') && fpsWatch.steps < 2 && i > 1) {
    fpsWatch.steps++;
    const next = order[i - 1];
    settings.set('graphics', next);
    savePerfCap(hw.gpu, next);
    hud.toast(`Running at ${avg.toFixed(0)} FPS: graphics lowered to ${LEVEL_NAMES[next]}`);
  } else if (!fpsWatch.hinted) {
    fpsWatch.hinted = true;
    hud.toast(`Running at ${avg.toFixed(0)} FPS. A lower graphics preset in Settings will be smoother.`);
  }
}

// ---- dynamic resolution: when the frame rate drops, draw fewer pixels (down to 60%) ----
// Steps down 10% at a time while below 48 FPS, and back up after a while above 57. If a step down
// didn't help (the game is held back by something other than drawing pixels, or the screen runs at
// 30 Hz), it goes back up and stops trying until the preset or the map changes.
const drs = { t: 0, frames: 0, warm: 0, good: 0, lastDownFps: 0, stuck: false, wait: 0 };
const resetDrs = () => { Object.assign(drs, { t: 0, frames: 0, warm: 0, good: 0, lastDownFps: 0, stuck: false, wait: 0 }); graphics.setResScale(1); };
settings.onChange((k, v) => { if (k === 'graphics' || (k === 'dynamicRes' && !v)) resetDrs(); });
function watchResolution(now) {
  const dt = drs.last ? Math.min(1, (now - drs.last) / 1000) : 0;
  drs.last = now;
  if (!settings.get('dynamicRes') || !playing || document.hidden || debug.timeScale === 0) { drs.warm = 0; return; }
  drs.warm += dt;
  if (drs.warm < 3) { drs.t = 0; drs.frames = 0; return; }
  drs.t += dt; drs.frames++;
  if (drs.t < 1.5) return;
  const fps = drs.frames / drs.t;
  drs.t = 0; drs.frames = 0;
  if (drs.wait > 0) { drs.wait--; return; }
  const s = graphics.resScale;
  if (fps < 48) {
    drs.good = 0;
    if (drs.stuck || s <= 0.61) return;
    // the game's own work (physics, ragdolls, draw calls) fills the frame: fewer pixels won't help
    if (cpuMs > 0.8 * 1000 / fps) return;
    if (drs.lastDownFps && fps < drs.lastDownFps * 1.04) { drs.stuck = true; graphics.setResScale(s + 0.1); drs.wait = 1; return; }
    drs.lastDownFps = fps;
    graphics.setResScale(s - 0.1);
    drs.wait = 1;               // let it settle for one window before judging the new size
  } else {
    drs.lastDownFps = 0;
    if (fps > 57 && s < 1 && ++drs.good >= 4) { drs.good = 0; graphics.setResScale(s + 0.1); drs.wait = 1; }
  }
}

// ------------------------------------------------------------------ loop
// V-sync on: one frame per screen refresh (requestAnimationFrame). Off: extra frames run between
// refreshes as soon as the last one is done (a message to ourselves is the fastest way to yield to
// the browser), so the game runs above the refresh rate and input and physics are sampled more
// often. The refresh frame still runs right before each paint, so the screen always shows the
// newest frame; if the browser falls behind on its refreshes the extra frames pause until it
// catches up, so they can never starve the page.
const loopChannel = new MessageChannel();
let rafPending = false, msgPending = false, lastRaf = performance.now(), rafGap = 1000 / 60;
loopChannel.port1.onmessage = () => { msgPending = false; frame(); };
function onRaf() {
  rafPending = false;
  const now = performance.now();
  rafGap += (Math.min(34, Math.max(4, now - lastRaf)) - rafGap) * 0.1;
  lastRaf = now;
  frame();
}
function scheduleFrame() {
  if (!rafPending) { rafPending = true; requestAnimationFrame(onRaf); }
  if (settings.get('vsync') === false && !document.hidden && !msgPending && performance.now() - lastRaf < rafGap * 1.5) {
    msgPending = true; loopChannel.port2.postMessage(0);
  }
}
// FPS: frames counted over half a second of real time (the game's dt is capped at 1/20 s, which
// kept the old counter from ever showing less than 20)
const fpsCount = { n: 0, t0: performance.now() };
let cpuMs = 0;              // time spent in frame() itself, smoothed (dynamic resolution reads it)
let drawCalls = 0;          // the whole frame's, counted by hand (see the end of frame())
renderer.info.autoReset = false;
let last = performance.now();
function frame() {
  scheduleFrame();
  const now = performance.now();
  // Frame time, capped at 0.1 s: down to 10 FPS the game still runs at real speed (it used to slow
  // down below 20 FPS); only below that does it go into slow motion instead of jumping ahead.
  const dt = Math.min((now - last) / 1000, 1 / 10) * debug.timeScale;
  last = now;
  fpsCount.n++;
  if (now - fpsCount.t0 >= 500) { fps = fpsCount.n * 1000 / (now - fpsCount.t0); fpsCount.n = 0; fpsCount.t0 = now; }

  if (input.wasPressed('KeyX')) {
    // Shift+X switches the x-ray between the 3D view and the flat diagram
    if (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) {
      const m = settings.get('xrayMode') === 'flat' ? 'dynamic' : 'flat';
      settings.set('xrayMode', m);
      if (!hud.xrayOpen) hud.toggleXray();
    } else cycleXray();
  }
  if (input.wasPressed('F3')) debugOn = !debugOn;
  if (input.wasPressed('KeyZ') || input.wasPressed('KeyV')) {
    if (net.guest) { audio.play('deny'); hud.toast('The host controls the time in this room'); }
    else if (undead.active) { audio.play('deny'); hud.toast('No time warp in VS Undead'); }
    else setTimeIndex(timeIndex + (input.wasPressed('KeyV') ? 1 : -1));
  }
  // in a room as a friend: the host's world runs at the host's time scale
  if (net.guest && net.hostTimeScale !== shownTimeScale) { shownTimeScale = net.hostTimeScale; hud.setTimeScale(shownTimeScale); }
  const ts = net.guest ? net.hostTimeScale : world.timeScale;
  const wdt = dt * ts;

  touch.update(dt, { tool: toolbox.active, useVisible: !!lastFocused || !!vehicles.driving || !!undead?.revives?.target, xrayMode: hud.xrayOpen ? settings.get('xrayMode') : 'off' });
  const cine = !!undead.boss?.cine;         // VS Undead: the boss's entrance plays like a cutscene
  player.update(dt, input, playing && !toolboxOpen && !touch.portrait && (!vitals.dead || vitals.downed) && !cine);   // downed: you crawl
  if (titleMode) title.update(dt);         // cinematic camera on the title screen
  const showCamp = camp.dousing || (titleMode && zmMenu);
  if (showCamp) camp.update(); else camp.last = 0;
  if (camp.dousing) input.clear();
  document.body.classList.toggle('camp', camp.dousing);
  menu.classList.toggle('zm-live', titleMode && zmMenu && undead.active);
  player.aiming = false;                   // the gun in your hands sets it again
  // vehicles: the one you drive, cars rolling to a stop, hitting people; then the chase camera
  vehicles.update(dt, input, playing && !toolboxOpen && !touch.portrait && !vitals.dead);
  if (vehicles.driving) vehicles.updateCamera(dt);
  else if (vehicles.collidePlayer()) player.updateCamera(0, 0);
  pings.update(dt, input, playing && !toolboxOpen && !chat.isOpen && !cine && !titleMode, (id) => net.players.get(id)?.avatar?.root.position);   // before the toolbox: 1-6 pick a callout while the list is open
  toolbox.update(dt, input, playing && (!vitals.dead || vitals.downed) && !vehicles.driving && !cine, wdt); // tools aim before the physics step
  net.update(dt);                          // multiplayer: other players, and a friend's copy of the host's world
  if (net.guest) ragdolls.updateReplica(wdt);
  else { physics.update(dt, ts); ragdolls.update(wdt); }
  ballistics.update(wdt, dt);
  explosives.update(wdt);
  gadgets.update(wdt, !net.guest);
  hazards.update(wdt, !net.guest);
  traps.update(wdt, !net.guest);
  ropes.update(wdt);
  // VS Undead: a friend whose host went away goes back to the sandbox
  if (undead.active && undead.fromHost && !net.guest) { undead.fromHost = false; leaveUndead(); }
  undead.update(dt);
  // rain washes the blood off everything out in the open
  gore.decals.wash(wdt, sky.wx?.rain || 0, rainCovered);
  sky.update(dt, { title: titleMode, lamp: !undead.active && playing && (!vitals.dead || vitals.downed) });
  christmas.hold = sky.wx.rain > 0.05;
  christmas.update(dt);
  if (!net.guest && net.active && sky.cycle && (skyShareT -= dt) <= 0) { skyShareT = 10; shareSky(0); }
  gore.update(wdt, camera, renderer.domElement.height);
  map.update(titleMode ? title.focus : player.pos, dt);
  updateInteraction(dt);
  updatePlayerInfo();

  const viewerPos = camera.getWorldPosition(new THREE.Vector3());
  const r0 = target;
  hud.update(dt, {
    pistol, tool: toolbox.active, player, target, viewerPos,
    debugText: debugOn ? [
      `fps ${fps.toFixed(0)}  frame ${cpuMs.toFixed(1)} ms  physics ${physics.loadMs.toFixed(1)} ms at ${Math.round(physics.rateHz)} Hz${physics.remote ? ' (own core)' : ''}`,
      `pos ${player.pos.x.toFixed(2)} ${player.pos.y.toFixed(2)} ${player.pos.z.toFixed(2)}  speed ${player.speed2D.toFixed(2)}`,
      `particles ${gore.particles.alive.size}  pools ${gore.decals.pools.length}  gibs ${gore.gibs.length}  draw calls ${drawCalls}  ragdoll batches ${batchStats().draws} (${batchStats().instances})`,
      r0 ? `${r0.name}: ${r0.brain.state} / ${r0.brain.activity}  pelvis y ${r0.pelvis.position.y.toFixed(2)}` : '',
      `pistol ${pistol.state}  mag ${pistol.mag}  chamber ${pistol.chambered}  shotgun ${shotgun.state} ${shotgun.tube}+${shotgun.chamber}  bullets ${ballistics.bullets.length}  grenades ${explosives.live.length}`,
      net.active ? `room ${net.code || '…'} ${net.role}  players ${net.playerCount}  ping ${net.ping.toFixed(0)} ms  up ${(net.stats.upRate / 1024).toFixed(1)} KB/s  down ${(net.stats.downRate / 1024).toFixed(1)} KB/s` : '',
      `time ${ts}x  gfx ${graphics.level} res ${(graphics.resScale * 100).toFixed(0)}%  tool ${toolbox.active.name}${grab.held ? ' holding ' + (grab.held.part || 'gib') : ''}`,
    ].join('\n') : null,
  });

  watchFps(dt, now);
  watchResolution(now);
  const t = toolbox.active;
  vitals.update(dt, { input, playing: playing && !toolboxOpen, show: !titleMode && (undead.active || ragdolls.list.some((r) => r.zombie && !r.hidden)) });
  physics.flush();                  // worker mode: send this frame's changes, it steps while we draw
  net.flush();                      // multiplayer: send this frame's updates
  map.cull(camera);
  updateBatches(scene, camera);     // ragdoll parts and the marks on them, drawn instanced
  if (showCamp) camp.render(renderer, camera.aspect);
  else if (titleMode || (vitals.dead && !vitals.downed) || vehicles.driving || undead.boss?.cine) graphics.render(null, null);
  else graphics.render(t.scene, t.camera);
  drawCalls = renderer.info.render.calls; renderer.info.reset();   // the whole frame's (shadows and view model included)
  if (thumbWanted) { const cb = thumbWanted; thumbWanted = null; cb(snapshotThumb()); }
  input.endFrame();
  cpuMs += (performance.now() - now - cpuMs) * 0.1;
}

/** A small picture of what was just drawn (for the saves list). */
function snapshotThumb() {
  try {
    const c = document.createElement('canvas'); c.width = 224; c.height = 126;
    const src = renderer.domElement, ar = src.width / src.height, w = Math.min(src.width, src.height * 16 / 9), h = w / (16 / 9);
    c.getContext('2d').drawImage(src, (src.width - w) / 2, (src.height - h) / 2, w, h, 0, 0, 224, 126);
    return ar ? c.toDataURL('image/jpeg', 0.72) : '';
  } catch { return ''; }
}

// ---- finish loading: compile shaders, then hand over to the menu ----
await stage(0.92, 'Compiling shaders');
try { renderer.compile(scene, camera); for (const t of tools) renderer.compile(t.scene, t.camera); } catch { /* optional */ }
await stage(1, 'Ready');
// the physics moves to its own processor core (unless switched off in Settings)
physics.setWorker(settings.get('physicsWorker') !== false);
settings.onChange((k, v) => { if (k === 'physicsWorker' && !net.guest) physics.setWorker(v !== false); });
frame();
setTimeout(() => {
  menu.classList.remove('hidden');
  const ld = document.getElementById('loader');
  ld.classList.add('done');
  setTimeout(() => ld.remove(), 600);
}, 250);

// Exposed for debugging from the console and for automated tests.
watchForUpdates({ hud });
window.game = { flamer, crossbow, gravGun, tranq, poser, trapKit, ropes, traps, christmas, sky, chainsaw, minigun, bow, snowball, editor, build, net, vehicles, chat, saves, undead, gadgets, hazards, pings, camp, rifle, smg, autoShotgun, mineTool, sentryTool, boardsTool, sandbagTool, spikeTool, batchStats, vitals, map, loadMap, MAPS, machete, katana, bat, medkit, defib, spawnMenu, title, showTitle, get titleMode() { return titleMode; }, fpsWatch, touch, debug, THREE, scene, camera, renderer, physics, player, pistol, grab, shotgun, sniper, musket, fists, grenade, molotov, flashbang, sticky, explosives, tools, toolbox, graphics, settings, world, setTimeIndex, ragdolls, gore, hud, buttons, ballistics, input, setPlaying, CONFIG };
