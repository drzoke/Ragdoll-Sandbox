import * as THREE from 'three';
import { AMMO } from '../weapon/ammo.js';
import { WORLD } from '../world/world.js';
import { PowderSmoke } from '../weapon/musket.js';
import { buildMerchant, buildCart, buildCrate } from './props.js';
import { BossFight } from './boss.js';
import { StalkerFight } from './stalker.js';
import { TankFight } from './tank.js';
import { Objectives, objectiveFor } from './objectives.js';
import { AcidPools, makeAcid, ACID_POOL } from './acid.js';
import { Revives } from './revive.js';
import { makeElite, enrage, updateRage, SCREAM, ELITE_NAMES } from './elites.js';
import { PERKS, PERK_BY_ID, POWER_COST, POWER_NAMES, POWER_DAMAGE, powerUp, powerDown, pulsePower, buildPowerMachine } from './upgrades.js';
import { ClipPlayer } from '../weapon/anim.js';
import { WORKBENCH, applyUpgrade, clearUpgrades } from './workbench.js';
import { rand, clamp } from '../core/util.js';

/**
 * VS Undead: co-op zombie waves on the Dead Field.
 *
 *  prep  -> a few seconds to get ready
 *  wave  -> zombies come out of the fog from every side; supply crates parachute in now and then
 *  break -> the traveling merchant comes with his cart: spend your points on ammo, guns, heals and gear
 *  over  -> everyone is down
 *
 * Points come from hitting and killing zombies (more for a headshot). In multiplayer the host's game
 * runs the waves, the zombies, the points and the crates; each player keeps their own guns and ammo.
 *
 * Every third wave is a boss: the Big Brute, the Stalker and the Tank take turns. From wave 2 some zombies are
 * acid zombies, which burst into a pool of acid when they die. With friends, going down isn't the
 * end: a friend with a revive syringe and bandages can get you back up. The merchant also sells
 * perks, and every tenth wave the Power Machine turns up to power up the gun in your hands.
 */

// ---------------------------------------------------------------- the merchant's goods
export const SHOP = [
  { id: 'a_pistol', cat: 'ammo', name: '.45 rounds', desc: '24 rounds for the M1911 and the SMG.', cost: 50, ammo: ['pistol', 24] },
  { id: 'a_shells', cat: 'ammo', name: '12 gauge shells', desc: '8 shells for both shotguns.', cost: 70, ammo: ['shells', 8] },
  { id: 'a_rifle', cat: 'ammo', name: '5.56 rounds', desc: '40 rounds for the assault rifle.', cost: 110, ammo: ['rifle', 40] },
  { id: 'a_sniper', cat: 'ammo', name: '7.62 rounds', desc: '8 rounds for the M24.', cost: 90, ammo: ['sniper', 8] },
  { id: 'a_arrow', cat: 'ammo', name: 'Arrows', desc: '10 arrows for the bow.', cost: 60, ammo: ['arrow', 10] },
  { id: 'a_fuel', cat: 'ammo', name: 'Fuel', desc: '100 litres for the flamethrower (a full tank).', cost: 150, ammo: ['fuel', 100] },
  { id: 'a_bolt', cat: 'ammo', name: 'Crossbow bolts', desc: '8 bolts for the crossbow.', cost: 70, ammo: ['bolt', 8] },
  { id: 'a_dart', cat: 'ammo', name: 'Tranquilizer darts', desc: '6 darts for the tranquilizer gun.', cost: 50, ammo: ['dart', 6] },
  { id: 'a_ball', cat: 'ammo', name: 'Musket balls', desc: '6 paper cartridges for the flintlock.', cost: 40, ammo: ['ball', 6] },
  { id: 'w_shotgun', cat: 'weapons', name: 'Remington 870', desc: 'Pump shotgun. Comes with 8 shells.', cost: 500, tool: 'Remington 870', ammo: ['shells', 8] },
  { id: 'w_smg', cat: 'weapons', name: 'Submachine Gun', desc: 'Very fast full auto on .45 rounds. Comes with 48.', cost: 900, tool: 'Submachine Gun', ammo: ['pistol', 48] },
  { id: 'w_sniper', cat: 'weapons', name: 'M24 Sniper', desc: 'Goes through a whole line of them. Comes with 10 rounds.', cost: 1000, tool: 'M24 Sniper', ammo: ['sniper', 10] },
  { id: 'w_rifle', cat: 'weapons', name: 'Assault Rifle', desc: 'Full auto 5.56 with a red dot. Comes with 60 rounds.', cost: 1400, tool: 'Assault Rifle', ammo: ['rifle', 60] },
  { id: 'w_autoshotgun', cat: 'weapons', name: 'Combat Shotgun', desc: 'Semi-automatic, 8-shell box magazine. Comes with 16 shells.', cost: 2000, tool: 'Combat Shotgun', ammo: ['shells', 16] },
  { id: 'w_musket', cat: 'weapons', name: 'Flintlock Musket', desc: 'Slow, loud and huge. Comes with 6 balls.', cost: 250, tool: 'Flintlock Musket', ammo: ['ball', 6] },
  { id: 'w_bow', cat: 'weapons', name: 'Bow', desc: 'Silent, and the arrows pin them to walls. Comes with 12 arrows.', cost: 600, tool: 'Bow', ammo: ['arrow', 12] },
  { id: 'w_flamer', cat: 'weapons', name: 'Flamethrower', desc: 'A stream of fire 7 m long: everything it touches burns. Comes with 200 litres.', cost: 2200, tool: 'Flamethrower', ammo: ['fuel', 200] },
  { id: 'w_crossbow', cat: 'weapons', name: 'Crossbow', desc: 'Heavy bolts that pin them, and rope bolts to string them up. Comes with 12 bolts.', cost: 800, tool: 'Crossbow', ammo: ['bolt', 12] },
  { id: 'w_tranq', cat: 'weapons', name: 'Tranquilizer Gun', desc: 'One dart drops a zombie for a few seconds. Comes with 10 darts.', cost: 400, tool: 'Tranquilizer Gun', ammo: ['dart', 10] },
  { id: 'w_gravgun', cat: 'weapons', name: 'Gravity Gun', desc: 'Pick up anything loose and launch it, or punt them away. No ammo needed.', cost: 1600, tool: 'Gravity Gun' },
  { id: 'w_chainsaw', cat: 'weapons', name: 'Chainsaw', desc: 'No ammo needed. Cuts through anything it touches.', cost: 1800, tool: 'Chainsaw' },
  { id: 'w_minigun', cat: 'weapons', name: 'Minigun', desc: '1,500 rounds a minute of 5.56. Comes with a 300-round box.', cost: 4500, tool: 'Minigun', ammo: ['rifle', 300] },
  { id: 'w_machete', cat: 'weapons', name: 'Machete', desc: 'No ammo needed. Takes heads off.', cost: 300, tool: 'Machete' },
  { id: 'w_bat', cat: 'weapons', name: 'Baseball Bat', desc: 'No ammo needed. Knocks them flat; two to four swings to the head cave the skull in.', cost: 350, tool: 'Baseball Bat' },
  { id: 'w_katana', cat: 'weapons', name: 'Katana', desc: 'No ammo needed. Long reach, and a limb or the head comes off in one or two clean cuts.', cost: 1500, tool: 'Katana' },
  { id: 'h_bandage', cat: 'heal', name: 'Bandages', desc: 'Patch yourself up: 35 health back now. With friends you also keep a roll: hold E on a downed friend to get them back up.', cost: 100, heal: 35, kit: 'bandage' },
  { id: 'h_syringe', cat: 'heal', name: 'Revive syringe', desc: 'Green and strong. Hold E on a dead friend to bring them back (down: then bandage them up).', cost: 250, kit: 'syringe', coop: true },
  { id: 'h_kit', cat: 'heal', name: 'First aid kit', desc: 'Back to full health.', cost: 300, heal: 100 },
  { id: 'h_armor', cat: 'heal', name: 'Body armour', desc: '50 armour (up to 100). It takes most of each hit until it is used up.', cost: 400, armor: 50 },
  { id: 'g_grenade', cat: 'gear', name: 'Grenades ×2', desc: 'Two frag grenades.', cost: 250, tool: 'Grenade', ammo: ['grenade', 2], stack: true },
  { id: 'g_molotov', cat: 'gear', name: 'Molotovs ×2', desc: 'A patch of fire where it breaks. Zombies that walk through it burn down.', cost: 300, tool: 'Molotov', ammo: ['molotov', 2], stack: true },
  { id: 'g_flash', cat: 'gear', name: 'Flashbangs ×2', desc: 'Blinds the zombies that see it for a few seconds. Look away.', cost: 200, tool: 'Flashbang', ammo: ['flash', 2], stack: true },
  { id: 'g_sticky', cat: 'gear', name: 'Sticky bombs ×2', desc: 'Sticks to whatever it hits, a zombie included, and goes off 3 seconds later.', cost: 350, tool: 'Sticky Bomb', ammo: ['sticky', 2], stack: true },
  { id: 'g_mine', cat: 'gear', name: 'Proximity mines ×2', desc: 'Put one down; it goes off when a zombie steps near.', cost: 300, tool: 'Proximity Mine', ammo: ['mine', 2], stack: true },
  { id: 'g_snow', cat: 'gear', name: 'Snowballs ×10', desc: 'No damage, but a good one knocks a zombie over.', cost: 40, tool: 'Snowball', ammo: ['snow', 10], stack: true },
  { id: 'g_boards', cat: 'gear', name: 'Wooden barricade', desc: 'A 2.4 m wall of boards. Zombies have to claw it down to get through. Fire eats it.', cost: 350, tool: 'Barricade', ammo: ['boards', 1], stack: true },
  { id: 'g_sandbags', cat: 'gear', name: 'Sandbag wall', desc: 'Waist high and tougher than boards: they pile up behind it while you shoot over.', cost: 500, tool: 'Sandbags', ammo: ['sandbags', 1], stack: true },
  { id: 'g_spikes', cat: 'gear', name: 'Spike trap', desc: 'A plank full of nails. Tears up the feet of every zombie that walks over it, slows them and trips some. 30 steps.', cost: 250, tool: 'Spike Trap', ammo: ['spikes', 1], stack: true },
  { id: 'g_sentry', cat: 'gear', name: 'Sentry gun', desc: 'Set it up and it shoots every zombie it can see (180 rounds).', cost: 1200, tool: 'Sentry Gun', ammo: ['turret', 1], stack: true },
];
const GADGET_KINDS = ['mine', 'sentry', 'boards', 'sandbags', 'spikes'];
const SHOP_BY_ID = Object.fromEntries(SHOP.map((s) => [s.id, s]));
for (const p of PERKS) { const it = { ...p, cat: 'perks', perk: p.id }; SHOP.push(it); SHOP_BY_ID[p.id] = it; }
for (const w of WORKBENCH) { const it = { ...w, cat: 'bench', wb: w.id }; SHOP.push(it); SHOP_BY_ID[w.id] = it; }
const CATS = [['ammo', 'Ammo'], ['weapons', 'Weapons'], ['bench', 'Workbench'], ['heal', 'Healing'], ['gear', 'Gear'], ['perks', 'Perks']];
const START_TOOLS = ['Fists', 'M1911'];
const START_AMMO = { pistol: 28 };
const AMMO_OF = { 'Flamethrower': 'fuel', 'Crossbow': 'bolt', 'Tranquilizer Gun': 'dart', 'Bow': 'arrow', 'Minigun': 'rifle', 'M1911': 'pistol', 'Submachine Gun': 'pistol', 'Remington 870': 'shells', 'Combat Shotgun': 'shells', 'Assault Rifle': 'rifle', 'M24 Sniper': 'sniper', 'Flintlock Musket': 'ball' };
const CRATE_AMMO = { pistol: 16, shells: 5, rifle: 30, sniper: 4, ball: 3, arrow: 5, fuel: 40, bolt: 4, dart: 3 };

// points: a zombie is worth at most 50 (two hits and a headshot kill)
const HIT_PTS = 5, HIT_PTS_MAX = 10, KILL_HEAD = 40, KILL_BODY = 20;
const PREP = 12, BREAK = 45, CRATE_FALL = 3.2, CRATE_LIFE = 110;
const POWER_SPOT = [-7.5, 0, 0.5], POWER_EVERY = 10;      // (a map can put it elsewhere: def.powerSpot / powerYaw)
// the night goes on wave by wave: dusk at wave 1, midnight around wave 6, dawn at wave 14
const NIGHT_START = 20.4, HOURS_PER_WAVE = 0.75;
const ELITE_NOTE = { 4: 'Crawlers are coming: watch the grass', 5: 'Screamers rile up the others: shoot them first', 7: 'Riot shields stop bullets from the front: go around them or blow them up' };
const WEATHER_NOTE = { rain: 'It\'s starting to rain', storm: 'A storm is rolling in', fog: 'The fog is closing in', snow: 'It\'s starting to snow' };
// a blood moon night now and then (from wave 4, while it's still dark): twice the dead, and wilder
// ones, for twice the points
const BLOOD = { from: 4, last: 11, chance: 0.22, sure: 8, size: 2, pts: 2, elite: 2, speed: 1.12 };
const CAP = { minimum: 6, verylow: 7, low: 9, medium: 12, high: 16, ultra: 20 };
const HEAD_CAUSES = ['Head off', 'Head destroyed', 'Brain destroyed'];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const _v = new THREE.Vector3(), _f = new THREE.Frustum(), _pm = new THREE.Matrix4();

function el(tag, id, cls, html = '') { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; e.innerHTML = html; return e; }

export class UndeadMode {
  constructor(G) {
    this.G = G;
    this.active = false;
    this.phase = 'off';
    this.wave = 0; this.timer = 0; this.left = 0; this.toSpawn = 0;
    this.pts = {}; this.kills = {}; this.ready = new Set();
    this.crates = [];           // host: { id, x, z, y, landed, t }
    this.views = new Map();     // every game: crate id -> its model
    this.zs = new Set();
    this.gid = 0; this.seenGid = -1;
    this.owned = new Set();
    this.time = 0; this.sendT = 0; this.dirty = false;
    this.shownPts = 0; this.myPts = 0;
    this.perks = new Set();
    this.benched = new Set();      // the workbench parts you've had fitted
    this.buildUi();
  }

  get host() { return !this.G.net.guest; }
  me() { return this.G.net.active ? this.G.net.me.id : 1; }
  players() { const n = this.G.net; return n.active ? [n.me.id, ...n.players.keys()] : [1]; }
  /** The boss of this boss wave: the Big Brute or the Stalker. */
  get boss() { const k = this.bossInfo?.kind; return k === 'stalker' ? this.stalker : k === 'tank' ? this.tank : this.brute; }
  clearBosses() { this.brute?.clear(); this.stalker?.clear(); this.tank?.clear(); }

  // ================================================================ UI
  buildUi() {
    const hud = document.getElementById('hud');
    this.ui = {};
    this.ui.hud = el('div', 'vs-hud', 'hidden', '<div class="vs-wave">Wave <b>1</b></div><div class="vs-sub"></div>');
    this.ui.pts = el('div', 'vs-pts', 'hidden', '<b>0</b><span>points</span>');
    this.ui.banner = el('div', 'vs-banner', 'hidden', '<b></b><span></span>');
    this.ui.pops = el('div', 'vs-pops');
    this.ui.perks = el('div', 'vs-perks', 'hidden');
    hud.append(this.ui.hud, this.ui.pts, this.ui.banner, this.ui.pops, this.ui.perks);
    this.ui.shop = el('div', 'vs-shop', 'hidden', `<div class="vs-panel"><header><div><h2>Traveling merchant</h2><p>"Ammunition, iron, bandages. Points only, friend."</p></div><div class="vs-wallet"><b>0</b><span>points</span></div><button class="vs-x" aria-label="Close">✕</button></header>
      <nav>${CATS.map(([id, n]) => `<button data-cat="${id}">${n}</button>`).join('')}</nav><div class="vs-items"></div><footer><span class="vs-left"></span><span><kbd>Esc</kbd> close · <kbd>G</kbd> ready for the next wave</span></footer></div>`);
    this.ui.over = el('div', 'vs-over', 'hidden', '<div class="vs-panel"><h2>The dead took the field</h2><p class="vs-sum"></p><ul class="vs-board"></ul><div class="vs-acts"><button class="mp-btn primary" data-act="again">Try again</button><button class="mp-btn" data-act="menu">Main menu</button></div><p class="note vs-wait hidden">Waiting for the host to start again.</p></div>');
    document.body.append(this.ui.shop, this.ui.over);
    this.cat = 'ammo';
    this.ui.shop.querySelector('nav').addEventListener('click', (e) => { const b = e.target.closest('button[data-cat]'); if (b) { this.cat = b.dataset.cat; this.G.audio.play('click'); this.renderShop(); } });
    this.ui.shop.querySelector('.vs-items').addEventListener('click', (e) => { const b = e.target.closest('button[data-buy]'); if (b && !b.disabled) this.buy(b.dataset.buy); });
    this.ui.shop.querySelector('.vs-x').addEventListener('click', () => this.closeShop());
    this.ui.shop.addEventListener('keydown', (e) => { if (e.code === 'Escape') this.closeShop(); });
    this.ui.over.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      this.G.audio.play('click');
      this.ui.over.classList.add('hidden');
      if (this.overOpen) { this.overOpen = false; this.G.setOverlay(false); }
      if (b.dataset.act === 'again') this.start();
      else this.G.exitToTitle();
    });
    addEventListener('keydown', (e) => {
      if (!this.shopOpen) return;
      if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'KeyE') { e.preventDefault(); this.closeShop(); }
      else if (e.code === 'KeyG') this.sayReady();
    });
  }

  banner(big, small = '', t = 3.2) {
    const b = this.ui.banner;
    b.querySelector('b').textContent = big; b.querySelector('span').textContent = small;
    b.classList.remove('hidden', 'go'); void b.offsetWidth; b.classList.add('go');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => b.classList.add('hidden'), t * 1000);
  }

  pop(text, kind = '') {
    const p = el('div', null, `vs-pop ${kind}`, esc(text));
    this.ui.pops.appendChild(p);
    while (this.ui.pops.children.length > 6) this.ui.pops.firstChild.remove();
    setTimeout(() => p.remove(), 1400);
  }

  renderHud() {
    const u = this.ui;
    u.hud.querySelector('b').textContent = this.wave || 1;
    u.hud.classList.toggle('boss', this.phase === 'boss');
    u.hud.classList.toggle('blood', !!this.bloodMoon && this.phase === 'wave');
    let sub = '';
    if (this.phase === 'prep') sub = `Get ready: the dead come in ${Math.ceil(this.timer)} s`;
    else if (this.phase === 'wave') { const o = this.obj?.hudLine(); sub = `${this.left} zombie${this.left === 1 ? '' : 's'} left${o ? ` · ${o}` : ''}`; }
    else if (this.phase === 'boss') { const n = this.minionCount ?? 0; sub = this.left ? (n ? `${n} minion${n === 1 ? '' : 's'} up` : 'Boss wave') : `${this.boss.title} is down`; }
    else if (this.phase === 'break') {
      const n = this.players().length;
      sub = `Merchant leaves in ${Math.ceil(this.timer)} s · <kbd>G</kbd> ready${n > 1 ? ` (${this.ready.size}/${n})` : ''}`;
    } else if (this.phase === 'over') sub = this.won ? 'Rescued' : 'Everyone is down';
    const sv = u.hud.querySelector('.vs-sub');
    if (sv.innerHTML !== sub) sv.innerHTML = sub;
    const want = this.myPts;
    this.shownPts += (want - this.shownPts) * 0.25;
    if (Math.abs(want - this.shownPts) < 1) this.shownPts = want;
    const t = fmt(this.shownPts);
    if (u.pts.firstChild.textContent !== t) u.pts.firstChild.textContent = t;
  }

  // ================================================================ start / stop
  /** Host (or alone): a new game on the VS map picked in the menu (the Dead Field or Last Stop). */
  start(mapId = null) {
    const G = this.G;
    if (G.net.guest) return;
    this.fromHost = false;
    if (!this.active) this.enter();
    G.loadMap(mapId || G.vsMap?.() || 'cemetery');
    this.gid++; this.seenGid = this.gid;
    this.resetLoadout();
    this.wave = 0; this.timer = PREP; this.left = 0; this.toSpawn = 0;
    this.pts = {}; this.kills = {}; this.ready.clear();
    this.crates = []; this.zs.clear(); this.nextCrate = 25; this.crateId = 1;
    this.clearBosses(); this.bossInfo = null; this.bossEndT = -1;
    this.won = false; this.obj?.clear();
    this.acid?.clear();
    this.bloodMoon = false; this.hadBlood = false; this.lastBlood = 0;
    this.sky?.set({ hour: NIGHT_START - 0.4, weather: 'clear', cycle: false, blood: 0 }, 0);
    this.shareSky?.(0);
    this.setPhase('prep');
    this.dirty = true;
  }

  /** Host: the sky for a wave. The clock moves on, the weather may change (boss waves bring storms). */
  skyForWave(w) {
    if (!this.sky) return;
    const hour = NIGHT_START + (w - 1) * HOURS_PER_WAVE;
    let weather = this.sky.weather;
    if (w === 1) weather = 'clear';
    else if (w % 3 === 0) weather = Math.random() < 0.7 ? 'storm' : 'fog';
    else if (Math.random() < 0.6) {
      const snow = this.G.settings.get('christmas') !== false ? 14 : 5;
      const pool = [['clear', 40], ['fog', 20], ['rain', 24], ['storm', 8], ['snow', snow]];
      let r = Math.random() * pool.reduce((a, [, n]) => a + n, 0);
      weather = pool.find(([, n]) => (r -= n) < 0)?.[0] || 'clear';
    }
    if (this.bloodMoon) weather = 'clear';
    this.sky.set({ hour, weather, cycle: false, blood: this.bloodMoon ? 1 : 0 }, this.bloodMoon ? 10 : 25);
    this.shareSky?.(this.bloodMoon ? 10 : 25);
  }

  /** Into the mode (host and friends): the HUD, finite ammo, your loadout. */
  enter() {
    const G = this.G;
    if (this.active) return;
    this.active = true;
    document.body.classList.add('vs');
    this.ui.hud.classList.remove('hidden'); this.ui.pts.classList.remove('hidden');
    G.vitals.regen = 3;
    this.flash = new THREE.SpotLight(0xdfe8ff, 0, 44, 0.7, 0.5, 1.2);
    this.flash.position.set(0, 0, 0);
    this.flashTarget = new THREE.Object3D();
    this.flash.target = this.flashTarget;
    G.scene.add(this.flash, this.flashTarget);
    this.smoke = new PowderSmoke(G.scene, 60);
    this.crateLights = [0, 1].map(() => { const L = new THREE.PointLight(0xff3018, 0, 9, 1.6); G.scene.add(L); return L; });
    this.merchant = buildMerchant(); this.cart = buildCart();
    this.merchant.root.visible = false; this.cart.root.visible = false;
    G.scene.add(this.merchant.root, this.cart.root);
    this.mState = 'away'; this.mT = 0;
    this.brute ??= new BossFight(this);
    this.stalker ??= new StalkerFight(this);
    this.tank ??= new TankFight(this);
    this.obj ??= new Objectives(this);
    this.acid ??= new AcidPools(this);
    this.revives ??= new Revives(this);
    this.buildPower();
    // with friends you go down first, and they can get you back up
    G.vitals.downable = () => this.active && this.players().length > 1 && (this.phase === 'wave' || this.phase === 'boss');
    G.vitals.onDown = (revived) => {
      if (!revived) this.pop('You\'re down: crawl, keep shooting, and get a friend to bandage you', 'big');
      // down, you've only got your M1911
      const t = G.toolbox.active;
      this.barSaved = [...G.toolbox.bar];
      G.toolbox.refreshAllowed();
      if (t !== G.pistol) G.toolbox.equip(G.tools.indexOf(G.pistol));
    };
    // shotguns: weaker pellets that lose power sooner, and it takes more of them to blow a head apart
    Object.assign(G.ballistics, { pelletRange: 16, pelletMul: 0.8, pointBlankN: 6, pointBlankRange: 3 });
    this.resetLoadout();
    this.hookZombieHits();
  }

  /** Back to the sandbox: unlimited ammo and every item again. */
  stop() {
    const G = this.G;
    if (!this.active) return;
    this.active = false;
    this.phase = 'off';
    this.closeShop();
    document.body.classList.remove('vs');
    for (const k of ['hud', 'pts', 'banner', 'over']) this.ui[k].classList.add('hidden');
    Object.assign(G.ballistics, { pelletRange: 30, pelletMul: 1, pointBlankN: 4, pointBlankRange: 4.5 });
    G.vitals.regen = 7; G.vitals.lockRespawn = ''; G.vitals.hideDeathScreen = false; G.vitals.armor = 0;
    G.vitals.downable = null; G.vitals.onDown = null;
    if (G.vitals.downed) G.vitals.getUp(G.vitals.max);
    this.perks.clear(); this.applyPerks();
    for (const t of G.tools) powerDown(t);
    for (const t of G.tools) clearUpgrades(t);
    this.benched.clear();
    this.acid.clear(); this.revives.clear(); this.hidePower(); this.obj?.clear();
    this.ui.perks.classList.add('hidden');
    AMMO.reset(false);
    G.toolbox.setAllowed(null);
    for (const t of G.tools) t.refill?.();
    G.gadgets.clear();
    for (const v of this.views.values()) this.dropView(v);
    this.views.clear();
    G.scene.remove(this.flash, this.flashTarget, this.merchant.root, this.cart.root, ...this.crateLights);
    this.smoke.clear();
    for (const s of this.smoke.pool) G.scene.remove(s);
    this.removeMerchantInteract();
    this.clearBosses();
    this.zs.clear(); this.crates = [];
    this.applySky?.(3);
  }

  /** The wave the sun comes up. */
  dawnNote() {
    const h = (NIGHT_START + (this.wave - 1) * HOURS_PER_WAVE) % 24, prev = (h + 24 - HOURS_PER_WAVE) % 24;
    return h >= 5.9 && prev < 5.9 ? 'The sun is coming up: you made it through the night' : '';
  }

  resetLoadout() {
    const G = this.G;
    AMMO.reset(true, START_AMMO);
    this.owned = new Set(START_TOOLS);
    for (const t of G.tools) if (t.name === 'M1911') t.refill?.();
    G.pistol.mag = 7; G.pistol.chambered = true; G.pistol.slideLocked = false;
    for (const t of G.tools) { if (t.mag !== undefined && t.S?.mag) t.refill(); }
    // while you're down you only have your M1911
    G.toolbox.setAllowed((t) => this.owned.has(t.name) && (!G.vitals.downed || t.name === 'M1911'));
    G.toolbox.setBar(START_TOOLS, 'M1911');
    G.vitals.armor = 0;
    G.gadgets.clear();
    this.perks.clear(); this.applyPerks();
    for (const t of G.tools) powerDown(t);
    this.revives?.reset();
  }

  // ================================================================ phases
  setPhase(p) {
    const prev = this.phase;
    this.phase = p;
    this.onPhase(prev, p);
  }

  /** What every game does when the phase changes (the host's own, and a friend's from the state). */
  onPhase(prev, p) {
    const G = this.G;
    const coop = this.players().length > 1;
    G.vitals.lockRespawn = coop ? 'A friend with a revive syringe can bring you back, or you\'ll get back up when this wave is cleared.' : '';
    G.vitals.hideDeathScreen = !coop || p === 'over';
    if (p !== 'over') { this.ui.over.classList.add('hidden'); if (this.overOpen) { this.overOpen = false; G.setOverlay(false); } }
    if (p !== 'boss' && p !== 'break' && p !== 'over') this.clearBosses();
    if (p !== 'wave' && !(p === 'over' && this.won)) this.obj?.clear();
    if (p === 'over' || p === 'prep') this.acid?.clear();
    this.updatePowerPresence();
    if (p === 'prep') {
      this.revive();
      this.banner('VS Undead', 'Hold the field. Headshots put them down for good.', 4);
      G.audio.play('snarl', 0.5);
    } else if (p === 'wave') {
      this.revive(prev === 'over');
      if (this.bloodMoon) { this.banner('Blood Moon', `Wave ${this.wave}: twice the dead, and wilder. Twice the points.`, 4.2); G.audio.play('bloodmoon'); this.closeShop(); return; }
      this.banner(`Wave ${this.wave}`, this.wave === 1 ? 'They\'re coming out of the fog' : this.wave % POWER_EVERY === 0 ? 'The Power Machine is here: power up the gun in your hands' : this.wave === 2 ? 'Watch the glowing ones: they burst into acid' : ELITE_NOTE[this.wave] || this.dawnNote() || WEATHER_NOTE[this.sky?.weather] || '', 3.4);
      G.audio.play('bell');
      this.closeShop();
    } else if (p === 'boss') {
      this.revive(prev === 'over');
      this.closeShop();
      G.audio.play('bell');
      if (this.bossInfo) { for (const b of [this.brute, this.stalker, this.tank]) if (b && b !== this.boss) b.clear(); this.boss.begin(this.bossInfo); }
    } else if (p === 'break') {
      this.revive();
      this.banner(`Wave ${this.wave} cleared`, 'The traveling merchant is here: press E on him to trade', 4);
      G.audio.play('button');
    } else if (p === 'over') {
      this.closeShop();
      G.vitals.deathEl.classList.add('hidden');
      setTimeout(() => this.showOver(), 1600);
    }
  }

  revive(force = false) {
    const V = this.G.vitals;
    if (V.downed) { V.getUp(V.max); this.G.hud.toast('You\'re back up'); }
    else if (V.dead) { V.respawn(true); this.G.hud.toast('You\'re back up'); }
    else if (force) V.reset();
  }

  showOver() {
    if (this.phase !== 'over') return;
    const G = this.G, u = this.ui.over;
    const me = this.me();
    u.querySelector('h2').textContent = this.won ? 'You got out!' : 'The dead took the field';
    if (this.won) u.querySelector('.vs-sum').textContent = `The chopper got you out after ${this.wave} waves. Your kills: ${this.kills[me] || 0}.`;
    else u.querySelector('.vs-sum').textContent = `You held out for ${Math.max(0, this.wave - 1)} wave${this.wave - 1 === 1 ? '' : 's'}${this.wave ? ` and fell on wave ${this.wave}` : ''}. Your kills: ${this.kills[me] || 0}.`;
    const names = this.names();
    u.querySelector('.vs-board').innerHTML = this.players().length > 1
      ? this.players().map((id) => `<li><span>${esc(names[id] || 'Player')}</span><b>${this.kills[id] || 0} kills</b><em>${fmt(this.pts[id] || 0)} pts</em></li>`).join('') : '';
    u.querySelector('[data-act="again"]').classList.toggle('hidden', !this.host);
    u.querySelector('.vs-wait').classList.toggle('hidden', this.host);
    u.classList.remove('hidden');
    G.setOverlay(true);
    this.overOpen = true;
  }

  names() {
    const n = this.G.net, out = { [this.me()]: n.active ? n.me.name : 'You' };
    if (n.active) for (const [id, p] of n.players) out[id] = p.name;
    return out;
  }

  // ================================================================ host: the waves
  /** Zombies in a wave: 2 on the first, 2 more each wave after (half as many again per extra player). */
  waveSize(w) {
    const n = this.players().length;
    return Math.round(2 * w * (1 + 0.5 * (n - 1)));
  }

  startWave(w) {
    if (w % 3 === 0) { this.startBoss(w); return; }
    this.wave = w;
    // a blood moon? (never two in a row; always one by wave 8)
    this.bloodMoon = w >= BLOOD.from && w <= BLOOD.last && w % POWER_EVERY !== 0 && !objectiveFor(w) && this.lastBlood !== w - 1 && w - this.lastBlood > 2
      && (Math.random() < BLOOD.chance || (w >= BLOOD.sure && !this.hadBlood));
    if (this.bloodMoon) { this.hadBlood = true; this.lastBlood = w; }
    this.toSpawn = this.waveSize(w) * (this.bloodMoon ? BLOOD.size : 1);
    this.left = this.toSpawn;
    this.spawnT = 1.5;
    this.ready.clear();
    this.nextCrate = w === 1 ? 30 : rand(35, 60);
    this.skyForWave(w);
    this.setPhase('wave');
    if (!this.bloodMoon) this.obj?.begin(w);      // escort a survivor, or hold out for the chopper
    this.dirty = true;
  }

  endWave() {
    const bonus = (40 + 10 * this.wave) * (this.bloodMoon ? BLOOD.pts : 1);
    if (this.bloodMoon) {
      this.bloodMoon = false;
      this.sky?.set({ blood: 0 }, 15);
      this.shareSky?.(15);
    }
    for (const id of this.players()) this.addPts(id, bonus, `Wave cleared +${bonus}`);
    this.timer = BREAK; this.left = 0;
    this.ready.clear();
    this.G.hazards?.restock();      // the barrels and crates are back for the next wave
    this.setPhase('break');
    this.dirty = true;
  }

  // ---------------------------------------------------------------- every third wave: the Big Brute or the Stalker
  startBoss(w) {
    const G = this.G, bd = G.map.bounds;
    this.wave = w;
    this.bloodMoon = false;
    this.toSpawn = 0; this.left = 1;
    this.ready.clear();
    this.nextCrate = rand(20, 30);
    this.bossEndT = -1;
    // it comes up a little way off, facing the players
    const people = this.peoplePos();
    const c = new THREE.Vector3();
    for (const p of people) c.add(p);
    if (people.length) c.multiplyScalar(1 / people.length);
    let spot = null;
    for (let i = 0; i < 24 && !spot; i++) {
      const a = Math.random() * Math.PI * 2, R = rand(11, 15);
      const x = clamp(c.x + Math.cos(a) * R, bd.minX + 6, bd.maxX - 6), z = clamp(c.z + Math.sin(a) * R, bd.minZ + 6, bd.maxZ - 6);
      if (people.some((p) => Math.hypot(p.x - x, p.z - z) < 8)) continue;
      if (this.blocked(x, z, 2.5)) continue;
      spot = { x, z };
    }
    spot ||= { x: clamp(c.x + 12, bd.minX + 6, bd.maxX - 6), z: c.z };
    const n = this.players().length, k = w / 3;
    // the three take turns: the Brute on waves 3, 12, 21..., the Stalker on 6, 15... (on maps with
    // trees to wait in), the Tank on 9, 18...
    const turn = (k - 1) % 3;
    const kind = turn === 1 && G.map.perches?.length ? 'stalker' : turn === 2 ? 'tank' : turn === 1 ? 'tank' : 'brute';
    let tree;
    if (kind === 'stalker') {
      // it waits in a treetop a little way off, then drops down between the tree and you
      const ps = G.map.perches;
      const order = ps.map((t, i) => [i, Math.hypot(t.x - c.x, t.z - c.z)]).filter(([, d]) => d > 10 && d < 22).sort(() => Math.random() - 0.5);
      tree = order.length ? order[0][0] : ps.map((t, i) => [i, Math.hypot(t.x - c.x, t.z - c.z)]).sort((a, b) => a[1] - b[1])[0][0];
      const t = ps[tree];
      const d = Math.hypot(c.x - t.x, c.z - t.z) || 1;
      const R = Math.min(6, d - 5);
      spot = { x: t.x + ((c.x - t.x) / d) * R, z: t.z + ((c.z - t.z) / d) * R };
      if (this.blocked(spot.x, spot.z, 0.8)) spot = { x: t.x + ((c.x - t.x) / d) * (R + 1.5), z: t.z + ((c.z - t.z) / d) * (R + 1.5) };
    }
    const max = Math.round((kind === 'stalker' ? 1150 : kind === 'tank' ? 1800 : 1600) * (1 + 0.6 * (n - 1)) * (1 + 0.5 * (k - 1)));
    this.skyForWave(w);
    this.bossInfo = { kind, t: tree, x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), yaw: +Math.atan2(-(c.x - spot.x), -(c.z - spot.z)).toFixed(3), hp: max, max, wave: w };
    this.setPhase('boss');
    this.dirty = true;
  }

  /** Something solid (a tree, the fence, a crate) within r of (x, z)? The ground doesn't count. */
  blocked(x, z, r) {
    return this.G.map.near(x - r, 0.1, z - r, x + r, 2, z + r).some((c) => !c.off && c.max.y > 0.15 && x > c.min.x - r && x < c.max.x + r && z > c.min.z - r && z < c.max.z + r);
  }

  minionsAlive() { let n = 0; for (const z of this.zs) if (z.vs.minion && z.health.alive && !z.removed) n++; return n; }

  /** Host: the Brute roars and 2 to 4 of the dead claw their way up around it. */
  summonMinions(boss) {
    const G = this.G, bd = G.map.bounds;
    const n = 2 + Math.floor(Math.random() * 3);
    const people = this.peoplePos(), spots = [];
    for (let i = 0, tries = 0; i < n && tries < 40; tries++) {
      const a = Math.random() * Math.PI * 2, R = rand(2.5, 6);
      const x = clamp(boss.pos.x + Math.cos(a) * R, bd.minX + 2, bd.maxX - 2), z = clamp(boss.pos.z + Math.sin(a) * R, bd.minZ + 2, bd.maxZ - 2);
      if (people.some((p) => Math.hypot(p.x - x, p.z - z) < 3.5)) continue;
      if (this.blocked(x, z, 0.6)) continue;
      if (this.spawnZombie({ at: new THREE.Vector3(x, 0, z), minion: true })) { spots.push([+x.toFixed(2), +z.toFixed(2)]); i++; }
    }
    if (!spots.length) return;
    this.riseFx(spots);
    if (G.net.host) G.net.emit({ t: 'vs', fx: 'rise', p: spots });
    for (const id of this.players()) this.sendPop(id, `The Brute raised ${spots.length} of the dead`, 'info');
  }

  /** Dirt thrown up where a minion comes out of the ground (every game). */
  riseFx(spots) {
    for (const [x, z] of spots) this.boss?.burst(new THREE.Vector3(x, 0.05, z), 10, 0.8);
    this.G.audio.play('groan', 0.8);
  }

  /** Host: the Brute is down. Its minions drop with it; points for everyone. */
  bossDown(boss, killer) {
    for (const z of this.zs) if (z.vs.minion && z.health.alive) { z.vs.noPts = true; z.health.alive = false; z.health.deathCause = 'Its master fell'; z.health.consciousness = 0; }
    const bonus = 150 + 50 * (this.wave / 3);
    for (const id of this.players()) this.addPts(id, bonus, `${boss.title} down +${bonus}`);
    this.addPts(killer, 50, 'Killing blow +50');
    this.kills[killer] = (this.kills[killer] || 0) + 1;
    this.left = 0;
    this.bossEndT = 4.5;
    this.dirty = true;
  }

  aliveCap() {
    const G = this.G;
    const base = CAP[G.settings.get('graphics')] || 12;
    // the physics can't keep up: fewer at once (they keep coming, just not all together)
    const ph = G.physics;
    this.capAdj ??= 0; this.capT ??= 0;
    this.capT += 1;
    if (this.capT > 90) {
      this.capT = 0;
      if (ph.rateHz < 52 || ph.loadMs > 11) this.capAdj = Math.max(-base + 5, this.capAdj - 1);
      else if (ph.loadMs < 6 && this.capAdj < 0) this.capAdj++;
    }
    return base + this.capAdj;
  }

  spawnZombie({ at = null, minion = false, kind = null } = {}) {
    const G = this.G, b = G.map.bounds, w = this.wave;
    const people = this.peoplePos();
    let pos = at;
    for (let i = 0; i < 16 && !pos; i++) {
      const a = Math.random() * Math.PI * 2, R = rand(22, 32);
      const x = clamp(Math.cos(a) * R, b.minX + 2, b.maxX - 2), z = clamp(Math.sin(a) * R, b.minZ + 2, b.maxZ - 2);
      if (people.some((p) => Math.hypot(p.x - x, p.z - z) < 15)) continue;
      if (G.map.near(x - 0.6, 0.1, z - 0.6, x + 0.6, 1.5, z + 0.6).some((c) => x > c.min.x - 0.5 && x < c.max.x + 0.5 && z > c.min.z - 0.5 && z < c.max.z + 0.5)) continue;
      pos = new THREE.Vector3(x, 0, z);
    }
    if (!pos) return false;
    // they get worse every wave: more runners, more helmets and vests, faster, harder hitting, tougher
    // acid zombies (from wave 2): slow and bloated, and they burst into acid when they die
    const acid = !kind && w >= 2 && Math.random() < Math.min(0.2, 0.07 + 0.015 * w);
    const runner = !kind && !acid && w >= 2 && Math.random() < Math.min(0.55, 0.1 * (w - 1)) * (minion ? 0.6 : 1);
    // elites: crawlers from wave 4, screamers from wave 5 (two at most at a time), riot shields from wave 7
    let elite = kind;
    if (!elite && !acid && !runner && !minion) {
      const screamers = [...this.zs].filter((z) => z.elite === 'scream' && z.health.alive).length;
      const em = this.bloodMoon ? BLOOD.elite : 1;
      if (w >= 4 && Math.random() < Math.min(0.16, 0.05 + 0.01 * w) * em) elite = 'crawl';
      else if (w >= 5 && screamers < 2 && Math.random() < Math.min(0.11, 0.03 + 0.007 * w) * em) elite = 'scream';
      else if (w >= 7 && Math.random() < Math.min(0.16, 0.04 + 0.009 * w) * em) elite = 'riot';
    }
    // (screamers and crawlers go bare: you can see what they are)
    const plain = elite === 'scream' || elite === 'crawl';
    const helmet = elite === 'riot' || (w >= 3 && !plain && Math.random() < Math.min(0.55, 0.09 * (w - 2)));
    const vest = w >= 3 && !plain && Math.random() < Math.min(0.65, 0.11 * (w - 2));
    const yaw = Math.atan2(-pos.x, -pos.z);
    const r = G.ragdolls.spawn([pos.x, 0, pos.z], yaw, { zombie: true, armor: { helmet, vest, shield: elite === 'riot' } });
    const br = r.brain;
    br.sight = 400;
    br.chaseMul = (runner ? rand(2.6, 3.0) + Math.min(0.4, 0.04 * w) : rand(1.5, 1.8) + Math.min(0.7, 0.06 * w)) * (this.bloodMoon ? BLOOD.speed : 1);
    br.dmgMul = Math.min(2.6, 1.15 + 0.11 * (w - 1));
    br.cdMul = Math.max(0.55, 1 - 0.04 * (w - 1));          // and attack more often
    // headshots are the way to put them down; the body takes a lot more punishment, more each wave
    r.health.bodyDeath = Math.min(560, 260 + 30 * (w - 1));
    r.health.bodyResist = 0.5;
    r.vs = { born: this.time, runner, hitPts: 0, minion };
    if (runner) r.name = r.name.replace('Zombie', 'Runner');
    if (acid) {
      makeAcid(r);
      r.name = r.name.replace('Zombie', 'Acid Zombie');
      br.chaseMul *= 0.85;
      r.health.bodyDeath *= 0.6;
    }
    if (elite) {
      makeElite(r, elite);
      r.name = r.name.replace('Zombie', ELITE_NAMES[elite]);
      if (elite === 'crawl') {
        // down in the grass from the start, and quick on its arms
        br.crawler = true; br.crawlMul = rand(2.1, 2.5) + Math.min(0.4, 0.03 * w);
        r.health.bodyDeath *= 0.75;
        br.fall();
      } else if (elite === 'scream') {
        br.screamer = true; br.chaseMul = rand(1.15, 1.35);
        r.health.bodyDeath *= 0.7;
        r.vs.screamCd = rand(3, 6);
      } else if (elite === 'riot') br.chaseMul *= 0.8;
    }
    this.wrapHealth(r);
    this.zs.add(r);
    return true;
  }

  /** Melee, blunt hits and blasts: remember who did it (for the kill). */
  wrapHealth(r) {
    const h = r.health;
    for (const f of ['punch', 'blunt', 'cut', 'saw']) {
      const orig = h[f];
      if (typeof orig !== 'function') continue;
      h[f] = function (...a) { r.lastBy = WORLD.actor || 0; return orig.apply(this, a); };
    }
  }

  hookZombieHits() {
    if (this.hooked) return;
    this.hooked = true;
    const B = this.G.ballistics;
    const prev = B.onRagdollHit;
    B.onRagdollHit = (r, b, res, partName) => {
      prev?.(r, b, res, partName);
      if (!this.active || !this.host || !r.vs || !r.health.alive || (this.phase !== 'wave' && this.phase !== 'boss')) return;
      if (r.vs.hitPts >= HIT_PTS_MAX) return;
      r.vs.hitPts += HIT_PTS;
      this.addPts(b.owner || this.me(), HIT_PTS * (this.bloodMoon ? BLOOD.pts : 1));
    };
  }

  addPts(id, n, popText = null) {
    this.pts[id] = (this.pts[id] || 0) + n;
    this.dirty = true;
    if (popText) this.sendPop(id, popText, n >= 40 ? 'big' : '');
  }

  sendPop(id, text, kind = '') {
    if (id === this.me()) this.pop(text, kind);
    else this.G.net.sendTo(id, { pop: text, k: kind });
  }

  peoplePos() {
    const G = this.G, out = [];
    if (!G.vitals.dead) out.push(G.player.pos);
    for (const f of G.net.friendInfos()) if (f.alive) out.push(f.pos);
    return out;
  }

  everyoneDown() {
    const G = this.G;
    if (!G.vitals.dead) return false;
    return G.net.friendInfos().every((f) => !f.alive);
  }

  updateHost(dt) {
    const G = this.G;
    if (this.phase === 'prep') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave(1);
    } else if (this.phase === 'wave') {
      // spawning (a few at a time, never more than the cap at once)
      let alive = 0;
      for (const z of this.zs) if (z.health.alive && !z.removed) alive++;
      this.spawnT -= dt;
      if (this.toSpawn > 0 && this.spawnT <= 0 && alive < this.aliveCap()) {
        if (this.spawnZombie()) { this.toSpawn--; alive++; }
        this.spawnT = rand(0.5, 1.1) * (alive < 4 ? 0.6 : 1);
      }
      this.checkZombies(dt);
      // supply drops
      this.nextCrate -= dt;
      if (this.nextCrate <= 0) { this.nextCrate = rand(55, 85); this.dropCrate(); }
      if (this.toSpawn === 0 && !this.obj?.holding() && ![...this.zs].some((z) => z.health.alive && !z.removed)) this.endWave();
      else if (this.everyoneDown()) { this.setPhase('over'); this.dirty = true; }
    } else if (this.phase === 'boss') {
      this.checkZombies(dt);
      this.nextCrate -= dt;
      if (this.nextCrate <= 0) { this.nextCrate = rand(30, 45); this.dropCrate(); }
      if (this.bossEndT >= 0) { this.bossEndT -= dt; if (this.bossEndT < 0) this.endWave(); }
      else if (this.everyoneDown()) { this.setPhase('over'); this.dirty = true; }
    } else if (this.phase === 'break') {
      this.timer -= dt;
      this.checkZombies(dt);
      const ids = this.players();
      if (ids.every((id) => this.ready.has(id))) this.timer = Math.min(this.timer, 3);
      if (this.timer <= 0) this.startWave(this.wave + 1);
    }
    // crates fall, land and expire
    for (const c of [...this.crates]) {
      if (!c.landed) { c.y = Math.max(0, c.y - CRATE_FALL * dt); if (c.y <= 0) { c.landed = true; c.t = 0; this.dirty = true; } }
      else { c.t += dt; if (c.t > CRATE_LIFE) { this.crates = this.crates.filter((x) => x !== c); this.dirty = true; } }
    }
    this.sendT -= dt;
    if (this.dirty || this.sendT <= 0) { this.broadcast(); this.dirty = false; this.sendT = 1; }
  }

  /** Host: screamers that can see someone stop and shriek, and the zombies around them go wild. */
  updateScreamers(dt) {
    for (const r of this.zs) {
      const br = r.brain;
      if (!br?.screamer || !r.health.alive || r.removed) continue;
      r.vs.screamCd -= dt;
      if (r.vs.screamCd > 0 || br.state !== 'stand' || !br.prey || br.screamT > 0) continue;
      const p = r.parts.chest.body.position;
      if (Math.hypot(br.preyPos.x - p.x, br.preyPos.z - p.z) > SCREAM.range) continue;
      r.vs.screamCd = rand(...SCREAM.every);
      br.screamT = SCREAM.time;
      const at = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
      this.screamFx(at, r);
      if (this.G.net.host) this.G.net.emit({ t: 'vs', fx: 'scream', p: at });
      this.callHorde(p);
    }
  }

  /** Host: a scream carries: two or three more of the dead come running out of the fog at it. */
  callHorde(p) {
    if (this.phase !== 'wave') return;
    let alive = 0;
    for (const z of this.zs) if (z.health.alive && !z.removed) alive++;
    const n = Math.min(2 + (Math.random() < 0.5 ? 1 : 0), this.aliveCap() + 2 - alive);
    const bd = this.G.map.bounds, people = this.peoplePos();
    let came = 0;
    for (let i = 0, tries = 0; i < n && tries < 20; tries++) {
      const a = Math.random() * Math.PI * 2, R = rand(16, 22);
      const x = clamp(p.x + Math.cos(a) * R, bd.minX + 2, bd.maxX - 2), z = clamp(p.z + Math.sin(a) * R, bd.minZ + 2, bd.maxZ - 2);
      if (people.some((q) => Math.hypot(q.x - x, q.z - z) < 12) || this.blocked(x, z, 0.6)) continue;
      i++;
      if (this.spawnZombie({ at: new THREE.Vector3(x, 0, z) })) {
        came++;
        const r = [...this.zs].pop();
        if (r?.brain) { r.brain.rage = SCREAM.rage; enrage(r); }
      }
    }
    if (came) for (const id of this.players()) this.sendPop(id, `The scream called ${came} more`, 'info');
  }

  /** Every game: the shriek, and red eyes on the zombies it reached (the host also makes them faster). */
  screamFx(p, from = null) {
    const G = this.G;
    const d = Math.hypot(G.player.pos.x - p[0], G.player.pos.z - p[2]);
    G.audio.play('scream', clamp(1.3 - d / 30, 0.25, 1));
    if (d < SCREAM.radius + 4 && !this.screamTold) { this.screamTold = true; this.pop('A screamer is riling them up: kill it first', 'big'); }
    for (const z of G.ragdolls.list) {
      if (!z.zombie || z === from || z.removed || !z.health.alive) continue;
      const q = z.parts.chest.body.position;
      if (Math.hypot(q.x - p[0], q.z - p[2]) > SCREAM.radius) continue;
      enrage(z);
      if (this.host && z.brain) z.brain.rage = SCREAM.rage;
    }
  }

  /** Kills (and who gets them), and clearing away the bodies so the field stays fast. */
  checkZombies(dt = 0) {
    const G = this.G, me = this.me();
    if (dt) this.updateScreamers(dt);
    const cam = G.camera;
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _f.setFromProjectionMatrix(_pm);
    const dead = [];
    for (const z of [...this.zs]) {
      if (z.removed || !G.ragdolls.list.includes(z)) { this.zs.delete(z); continue; }
      if (z.health.alive) {
        // lost: stuck far away from everyone for a long time, or fell out of the world
        const p = z.parts.pelvis.body.position;
        if (p.y < -5 || (this.time - z.vs.born > 100 && !this.peoplePos().some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30))) {
          G.ragdolls.remove(z); this.zs.delete(z);
          if (this.phase === 'wave') this.toSpawn++;
        }
        continue;
      }
      if (!z.vs.dead) {
        z.vs.dead = this.time;
        if (!z.vs.noPts) {
          const by = z.lastBy || me;
          const head = HEAD_CAUSES.includes(z.health.deathCause);
          const n = ((head ? KILL_HEAD : KILL_BODY) + (z.elite ? 30 : 0)) * (this.bloodMoon ? BLOOD.pts : 1);
          this.kills[by] = (this.kills[by] || 0) + 1;
          this.addPts(by, n, z.elite ? `${ELITE_NAMES[z.elite]} +${n}` : head ? `Headshot +${n}` : `Kill +${n}`);
        }
        if (!z.vs.minion) this.left = Math.max(0, this.left - 1);
        this.dirty = true;
        if (z.acid) { this.acidBurst(z); continue; }
      }
      dead.push(z);
    }
    // bodies: gone once nobody's looking (or after a while anyway); never more than 6 lying around
    dead.sort((a, b) => a.vs.dead - b.vs.dead);
    for (let i = 0; i < dead.length; i++) {
      const z = dead[i], age = this.time - z.vs.dead;
      const p = z.parts.pelvis.body.position;
      const seen = _f.containsPoint(_v.set(p.x, p.y, p.z)) && _v.distanceTo(G.player.pos) < 40;
      if ((age > 9 && !seen) || age > 24 || dead.length - i > 6) { G.ragdolls.remove(z); this.zs.delete(z); }
    }
  }

  /** Host: an acid zombie died. It bursts: the body is gone, the acid splashes and stays a while. */
  acidBurst(z) {
    const G = this.G;
    const p = z.parts.chest.body.position;
    const x = +p.x.toFixed(2), zz = +p.z.toFixed(2);
    // the splash burns whoever is right there
    for (const q of this.peopleList()) {
      const d = Math.hypot(q.pos.x - x, q.pos.z - zz);
      if (d > ACID_POOL.radius) continue;
      const dmg = 14 * (1 - d / ACID_POOL.radius) + 4;
      if (q.me) G.vitals.hurt(dmg, { kind: 'acid' });
      else G.net.hurtFriend(q.id, dmg, { kind: 'acid', from: new THREE.Vector3(x, 1, zz) });
    }
    G.ragdolls.remove(z); this.zs.delete(z);
    this.acid.burst(x, zz);
    if (G.net.host) G.net.emit({ t: 'vs', fx: 'acid', p: [x, zz] });
  }

  /** Everyone still standing: { id, pos, me }. */
  peopleList() { return this.brute.people(); }

  dropCrate() {
    const G = this.G, b = G.map.bounds;
    const people = this.peoplePos();
    if (!people.length) return;
    const near = people[Math.floor(Math.random() * people.length)];
    // somewhere open on the ground (not on a roof or inside a wall)
    let x = 0, z = 0;
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, d = rand(7, 16);
      x = clamp(near.x + Math.cos(a) * d, b.minX + 3, b.maxX - 3); z = clamp(near.z + Math.sin(a) * d, b.minZ + 3, b.maxZ - 3);
      if (!this.blocked(x, z, 1.2) && G.map.groundAt(x, z, 50) < 0.3) break;
    }
    this.crates.push({ id: this.crateId++, x, z, y: 30, landed: false, t: 0, yaw: rand(0, Math.PI) });
    for (const id of this.players()) this.sendPop(id, 'Supply drop incoming', 'info');
    this.dirty = true;
  }

  /** Someone opened a crate: points, or a roll on their own loot table. */
  openCrate(pid, id) {
    const c = this.crates.find((x) => x.id === id);
    if (!c || !c.landed) return;
    this.crates = this.crates.filter((x) => x !== c);
    this.dirty = true;
    if (Math.random() < 0.15) { this.addPts(pid, 100, 'Supply crate: +100 points'); return; }
    if (pid === this.me()) this.loot(); else this.G.net.sendTo(pid, { crate: 1 });
  }

  broadcast() {
    if (!this.G.net.host) return;
    this.G.net.emit({ t: 'vs', s: this.state() });
  }

  state() {
    return {
      gid: this.gid, ph: this.phase, w: this.wave, tm: +this.timer.toFixed(1), l: this.left,
      pts: this.pts, k: this.kills, rd: [...this.ready],
      cr: this.crates.map((c) => [c.id, +c.x.toFixed(2), +c.z.toFixed(2), +c.y.toFixed(2), c.landed ? 1 : 0, +c.yaw.toFixed(2)]),
      gd: this.G.gadgets.list.map((g) => this.G.gadgets.record(g)),
      bs: this.phase === 'boss' ? this.bossInfo : null, mn: this.minionsAlive(), bm: this.bloodMoon ? 1 : 0,
      ob: this.obj?.record() || null, won: this.won ? 1 : 0,
    };
  }

  // ================================================================ friends: the host's state
  /** A friend's game: the host's VS state (and now and then the whole thing again). */
  onState(s) {
    const G = this.G;
    if (!this.active) { this.enter(); this.onFriendEnter?.(); }
    this.fromHost = true;
    if (s.gid !== this.seenGid) { this.seenGid = s.gid; this.resetLoadout(); }
    this.wave = s.w; this.timer = s.tm; this.left = s.l;
    this.bloodMoon = !!s.bm;
    this.pts = s.pts || {}; this.kills = s.k || {}; this.ready = new Set(s.rd || []);
    this.bossInfo = s.bs || this.bossInfo; this.minionCount = s.mn || 0;
    this.crates = (s.cr || []).map(([id, x, z, y, landed, yaw]) => ({ id, x, z, y, landed: !!landed, yaw }));
    // gadgets: add the ones we don't have, drop the ones that are gone
    const gd = s.gd || [];
    const have = new Set(gd.map((g) => g.id));
    for (const g of [...G.gadgets.list]) if (!have.has(g.id)) G.gadgets.remove(g);
    for (const r of gd) {
      const g = G.gadgets.byId(r.id);
      if (g) G.gadgets.sync(g, r);
      else G.gadgets.place(r.k, new THREE.Vector3(...r.p), r.y, { id: r.id, owner: r.o, ammo: r.a, hp: r.h });
    }
    this.won = !!s.won;
    this.obj?.apply(s.ob);
    if (s.ph !== this.phase) this.setPhase(s.ph);
    this.updatePowerPresence();
  }

  /** Every 'vs' event from the host: the state, the boss's moves, effects. */
  onVs(e) {
    if (e.s) this.onState(e.s);
    else if (e.b) this.brute?.onNet(e.b);
    else if (e.st) this.stalker?.onNet(e.st);
    else if (e.tk) this.tank?.onNet(e.tk);
    else if (e.fx === 'rise' && this.active) this.riseFx(e.p || []);
    else if (e.fx === 'slam' && this.active) this.brute?.slamFx(new THREE.Vector3(e.p[0], 0, e.p[1]));
    else if (e.fx === 'land' && this.active) this.stalker?.landFx(new THREE.Vector3(e.p[0], e.p[1], e.p[2]));
    else if (e.fx === 'acid' && this.active) this.acid?.burst(e.p[0], e.p[1]);
    else if (e.fx === 'scream' && this.active) this.screamFx(e.p);
    else if (e.fx === 'power' && this.active) this.powerFx(e.id);
    else if (e.fx === 'gx' && this.active) this.G.gadgets.remoteFx(e.s, e.p, e.b);
  }

  /** The host's message to us alone. */
  onMine(m) {
    if (m.pop) this.pop(m.pop, m.k || '');
    if (m.give) this.give(SHOP_BY_ID[m.give]);
    if (m.crate) this.loot();
    if (m.deny) { this.G.audio.play('deny'); this.G.hud.toast(m.deny); }
    if (m.kb) this.brute?.knock(m.kb);
    if (m.rv) this.revives.receive(m.rv, m.by, m.hp);
    if (m.pw) this.powerGranted(m.pw);
  }

  /** Host: what a friend asked for. */
  onRequest(p, d) {
    if (!this.active) return;
    if (d.rv) {
      if (this.players().includes(d.rv.id) && (d.rv.k === 'syringe' || d.rv.k === 'bandage')) this.revives.deliver(d.rv.id, d.rv.k, p.id, d.rv.hp);
    } else if (d.power) {
      if (!this.powerHere() || !POWER_NAMES[d.power]) return;
      if ((this.pts[p.id] || 0) < POWER_COST) { this.G.net.sendTo(p.id, { deny: 'Not enough points' }); return; }
      this.pts[p.id] -= POWER_COST; this.dirty = true;
      this.G.net.sendTo(p.id, { pw: d.power });
      this.G.net.emit({ t: 'vs', fx: 'power', id: p.id });
      this.powerFx(p.id);
    } else if (d.buy) {
      const it = SHOP_BY_ID[d.buy];
      if (!it || this.phase !== 'break') return;
      if ((this.pts[p.id] || 0) < it.cost) { this.G.net.sendTo(p.id, { deny: 'Not enough points' }); return; }
      this.pts[p.id] -= it.cost; this.dirty = true;
      this.G.net.sendTo(p.id, { give: it.id });
    } else if (d.open) this.openCrate(p.id, d.open);
    else if (d.bm) { if (this.boss?.alive) this.boss.damage(clamp(+d.bm.a || 0, 0, 60), d.bm.z === 'head' ? 'head' : 'body', p.id); }
    else if (d.ready) { if (this.phase === 'break') { this.ready.add(p.id); this.dirty = true; } }
    else if (d.place) {
      const v = new THREE.Vector3(...d.place.p);
      if (GADGET_KINDS.includes(d.place.k)) this.G.gadgets.place(d.place.k, v, d.place.y, { owner: p.id });
      this.dirty = true;
    }
  }

  // ================================================================ buying and loot (each player's own)
  buy(id) {
    const it = SHOP_BY_ID[id];
    if (!it || this.phase !== 'break') return;
    if (it.tool && !it.stack && this.owned.has(it.tool)) return;
    if (it.perk && this.perks.has(it.perk)) return;
    if (it.wb && (this.benched.has(it.wb) || !this.owned.has(it.gun))) return;
    const pts = this.pts[this.me()] || 0;
    if (pts < it.cost) { this.G.audio.play('deny'); return; }
    if (this.host) { this.pts[this.me()] = pts - it.cost; this.dirty = true; this.give(it); }
    else { this.G.net.vsRequest({ buy: id }); this.pts[this.me()] = pts - it.cost; }   // shown at once; the host's state confirms it
    this.G.audio.play('buy');
    this.renderShop();
  }

  give(it) {
    if (!it) return;
    const G = this.G, V = G.vitals;
    if (it.ammo) AMMO.give(it.ammo[0], it.ammo[1]);
    if (it.tool && !this.owned.has(it.tool)) {
      this.owned.add(it.tool);
      G.toolbox.refreshAllowed();
      G.toolbox.addToBar(it.tool);
    }
    if (it.heal) { if (!V.dead) { V.hp = Math.min(V.max, V.hp + it.heal); V.lagHp = V.hp; } G.audio.play('bandage'); }
    if (it.armor) { V.armor = Math.min(100, V.armor + it.armor); G.audio.play('clink'); }
    if (it.kit && (it.kit === 'syringe' || this.revives.coop)) { this.revives.kit[it.kit]++; this.revives.renderKit(); if (it.kit === 'syringe') G.audio.play('inject', 0.6); }
    if (it.wb && !this.benched.has(it.wb)) {
      this.benched.add(it.wb);
      applyUpgrade(G.tools.find((t) => t.name === it.gun), it.up);
      G.audio.play('magIn');
      this.pop(`Workbench: ${it.name}`, 'big');
    }
    if (it.perk && !this.perks.has(it.perk)) {
      this.perks.add(it.perk);
      this.applyPerks();
      G.audio.play('perk');
      this.pop(`Perk: ${it.name}`, 'big');
    }
    this.renderShop();
  }

  /** What's in a crate for me: mostly ammo for what I carry, sometimes a grenade, armour or a gun. */
  loot() {
    const G = this.G, V = G.vitals;
    const types = [...new Set([...this.owned].map((t) => AMMO_OF[t]).filter(Boolean))];
    const got = [];
    const r = Math.random();
    if (r < 0.06) {
      const guns = ['w_smg', 'w_rifle', 'w_autoshotgun', 'w_shotgun', 'w_sniper'].map((i) => SHOP_BY_ID[i]).filter((i) => !this.owned.has(i.tool));
      if (guns.length) { const g = guns[Math.floor(Math.random() * guns.length)]; this.give(g); got.push(g.name); }
    } else if (r < 0.3) { V.armor = Math.min(100, V.armor + 40); got.push('armour +40'); }
    else if (r < 0.45) {
      const k = Math.random(), it = k < 0.5 ? SHOP_BY_ID.g_grenade : k < 0.7 ? SHOP_BY_ID.g_molotov : k < 0.85 ? SHOP_BY_ID.g_flash : SHOP_BY_ID.g_sticky;
      this.give(it); got.push(it.name.replace(' ×2', '').toLowerCase().replace(/^/, '2 '));
    }
    else if (r < 0.55) { this.give({ ...SHOP_BY_ID.g_mine, ammo: ['mine', 1] }); got.push('a mine'); }
    else if (r < 0.7) { if (!V.dead) V.hp = Math.min(V.max, V.hp + 40); got.push('bandages +40'); if (this.revives.coop) { this.revives.kit.bandage++; this.revives.renderKit(); } }
    else if (r < 0.8 && this.revives.coop) { this.revives.kit.syringe++; this.revives.renderKit(); got.push('a revive syringe'); }
    // and ammo, always
    const pick = types.sort(() => Math.random() - 0.5).slice(0, 2);
    const more = this.perks.has('p_scav') ? 1.5 : 1;
    for (const t of pick) { const n = Math.round(CRATE_AMMO[t] * more); AMMO.give(t, n); got.push(`${n} ${{ pistol: '.45', rifle: '5.56', sniper: '7.62', shells: 'shells', arrow: 'arrows', ball: 'balls', fuel: 'fuel', bolt: 'bolts', dart: 'darts' }[t] || t}`); }
    G.audio.play('magIn');
    this.pop(`Crate: ${got.join(', ')}`, 'info');
  }

  sayReady() {
    if (this.phase !== 'break') return;
    const me = this.me();
    if (this.ready.has(me)) return;
    this.ready.add(me);
    if (this.host) this.dirty = true; else this.G.net.vsRequest({ ready: 1 });
    this.G.audio.play('click');
    this.pop(this.players().length > 1 ? 'Ready: waiting for the others' : 'Ready', 'info');
    this.closeShop();
  }

  // ================================================================ the shop
  openShop() {
    if (this.shopOpen || this.phase !== 'break') return;
    this.shopOpen = true;
    this.ui.shop.classList.remove('hidden');
    this.renderShop();
    this.G.setOverlay(true);
    this.G.audio.play('click');
  }

  closeShop() {
    if (!this.shopOpen) return;
    this.shopOpen = false;
    this.ui.shop.classList.add('hidden');
    this.G.setOverlay(false);
  }

  renderShop() {
    if (!this.shopOpen) return;
    const u = this.ui.shop, pts = this.pts[this.me()] || 0;
    u.querySelector('.vs-wallet b').textContent = fmt(pts);
    for (const b of u.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.cat === this.cat);
    const coop = this.players().length > 1;
    const items = SHOP.filter((i) => i.cat === this.cat && (coop || !i.coop) && (!i.wb || this.owned.has(i.gun)));
    if (this.cat === 'bench' && !items.some((i) => i.gun !== 'M1911')) items.push({ note: true });
    u.querySelector('.vs-items').innerHTML = items.map((i) => {
      if (i.note) return '<div class="vs-item note"><div><b>More parts</b><p>Buy an SMG, the Assault Rifle or the Combat Shotgun and their parts show up here.</p></div></div>';
      const owned = (i.tool && !i.stack && this.owned.has(i.tool)) || (i.perk && this.perks.has(i.perk)) || (i.wb && this.benched.has(i.wb));
      const kit = this.revives.kit;
      const have = i.ammo ? ` <em>you have ${AMMO.count(i.ammo[0])}</em>` : i.armor ? ` <em>armour ${Math.round(this.G.vitals.armor)}</em>` : i.kit === 'syringe' ? ` <em>you have ${kit.syringe}</em>` : i.heal ? ` <em>health ${Math.ceil(this.G.vitals.hp)}${coop ? `, ${kit.bandage} roll${kit.bandage === 1 ? '' : 's'}` : ''}</em>` : '';
      const label = owned ? (i.wb ? 'Fitted' : 'Owned') : pts < i.cost ? 'Not enough' : 'Buy';
      const icon = i.perk ? `<i class="vs-perk-ic">${i.icon}</i>` : i.kit === 'syringe' ? '<i class="vs-syr-ic"></i>' : '';
      return `<div class="vs-item${owned ? ' owned' : ''}${i.perk ? ' perk' : ''}">${icon}<div><b>${esc(i.name)}</b><p>${esc(i.desc)}${have}</p></div><button data-buy="${i.id}" ${owned || pts < i.cost ? 'disabled' : ''}><span>${fmt(i.cost)}</span>${label}</button></div>`;
    }).join('');
    u.querySelector('.vs-left').textContent = `Leaves in ${Math.ceil(this.timer)} s`;
  }

  // ================================================================ every frame, every game
  update(dt) {
    if (!this.active) return;
    const G = this.G;
    this.time += dt;
    if (this.host && this.phase !== 'off') this.updateHost(dt);
    else if (this.phase === 'prep' || this.phase === 'break') this.timer = Math.max(0, this.timer - dt);
    this.myPts = this.pts[this.me()] || 0;
    if (this.phase === 'break' && G.input.wasPressed('KeyG') && !this.shopOpen) this.sayReady();
    if (this.host) this.minionCount = this.phase === 'boss' ? this.minionsAlive() : 0;
    this.brute?.update(dt);
    this.stalker?.update(dt);
    this.tank?.update(dt);
    this.obj?.update(dt);
    this.acid.update(dt);
    this.revives.update(dt);
    if (this.bloodMoon && this.phase === 'wave' && (this.bloodEyeT = (this.bloodEyeT || 0) - dt) <= 0) {
      this.bloodEyeT = 0.5;
      for (const r of G.ragdolls.list) if (r.zombie && !r.removed && r.health.alive && (!r.raging || r.rageT < 1)) enrage(r, 1.5);
    }
    for (const r of G.ragdolls.list) if (r.raging) updateRage(r, dt);
    // back up (or out): your fists and blades come back to the bar
    if (this.wasDowned && !G.vitals.downed && this.barSaved) {
      G.toolbox.bar = this.barSaved; this.barSaved = null;
      G.toolbox.refreshAllowed();
    }
    this.wasDowned = G.vitals.downed;
    this.updatePerks(dt);
    this.updatePower(dt);
    this.updateMerchant(dt);
    this.updateCrates(dt);
    this.smoke.update(dt);
    // your flashlight (it's dark out here)
    const cam = G.camera;
    this.flash.intensity = (G.vitals.dead && !G.vitals.downed) || G.titleMode() ? 0 : 38 * (this.sky ? clamp((this.sky.darkness - 0.15) / 0.5, 0, 1) : 1);
    this.flash.position.copy(cam.position).add(_v.set(0.15, -0.12, 0).applyQuaternion(cam.quaternion));
    this.flashTarget.position.copy(cam.position).add(_v.set(0, 0, -10).applyQuaternion(cam.quaternion));
    if (this.shopOpen && (this.shopT = (this.shopT || 0) + dt) > 0.5) { this.shopT = 0; this.renderShop(); }
    this.renderHud();
  }

  // ---------------------------------------------------------------- the merchant
  updateMerchant(dt) {
    const G = this.G, m = this.merchant, cart = this.cart;
    const spot = G.map.def?.merchantSpot;
    if (!spot) return;
    const here = this.phase === 'break';
    // he walks in from the fog pushing his cart, and back out when the next wave starts
    const from = new THREE.Vector3(...(this.G.map.def?.merchantFrom || [-30, 0, -26])), to = new THREE.Vector3(...spot.pos);
    const prev = this.mState;
    if (here && (prev === 'away' || prev === 'leaving')) { this.mState = 'arriving'; this.mT = prev === 'leaving' ? 1 - Math.min(1, this.mT) : 0; m.root.visible = cart.root.visible = true; }
    if (!here && (prev === 'arriving' || prev === 'here')) { this.mState = 'leaving'; this.mT = prev === 'arriving' ? 1 - Math.min(1, this.mT) : 0; this.closeShop(); this.removeMerchantInteract(); }
    if (this.mState === 'away') return;
    let u = 1;
    if (this.mState === 'arriving') { this.mT += dt / 7; u = Math.min(1, this.mT); if (u >= 1) { this.mState = 'here'; this.addMerchantInteract(); } }
    else if (this.mState === 'leaving') { this.mT += dt / 7; u = 1 - Math.min(1, this.mT); if (this.mT >= 1) { this.mState = 'away'; m.root.visible = cart.root.visible = false; return; } }
    const walking = this.mState === 'arriving' || this.mState === 'leaving';
    const pos = from.clone().lerp(to, u * u * (3 - 2 * u));
    const dir = to.clone().sub(from).normalize();
    const go = this.mState === 'leaving' ? dir.clone().negate() : dir;     // the way he walks
    const face = (d) => Math.atan2(-d.x, -d.z);                             // the models face -Z
    if (walking || !this.cartSet) {
      cart.root.position.copy(pos).addScaledVector(go, 2.1);
      cart.root.rotation.y = face(go);
      this.cartSet = !walking;
    }
    // once there he steps out beside the cart and turns to whoever is closest
    const side = _v.set(-dir.z, 0, dir.x);
    const mp = walking ? pos : pos.clone().addScaledVector(dir, 1.2).addScaledVector(side, 1.2);
    let stepping = false;
    if (walking) m.root.position.copy(mp);
    else {
      const d = _v.copy(mp).sub(m.root.position).setY(0), len = d.length();
      if (len > 0.03) { stepping = true; m.root.position.addScaledVector(d, Math.min(1, (1.1 * dt) / len)); }
    }
    const P = G.player.pos;
    const want = walking ? face(go) : stepping ? face(_v.copy(mp).sub(m.root.position)) : face(_v.set(P.x - m.root.position.x, 0, P.z - m.root.position.z));
    m.root.rotation.y += Math.atan2(Math.sin(want - m.root.rotation.y), Math.cos(want - m.root.rotation.y)) * Math.min(1, dt * 4);
    const t = this.time;
    const moving = walking || stepping;
    m.body.position.y = moving ? Math.abs(Math.sin(t * 6)) * 0.04 : Math.sin(t * 1.5) * 0.008;
    m.body.rotation.z = moving ? Math.sin(t * 6) * 0.03 : 0;
    m.lantern.rotation.z = Math.sin(t * (moving ? 6 : 1.3)) * (moving ? 0.25 : 0.06);
    for (const w of cart.wheels) w.rotation.x -= (walking ? 1 : 0) * dt * 2.2;
    const glow = this.mState === 'away' ? 0 : 1;
    m.light.intensity = 5 * glow * (0.9 + 0.1 * Math.sin(t * 11));
    cart.light.intensity = 6 * glow;
  }

  addMerchantInteract() {
    const G = this.G;
    if (this.mInteract) return;
    const meshes = [];
    this.merchant.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    this.cart.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    this.mInteract = {
      meshes,
      prompt: () => (this.phase === 'break' ? 'Trade with the merchant' : ''),
      press: () => this.openShop(),
    };
    for (const m of meshes) m.userData.interact = this.mInteract;
    G.map.interactables.push(this.mInteract);
  }

  removeMerchantInteract() {
    if (!this.mInteract) return;
    const list = this.G.map.interactables, i = list.indexOf(this.mInteract);
    if (i >= 0) list.splice(i, 1);
    for (const m of this.mInteract.meshes) delete m.userData.interact;
    this.mInteract = null;
  }

  // ---------------------------------------------------------------- the supply crates
  updateCrates(dt) {
    const G = this.G;
    const ids = new Set(this.crates.map((c) => c.id));
    for (const [id, v] of this.views) {
      if (!ids.has(id) && !v.opening) {
        // opened (or gone): the lid flips up, then it fades out
        v.opening = 0;
        this.removeCrateBits(v);
        G.audio.play('door');
      }
    }
    for (const c of this.crates) {
      let v = this.views.get(c.id);
      if (!v) v = this.makeView(c);
      // friends: keep falling between the host's updates
      if (!this.host && !c.landed) c.y = Math.max(0.02, c.y - CRATE_FALL * dt);
      v.y += (c.y - v.y) * Math.min(1, dt * (this.host ? 30 : 4));
      if (!this.host && !c.landed) v.y = Math.min(v.y, c.y + 0.5);
      v.model.root.position.set(c.x, v.y, c.z);
      v.model.root.rotation.y = c.yaw;
      const sway = c.landed ? 0 : Math.sin(this.time * 1.3 + c.id) * 0.08;
      v.model.root.rotation.z = sway;
      if (c.landed && !v.landed) this.land(v, c);
      if (v.landed) {
        // the parachute folds down beside it, the flare smokes
        v.fold = Math.min(1, (v.fold || 0) + dt / 1.4);
        const ch = v.model.chute, f = v.fold * v.fold;
        // the canopy loses its air and crumples down beside the crate
        ch.scale.setScalar(Math.max(0.01, 1 - f));
        ch.position.set(v.fold * 1.2, 0, 0);
        ch.rotation.z = -v.fold * 1.2;
        if (v.fold >= 1) ch.visible = false;
        v.smokeT = (v.smokeT || 0) - dt;
        if (v.smokeT <= 0) {
          v.smokeT = 0.12;
          const fp = v.model.flare.getWorldPosition(_v);
          this.smoke.puff(fp, new THREE.Vector3(rand(-0.2, 0.2), rand(0.6, 1.1), rand(-0.2, 0.2)), { size: 0.25, grow: 2.4, life: 4.5, opacity: 0.4, color: 0xb83a2c });
        }
      }
    }
    for (const [id, v] of this.views) {
      if (v.opening === undefined) continue;
      v.opening += dt;
      v.model.lid.rotation.x = -Math.min(1.9, v.opening * 5);
      if (v.opening > 1.4) { this.dropView(v); this.views.delete(id); }
    }
    // the flare lights: the two newest landed crates
    const lit = [...this.views.values()].filter((v) => v.landed && v.opening === undefined).slice(-2);
    this.crateLights.forEach((L, i) => {
      const v = lit[i];
      L.intensity = v ? 7 * (0.8 + 0.2 * Math.sin(this.time * 17 + i)) : 0;
      if (v) L.position.copy(v.model.flare.getWorldPosition(_v)).y += 0.25;
    });
  }

  makeView(c) {
    const model = buildCrate();
    this.G.scene.add(model.root);
    const v = { id: c.id, model, y: c.y, landed: false };
    for (const m of [model.body]) { m.userData.surface = 'wood'; }
    this.views.set(c.id, v);
    return v;
  }

  land(v, c) {
    const G = this.G;
    v.landed = true;
    v.y = 0;
    G.audio.play('thud');
    G.gore.dust?.(new THREE.Vector3(c.x, 0.05, c.z), new THREE.Vector3(0, 1, 0), 14);
    // you bump into it, and press E on it
    v.collider = G.map.addCollider(new THREE.Vector3(c.x - 0.5, 0, c.z - 0.5), new THREE.Vector3(c.x + 0.5, 0.68, c.z + 0.5), { walk: true, surface: 'wood' });
    const meshes = [];
    v.model.root.traverse((o) => { if (o.isMesh && o.parent !== v.model.chute) meshes.push(o); });
    v.interact = {
      meshes,
      prompt: () => 'Open the supply crate',
      press: () => { if (this.host) this.openCrate(this.me(), c.id); else this.G.net.vsRequest({ open: c.id }); v.interact.enabled = false; },
    };
    for (const m of meshes) m.userData.interact = v.interact;
    G.map.interactables.push(v.interact);
  }

  removeCrateBits(v) {
    const G = this.G;
    if (v.collider) { G.map.removeCollider(v.collider); v.collider = null; }
    if (v.interact) {
      const i = G.map.interactables.indexOf(v.interact);
      if (i >= 0) G.map.interactables.splice(i, 1);
      v.interact = null;
    }
  }

  dropView(v) {
    this.removeCrateBits(v);
    this.G.scene.remove(v.model.root);
  }

  // ---------------------------------------------------------------- perks (each player's own)
  applyPerks() {
    const G = this.G, V = G.vitals, has = (id) => this.active && this.perks.has(id);
    const max = has('p_tough') ? 150 : 100;
    if (V.max !== max) {
      const up = max - V.max;
      V.max = max;
      V.hp = up > 0 && !V.dead ? V.hp + up : Math.min(V.hp, max);
      V.lagHp = V.hp;
    }
    if (this.active) V.regen = has('p_regen') ? 6 : 3;
    ClipPlayer.reloadMul = has('p_quick') ? 1.45 : 1;
    G.player.speedMul = has('p_fleet') ? 1.15 : 1;
    V.bleedMax = has('p_will') ? 70 : 40;
    const html = [...this.perks].map((id) => PERK_BY_ID[id]).filter(Boolean).map((p) => `<i title="${esc(p.name)}">${p.icon}</i>`).join('');
    if (this.ui.perks.innerHTML !== html) this.ui.perks.innerHTML = html;
    this.ui.perks.classList.toggle('hidden', !this.active || !this.perks.size);
  }

  updatePerks(dt) {
    const V = this.G.vitals;
    if (this.perks.has('p_plate') && !V.dead && V.sinceHurt > 6 && V.armor < 40) V.armor = Math.min(40, V.armor + dt * 4);
  }

  /** How much harder my shots hit (Hollow Points, a powered-up gun). */
  shotMul() {
    const t = this.G.toolbox.active;
    return (this.perks.has('p_hollow') ? 1.25 : 1) * (t?.power ? POWER_DAMAGE : 1);
  }

  /** A blade's hit on a boss (a powered-up blade hits harder). */
  meleeMul() { return this.G.toolbox.active?.power ? POWER_DAMAGE : 1; }

  /** How fast I get a friend up (Field Medic). */
  reviveMul() { return this.perks.has('p_medic') ? 2 : 1; }

  // ---------------------------------------------------------------- the Power Machine (every tenth wave)
  buildPower() {
    if (this.power) return;
    const G = this.G;
    this.power = buildPowerMachine();
    this.power.root.visible = false;
    this.power.root.position.set(...POWER_SPOT);
    this.power.root.rotation.y = Math.PI / 2;      // facing the middle of the field
    G.scene.add(this.power.root);
    this.powerOn = false; this.powerT = 0; this.powerFlash = 0;
  }

  powerHere() { return this.powerForce || (this.wave > 0 && this.wave % POWER_EVERY === 0 && (this.phase === 'wave' || this.phase === 'boss' || this.phase === 'break')); }

  /** Every game: it comes with a crack of lightning and goes when the next wave starts. */
  updatePowerPresence() {
    if (!this.power) return;
    const want = this.active && this.powerHere();
    if (want === this.powerOn) return;
    this.powerOn = want;
    const G = this.G, P = this.power;
    if (want) {
      const d = G.map.def || {};
      P.root.position.set(...(d.powerSpot || POWER_SPOT));
      P.root.rotation.y = d.powerYaw ?? Math.PI / 2;
      P.root.visible = true;
      this.powerFlash = 1; this.powerT = 0;
      G.audio.play('thunder', 1);
      const c = P.root.position;
      for (let i = 0; i < 10; i++) this.smoke.puff(new THREE.Vector3(c.x + rand(-1, 1), 0.3, c.z + rand(-1, 1)), new THREE.Vector3(rand(-1, 1), rand(0.5, 1.4), rand(-1, 1)), { size: 0.6, grow: 2.6, life: 2.6, opacity: 0.4, color: 0x6a5a80 });
      this.powerCol = G.map.addCollider(new THREE.Vector3(c.x - 0.55, 0, c.z - 0.85), new THREE.Vector3(c.x + 0.55, 2.2, c.z + 0.85), { surface: 'metal' });
      const meshes = [];
      P.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
      this.powerInteract = { meshes, prompt: () => this.powerPrompt(), press: () => this.usePower() };
      for (const m of meshes) m.userData.interact = this.powerInteract;
      G.map.interactables.push(this.powerInteract);
      if (this.phase === 'wave' || this.phase === 'boss') this.pop('The Power Machine is here', 'big');
    } else this.hidePower();
  }

  hidePower() {
    const G = this.G, P = this.power;
    this.powerOn = false;
    if (!P) return;
    P.root.visible = false;
    if (this.powerCol) { G.map.removeCollider(this.powerCol); this.powerCol = null; }
    if (this.powerInteract) {
      const i = G.map.interactables.indexOf(this.powerInteract);
      if (i >= 0) G.map.interactables.splice(i, 1);
      for (const m of this.powerInteract.meshes) delete m.userData.interact;
      this.powerInteract = null;
    }
  }

  powerPrompt() {
    const t = this.G.toolbox.active, name = t?.name;
    if (!t || !POWER_NAMES[name]) return 'Power Machine: hold a gun or a blade to power it up';
    if (t.power) return `Your ${POWER_NAMES[name]} is already powered up`;
    return `Power up the ${name} (${fmt(POWER_COST)} points)`;
  }

  usePower() {
    const G = this.G, t = G.toolbox.active, name = t?.name;
    if (!t || !POWER_NAMES[name] || t.power) { G.audio.play('deny'); return; }
    const pts = this.pts[this.me()] || 0;
    if (pts < POWER_COST) { G.audio.play('deny'); G.hud.toast(`The Power Machine wants ${fmt(POWER_COST)} points`); return; }
    if (this.host) {
      this.pts[this.me()] = pts - POWER_COST; this.dirty = true;
      this.powerGranted(name);
      if (G.net.host) G.net.emit({ t: 'vs', fx: 'power', id: this.me() });
      this.powerFx(this.me());
    } else { G.net.vsRequest({ power: name }); this.pts[this.me()] = pts - POWER_COST; }
  }

  /** My own game: the machine powered up my gun. Full of ammo again, too. */
  powerGranted(name) {
    const G = this.G, t = G.tools.find((x) => x.name === name);
    if (!t) return;
    powerUp(t);
    if (t.S?.mag !== undefined && t.mag !== undefined) t.mag = t.S.mag;
    const it = SHOP.find((i) => i.tool === name && i.ammo);
    if (it) AMMO.give(it.ammo[0], it.ammo[1] * 2);
    G.audio.play('powerUp', 1);
    this.banner(POWER_NAMES[name], `Your ${name} is powered up: it hits harder and reloads faster`, 3.6);
  }

  /** Every game: the machine at work (someone paid). */
  powerFx() {
    this.powerFlash = 1.6;
    const d = this.G.player.pos.distanceTo(this.power.root.position);
    this.G.audio.play('powerUp', Math.min(1, 12 / (d + 4)));
  }

  updatePower(dt) {
    const P = this.power;
    if (!P) return;
    pulsePower(this.G.tools, this.time);
    if (!P.root.visible) return;
    this.powerT += dt;
    this.powerFlash = Math.max(0, this.powerFlash - dt);
    const f = this.powerFlash;
    P.M.core.emissiveIntensity = 1.2 + Math.sin(this.time * 5) * 0.4 + f * 3;
    P.light.intensity = 5 + Math.sin(this.time * 7) * 1.2 + f * 18;
    // a crackling arc between the coils (wilder while it works)
    const pos = P.arc.geometry.attributes.position;
    const n = pos.count, jit = 0.04 + f * 0.1;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = -0.42 + 0.84 * u, y = 2.2 + Math.sin(u * Math.PI) * (0.18 + f * 0.1);
      pos.setXYZ(i, x + (i && i < n - 1 ? (Math.random() - 0.5) * jit : 0), y + (i && i < n - 1 ? (Math.random() - 0.5) * jit * 2 : 0), (Math.random() - 0.5) * jit);
    }
    pos.needsUpdate = true;
    P.arc.visible = Math.random() < 0.7 + f;
  }

  // ---------------------------------------------------------------- gadgets
  /** A mine or a sentry gun put down by you. */
  placeGadget(kind, pos, yaw) {
    const k = GADGET_KINDS.includes(kind) ? kind : 'sentry';
    if (this.host) { this.G.gadgets.place(k, pos, yaw, { owner: 0 }); this.dirty = true; }
    else this.G.net.vsRequest({ place: { k, p: [pos.x, pos.y, pos.z], y: yaw } });
  }

  /** The map was loaded again (by the host's game): the crates and gadgets went with it. */
  onMapLoaded(id) {
    if (!this.active) return;
    if (!this.G.map.def?.vs) { if (this.host) this.stop(); else this.onFriendLeave?.(); return; }
    for (const v of this.views.values()) this.dropView(v);
    this.views.clear();
    this.mInteract = null;
    this.mState = 'away'; this.cartSet = false; this.merchant.root.visible = this.cart.root.visible = false;
    this.powerCol = null; this.powerInteract = null; this.hidePower(); this.updatePowerPresence();
    this.acid?.clear();
  }
}
