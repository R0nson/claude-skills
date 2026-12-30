// The battlefields. Everything here is plain data, no graphics. One shared pipeline turns a map definition into
// heights, roads, vegetation, buildings and the gameplay grids; `useMap` switches the active definition.
import { Noise, rng, hash2, clamp, lerp, smoothstep, TAU, dist, sin, cos, atan2, exp, hypot } from './util.js';

export const SIZE = 640, HALF = SIZE / 2;
export const HS = 512, HV = HS + 1, HC = SIZE / HS;   // height grid
export const GN = 256, GC = SIZE / GN;                // gameplay grid
export const FIELD = { WHEAT: 0, PASTURE: 1, PLOUGH: 2, STUBBLE: 3, ORCHARD: 4, CLOVER: 5, YARD: 6 };
const LIM = HALF - 3, E = Math.PI / 2;

export const BTYPES = {  // w: along the front, d: depth, h: wall height, r: roof rise
  cottage: { w: 9, d: 7, h: 3.4, r: 3.4, hp: 420 }, house: { w: 10, d: 8, h: 6, r: 3.6, hp: 560 }, row: { w: 15, d: 8, h: 6.2, r: 3.6, hp: 700 },
  barn: { w: 15, d: 9, h: 4.4, r: 4.6, hp: 480 }, mairie: { w: 14, d: 10, h: 7.2, r: 4.2, hp: 820 }, church: { w: 10, d: 24, h: 8, r: 6, hp: 1100 },
  khata: { w: 10, d: 6.4, h: 2.7, r: 3.6, hp: 360 }, hut: { w: 8, d: 6, h: 2.6, r: 3, hp: 240 }, bunker: { w: 8, d: 6.5, h: 2.5, r: .5, hp: 1700, hard: 1 }, light: { w: 6, d: 6, h: 17, r: 3, hp: 900 }
};
const N = new Noise(1944), N2 = new Noise(66);
const mirrorPts = pts => pts.map(([x, z]) => [-x, -z]);
const curve = (pts, step = 1.5) => { // Catmull-Rom, evenly sampled
  const out = []; for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(2, Math.ceil(dist(...p1, ...p2) / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(a => .5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3))); }
  } out.push(pts[pts.length - 1]); return out;
};

// Infinite patchwork of fields: exact Voronoi edges on a jittered grid. `f`: cell size, share of each field type, open centre.
const patchwork = f => (x, z) => {
  const PC = f.size, wx = x + N.at(x / 70, z / 70) * 9, wz = z + N2.at(x / 70, z / 70) * 9;
  const ci = Math.floor(wx / PC), cj = Math.floor(wz / PC); let bd = 1e9, bx = 0, bz = 0, bi = 0, bj = 0; const S = [];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const a = ci + i, b = cj + j, sx = (a + .5 + (hash2(a, b, 1) - .5) * .72) * PC, sz = (b + .5 + (hash2(a, b, 2) - .5) * .72) * PC, d = (sx - wx) * (sx - wx) + (sz - wz) * (sz - wz);
    S.push(sx, sz, a, b); if (d < bd) { bd = d; bx = sx; bz = sz; bi = a; bj = b; }
  }
  let e = 1e9, ph = 0;
  for (let k = 0; k < S.length; k += 4) {
    if (S[k + 2] === bi && S[k + 3] === bj) continue;
    const dx = S[k] - bx, dz = S[k + 1] - bz, l = hypot(dx, dz), d = Math.abs((wx - (S[k] + bx) / 2) * dx + (wz - (S[k + 1] + bz) / 2) * dz) / l;
    if (d < e) { e = d; ph = hash2(bi + S[k + 2], bj + S[k + 3], 5); }
  }
  const h = hash2(bi, bj, 3); let type = f.share.findIndex(s => h < s); if (type < 0) type = 5;
  if (hypot(bx, bz) < f.clear) type = 1;
  return { type, edge: e, pair: ph, tint: hash2(bi, bj, 9), ang: Math.round(hash2(bi, bj, 4) * 6) * .52, cx: bx, cz: bz };
};
const wild = (x, z) => ({ type: 1, edge: 40, pair: 1, tint: .5 + .4 * N2.at(x / 60, z / 60), ang: 0, cx: 0, cz: 0 }); // no fields at all
const far = (h, x, z, rise = 46) => { const r = hypot(x, z); return r > 360 ? h + smoothstep(360, 1500, r) * (rise + rise * .87 * N.fbm(x / 420, z / 420, 3)) : h; };
const isle = (x, z, cx, cz, r, sq = 1, k = 0) => { const dx = x - cx, dz = (z - cz) * sq, a = r * (.13 * N.at(x / 34 + k, z / 34) + .07 * N2.at(x / 13, z / 13)); return r + a - hypot(dx, dz); };
const seabed = s => s > -4 ? s * .28 : s > -26 ? -1.12 + (s + 4) * .19 : -5.3 - Math.min(5, (-26 - s) * .06);

// ==================================================================== 1. Valcourt, a river valley in bocage country
const valcourt = (() => {
  const FORDS = [-205, 205], hl = 16, hw = 4.1;
  const riverZ = x => (34 * sin(x * .0125) + 8 * sin(x * .034)) * smoothstep(0, 110, Math.abs(x));
  const fordK = x => Math.max(0, 1 - Math.min(Math.abs(x - FORDS[0]), Math.abs(x - FORDS[1])) / 16);
  const riverW = x => 8.6 + 1.6 * sin(x * .043 + 1) + 2.5 * smoothstep(0, 1, fordK(x));
  const rd = (x, z) => { const s = (riverZ(x + 1) - riverZ(x - 1)) / 2; return Math.abs(z - riverZ(x)) / Math.sqrt(1 + s * s); };
  const zW = riverZ(FORDS[0]), zE = riverZ(FORDS[1]);
  return {
    id: 'valcourt', n: 'Valcourt', place: 'Normandy, 1944', kind: 'land', d: 'A river valley of hedges and stone villages. One bridge, two fords.', theme: 'bocage', river: { z: riverZ, w: riverW }, bridge: { x: 0, z: 0, hw, hl }, fords: FORDS, fair: 1,
    shore: (x, z) => rd(x, z) - riverW(x), deckY: z => 2.75 + .55 * (1 - (z / hl) * (z / hl)), onBridge: (x, z) => Math.abs(x) < hw && Math.abs(z) < hl,
    parcel: patchwork({ size: 86, share: [.3, .6, .73, .86, .94], clear: 62 }), base: [{ x: -52, z: 276 }, { x: 52, z: -276 }], own: [-1, -1, -1, 0, 1], village: [44, 72],
    baseH(x, z) {
      const dr = rd(x, z), w = riverW(x); let h = 2.3 + 7.5 * smoothstep(14, 130, dr) + 7 * smoothstep(110, 330, dr);
      h += (N.fbm(x / 150, z / 150, 3) * 6.5 + N2.fbm(x / 42, z / 42, 3) * 1.5) * smoothstep(16, 90, dr);
      for (const s of [1, -1]) { const dx = x - 165 * s, dz = z - 122 * s, u = (dx * .93 + dz * .37) / 62, v = (-dx * .37 + dz * .93) / 34; h += 16 * exp(-(u * u + v * v)); } // two ridges, mirrored through the bridge
      return lerp(lerp(-2.3, -.42, smoothstep(0, .55, fordK(x))), far(h, x, z), smoothstep(w - 1.5, w + 6.5, dr));
    },
    points: [['Valcourt', 0, 0, 36], ['Mill ford', -205, zW, 30], ['Alder ford', 205, zE, 30], ['Duval farm', -80, 130, 28], ['Morel farm', 80, -130, 28]],
    site({ B, road }) {
      const south = [[-205, zW + 12], [-203, zW + 48], [-160, 118], [-78, 152], [9, 172], [78, 142], [128, 72], [172, 52], [205, zE + 32], [205, zE + 12]];
      road(6.6, [[-34, 400], [-30, 320], [-20, 245], [8, 185], [6, 110], [0, 58], [0, 16], [0, -16], [0, -58], [-6, -110], [-8, -185], [20, -245], [30, -320], [34, -400]], { main: 1 }); road(4.6, south); road(4.6, mirrorPts(south));
      FORDS.forEach((x, i) => road(5, [[x, [zW, zE][i] - 14], [x, [zW, zE][i] + 14]], { ford: 1 }));
      B('house', -11.5, 27, E); B('row', -11.5, 42, E); B('house', 11.5, 28, -E); B('cottage', 11.8, 40, -E); B('cottage', -12, 60, E); B('house', 12, 54, -E); B('mairie', -31, 34, E); B('cottage', 31, 33, -E); B('barn', 33, 55, 0);
      B('house', 11.5, -27, -E); B('row', 11.5, -42, -E); B('house', -11.5, -28, E); B('cottage', -11.8, -40, E); B('cottage', 12, -60, -E); B('house', -12, -54, E); B('church', 33, -40, 0); B('cottage', -31, -33, E); B('barn', -33, -55, 0);
      B('house', -97, 124, E); B('barn', -80, 108, 0); B('barn', -61, 128, -E); B('cottage', -96, 141, E); B('house', 97, -124, -E); B('barn', 80, -108, Math.PI); B('barn', 61, -128, E); B('cottage', 96, -141, -E);
      B('house', -186, zW + 27, -E); B('cottage', -223, zW - 27, E); B('house', 186, zE - 27, E); B('cottage', 223, zE + 27, -E);
      B('barn', -135, 212, .4); B('barn', 135, -212, .4); B('barn', 252, 178, 1.2); B('barn', -252, -178, 1.2); B('cottage', 72, 196, -.6); B('cottage', -72, -196, 2.5);
    },
    copse: [[-158, 226, 34], [158, -226, 34], [-272, 58, 30], [272, -58, 30], [248, 240, 40], [-248, -240, 40], [150, 262, 24], [-150, -262, 24]],
    plant({ R, T, wall, bags, nearB, roadD }) {
      for (let x = -LIM; x < LIM; x += 6 + R() * 9) for (const s of [1, -1]) if (R() < .62 && Math.abs(x) > 26 && Math.min(...FORDS.map(f => Math.abs(x - f))) > 24) { const z = riverZ(x) + s * (riverW(x) + 7.5 + R() * 3.5); if (!nearB(x, z, 5) && roadD(x, z) > 3) T(x, z, R() < .7 ? 'willow' : 'poplar', .85); }
      for (const s of [1, -1]) {
        wall(-6 * s, 68 * s, -24 * s, 68 * s); wall(-24 * s, 68 * s, -24 * s, 50 * s); wall(7 * s, 66 * s, 24 * s, 66 * s); wall(20 * s, 24 * s, 20 * s, 44 * s); wall(20 * s, 24 * s, 40 * s, 24 * s); wall(-20 * s, 20 * s, -42 * s, 20 * s); wall(-42 * s, 20 * s, -42 * s, 48 * s);
        wall(-104 * s, 114 * s, -90 * s, 102 * s); wall(-68 * s, 101 * s, -52 * s, 112 * s); wall(-52 * s, 112 * s, -52 * s, 142 * s, .25); wall(-104 * s, 114 * s, -106 * s, 148 * s, .1); wall(-106 * s, 148 * s, -88 * s, 150 * s);
        const z = s > 0 ? zW : zE; wall(-178 * s, z + 34 * s, -178 * s, z + 18 * s); wall(-196 * s, z + 36 * s, -178 * s, z + 36 * s);
        for (const [bx, bz, r] of [[-14, 17.5, 0], [14, 17.5, 0], [-80, 96, 0], [-118, 128, E], [-226, zW * s + 20, 0], [-190, zW * s + 17, 0], [150, 96, .6], [176, 88, .1], [60, 88, 0], [-40, 92, 0]]) bags(bx * s, bz * s, r + (s < 0 ? Math.PI : 0));
      }
      // the churchyard and a few barricades balance the open north bank
      wall(20, -24, 44, -24, 0); wall(44, -24, 44, -56, .05); wall(20, -57, 44, -57, .05); wall(-20, -24, -20, -46, .05); wall(-24, -62, -6.5, -66, 0);
      for (const [x, z, r] of [[-17, -17.6, 0], [17, -17.8, 0], [-26, -21, .2], [26, -20, -.2]]) bags(x, z, r + Math.PI);
    },
    shape: (x, z, h) => { const a = Math.abs(z); if (Math.abs(x) >= 9 || a <= 11 || a >= 34) return h; return lerp(h, a < hl - 1.5 ? 1.9 : 2.72, (1 - smoothstep(4.5, 9, Math.abs(x))) * (1 - smoothstep(17, 34, a))); },
  };
})();

// ==================================================================== 2. Zelena Balka, open wheat country cut by a ravine
const balka = (() => {
  const bz = x => 46 * sin(x * .0115) + 10 * sin(x * .031), cut = (x, z) => 1 - smoothstep(9, 50, Math.abs(z - bz(x)));
  return {
    id: 'balka', n: 'Zelena Balka', place: 'Dnipro steppe, 1943', kind: 'land', d: 'Wide wheat fields cut by a green ravine. Long views, tank country.', theme: 'steppe', fair: 1,
    parcel: patchwork({ size: 128, share: [.42, .52, .68, .84, .87], clear: 70 }), base: [{ x: 62, z: 276 }, { x: -62, z: -276 }], own: [-1, -1, -1, 0, 1], village: [52, 60], hedgeType: 'belt',
    baseH(x, z) { const k = cut(x, z); let h = 12 + N.fbm(x / 190, z / 190, 3) * 7 + N2.fbm(x / 60, z / 60, 2) * 1.1; for (const s of [1, -1]) { const u = (x + 170 * s) / 78, v = (z - 118 * s) / 46; h += 8 * exp(-(u * u + v * v)); } return far(h - 8.5 * k * (1 - .62 * exp(-(x / 30) * (x / 30))), x, z, 14); },
    points: [['Balka village', 0, 0, 38], ['West crossing', -190, -42, 30], ['East crossing', 190, 42, 30], ['Kolhosp yard', 92, 142, 30], ['Mill hill', -92, -142, 30]],
    site({ B, road }) {
      const side = [[34, 246], [96, 176], [150, 120], [186, 72], [190, 42], [200, 4], [172, -70], [96, -108], [-14, -152]];
      road(6.4, [[40, 400], [36, 320], [30, 230], [12, 130], [4, 60], [0, 0], [-4, -60], [-12, -130], [-30, -230], [-36, -320], [-40, -400]], { main: 1 }); road(4.6, side); road(4.6, mirrorPts(side));
      for (const s of [1, -1]) { const t = s > 0 ? 0 : Math.PI, P = (k, x, z, r) => B(k, x * s, z * s, r + t);
        P('khata', 15, 24, -E); P('khata', -13, 26, E); P('khata', 16, 44, -E); P('khata', -12, 48, E); P('khata', 36, 30, -E + .2); P('barn', -36, 40, .1); P('khata', 42, 10, 2.9); P('khata', -34, 14, .3);
        P('barn', 78, 130, .2); P('barn', 104, 128, .1); P('khata', 90, 160, 3.1); P('khata', 112, 152, -2.6); P('khata', 172, 62, 1.2); P('khata', 208, 34, -1.7); P('barn', -122, 214, .5); P('khata', 156, 214, -.8); }
      B('church', 30, -34, 0);
    },
    copse: [[-70, 30, 20], [70, -30, 20], [-250, 90, 30], [250, -90, 30], [252, 250, 38], [-252, -250, 38], [-150, 170, 22], [150, -170, 22]],
    plant({ R, T, wall, bags, roadD, nearB, inCopse }) {
      for (let x = -LIM; x < LIM; x += 5 + R() * 9) if (Math.abs(x) > 30 && R() < .5) { const z = bz(x) + (R() - .5) * 26; if (roadD(x, z) > 4 && !nearB(x, z, 5) && !inCopse(x, z)) T(x, z, R() < .6 ? 'willow' : 'oak', .8); }
      for (const s of [1, -1]) { const f = s < 0 ? Math.PI : 0; for (const [x, z, r] of [[-18, 62, .1], [22, 62, -.1], [92, 118, 0], [66, 140, E], [176, 24, .2], [214, 60, -.3], [-110, 74, .2], [-150, 92, .1], [60, 86, 0], [-60, 96, -.1], [-196, 20, .1], [-176, -16, .2]]) bags(x * s, z * s, r + f);
        wall(6 * s, 68 * s, 26 * s, 70 * s, .3); wall(60 * s, 120 * s, 60 * s, 150 * s, .35); }
    },
  };
})();

// ==================================================================== 3. Marais Beach, an assault from the sea
const marais = (() => {
  const coast = x => 158 + 7 * sin(x * .017 + 1) + 4 * sin(x * .045), DR = [-172, 4, 168];
  const draw = x => Math.max(...DR.map(d => 1 - smoothstep(13, 34, Math.abs(x - d))));
  return {
    id: 'marais', n: 'Marais Beach', place: 'Channel coast, 6 June 1944', kind: 'beach', d: 'Blue lands from the sea under fire. Red holds bunkers above the sand.', theme: 'coast', sea: 1, attack: 0, navy: [1, 0], nat: ['us', 'de'],
    shore: (x, z) => coast(x) - z, parcel: patchwork({ size: 92, share: [.24, .6, .7, .82, .92], clear: 0 }), base: [{ x: 40, z: 296 }, { x: 36, z: -276 }], port: [{ x: -70, z: 288 }, null], own: [-1, 1, 1, 0, 1], start: [600, 620], resolve: [430, 460], village: null, fleetMakes: ['eng', 'inf', 'mg', 'at', 'mor', 'rec', 'apc', 'gun', 'tank', 'td', 'hvy', 'tb', 'dd', 'ca'], air: [['strike', 'barrage'], null], coast,
    baseH(x, z) { const s = coast(x) - z; if (s < 2) return seabed(s); const d = draw(x), b = smoothstep(60, 100, s) * (1 - d) + smoothstep(56, 170, s) * d; return far(.55 + 2.2 * smoothstep(2, 50, s) + 12.5 * b + (N.fbm(x / 130, z / 130, 3) * 5 + N2.fbm(x / 40, z / 40, 2)) * smoothstep(90, 190, s), x, z, 26); },
    points: [['The draw', 4, 34, 32], ['West battery', -172, 26, 30], ['East battery', 168, 26, 30], ['Beach camp', -84, 122, 28], ['Saint-Marin', 8, -120, 38]],
    site({ B, road }) {
      road(5.4, [[4, 116], [4, 80], [6, 30], [0, -40], [4, -120], [10, -200], [10, -320], [12, -400]], { main: 1 }); road(4.6, [[-172, 104], [-172, 40], [-150, -20], [-80, -66], [0, -86], [84, -70], [150, -24], [168, 40], [168, 104]]); road(4.4, [[-300, -140], [-160, -150], [-60, -138], [4, -132], [80, -146], [200, -150], [320, -130]]);
      for (const [x, z, r] of [[-150, 50, 0], [-196, 48, 0], [-30, 56, 0], [38, 58, 0], [146, 50, 0], [192, 48, 0], [92, 60, 0], [-92, 58, 0]]) B('bunker', x, z, r);
      B('house', 16, 18, -E); B('cottage', -12, 14, E); B('cottage', -10, -6, E); B('house', 18, -8, -E); B('barn', -190, 0, .2); B('cottage', -160, -6, 1); B('barn', 186, 0, -.2); B('cottage', 156, -8, -1);
      B('house', -10, -104, E); B('row', 20, -106, -E); B('mairie', -30, -122, E); B('church', 40, -128, 0); B('house', 22, -150, -E); B('row', -8, -156, E); B('cottage', -40, -148, E); B('cottage', 58, -160, -E); B('barn', -66, -120, 0); B('barn', 120, -170, .3); B('cottage', -150, -170, 0); B('barn', -210, -160, .1);
    },
    copse: [[-90, -30, 24], [92, -22, 24], [-230, -80, 34], [232, -84, 34], [170, -246, 34], [-150, -240, 34]],
    plant({ R, wall, bags, hog }) {
      for (let x = -300; x < 300; x += 13 + R() * 6) for (const [o, k] of [[8, .75], [20, .7]]) if (R() < k && Math.min(...DR.map(d => Math.abs(x - d))) > 9) hog(x + R() * 5, coast(x) - o - R() * 5, R());
      for (let x = -290; x < 290; x += 26) if (draw(x) < .1) bags(x + R() * 8, coast(x) - 56 - R() * 5, 0);
      for (const [x, z, r] of [[-10, 74, 0], [20, 74, 0], [-186, 74, 0], [-158, 74, 0], [154, 74, 0], [182, 74, 0], [-60, 48, 0], [66, 50, 0], [-120, 40, 0], [120, 42, 0], [0, -84, 0], [30, -86, 0], [-30, -90, 0], [-140, 12, 0], [200, 14, 0]]) bags(x, z, r);
      wall(-24, -96, -24, -134, .1); wall(34, -98, 60, -98, .1); wall(30, 10, 30, 34, .1); wall(-26, 2, -26, 30, .15); wall(-24, 40, -12, 40, 0); wall(18, 40, 32, 40, 0); wall(-60, -106, -84, -106, .2);
    },
  };
})();

// ==================================================================== 4. Cape Sorrel Narrows, both armies need boats
const narrows = (() => {
  const cz = x => 118 + 9 * sin(x * .019 + .6) + 6 * sin(x * .041), IS = [[0, 0, 46, 1], [-204, 20, 36, 1.1], [204, -20, 36, 1.1]];
  const shore = (x, z) => Math.max(z - cz(x), -z - cz(-x), ...IS.map(([a, b, r, q]) => isle(x, z, a, b, r, q)));
  return {
    id: 'narrows', n: 'Cape Sorrel Narrows', place: 'Mediterranean strait, 1943', kind: 'channel', d: 'Two coasts, three islands. Win the water, then ferry the army across.', theme: 'coast', dry: 1, sea: 1, navy: [1, 1], nat: ['it', 'us'], fair: 1,
    shore, parcel: patchwork({ size: 90, share: [.22, .58, .7, .82, .95], clear: 60 }), base: [{ x: -58, z: 268 }, { x: 58, z: -268 }], port: [{ x: 116, z: 76 }, { x: -116, z: -76 }], own: [-1, -1, -1, 0, 1], start: [520, 520], village: null,
    baseH(x, z) { const s = shore(x, z); if (s < 2) return seabed(s); const c = Math.abs(z) < 70 && Math.abs(x) < 300 ? 1 : 0; return far(.55 + 1.5 * smoothstep(2, 14, s) + (c ? 4.6 * smoothstep(12, 46, s) : 7 * smoothstep(14, 90, s)) + (N.fbm(x / 120, z / 120, 3) * 6 + N2.fbm(x / 36, z / 36, 2)) * smoothstep(16, 80, s), x, z, 38); },
    points: [['Lighthouse isle', 0, 0, 34], ['Goat island', -204, 20, 28], ['Saint Ivo', 204, -20, 28], ['South port', -60, 158, 32], ['North port', 60, -158, 32]],
    site({ B, road }) {
      B('light', 12, -4, 0); B('cottage', -16, 10, .4); B('cottage', -6, -20, 2.2); B('bunker', -22, -12, 2.4); B('bunker', 24, 18, -.7); B('cottage', -210, 30, .2); B('hut', -196, 8, 1); B('cottage', 210, -30, 3.3); B('hut', 196, -8, 4.1);
      const rr = [[-300, 196], [-190, 176], [-100, 172], [-60, 168], [20, 178], [110, 182], [210, 170], [320, 190]];
      for (const s of [1, -1]) { const t = s > 0 ? 0 : Math.PI, P = (k, x, z, r) => B(k, x * s, z * s, r + t); road(5.4, [[-60, 136], [-60, 170], [-48, 220], [-30, 280], [-30, 400]].map(p => p.map(v => v * s)), { main: 1 }); road(4.6, rr.map(p => p.map(v => v * s)));
        P('row', -78, 146, E); P('house', -42, 146, -E); P('house', -80, 164, E); P('mairie', -36, 162, -E); P('cottage', -82, 184, E); P('church', -14, 196, 0); P('cottage', -36, 188, -E); P('barn', 80, 200, .1); P('cottage', 118, 164, .2); P('barn', -196, 196, .2); P('cottage', -222, 160, 0); P('cottage', 200, 188, 0); P('bunker', -112, 140, Math.PI); P('bunker', 6, 142, Math.PI); }
    },
    copse: [[-186, 232, 28], [186, -232, 28], [160, 246, 32], [-160, -246, 32], [-262, 246, 30], [262, -246, 30]],
    plant({ wall, bags, T, R, nearB }) {
      for (const s of [1, -1]) { const f = s < 0 ? Math.PI : 0; for (const [x, z, r] of [[-60, 128, Math.PI], [-96, 134, Math.PI], [-24, 134, Math.PI], [40, 136, Math.PI], [150, 142, Math.PI], [-180, 138, Math.PI], [14, 28, Math.PI], [-20, 26, Math.PI], [30, -2, E], [-218, 38, Math.PI], [-196, 40, Math.PI]]) bags(x * s, z * s, r + f + Math.PI); wall(-94 * s, 176 * s, -94 * s, 196 * s, .1); wall(-20 * s, 172 * s, -20 * s, 184 * s, .1); wall(56 * s, 176 * s, 100 * s, 180 * s, .3); }
      for (let i = 0; i < 26; i++) { const a = R() * TAU, k = i % 3, [cx, cz2, r] = IS[k], q = r * (.45 + R() * .4), x = cx + cos(a) * q, z = cz2 + sin(a) * q; if (!nearB(x, z, 6) && shore(x, z) > 9) T(x, z, 'pine', .8); }
    },
  };
})();

// ==================================================================== 5. Kirua Atoll, islands in the Pacific
const kirua = (() => {
  const IS = [[0, 0, 74, 1.25], [-196, -44, 46, 1], [196, 44, 46, 1], [-56, 190, 50, 1.25], [56, -190, 50, 1.25]], RK = [[-120, 96, 9], [120, -96, 9], [108, 118, 8], [-108, -118, 8], [262, -96, 10], [-262, 96, 10]];
  // the two halves of the map are the same coast turned round, so neither side has the shorter crossing
  const raw = (x, z) => Math.max(...IS.map(([a, b, r, q]) => isle(x, z, a, b, r, q)), ...RK.map(([a, b, r]) => r - dist(x, z, a, b) + 2 * N2.at(x / 6, z / 6))), shore = (x, z) => (raw(x, z) + raw(-x, -z)) / 2, bump = (x, z) => N2.fbm(x / 28, z / 28, 2);
  return {
    id: 'kirua', n: 'Kirua Atoll', place: 'Central Pacific, 1943', kind: 'islands', d: 'Five palm islands and an airstrip. Fleets first, then landings.', theme: 'tropic', sea: 1, navy: [1, 1], nat: ['us', 'jp'], fair: 1,
    shore, parcel: wild, base: [{ x: 60, z: 292 }, { x: -60, z: -292 }], port: [{ x: 150, z: 280 }, { x: -150, z: -280 }], own: [-1, -1, -1, 0, 1], start: [680, 680], fleet: 1, village: null, fleetMakes: ['eng', 'inf', 'mg', 'at', 'rec', 'apc', 'gun', 'tb'],
    baseH(x, z) { const s = shore(x, z); if (s < 2) return Math.max(-9, s > -22 ? s * .11 : -2.42 + (s + 22) * .3); return .55 + 1.9 * smoothstep(2, 16, s) + 2.6 * smoothstep(14, 44, s) + (bump(x, z) + bump(-x, -z)) * .65 * smoothstep(8, 26, s); },
    points: [['Airstrip', 0, 0, 40], ['Coral head', -196, -44, 30], ['Mission bay', 196, 44, 30], ['South island', -56, 190, 32], ['North island', 56, -190, 32]],
    site({ B, road }) {
      road(13, [[-58, 9], [-30, 5], [0, 0], [30, -5], [58, -9]], { main: 1, strip: 1 });
      for (const s of [1, -1]) { const t = s > 0 ? 0 : Math.PI, P = (k, x, z, r) => B(k, x * s, z * s, r + t); P('bunker', 26, 34, Math.PI); P('bunker', -34, 32, Math.PI + .3); P('hut', 6, 30, 0); P('hut', -10, 24, .3); P('barn', 38, 16, .2); P('hut', -204, -32, 1); P('hut', -186, -52, .2); P('bunker', -196, -16, 0); P('hut', -66, 186, .4); P('hut', -44, 196, 2); P('hut', -58, 206, 3); }
    },
    copse: [[-26, 40, 13], [26, -40, 13], [-210, -56, 14], [210, 56, 14], [-76, 200, 14], [76, -200, 14], [52, 26, 11], [-52, -26, 11]], wood: 'palm',
    plant({ T, R, bags, nearB, roadD, stackless }) {
      for (let i = 0; i < 210; i++) { const [cx, cz, r, q] = IS[i % 7 < 3 ? 0 : 1 + i % 4], a = R() * TAU, d = Math.sqrt(R()) * r, x = cx + cos(a) * d, z = cz + sin(a) * d / q; for (const s of [1, -1]) if (shore(x, z) > 5 && !nearB(x * s, z * s, 4) && roadD(x * s, z * s) > 5) T(x * s, z * s, 'palm', .95); }
      for (const s of [1, -1]) { const f = s < 0 ? Math.PI : 0; for (const [x, z, r] of [[0, 46, 0], [-20, 44, .2], [44, 34, -.5], [58, 8, -1.2], [-64, 170, Math.PI], [-196, -2, 0], [-220, -20, .7], [-180, -8, -.3], [16, 14, 0], [-22, 14, 0]]) bags(x * s, z * s, r + f); }
    },
  };
})();

// ==================================================================== 6. Iron Sound, ships only
const sound = (() => {
  const RK = [[-86, 34, 21], [86, -34, 21], [-150, 170, 15], [150, -170, 15], [214, 96, 24], [-214, -96, 24], [40, 132, 12], [-40, -132, 12], [-268, 60, 18], [268, -60, 18], [100, 224, 11], [-100, -224, 11]];
  const shore = (x, z) => Math.max(...RK.map(([a, b, r], i) => isle(x, z, a, b, r, i % 2 ? 1.3 : .85, i >> 1)), Math.abs(x) - 420 + 60 * N.at(z / 90, 3));
  return {
    id: 'sound', n: 'Iron Sound', place: 'Norwegian Sea, 1942', kind: 'sea', d: 'Warships only. Hold the sea lanes among the skerries.', theme: 'north', sea: 1, navy: [1, 1], nat: ['us', 'de'], ships: 1, fair: 1,
    shore, parcel: wild, base: [{ x: 0, z: 300 }, { x: 0, z: -300 }], port: [{ x: 0, z: 268 }, { x: 0, z: -268 }], own: [-1, -1, -1, 0, 1], start: [560, 560], fleet: 1, village: null, fleetMakes: ['tb', 'dd', 'ca'], air: [['strike'], ['strike']],
    baseH(x, z) { const s = shore(x, z); return s < 2 ? Math.max(-11, s * .5) : 1 + Math.min(26, s * .62) * (.75 + .5 * N2.fbm(x / 18, z / 18, 3)) + (Math.abs(x) > 380 ? smoothstep(0, 260, s) * (110 + 70 * N.fbm(x / 160, z / 160, 3)) : 0); },
    points: [['Mid lane', 0, 0, 44], ['West lane', -160, -20, 40], ['East lane', 160, 20, 40], ['South buoy', -40, 176, 38], ['North buoy', 40, -176, 38]],
    site() {}, copse: [], plant({ R, T, roadD }) { for (const [cx, cz, r] of RK) for (let i = 0; i < r * .5; i++) { const a = R() * TAU, q = Math.sqrt(R()) * r * .6, x = cx + cos(a) * q, z = cz + sin(a) * q; if (shore(x, z) > 5) T(x, z, 'pine', .7); } },
  };
})();

export const MAPS = [valcourt, balka, marais, narrows, kirua, sound];
export const mapDef = id => MAPS.find(m => m.id === id) || valcourt;

// ---- live bindings to the active map
export let DEF, shore, parcel, baseH, deckY, onBridge;
export function useMap(id) { const d = typeof id === 'string' ? mapDef(id) : id || valcourt; DEF = d; shore = d.shore || (() => 999); parcel = d.parcel; baseH = d.baseH; deckY = d.deckY || (() => 0); onBridge = d.onBridge || (() => false); return d; }
useMap('valcourt');

export function buildMap(id = 'valcourt') {
  const def = useMap(id), R = rng(4410), roads = [], buildings = [], trees = [], hedges = [], walls = [], stacks = [], poles = [], bags_ = [], hogs = [], copse = def.copse;
  const objectives = def.points.map(([name, x, z, r], i) => ({ id: i, key: 'ABCDE'[i], name, x, z, r, sea: def.ships ? 1 : 0 }));
  const B = (type, x, z, rot) => buildings.push({ type, x, z, rot, ...BTYPES[type], maxhp: BTYPES[type].hp, seed: buildings.length * 7 + 3, state: 0, occ: null, i: buildings.length });
  def.site({ B, road: (w, pts, o) => roads.push({ w, pts: curve(pts), ...o }) });
  const nearB = (x, z, m) => buildings.some(b => { const c = cos(b.rot), s = sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w / 2 + m && Math.abs(dx * s + dz * c) < b.d / 2 + m; });

  // ---- road distance field on the height grid
  const RD = new Float32Array(HV * HV).fill(99), RI = new Int32Array(HV * HV).fill(-1), RS = [];
  for (const rd of roads) for (const [x, z] of rd.pts) {
    const id = RS.length; RS.push({ x, z, w: rd.w, h: rd.ford ? null : baseH(x, z) });
    const gx = (x + HALF) / HC, gz = (z + HALF) / HC, k = 12;
    for (let j = Math.max(0, Math.floor(gz - k)); j <= Math.min(HS, gz + k); j++) for (let i = Math.max(0, Math.floor(gx - k)); i <= Math.min(HS, gx + k); i++) { const d = hypot(i - gx, j - gz) * HC - rd.w / 2, q = j * HV + i; if (d < RD[q]) { RD[q] = d; RI[q] = id; } }
  }
  for (let p = 0; p < 6; p++) for (let i = 1; i < RS.length - 1; i++) if (RS[i].h != null && RS[i - 1].h != null && RS[i + 1].h != null && dist(RS[i].x, RS[i].z, RS[i + 1].x, RS[i + 1].z) < 5) RS[i].h = (RS[i - 1].h + RS[i].h * 2 + RS[i + 1].h) / 4;
  const bil = (A, n, c, x, z) => { const fx = clamp((x + HALF) / c, 0, n - 1.001), fz = clamp((z + HALF) / c, 0, n - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, q = j * n + i; return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + n] * (1 - u) + A[q + n + 1] * u) * v; };
  const roadD = (x, z) => Math.abs(x) > HALF || Math.abs(z) > HALF ? 99 : bil(RD, HV, HC, x, z);

  // ---- vegetation
  const inCopse = (x, z) => copse.some(c => dist(x, z, c[0], c[1]) < c[2] * (1 + .25 * N.at(x / 14, z / 14))) && shore(x, z) > 6;
  const objD = (x, z) => Math.min(...objectives.map(o => dist(x, z, o.x, o.z)));
  const camp = (x, z) => !def.ships && def.base.some(b => shore(b.x, b.z) > 5 && Math.abs(x - b.x) < 92 && Math.abs(z - b.z) < 50);
  const T = (x, z, type, s) => camp(x, z) || trees.push({ x, z, type, s: s * (.82 + R() * .36), rot: R() * TAU, alive: 1 });
  const V = def.village, inV = V ? (x, z) => Math.abs(x) < V[0] && Math.abs(z) < V[1] : () => false, dryLand = def.river ? 17 - 9 : def.sea ? 16 : -1e9, belt = def.hedgeType === 'belt';
  const hedge = (x, z) => {
    if (Math.abs(x) > LIM || Math.abs(z) > LIM || (def.river ? riverGap(x, z) < 17 : shore(x, z) < (def.kind === 'beach' ? 108 : dryLand)) || nearB(x, z, 4) || roadD(x, z) < 1 || objD(x, z) < 15 || inV(x, z) || camp(x, z)) return 0;
    hedges.push({ x, z, s: .85 + R() * .4, rot: R() * TAU, alive: 1 }); return 1;
  };
  const riverGap = (x, z) => shore(x, z) + def.river.w(x);
  if (parcel !== wild) for (let z = -LIM; z < LIM; z += 1.85) for (let x = -LIM; x < LIM; x += 1.85) {
    const px = x + (R() - .5) * .5, pz = z + (R() - .5) * .5, p = parcel(px, pz);
    if (belt) { if (p.edge < 2.6 && p.pair < .36 && !inCopse(px, pz) && !inV(px, pz) && roadD(px, pz) > 3 && objD(px, pz) > 34 && !nearB(px, pz, 6)) { if (p.edge < .95) hedge(px, pz); if (R() < .14) T(px, pz, R() < .6 ? 'poplar' : 'oak', .8); } continue; }
    if (p.edge < .95 && p.pair < .74 && N2.at(px / 17 + p.pair * 40, pz / 17) < .3 && !inCopse(px, pz)) if (hedge(px, pz) && R() < .085) T(px + (R() - .5), pz + (R() - .5), R() < .75 ? 'oak' : def.dry ? 'pine' : 'poplar', .9);
  }
  for (const rd of roads) if (!rd.ford && !rd.strip) for (let i = 2; i < rd.pts.length - 2; i++) {
    const [x, z] = rd.pts[i], [x2, z2] = rd.pts[i + 1], l = dist(x, z, x2, z2) || 1, nx = -(z2 - z) / l, nz = (x2 - x) / l; if (def.sea && shore(x, z) < 40) continue;
    for (const s of [1, -1]) {
      const o = rd.w / 2 + 2.1; if (!belt && N.at(i / 11 + s * 20, rd.w) < .12 && !rd.main) hedge(x + nx * s * o, z + nz * s * o);
      if (rd.main && i % 8 === 0 && Math.abs(z) > 85 && !nearB(x, z, 9)) T(x + nx * s * 6.2, z + nz * s * 6.2, def.dry ? 'pine' : 'poplar', 1);
    }
    if (rd.main && i % 24 === 4 && Math.abs(z) < 300) poles.push({ x: x + nx * 4.9, z: z + nz * 4.9, rot: atan2(nx, nz) });
  }
  const wk = def.wood; for (const [cx, cz, r] of copse) for (let k = 0; k < r * r * (wk ? .2 : .11); k++) { const a = R() * TAU, q = Math.sqrt(R()) * r * 1.2, x = cx + cos(a) * q, z = cz + sin(a) * q; if (Math.abs(x) < LIM && Math.abs(z) < LIM && inCopse(x, z) && roadD(x, z) > 2.5 && !nearB(x, z, 5) && !trees.some(t => dist(t.x, t.z, x, z) < (wk ? 2.4 : 3.4))) T(x, z, wk || (R() < .8 ? (def.dry ? 'pine' : 'oak') : 'poplar'), 1); }
  if (parcel !== wild) for (let z = -HALF + 6; z < HALF - 6; z += 8.5) for (let x = -HALF + 6; x < HALF - 6; x += 8.5) {
    const p = parcel(x, z); if (inCopse(x, z) || camp(x, z) || roadD(x, z) < 4 || (def.river ? riverGap(x, z) < 24 : shore(x, z) < (def.kind === 'beach' ? 110 : 26)) || nearB(x, z, 5) || objD(x, z) < 10) continue;
    if (p.type === FIELD.ORCHARD && p.edge > 5) T(x + (R() - .5), z + (R() - .5), 'apple', 1);
    else if (p.type === FIELD.STUBBLE && p.edge > 8 && R() < .22) stacks.push({ x, z, s: .8 + R() * .5, rot: R() * TAU, alive: 1 });
    else if (p.type === FIELD.PASTURE && p.edge > 8 && R() < .012) T(x, z, def.dry ? 'pine' : 'oak', 1.15);
  }
  // ---- stone walls (3 m pieces), sandbags, beach obstacles
  const wall = (x0, z0, x1, z1, skip = .08) => { const L = dist(x0, z0, x1, z1), n = Math.round(L / 3), rot = atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t); if (R() > skip && !nearB(x, z, .3) && roadD(x, z) > .6 && shore(x, z) > 6) walls.push({ x, z, rot, alive: 1, seed: R() }); } };
  const bags = (x, z, r) => { if (nearB(x, z, 2)) return; const c = cos(r), s = sin(r); for (let k = -1; k <= 1; k++) bags_.push({ x: x + c * k * 2.3 + s * Math.abs(k) * .5, z: z - s * k * 2.3 + c * Math.abs(k) * .5, rot: r - k * .25, alive: 1 }); };
  def.plant({ R, T, hedge, wall, bags, hog: (x, z, r) => hogs.push({ x, z, rot: r * TAU, alive: 1 }), nearB, roadD, inCopse });

  // ---- heights
  const H = new Float32Array(HV * HV), bank = new Float32Array(HV * HV), bk = belt ? .3 : .75;
  for (const h of hedges) { const gx = (h.x + HALF) / HC, gz = (h.z + HALF) / HC; for (let j = Math.max(0, Math.floor(gz - 3)); j <= Math.min(HS, gz + 4); j++) for (let i = Math.max(0, Math.floor(gx - 3)); i <= Math.min(HS, gx + 4); i++) { const d = hypot(i - gx, j - gz) * HC / 1.7, q = j * HV + i; bank[q] = Math.max(bank[q], bk * exp(-d * d)); } }
  for (let j = 0; j < HV; j++) for (let i = 0; i < HV; i++) {
    const x = i * HC - HALF, z = j * HC - HALF, q = j * HV + i, rd = RD[q]; let h = baseH(x, z) + bank[q];
    if (rd < 9 && RS[RI[q]].h != null) h = lerp(h, RS[RI[q]].h - .3, 1 - smoothstep(.2, 6.5, rd));
    if (def.shape) h = def.shape(x, z, h); H[q] = h + N2.at(x / 3.1, z / 3.1) * .07;
  }
  for (const b of buildings) {
    b.y = bil(H, HV, HC, b.x, b.z); const c = cos(b.rot), s = sin(b.rot), m = hypot(b.w, b.d) / 2 + 5;
    for (let j = Math.floor((b.z - m + HALF) / HC); j <= (b.z + m + HALF) / HC; j++) for (let i = Math.floor((b.x - m + HALF) / HC); i <= (b.x + m + HALF) / HC; i++) {
      if (i < 0 || j < 0 || i > HS || j > HS) continue; const dx = i * HC - HALF - b.x, dz = j * HC - HALF - b.z, u = Math.abs(dx * c - dz * s) - b.w / 2, v = Math.abs(dx * s + dz * c) - b.d / 2, d = Math.max(u, v, 0);
      H[j * HV + i] = lerp(b.y - .08, H[j * HV + i], smoothstep(.8, 5, d));
    }
  }
  const hAt = (x, z) => bil(H, HV, HC, x, z), map = { id: def.id, def, H, roads, roadD, objectives, buildings, trees, hedges, walls, stacks, poles, bags: bags_, hogs, inCopse, camp, copse, hAt, base: def.base, port: def.port || [null, null],
    ground: def.sea ? (x, z) => { const h = bil(H, HV, HC, x, z); return h < -.8 ? 0 : h; } : (x, z) => onBridge(x, z) ? Math.max(deckY(z), bil(H, HV, HC, x, z)) : bil(H, HV, HC, x, z) };
  buildGrid(map); return map;
}

// ---- gameplay grids: movement cost per mover class, sight blockers, cover
export const cellOf = v => clamp(((v + HALF) / GC) | 0, 0, GN - 1);
export const cellIdx = (x, z) => cellOf(z) * GN + cellOf(x);
export const cellPos = i => i * GC - HALF + GC / 2;
function buildGrid(m) {
  const n = GN * GN, F = () => new Float32Array(n), D = m.def, V = D.village, G = m.grid = { inf: F(), light: F(), tank: F(), block: F(), cover: new Uint8Array(n), kind: new Uint8Array(n), gh: F(), water: new Uint8Array(n) };
  if (D.sea) { G.boat = F(); G.ship = F(); G.deep = new Uint8Array(n); }
  // kind: 1 hedge, 2 wood, 3 building, 4 wall, 5 crop, 6 rubble
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = cellPos(i), z = cellPos(j), q = j * GN + i, rd = m.roadD(x, z), sh = shore(x, z); let c = rd < .3 ? .62 : 1, t = c, l = rd < .3 ? .6 : 1.25; G.gh[q] = m.ground(x, z);
    if (onBridge(x, z)) { c = t = l = .8; }
    else if (D.river && sh < 1.5) { G.water[q] = 1; c = t = l = Math.min(...D.fords.map(f => Math.abs(x - f))) < 9 ? 1.3 : 0; }
    else if (D.sea) { const h = m.hAt(x, z); if (h < -.1) { G.water[q] = 1; if (h < -.75) { c = t = l = 0; G.boat[q] = sh > -9 ? 1.6 : 1; if (h < -1.6) G.deep[q] = 1; } else c = t = l = 1.5; } }
    if (D.sea && c) { const s = Math.max(Math.abs(m.hAt(x + 2, z) - m.hAt(x - 2, z)), Math.abs(m.hAt(x, z + 2) - m.hAt(x, z - 2))) / 4; if (s > .3) { c *= 1 + (s - .3) * 2.6; if (s > .43) t = l = 0; if (s > 1.25) c = 0; } }
    const p = parcel(x, z); if (c && p.type === 0 && p.edge > 1.5 && rd > 2 && !G.water[q] && !m.camp(x, z) && !(V && Math.abs(x) < V[0] + 2 && Math.abs(z) < V[1] + 2) && (!D.sea || sh > (D.kind === 'beach' ? 112 : 30))) { G.kind[q] = 5; G.cover[q] = 1; c = Math.max(c, 1.15); }
    if (i < 1 || j < 1 || i > GN - 2 || j > GN - 2) { c = t = l = 0; if (D.sea) G.boat[q] = G.ship[q] = 0; }
    G.inf[q] = c; G.tank[q] = t; G.light[q] = l;
  }
  // big ships need water under the whole hull: keep them 16 m off any shoal, and make the next 18 m dear
  if (D.sea) { G.ship.fill(1); for (const [R, v] of [[34, 3], [16, 0]]) { const r = Math.ceil(R / GC); for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const q = j * GN + i; if (G.deep[q] || !(G.deep[q - 1] || G.deep[q + 1] || G.deep[q - GN] || G.deep[q + GN])) { if (!G.deep[q] && !v) G.ship[q] = 0; continue; } for (let y = Math.max(0, j - r); y <= Math.min(GN - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(GN - 1, i + r); x++) if (((x - i) ** 2 + (y - j) ** 2) * GC * GC <= R * R) G.ship[y * GN + x] = v; } } for (let q = 0; q < n; q++) if (!G.boat[q]) G.ship[q] = 0; }
  const mark = (o, kind, block, cover, inf, tank, light) => { const q = cellIdx(o.x, o.z); if (!G.inf[q] && kind !== 3) return; if (block > G.block[q]) { G.block[q] = block; G.kind[q] = kind; } G.cover[q] = Math.max(G.cover[q], cover); G.inf[q] = Math.max(G.inf[q], inf); if (tank && G.tank[q]) G.tank[q] = Math.max(G.tank[q], tank); else G.tank[q] = 0; if (light && G.light[q]) G.light[q] = Math.max(G.light[q], light); else G.light[q] = 0; (m.cellObj[q] ||= []).push(o); o.cell = q; };
  m.cellObj = {};
  for (const h of m.hedges) { h.k = 'hedge'; mark(h, 1, 2.7, 2, 1.9, 3.2, 0); }
  for (const w of m.walls) { w.k = 'wall'; mark(w, 4, 1.1, 2, 1.8, 3.6, 0); }
  for (const b of m.bags) { b.k = 'bags'; mark(b, 4, 1, 2, 1.5, 3, 0); }
  for (const h of m.hogs) { h.k = 'hog'; mark(h, 4, .6, 1, 1.3, 0, 0); }
  for (const s of m.stacks) { s.k = 'stack'; mark(s, 4, 1.8, 2, 1.5, 2.6, 4); }
  for (const t of m.trees) { t.k = 'tree'; const w = m.inCopse(t.x, t.z), a = t.type === 'apple', p = t.type === 'palm' || t.type === 'pine'; mark(t, 2, w ? 7 : a ? 1 : p ? .9 : 2.2, a ? 1 : 2, 1.4, w ? 0 : a ? 3 : 6, 0); }
  for (let q = 0; q < n; q++) if (m.inCopse(cellPos(q % GN), cellPos((q / GN) | 0)) && G.inf[q] && m.roadD(cellPos(q % GN), cellPos((q / GN) | 0)) > 1) { G.kind[q] = 2; G.block[q] = Math.max(G.block[q], 5); G.cover[q] = 2; G.inf[q] = Math.max(1.5, G.inf[q]); G.tank[q] = G.light[q] = 0; }
  for (const b of m.buildings) stampBuilding(m, b, 0);
  dilate(m);
}
export function buildingCells(b) {
  const c = cos(b.rot), s = sin(b.rot), r = hypot(b.w, b.d) / 2 + 1, out = [];
  for (let j = cellOf(b.z - r); j <= cellOf(b.z + r); j++) for (let i = cellOf(b.x - r); i <= cellOf(b.x + r); i++) { const dx = cellPos(i) - b.x, dz = cellPos(j) - b.z; if (Math.abs(dx * c - dz * s) < b.w / 2 + .5 && Math.abs(dx * s + dz * c) < b.d / 2 + .5) out.push(j * GN + i); }
  return out;
}
export function stampBuilding(m, b, ruined) {
  const G = m.grid; b.cells = buildingCells(b);
  for (const q of b.cells) { G.kind[q] = ruined ? 6 : 3; G.block[q] = ruined ? 1.3 : b.h + 1.5; G.inf[q] = ruined ? 1.9 : 0; G.tank[q] = ruined ? 4.5 : 0; G.light[q] = 0; G.cover[q] = ruined ? 2 : 0; }
}
// Vehicles need elbow room next to solid obstacles. On sea maps each class also gets a grid that includes crossing by landing craft.
export function dilate(m) {
  const G = m.grid; for (const k of ['tank', 'light']) { const A = G[k], O = G[k + 'W'] = A.slice(); for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) { const q = j * GN + i; if (!A[q]) continue; if (!A[q - 1] || !A[q + 1] || !A[q - GN] || !A[q + GN]) O[q] = onBridge(cellPos(i), cellPos(j)) ? A[q] : A[q] + 5; } }
  if (G.boat) { G.infS = new Float32Array(GN * GN); G.tankS = new Float32Array(GN * GN); G.lightS = new Float32Array(GN * GN); for (let q = 0; q < GN * GN; q++) ferryCost(G, q); }
}
export function ferryCost(G, q) { const b = G.boat[q]; G.infS[q] = G.inf[q] || (b ? b * .62 + (b > 1 ? 3 : 0) : 0); G.tankS[q] = G.tankW[q] || (b ? b + (b > 1 ? 3 : 0) : 0); G.lightS[q] = G.lightW[q] || (b ? b * 1.3 + (b > 1 ? 3 : 0) : 0); }
export function setCost(G, q, inf, light, tank) { if (inf !== null) G.inf[q] = inf; G.light[q] = G.lightW[q] = light; G.tank[q] = G.tankW[q] = tank; if (G.boat) ferryCost(G, q); }
