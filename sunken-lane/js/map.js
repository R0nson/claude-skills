// The battlefield: a river valley in bocage country. Everything here is plain data, no graphics.
import { Noise, rng, hash2, clamp, lerp, smoothstep, TAU, dist } from './util.js';

export const SIZE = 640, HALF = SIZE / 2;
export const HS = 512, HV = HS + 1, HC = SIZE / HS;   // height grid
export const GN = 256, GC = SIZE / GN;                // gameplay grid
export const FORDS = [-205, 205];
export const FIELD = { WHEAT: 0, PASTURE: 1, PLOUGH: 2, STUBBLE: 3, ORCHARD: 4, CLOVER: 5, YARD: 6 };

export const riverZ = x => (34 * Math.sin(x * .0125) + 8 * Math.sin(x * .034)) * smoothstep(0, 110, Math.abs(x));
const fordK = x => Math.max(0, 1 - Math.min(Math.abs(x - FORDS[0]), Math.abs(x - FORDS[1])) / 16);
export const riverW = x => 8.6 + 1.6 * Math.sin(x * .043 + 1) + 2.5 * smoothstep(0, 1, fordK(x));
export function riverDist(x, z) { const s = (riverZ(x + 1) - riverZ(x - 1)) / 2; return Math.abs(z - riverZ(x)) / Math.sqrt(1 + s * s); }
export const BRIDGE = { x: 0, z: 0, hw: 4.1, hl: 16 };
export const deckY = z => 2.75 + .55 * (1 - (z / BRIDGE.hl) ** 2);
export const onBridge = (x, z) => Math.abs(x) < BRIDGE.hw && Math.abs(z) < BRIDGE.hl;

export const BTYPES = {  // w: along the front, d: depth, h: wall height, r: roof rise
  cottage: { w: 9, d: 7, h: 3.4, r: 3.4, hp: 420 }, house: { w: 10, d: 8, h: 6, r: 3.6, hp: 560 }, row: { w: 15, d: 8, h: 6.2, r: 3.6, hp: 700 },
  barn: { w: 15, d: 9, h: 4.4, r: 4.6, hp: 480 }, mairie: { w: 14, d: 10, h: 7.2, r: 4.2, hp: 820 }, church: { w: 10, d: 24, h: 8, r: 6, hp: 1100 }
};

const N = new Noise(1944), N2 = new Noise(66);

// Infinite patchwork of fields: exact Voronoi edges on a jittered grid.
const PC = 86;
export function parcel(x, z) {
  const wx = x + N.at(x / 70, z / 70) * 9, wz = z + N2.at(x / 70, z / 70) * 9;
  const ci = Math.floor(wx / PC), cj = Math.floor(wz / PC); let bd = 1e9, bx = 0, bz = 0, bi = 0, bj = 0; const S = [];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const a = ci + i, b = cj + j, sx = (a + .5 + (hash2(a, b, 1) - .5) * .72) * PC, sz = (b + .5 + (hash2(a, b, 2) - .5) * .72) * PC, d = (sx - wx) ** 2 + (sz - wz) ** 2;
    S.push(sx, sz, a, b); if (d < bd) { bd = d; bx = sx; bz = sz; bi = a; bj = b; }
  }
  let e = 1e9, ph = 0;
  for (let k = 0; k < S.length; k += 4) {
    if (S[k + 2] === bi && S[k + 3] === bj) continue;
    const dx = S[k] - bx, dz = S[k + 1] - bz, l = Math.hypot(dx, dz), d = Math.abs((wx - (S[k] + bx) / 2) * dx + (wz - (S[k + 1] + bz) / 2) * dz) / l;
    if (d < e) { e = d; ph = hash2(bi + S[k + 2], bj + S[k + 3], 5); }
  }
  const h = hash2(bi, bj, 3);
  let type = h < .3 ? 0 : h < .6 ? 1 : h < .73 ? 2 : h < .86 ? 3 : h < .94 ? 4 : 5;
  if (Math.hypot(bx, bz) < 62) type = 1;
  return { type, edge: e, pair: ph, tint: hash2(bi, bj, 9), ang: Math.round(hash2(bi, bj, 4) * 6) * .52, cx: bx, cz: bz };
}

export function baseH(x, z) {
  const dr = riverDist(x, z), w = riverW(x);
  let h = 2.3 + 7.5 * smoothstep(14, 130, dr) + 7 * smoothstep(110, 330, dr);
  h += (N.fbm(x / 150, z / 150, 3) * 6.5 + N2.fbm(x / 42, z / 42, 3) * 1.5) * smoothstep(16, 90, dr);
  for (const s of [1, -1]) { // two ridges, mirrored through the bridge
    const dx = x - 165 * s, dz = z - 122 * s, u = dx * .93 + dz * .37 * 1, v = -dx * .37 + dz * .93;
    h += 16 * Math.exp(-((u / 62) ** 2 + (v / 34) ** 2));
  }
  const r = Math.hypot(x, z); if (r > 360) h += smoothstep(360, 1500, r) * (46 + 40 * N.fbm(x / 420, z / 420, 3));
  const bed = lerp(-2.3, -.42, smoothstep(0, .55, fordK(x)));
  return lerp(bed, h, smoothstep(w - 1.5, w + 6.5, dr));
}

const curve = (pts, step = 1.5) => { // Catmull-Rom, evenly sampled
  const out = []; for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(2, Math.ceil(dist(...p1, ...p2) / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(a => .5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3))); }
  } out.push(pts[pts.length - 1]); return out;
};
const flip = pts => pts.map(([x, z]) => [-x, -z]);

export function buildMap() {
  const R = rng(4410), zW = riverZ(FORDS[0]), zE = riverZ(FORDS[1]);
  const main = [[-34, 400], [-30, 320], [-20, 245], [8, 185], [6, 110], [0, 58], [0, 16], [0, -16], [0, -58], [-6, -110], [-8, -185], [20, -245], [30, -320], [34, -400]];
  const south = [[-205, zW + 12], [-203, zW + 48], [-160, 118], [-78, 152], [9, 172], [78, 142], [128, 72], [172, 52], [205, zE + 32], [205, zE + 12]];
  const roads = [{ w: 6.6, pts: curve(main), main: 1 }, { w: 4.6, pts: curve(south) }, { w: 4.6, pts: curve(flip(south)) },
    ...FORDS.map((x, i) => ({ w: 5, pts: curve([[x, [zW, zE][i] - 14], [x, [zW, zE][i] + 14]]), ford: 1 }))];

  const objectives = [
    { id: 0, key: 'A', name: 'Valcourt', x: 0, z: 0, r: 36 }, { id: 1, key: 'B', name: 'Mill ford', x: -205, z: zW, r: 30 }, { id: 2, key: 'C', name: 'Alder ford', x: 205, z: zE, r: 30 },
    { id: 3, key: 'D', name: 'Duval farm', x: -80, z: 130, r: 28 }, { id: 4, key: 'E', name: 'Morel farm', x: 80, z: -130, r: 28 }];

  // ---- buildings
  const E = Math.PI / 2, buildings = [];
  const B = (type, x, z, rot) => buildings.push({ type, x, z, rot, ...BTYPES[type], maxhp: BTYPES[type].hp, seed: buildings.length * 7 + 3, state: 0, occ: null });
  B('house', -11.5, 27, E); B('row', -11.5, 42, E); B('house', 11.5, 28, -E); B('cottage', 11.8, 40, -E); B('cottage', -12, 60, E); B('house', 12, 54, -E); B('mairie', -31, 34, E); B('cottage', 31, 33, -E); B('barn', 33, 55, 0);
  B('house', 11.5, -27, -E); B('row', 11.5, -42, -E); B('house', -11.5, -28, E); B('cottage', -11.8, -40, E); B('cottage', 12, -60, -E); B('house', -12, -54, E); B('church', 33, -40, 0); B('cottage', -31, -33, E); B('barn', -33, -55, 0);
  B('house', -97, 124, E); B('barn', -80, 108, 0); B('barn', -61, 128, -E); B('cottage', -96, 141, E);
  B('house', 97, -124, -E); B('barn', 80, -108, Math.PI); B('barn', 61, -128, E); B('cottage', 96, -141, -E);
  B('house', -186, zW + 27, -E); B('cottage', -223, zW - 27, E); B('house', 186, zE - 27, E); B('cottage', 223, zE + 27, -E);
  B('barn', -135, 212, .4); B('barn', 135, -212, .4); B('barn', 252, 178, 1.2); B('barn', -252, -178, 1.2); B('cottage', 62, 200, -.6); B('cottage', -62, -200, 2.5);
  const nearB = (x, z, m) => buildings.some(b => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w / 2 + m && Math.abs(dx * s + dz * c) < b.d / 2 + m; });

  // ---- road distance field on the height grid
  const RD = new Float32Array(HV * HV).fill(99), RI = new Int32Array(HV * HV).fill(-1), RS = [];
  for (const rd of roads) for (const [x, z] of rd.pts) {
    const id = RS.length; RS.push({ x, z, w: rd.w, h: rd.ford ? null : baseH(x, z) });
    const gx = (x + HALF) / HC, gz = (z + HALF) / HC, k = 12;
    for (let j = Math.max(0, Math.floor(gz - k)); j <= Math.min(HS, gz + k); j++) for (let i = Math.max(0, Math.floor(gx - k)); i <= Math.min(HS, gx + k); i++) {
      const d = Math.hypot(i - gx, j - gz) * HC - rd.w / 2, q = j * HV + i; if (d < RD[q]) { RD[q] = d; RI[q] = id; }
    }
  }
  for (let p = 0; p < 6; p++) for (let i = 1; i < RS.length - 1; i++) if (RS[i].h != null && RS[i - 1].h != null && RS[i + 1].h != null && dist(RS[i].x, RS[i].z, RS[i + 1].x, RS[i + 1].z) < 5) RS[i].h = (RS[i - 1].h + RS[i].h * 2 + RS[i + 1].h) / 4;
  const bil = (A, n, c, x, z) => { const fx = clamp((x + HALF) / c, 0, n - 1.001), fz = clamp((z + HALF) / c, 0, n - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, q = j * n + i; return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + n] * (1 - u) + A[q + n + 1] * u) * v; };
  const roadD = (x, z) => Math.abs(x) > HALF || Math.abs(z) > HALF ? 99 : bil(RD, HV, HC, x, z);

  // ---- vegetation
  const trees = [], hedges = [], walls = [], stacks = [], poles = [], bags = [];
  const copse = [[-158, 226, 34], [158, -226, 34], [-272, 58, 30], [272, -58, 30], [248, 240, 40], [-248, -240, 40], [88, 246, 24], [-88, -246, 24]];
  const inCopse = (x, z) => copse.some(c => dist(x, z, c[0], c[1]) < c[2] * (1 + .25 * N.at(x / 14, z / 14)));
  const objD = (x, z) => Math.min(...objectives.map(o => dist(x, z, o.x, o.z)));
  const T = (x, z, type, s) => trees.push({ x, z, type, s: s * (.82 + R() * .36), rot: R() * TAU, alive: 1 });
  const LIM = HALF - 3;
  const hedge = (x, z) => {
    if (Math.abs(x) > LIM || Math.abs(z) > LIM || riverDist(x, z) < 17 || nearB(x, z, 4) || roadD(x, z) < 1 || objD(x, z) < 15 || (Math.abs(x) < 44 && Math.abs(z) < 72)) return 0;
    hedges.push({ x, z, s: .85 + R() * .4, rot: R() * TAU, alive: 1 }); return 1;
  };
  for (let z = -LIM; z < LIM; z += 1.85) for (let x = -LIM; x < LIM; x += 1.85) {
    const px = x + (R() - .5) * .5, pz = z + (R() - .5) * .5, p = parcel(px, pz);
    if (p.edge < .95 && p.pair < .74 && N2.at(px / 17 + p.pair * 40, pz / 17) < .3 && !inCopse(px, pz)) if (hedge(px, pz) && R() < .085) T(px + (R() - .5), pz + (R() - .5), R() < .75 ? 'oak' : 'poplar', .9);
  }
  for (const rd of roads) if (!rd.ford) for (let i = 2; i < rd.pts.length - 2; i++) {
    const [x, z] = rd.pts[i], [x2, z2] = rd.pts[i + 1], l = dist(x, z, x2, z2) || 1, nx = -(z2 - z) / l, nz = (x2 - x) / l;
    for (const s of [1, -1]) {
      const o = rd.w / 2 + 2.1; if (N.at(i / 11 + s * 20, rd.w) < .12 && !rd.main) hedge(x + nx * s * o, z + nz * s * o);
      if (rd.main && i % 8 === 0 && Math.abs(z) > 85 && !nearB(x, z, 9)) T(x + nx * s * 6.2, z + nz * s * 6.2, 'poplar', 1);
    }
    if (rd.main && i % 24 === 4 && Math.abs(z) < 300) poles.push({ x: x + nx * 4.9, z: z + nz * 4.9, rot: Math.atan2(nx, nz) });
  }
  for (const [cx, cz, r] of copse) for (let k = 0; k < r * r * .11; k++) { const a = R() * TAU, q = Math.sqrt(R()) * r * 1.2, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; if (Math.abs(x) < LIM && Math.abs(z) < LIM && inCopse(x, z) && roadD(x, z) > 2.5 && !nearB(x, z, 5) && !trees.some(t => dist(t.x, t.z, x, z) < 3.4)) T(x, z, R() < .8 ? 'oak' : 'poplar', 1); }
  for (let z = -HALF + 6; z < HALF - 6; z += 8.5) for (let x = -HALF + 6; x < HALF - 6; x += 8.5) {
    const p = parcel(x, z); if (inCopse(x, z) || roadD(x, z) < 4 || riverDist(x, z) < 24 || nearB(x, z, 5) || objD(x, z) < 10) continue;
    if (p.type === FIELD.ORCHARD && p.edge > 5) T(x + (R() - .5), z + (R() - .5), 'apple', 1);
    else if (p.type === FIELD.STUBBLE && p.edge > 8 && R() < .22) stacks.push({ x, z, s: .8 + R() * .5, rot: R() * TAU, alive: 1 });
    else if (p.type === FIELD.PASTURE && p.edge > 8 && R() < .012) T(x, z, 'oak', 1.15);
  }
  for (let x = -LIM; x < LIM; x += 6 + R() * 9) for (const s of [1, -1]) if (R() < .62 && Math.abs(x) > 26 && Math.min(...FORDS.map(f => Math.abs(x - f))) > 24) { const z = riverZ(x) + s * (riverW(x) + 7.5 + R() * 3.5); if (!nearB(x, z, 5) && roadD(x, z) > 3) T(x, z, R() < .7 ? 'willow' : 'poplar', .85); }

  // ---- stone walls (3 m pieces) and sandbags
  const wall = (x0, z0, x1, z1, skip = .08) => { const L = dist(x0, z0, x1, z1), n = Math.round(L / 3), rot = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t); if (R() > skip && !nearB(x, z, .3) && roadD(x, z) > .6 && riverDist(x, z) > 15) walls.push({ x, z, rot, alive: 1, seed: R() }); } };
  for (const s of [1, -1]) {
    wall(-6 * s, 68 * s, -24 * s, 68 * s); wall(-24 * s, 68 * s, -24 * s, 50 * s); wall(7 * s, 66 * s, 24 * s, 66 * s); wall(20 * s, 24 * s, 20 * s, 44 * s); wall(20 * s, 24 * s, 40 * s, 24 * s); wall(-20 * s, 20 * s, -42 * s, 20 * s); wall(-42 * s, 20 * s, -42 * s, 48 * s);
    wall(-104 * s, 114 * s, -90 * s, 102 * s); wall(-68 * s, 101 * s, -52 * s, 112 * s); wall(-52 * s, 112 * s, -52 * s, 142 * s, .25); wall(-104 * s, 114 * s, -106 * s, 148 * s, .1); wall(-106 * s, 148 * s, -88 * s, 150 * s);
    const z = s > 0 ? zW : zE; wall(-178 * s, z + 34 * s, -178 * s, z + 18 * s); wall(-196 * s, z + 36 * s, -178 * s, z + 36 * s);
    for (const [bx, bz, r] of [[-14, 17.5, 0], [14, 17.5, 0], [-80, 96, 0], [-118, 128, E], [-226, zW * s + 20, 0], [-190, zW * s + 17, 0], [150, 96, .6], [176, 88, .1], [60, 88, 0], [-40, 92, 0]]) for (let k = -1; k <= 1; k++) bags.push({ x: bx * s + Math.cos(r) * k * 2.3 * s, z: bz * s - Math.sin(r) * k * 2.3 * s + Math.abs(k) * .5 * s, rot: r + k * .25 * -1 * s + (s < 0 ? Math.PI : 0), alive: 1 });
  }

  // the churchyard and a few barricades balance the open north bank
  wall(20, -24, 44, -24, 0); wall(44, -24, 44, -56, .05); wall(20, -57, 44, -57, .05); wall(-20, -24, -20, -46, .05); wall(-24, -62, -6.5, -66, 0);
  for (const [x, z, r] of [[-17, -17.6, 0], [17, -17.8, 0], [-26, -21, .2], [26, -20, -.2]]) for (let k = -1; k <= 1; k++) bags.push({ x: x + k * 2.3, z, rot: r + Math.PI, alive: 1 });

  // ---- heights
  const H = new Float32Array(HV * HV), bank = new Float32Array(HV * HV);
  for (const h of hedges) { const gx = (h.x + HALF) / HC, gz = (h.z + HALF) / HC; for (let j = Math.max(0, Math.floor(gz - 3)); j <= Math.min(HS, gz + 4); j++) for (let i = Math.max(0, Math.floor(gx - 3)); i <= Math.min(HS, gx + 4); i++) { const d = Math.hypot(i - gx, j - gz) * HC, q = j * HV + i; bank[q] = Math.max(bank[q], .75 * Math.exp(-((d / 1.7) ** 2))); } }
  for (let j = 0; j < HV; j++) for (let i = 0; i < HV; i++) {
    const x = i * HC - HALF, z = j * HC - HALF, q = j * HV + i, rd = RD[q]; let h = baseH(x, z) + bank[q];
    if (rd < 9 && RS[RI[q]].h != null) { const k = 1 - smoothstep(.2, 6.5, rd); h = lerp(h, RS[RI[q]].h - .3, k); }
    H[q] = h + N2.at(x / 3.1, z / 3.1) * .07;
  }
  for (const s of [1, -1]) for (let j = 0; j < HV; j++) for (let i = 0; i < HV; i++) { const x = i * HC - HALF, z = (j * HC - HALF) * s; if (Math.abs(x) < 9 && z > 11 && z < 34) { const k = (1 - smoothstep(4.5, 9, Math.abs(x))) * (1 - smoothstep(17, 34, z)); H[j * HV + i] = lerp(H[j * HV + i], z < BRIDGE.hl - 1.5 ? 1.9 : 2.72, k); } }
  for (const b of buildings) {
    b.y = bil(H, HV, HC, b.x, b.z); const c = Math.cos(b.rot), s = Math.sin(b.rot), m = Math.hypot(b.w, b.d) / 2 + 5;
    for (let j = Math.floor((b.z - m + HALF) / HC); j <= (b.z + m + HALF) / HC; j++) for (let i = Math.floor((b.x - m + HALF) / HC); i <= (b.x + m + HALF) / HC; i++) {
      if (i < 0 || j < 0 || i > HS || j > HS) continue; const dx = i * HC - HALF - b.x, dz = j * HC - HALF - b.z, u = Math.abs(dx * c - dz * s) - b.w / 2, v = Math.abs(dx * s + dz * c) - b.d / 2, d = Math.max(u, v, 0);
      H[j * HV + i] = lerp(b.y - .08, H[j * HV + i], smoothstep(.8, 5, d));
    }
  }

  const map = { H, roads, roadD, objectives, buildings, trees, hedges, walls, stacks, poles, bags, inCopse, copse,
    hAt: (x, z) => bil(H, HV, HC, x, z),
    ground: (x, z) => onBridge(x, z) ? Math.max(deckY(z), bil(H, HV, HC, x, z)) : bil(H, HV, HC, x, z),
    base: [{ x: -28, z: 300 }, { x: 28, z: -300 }] };
  buildGrid(map); return map;
}

// ---- gameplay grids: movement cost per mover class, sight blockers, cover
export const cellOf = v => clamp(((v + HALF) / GC) | 0, 0, GN - 1);
export const cellIdx = (x, z) => cellOf(z) * GN + cellOf(x);
export const cellPos = i => i * GC - HALF + GC / 2;
function buildGrid(m) {
  const n = GN * GN, G = m.grid = { inf: new Float32Array(n), light: new Float32Array(n), tank: new Float32Array(n), block: new Float32Array(n), cover: new Uint8Array(n), kind: new Uint8Array(n), gh: new Float32Array(n), water: new Uint8Array(n) };
  // kind: 1 hedge, 2 wood, 3 building, 4 wall, 5 crop, 6 rubble
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = cellPos(i), z = cellPos(j), q = j * GN + i, rd = m.roadD(x, z); let c = rd < .3 ? .62 : 1; let t = c, l = rd < .3 ? .6 : 1.25;
    const dr = riverDist(x, z); G.gh[q] = m.ground(x, z);
    if (onBridge(x, z)) { c = t = l = .8; }
    else if (dr < riverW(x) + 1.5) { G.water[q] = 1; if (Math.min(...FORDS.map(f => Math.abs(x - f))) < 9) c = t = l = 1.3; else c = t = l = 0; }
    const p = parcel(x, z); if (c && p.type === 0 && p.edge > 1.5 && rd > 2 && !G.water[q] && !(Math.abs(x) < 46 && Math.abs(z) < 74)) { G.kind[q] = 5; G.cover[q] = 1; c = 1.15; }
    if (i < 1 || j < 1 || i > GN - 2 || j > GN - 2) c = t = l = 0;
    G.inf[q] = c; G.tank[q] = t; G.light[q] = l;
  }
  const mark = (o, kind, block, cover, inf, tank, light) => { const q = cellIdx(o.x, o.z); if (!G.inf[q] && kind !== 3) return; if (block > G.block[q]) { G.block[q] = block; G.kind[q] = kind; } G.cover[q] = Math.max(G.cover[q], cover); G.inf[q] = Math.max(G.inf[q], inf); if (tank) G.tank[q] = Math.max(G.tank[q], tank); else G.tank[q] = 0; if (light) G.light[q] = Math.max(G.light[q], light); else G.light[q] = 0; (m.cellObj[q] ||= []).push(o); o.cell = q; };
  m.cellObj = {};
  for (const h of m.hedges) { h.k = 'hedge'; mark(h, 1, 2.7, 2, 1.9, 3.2, 0); }
  for (const w of m.walls) { w.k = 'wall'; mark(w, 4, 1.1, 2, 1.8, 3.6, 0); }
  for (const b of m.bags) { b.k = 'bags'; mark(b, 4, 1, 2, 1.5, 3, 0); }
  for (const s of m.stacks) { s.k = 'stack'; mark(s, 4, 1.8, 2, 1.5, 2.6, 4); }
  for (const t of m.trees) { t.k = 'tree'; const w = m.inCopse(t.x, t.z), a = t.type === 'apple'; mark(t, 2, w ? 7 : a ? 1 : 2.2, a ? 1 : 2, 1.4, w ? 0 : a ? 3 : 6, 0); }
  for (let q = 0; q < n; q++) if (m.inCopse(cellPos(q % GN), cellPos((q / GN) | 0)) && G.inf[q] && m.roadD(cellPos(q % GN), cellPos((q / GN) | 0)) > 1) { G.kind[q] = 2; G.block[q] = Math.max(G.block[q], 5); G.cover[q] = 2; G.inf[q] = Math.max(1.5, G.inf[q]); G.tank[q] = G.light[q] = 0; }
  for (const b of m.buildings) stampBuilding(m, b, 0);
  dilate(m);
}
export function buildingCells(b) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), r = Math.hypot(b.w, b.d) / 2 + 1, out = [];
  for (let j = cellOf(b.z - r); j <= cellOf(b.z + r); j++) for (let i = cellOf(b.x - r); i <= cellOf(b.x + r); i++) { const dx = cellPos(i) - b.x, dz = cellPos(j) - b.z; if (Math.abs(dx * c - dz * s) < b.w / 2 + .5 && Math.abs(dx * s + dz * c) < b.d / 2 + .5) out.push(j * GN + i); }
  return out;
}
export function stampBuilding(m, b, ruined) {
  const G = m.grid; b.cells = buildingCells(b);
  for (const q of b.cells) { G.kind[q] = ruined ? 6 : 3; G.block[q] = ruined ? 1.3 : b.h + 1.5; G.inf[q] = ruined ? 1.9 : 0; G.tank[q] = ruined ? 4.5 : 0; G.light[q] = 0; G.cover[q] = ruined ? 2 : 0; }
}
// vehicles need elbow room next to solid obstacles
export function dilate(m) {
  const G = m.grid; for (const k of ['tank', 'light']) { const A = G[k], O = G[k + 'W'] = A.slice(); for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) { const q = j * GN + i; if (!A[q]) continue; if (!A[q - 1] || !A[q + 1] || !A[q - GN] || !A[q + GN]) O[q] = onBridge(cellPos(i), cellPos(j)) ? A[q] : A[q] + 5; } }
}
