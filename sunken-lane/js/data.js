// Weapons, nations, units and off-map operations. Distances in metres, armour and penetration in mm.
// Ranges are squeezed to suit the maps; the order of who outranges whom is kept.
const bul = (n, range, cd, acc, far, dmg, sup, burst, snd, o) => ({ n, kind: 'bullet', range, cd, acc, far, dmg, sup, burst, snd, ...o });
const gun = (n, range, cd, acc, far, dmg, pen, he, hedmg, o) => ({ n, kind: 'shell', range, cd, acc, far, dmg, pen, he, hedmg, v: 420, snd: 'gun', ...o });
const AT = { arc: .55, setup: 2.8, at: 1 };
export const WEAPONS = {
  rifle:   bul('Semi-automatic rifle', 95, 2.6, .22, .42, 62, 3.2, 1, 'rifle'),
  bolt:    bul('Bolt-action rifle', 100, 3.2, .29, .45, 72, 3.4, 1, 'rifle'),
  smg:     bul('Submachine gun', 45, 1.9, .3, .2, 62, 6, 5, 'smg'),
  lmg:     bul('Automatic rifle', 100, 2.5, .3, .4, 60, 9, 5, 'mg'),
  gpmg:    bul('Light machine gun', 105, 2.3, .36, .42, 60, 10, 7, 'mg'),
  hmg:     bul('Heavy machine gun', 135, 1.9, .34, .5, 62, 21, 9, 'mg', { arc: .75, setup: 1.8 }),
  coax:    bul('Coaxial machine gun', 100, 2.2, .22, .4, 60, 9, 6, 'mg'),
  fifty:   bul('Heavy mount', 115, 1.7, .24, .42, 85, 13, 6, 'hmg', { pen: 18 }),
  pintle:  bul('Pintle machine gun', 115, 1.6, .28, .45, 64, 15, 8, 'mg', { pen: 14 }),
  ac20:    bul('20 mm automatic cannon', 125, 1.8, .26, .45, 90, 13, 5, 'hmg', { pen: 26 }),
  oer:     bul('20 mm deck guns', 150, 1.5, .26, .4, 90, 14, 7, 'hmg', { pen: 26 }),
  bofors:  bul('40 mm deck guns', 185, 1.3, .3, .45, 110, 16, 6, 'hmg', { pen: 40 }),
  rocket:  gun('Rocket launcher', 62, 8.5, .72, .55, 46, 105, 1.7, 60, { v: 85, snd: 'rocket', at: 1, rocket: 1 }),
  schreck: gun('Heavy rocket launcher', 62, 9.5, .7, .5, 52, 125, 1.7, 60, { v: 85, snd: 'rocket', at: 1, rocket: 1 }),
  atr:     gun('Anti-tank rifle', 105, 4.4, .8, .6, 17, 62, .8, 60, { v: 700, snd: 'atr', at: 1, atr: 1 }),
  charge:  gun('Shaped-charge launcher', 48, 7.5, .7, .5, 50, 112, 1.8, 62, { v: 60, snd: 'rocket', at: 1, rocket: 1 }),
  mortar:  { n: '81 mm mortar', kind: 'lob', range: 235, min: 38, cd: 5.2, spread: 9, he: 6.4, hedmg: 74, sup: 22, setup: 2.4, snd: 'mortar' },
  at47:    gun('47 mm gun', 165, 3.9, .87, .6, 33, 92, 1.8, 50, AT),
  at47f:   gun('47 mm SA 37 gun', 172, 4.2, .88, .62, 37, 112, 1.9, 50, AT),
  at57:    gun('57 mm gun', 175, 4.6, .86, .62, 40, 118, 2, 55, AT),
  at57z:   gun('57 mm ZiS-2 gun', 188, 4.6, .88, .64, 41, 142, 1.8, 50, AT),
  at75:    gun('75 mm gun', 185, 5.2, .86, .62, 46, 132, 2.4, 60, AT),
  at76:    gun('76 mm ZiS-3 gun', 182, 4.9, .84, .6, 43, 112, 3.8, 72, AT),
  t47:     gun('47 mm gun', 158, 4.4, .8, .55, 32, 82, 2.6, 58),
  t75:     gun('75 mm gun', 165, 5.6, .8, .55, 40, 94, 4.4, 78, { v: 360 }),
  t75l:    gun('75 mm long gun', 175, 5.6, .8, .6, 43, 116, 3.8, 72),
  t75h:    gun('75 mm howitzer', 160, 5.8, .78, .5, 44, 96, 4.6, 82, { v: 300 }),
  t76r:    gun('76 mm gun', 166, 5.4, .79, .55, 40, 98, 4.3, 76, { v: 370 }),
  t76:     gun('3-inch gun', 185, 5.4, .84, .62, 48, 136, 3.2, 64, { v: 430 }),
  t76h:    gun('76 mm gun', 178, 5.7, .82, .6, 48, 134, 3.8, 72, { v: 430 }),
  t85:     gun('85 mm gun', 180, 6.2, .81, .6, 52, 128, 4.6, 80, { v: 430 }),
  t88:     gun('88 mm gun', 195, 6.6, .86, .66, 62, 158, 4.6, 84, { v: 440 }),
  t122:    gun('122 mm gun', 188, 10.5, .78, .55, 88, 160, 6.4, 100, { v: 420, snd: 'big' }),
  // naval guns: shells arc over and splash; `ship` is what a direct hit does to a hull
  n127:    { n: 'Main guns', kind: 'naval', range: 290, cd: 6.4, spread: 12, he: 5.4, hedmg: 88, sup: 24, ship: 46, pen: 60, v: 165, snd: 'big' },
  n152:    { n: 'Heavy main guns', kind: 'naval', range: 340, cd: 8.6, spread: 13.5, he: 7.4, hedmg: 112, sup: 30, ship: 84, pen: 130, v: 165, snd: 'big', big: 1 },
  torp:    { n: 'Torpedoes', kind: 'torp', range: 215, cd: 34, ship: 250, v: 19, snd: 'torp' },
  ltorp:   { n: 'Long-range torpedoes', kind: 'torp', range: 270, cd: 42, ship: 275, v: 21, snd: 'torp' },
};
const R = 'rifle', B = 'bolt', S = 'smg';

// What each kind of unit has in common; nations override the rest.
const BASE = {
  rifle:  { n: 'Rifle squad', cls: 'inf', icon: 'inf', cost: 98, cap: 2, unlock: 0, spd: 4.3, sight: 118, nade: 1 },
  eng:    { n: 'Engineer squad', cls: 'inf', icon: 'eng', cost: 70, cap: 1, unlock: 0, spd: 4.4, sight: 105, nade: 1, men: ['smg', 'bolt', 'smg', 'bolt'], d: 'Builds and repairs. Your base starts with them.' },
  mg:     { n: 'Machine-gun team', cls: 'team', icon: 'mg', cost: 85, cap: 2, unlock: 0, spd: 3.7, sight: 125, d: 'Pins infantry in a wide arc. Slow to set up.' },
  at:     { n: 'Tank-hunter team', cls: 'inf', icon: 'at', cost: 92, cap: 1, unlock: 0, spd: 4.2, sight: 112 },
  mortar: { n: 'Mortar team', cls: 'team', icon: 'mor', cost: 120, cap: 2, unlock: 0, spd: 3.6, sight: 100, d: 'Shells anything your side can see. Can lay smoke.' },
  scout:  { cls: 'veh', icon: 'rec', cost: 65, cap: 1, unlock: 0, hp: 38, arm: [8, 6, 5], w: ['pintle'], turret: 3, spd: 14, turn: 2.2, sight: 185, light: 1, r: 1.9, len: 3.5, d: 'Fast eyes. See first, then leave.' },
  apc:    { cls: 'veh', icon: 'apc', cost: 115, cap: 2, unlock: 0, hp: 62, arm: [15, 9, 8], w: ['pintle'], turret: 3, spd: 10.2, turn: 1.3, sight: 130, light: 1, aid: 1, r: 2.7, len: 6, d: 'Mobile support. Squads nearby replace losses.' },
  gun:    { cls: 'team', icon: 'gun', cost: 140, cap: 2, unlock: 0, spd: 2.4, sight: 130, d: 'Deadly from an ambush. Helpless when flanked.' },
  tank:   { cls: 'veh', icon: 'tank', cost: 265, cap: 4, unlock: 0, hp: 146, turret: .7, spd: 8.4, turn: .85, sight: 130, r: 3, len: 6 },
  td:     { cls: 'veh', icon: 'td', cost: 235, cap: 4, unlock: 0, hp: 124, turret: 0, arc: .22, spd: 8.4, turn: .95, sight: 124, r: 3, len: 6 },
  heavy:  { cls: 'veh', icon: 'hvy', cost: 420, cap: 6, unlock: 0, tech: 'heavy', hp: 215, turret: .5, spd: 6.6, turn: .65, sight: 126, r: 3.2, len: 6.5 },
  boat:   { cls: 'ship', ship: 1, icon: 'tb', cost: 150, cap: 2, unlock: 0, hp: 74, arm: [6, 6, 6], spd: 17, turn: .8, acc: 5, sight: 215, light: 1, r: 7, len: 18, beam: 4.4, eye: 4, w: ['torp', 'oer'], d: 'Fast and fragile. Closes in, fires torpedoes, and turns away.' },
  dd:     { cls: 'ship', ship: 1, icon: 'dd', cost: 330, cap: 5, unlock: 0, hp: 400, arm: [18, 16, 14], spd: 11, turn: .26, acc: 1.8, sight: 240, r: 15, len: 50, beam: 6, eye: 10, w: ['n127', 'torp', 'bofors'], d: 'All-rounder of the fleet. Escorts, shells beaches, launches torpedoes.' },
  ca:     { cls: 'ship', ship: 1, icon: 'ca', cost: 620, cap: 8, unlock: 0, tech: 'cruisers', hp: 900, arm: [95, 80, 60], spd: 8.4, turn: .17, acc: 1.1, sight: 250, r: 21, len: 72, beam: 9, eye: 14, w: ['n152', 'bofors'], d: 'Heavy guns with the longest reach. Needs escorts against torpedoes.' },
};

// look: cloth, trousers, helmet, gear, helmet shape. paint: vehicle colours, camouflage pattern, hull marking. ship: hull colour and layout.
export const NATIONS = {
  us: { n: 'United States', adj: 'American', perk: 'Supply lines: 10% more supply.', mod: { inc: 1.1 },
    look: { cloth: '#6d6640', legs: '#6f6a48', helmet: '#4a4a2c', gear: '#8a7d56', shape: 'm1' }, paint: { base: '#50522f', alt: '#474a2b', camo: 0, mark: 'star' },
    units: {
      eng: { n: 'Engineer squad' },
      rifle: { men: [R, R, 'lmg', R, S, R, R, R, R], cost: 100, d: 'Takes and holds ground. Throws grenades up close.' }, mg: { men: ['hmg', R, R, R] }, at: { n: 'Bazooka team', men: ['rocket', S, 'rocket', R], cost: 90, d: 'Ambushes armour under 60 m. Aim for sides and rear.' }, mortar: { men: ['mortar', R, R] },
      scout: { n: 'Willys jeep', model: 'jeep', w: ['fifty'], spd: 14.5 }, apc: { n: 'M3 half-track', model: 'm3', w: ['fifty'], spd: 10.5 }, gun: { n: '57 mm M1 gun', gun: 'm1', men: ['at57', R, R, R], spd: 2.5 },
      tank: { n: 'M4 Sherman', model: 'sherman', hp: 150, arm: [88, 46, 40], w: ['t75', 'coax'], turret: .75, spd: 8.6, d: 'Good all-rounder. Strong against infantry.' }, td: { n: 'M10 tank destroyer', model: 'm10', cost: 245, hp: 118, arm: [54, 28, 22], w: ['t76'], turret: .42, spd: 9.8, sight: 130, d: 'Long reach, thin skin. Fight hull-down.' }, heavy: { n: 'M4A3E2 assault tank', model: 'jumbo', arm: [135, 74, 42], w: ['t76h', 'coax'], turret: .6, spd: 6.8, r: 3, d: 'Thick front armour for the breakthrough.' },
      boat: { n: 'PT boat', model: 's_us_tb' }, dd: { n: 'Fletcher-class destroyer', model: 's_us_dd', cost: 345, hp: 415 }, ca: { n: 'Cleveland-class cruiser', model: 's_us_ca', cost: 630 } } },
  ua: { n: 'Ukraine', adj: 'Ukrainian', perk: 'Home ground: scouts and squads see 10% farther.', mod: { sight: 1.1 },
    look: { cloth: '#7d6f49', legs: '#6b6040', helmet: '#4c5233', gear: '#6b4f33', shape: 'ssh40' }, paint: { base: '#474d2c', alt: '#3f4527', camo: 0, mark: 'tri' },
    units: {
      eng: { n: 'Sapper squad' },
      rifle: { men: [B, B, 'lmg', B, S, B, S, B, B], cost: 95, d: 'Mixed rifles and submachine guns. Good at every distance.' }, mg: { n: 'Maxim gun team', men: ['hmg', B, B, B], look: 'maxim' }, at: { n: 'Anti-tank rifle team', men: ['atr', 'atr', S, B], cost: 86, d: 'Reaches 100 m, but needs side shots on real tanks.' }, mortar: { n: '82 mm mortar team', men: ['mortar', B, B] },
      scout: { n: 'GAZ-67', model: 'gaz' }, apc: { n: 'Universal Carrier', model: 'carrier', cost: 100, hp: 56, len: 4.2, r: 2.2, spd: 10.8, d: 'Lend-lease carrier. Squads nearby replace losses.' }, gun: { n: '57 mm ZiS-2 gun', gun: 'zis', men: ['at57z', B, B, B], cost: 150 },
      tank: { n: 'T-34 (1943)', model: 't34', cost: 245, hp: 146, arm: [84, 58, 46], w: ['t76r', 'coax'], turret: .6, spd: 9.4, d: 'Fast, sloped armour all round, quick to replace.' }, td: { n: 'SU-76M', model: 'su76', cost: 175, cap: 3, hp: 92, arm: [38, 16, 12], w: ['t76r'], arc: .28, spd: 8.8, len: 5, d: 'Cheap open-topped gun carriage. Never let it be seen first.' }, heavy: { n: 'KV-85', model: 'kv85', cost: 390, hp: 210, arm: [108, 74, 66], w: ['t85', 'coax'], turret: .45, spd: 6.6, d: 'Solid armour on every side and an 85 mm gun.' },
      boat: { n: 'D-3 torpedo boat', model: 's_ua_tb', len: 19 }, dd: { n: 'Leader Kharkiv', model: 's_ua_dd', cost: 350, spd: 12, w: ['n127', 'torp', 'oer'], d: 'Fast destroyer leader built in Mykolaiv. Escorts and shells beaches.' }, ca: { n: 'Cruiser Chervona Ukraina', model: 's_ua_ca', cost: 560, hp: 790, arm: [75, 70, 45], w: ['n152', 'torp', 'oer'], d: 'Black Sea cruiser with guns along both sides, and torpedoes.' } } },
  ru: { n: 'Russia', adj: 'Russian', perk: 'Reserves: infantry costs 14% less.', mod: { inf: .86 },
    look: { cloth: '#85764f', legs: '#77693f', helmet: '#4a5030', gear: '#5e4630', shape: 'ssh40' }, paint: { base: '#434a2a', alt: '#3b4225', camo: 0, mark: 'red' },
    units: {
      eng: { n: 'Sapper squad' },
      rifle: { men: [B, S, 'lmg', B, S, B, S, B, B], cost: 98, d: 'Many submachine guns. Push close and overwhelm.' }, mg: { n: 'Maxim gun team', men: ['hmg', B, B, B], look: 'maxim' }, at: { n: 'Anti-tank rifle team', men: ['atr', B, 'atr', S], cost: 88, d: 'Reaches 100 m, but needs side shots on real tanks.' }, mortar: { n: '82 mm mortar team', men: ['mortar', B, B] },
      scout: { n: 'GAZ-67B', model: 'gaz' }, apc: { n: 'M5 half-track', model: 'm3', w: ['fifty'], d: 'Lend-lease half-track. Squads nearby replace losses.' }, gun: { n: '76 mm ZiS-3 gun', gun: 'zis3', men: ['at76', B, B, B], cost: 145 },
      tank: { n: 'T-34-85', model: 't3485', cost: 290, hp: 150, arm: [90, 58, 46], w: ['t85', 'coax'], turret: .55, spd: 8.8, d: 'Strong gun and sloped armour. Costs more than most.' }, td: { n: 'SU-85', model: 'su85', cost: 235, hp: 126, arm: [88, 50, 40], w: ['t85'], low: 1, spd: 8.6, d: 'Low hull with an 85 mm gun, but no turret.' }, heavy: { n: 'IS-2', model: 'is2', cost: 460, hp: 220, arm: [138, 90, 60], w: ['t122', 'coax'], turret: .34, spd: 6.2, d: 'A 122 mm gun that wrecks anything, slowly.' },
      boat: { n: 'G-5 torpedo boat', model: 's_ru_tb', cost: 140, hp: 62, spd: 18.5 }, dd: { n: 'Gnevny-class destroyer', model: 's_ru_dd', spd: 11.4 }, ca: { n: 'Kirov-class cruiser', model: 's_ru_ca', cost: 610, hp: 860, w: ['n152', 'torp', 'bofors'] } } },
  it: { n: 'Italy', adj: 'Italian', perk: 'Bersaglieri: squads and teams move 12% faster.', mod: { spd: 1.12 },
    look: { cloth: '#6f7358', legs: '#6b6e55', helmet: '#5d6144', gear: '#4b4a35', shape: 'm33' }, paint: { base: '#8d7a4c', alt: '#7b6a42', camo: 2, mark: 'upright' },
    units: {
      eng: { n: 'Genio squad' },
      rifle: { men: [B, B, 'gpmg', B, S, B, S, B, B], cost: 96, d: 'Quick on its feet, with good submachine guns.' }, mg: { n: 'Breda gun team', men: ['hmg', B, B, B] }, at: { n: 'Solothurn rifle team', men: ['atr', 'charge', B, S], cost: 90, d: 'A 20 mm rifle for reach and a charge for the kill.' }, mortar: { men: ['mortar', B, B], cost: 114 },
      scout: { n: 'Fiat 508 CM', model: 'fiat', cost: 60 }, apc: { n: 'S.37 armoured carrier', model: 's37', w: ['pintle'], spd: 10.8, len: 5 }, gun: { n: '47 mm gun', gun: 'g47', men: ['at47', B, B, B], cost: 110, spd: 3.2, d: 'Small, cheap and easy to move. Needs side shots on heavy armour.' },
      tank: { n: 'M15/42', model: 'm15', cost: 200, cap: 3, hp: 122, arm: [62, 36, 30], w: ['t47', 'coax'], turret: .8, spd: 8.4, len: 5.2, d: 'Light but cheap. Win with numbers and flanks.' }, td: { n: 'Semovente 75/18', model: 'semo', cost: 185, cap: 3, hp: 118, arm: [76, 34, 26], w: ['t75h'], low: 1, arc: .3, len: 5.1, d: 'Very low assault gun. Good against tanks and houses alike.' }, heavy: { n: 'P 26/40', model: 'p40', cost: 330, cap: 5, hp: 168, arm: [92, 56, 48], w: ['t75l', 'coax'], turret: .6, spd: 7.6, len: 5.8, r: 3, d: 'Italy’s strongest tank. Costs less than other heavies.' },
      boat: { n: 'MAS boat', model: 's_it_tb', cost: 135, hp: 64, spd: 18.5, len: 17 }, dd: { n: 'Soldati-class destroyer', model: 's_it_dd', cost: 325, spd: 11.8 }, ca: { n: 'Zara-class cruiser', model: 's_it_ca', cost: 640, hp: 930, arm: [105, 95, 65] } } },
  de: { n: 'Germany', adj: 'German', perk: 'Gunnery: tank and anti-tank guns are 10% more accurate.', mod: { acc: 1.1 },
    look: { cloth: '#5a6150', legs: '#5c5f54', helmet: '#474b41', gear: '#2f2c27', shape: 'stahl' }, paint: { base: '#8f7c4b', alt: '#86744a', camo: 1, mark: 'cross' },
    units: {
      eng: { n: 'Pioneer squad' },
      rifle: { n: 'Grenadier squad', men: [B, B, 'gpmg', B, S, B, B, B], cost: 95, d: 'Built around a light machine gun. Best at range.' }, mg: { men: ['hmg', B, B, B] }, at: { men: ['schreck', B, 'schreck', S], cost: 95, d: 'Hits harder than the bazooka, reloads slower.' }, mortar: { men: ['mortar', B, B] },
      scout: { n: 'Kübelwagen', model: 'kubel' }, apc: { n: 'Sd.Kfz. 251', model: 'hanomag' }, gun: { n: '75 mm Pak 40', gun: 'pak', men: ['at75', B, B, B], cost: 155, spd: 2.3 },
      tank: { n: 'Panzer IV H', model: 'pz4', cost: 270, hp: 142, arm: [82, 36, 26], w: ['t75l', 'coax'], turret: .6, spd: 8.2, d: 'Better gun, thinner sides.' }, td: { n: 'StuG III G', model: 'stug', cost: 225, hp: 130, arm: [92, 34, 26], w: ['t75l'], low: 1, spd: 8, d: 'Low and well armoured, but has no turret.' }, heavy: { n: 'Tiger I', model: 'tiger', cost: 460, hp: 225, arm: [118, 82, 80], w: ['t88', 'coax'], turret: .32, spd: 6.4, turn: .55, r: 3.4, len: 6.8, d: 'Outranges everything. Slow to turn its turret.' },
      boat: { n: 'S-boat', model: 's_de_tb', cost: 160, hp: 84, len: 22 }, dd: { n: 'Type 1936A destroyer', model: 's_de_dd', cost: 345, hp: 415 }, ca: { n: 'Leipzig-class cruiser', model: 's_de_ca', cost: 610, hp: 850, w: ['n152', 'torp', 'bofors'] } } },
  jp: { n: 'Japan', adj: 'Japanese', perk: 'Resolve: infantry is suppressed 12% less.', mod: { sup: .88 },
    look: { cloth: '#7e7349', legs: '#7a6f48', helmet: '#5f5a37', gear: '#6a4a2c', shape: 't90' }, paint: { base: '#6a5f38', alt: '#5e5634', camo: 3, mark: 'disc' },
    units: {
      eng: { n: 'Assault engineers' },
      rifle: { men: [B, B, 'lmg', B, B, S, B, B, B, B], cost: 98, d: 'Ten men who keep moving under fire.' }, mg: { n: 'Type 92 gun team', men: ['hmg', B, B, B] }, at: { n: 'Tank-assault team', men: ['charge', 'atr', 'charge', B], cost: 90, d: 'Charges for close quarters, one 20 mm rifle for reach.' }, mortar: { men: ['mortar', B, B], cost: 112 },
      scout: { n: 'Type 95 scout car', model: 'kuro', cost: 60 }, apc: { n: 'Type 1 Ho-Ha', model: 'hoha' }, gun: { n: '47 mm Type 1 gun', gun: 'g47', men: ['at47', B, B, B], cost: 115, spd: 2.9, d: 'Low and quick to hide. Needs side shots on heavy armour.' },
      tank: { n: 'Type 97 Chi-Ha Kai', model: 'chiha', cost: 195, cap: 3, hp: 118, arm: [52, 34, 26], w: ['t47', 'coax'], turret: .8, spd: 8.6, len: 5.5, d: 'Light but cheap. Win with numbers and flanks.' }, td: { n: 'Type 1 Ho-Ni', model: 'honi', cost: 190, cap: 3, hp: 104, arm: [66, 28, 20], w: ['t75h'], arc: .3, spd: 8.6, len: 5.5, d: 'Open gun carriage. Strong punch, thin sides.' }, heavy: { n: 'Type 3 Chi-Nu', model: 'chinu', cost: 325, cap: 5, hp: 160, arm: [86, 48, 40], w: ['t75l', 'coax'], turret: .55, spd: 7.8, len: 5.7, r: 3, d: 'A long 75 mm gun on a proven hull. Costs less than other heavies.' },
      boat: { n: 'Type T-14 torpedo boat', model: 's_jp_tb', cost: 140, hp: 66, len: 17 }, dd: { n: 'Fubuki-class destroyer', model: 's_jp_dd', cost: 355, w: ['n127', 'ltorp', 'oer'], d: 'Its torpedoes outrange every other navy’s.' }, ca: { n: 'Mogami-class cruiser', model: 's_jp_ca', cost: 660, hp: 910, w: ['n152', 'ltorp', 'oer'], d: 'Heavy guns forward and long-range torpedoes.' } } },
  fr: { n: 'France', adj: 'French', perk: 'Artillery: barrages cost 20% less and recharge faster.', mod: { ops: .8 },
    look: { cloth: '#7a6a47', legs: '#75674a', helmet: '#4e5236', gear: '#5c4428', shape: 'adrian' }, paint: { base: '#5d6138', alt: '#535632', camo: 4, mark: 'roundel' },
    units: {
      eng: { n: 'Sapper squad' },
      rifle: { men: [B, B, 'gpmg', B, S, B, B, B, B], cost: 98, d: 'A steady squad with a good light machine gun.' }, mg: { n: 'Hotchkiss gun team', men: ['hmg', B, B, B] }, at: { n: 'Bazooka team', men: ['rocket', S, 'rocket', B], cost: 90, d: 'Ambushes armour under 60 m. Aim for sides and rear.' }, mortar: { men: ['mortar', B, B], cost: 114 },
      scout: { n: 'Laffly V15', model: 'laffly' }, apc: { n: 'Lorraine 38L', model: 'lorr', cost: 105, hp: 58, len: 4.4, r: 2.3, spd: 9.8 }, gun: { n: '47 mm SA 37 gun', gun: 'sa37', men: ['at47f', B, B, B], cost: 130, spd: 2.8 },
      tank: { n: 'Somua S35', model: 's35', cost: 225, hp: 132, arm: [72, 58, 50], w: ['t47', 'coax'], turret: .6, spd: 8.8, len: 5.4, d: 'Cast armour that is good all round. Small gun.' }, td: { n: 'SAu 40', model: 'sau40', cost: 215, hp: 118, arm: [72, 46, 36], w: ['t75h'], arc: .3, len: 5.4, d: 'Self-propelled 75 mm gun on the Somua hull.' }, heavy: { n: 'Char B1 bis', model: 'b1', cost: 385, hp: 215, arm: [96, 92, 88], w: ['t47', 't75h', 'coax'], turret: .5, spd: 5.8, len: 6.4, d: 'Hull gun and turret gun together. No weak side.' },
      boat: { n: 'Vosper torpedo boat', model: 's_fr_tb', cost: 150 }, dd: { n: 'Le Fantasque-class destroyer', model: 's_fr_dd', cost: 355, hp: 410, spd: 12.4, d: 'The fastest destroyers afloat. Escorts and shells beaches.' }, ca: { n: 'La Galissonnière-class cruiser', model: 's_fr_ca', cost: 620, hp: 880, w: ['n152', 'torp', 'bofors'] } } },
};
// ---- things engineers build. `makes` lists the unit kinds a building turns out, `ops` the support it unlocks.
const bld = (n, cost, time, hp, w, d, h, o) => ({ n, cls: 'bld', bld: 1, icon: 'bld', cap: 0, cost, time, hp, bw: w, bd: d, bh: h, w: [], len: Math.max(w, d), r: Math.min(w, d) / 2, arm: [30, 30, 30], sight: 70, eye: Math.max(3, h), spd: 0, turn: 0, ...o });
const line = (n, cost, time, o) => ({ n, line: 1, cost, time, step: 3, group: 'def', ...o });
export const BUILDS = {
  hq:       bld('Headquarters', 380, 45, 1500, 19, 13, 4.6, { group: 'base', sight: 115, makes: ['eng', 'inf', 'rec'], ops: ['smoke', 'decoy', 'recon'], heal: 1, lose: 45, d: 'Trains engineers, riflemen and scouts. Losing it hurts badly.' }),
  barracks: bld('Barracks', 120, 18, 700, 18, 8, 3.4, { group: 'base', makes: ['inf', 'eng', 'mg', 'at', 'mor'], d: 'Trains every kind of infantry.' }),
  supply:   bld('Supply depot', 130, 16, 480, 14, 10, 2.6, { group: 'base', inc: .8, max: 4, d: 'Adds 0.8 supply every second. Up to four.' }),
  depot:    bld('Motor pool', 160, 22, 800, 20, 12, 4.4, { group: 'base', makes: ['rec', 'apc', 'gun'], d: 'Scout cars, half-tracks and towed guns.' }),
  factory:  bld('Tank works', 260, 30, 1100, 24, 15, 7, { group: 'base', needs: 'depot', makes: ['tank', 'td', 'hvy'], d: 'Tanks and tank destroyers. Needs a motor pool.' }),
  yard:     bld('Shipyard', 200, 26, 1000, 24, 20, 5, { group: 'base', coast: 1, makes: ['tb', 'dd', 'ca'], d: 'Builds warships. Place it on the shore.' }),
  air:      bld('Airfield', 240, 30, 800, 52, 24, 5, { group: 'base', needs: 'barracks', ops: ['recon', 'strike', 'bombers', 'paras'], d: 'Unlocks air strikes, and bombers and paratroopers once researched. Needs barracks.' }),
  battery:  bld('Howitzer battery', 190, 22, 420, 20, 10, 1.6, { group: 'base', needs: 'barracks', ops: ['barrage', 'rockets'], d: 'Unlocks artillery barrages, and rockets once researched. Needs barracks.' }),
  tower:    bld('Watchtower', 60, 10, 220, 4, 4, 8.5, { group: 'def', sight: 200, eye: 10, hold: 1, lose: 2, d: 'Sees very far. One squad can fire from the top.' }),
  pillbox:  bld('Pillbox', 120, 18, 900, 7, 6, 2.4, { group: 'def', sight: 120, eye: 2.2, hold: 1, hard: 1, w: ['hmg'], arm: [60, 60, 40], turret: 2.5, lose: 4, d: 'Concrete machine-gun post. A squad can shelter inside.' }),
  nest:     bld('Gun emplacement', 150, 18, 420, 7, 7, 1.4, { group: 'def', sight: 130, eye: 2, w: ['at75'], turret: .9, lose: 4, d: 'Dug-in 75 mm gun that turns every way. Stops tanks.' }),
  lab:      bld('Research facility', 180, 22, 700, 18, 14, 5, { group: 'base', needs: 'barracks', study: 1, d: 'Researches new units, weapons and upgrades. Needs barracks.' }),
  coastal:  bld('Coastal battery', 230, 26, 900, 12, 10, 3.6, { group: 'def', sight: 190, eye: 6, hard: 1, w: ['n127'], arm: [70, 70, 50], turret: .4, sea: 1, lose: 7, d: 'Heavy twin gun that duels with ships.' }),
  flak:     bld('Flak position', 90, 14, 300, 6, 6, 1.4, { group: 'def', sight: 110, eye: 2.2, w: ['ac20'], turret: 3, flak: 115, lose: 3, d: 'Shoots down aircraft over it, and light vehicles near it.' }),
  trench:   line('Trench', 7, 1.5, { d: 'Drag a line. Best cover there is; hides men from tanks.' }),
  bags:     line('Sandbags', 5, .9, { step: 2.3, d: 'Drag a line. Solid cover in the open.' }),
  wire:     line('Barbed wire', 5, .8, { d: 'Drag a line. Stops infantry and cars; tanks crush it.' }),
  hogs:     line('Tank obstacles', 9, 1.2, { step: 3.4, d: 'Drag a line of steel hedgehogs. Tanks cannot pass.' }),
  mines:    line('Mines', 14, 1.6, { step: 4.5, d: 'Drag a line. Hidden until someone steps on them.' }),
  fleet:    bld('Transport fleet', 0, 0, 3000, 12, 84, 9, { afloat: 1, study: 1, len: 84, beam: 12, r: 24, arm: [42, 42, 42], sight: 150, eye: 12, makes: [], ops: ['smoke', 'recon'], heal: 1, lose: 60, d: 'Your ships offshore. Troops and tanks leave from here.' }),
};
for (const k in BUILDS) { const d = BUILDS[k]; d.id = 'b_' + k; d.key = k; }
export const UNITS = {}, ROSTER = {};
for (const k in NATIONS) { const N = NATIONS[k]; N.id = k; ROSTER[k] = []; for (const u in N.units) {
  const d = { ...BASE[u], ...N.units[u], id: k + '_' + u, nat: k, role: u }; if (d.men) { d.cost = Math.round(d.cost * (N.mod.inf || 1)); d.spd *= N.mod.spd || 1; } if (d.men || u === 'scout') d.sight = Math.round(d.sight * (N.mod.sight || 1)); UNITS[d.id] = d; ROSTER[k].push(d.id);
} }
export const unitId = (nat, role) => nat + '_' + role;
export const OPS = {
  recon:   { n: 'Recon flight', cost: 50, cd: 55, unlock: 0, r: 95, d: 'A plane reveals this area for 18 seconds.' },
  smoke:   { n: 'Smoke screen', cost: 45, cd: 40, unlock: 0, r: 26, d: 'Blocks sight for 28 seconds. Cross open ground behind it.' },
  decoy:   { n: 'Decoy column', cost: 60, cd: 100, unlock: 30, r: 18, d: 'Three dummy tanks drive here. The enemy reacts as if they were real.', land: 1 },
  barrage: { n: 'Artillery barrage', cost: 165, cd: 90, unlock: 0, r: 30, d: 'Fourteen heavy shells after a short delay.' },
  strike:  { n: 'Air strike', cost: 230, cd: 110, unlock: 0, r: 24, d: 'A fighter-bomber drops two bombs. Kills armour and hurts ships.' },
  bombers: { n: 'Bomber run', cost: 340, cd: 170, unlock: 0, tech: 'bombers', r: 45, d: 'Three bombers drop a line of ten bombs. Levels buildings.' },
  rockets: { n: 'Rocket salvo', cost: 200, cd: 110, unlock: 0, tech: 'rockets', r: 42, d: 'Thirty-two rockets land in a few seconds over a wide area. Terrifies infantry.' },
  paras:   { n: 'Paratroopers', cost: 210, cd: 130, unlock: 0, tech: 'paras', r: 16, land: 1, d: 'A rifle squad and a tank-hunter team drop here, behind the lines if you like.' },
};
export const opCost = (nat, k) => k === 'barrage' ? Math.round(OPS[k].cost * (NATIONS[nat].mod.ops || 1)) : OPS[k].cost;
export const opCd = (nat, k) => k === 'barrage' ? Math.round(OPS[k].cd * (NATIONS[nat].mod.ops || 1)) : OPS[k].cd;
// ---- research. `col` groups the cards on screen; effects are read by the simulation through side.tech
export const TECH = {
  heavy:     { n: 'Heavy tank programme', col: 'land', cost: 260, time: 45, needs: 'factory', d: 'Unlocks your heavy tank at the tank works.' },
  shells:    { n: 'Hardened shells', col: 'land', cost: 180, time: 40, d: 'Tank and anti-tank guns pierce 12% more armour.' },
  plate:     { n: 'Extra armour', col: 'land', cost: 200, time: 45, needs: 'depot', d: 'Vehicles take 15% more damage before they are lost.' },
  engines:   { n: 'Engine tuning', col: 'land', cost: 130, time: 30, d: 'Vehicles and ships move 12% faster.' },
  training:  { n: 'Veteran training', col: 'land', cost: 170, time: 40, d: 'Infantry shoots 15% better and is suppressed 10% less.' },
  bombers:   { n: 'Bomber command', col: 'sky', cost: 220, time: 45, d: 'Unlocks bomber runs at the airfield.' },
  paras:     { n: 'Airborne school', col: 'sky', cost: 200, time: 45, d: 'Unlocks paratroopers at the airfield.' },
  rockets:   { n: 'Rocket artillery', col: 'sky', cost: 190, time: 40, d: 'Unlocks rocket salvos at the howitzer battery.' },
  radar:     { n: 'Radar', col: 'sky', cost: 150, time: 35, d: 'Buildings see 35% farther and ships 15% farther.' },
  cruisers:  { n: 'Cruiser programme', col: 'sea', cost: 260, time: 45, navy: 1, d: 'Unlocks your cruiser at the shipyard.' },
  torpedoes: { n: 'Improved torpedoes', col: 'sea', cost: 170, time: 40, navy: 1, d: 'Torpedoes run 20% faster and reload 25% sooner.' },
  supply:    { n: 'Logistics', col: 'home', cost: 200, time: 40, d: '15% more supply.' },
  concrete:  { n: 'Reinforced concrete', col: 'home', cost: 160, time: 35, d: 'New and existing buildings are 35% tougher, and engineers build 30% faster.' },
  medicine:  { n: 'Field medicine', col: 'home', cost: 150, time: 35, d: 'Squads replace losses twice as fast, at half the cost.' },
};
// The two teams. Team 0 starts in the south and is always blue, team 1 in the north and red.
export const TEAMS = [{ n: 'Blue', color: '#7fb2d9' }, { n: 'Red', color: '#e2805f' }];
export const RULES = { start: 520, base: 3.6, perPoint: .9, cap: 44, resolve: 400, drain: .24, relief: .3 };
// How big the armies get. cap: strength limit, units: about how many units that is, inc: income, build: how fast buildings turn units out,
// line: orders waiting per building, bank: most supply that can be saved, grief: how much one loss hurts morale, force: strength at the start
export const SIZES = [
  { n: 'Company', cap: 44, units: 18, inc: 1, build: 1, line: 6, bank: 1500, grief: 1, force: 0 },
  { n: 'Battalion', cap: 120, units: 50, inc: 2.4, build: 1.8, line: 10, bank: 3000, grief: .43, force: 34 },
  { n: 'Regiment', cap: 300, units: 125, inc: 5.5, build: 3.4, line: 16, bank: 6000, grief: .2, force: 90 },
  { n: 'Division', cap: 600, units: 250, inc: 10.5, build: 5.5, line: 24, bank: 10000, grief: .11, force: 190 }
];
export const CRAFT = { hp: 85, arm: [12, 8, 8], spd: 8.6, turn: 1.1, board: 2.4, land: 1.5 };
