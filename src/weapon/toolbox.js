import { settings } from '../settings.js';
import { ItemPreview } from '../ui/preview.js';

const $ = (id) => document.getElementById(id);

// Pictures of the items (used on the hotbar, and in the toolbox on the Low preset).
export const ICONS = {
  Flamethrower: `<svg viewBox="0 0 64 40"><rect x="4" y="12" width="12" height="18" rx="5" fill="currentColor" opacity=".7"/><path d="M16 18h30v-2h6v8h-6v-2H30l-3 3v6h-5v-6l-2-2h-4z" fill="currentColor"/><path d="M53 20c4-4 7-3 9-6-1 4 1 6-2 9-2 2-5 2-7 0z" fill="#ff8a30"/></svg>`,
  Crossbow: `<svg viewBox="0 0 64 40"><path d="M6 19h40v3H30l-4 4h-6l-3-4H6z" fill="currentColor"/><path d="M40 6c4 4 5 9 5 14s-1 10-5 14l-2-1c3-4 4-8 4-13s-1-9-4-13z" fill="currentColor"/><path d="M40 7L30 20l10 13" stroke="currentColor" stroke-width="1" fill="none" opacity=".7"/><path d="M28 20h32l-4-2v4z" fill="currentColor" opacity=".85"/></svg>`,
  'Gravity Gun': `<svg viewBox="0 0 64 40"><path d="M8 14h28l8-4h6v20h-6l-8-4H22l-4 8h-6l2-8H8z" fill="currentColor"/><path d="M50 10l10-3v4l-8 3zM50 30l10 3v-4l-8-3z" fill="#ff9a30"/><circle cx="57" cy="20" r="3" fill="#ff9a30"/></svg>`,
  'Tranquilizer Gun': `<svg viewBox="0 0 64 40"><path d="M6 16h40v-2h12v5H46v2H24l-3 3v7h-6v-7l-3-3H6z" fill="currentColor"/><path d="M48 16h8l4 1.5-4 1.5h-8z" fill="#3fa9ff"/></svg>`,
  'Pose Tool': `<svg viewBox="0 0 64 40"><circle cx="32" cy="7" r="4" fill="currentColor"/><path d="M32 12v13M20 14l12 4 12-4M32 25l-7 11M32 25l7 11" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" fill="none"/><circle cx="32" cy="18" r="13" stroke="#3fd6ff" stroke-width="1.5" fill="none" stroke-dasharray="3 3"/></svg>`,
  'Trap Kit': `<svg viewBox="0 0 64 40"><rect x="8" y="10" width="26" height="22" rx="2" fill="currentColor"/><path d="M34 21h6M40 21l4-6 4 12 4-6h6" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linejoin="round"/><path d="M11 30l3-8 3 8M18 30l3-10 3 10M25 30l3-8 3 8" fill="#000" opacity=".35"/></svg>`,
  Fists: `<svg viewBox="0 0 64 40"><rect x="10" y="12" width="18" height="18" rx="2" fill="currentColor"/><rect x="2" y="16" width="10" height="10" fill="currentColor" opacity=".75"/><rect x="36" y="10" width="18" height="18" rx="2" fill="currentColor"/><rect x="52" y="14" width="10" height="10" fill="currentColor" opacity=".75"/><path d="M14 17h10M14 21h10M40 15h10M40 19h10" stroke="#000" stroke-opacity=".35" stroke-width="1.5"/></svg>`,
  'Remington 870': `<svg viewBox="0 0 64 40"><path d="M2 15h30v-2h4v2h26v3H36v2h12v3H34l-2 2H22l-3 3-12 6-4-4 9-6v-3H2z" fill="currentColor"/><rect x="38" y="19" width="12" height="5" rx="1" fill="currentColor" opacity=".7"/></svg>`,
  'M24 Sniper': `<svg viewBox="0 0 64 40"><path d="M1 17h24v-2h22v2h16v2.5H47V21h-5l-3 3H27l-3 2-11 5-5-4 7-5H1z" fill="currentColor"/><rect x="24" y="9" width="17" height="5" rx="2" fill="currentColor"/><rect x="21" y="8" width="5" height="7" rx="1.5" fill="currentColor"/><rect x="39" y="8" width="5" height="7" rx="1.5" fill="currentColor"/><rect x="32" y="21" width="5" height="7" fill="currentColor" opacity=".7"/></svg>`,
  'Flintlock Musket': `<svg viewBox="0 0 64 40"><path d="M1 18h40l2-2h3l1 2h1v3H33l-3 1-5 3-14 8-5-5 11-6 2-1H1z" fill="currentColor"/><path d="M1 21.5h31" stroke="#000" stroke-opacity=".4" stroke-width="1"/><path d="M43 16l2-5 3 1-1 4" fill="currentColor" opacity=".85"/><rect x="5" y="17" width="2" height="5" fill="#fff" fill-opacity=".35"/><rect x="18" y="17" width="2" height="5" fill="#fff" fill-opacity=".35"/></svg>`,
  Grenade: `<svg viewBox="0 0 64 40"><circle cx="30" cy="24" r="13" fill="currentColor"/><rect x="25" y="6" width="10" height="7" fill="currentColor"/><path d="M35 8h6l3 6-2 12" stroke="currentColor" stroke-width="3" fill="none"/><circle cx="20" cy="10" r="5" stroke="currentColor" stroke-width="2" fill="none"/></svg>`,
  Molotov: `<svg viewBox="0 0 64 40"><path d="M27 4h8v9l5 6v17H22V19l5-6z" fill="currentColor"/><path d="M29 4c-1-3 4-3 3-0" stroke="currentColor" stroke-width="2" fill="none"/><path d="M33 1c3 2 1 4 3 5" stroke="currentColor" stroke-width="2" fill="none" opacity=".7"/><rect x="22" y="23" width="18" height="6" fill="#000" opacity=".3"/></svg>`,
  Flashbang: `<svg viewBox="0 0 64 40"><rect x="22" y="9" width="18" height="28" rx="3" fill="currentColor"/><rect x="24" y="5" width="14" height="5" fill="currentColor"/><path d="M38 7h5l2 5-2 16" stroke="currentColor" stroke-width="3" fill="none"/><circle cx="17" cy="9" r="5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M22 16h18M22 22h18M22 28h18" stroke="#000" stroke-opacity=".35" stroke-width="2"/></svg>`,
  'Sticky Bomb': `<svg viewBox="0 0 64 40"><ellipse cx="32" cy="30" rx="18" ry="6" fill="currentColor" opacity=".6"/><rect x="14" y="15" width="36" height="14" rx="4" fill="currentColor"/><rect x="24" y="9" width="16" height="7" rx="2" fill="currentColor"/><circle cx="44" cy="11" r="3" fill="#ff3020"/></svg>`,
  M1911: `<svg viewBox="0 0 64 40"><path d="M4 9h50l3 3v6H31l-2 3h-6l-3 15H8l5-18H4z" fill="currentColor"/></svg>`,
  Machete: `<svg viewBox="0 0 64 40"><path d="M2 27l7-5 4 4-6 6z" fill="currentColor"/><path d="M12 21L50 6c6-2 10 0 11 3-1 3-5 5-11 7L15 26z" fill="currentColor"/><path d="M15 26l35-10c4-1 8-3 10-6" stroke="#fff" stroke-opacity=".45" stroke-width="1.3" fill="none"/><rect x="9" y="19" width="4" height="10" rx="1" transform="rotate(-38 11 24)" fill="currentColor" opacity=".7"/></svg>`,
  Medkit: `<svg viewBox="0 0 64 40"><rect x="12" y="9" width="40" height="27" rx="5" fill="currentColor"/><path d="M25 9V5h14v4" stroke="currentColor" stroke-width="3" fill="none"/><path d="M32 15v15M24.5 22.5h15" stroke="#000" stroke-opacity=".5" stroke-width="4.5" stroke-linecap="round"/></svg>`,
  Defibrillator: `<svg viewBox="0 0 64 40"><rect x="4" y="10" width="18" height="16" rx="3" fill="currentColor"/><rect x="42" y="10" width="18" height="16" rx="3" fill="currentColor"/><rect x="10" y="26" width="6" height="10" rx="2" fill="currentColor" opacity=".7"/><rect x="48" y="26" width="6" height="10" rx="2" fill="currentColor" opacity=".7"/><path d="M34 6l-7 12h5l-2 10 8-13h-5z" fill="currentColor"/></svg>`,
  Grab: `<svg viewBox="0 0 64 40"><path d="M8 13h30v12H20l-3 11h-8l3-11H8z" fill="currentColor"/><rect x="38" y="15" width="8" height="8" fill="currentColor"/><path d="M46 12l10-4v4l-7 3zM46 26l10 4v-4l-7-3z" fill="currentColor"/><circle cx="52" cy="19" r="3" fill="#fff"/></svg>`,
  'Assault Rifle': `<svg viewBox="0 0 64 40"><path d="M2 16h8v-2h30v-2h4v2h18v3H44v3h-6l-1 3h-5l-2 9h-6l2-9h-3l-3 2H10l-2 4H2z" fill="currentColor"/><rect x="24" y="9" width="10" height="4" rx="1" fill="currentColor"/><path d="M30 22l4 9 5-1-3-8z" fill="currentColor" opacity=".75"/></svg>`,
  'Submachine Gun': `<svg viewBox="0 0 64 40"><path d="M8 13h36v2h12v3H44v4H30l-2 3h-5l-2 9h-6l2-9h-3l-2-1H8z" fill="currentColor"/><rect x="29" y="20" width="5" height="14" fill="currentColor" opacity=".75"/><path d="M8 15H2v6h6" stroke="currentColor" stroke-width="2" fill="none"/></svg>`,
  'Combat Shotgun': `<svg viewBox="0 0 64 40"><path d="M2 15h12v-2h22v-1h4v1h22v3H40v5H34l-2 3h-6l-3 9h-6l2-9h-3l-4 2H8l-3 3H2z" fill="currentColor"/><rect x="31" y="20" width="7" height="8" fill="currentColor" opacity=".75"/></svg>`,
  'Proximity Mine': `<svg viewBox="0 0 64 40"><ellipse cx="32" cy="26" rx="22" ry="8" fill="currentColor"/><rect x="10" y="18" width="44" height="8" fill="currentColor"/><ellipse cx="32" cy="18" rx="22" ry="7" fill="currentColor" opacity=".75"/><ellipse cx="32" cy="17" rx="9" ry="3" fill="#000" fill-opacity=".35"/><circle cx="48" cy="16" r="2" fill="#5f5"/></svg>`,
  Chainsaw: `<svg viewBox="0 0 64 40"><rect x="4" y="12" width="22" height="17" rx="4" fill="currentColor"/><path d="M6 12c0-6 8-8 14-7" stroke="currentColor" stroke-width="3" fill="none"/><rect x="25" y="16" width="36" height="9" rx="4.5" fill="currentColor" opacity=".8"/><path d="M27 15h33M27 26h33" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/><rect x="2" y="26" width="9" height="8" rx="2" fill="currentColor" opacity=".75"/></svg>`,
  Minigun: `<svg viewBox="0 0 64 40"><rect x="6" y="11" width="22" height="16" rx="3" fill="currentColor"/><path d="M28 13h33v2.6H28zM28 17.7h33v2.6H28zM28 22.4h33V25H28z" fill="currentColor"/><rect x="44" y="11" width="4" height="16" rx="1" fill="currentColor"/><path d="M12 11V6h12v5" stroke="currentColor" stroke-width="3" fill="none"/><rect x="10" y="27" width="10" height="9" rx="2" fill="currentColor" opacity=".75"/></svg>`,
  Bow: `<svg viewBox="0 0 64 40"><path d="M14 2c14 6 14 30 0 36" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M14 2v36" stroke="currentColor" stroke-width="1.2"/><path d="M10 20h46" stroke="currentColor" stroke-width="2.4"/><path d="M62 20l-8-4v8z" fill="currentColor"/><path d="M4 16l6 4-6 4" stroke="currentColor" stroke-width="2" fill="none"/></svg>`,
  Snowball: `<svg viewBox="0 0 64 40"><circle cx="32" cy="21" r="14" fill="currentColor"/><circle cx="27" cy="16" r="3" fill="#000" opacity=".15"/><circle cx="37" cy="25" r="2.4" fill="#000" opacity=".15"/><path d="M10 9l5 3M50 9l-5 3M10 33l5-3M54 33l-5-3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  'Map Editor': `<svg viewBox="0 0 64 40"><rect x="10" y="7" width="44" height="28" rx="4" fill="currentColor"/><rect x="15" y="11" width="34" height="20" rx="2" fill="#000" opacity=".35"/><path d="M24 26l8-10 8 10z" fill="currentColor"/><rect x="34" y="14" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 1.5"/><rect x="4" y="13" width="6" height="16" rx="2" fill="currentColor" opacity=".75"/><rect x="54" y="13" width="6" height="16" rx="2" fill="currentColor" opacity=".75"/></svg>`,
  'Sentry Gun': `<svg viewBox="0 0 64 40"><rect x="20" y="8" width="20" height="12" rx="2" fill="currentColor"/><path d="M40 11h20v2H40zM40 15h20v2H40z" fill="currentColor"/><rect x="27" y="20" width="6" height="6" fill="currentColor"/><path d="M30 26L18 38M30 26l12 12M30 26v12" stroke="currentColor" stroke-width="3"/></svg>`,
  Katana: `<svg viewBox="0 0 64 40"><path d="M2 33l9-6 2 2-8 7z" fill="currentColor"/><rect x="10" y="23" width="3" height="9" rx="1" transform="rotate(-45 11.5 27.5)" fill="currentColor"/><path d="M14 24C30 14 46 8 62 5c-14 6-30 13-46 22z" fill="currentColor"/></svg>`,
  'Baseball Bat': `<svg viewBox="0 0 64 40"><path d="M5 34l2-3 36-21c6-4 12-6 15-4s0 7-6 10L15 36l-4 1z" fill="currentColor"/><path d="M5 34l9-5" stroke="#000" stroke-opacity=".35" stroke-width="4"/><circle cx="5" cy="35" r="3" fill="currentColor"/></svg>`,
  Barricade: `<svg viewBox="0 0 64 40"><rect x="8" y="4" width="5" height="34" fill="currentColor" opacity=".7"/><rect x="51" y="4" width="5" height="34" fill="currentColor" opacity=".7"/><rect x="3" y="8" width="58" height="6" transform="rotate(-2 32 11)" fill="currentColor"/><rect x="5" y="17" width="55" height="6" transform="rotate(3 32 20)" fill="currentColor"/><rect x="3" y="26" width="58" height="6" transform="rotate(-1 32 29)" fill="currentColor"/></svg>`,
  Sandbags: `<svg viewBox="0 0 64 40"><g fill="currentColor"><ellipse cx="14" cy="32" rx="11" ry="5"/><ellipse cx="32" cy="32" rx="11" ry="5"/><ellipse cx="50" cy="32" rx="11" ry="5"/><ellipse cx="23" cy="23" rx="11" ry="5" opacity=".8"/><ellipse cx="41" cy="23" rx="11" ry="5" opacity=".8"/><ellipse cx="32" cy="14" rx="11" ry="5" opacity=".65"/></g></svg>`,
  'Spike Trap': `<svg viewBox="0 0 64 40"><rect x="4" y="30" width="56" height="6" rx="1" fill="currentColor"/><path d="M9 30l2-14 2 14zM18 30l2-17 2 17zM27 30l2-14 2 14zM36 30l2-17 2 17zM45 30l2-14 2 14zM53 30l2-16 2 16z" fill="currentColor" opacity=".75"/></svg>`,
};
const INFO = {
  Flamethrower: { category: 'weapons', type: 'Flamethrower', text: 'Hold left click for a stream of fire, about 7 m long. Whatever it touches catches fire: ragdolls burn (and run screaming, or keep shambling if they\'re zombies), the ground burns in patches, barrels blow and crates go up. Right click spits a quick puff. 100 fuel; R refills it.' },
  Crossbow: { category: 'weapons', type: 'Crossbow', text: 'Left click fires a heavy bolt that pins what it hits. Right click fires a rope bolt: the first one ties a rope to where it lands, the second ties the other end, so you can string a ragdoll up from a ceiling or tie two together. F cuts the last rope, R cuts them all. It cocks itself after each shot.' },
  'Gravity Gun': { category: 'tools', type: 'Tool', text: 'Right click picks up anything loose (ragdolls, body parts, bombs) from up to 26 m and holds it floating in front of you. Left click launches it hard. Left click with nothing held punts what you aim at with a blast.' },
  'Tranquilizer Gun': { category: 'weapons', type: 'Dart gun', text: 'Fires one dart at a time, which loads itself. A dart puts a ragdoll to sleep within a few seconds (out cold for about half a minute); three or more slow the breathing dangerously. Zombies drop for a few seconds, then get up again. Right click aims.' },
  'Pose Tool': { category: 'tools', type: 'Puppeteer', text: 'Left click a ragdoll to freeze it exactly as it is, mid-fall or mid-run (click again to let go). Right click pins just the part you aim at in the air, so the rest dangles. R stands it up in the next pose (T-pose, wave, hero, run, sit, kneel, hands up, thinker) and freezes it. F lets all of them go.' },
  'Trap Kit': { category: 'tools', type: 'Builder', text: 'Builds traps where you look: a spike wall that slams forward, a fan that blows everything away (stay away from the blades), a meat grinder, a springboard and a switch. R picks the trap. Traps you build after a switch are wired to it and only run while it\'s on (press E on it); a wired springboard fires each time you press it. Right click wires or unwires a trap, F takes it apart.' },
  Fists: { category: 'weapons', type: 'Melee', text: 'Your bare fists. Left click throws quick jabs, right click a hard hook. Punches leave bruises and can knock the ragdoll down or out.' },
  'Remington 870': { category: 'weapons', type: 'Shotgun', text: 'Pump-action 12 gauge: 8 pellets per shot, 6 shells in the tube plus one in the chamber. It pumps itself after each shot. R loads one shell at a time; fire to stop loading.' },
  'M24 Sniper': { category: 'weapons', type: 'Sniper rifle', text: 'Bolt-action 7.62 mm rifle with a 4–12× scope and 5 rounds in the magazine. Right click looks through the scope; scroll (or F) zooms, Shift holds your breath to steady the drift. It works the bolt after every shot. Each round goes through bodies, armour and glass.' },
  'Flintlock Musket': { category: 'weapons', type: 'Musket', text: 'A smoothbore flintlock from the 1700s. Pull the trigger, the flint sparks, the pan flashes and a moment later it fires a heavy lead ball in a cloud of white smoke. Not very accurate. One shot, then about 6 seconds to reload: prime the pan, pour the powder, ram the ball, cock it. Now and then it only flashes in the pan.' },
  Grenade: { category: 'weapons', type: 'Explosive', text: 'Green ball grenade. Left click pulls the pin and throws it, right click lobs it underhand. It goes off 3 seconds after it leaves your hand and leaves black scorch marks. Shoot one to set it off early.' },
  Molotov: { category: 'weapons', type: 'Throwable', text: 'A bottle of fuel with a burning rag. The rag is lit when you get ready to throw. It breaks where it lands and spreads a patch of fire that burns for about 10 seconds. Anyone who walks through it catches fire, and burning zombies set the ones crowding them alight. Stay out of it yourself.' },
  Flashbang: { category: 'weapons', type: 'Throwable', text: 'Goes off 1.5 seconds after it leaves your hand with a blinding flash and a deafening bang. Zombies that see it stand there blinded for a few seconds and people drop. Look away or get behind a wall, or you go white too.' },
  'Sticky Bomb': { category: 'weapons', type: 'Throwable', text: 'Sticks to the first thing it touches: a wall, the floor or a zombie, and rides along on it. Its red light blinks faster and faster before it goes off 3 seconds after the throw, with the same blast as a grenade.' },
  M1911: { category: 'weapons', type: 'Pistol', text: 'Semi-automatic .45 pistol with 7 rounds plus one in the chamber. Left click fires, right click aims, R reloads.' },
  Machete: { category: 'weapons', type: 'Melee', text: 'A 40 cm blade. Left click slashes (forehand, then backhand): long cuts that bleed hard and get deeper on the same spot, until they chop through a limb or the neck. Wrist, ankle and hamstring cuts sever tendons. Right click stabs deep into the organs.' },
  Medkit: { category: 'medical', type: 'Medical', text: 'Look at a body part and hold left click to treat it: bandages on its wounds, a tourniquet above a stump, a splint on a broken bone, a dressing on a bad burn. Right click gives morphine (twice slows the breathing), R hangs a 750 ml blood bag.' },
  Defibrillator: { category: 'medical', type: 'Medical', text: 'Hold left click to charge, let go with the paddles on the chest. It can restart a heart that has stopped if the heart and enough blood are left: give a blood bag first after heavy bleeding. Shocking a heart that is still beating can stop it.' },
  'Assault Rifle': { category: 'weapons', type: 'Rifle', text: 'Full-auto 5.56 mm rifle with a red dot sight and 30 rounds in the magazine. Hold left click to fire; the recoil climbs through a long burst. Each round can go through a body. VS Undead only.' },
  'Submachine Gun': { category: 'weapons', type: 'SMG', text: 'Very fast full auto on .45 rounds (the pistol\'s ammo), 32 in the magazine. Light recoil, but it spreads out at range. VS Undead only.' },
  'Combat Shotgun': { category: 'weapons', type: 'Shotgun', text: 'Semi-automatic 12 gauge with an 8-shell box magazine: one shot per click, no pumping. VS Undead only.' },
  'Proximity Mine': { category: 'weapons', type: 'Explosive', text: 'Put it down on the ground in front of you. A second later it arms, and it goes off when a zombie steps near. Shooting it sets it off too. VS Undead only.' },
  'Sentry Gun': { category: 'tools', type: 'Gadget', text: 'Set it up on the ground and it turns to shoot every zombie it can see, aiming for the head. 180 rounds, then it packs up. VS Undead only.' },
  Katana: { category: 'weapons', type: 'Melee', text: 'A long, razor-sharp curved blade. Left click slashes: it cuts so deep that a limb or the head comes off in one or two clean cuts. Right click thrusts straight through. Longer reach than the machete. VS Undead only.' },
  'Baseball Bat': { category: 'weapons', type: 'Melee', text: 'A solid wooden bat. Left click swings hard: it knocks them flat, breaks bones, and two to four good swings to the head cave the skull in. Right click shoves with the handle to push one back. VS Undead only.' },
  Barricade: { category: 'tools', type: 'Barricade', text: 'A wall of boards on two posts, 2.4 m wide. A see-through outline shows where it goes; left click puts it up. Zombies can\'t get past: they claw and shoulder it until the planks come off (riot shields hit it much harder, and fire burns it down). You can shoot through the gaps. VS Undead only.' },
  Sandbags: { category: 'tools', type: 'Barricade', text: 'A waist-high wall of sandbags, 2 m wide and tougher than boards. Zombies pile up behind it while you shoot over the top. VS Undead only.' },
  'Spike Trap': { category: 'tools', type: 'Trap', text: 'A plank full of nails, laid flat. Every zombie that walks over it gets its feet torn up: it limps along at half speed and sometimes goes down. Good for 30 steps. VS Undead only.' },
  Chainsaw: { category: 'weapons', type: 'Melee', text: 'A running chainsaw. Hold left click to rev it and push it in: it cuts into whatever the chain touches, right where it touches, and keeps going until it is through. Near a joint it takes off what is below it (a hand, a forearm, a whole arm), on the neck it takes the head, and on the body it cuts the torso in two at the waist or under the ribs, and the organs fall out. Sparks on armour until the plate gives.' },
  Minigun: { category: 'weapons', type: 'Heavy', text: 'Six spinning barrels and a 300-round box of 5.56. Hold left click: the barrels spin up for half a second, then it fires 1,500 rounds a minute. Hold right click to keep them spinning without firing. The barrels glow as they heat up through a long burst. R loads a new box (slow).' },
  Bow: { category: 'weapons', type: 'Bow', text: 'A recurve bow. Hold left click to draw and let go to shoot: the longer you draw (up to full), the faster and harder the arrow. Arrows drop over distance, stay stuck in whatever they hit (in a body they move with it), and a full-draw arrow through an arm or a leg with a wall right behind pins it to the wall. Right click lets the string down.' },
  Snowball: { category: 'weapons', type: 'Throwable', text: 'Packed snow. Left click throws it (hold to wind up for a harder throw), right click lobs it. It does no damage: it shoves whoever it hits, knocks them over now and then (a hit on the head more often) and bursts into a puff of snow.' },
  'Map Editor': { category: 'tools', type: 'Builder', text: 'Build your own map on any map: blocks, walls, floors, pillars, stairs, ramps and crates. A see-through copy shows where the piece goes (green fits, red doesn\'t); left click builds it, right click removes the piece you look at, the wheel picks the piece, R turns it, F changes its colour and Backspace undoes. What you build stays on that map, and friends in your room see it and can build too. The Blank Floor map is an empty place to start.' },
  Grab: { category: 'tools', type: 'Tool', text: 'Picks up ragdolls and loose body parts from a distance. Right click grabs or drops, left click throws. Swing them into things to break bones.' },
};
const CATEGORIES = [['all', 'All'], ['weapons', 'Weapons'], ['medical', 'Medical'], ['tools', 'Tools']];

export const BAR_SIZE = 9;

/**
 * Inventory of tools ("toolbox"). You start with only your fists on the hotbar; Tab opens the
 * full toolbox (a square window with a scrolling item grid and categories on the right), where
 * you pick an item and press Equip to put it on the bar (up to 9 items) and take it out, or
 * Remove it from the bar again. Number keys 1–9, Q or the mouse wheel switch between the items
 * on the bar. Also handles the holster → draw animation and the controls panel.
 */
export class Toolbox {
  constructor(tools, { audio, onOpenChange, start = 0 }) {
    this.tools = tools;
    this.audio = audio;
    this.index = start;
    this.bar = [start];          // tool indices on the hotbar, in slot order (at most BAR_SIZE)
    this.picked = start;         // item shown in the toolbox's info panel (with Equip / Remove)
    this.pending = -1;
    this.isOpen = false;
    this.onOpenChange = onOpenChange;
    this.category = 'all';
    this.hover = -1;
    this.time = 0;
    this.quality = settings.get('graphics');
    this.preview = null; // created the first time it's needed (Medium and up)
    for (const t of tools) { t.raise = 0; t.drawing = true; }

    this.el = { hotbar: $('hotbar'), box: $('toolbox'), grid: $('toolbox-grid'), cats: $('toolbox-cats'), info: $('tb-info'),
      controls: $('controls'), ctlList: $('controls-list'), ctlTitle: $('controls-title') };
    this.el.grid.innerHTML = tools.map((t, i) => `<button class="tool-card" data-i="${i}" data-cat="${INFO[t.name]?.category || 'tools'}">
        <span class="key"></span>
        <div class="pv"><canvas width="240" height="180"></canvas><div class="icon">${ICONS[t.name] || ''}</div></div>
        <b>${t.name}</b><small>${INFO[t.name]?.type || ''}</small></button>`).join('');
    this.cards = [...this.el.grid.querySelectorAll('.tool-card')].map((el) => ({ el, i: Number(el.dataset.i), ctx: el.querySelector('canvas').getContext('2d') }));
    this.el.cats.innerHTML = CATEGORIES.map(([id, label]) => `<button data-cat="${id}">${label}<span>${id === 'all' ? tools.length : tools.filter((t) => INFO[t.name]?.category === id).length}</span></button>`).join('');

    this.el.grid.addEventListener('click', (e) => {
      const card = e.target.closest('.tool-card');
      if (!card) return;
      const i = Number(card.dataset.i);
      // first click picks the item (its info and the Equip button show below); clicking the picked
      // item again (or double clicking) equips it
      if (this.picked === i && e.detail !== 1) return;
      if (this.picked === i) { this.equip(i); return; }
      this.pick(i);
    });
    this.el.grid.addEventListener('dblclick', (e) => { const c = e.target.closest('.tool-card'); if (c) this.equip(Number(c.dataset.i)); });
    this.el.grid.addEventListener('mouseover', (e) => { const c = e.target.closest('.tool-card'); if (c) this.hover = Number(c.dataset.i); });
    this.el.grid.addEventListener('mouseleave', () => { this.hover = -1; });
    this.el.info.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      if (b.dataset.act === 'equip') this.equip(this.picked);
      else if (b.dataset.act === 'remove') this.unequip(this.picked);
    });
    this.el.cats.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.setCategory(b.dataset.cat); });

    this.controlsKey = '';
    this.applyControlsVisibility();
    settings.onChange((k) => { if (k === 'showControls') this.applyControlsVisibility(); });
    this.allowedFn = (t) => !t.vsOnly;    // the VS Undead items stay out of the sandbox
    this.setCategory('all');
    this.setQuality(this.quality);
    this.refreshAllowed();
  }

  allowed(i) { const t = this.tools[i]; return !!t && this.allowedFn(t); }

  /** Which items the toolbox offers: fn(tool) -> bool, or null for the sandbox's own set. */
  setAllowed(fn) { this.allowedFn = fn || ((t) => !t.vsOnly); this.refreshAllowed(); }

  /** After the allowed items changed: hide the rest, take them off the bar. */
  refreshAllowed() {
    this.bar = this.bar.filter((i) => this.allowed(i));
    if (!this.bar.length) this.bar.push(Math.max(0, this.tools.findIndex((t, i) => this.allowed(i))));
    if (!this.allowed(this.index) || (this.pending >= 0 && !this.allowed(this.pending))) { this.pending = -1; this.select(this.bar[0], true); }
    this.barKey = null;
    this.setCategory(this.category);
    const n = (cat) => this.tools.filter((t, i) => this.allowed(i) && (cat === 'all' || INFO[t.name]?.category === cat)).length;
    for (const b of this.el.cats.querySelectorAll('button')) { const sp = b.querySelector('span'); if (sp) sp.textContent = n(b.dataset.cat); }
    if (!this.allowed(this.picked)) this.picked = this.index;
    this.renderHotbar();
  }

  /** Put these items (by name) on the bar, in this order, and hold `hold`. */
  setBar(names, hold) {
    const idx = names.map((n) => this.tools.findIndex((t) => t.name === n)).filter((i) => i >= 0 && this.allowed(i));
    if (!idx.length) return;
    this.bar = idx.slice(0, BAR_SIZE);
    const h = this.tools.findIndex((t) => t.name === hold);
    this.barKey = null;
    this.select(h >= 0 && this.bar.includes(h) ? h : this.bar[0], true);
    this.renderHotbar();
  }

  /** A new item (VS Undead: bought or found): onto the bar if there's room. */
  addToBar(name) {
    const i = this.tools.findIndex((t) => t.name === name);
    if (i < 0 || this.bar.includes(i)) return;
    if (this.bar.length < BAR_SIZE) this.bar.push(i);
    this.barKey = null;
    this.renderHotbar();
  }

  get active() { return this.tools[this.index]; }

  setCategory(cat) {
    this.category = cat;
    for (const b of this.el.cats.querySelectorAll('button')) b.classList.toggle('on', b.dataset.cat === cat);
    for (const c of this.cards) c.el.classList.toggle('hidden', (cat !== 'all' && c.el.dataset.cat !== cat) || (this.allowedFn && !this.allowedFn(this.tools[c.i])));
  }

  /** Low: pictures. Medium: spinning models. High / Very High: spinning models with effects. */
  setQuality(level) {
    this.quality = level;
    const flat = level === 'low' || level === 'verylow' || level === 'minimum';
    this.el.box.classList.toggle('icons', flat);
    if (!flat && this.isOpen && !this.preview) this.preview = new ItemPreview();
    this.preview?.setQuality(level);
  }

  pick(i) {
    if (i < 0 || i >= this.tools.length || !this.allowed(i)) return;
    this.picked = i;
    this.audio.play('click');
    this.renderHotbar();
  }

  /** Put an item on the bar (if it isn't there yet) and switch to it. A full bar swaps out the
   *  item in your hands. */
  equip(i) {
    if (i < 0 || i >= this.tools.length || !this.allowed(i)) return;
    if (!this.bar.includes(i)) {
      if (this.bar.length < BAR_SIZE) this.bar.push(i);
      else this.bar[Math.max(0, this.bar.indexOf(this.index))] = i;
    }
    this.picked = i;
    this.select(i, true);
    this.close();
  }

  /** Take an item off the bar (the last item always stays). */
  unequip(i) {
    const at = this.bar.indexOf(i);
    if (at < 0 || this.bar.length <= 1) return;
    this.bar.splice(at, 1);
    this.audio.play('click');
    if (this.index === i || this.pending === i) this.select(this.bar[Math.min(at, this.bar.length - 1)], true);
    else this.renderHotbar();
  }

  /** Switch to the item in bar slot n (0-based). */
  slot(n) { if (n < this.bar.length) this.select(this.bar[n]); }

  /** Next / previous item on the bar. */
  cycle(step) {
    const at = Math.max(0, this.bar.indexOf(this.pending >= 0 ? this.pending : this.index));
    this.select(this.bar[(at + step + this.bar.length) % this.bar.length]);
  }

  select(i, force = false) {
    if (i < 0 || i >= this.tools.length) return;
    // multiplayer, as a friend: only some items work yet
    if (this.canUse && !this.canUse(this.tools[i])) { this.audio.play('deny'); this.onDenied?.(this.tools[i]); return; }
    if (!force && !this.bar.includes(i)) return;
    if (!this.allowed(i)) return;
    if (i === this.index && this.pending < 0) return;
    this.pending = i;
    this.audio.play('equip');
    this.renderHotbar();
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.picked = this.pending >= 0 ? this.pending : this.index;
    if (this.quality !== 'low' && this.quality !== 'verylow' && this.quality !== 'minimum' && !this.preview) { this.preview = new ItemPreview(); this.preview.setQuality(this.quality); }
    this.el.box.classList.remove('hidden');
    this.renderInfo();
    this.onOpenChange?.(true);
  }
  close() { if (!this.isOpen) return; this.isOpen = false; this.el.box.classList.add('hidden'); this.onOpenChange?.(false); }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  applyControlsVisibility() { this.el.controls.classList.toggle('hidden', !settings.get('showControls')); }

  renderHotbar() {
    const sel = this.pending >= 0 ? this.pending : this.index;
    const key = this.bar.join(',');
    if (key !== this.barKey) {
      this.barKey = key;
      this.el.hotbar.innerHTML = this.bar.map((i, n) => { const t = this.tools[i]; return `<div class="slot" data-i="${i}"><span class="key">${n + 1}</span>${ICONS[t.name] || ''}<span class="nm">${t.short || t.name}</span></div>`; }).join('');
      for (const c of this.cards) { const n = this.bar.indexOf(c.i); c.el.querySelector('.key').textContent = n >= 0 ? n + 1 : ''; c.el.classList.toggle('onbar', n >= 0); }
    }
    this.el.hotbar.querySelectorAll('.slot').forEach((s) => s.classList.toggle('active', Number(s.dataset.i) === sel));
    for (const c of this.cards) { c.el.classList.toggle('active', c.i === sel); c.el.classList.toggle('picked', c.i === this.picked); }
    this.renderInfo();
  }

  renderInfo() {
    const i = this.picked, t = this.tools[i], info = INFO[t.name] || {};
    const inHand = i === (this.pending >= 0 ? this.pending : this.index);
    const slot = this.bar.indexOf(i);
    const full = slot < 0 && this.bar.length >= BAR_SIZE;
    const tags = (inHand ? '<span class="tag on">In your hands</span>' : '') + (slot >= 0 ? `<span class="tag">Slot ${slot + 1}</span>` : '');
    const equipLabel = slot >= 0 ? (inHand ? 'Equipped' : 'Hold it') : 'Equip';
    const btns = `<div class="tb-acts">${slot >= 0 && this.bar.length > 1 ? '<button data-act="remove" class="ghost">Remove from bar</button>' : ''}<button data-act="equip" ${inHand ? 'disabled' : ''}>${equipLabel}</button></div>`;
    const note = full ? `<p class="full">Your bar is full (${BAR_SIZE} items): equipping swaps out the item in your hands.</p>` : '';
    this.el.info.innerHTML = `${btns}<b>${t.name}</b><span class="tag">${info.type || ''}</span>${tags}<p>${info.text || ''}</p>${note}`;
  }

  update(dt, input, playing, worldDt) {
    this.time += dt;
    if (playing && !this.isOpen) {
      for (let n = 0; n < BAR_SIZE; n++) if (input.wasPressed(`Digit${n + 1}`)) this.slot(n);
      if (input.wasPressed('KeyQ')) this.cycle(1);
      // the wheel switches tools unless the grab tool (moving what it holds) or a scope (zoom) is using it
      if (input.wheel && !this.active.held && !this.active.wheelLock) this.cycle(input.wheel > 0 ? 1 : -1);
      if (input.wasPressed('KeyH')) settings.set('showControls', !settings.get('showControls'));
    }
    if (this.isOpen) {
      if (input.wasPressed('Enter')) this.equip(this.picked);
      if (this.preview && this.quality !== 'low' && this.quality !== 'verylow' && this.quality !== 'minimum') {
        for (const c of this.cards) if (!c.el.classList.contains('hidden')) this.preview.draw(this.tools[c.i].name, c.ctx, this.time + c.i * 1.3, c.i === this.hover);
      }
    }
    // holster → draw
    const cur = this.active;
    if (this.pending >= 0 && this.pending !== this.index) {
      // holster: drops straight down out of view
      cur.drawing = false;
      cur.raise = Math.max(0, cur.raise - dt / 0.16);
      if (cur.raise <= 0) { this.index = this.pending; this.pending = -1; this.renderHotbar(); }
    } else {
      this.pending = -1;
      // draw: grab, pull up, a little too far, settle (about half a second)
      if (cur.raise < 1) cur.drawing = true;
      cur.raise = Math.min(1, cur.raise + dt / 0.55);
    }
    for (const t of this.tools) if (t !== this.active) { t.raise = 0; t.drawing = true; }
    const usable = playing && !this.isOpen;
    for (const t of this.tools) t.update(dt, input, usable && t === this.active, worldDt);
    this.renderControls();
  }

  renderControls() {
    const t = this.active;
    const vs = document.body.classList.contains('vs');
    const rows = [...t.controls.filter(([k]) => k), [this.bar.length > 1 ? `1–${this.bar.length} or Q` : '1–9 or Q', 'Switch item'], ['Tab', 'Toolbox (equip items)'], ['I', 'Inventory'],
      ...(vs ? [['E', 'Open a supply crate, trade with the merchant'], ['G', 'Ready for the next wave']] : [['B', 'Spawn menu'], ['Z', 'Slow down time'], ['V', 'Speed up time']]),
      ['Middle click', 'Ping what you look at (friends see it)'], ['Y', 'Radio callouts (then 1–6)'],
      ['X', 'X-ray (again: 3D / Flat, again: close)'], ['H', 'Hide this list']];
    const key = t.name + JSON.stringify(rows);
    if (key === this.controlsKey) return;
    this.controlsKey = key;
    this.el.ctlTitle.textContent = t.name;
    this.el.ctlList.innerHTML = rows.map(([k, v]) => `<li><kbd>${k}</kbd><span>${v}</span></li>`).join('');
  }
}
