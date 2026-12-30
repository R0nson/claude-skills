// Weapons, units and off-map operations. Distances in metres, armour and penetration in mm.
export const WEAPONS = {
  rifle:   { n: 'Rifle', kind: 'bullet', range: 95, cd: 2.6, acc: .22, far: .42, dmg: 62, sup: 3.2, burst: 1, snd: 'rifle' },
  bolt:    { n: 'Bolt-action rifle', kind: 'bullet', range: 100, cd: 3.2, acc: .29, far: .45, dmg: 72, sup: 3.4, burst: 1, snd: 'rifle' },
  smg:     { n: 'Submachine gun', kind: 'bullet', range: 45, cd: 1.9, acc: .3, far: .2, dmg: 62, sup: 6, burst: 5, snd: 'smg' },
  lmg:     { n: 'Automatic rifle', kind: 'bullet', range: 100, cd: 2.5, acc: .3, far: .4, dmg: 60, sup: 9, burst: 5, snd: 'mg' },
  gpmg:    { n: 'Light machine gun', kind: 'bullet', range: 105, cd: 2.3, acc: .36, far: .42, dmg: 60, sup: 10, burst: 7, snd: 'mg' },
  hmg:     { n: 'Heavy machine gun', kind: 'bullet', range: 135, cd: 1.9, acc: .34, far: .5, dmg: 62, sup: 21, burst: 9, snd: 'mg', arc: .75, setup: 1.8 },
  coax:    { n: 'Coaxial machine gun', kind: 'bullet', range: 100, cd: 2.2, acc: .22, far: .4, dmg: 60, sup: 9, burst: 6, snd: 'mg' },
  fifty:   { n: 'Heavy mount', kind: 'bullet', range: 115, cd: 1.7, acc: .24, far: .42, dmg: 85, sup: 13, burst: 6, snd: 'hmg', pen: 18 },
  pintle:  { n: 'Pintle machine gun', kind: 'bullet', range: 115, cd: 1.6, acc: .28, far: .45, dmg: 64, sup: 15, burst: 8, snd: 'mg', pen: 14 },
  rocket:  { n: 'Rocket launcher', kind: 'shell', range: 62, cd: 8.5, acc: .72, far: .55, dmg: 46, pen: 105, he: 1.7, hedmg: 60, v: 85, snd: 'rocket', at: 1, rocket: 1 },
  schreck: { n: 'Rocket launcher', kind: 'shell', range: 62, cd: 9.5, acc: .7, far: .5, dmg: 52, pen: 125, he: 1.7, hedmg: 60, v: 85, snd: 'rocket', at: 1, rocket: 1 },
  mortar:  { n: '81 mm mortar', kind: 'lob', range: 235, min: 38, cd: 5.2, spread: 9, he: 6.4, hedmg: 74, sup: 22, setup: 2.4, snd: 'mortar' },
  at57:    { n: '57 mm gun', kind: 'shell', range: 175, cd: 4.6, acc: .86, far: .62, dmg: 40, pen: 118, he: 2, hedmg: 55, v: 420, snd: 'gun', arc: .55, setup: 2.8, at: 1 },
  at75:    { n: '75 mm gun', kind: 'shell', range: 185, cd: 5.2, acc: .86, far: .62, dmg: 46, pen: 132, he: 2.4, hedmg: 60, v: 420, snd: 'gun', arc: .55, setup: 2.8, at: 1 },
  t75:     { n: '75 mm gun', kind: 'shell', range: 165, cd: 5.6, acc: .8, far: .55, dmg: 40, pen: 94, he: 4.4, hedmg: 78, v: 360, snd: 'gun' },
  t75l:    { n: '75 mm long gun', kind: 'shell', range: 175, cd: 5.6, acc: .8, far: .6, dmg: 43, pen: 116, he: 3.8, hedmg: 72, v: 420, snd: 'gun' },
  t76:     { n: '3-inch gun', kind: 'shell', range: 185, cd: 5.4, acc: .84, far: .62, dmg: 48, pen: 136, he: 3.2, hedmg: 64, v: 430, snd: 'gun' },
  t76h:    { n: '76 mm gun', kind: 'shell', range: 178, cd: 5.7, acc: .82, far: .6, dmg: 48, pen: 134, he: 3.8, hedmg: 72, v: 430, snd: 'gun' },
  t88:     { n: '88 mm gun', kind: 'shell', range: 195, cd: 6.6, acc: .86, far: .66, dmg: 62, pen: 158, he: 4.6, hedmg: 84, v: 440, snd: 'gun' },
};
const R = 'rifle', B = 'bolt';
// class: inf (squad), team (crew-served, must set up), veh
export const UNITS = {
  // ---- Allied
  us_rifle: { t: 0, n: 'Rifle squad', cls: 'inf', icon: 'inf', cost: 100, cap: 2, unlock: 0, men: [R, R, 'lmg', R, 'smg', R, R, R, R], spd: 4.3, sight: 118, nade: 1, d: 'Takes and holds ground. Throws grenades up close.' },
  us_mg:    { t: 0, n: 'Machine-gun team', cls: 'team', icon: 'mg', cost: 85, cap: 2, unlock: 0, men: ['hmg', R, R, R], spd: 3.7, sight: 125, d: 'Pins infantry in a wide arc. Slow to set up.' },
  us_at:    { t: 0, n: 'Bazooka team', cls: 'inf', icon: 'at', cost: 90, cap: 1, unlock: 0, men: ['rocket', 'smg', 'rocket', R], spd: 4.3, sight: 112, d: 'Ambushes armour under 60 m. Aim for sides and rear.' },
  us_mortar:{ t: 0, n: 'Mortar team', cls: 'team', icon: 'mor', cost: 120, cap: 2, unlock: 45, men: ['mortar', R, R], spd: 3.6, sight: 100, d: 'Shells anything your side can see. Can lay smoke.' },
  us_jeep:  { t: 0, n: 'Scout car', cls: 'veh', icon: 'rec', model: 'jeep', cost: 65, cap: 1, unlock: 0, hp: 38, arm: [8, 6, 5], w: ['fifty'], turret: 3, spd: 14.5, turn: 2.2, sight: 185, light: 1, r: 1.9, len: 3.4, d: 'Fast eyes. See first, then leave.' },
  us_half:  { t: 0, n: 'Halftrack', cls: 'veh', icon: 'apc', model: 'm3', cost: 115, cap: 2, unlock: 30, hp: 62, arm: [15, 9, 8], w: ['fifty'], turret: 3, spd: 10.5, turn: 1.3, sight: 130, light: 1, aid: 1, r: 2.7, len: 6.2, d: 'Mobile support. Squads nearby replace losses.' },
  us_gun:   { t: 0, n: '57 mm anti-tank gun', cls: 'team', icon: 'gun', gun: 'm1', cost: 140, cap: 2, unlock: 60, men: ['at57', R, R, R], spd: 2.5, sight: 130, d: 'Deadly from an ambush. Helpless when flanked.' },
  us_sherman:{ t: 0, n: 'Medium tank', cls: 'veh', icon: 'tank', model: 'sherman', cost: 265, cap: 4, unlock: 120, hp: 150, arm: [88, 46, 40], w: ['t75', 'coax'], turret: .75, spd: 8.6, turn: .85, sight: 130, r: 3, len: 6, d: 'Good all-rounder. Strong against infantry.' },
  us_m10:   { t: 0, n: 'Tank destroyer', cls: 'veh', icon: 'td', model: 'm10', cost: 245, cap: 4, unlock: 150, hp: 118, arm: [54, 28, 22], w: ['t76'], turret: .42, spd: 9.8, turn: .95, sight: 130, r: 3, len: 6.2, d: 'Long reach, thin skin. Fight hull-down.' },
  us_heavy: { t: 0, n: 'Assault tank', cls: 'veh', icon: 'hvy', model: 'jumbo', cost: 420, cap: 6, unlock: 330, hp: 215, arm: [135, 74, 42], w: ['t76h', 'coax'], turret: .6, spd: 6.8, turn: .7, sight: 125, r: 3, len: 6.2, d: 'Thick front armour for the breakthrough.' },
  // ---- Axis
  ge_rifle: { t: 1, n: 'Grenadier squad', cls: 'inf', icon: 'inf', cost: 95, cap: 2, unlock: 0, men: [B, B, 'gpmg', B, 'smg', B, B, B], spd: 4.3, sight: 118, nade: 1, d: 'Built around a light machine gun. Best at range.' },
  ge_mg:    { t: 1, n: 'Machine-gun team', cls: 'team', icon: 'mg', cost: 85, cap: 2, unlock: 0, men: ['hmg', B, B, B], spd: 3.7, sight: 125, d: 'Pins infantry in a wide arc. Slow to set up.' },
  ge_at:    { t: 1, n: 'Tank-hunter team', cls: 'inf', icon: 'at', cost: 95, cap: 1, unlock: 0, men: ['schreck', B, 'schreck', 'smg'], spd: 4.2, sight: 112, d: 'Hits harder than the bazooka, reloads slower.' },
  ge_mortar:{ t: 1, n: 'Mortar team', cls: 'team', icon: 'mor', cost: 120, cap: 2, unlock: 45, men: ['mortar', B, B], spd: 3.6, sight: 100, d: 'Shells anything your side can see. Can lay smoke.' },
  ge_jeep:  { t: 1, n: 'Scout car', cls: 'veh', icon: 'rec', model: 'kubel', cost: 65, cap: 1, unlock: 0, hp: 38, arm: [8, 6, 5], w: ['pintle'], turret: 3, spd: 14, turn: 2.2, sight: 185, light: 1, r: 1.9, len: 3.6, d: 'Fast eyes. See first, then leave.' },
  ge_half:  { t: 1, n: 'Halftrack', cls: 'veh', icon: 'apc', model: 'hanomag', cost: 115, cap: 2, unlock: 30, hp: 62, arm: [15, 9, 8], w: ['pintle'], turret: 3, spd: 10, turn: 1.3, sight: 130, light: 1, aid: 1, r: 2.7, len: 5.9, d: 'Mobile support. Squads nearby replace losses.' },
  ge_gun:   { t: 1, n: '75 mm anti-tank gun', cls: 'team', icon: 'gun', gun: 'pak', cost: 155, cap: 2, unlock: 60, men: ['at75', B, B, B], spd: 2.3, sight: 130, d: 'Deadly from an ambush. Helpless when flanked.' },
  ge_pz4:   { t: 1, n: 'Medium tank', cls: 'veh', icon: 'tank', model: 'pz4', cost: 270, cap: 4, unlock: 120, hp: 142, arm: [82, 36, 26], w: ['t75l', 'coax'], turret: .6, spd: 8.2, turn: .85, sight: 130, r: 3, len: 6, d: 'Better gun, thinner sides.' },
  ge_stug:  { t: 1, n: 'Assault gun', cls: 'veh', icon: 'td', model: 'stug', cost: 225, cap: 4, unlock: 150, hp: 130, arm: [92, 34, 26], w: ['t75l'], turret: 0, arc: .22, spd: 8, turn: .95, sight: 122, low: 1, r: 3, len: 6, d: 'Low and well armoured, but has no turret.' },
  ge_heavy: { t: 1, n: 'Heavy tank', cls: 'veh', icon: 'hvy', model: 'tiger', cost: 460, cap: 6, unlock: 360, hp: 225, arm: [118, 82, 80], w: ['t88', 'coax'], turret: .32, spd: 6.4, turn: .55, sight: 130, r: 3.4, len: 6.8, d: 'Outranges everything. Slow to turn its turret.' },
};
for (const k in UNITS) UNITS[k].id = k;
export const ROSTER = [0, 1].map(t => Object.keys(UNITS).filter(k => UNITS[k].t === t));
export const OPS = {
  recon:   { n: 'Recon flight', cost: 50, cd: 55, unlock: 0, r: 95, d: 'A plane reveals this area for 18 seconds.' },
  smoke:   { n: 'Smoke screen', cost: 45, cd: 40, unlock: 0, r: 26, d: 'Blocks sight for 28 seconds. Cross open ground behind it.' },
  decoy:   { n: 'Decoy column', cost: 60, cd: 100, unlock: 60, r: 18, d: 'Three dummy tanks drive here. The enemy reacts as if they were real.' },
  barrage: { n: 'Artillery barrage', cost: 165, cd: 90, unlock: 90, r: 30, d: 'Fourteen heavy shells after a short delay.' },
  strike:  { n: 'Air strike', cost: 230, cd: 120, unlock: 240, r: 24, d: 'A fighter-bomber drops two bombs. Kills armour.' },
};
export const SIDES = [
  { n: 'Allied', adj: 'Allied', color: '#7fb2d9', op: 'us' }, { n: 'Axis', adj: 'Axis', color: '#d9775a', op: 'ge' }];
export const RULES = { start: 420, base: 2.5, perPoint: .75, cap: 40, resolve: 400, drain: .24, relief: .3 };
