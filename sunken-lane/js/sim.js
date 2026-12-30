// Deterministic battle simulation. No rendering here: the view reads state and drains `events`.
import { rng, clamp, lerp, dist, angDiff, turnTo, TAU, sin, cos, atan2, hypot, unpackIds } from './util.js';
import { buildMap, stampBuilding, dilate, setCost, cellIdx, cellOf, cellPos, GN, GC, HV, HC, HALF, HS, onBridge } from './map.js';
import { WEAPONS, UNITS, OPS, RULES, SIZES, NATIONS, CRAFT, ROSTER, BUILDS, TECH, unitId, opCost, opCd } from './data.js';
import { Commander } from './ai.js';
import { Build, rectDist, linePieces } from './build.js';
import { Near, Field, viewCells, midCell } from './crowd.js';

export const DT = 1 / 15;
const FORM = [[0, 0], [-2.2, -1.2], [2.2, -1.2], [-4.4, -2.6], [4.4, -2.6], [0, -3.2], [-2.4, -4.8], [2.4, -4.8], [0, -6.2], [-2.3, -7.4]];
const LINE = [[0, 0], [-2.3, .2], [2.3, .2], [-4.6, -.2], [4.6, -.2], [-6.9, -.6], [6.9, -.6], [-1.1, -2.4], [1.2, -2.5], [3.5, -2.4]];
const CREW = { mg: [[0, 0], [-.95, -.35], [.95, -.7], [-2.2, -1.6]], mor: [[-.7, -.5], [.75, -.1], [1.6, -1.4]], gun: [[-.55, -1.5], [.62, -1.35], [-1.3, -2.2], [1.5, -2.6]] };

const DECK = [[-.8, 2.6], [.8, 2.6], [-.8, 1.3], [.8, 1.3], [-.8, 0], [.8, 0], [-.8, -1.3], [.8, -1.3], [0, -2.4], [0, 3.4]]; // places in a landing craft
// A unit in a landing craft is a boat, whatever it was on land.
export const foot = u => !!u.men && !u.boat, soft = u => !!u.boat || !!u.d.light, armOf = u => u.boat ? CRAFT.arm : u.d.arm, eyeOf = u => u.garr ? Math.max(5.2, u.garr.h) : u.d.eye || (u.tr ? .9 : 0) + (u.boat ? 3 : u.men ? 1.6 : 2.4);

export class Sim {
  constructor({ seed = 7, control = ['human', 'ai'], level = 1, spectate = false, map = 'valcourt', nats = ['us', 'de'], base = 0, size = 0 } = {}) {
    this.rule = SIZES[size] || SIZES[0]; this.scale = this.rule.cap / SIZES[0].cap; this.room = 1 + (Math.sqrt(this.scale) - 1) * .8;
    this.r = rng(seed); this.map = buildMap(map); this.nats = nats; this.t = 0; this.tick = 0; this.units = []; this.shells = []; this.torps = []; this.events = []; this.smokes = []; this.reveals = []; this.sites = []; this.mines = []; this.full = base; this.pending = []; this.uid = 1; this.over = null; const D = this.map.def;
    this.side = [0, 1].map(t => ({ nat: nats[t], mod: NATIONS[nats[t]].mod, supply: (D.start?.[t] ?? RULES.start) * (1 + (this.scale - 1) * .35), income: 0, resolve: D.resolve?.[t] ?? RULES.resolve, max: D.resolve?.[t] ?? RULES.resolve, cap: 0, cds: {}, tech: {}, lost: 0, killed: 0, men: 0, veh: 0, ships: 0 }));
    this.roster = [0, 1].map(t => ROSTER[nats[t]].filter(id => UNITS[id].ship ? D.navy?.[t] : !D.ships)); this.opKeys = Object.keys(OPS).filter(k => !(OPS[k].land && D.sea));
    this.obj = this.map.objectives.map((o, i) => ({ ...o, own: D.own[i], prog: 0, who: -1, contested: false }));
    this.vis = [0, 1].map(() => new Uint8Array(GN * GN)); this.visNext = [0, 1].map(() => new Uint8Array(GN * GN)); this.pathQ = []; this.level = level; this.ver = 0; this.mult = [1, 1];
    this.near = new Near(); this.solid = new Near(); this.foes = [[], []]; this.seenC = new Map(); this.kinds = new Map(); this.chg = []; this.gv = 0; this.smG = null; this.smVer = 0; this.ways = new Map(); this.asks = new Map(); this.gScore = new Float32Array(GN * GN); this.stampA = new Int32Array(GN * GN); this.came = new Int32Array(GN * GN); this.pid = 0; this.ai = [null, null];
    for (const t of [0, 1]) if (control[t] === 'ai') this.setAI(t, spectate ? 1 : level, spectate);
    for (const t of [0, 1]) this.deploy(t); this.near.fill(this.units); this.updateVis(true);
  }
  setAI(t, level, even) { this.ai[t] = new Commander(this, t, level); this.mult[t] = even ? 1 : [.82, 1, 1.28][level]; }
  deploy(t) { // the force each side starts with
    const D = this.map.def, n = this.nats[t], b = this.map.base[t], P = this.map.port[t], s = t ? 1 : -1, f = t ? 0 : Math.PI, S = (r, x, z) => this.spawn(t, unitId(n, r), x, z), afloat = !!this.map.grid.boat?.[cellIdx(b.x, b.z)];
    this.raise(t, afloat ? 'fleet' : 'hq', b.x, b.z, afloat ? Math.PI / 2 : f, true);
    if (!D.ships) { S('eng', b.x + s * 20, b.z + s * (afloat ? 24 : 12)); S('rifle', b.x - s * 18, b.z + s * (afloat ? 24 : 14)); S('mg', b.x - s * 2, b.z + s * (afloat ? 26 : 18)); if (this.full || D.kind === 'beach') S('rifle', b.x + s * 6, b.z + s * 30); } // north is south turned round
    if (this.full && !D.ships) for (const k of ['barracks', 'supply', 'depot', 'supply', 'factory', ...(this.map.grid.boat && !afloat && D.navy?.[t] ? ['yard'] : [])]) { const h = afloat ? this.obj.find(o => o.own === t) || b : b, q = this.findSite(t, k, h.x, h.z, 120, true); if (q) this.raise(t, k, ...q, true); }
    if (D.kind === 'beach' && D.attack === t) { S('rifle', b.x + 54, b.z - 22); S('at', b.x + 78, b.z - 20); S('eng', b.x - 44, b.z - 22); S('dd', P.x - 60, P.z); S('boat', P.x - 130, P.z - 12); }
    else if (D.kind === 'beach') {
      const bk = this.map.buildings.filter(q => q.type === 'bunker'), put = (r, i) => { const h = bk[i], u = S(r, h.x, h.z - 12); this.garrison(u, h); }; put('mg', 2); put('mg', 0); put('rifle', 5); put('mg', 4); put('mg', 6); S('gun', 30, 40); S('mortar', 20, -30); S('rifle', -8, -70);
      for (const [x, z] of [[-186, 60], [182, 60]]) if (!this.canPlace(t, 'coastal', x, z, 0, true)) this.raise(t, 'coastal', x, z, 0, true); for (const [x0, z0, x1, z1] of [[-130, 82, -60, 84], [44, 84, 110, 82], [-24, 66, 34, 66]]) { const L = dist(x0, z0, x1, z1), k = (L / 56) | 0 || 1; for (let i = 0; i < k; i++) for (const p of linePieces('trench', lerp(x0, x1, i / k), lerp(z0, z1, i / k), lerp(x0, x1, (i + 1) / k), lerp(z0, z1, (i + 1) / k))) if (!this.canPlace(t, 'trench', p.x, p.z, 0, true)) this.lay(t, 'trench', p); }
      for (let x = -230; x < 230; x += 40) for (const p of linePieces('wire', x, this.map.def.coast(x) - 40, x + 22, this.map.def.coast(x + 22) - 40)) if (!this.canPlace(t, 'wire', p.x, p.z, 0, true)) this.lay(t, 'wire', p);
    } else if (P) { const ship = (r, i) => S(r, P.x - s * i * 34, P.z + (r === 'boat' ? s * 14 : 0)); if (D.fleet) { ship('dd', 0); ship('boat', 1); if (D.ships) { ship('boat', -1); ship('boat', 2); } } else ship('boat', 0); }
    this.muster(t, afloat);
  }
  muster(t, afloat) { // the rest of the force in a big battle, drawn up in ranks in front of the base
    let left = this.rule.force; if (!left) return; const D = this.map.def, n = this.nats[t], b = this.map.base[t], P = this.map.port[t], f = t ? 1 : -1, sea = ['dd', 'boat', 'boat', 'dd', 'ca', 'boat'], land = ['rifle', 'tank', 'rifle', 'mg', 'apc', 'rifle', 'at', 'tank', 'scout', 'rifle', 'mortar', 'gun', 'rifle', 'td', 'mg', 'rifle', 'apc', 'at', 'rifle', 'tank', 'eng'], wide = afloat ? 9 : 14, gx = afloat ? 21 : 13, gz = afloat ? 21 : 11;
    if (D.navy?.[t] && P) { let c = D.ships ? left : left * .22; if (!D.ships) left -= c; for (let i = 0; c > 0 && i < 60; i++) { const id = unitId(n, sea[i % sea.length]), d = UNITS[id], s = i % 2 ? 1 : -1, x = clamp(P.x + s * (((i % 10) >> 1) + 1) * 42, -HALF + 30, HALF - 30), z = P.z + f * (18 + ((i / 10) | 0) * 34), [a, e] = this.nearestOpen(x, z, { d }); c -= d.cap; this.spawn(t, id, a, e); } }
    if (D.ships) return; for (let i = 0; left > 0 && i < 260; i++) { const id = unitId(n, land[i % land.length]), d = UNITS[id], c = i % wide, r = (i / wide) | 0, x = clamp(b.x + (c - (wide - 1) / 2) * gx + (r % 2 ? gx / 2 : 0), -HALF + 10, HALF - 10), z = b.z + f * ((afloat ? 40 : 34) + r * gz); left -= d.cap; const [a, e] = afloat ? [x, z] : this.nearestOpen(x, z, { d, men: d.men }); this.spawn(t, id, a, e); }
  }
  garrison(u, b) { u.garr = b; b.occ = u; u.x = u.px = b.x; u.z = u.pz = b.z; u.order = null; u.moving = false; u.path = null; for (const m of u.men) m.in = true; this.ev('garrison', { u, b }); }

  // ---------------------------------------------------------------- commands: the only way a player changes the battle.
  // They are plain arrays so they can travel between browsers, and everything in them is checked because it may come from someone else.
  cmd(t, c) {
    if (!Array.isArray(c) || this.over) return; const num = v => typeof v === 'number' && v === v && Math.abs(v) < 1e4, own = l => { const L = unpackIds(l), M = new Map(); for (const u of this.units) if (u.alive && u.team === t && !u.decoy) M.set(u.id, u); return L.map(i => M.get(i)).filter(Boolean); };
    if (c[0] === 'o') {
      const [, ids, k, x, z, hd, ref, add] = c, us = own(ids); if (!us.length) return; const o = { k }; if (num(x) && num(z)) { o.x = clamp(x, -HALF, HALF); o.z = clamp(z, -HALF, HALF); } if (num(hd)) o.hd = hd;
      if (k === 'attack') { o.u = this.units.find(u => u.id === ref && u.alive && u.team !== t); if (!o.u || !o.u.seen[t]) return; } else if (k === 'garrison') { o.b = this.map.buildings[ref]; if (!o.b) return; } else if (k === 'shell') { if (o.x === undefined) return; o.smoke = !!ref; } else if (k === 'move' || k === 'amove' || k === 'reverse') { if (o.x === undefined) return; } else if (k !== 'stop' && k !== 'retreat') return;
      this.order(us, o, !!add);
    } else if (c[0] === 'h') for (const u of own(c[1])) u.hold = !!c[2];
    else if (c[0] === 'b') { if (this.roster[t].includes(c[1])) for (let i = clamp(c[3] | 0, 1, 20); i > 0 && !this.buy(t, c[1], c[2]); i--); }
    else if (c[0] === 'c') { const [, ids, k, x, z, rot, x1, z1] = c, us = own(ids).filter(u => u.d.icon === 'eng'); if (us.length && BUILDS[k] && [x, z].every(num)) this.place(t, us, k, clamp(x, -HALF, HALF), clamp(z, -HALF, HALF), num(rot) ? rot : 0, num(x1) ? x1 : x, num(z1) ? z1 : z); }
    else if (c[0] === 'r') { const us = own(c[1]).filter(u => u.d.icon === 'eng'), b = this.units.find(u => u.id === c[2] && u.alive && u.d.bld && u.team === t && !u.afloat) || this.sites.find(q => q.id === c[2] && q.team === t); if (b) for (const u of us) { u.queue = []; this.begin(u, { k: 'build', site: b }); } }
    else if (c[0] === 'x' || c[0] === 's' || c[0] === 'y') { const b = this.units.find(u => u.id === c[1] && u.alive && u.d.bld && u.team === t); if (!b) return; if (c[0] === 'y') { if (num(c[2]) && num(c[3])) b.rally = { x: clamp(c[2], -HALF, HALF), z: clamp(c[3], -HALF, HALF) }; } else if (c[0] === 'x') { const q = b.line[c[2] | 0]; if (q) { b.line.splice(c[2] | 0, 1); if (q.tech) this.side[t].supply += TECH[q.tech].cost; else { this.side[t].supply += UNITS[q.id].cost; this.side[t].cap -= UNITS[q.id].cap; } } } else if (!['hq', 'fleet'].includes(b.d.key)) { this.side[t].supply += Math.round(b.d.cost * (b.prog < .05 ? 1 : .5)); b.d.lose0 = 1; const l = this.side[t].resolve; this.kill(b, null); this.side[t].resolve = l; } }
    else if (c[0] === 't') this.study(t, c[1], c[2]);
    else if (c[0] === 'p') { if (this.opKeys.includes(c[1]) && num(c[2]) && num(c[3])) this.op(t, c[1], clamp(c[2], -HALF, HALF), clamp(c[3], -HALF, HALF)); }
  }
  sum() { let h = 2166136261 ^ this.tick; const add = v => { h = Math.imul(h ^ (v | 0), 16777619); h ^= h >>> 15; }; for (const u of this.units) { add(u.id * 8 + (u.alive ? 1 : 0)); if (u.d.bld) add(u.prog * 4096); add(u.x * 4096); add(u.z * 4096); add(u.hd * 4096); add(u.men ? this.menAlive(u) : u.hp * 64); } for (const s of this.side) { add(s.supply * 256); add(s.resolve * 256); let n = 0; for (const k in s.tech) if (s.tech[k]) n++; add(n); } add(this.r.state()); return h >>> 0; }
  ev(t, o) { if (this.events.length < 4000) this.events.push({ t, ...o }); }
  rnd(a = 1, b) { return b === undefined ? this.r() * a : a + this.r() * (b - a); }

  // ---------------------------------------------------------------- units
  spawn(t, id, x, z) {
    const d = UNITS[id], hd = t ? 0 : Math.PI;
    const u = { id: this.uid++, d, type: id, team: t, x, z, px: x, pz: z, hd, phd: hd, y: 0, alive: true, order: null, queue: [], path: null, pi: 0, spd: 0, sup: 0, tgt: null, tgtV: null, force: null, hold: false, kills: 0, born: this.t, moving: false, seen: [false, false], seenT: [-9, -9], hitT: -99, still: 0, stuck: 0, scan: this.rnd(.5), arcHd: hd, garr: null, fall: false, boat: null, emb: 0 };
    if (!d.men) { u.hp = u.maxhp = d.hp * (d.cls === 'veh' && this.side[t].tech.plate ? 1.15 : 1); u.th = u.pth = hd; u.guns = d.w.map(w => ({ w, cd: this.rnd(1, 2.5), th: 0, n: 0 })); u.track = 0; u.fire = 0; u.hull = false; }
    else {
      u.men = d.men.map((w, i) => { const [ox, oz] = this.off(FORM[i], hd); return { i, w, x: x + ox, z: z + oz, px: x + ox, pz: z + oz, hd, phd: hd, hp: 100, alive: true, cd: this.rnd(.5, 3), st: 'idle', cover: 0, tx: x + ox, tz: z + oz, fireT: -9, vis: 1 }; });
      u.setup = d.cls === 'team' ? 1 : 1; u.crewK = d.icon; u.nade = 8;
    }
    this.units.push(u); if (!this.tick) this.side[t].cap += d.cap; if (!d.ship && this.map.grid.boat?.[cellIdx(x, z)]) this.board(u, x, z, hd); this.ev('spawn', { u }); return u;
  }
  off([a, b], hd) { const c = cos(hd), s = sin(hd); return [a * c + b * s, -a * s + b * c]; }
  menAlive(u) { let n = 0; if (u.men) for (const m of u.men) if (m.alive) n++; return n; }
  strength(u) { return (u.men ? this.menAlive(u) / u.men.length : u.hp / u.maxhp) * (u.boat ? u.boat.hp / u.boat.max : 1); }

  canBuy(t, id) { const d = UNITS[id], s = this.side[t], b = this.maker(t, id); return d.tech && !s.tech[d.tech] ? 'tech' : !b ? 'needs' : this.t < d.unlock ? 'locked' : s.supply < d.cost ? 'supply' : s.cap + d.cap > this.rule.cap ? 'cap' : b.line.length >= this.rule.line ? 'full' : null; }
  buy(t, id, at) { const why = this.canBuy(t, id); if (why) return why; const s = this.side[t], d = UNITS[id], b = this.units.find(u => u.id === at && u.alive && u.team === t && u.prog >= 1 && u.makes?.includes(d.icon) && u.line.length < this.rule.line) || this.maker(t, id); s.supply -= d.cost; s.cap += d.cap; b.line.push({ id, t: 0, T: (5 + d.cost / 23) / this.rule.build * (b.d.key === 'hq' && d.icon !== 'eng' ? 1.35 : 1) }); return null; }
  canOp(t, k) { const o = OPS[k], s = this.side[t]; return o.tech && !s.tech[o.tech] ? 'tech' : !this.opReady(t, k) ? 'needs' : this.t < o.unlock ? 'locked' : (s.cds[k] || 0) > this.t ? 'cooldown' : s.supply < opCost(s.nat, k) ? 'supply' : null; }
  op(t, k, x, z) {
    const why = this.canOp(t, k); if (why) return why; const o = OPS[k], s = this.side[t]; s.supply -= opCost(s.nat, k); s.cds[k] = this.t + opCd(s.nat, k); const at = (d, f) => this.pending.push({ at: this.t + d, f });
    const dir = t ? 1 : -1; this.ev('op', { k, x, z, team: t });
    if (['recon', 'strike', 'bombers', 'paras'].includes(k)) { const fl = this.units.filter(u => u.alive && u.d.flak && u.team !== t && u.prog >= 1 && dist(u.x, u.z, x, z) < u.d.flak); if (fl.length && this.r() > (fl.length > 1 ? .3 : .5)) { this.ev('plane', { x, z, dir, team: t, k, tin: 4, shot: fl[0] }); at(3, () => { for (const f of fl) f.lastShot = this.t; this.ev('shotdown', { x, z: z - dir * 40, dir, team: t, by: fl[0], k }); }); return null; } }
    if (k === 'recon') { this.ev('plane', { x, z, dir, team: t, k, tin: 4 }); at(4, () => this.reveals.push({ x, z, r: o.r, team: t, until: this.t + 18 })); }
    if (k === 'smoke') for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, q = i ? 15 : 0, sx = x + cos(a) * q, sz = z + sin(a) * q; at(3 + i * .22, () => this.smoke(sx, sz, 13, 28)); }
    if (k === 'decoy') { const b = this.map.base[t], id = unitId(s.nat, 'tank'); for (let i = 0; i < 3; i++) at(1 + i * 1.6, () => { const u = this.spawn(t, id, b.x + (i - 1) * 9, b.z); u.decoy = true; u.hp = u.maxhp = 12; this.order([u], { k: 'move', x: x + (i - 1) * 11, z: z + dir * -2 }); }); }
    if (k === 'barrage') { this.ev('flare', { x, z, team: t }); for (let i = 0; i < 14; i++) at(5 + i * .62 + this.rnd(.4), () => { const a = this.rnd(TAU), q = Math.sqrt(this.rnd()) * o.r; this.lob(null, t, x + dir * -60, z - dir * 420, x + cos(a) * q, z + sin(a) * q, { he: 8.2, hedmg: 96, sup: 30, tof: 1.5, big: 1 }); }); }
    if (k === 'strike') { this.ev('plane', { x, z, dir, team: t, k, tin: 5 }); for (let i = 0; i < 2; i++) at(5 + i * .28, () => { const bx = x + this.rnd(-5, 5), bz = z + dir * (i * 13 - 7) + this.rnd(-4, 4); this.boom(bx, bz, 12.5, 170, 150, t, null, { big: 2 }); }); }
    if (k === 'rockets') { this.ev('flare', { x, z, team: t }); const b = this.map.base[t]; for (let i = 0; i < 32; i++) { const a = this.r() * TAU, r = Math.sqrt(this.r()) * o.r, tx = x + sin(a) * r, tz = z + cos(a) * r, tof = 2.2; at(6 + i * .11, () => this.lob(null, t, clamp(tx - (x - b.x) * .3, -310, 310), clamp(tz + dir * -90, -310, 310), tx, tz, { he: 5.6, hedmg: 62, sup: 34, tof, big: 1, rocket: 1 })); } }
    if (k === 'paras') { this.ev('plane', { x, z, dir, team: t, k, tin: 5 }); at(5, () => { this.ev('chutes', { x, z, n: 13, team: t }); }); at(11, () => { for (const r of ['rifle', 'at']) { const id = unitId(s.nat, r); if (this.side[t].cap + UNITS[id].cap > RULES.cap + 3) continue; const [px, pz] = this.nearestOpen(x + this.rnd(-9, 9), z + this.rnd(-9, 9), { land: 1, d: {} }); this.side[t].cap += UNITS[id].cap; const u = this.spawn(t, id, px, pz); this.ev('arrive', { u, drop: 1 }); } }); }
    if (k === 'bombers') { for (let j = 0; j < 3; j++) this.ev('plane', { x: x + (j - 1) * 17, z: z - dir * (j % 2 ? 0 : 14), dir, team: t, k, tin: 6 }); for (let i = 0; i < 10; i++) at(6 + i * .2, () => { const bx = x + ((i % 3) - 1) * 13 + this.rnd(-4, 4), bz = z + dir * (i * 9.5 - 43) + this.rnd(-4, 4); this.boom(bx, bz, 11.5, 150, 130, t, null, { big: 2 }); }); }
    return null;
  }
  smoke(x, z, r, dur) { this.smokes.push({ x, z, r, until: this.t + dur, born: this.t }); this.smG = null; this.smVer++; this.ev('smoke', { x, z, r, dur }); }

  // ---------------------------------------------------------------- orders
  order(us, o, append) {
    us = us.filter(u => u.alive); const n = us.length; if (!n) return; let cx = 0, cz = 0; for (const u of us) { cx += u.x / n; cz += u.z / n; }
    const hd = o.hd ?? atan2(o.x - cx, o.z - cz); const sorted = [...us].sort((a, b) => (a.men ? 0 : 1) - (b.men ? 0 : 1)), big = us.some(u => u.d.len > 40), gap = big ? 46 : us.some(u => u.d.ship) ? 24 : 13;
    sorted.forEach((u, i) => {
      const q = { ...o }; if (q.k === 'move' || q.k === 'amove' || q.k === 'reverse') {
        if (n > 1) { const w = Math.min(n, big ? Math.max(3, Math.round(Math.sqrt(n))) : n > 12 ? Math.min(24, Math.round(Math.sqrt(n * 2.2))) : 5), col = i % w, row = (i / w) | 0, [ox, oz] = this.off([(col - (w - 1) / 2) * gap, -row * gap], hd); q.x += ox; q.z += oz; }
        [q.x, q.z] = this.nearestOpen(q.x, q.z, u); q.face = o.hd;
      }
      if (append && (u.order || u.queue.length)) u.queue.push(q); else { u.queue = []; this.begin(u, q); }
    });
  }
  begin(u, q) {
    u.order = q; u.path = null; u.force = null; u.fall = q.k === 'retreat'; u.reverse = q.k === 'reverse'; u.stuck = 0;
    if (u.garr && q.k !== 'attack' && q.k !== 'shell') this.leave(u);
    if (q.k === 'stop') { u.order = null; u.moving = false; this.settle(u); return; }
    if (q.k === 'attack') { u.force = q.u; return; }
    if (q.k === 'build') { if (this.siteDone(q.site, u)) { u.order = null; if (u.queue.length) this.begin(u, u.queue.shift()); return; } [q.x, q.z] = this.workSpot(u, q.site); u.working = false; u.tries = 0; }
    if (q.k === 'shell') { q.n = u.d.ship ? 4 : q.smoke ? 4 : 8; u.moving = false; return; }
    if (q.k === 'retreat') { const b = u.d.ship ? this.map.port[u.team] || this.map.base[u.team] : this.map.base[u.team]; [q.x, q.z] = this.nearestOpen(b.x + this.rnd(-22, 22), b.z + this.rnd(-6, 6), u); }
    if (q.k === 'garrison') { if (u.boat && !u.men) { u.order = null; return; } const b = q.b; if (b.occ || b.st && (b.own !== u.team || !BUILDS[b.type].hold || b.unit.prog < 1) || b.state > 1 || !u.men || u.d.gun) { u.order = null; return; } const s = sin(b.rot), c = cos(b.rot); [q.x, q.z] = this.nearestOpen(b.x + s * (b.d / 2 + 2.5), b.z + c * (b.d / 2 + 2.5), u); }
    if (u.men && u.setup > 0 && u.d.cls === 'team') u.setup = 0;
    this.pathQ.push(u); u.want = true;
  }
  next(u) { if (u.order?.k === 'attack' && u.force?.alive && u.force.seen[u.team]) { u.moving = false; u.path = null; return; } u.force = null; u.order = null; u.moving = false; u.path = null; u.fall = false; u.reverse = false; if (u.queue.length) this.begin(u, u.queue.shift()); else this.settle(u); }
  costGrid(u) { const G = this.map.grid; return u.land ? G.inf : u.d.ship ? (u.d.light ? G.boat : G.ship) : G.boat ? (u.men && !u.d.gun ? G.infS : u.d.gun || u.d.light ? G.lightS : G.tankS) : this.landCost(u); }
  landCost(u) { const G = this.map.grid; return u.men ? (u.d.gun ? G.lightW : G.inf) : u.d.light ? G.lightW : G.tankW; }
  nearestOpen(x, z, u) {
    x = clamp(x, -HALF + 8, HALF - 8); z = clamp(z, -HALF + 8, HALF - 8); const C = this.costGrid(u), top = u.d.ship ? 1.1 : 1e9, ok = c => c && c < top, ci = cellOf(x), cj = cellOf(z); if (ok(C[cj * GN + ci])) return [x, z];
    for (let r = 1; r < (u.d.ship ? 70 : 22); r++) { let b = null, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = ci + i, c = cj + j; if (a < 1 || c < 1 || a > GN - 2 || c > GN - 2 || !ok(C[c * GN + a])) continue; const d = dist(cellPos(a), cellPos(c), x, z); if (d < bd) { bd = d; b = [cellPos(a), cellPos(c)]; } } if (b) return b; }
    return [x, z];
  }
  leave(u) { const b = u.garr; if (!b) return; b.occ = null; u.garr = null; const s = sin(b.rot), c = cos(b.rot); [u.x, u.z] = this.nearestOpen(b.x + s * (b.d / 2 + 2.5), b.z + c * (b.d / 2 + 2.5), u); for (const m of u.men) if (m.alive) { const [ox, oz] = this.off(FORM[m.i], b.rot); m.x = m.px = u.x + ox * .6; m.z = m.pz = u.z + oz * .4 + .1; m.vis = 1; m.in = false; } u.px = u.x; u.pz = u.z; }

  // ---------------------------------------------------------------- A* on the gameplay grid
  path(u, tx, tz) {
    const C = this.costGrid(u), s = cellIdx(u.x, u.z), e = cellIdx(tx, tz); if (s === e) return [[tx, tz]]; let P = this.shared(C, s, e), hit = P?.hit; if (!P) { P = this.search(C, s, e); hit = P[P.length - 1] === e; } const out = []; let i = 0;
    while (i < P.length - 1) { let k = Math.min(P.length - 1, i + 26); while (k > i + 1 && !this.clear(C, P[i], P[k])) k--; i = k; out.push([cellPos(P[k] % GN), cellPos((P[k] / GN) | 0)]); }
    if (hit) { if (out.length) out[out.length - 1] = [tx, tz]; else out.push([tx, tz]); } return out;
  }
  shared(C, s, e) { // the second unit sent to the same place starts a route that everyone after it can use
    const di = s % GN - e % GN, dj = ((s / GN) | 0) - ((e / GN) | 0); if (di * di + dj * dj < 600) return null; this.gridId ||= new Map(); let id = this.gridId.get(C); if (id === undefined) this.gridId.set(C, id = this.gridId.size); const k = id * 4096 + (e % GN >> 4) + ((e / GN) >> 4) * 16; let f = this.ways.get(k);
    if (f && (this.tick - f.born > 450 || this.tick - f.born > 60 && f.gv !== this.gv)) { this.ways.delete(k); f = null; } if (!f) { const a = this.asks.get(k); this.asks.set(k, this.tick); if (a === undefined || this.tick - a > 120) return null; if (this.ways.size > 40) this.ways.delete(this.ways.keys().next().value); const [mx, mz] = midCell(((e / GN) >> 4) * 16 * GN + 8 * GN + (e % GN >> 4) * 16 + 8); let at = cellIdx(mx, mz); if (!C[at]) at = e; if (!C[at]) return null; this.ways.set(k, f = new Field(C, at, this.tick)); f.gv = this.gv; }
    const w = f.work, ok = f.reach(s); this.work += f.work - w; if (!ok) return null; const P = [s]; let q = s; while (q !== f.at) { const a = q % GN - e % GN, b = ((q / GN) | 0) - ((e / GN) | 0); if (a * a + b * b < 100) break; q = f.to[q]; if (q < 0) return null; P.push(q); }
    const T = this.search(C, q, e); for (let i = 1; i < T.length; i++) P.push(T[i]); P.hit = P[P.length - 1] === e; return P;
  }
  search(C, s, e) { // from cell to cell; ends as close as it can get
    const { gScore: g, stampA: st, came } = this, id = ++this.pid; if (s === e) return [s];
    const ei = e % GN, ej = (e / GN) | 0, hs = q => { const dx = Math.abs(q % GN - ei), dz = Math.abs(((q / GN) | 0) - ej); return (Math.max(dx, dz) + .41 * Math.min(dx, dz)) * .62; };
    const hp = this.hp ||= { k: new Float32Array(GN * GN * 4), v: new Int32Array(GN * GN * 4) }; let n = 0; const push = (k, v) => { if (n >= hp.k.length) return; let i = n++; while (i) { const p = (i - 1) >> 1; if (hp.k[p] <= k) break; hp.k[i] = hp.k[p]; hp.v[i] = hp.v[p]; i = p; } hp.k[i] = k; hp.v[i] = v; };
    const pop = () => { const v = hp.v[0]; if (--n > 0) { const k = hp.k[n], w = hp.v[n]; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hp.k[c + 1] < hp.k[c]) c++; if (hp.k[c] >= k) break; hp.k[i] = hp.k[c]; hp.v[i] = hp.v[c]; i = c; } hp.k[i] = k; hp.v[i] = w; } return v; };
    g[s] = 0; st[s] = id; came[s] = -1; push(hs(s), s); let best = s, bh = hs(s), it = 0;
    while (n && it++ < 60000) {
      const q = pop(); if (q === e) { best = e; break; } const h0 = hs(q); if (h0 < bh) { bh = h0; best = q; }
      const gi = g[q]; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if (!i && !j) continue; const w = q + j * GN + i, c = C[w]; if (!c) continue; if (i && j && (!C[q + i] || !C[q + j * GN])) continue;
        const ng = gi + c * (i && j ? 1.414 : 1); if (st[w] !== id || ng < g[w] - 1e-4) { g[w] = ng; st[w] = id; came[w] = q; push(ng + hs(w), w); }
      }
    }
    this.work += it; const P = []; for (let q = best; q !== -1; q = came[q]) P.push(q); return P.reverse();
  }
  clear(C, a, b) { // straight line is no worse than the path it replaces
    const ax = a % GN, az = (a / GN) | 0, bx = b % GN, bz = (b / GN) | 0, n = Math.ceil(hypot(bx - ax, bz - az) * 2), c0 = Math.max(C[a], C[b]) * 1.12 + .02;
    for (let k = 1; k < n; k++) { const t = k / n, c = C[Math.round(lerp(az, bz, t)) * GN + Math.round(lerp(ax, bx, t))]; if (!c || c > c0) return false; } return true;
  }

  // ---------------------------------------------------------------- sight
  inSmoke(ax, az, bx, bz) { for (const s of this.smokes) { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = clamp(((s.x - ax) * dx + (s.z - az) * dz) / l); if (dist(ax + dx * t, az + dz * t, s.x, s.z) < s.r * .8 * Math.min(1, (this.t - s.born) / 2 + .3)) return true; } return false; }
  los(ax, az, ah, bx, bz, bh, skipB, skipA) {
    const G = this.map.grid, L = dist(ax, az, bx, bz), n = Math.ceil(L / 2.2); if (n < 2) return true; const ay = this.map.ground(ax, az) + ah, by = this.map.ground(bx, bz) + bh;
    for (let k = 1; k < n; k++) { const t = k / n, d = t * L, x = lerp(ax, bx, t), z = lerp(az, bz, t), q = cellIdx(x, z), y = lerp(ay, by, t); if (this.map.hAt(x, z) > y) return false; if (d > 6.5 && L - d > 5 && G.gh[q] + G.block[q] > y) { if (skipB?.cells?.includes(q) || skipA?.cells?.includes(q)) continue; return false; } }
    return !this.smokes.length || !this.inSmoke(ax, az, bx, bz);
  }
  viewshed(x, z, h, R, out) { const c = cellIdx(x, z); for (const q of viewCells(this.map.grid, c, this.map.ground(x, z) + h, R, this.smokeGrid())) out[q] = 1; }
  smokeGrid() { // cells hidden by smoke, or null when the air is clear
    if (!this.smokes.length) return null; if (this.smG) return this.smG; const g = this.smG = (this.smA ||= new Uint8Array(GN * GN)).fill(0); for (const s of this.smokes) { const r = s.r * .8, c = Math.ceil(r / GC), i0 = cellOf(s.x), j0 = cellOf(s.z); for (let j = Math.max(0, j0 - c); j <= Math.min(GN - 1, j0 + c); j++) for (let i = Math.max(0, i0 - c); i <= Math.min(GN - 1, i0 + c); i++) if (dist(cellPos(i), cellPos(j), s.x, s.z) < r) g[j * GN + i] = 1; } return g;
  }
  touch(x, z) { this.ver++; this.chg.push({ x, z, v: this.ver }); if (this.chg.length > 600) this.chg.splice(0, 300); } // something that blocks the view changed here
  look(u, out) { // what can be seen from one spot is worked out once and shared by everyone who stands there
    const R = Math.round(u.d.sight * (this.side[u.team].tech.radar ? (u.d.bld ? 1.35 : u.d.ship ? 1.15 : 1) : 1) * (u.sup > 80 ? .6 : 1) * (u.boat ? .8 : 1)), h = eyeOf(u), rh = R * 100 + Math.round(h * 4); let id = this.kinds.get(rh); if (id === undefined) this.kinds.set(rh, id = this.kinds.size); const cell = cellIdx(u.x, u.z), k = (id * 2 + (u.garr ? 1 : 0)) * 65536 + cell; let c = this.seenC.get(k);
    if (c && c.v !== this.ver && this.tick - c.at > 30) { const L = this.chg; if (!L.length || c.v < L[0].v - 1) c = null; else { for (let i = L.length - 1; i >= 0 && L[i].v > c.v; i--) if (dist(L[i].x, L[i].z, u.x, u.z) < R + 4) { c = null; break; } if (c) c.v = this.ver; } }
    let sm = 0; for (const s of this.smokes) if (dist(s.x, s.z, u.x, u.z) < R + s.r) { sm = this.smVer; break; } if (c && c.sm !== sm) c = null;
    if (!c) { if (this.seenC.size > 2600) this.seenC.clear(); c = { v: this.ver, at: this.tick, sm, cells: viewCells(this.map.grid, cell, this.map.ground(cellPos(cell % GN), cellPos((cell / GN) | 0)) + h, R, sm ? this.smokeGrid() : null, u.garr?.cells) }; this.seenC.set(k, c); }
    const L = c.cells; for (let i = 0; i < L.length; i++) out[L[i]] = 1;
  }
  pointSmoke(x, z) { for (const s of this.smokes) if (dist(x, z, s.x, s.z) < s.r * .8) return true; return false; }
  updateVis(all) {
    if (this.tick % 16 === 0) this.beat = this.units.length > 230 ? 16 : 8; const N = this.beat || 8, step = this.tick % N; for (const t of [0, 1]) { // a big army takes its look around in two halves
      if (step === 0 || all) this.visNext[t].fill(0);
      for (const u of this.units) if (u.alive && u.team === t && (all || u.id % N === step)) this.look(u, this.visNext[t]);
      if (step === N - 1 || all) {
        for (const r of this.reveals) if (r.team === t && r.until > this.t) { const c = Math.ceil(r.r / GC), ci = cellOf(r.x), cj = cellOf(r.z); for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) if (i * i + j * j < c * c && ci + i >= 0 && cj + j >= 0 && ci + i < GN && cj + j < GN) this.visNext[t][(cj + j) * GN + ci + i] = 1; }
        const v = this.vis[t]; this.vis[t] = this.visNext[t]; this.visNext[t] = v;
        for (const u of this.units) if (u.alive && u.team !== t) {
          let s = this.vis[t][cellIdx(u.x, u.z)]; // men who sit still in cover are hard to spot
          if (s && foot(u) && u.still > 3 && this.t - u.lastShot > 6) { const near = this.nearestEnemyDist(u); const k = this.map.grid.kind[cellIdx(u.x, u.z)]; if (near > (u.garr ? 40 : k === 1 || k === 2 || k === 5 ? 45 : 95)) s = this.reveals.some(r => r.team === t && r.until > this.t && dist(r.x, r.z, u.x, u.z) < r.r) ? 1 : 0; }
          if (s) { u.seenT[t] = this.t; if (u.known) u.known[t] = true; } u.seen[t] = this.t - u.seenT[t] < 1.6; if (u.seen[t] && !u.spotted) { u.spotted = 1; this.ev('spot', { u, by: t }); }
        }
      }
    }
  }
  nearestEnemyDist(u) { if (this.t - (u.neT ?? -9) < .3) return u.ne; let b = 999; for (const e of this.near.at(u.x, u.z, 96)) if (e.alive && e.team !== u.team && !e.d.bld) b = Math.min(b, dist(e.x, e.z, u.x, u.z)); u.neT = this.t; return u.ne = b; }

  // ---------------------------------------------------------------- main step
  step() {
    if (this.over) return; this.tick++; this.t += DT; this.near.fill(this.units);
    for (let i = 0; i < this.pending.length; i++) if (this.pending[i].at <= this.t) { const p = this.pending.splice(i--, 1)[0]; p.f(); }
    this.solid.fill(this.units, u => !u.d.bld && !foot(u)); { const [A, B] = this.foes; A.length = B.length = 0; for (const u of this.units) if (u.alive) { if (u.team && u.seen[0]) A.push(u); else if (!u.team && u.seen[1]) B.push(u); } }
    this.work = 0; for (let k = 0; this.pathQ.length && (k < 1 || this.work < 26000); k++) { const u = this.pathQ.shift(); u.want = false; if (u.alive && u.order && u.order.x !== undefined) { u.path = this.path(u, u.order.x, u.order.z); u.pi = 0; u.moving = u.path.length > 0; if (!u.moving) this.next(u); else if (u.men) u.setupT = 0; } }
    // turn about, so that neither side always acts first
    const all = this.units, cnt = all.length, back = this.tick & 1; for (let i = 0; i < cnt; i++) { const u = all[back ? cnt - 1 - i : i]; if (!u.alive) continue; u.px = u.x; u.pz = u.z; u.phd = u.hd; if (u.men) this.squad(u); else { u.pth = u.th; if (u.d.bld) this.structure(u); else if (u.d.ship) this.ship(u); else this.vehicle(u); } }
    this.separate(); this.updateShells(); this.updateTorps(); this.updateVis();
    if (this.tick % 5 === 0) this.capture(DT * 5);
    if (this.smokes.some(s => s.until <= this.t)) { this.smokes = this.smokes.filter(s => s.until > this.t); this.smG = null; this.smVer++; } this.reveals = this.reveals.filter(s => s.until > this.t);
    if (this.mines.length && this.tick % 3 === 0) this.sweep();
    for (const t of [0, 1]) { if (this.ai[t] && this.tick % 15 === t * 7) this.ai[t].think(); }
    if (this.tick % 90 === 0) this.units = this.units.filter(u => u.alive || this.t - u.died < 2);
  }
  capture(dt) {
    let own = [0, 0]; for (const o of this.obj) {
      const n = [0, 0]; for (const u of this.units) if (u.alive && !u.decoy && !u.fall && !u.boat && !u.d.bld && !!u.d.ship === !!o.sea && dist(u.x, u.z, o.x, o.z) < o.r) n[u.team] += o.sea ? u.d.cap * .35 + .5 : u.men ? 1.5 : .8;
      o.contested = n[0] > 0 && n[1] > 0; const t = n[0] > n[1] ? 0 : 1;
      if (!o.contested && n[t] > 0 && o.own !== t) { if (o.who !== t) { o.who = t; o.prog = 0; } o.prog += dt * Math.min(3, n[t]) / (o.own < 0 ? 16 : 24); if (o.prog >= 1) { const was = o.own; o.own = t; o.prog = 0; o.who = -1; this.ev('capture', { o, team: t, was }); } }
      else if (!o.contested && o.prog > 0) o.prog = Math.max(0, o.prog - dt / 20);
      if (o.own >= 0) own[o.own]++;
    }
    for (const t of [0, 1]) { const s = this.side[t]; s.income = (RULES.base + own[t] * RULES.perPoint + Math.max(0, own[1 - t] - own[t]) * RULES.relief) * this.mult[t] * (s.mod.inc || 1) * (s.tech.supply ? 1.15 : 1) * this.rule.inc + this.units.reduce((a, u) => a + (u.d.inc && u.alive && u.team === t && u.prog >= 1 ? u.d.inc : 0), 0) * this.rule.inc; s.supply = Math.min(this.rule.bank, s.supply + s.income * dt); s.own = own[t]; const d = own[1 - t] - own[t]; if (d > 0) this.lose(t, d * RULES.drain * dt); }
  }
  lose(t, n) { const s = this.side[t]; s.resolve = Math.max(0, s.resolve - n); if (s.resolve <= 0 && !this.over) { this.over = { win: 1 - t }; this.ev('over', this.over); } }

  separate() {
    this.solid.fill(this.units, u => !u.d.bld && !foot(u)); const U = this.solid.u; for (let i = 0; i < U.length; i++) { const a = U[i], ra = a.boat ? 7.5 : a.d.r; for (const b of this.solid.at(a.x, a.z, ra + (this.map.grid.boat ? 21 : 4))) { if (b.ix <= i || !b.alive) continue; const dx = b.x - a.x, dz = b.z - a.z, r = ra + (b.boat ? 7.5 : b.d.r), d = Math.sqrt(dx * dx + dz * dz) || .01; if (d < r) { const p = (r - d) / d * .3, wa = a.moving ? 1 : .35, wb = b.moving ? 1 : .35; this.nudge(a, -dx * p * wa - dz * p * .5, -dz * p * wa + dx * p * .5); this.nudge(b, dx * p * wb + dz * p * .5, dz * p * wb - dx * p * .5); } } }
  }
  nudge(u, dx, dz) { const m = Math.sqrt(dx * dx + dz * dz), q = u.boat ? .36 : .14, k = m > q ? q / m : 1, x = u.x + dx * k, z = u.z + dz * k; if (this.costGrid(u)[cellIdx(x, z)]) { u.x = x; u.z = z; } }

  follow(u) { // returns [tx, tz, remaining] for the current waypoint or null
    if (!u.path) return null; for (; ;) { const w = u.path[u.pi]; if (!w) return null; const last = u.pi === u.path.length - 1; if (dist(u.x, u.z, w[0], w[1]) < (u.d.ship ? (last ? 7 : 8 + u.d.len * .16) : u.boat ? 4 : last ? .7 : u.men ? 1.6 : 3)) { u.pi++; if (last) return null; continue; } return w; }
  }

  // ---------------------------------------------------------------- infantry
  settle(u) { // spread out and take the best nearby cover, facing the threat
    if (!u.men) return; const G = this.map.grid, f = u.order?.face ?? u.faceHd ?? u.hd, crew = u.d.cls === 'team' ? CREW[u.crewK] : null, taken = [];
    if (crew) u.arcHd = f; for (const m of u.men) if (m.alive) {
      const [ox, oz] = this.off(crew ? crew[Math.min(m.slot ?? m.i, crew.length - 1)] : LINE[m.i], f); let bx = u.x + ox, bz = u.z + oz;
      if (!crew) { let bs = -9; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const x = u.x + ox + i * 1.6, z = u.z + oz + j * 1.6, q = cellIdx(x, z); if (!G.inf[q] || G.water[q]) continue; let c = G.cover[q]; if (G.kind[q] === 1 || G.kind[q] === 4) c = 2.4; else if (G.kind[q] === 7) c = 4; else if (G.kind[q] === 8) c = -1; const s = c * 2 - Math.sqrt(i * i + j * j) * .7 - (taken.some(t => dist(t[0], t[1], x, z) < 1.35) ? 6 : 0); if (s > bs) { bs = s; bx = x; bz = z; } } const q = cellIdx(bx, bz), hs = this.map.cellObj[q]; if (hs && G.kind[q] !== 2 && G.kind[q] !== 7 && G.kind[q] !== 8) for (const o of hs) if (o.alive) { const s = sin(f), c = cos(f), d = (bx - o.x) * s + (bz - o.z) * c; const push = (o.k === 'hedge' ? -1.15 : -.75) - d; bx += s * push; bz += c * push; break; } taken.push([bx, bz]); }
      m.tx = bx; m.tz = bz;
    }
  }
  squad(u) {
    const d = u.d, G = this.map.grid, n = this.menAlive(u); if (!n) return this.kill(u); if (this.ferry(u)) return;
    u.tr = G.kind[cellIdx(u.x, u.z)] === 7; u.sup = Math.max(0, u.sup - DT * (u.tr ? 11 : u.garr ? 10 : u.fall ? 14 : 6.5)); const pinned = u.sup > 85 && !u.fall, supp = u.sup > 50 && !u.fall; u.pinned = pinned;
    if (u.garr) { u.x = u.garr.x; u.z = u.garr.z; for (const m of u.men) { m.px = m.x; m.pz = m.z; m.phd = m.hd; } this.fight(u); this.shellOrder(u); this.heal(u); return; }
    if (u.order?.k === 'attack' || u.force) this.chase(u); this.shellOrder(u); if (u.order?.k === 'build') this.labour(u); else u.working = false;
    let moved = false; const fighting = u.order?.k === 'amove' && u.tgt && this.t - u.lastEngage < 1.2;
    if (u.moving && !u.want && !pinned && !fighting) {
      const w = this.follow(u); if (!w) { const o = u.order; if (o?.k === 'garrison' && !o.b.occ && o.b.state < 2 && dist(u.x, u.z, o.x, o.z) < 6) return this.garrison(u, o.b); if (o?.k === 'build') { u.moving = false; u.path = null; this.settle(u); } else { if (o) u.faceHd = o.face ?? u.hd; this.next(u); } }
      else { const c = this.costGrid(u)[cellIdx(u.x, u.z)] || 1.5, wet = G.water[cellIdx(u.x, u.z)] && !onBridge(u.x, u.z); const sp = d.spd * (u.fall ? 1.35 : supp ? .55 : 1) / Math.max(.85, Math.min(2.2, c)) * (wet ? .6 : 1); u.hd = turnTo(u.hd, atan2(w[0] - u.x, w[1] - u.z), DT * 4); const a = atan2(w[0] - u.x, w[1] - u.z); u.x += sin(a) * sp * DT; u.z += cos(a) * sp * DT; moved = true; u.spd = sp; }
    } else if (fighting && !u.dug) { u.dug = true; u.faceHd = atan2(u.tgt.x - u.x, u.tgt.z - u.z); this.settle(u); }
    if (moved) { u.dug = false; u.still = 0; } else { u.still += DT; u.spd = 0; }
    if (d.cls === 'team') { const su = WEAPONS[d.men[0]].setup; u.setup = moved ? 0 : Math.min(1, u.setup + DT / su); }
    const crew = d.cls === 'team'; let k = 0;
    for (const m of u.men) {
      m.px = m.x; m.pz = m.z; m.phd = m.hd; if (!m.alive) continue; if (crew) m.slot = k++;
      if (moved) { const [ox, oz] = this.off(crew ? CREW[u.crewK][Math.min(m.slot, 3)] : FORM[m.i], u.hd); m.tx = u.x + ox; m.tz = u.z + oz; }
      const dx = m.tx - m.x, dz = m.tz - m.z, r = Math.sqrt(dx * dx + dz * dz); let sp = 0;
      if (r > .16 && !(pinned)) { sp = Math.min(r / DT, d.spd * (u.fall ? 1.6 : supp ? .7 : 1.18) * (moved ? clamp(r / 1.2, .7, 1.25) : 1)); let ax = dx / r, az = dz / r; const nx = m.x + ax * sp * DT, nz = m.z + az * sp * DT, q = cellIdx(nx, nz); if (G.inf[q] || !G.inf[cellIdx(m.x, m.z)]) { m.x = nx; m.z = nz; } else if (G.inf[cellIdx(nx, m.z)]) m.x = nx; else if (G.inf[cellIdx(m.x, nz)]) m.z = nz; else if (r > 7) { m.x = lerp(m.x, m.tx, .04); m.z = lerp(m.z, m.tz, .04); } }
      m.mv = sp > .8; m.cover = this.coverAt(m.x, m.z); const face = m.mv ? atan2(dx, dz) : u.tgt && this.t - u.lastEngage < 4 ? atan2(u.tgt.x - m.x, u.tgt.z - m.z) : (crew ? u.arcHd : u.faceHd ?? u.hd);
      m.hd = turnTo(m.hd, face, DT * 7);
      m.st = u.working && !m.mv && !pinned ? 'work' : m.mv ? (u.fall || !supp ? 'run' : 'crouch') : pinned ? 'prone' : crew && m.slot === 0 ? (d.icon === 'mg' ? 'gunner' : 'kneel') : crew ? 'kneel' : u.tgt || supp || m.cover > 1 || this.t - u.hitT < 10 ? (m.cover === 0 && (supp || m.i % 3 === 0) ? 'prone' : 'kneel') : 'idle';
    }
    if (!u.fall && !(u.working && u.sup < 20)) this.fight(u); this.heal(u);
    if (u.fall && !u.moving && !u.want) u.fall = false;
  }
  coverAt(x, z) { const G = this.map.grid, q = cellIdx(x, z); return Math.max(G.cover[q], G.cover[q - 1] > 1 || G.cover[q + 1] > 1 || G.cover[q - GN] > 1 || G.cover[q + GN] > 1 ? 2 : 0); }
  heal(u) {
    if (this.t - u.hitT < 7 || this.tick % (this.side[u.team].tech.medicine ? 30 : 60) !== u.id % (this.side[u.team].tech.medicine ? 30 : 60)) return; if (u.boat && u.boat.hp < u.boat.max) u.boat.hp = Math.min(u.boat.max, u.boat.hp + 6); const n = u.men ? this.menAlive(u) : 0; if (u.decoy) return;
    const P = this.map.port[u.team], near = this.units.some(h => h.alive && h.d.bld && h.team === u.team && h.prog >= 1 && (u.d.ship ? h.d.coast || h.afloat : h.d.heal || h.d.makes?.includes(u.d.icon)) && dist(h.x, h.z, u.x, u.z) < (u.d.ship ? 80 : 46)) || u.d.ship && P && dist(u.x, u.z, P.x, P.z) < 60 || !u.d.ship && this.units.some(h => h.alive && h.team === u.team && h.d.aid && h !== u && !h.moving && dist(h.x, h.z, u.x, u.z) < 32) || this.obj.some(o => o.own === u.team && !o.contested && dist(o.x, o.z, u.x, u.z) < o.r); if (!near) return;
    const s = this.side[u.team]; if (u.men) { if (n < u.men.length && s.supply > 9) { const m = u.men.find(m => !m.alive), a = u.men.find(m => m.alive); s.supply -= s.tech.medicine ? 4 : 8; const j = u.men.indexOf(m), nm = { ...a, i: m.i, w: m.w, hp: 100, x: a.x + this.rnd(-1, 1), z: a.z + 1.2, alive: true, cd: 2, id2: (m.id2 || 0) + 1 }; nm.px = nm.x; nm.pz = nm.z; if (u.d.cls === 'team' && !u.men[0].alive) { nm.w = u.d.men[j]; } u.men[j] = nm; this.settle(u); this.ev('reinforce', { u, m: nm }); } else for (const m of u.men) if (m.alive) m.hp = Math.min(100, m.hp + 25); }
    else if (u.hp < u.maxhp && !u.moving) { u.hp = Math.min(u.maxhp, u.hp + u.maxhp * (u.d.ship ? .03 : .05)); if (u.track > 0) u.track = Math.max(0, u.track - 6); this.ev('repair', { u }); }
  }
  shellOrder(u) { // mortar told to hit a spot
    const o = u.order; if (o?.k !== 'shell') return; const w = WEAPONS[u.d.men?.[0]]; if (!w || w.kind !== 'lob') { u.order = null; return; } const d = dist(u.x, u.z, o.x, o.z); if (d > w.range || d < w.min) { this.next(u); return; }
    u.faceHd = u.arcHd = atan2(o.x - u.x, o.z - u.z); const m = u.men.find(m => m.alive); if (!m || u.setup < 1) return; m.cd -= DT; if (m.cd <= 0) { m.cd = w.cd * .8; const a = this.rnd(TAU), q = Math.sqrt(this.rnd()) * w.spread * .8; this.ev('lobfire', { u, m }); u.lastShot = this.t; this.lob(u, u.team, m.x, m.z, o.x + cos(a) * q, o.z + sin(a) * q, { ...w, smoke: o.smoke, tof: 2.2 + d / 95 }); if (--o.n <= 0) this.next(u); }
  }
  chase(u) {
    const f = u.force; if (!f || !f.alive || !f.seen[u.team]) { u.force = null; if (u.order?.k === 'attack') this.next(u); return; }
    const rng_ = this.maxRange(u, f) * .88, d = dist(u.x, u.z, f.x, f.z); const ok = d < rng_ && this.los(u.x, u.z, Math.max(2, eyeOf(u)), f.x, f.z, f.d.eye || 1.6, u.garr || f.garr || f.b, u.garr);
    if (ok) { if (u.moving) { u.moving = false; u.path = null; u.faceHd = atan2(f.x - u.x, f.z - u.z); this.settle(u); } } else if (!u.moving && !u.want && !u.garr) { const a = atan2(u.x - f.x, u.z - f.z), k = Math.min(d * .75, rng_ * .8); const [x, z] = this.nearestOpen(f.x + sin(a) * k, f.z + cos(a) * k, u); u.order.x = x; u.order.z = z; this.pathQ.push(u); u.want = true; }
  }
  maxRange(u, f) { if (u.d.icon === 'tb' && f && f.d.ship && !f.d.light) return WEAPONS.torp.range * .62; let r = 0; for (const w of u.men ? u.men.filter(m => m.alive).map(m => m.w) : u.d.w) { const W = WEAPONS[w]; if (f && !foot(f) && !(W.pen > 15) && W.kind !== 'naval') continue; r = Math.max(r, W.range); } return r || 80; }

  // ---------------------------------------------------------------- shooting
  acquire(u) {
    if (u.d.ship) return this.acquireShip(u); let bi = null, bs = 0, bv = null, vs = 0; const eye = u.garr ? 5 : u.men ? 1.5 : 2.3, mr = this.maxRange(u), lob = u.men && WEAPONS[u.d.men[0]].kind === 'lob';
    for (const e of this.foes[u.team]) {
      if (!e.alive || !e.seen[u.team]) continue; const d = dist(u.x, u.z, e.x, e.z); if (d > (lob ? 235 : mr) + 3) continue;
      if (lob) { if (!foot(e) || d < 40 || e.moving) continue; const s = 2 - d / 235 + (e.d.cls === 'team' ? 1 : 0) + (e.garr ? .6 : 0); if (s > bs && !this.near.at(e.x, e.z, 15).some(f => f.alive && f.team === u.team && dist(f.x, f.z, e.x, e.z) < 15)) { bs = s; bi = e; } continue; }
      const f = foot(e); let s = 1.6 - d / mr - (e.d.bld ? (e.d.w.length ? .25 : 1.05) : 0); if (e === u.force) s += 9; if (f) { s += e.d.cls === 'team' ? .5 : 0; s += e.d.icon === 'at' && !u.men ? .6 : 0; if (e.pinned) s -= .4; if (s <= bs) continue; } else { s += (1 - this.strength(e)) * .5 + (e.boat ? .6 : 0); if (s <= vs) continue; }
      if (!this.los(u.x, u.z, eye, e.x, e.z, e.d.eye || (e.garr ? 4.5 : f ? 1.1 : 2.2), u.garr || e.garr || e.b, u.garr || u.b)) continue; if (f) { bs = s; bi = e; } else { vs = s; bv = e; }
    }
    u.tgt = bi; u.tgtV = bv; if (!bi && bv) u.tgt = bv;
  }
  fight(u) {
    if (u.order?.k === 'shell') return; u.scan -= DT; if (u.scan <= 0) { u.scan = .5; this.acquire(u); }
    for (const k of ['tgt', 'tgtV']) if (u[k] && (!u[k].alive || !u[k].seen[u.team])) u[k] = null; if (!u.tgt && !u.tgtV) return;
    const hold = u.hold && !(u.force); if (hold && (this.t - u.hitT > 2.5 || u.hitT < 0) && this.nearestEnemyDist(u) > 38) return; // ambush
    const team = u.d.cls === 'team', main = u.men.find(m => m.alive);
    if (team && main && main.w !== u.d.men[0]) main.w = u.d.men[0]; // someone always takes over the gun
    for (const m of u.men) {
      if (!m.alive) continue; m.cd -= DT; if (m.cd > 0) continue; const W = WEAPONS[m.w]; const at = !!W.at; let e = at ? u.tgtV || (this.r() < .02 && !team ? u.tgt : W.setup ? u.tgt : null) : u.tgt && foot(u.tgt) ? u.tgt : u.tgtV && soft(u.tgtV) ? u.tgtV : null; if (u.force && u.force.alive && (at || foot(u.force))) e = u.force; if (!e) { m.cd = .3; continue; }
      if (team && m === main) { if (u.setup < 1) continue; if (W.arc) { const a = atan2(e.x - u.x, e.z - u.z), df = Math.abs(angDiff(u.arcHd, a)); if (df > W.arc && !u.garr) { u.turnT = (u.turnT || 0) + DT; if (u.turnT > .8 && !u.pinned) { u.arcHd = u.faceHd = a; u.setup = .25; u.turnT = 0; this.settle(u); } continue; } u.aim = a; } }
      const o = u.garr ? this.window(u.garr, e, m.i) : m; const d = dist(o.x, o.z, e.x, e.z); if (d > W.range + (u.garr ? 10 : 0)) { m.cd = .4; continue; }
      if (m.mv && (W.kind !== 'bullet' || W.burst > 5)) continue; if (u.pinned && this.r() < .7) { m.cd = 1; continue; }
      m.cd = W.cd * this.rnd(.75, 1.3) * (u.sup > 50 ? 1.5 : 1); m.fireT = this.t; u.lastShot = this.t; u.lastEngage = this.t; if (!u.garr) m.hd = turnTo(m.hd, atan2(e.x - m.x, e.z - m.z), 3);
      if (W.kind === 'lob') { const a = this.rnd(TAU), q = Math.sqrt(this.rnd()) * W.spread; this.ev('lobfire', { u, m }); this.lob(u, u.team, m.x, m.z, e.x + cos(a) * q, e.z + sin(a) * q, { ...W, tof: 2.2 + d / 95 }); u.faceHd = u.arcHd = atan2(e.x - u.x, e.z - u.z); continue; }
      const sup = u.sup > 50 ? .55 : 1; if (W.kind === 'bullet') this.bullets(u, m, o, e, W, d, (m.mv ? .3 : 1) * sup); else this.shell(u, m, o, 1.45, e, W, d, sup);
      if (u.d.nade && !u.garr && d < 27 + (e.d.bld ? e.d.r : 0) && this.t > u.nade && (foot(e) || e.d.bld)) { u.nade = this.t + 16; m.st = 'throw'; m.throwT = this.t; this.lob(u, u.team, m.x, m.z, e.x + this.rnd(-3, 3), e.z + this.rnd(-3, 3), { he: 4, hedmg: 72, sup: 26, tof: 1.5, nade: 1 }); }
    }
  }
  window(b, e, i) { const a = atan2(e.x - b.x, e.z - b.z), c = cos(b.rot), s = sin(b.rot), dx = e.x - b.x, dz = e.z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c; let px, pz; if (Math.abs(lz) / b.d > Math.abs(lx) / b.w) { pz = Math.sign(lz) * b.d / 2; px = ((i % 4) / 3 - .5) * b.w * .7; } else { px = Math.sign(lx) * b.w / 2; pz = ((i % 3) / 2 - .5) * b.d * .6; } return { x: b.x + px * c + pz * s, z: b.z - px * s + pz * c, h: b.h > 5 && i % 2 ? 4.4 : 1.7, a }; }
  bullets(u, m, o, e, W, d, k) {
    const sh = { t: 'shot', w: W, team: u.team, u, m, x: o.x, z: o.z, h: o.h || (m ? (m.st === 'prone' ? .35 : m.st === 'kneel' || m.st === 'gunner' ? .95 : 1.4) : u.d.light ? 2.1 : 1.9), hits: [] };
    if (foot(e)) {
      const al = e.men.filter(x => x.alive); if (!al.length) return; const tm = al[(this.r() * al.length) | 0]; const cov = e.garr ? (e.garr.hard ? .13 : .24) : [1, .68, .4, .24][tm.cover]; const acc = W.acc * (this.side[u.team].tech.training ? 1.15 : 1) * lerp(1, W.far, clamp(d / W.range)) * cov * k * (tm.st === 'prone' ? .55 : 1) * (e.moving ? .85 : 1) * (e.fall ? .55 : 1);
      sh.tx = e.garr ? this.window(e.garr, u, tm.i).x : tm.x; sh.tz = e.garr ? this.window(e.garr, u, tm.i).z : tm.z; sh.th = e.garr ? 2.5 : .9; let hit = 0; const p = Math.min(.95, acc); if (this.r() < p) hit = 1; if (W.burst > 4 && this.r() < p * .35) hit++;
      sh.hit = hit; e.sup = Math.min(110, e.sup + W.sup * (this.side[e.team].tech.training ? .9 : 1) * (this.side[e.team].mod.sup || 1) * (e.garr ? .35 : [1.25, .9, .55, .4][tm.cover]) * (this.r() * .5 + .75)); e.hitT = this.t; e.lastHitBy = u;
      while (hit--) { const v = hit ? al[(this.r() * al.length) | 0] : tm; if (v.alive) this.hurt(e, v, W.dmg * this.rnd(.8, 1.4), u, o); }
    } else { sh.tx = e.x + this.rnd(-1, 1); sh.tz = e.z + this.rnd(-1, 1); sh.th = 1.4; sh.metal = 1; e.hitT = this.t; if (e.decoy) this.damage(e, 5, u); else if ((W.pen || 8) > armOf(e)[1] - (e.boat ? 5 : 0) && this.r() < Math.max(W.acc, .25) * k) this.damage(e, W.pen > 30 ? 13 : W.pen > 20 ? 8 : W.pen ? 5 : 2.6, u); }
    this.events.length < 4000 && this.events.push(sh);
  }
  hurt(e, m, dmg, by, from, blast) {
    m.hp -= dmg; if (m.hp > 0 || !m.alive) return; m.alive = false; const w = e.garr && this.window(e.garr, from || e, m.i); this.ev('casualty', { u: e, m, x: w ? w.x : m.x, z: w ? w.z : m.z, hd: m.hd, st: m.st, from: from ? { x: from.x, z: from.z } : null, blast: blast || 0, inside: !!e.garr });
    this.side[e.team].men++; this.lose(e.team, .4 * this.rule.grief); e.sup = Math.min(110, e.sup + 8); if (by) { by.kills++; this.side[by.team].killed++; } if (!this.menAlive(e)) this.kill(e, by);
  }
  // hull-down: the ground hides the hull but not the turret
  hullDown(e, sx, sz) { if (e.boat || e.d.ship || e.d.bld) return false; const L = dist(sx, sz, e.x, e.z); if (L < 25) return false; const f = (h) => { const n = 14, ay = this.map.ground(sx, sz) + 2.1, by = this.map.ground(e.x, e.z) + h; for (let k = 1; k < n; k++) { const s = Math.min(26, L * .6) * k / n + 2.6, t = 1 - s / L, x = lerp(sx, e.x, t), z = lerp(sz, e.z, t), q = cellIdx(x, z), w = this.map.grid.kind[q] === 4 || this.map.grid.kind[q] === 6 ? this.map.grid.block[q] : 0; if (this.map.hAt(x, z) + w > lerp(ay, by, t)) return false; } return true; }; return !f(.85) && f(2.3); }
  shell(u, g, o, h, e, W, d, k) {
    const hd = atan2(e.x - o.x, e.z - o.z), hull = !foot(e) && this.hullDown(e, o.x, o.z); let acc = W.acc * (this.side[u.team].mod.acc || 1) * (e.d.ship ? 1.2 : 1) * lerp(1, W.far, clamp(d / W.range)) * k * (e.spd > 3 ? .78 : 1) * (hull ? .55 : 1) * (e.d.low ? .9 : 1) * (soft(e) ? .85 : 1), hit = foot(e) ? false : this.r() < acc;
    let tx = e.x, tz = e.z; if (e.d.bld && !e.afloat) { const q = this.rnd(-.3, .3) * e.d.bw; tx += cos(e.hd) * q; tz -= sin(e.hd) * q; } else if (e.d.len > 30) { const q = this.rnd(-.36, .36) * e.d.len; tx += sin(e.hd) * q; tz += cos(e.hd) * q; } if (foot(e)) { const al = e.men.filter(m => m.alive), m = al[(this.r() * al.length) | 0] || e, s = W.he > 3 ? 2.6 : 3.2; tx = m.x + this.rnd(-s, s); tz = m.z + this.rnd(-s, s); if (e.garr) { const w = this.window(e.garr, u, m.i || 0); tx = w.x; tz = w.z; } } else if (!hit) { const s = this.rnd(3, 8) * (this.r() < .5 ? -1 : 1), l = this.rnd(-4, 12); tx += cos(hd) * s + sin(hd) * l; tz += -sin(hd) * s + cos(hd) * l; } else { const t = d / W.v; tx += sin(e.hd) * e.spd * t * (e.reverse ? -1 : 1); tz += cos(e.hd) * e.spd * t * (e.reverse ? -1 : 1); }
    const mz = u.men ? (W.rocket ? .5 : 1.6) : 4.2, x0 = o.x + sin(hd) * mz, z0 = o.z + cos(hd) * mz; const s = { k: 'shell', W, team: u.team, by: u, x0, z0, y0: this.map.ground(o.x, o.z) + (o.h || h), x1: tx, z1: tz, y1: this.map.ground(tx, tz) + (hit ? (hull ? 2.2 : 1.4) : e.garr ? 2.4 : .1), t0: this.t, tof: Math.max(.06, d / W.v), e: hit ? e : null, hull, sx: o.x, sz: o.z, d, bld: e.garr }; this.shells.push(s); u.lastShot = this.t; this.ev('gunfire', { u, m: g, W, s, hd });
  }
  lob(u, t, x0, z0, x1, z1, o) { const s = { k: 'lob', W: o, team: t, by: u, x0, z0, y0: this.map.ground(clamp(x0, -HALF, HALF), clamp(z0, -HALF, HALF)) + (o.y0 || 1), x1, z1, y1: this.map.ground(x1, z1), t0: this.t, tof: o.tof, big: o.big, nade: o.nade, naval: o.naval, rocket: o.rocket }; this.shells.push(s); this.ev('lob', { s }); }
  updateShells() {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i]; if (this.t < s.t0 + s.tof) continue; this.shells.splice(i, 1);
      if (s.k === 'lob') { if (s.W.smoke) this.smoke(s.x1, s.z1, 10, 22); else this.boom(s.x1, s.z1, s.W.he, s.W.hedmg, s.W.sup, s.team, s.by, { big: s.big ? 1 : 0, nade: s.nade, ship: s.W.ship, pen: s.W.pen }); continue; }
      const e = s.e; if (e && e.alive && !foot(e)) this.armour(s, e); else { this.boom(s.x1, s.z1, s.W.he, s.W.hedmg, 18, s.team, s.by, { small: s.W.he < 3, y: s.bld ? 2.4 : 0 }); }
    }
  }
  armour(s, e) {
    const W = s.W, a = atan2(s.sx - e.x, s.sz - e.z), rel = Math.abs(angDiff(e.hd, a)), side = rel < .85 ? 0 : rel < 2.3 ? 1 : 2; let arm = armOf(e)[side]; if (s.hull) arm = e.d.arm[0] * 1.1; const pen = W.pen * (s.by && this.side[s.by.team].tech.shells ? 1.12 : 1) * (W.rocket ? 1 : lerp(1.08, .82, clamp(s.d / W.range))) * this.rnd(.86, 1.14), ang = side === 0 ? 1 / Math.max(.75, cos(rel)) : 1; e.hitT = this.t; e.lastHitBy = s.by; if (e.decoy) return this.damage(e, 99, s.by);
    const ok = pen > arm * ang; this.ev('armourhit', { u: e, x: s.x1, z: s.z1, y: s.y1, ok, side, hd: atan2(s.x1 - s.x0, s.z1 - s.z0), W });
    if (ok) { const over = clamp(pen / (arm * ang), 1, 1.7); this.damage(e, W.dmg * this.rnd(.85, 1.2) * (.8 + .22 * over) * (side && !e.d.ship ? 1.12 : 1) * (e.d.ship ? .8 : e.d.bld ? (W.he > 3 ? 1.6 : W.at ? .8 : 1.1) : 1), s.by); if (e.d.ship || e.boat || e.d.bld || !e.alive) return; if (side && this.r() < .3) { e.track = 14; this.ev('tracked', { u: e }); } if (e.hp < e.maxhp * .3 && this.r() < .35) e.fire = 6; } else this.damage(e, 2.5, s.by);
  }
  damage(e, n, by) { if (!e.alive) return; if (e.d.bld) { e.hitT = this.t; e.hp -= n * (e.prog < 1 ? 1.6 : 1); if (e.hp <= 0) this.kill(e, by); return; } if (e.boat) { e.hitT = this.t; e.boat.hp -= n; if (e.boat.hp <= 0) this.kill(e, by); return; } if (e.decoy && by) { e.hp = 0; } else e.hp -= n; if (e.hp <= 0) this.kill(e, by); }
  kill(u, by) {
    if (!u.alive) return; u.alive = false; u.died = this.t; if (u.d.bld) { for (const q of u.line) if (q.id) this.side[u.team].cap -= UNITS[q.id].cap; this.collapse(u, by); return; } const s = this.side[u.team]; if (u.garr) u.garr.occ = null; if (u.decoy) { this.ev('decoydown', { u }); return; }
    s.cap -= u.d.cap; s.lost++; if (u.boat) { this.ev('sunk', { u, by }); if (u.men) for (const m of u.men) if (m.alive) { m.alive = false; s.men++; } this.lose(u.team, u.d.cap * 1.7 * this.rule.grief); if (by) { by.kills++; this.side[by.team].killed++; } return; } if (u.d.ship) { s.ships++; this.lose(u.team, u.d.cap * 1.8 * this.rule.grief); if (by) { by.kills++; this.side[by.team].killed++; } this.ev('sunk', { u, by }); return; } if (!u.men) { s.veh++; this.lose(u.team, u.d.cap * 1.7 * this.rule.grief); if (by) { by.kills++; this.side[by.team].killed++; } this.ev('wreck', { u, by }); const q = cellIdx(u.x, u.z), G = this.map.grid; if (G.inf[q]) { G.cover[q] = 2; G.block[q] = Math.max(G.block[q], 1.6); G.inf[q] = Math.max(G.inf[q], 1.8); setCost(G, q, null, onBridge(u.x, u.z) ? G.light[q] : 0, Math.max(6, G.tankW[q])); } this.boomFx(u); }
    else { this.lose(u.team, 1.5 * this.rule.grief); this.ev('squadlost', { u, by }); }
  }
  boomFx(u) { for (const e of this.near.at(u.x, u.z, 14, [])) if (e.alive && foot(e) && dist(e.x, e.z, u.x, u.z) < 14) for (const m of e.men) if (m.alive && dist(m.x, m.z, u.x, u.z) < 6 && this.r() < .4) this.hurt(e, m, 90, null, u, 1); }
  boom(x, z, r, dmg, sup, team, by, o = {}) {
    const G = this.map.grid, wet = G.water[cellIdx(x, z)] && !onBridge(x, z); this.ev('boom', { x, z, r, wet, y: o.y || 0, ...o });
    for (const u of this.near.at(x, z, r * 2.4 + 54, [])) {
      if (!u.alive) continue; const D = dist(u.x, u.z, x, z); if (D > r * 2.4 + 12 + (u.d.ship || u.d.bld ? u.d.len / 2 : 0)) continue;
      if (u.d.bld && !u.afloat) { const h = rectDist(u.b, x, z); if (h > r) continue; this.damage(u, (o.ship ? o.ship * 1.3 : dmg * (1 - h / r * .8) * (r > 8 ? 1.5 : .7)) * (u.d.hard ? .4 : 1), by); continue; }
      if (u.d.ship || u.afloat) { const h = this.hullDist(u, x, z); if (h > r) continue; u.hitT = this.t; const thin = u.d.arm[1] < 40; this.damage(u, h < .8 ? (o.ship ? o.ship * (o.pen > u.d.arm[1] * this.rnd(.8, 1.2) ? 1 : .4) : dmg * (thin ? .75 : .4)) * this.rnd(.8, 1.2) : dmg * (1 - h / r) * (u.d.light ? .5 : thin ? .16 : .06), by); if (u.alive && h < .8 && this.r() < .3) u.fire = 8; continue; }
      if (u.boat) { if (D < r + 5) this.damage(u, dmg * clamp(1.25 - D / (r + 5)) * .8, by); continue; }
      if (u.garr) { const hard = u.garr.hard ? .3 : 1; if (D < r + 6) { u.sup = Math.min(110, u.sup + sup * .5 * hard * (this.side[u.team].mod.sup || 1)); u.hitT = this.t; for (const m of u.men) if (m.alive && this.r() < .06 * r * dmg / 100 * hard) this.hurt(u, m, dmg, by, { x, z }, 1); } continue; }
      if (u.men) { let near = false; for (const m of u.men) { if (!m.alive) continue; const d = dist(m.x, m.z, x, z); if (d < r * 2.2) near = true; if (d < r) { const q = Math.sqrt(1 - d / r), p = q * Math.sqrt(q) * dmg * [1.25, 1.1, .72, .42][m.cover] * (m.st === 'prone' ? .6 : 1); this.hurt(u, m, p * this.rnd(.6, 1.35), by && by.team !== u.team ? by : null, { x, z }, 1 - d / r); } if (!u.alive) break; } if (near) { u.sup = Math.min(110, u.sup + sup * (u.team === team ? .5 : 1) * (this.side[u.team].mod.sup || 1)); u.hitT = this.t; } }
      else if (D < r + 1.5) { const k = 1 - D / (r + 1.5), a = u.d.arm[2]; u.hitT = this.t; if (u.decoy) this.damage(u, 99, by); else this.damage(u, dmg * k * (u.d.light ? .7 : a > 60 ? .28 : .4), by); if (u.alive && k > .5 && this.r() < .3) u.track = 10; }
    }
    if (r >= 3 && this.map.hAt(x, z) > -.4 && !wet && !onBridge(x, z) && !o.y) this.crater(x, z, r);
    for (const b of this.map.buildings) if (b.state < 2 && !b.st) { const D = dist(b.x, b.z, x, z) - Math.min(b.w, b.d) / 2; if (D < r * .9) { b.hp -= dmg * clamp(1 - D / (r * .9)) * (r > 7 ? 1.6 : r > 3 ? .8 : .4); const ns = b.hp <= 0 ? 2 : b.hp < b.maxhp * .5 ? 1 : 0; if (ns > b.state) { b.state = ns; this.touch(b.x, b.z); this.ev('building', { b }); if (ns === 2) { if (b.occ) { const u = b.occ; for (const m of u.men) if (m.alive && this.r() < .55) this.hurt(u, m, 200, by, { x, z }, .6); if (u.alive) { stampBuilding(this.map, b, 1); this.leave(u); this.settle(u); } } stampBuilding(this.map, b, 1); dilate(this.map); this.gv++; } } } }
    const c = Math.ceil(r / GC); if (r > 2.2) for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) { const L = this.map.cellObj[cellIdx(x + i * GC, z + j * GC)]; if (L) for (const q of L) if (q.alive && dist(q.x, q.z, x, z) < r * (q.k === 'tree' ? .42 : q.k === 'hedge' ? .5 : .6) && this.r() < .85) this.flatten(q, atan2(q.x - x, q.z - z), 'blast'); }
  }
  flatten(o, dir, how) { // hedge, wall, tree or sandbags destroyed: open the cell
    o.alive = 0; this.touch(o.x, o.z); this.ev('flatten', { o, dir, how }); const G = this.map.grid, q = o.cell; if ((this.map.cellObj[q] || []).some(p => p.alive) || G.kind[q] === 2 && o.k === 'tree' && this.map.inCopse(o.x, o.z)) return; if (G.kind[q] === 7) return; for (const w of o.k === 'wire' ? [q, cellIdx(o.x + cos(o.rot) * 1.3, o.z - sin(o.rot) * 1.3), cellIdx(o.x - cos(o.rot) * 1.3, o.z + sin(o.rot) * 1.3)] : [q]) if (G.kind[w] !== 3) { G.kind[w] = 0; G.block[w] = 0; G.cover[w] = 1; setCost(G, w, 1.1, 1.6, 1.2); }
  }
  crater(x, z, r) {
    const R = r * .62, D = r * .15, H = this.map.H, gx = (x + HALF) / HC, gz = (z + HALF) / HC, k = Math.ceil(R * 1.7 / HC) + 1, i0 = Math.max(1, Math.floor(gx - k)), i1 = Math.min(HS - 1, Math.ceil(gx + k)), j0 = Math.max(1, Math.floor(gz - k)), j1 = Math.min(HS - 1, Math.ceil(gz + k));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = dist(i, j, gx, gz) * HC / R; if (d < 1.7) H[j * HV + i] += d < 1 ? -D * (1 - d * d) * 1.05 : D * .32 * sin((d - 1) / .7 * Math.PI); }
    const G = this.map.grid, c = Math.ceil(R / GC); for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) { const cx = x + i * GC, cz = z + j * GC; if (dist(cellPos(cellOf(cx)), cellPos(cellOf(cz)), x, z) < R + 1) { const q = cellIdx(cx, cz); G.gh[q] = this.map.ground(cellPos(cellOf(cx)), cellPos(cellOf(cz))); if (G.kind[q] === 5) G.kind[q] = 0; if (r > 4) G.cover[q] = Math.max(G.cover[q], 2); } }
    this.ev('crater', { x, z, r: R, i0, i1, j0, j1 });
  }

  // ---------------------------------------------------------------- vehicles
  vehicle(u) {
    const d = u.d, G = this.map.grid; u.track = Math.max(0, u.track - DT); if (u.fire > 0) { u.fire -= DT; if (!u.boat) this.damage(u, 1.6 * DT, null); if (!u.alive) return; } if (this.ferry(u)) return;
    if (u.order?.k === 'attack' || u.force) this.chase(u); if (u.order?.k === 'shell') u.order = null;
    const engaged = (u.tgtV || u.tgt) && this.t - (u.lastEngage || -9) < 2.5, wait = u.order?.k === 'amove' && engaged && !u.decoy; let want = 0, tx, tz;
    if (u.moving && !u.want && u.track <= 0 && !wait) {
      const w = this.follow(u); if (!w) { const o = u.order; if (o?.face !== undefined) u.faceHd = o.face; else u.faceHd = null; this.next(u); }
      else {
        tx = w[0]; tz = w[1]; let a = atan2(tx - u.x, tz - u.z); const rev = u.reverse || (u.order.k === 'move' && u.pi >= u.path.length - 1 && dist(u.x, u.z, tx, tz) < 20 && Math.abs(angDiff(u.hd, a)) > 2.2 && !d.light); u.rev = rev; const df = angDiff(u.hd, rev ? a + Math.PI : a);
        const q = cellIdx(u.x, u.z), c = this.costGrid(u)[q] || 2, wet = G.water[q] && !onBridge(u.x, u.z), slope = (this.map.ground(u.x + sin(u.hd) * 3, u.z + cos(u.hd) * 3) - this.map.ground(u.x, u.z)) / 3 * (rev ? -1 : 1); u.hd = turnTo(u.hd, rev ? a + Math.PI : a, d.turn * DT * (d.light ? clamp(Math.abs(u.spd) / 3, .35, 1) : 1));
        const k = d.light ? clamp(1.25 - Math.abs(df) * .8, .25, 1) : Math.abs(df) > .9 ? 0 : 1 - Math.abs(df) * .7; want = d.spd * (this.side[u.team].tech.engines ? 1.12 : 1) * (rev ? .5 : 1) * k / clamp(c, .85, 2.4) * (wet ? .5 : 1) * clamp(1 - slope * 1.4, .4, 1.15); { const wd = dist(u.x, u.z, tx, tz), nw = u.path[u.pi + 1]; if (!nw) want = Math.min(want, 1.2 + wd * .7); else { const bend = Math.abs(angDiff(atan2(tx - u.x, tz - u.z), atan2(nw[0] - tx, nw[1] - tz))); want = Math.min(want, 2.2 + wd * .55 + d.spd * Math.max(0, 1 - bend * 1.1)); } }
        // yield to a friend directly ahead
        const fx = u.x + sin(a) * 6.5, fz = u.z + cos(a) * 6.5; for (const o of this.solid.at(fx, fz, 4.2)) if (o !== u && o.alive && !o.men && !o.boat && o.team === u.team && dist(o.x, o.z, fx, fz) < 4.2) { if (!o.moving && !o.want) { this.nudge(o, cos(a) * .12, -sin(a) * .12); want *= .5; } else if (o.id < u.id) want *= .35; }
      }
    } else if (u.faceHd != null && !engaged && u.track <= 0) { u.hd = turnTo(u.hd, u.faceHd, d.turn * DT); }
    u.spd += clamp(want - u.spd, -7 * DT, (d.light ? 5 : 3) * DT); const sp = u.spd;
    if (sp > .05) {
      const s = u.rev && u.moving ? -1 : 1, nx = u.x + sin(u.hd) * sp * DT * s, nz = u.z + cos(u.hd) * sp * DT * s, q = cellIdx(nx, nz), C = d.light ? G.light : G.tank;
      if (C[q]) { u.x = nx; u.z = nz; u.stuck = Math.max(0, u.stuck - DT); } else if (tx !== undefined) { const a = atan2(tx - u.x, tz - u.z), mx = u.x + sin(a) * 1.5 * DT, mz = u.z + cos(a) * 1.5 * DT; if (C[cellIdx(mx, mz)] || !C[cellIdx(u.x, u.z)]) { u.x = mx; u.z = mz; } u.spd *= .8; u.stuck += DT; if (u.stuck > .9) { const w = this.map.grid.water[cellIdx(u.x + sin(a) * 2, u.z + cos(a) * 2)] || this.map.grid.kind[cellIdx(u.x + sin(a) * 2, u.z + cos(a) * 2)] === 3; if (!w) { u.x += sin(a) * 2.4 * DT; u.z += cos(a) * 2.4 * DT; u.hd = turnTo(u.hd, a, d.turn * DT); } else if (u.stuck > 2 && !u.want) { u.stuck = 0; this.pathQ.push(u); u.want = true; } } }
      if (!d.light && this.tick % 2 === 0) for (const k of [1.2, 3]) { const c = cellIdx(u.x + sin(u.hd) * k * s, u.z + cos(u.hd) * k * s); for (const o of [c, c + 1, c - 1, c + GN, c - GN]) { const L = this.map.cellObj[o]; if (L) for (const p of L) if (p.alive && p.k !== 'hog' && dist(p.x, p.z, u.x + sin(u.hd) * 1.8 * s, u.z + cos(u.hd) * 1.8 * s) < 2.7) { this.flatten(p, u.hd + (s < 0 ? Math.PI : 0), 'crush'); u.spd *= p.k === 'hedge' ? .82 : p.k === 'tree' ? .6 : .85; } } }
      u.still = 0;
    } else u.still += DT;
    if (u.moving && !wait && u.track <= 0 && !u.want) { if (dist(u.x, u.z, u.lx ?? 1e9, u.lz ?? 1e9) < 1.2) { u.lt = (u.lt || 0) + DT; if (u.lt > 3.5) { u.lt = 0; if (++u.stuck > 4) this.next(u); else { this.pathQ.push(u); u.want = true; } } } else { u.lx = u.x; u.lz = u.z; u.lt = 0; } }
    this.gunnery(u);
  }
  gunnery(u) {
    const d = u.d; u.scan -= DT; if (u.scan <= 0) { u.scan = .45; this.acquire(u); if (u.tgtV || (u.lastHitBy && this.t - u.hitT < 8 && !u.lastHitBy.men && !u.lastHitBy.d.ship)) { const e = u.tgtV || u.lastHitBy; u.hull = this.hullDown(u, e.x, e.z); } else u.hull = false; }
    for (const k of ['tgt', 'tgtV']) if (u[k] && (!u[k].alive || !u[k].seen[u.team])) u[k] = null;
    if (!d.bld) this.heal(u); if (u.decoy) { if (this.tick % 10 === 0) for (const e of this.near.at(u.x, u.z, 36)) if (e.alive && e.team !== u.team && dist(e.x, e.z, u.x, u.z) < 36) { this.damage(u, 99, e); break; } u.th = turnTo(u.th, u.hd, .5 * DT); return; }
    let e = u.tgtV || u.tgt; const mainAT = WEAPONS[d.w[0]].kind === 'shell'; if (!mainAT) e = u.tgt && foot(u.tgt) ? u.tgt : u.tgtV && soft(u.tgtV) ? u.tgtV : null; if (u.force?.alive && u.force.seen[u.team]) e = u.force;
    const hold = u.hold && !u.force && (this.t - u.hitT > 3 || u.hitT < 0) && this.nearestEnemyDist(u) > 50; if (!e || hold) { u.th = turnTo(u.th, u.hd, (d.turret || 1) * .6 * DT); return; }
    const a = atan2(e.x - u.x, e.z - u.z); if (d.turret) u.th = turnTo(u.th, a, d.turret * DT); else { const df = angDiff(u.hd, a); u.th = u.hd + clamp(df, -d.arc, d.arc); if (Math.abs(df) > d.arc * .7 && !u.moving && u.track <= 0) u.hd = turnTo(u.hd, a, d.turn * .8 * DT); }
    const dd = dist(u.x, u.z, e.x, e.z);
    u.guns.forEach((g, i) => {
      g.cd -= DT; if (g.cd > 0) return; const W = WEAPONS[g.w]; if (W.kind === 'bullet') { const f = u.tgt && foot(u.tgt) ? u.tgt : soft(e) ? e : null; if (!f || dist(u.x, u.z, f.x, f.z) > W.range || Math.abs(angDiff(u.th, atan2(f.x - u.x, f.z - u.z))) > .5) return; g.cd = W.cd * this.rnd(.8, 1.25); u.lastShot = u.lastEngage = this.t; this.bullets(u, null, u, f, W, dist(u.x, u.z, f.x, f.z), u.spd > 2 ? .5 : 1); return; }
      if (dd > W.range || Math.abs(d.turret && i && g.w === 't75h' ? angDiff(u.hd, a) / 6 : angDiff(u.th, a)) > .035) return; if (u.spd > 5) return; g.cd = W.cd * this.rnd(.92, 1.12); u.lastEngage = this.t; g.fireT = this.t; this.shell(u, null, u, d.low ? 1.6 : 2.2, e, W, dd, u.spd > 1 ? .4 : 1);
    });
  }

  // ---------------------------------------------------------------- landing craft: any land unit that has to cross water
  board(u, x, z, hd) { u.boat = { hp: CRAFT.hp * (u.men && !u.d.gun ? 1 : 1.35), max: CRAFT.hp * (u.men && !u.d.gun ? 1 : 1.35), big: !u.men || !!u.d.gun, ramp: 0 }; u.x = x; u.z = z; u.hd = u.arcHd = hd; if (!u.men) u.th = hd; u.emb = 0; u.spd = 0; u.sup = 0; u.view = null; u.tgt = u.tgtV = null; this.stow(u); if (u.men) for (const m of u.men) { m.px = m.x; m.pz = m.z; } u.px = x; u.pz = z; this.ev('board', { u }); }
  stow(u) { if (u.men) { let k = 0; for (const m of u.men) if (m.alive) { const [ox, oz] = this.off(DECK[k++ % DECK.length], u.hd); m.px = m.x; m.pz = m.z; m.phd = m.hd; m.x = m.tx = u.x + ox; m.z = m.tz = u.z + oz; m.hd = u.hd; m.mv = false; m.st = 'idle'; m.cover = 1; } } else { u.th = u.hd; } }
  ashore(u, a) {
    const C = this.landCost(u), b = u.boat; let x, z, r = 4; for (; r < 17; r += 1) { x = u.x + sin(a) * r; z = u.z + cos(a) * r; if (C[cellIdx(x, z)]) break; } if (r >= 17) { [x, z] = this.nearestLand(u); if (dist(x, z, u.x, u.z) > 24) return false; }
    this.ev('ashore', { u, x: u.x, z: u.z, hd: u.hd, big: b.big }); const bx = u.x + sin(u.hd) * 4, bz = u.z + cos(u.hd) * 4; u.boat = null; u.x = x; u.z = z; u.px = x; u.pz = z; u.stuck = 0; u.view = null; u.lx = 1e9;
    if (u.men) { let k = 0; for (const m of u.men) if (m.alive) { const [ox, oz] = this.off([(k % 2 - .5) * 1.4, -(k >> 1) * .8], u.hd); k++; m.x = m.px = bx + ox; m.z = m.pz = bz + oz; m.tx = x; m.tz = z; } } return true;
  }
  nearestLand(u) { const C = this.landCost(u), ci = cellOf(u.x), cj = cellOf(u.z); let b = [u.x + 99, u.z], bd = 1e9; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const a = ci + i, c = cj + j; if (a < 1 || c < 1 || a > GN - 2 || c > GN - 2 || !C[c * GN + a]) continue; const d = dist(cellPos(a), cellPos(c), u.x, u.z); if (d < bd) { bd = d; b = [cellPos(a), cellPos(c)]; } } return b; }
  ferry(u) { // true while the unit is boarding or afloat
    const G = this.map.grid, B = G.boat, b = u.boat; if (!B || u.garr) return false;
    if (!b) {
      const w = u.moving && !u.want && u.path[u.pi]; if (!w) { u.emb = 0; return false; } const a = atan2(w[0] - u.x, w[1] - u.z), q = cellIdx(u.x + sin(a) * 2.6, u.z + cos(a) * 2.6); if (!B[q] || dist(u.x, u.z, w[0], w[1]) < 2.6) { u.emb = 0; return false; }
      u.emb += DT; u.spd = 0; if (u.men) for (const m of u.men) { m.px = m.x; m.pz = m.z; m.phd = m.hd; m.mv = false; if (m.alive) m.st = 'kneel'; } if (u.emb < CRAFT.board) return true;
      let r = 5; while (r < 14 && !B[cellIdx(u.x + sin(a) * r, u.z + cos(a) * r)]) r++; this.board(u, u.x + sin(a) * r, u.z + cos(a) * r, a); return true;
    }
    if (u.force || u.order?.k === 'attack' || u.order?.k === 'shell') { u.force = null; const o = u.order; if (o?.u?.alive) this.begin(u, { k: 'amove', x: o.u.x, z: o.u.z }); else if (o?.k === 'shell') this.next(u); else if (o?.k === 'attack') this.next(u); }
    this.heal(u); let want = 0, a = u.hd;
    if (u.moving && !u.want) {
      const w = this.follow(u); if (!w) this.next(u); else {
        a = atan2(w[0] - u.x, w[1] - u.z); const df = Math.abs(angDiff(u.hd, a)), q = cellIdx(u.x + sin(a) * 7, u.z + cos(a) * 7); u.hd = turnTo(u.hd, a, CRAFT.turn * DT);
        if (!B[q] && this.landCost(u)[q]) { u.spd = Math.max(0, u.spd - 9 * DT); b.ramp += DT / CRAFT.land; this.stow(u); if (b.ramp >= 1) { if (this.ashore(u, a)) return true; b.ramp = 0; } return true; }
        want = CRAFT.spd * (df > 1.2 ? .25 : df > .5 ? .6 : 1);
      }
    }
    b.ramp = Math.max(0, b.ramp - DT); u.spd += clamp(want - u.spd, -5 * DT, 3 * DT); const nx = u.x + sin(u.hd) * u.spd * DT, nz = u.z + cos(u.hd) * u.spd * DT;
    if (B[cellIdx(nx, nz)]) { u.x = nx; u.z = nz; u.stuck = 0; } else { u.spd *= .6; const sx = u.x + sin(a) * 2 * DT, sz = u.z + cos(a) * 2 * DT; if (B[cellIdx(sx, sz)]) { u.x = sx; u.z = sz; } u.stuck += DT; if (u.stuck > 3 && !u.want && u.order?.x !== undefined) { u.stuck = 0; const [x, z] = this.nearestLand(u); if (dist(x, z, u.x, u.z) < 13) { this.ashore(u, atan2(x - u.x, z - u.z)); return true; } this.pathQ.push(u); u.want = true; } }
    u.still = u.spd > .2 ? 0 : u.still + DT; this.stow(u); return true;
  }

  // ---------------------------------------------------------------- warships
  hullDist(u, x, z) { const h = (u.d.len - u.d.beam) / 2, s = sin(u.hd), c = cos(u.hd), f = clamp((x - u.x) * s + (z - u.z) * c, -h, h); return dist(x, z, u.x + s * f, u.z + c * f) - u.d.beam / 2; }
  acquireShip(u) {
    const main = WEAPONS[u.d.w[0]], mr = Math.max(...u.d.w.map(w => WEAPONS[w].range)), sr = Math.max(...u.d.w.map(w => WEAPONS[w].kind === 'bullet' ? WEAPONS[w].range : 0)); let bv = null, vs = -9, bi = null, bs = -9;
    for (const e of this.foes[u.team]) {
      if (!e.alive || !e.seen[u.team]) continue; const d = dist(u.x, u.z, e.x, e.z); if (d > mr + 3) continue;
      let s = 1.6 - d / mr + (e === u.force ? 9 : 0) + (e.d.ship ? (e.d.light ? .7 : 1.1) + (1 - e.hp / e.maxhp) * .5 : e.boat ? .9 : e.d.bld ? (e.d.key === 'coastal' ? 1 : e.d.w.length ? .3 : -.2) : foot(e) ? .1 : .35), k = -9; if (main.kind === 'torp' && !(e.afloat || e.d.ship && !e.d.light)) s -= 2; if (d < sr && (foot(e) || soft(e))) k = 1.2 - d / sr + (e.d.icon === 'tb' ? 1.2 : e.boat ? .8 : 0) + (e === u.force ? 9 : 0);
      if (s <= vs && k <= bs || !this.los(u.x, u.z, u.d.eye, e.x, e.z, eyeOf(e), e.garr || e.b)) continue; if (s > vs) { vs = s; bv = e; } if (k > bs) { bs = k; bi = e; }
    }
    u.tgtV = bv; u.tgt = bi;
  }
  keel(u, h) { const D = this.map.grid.deep, k = u.d.len * .5 + 7; return D[cellIdx(u.x + sin(h) * k, u.z + cos(h) * k)] && D[cellIdx(u.x + sin(h) * k * .6, u.z + cos(h) * k * .6)]; }
  roomy(u, h) { const D = this.map.grid.deep, k = u.d.len * .46, x = sin(h) * k, z = cos(h) * k; return D[cellIdx(u.x + x, u.z + z)] && D[cellIdx(u.x - x, u.z - z)]; }
  ship(u) {
    const d = u.d, C = this.costGrid(u), o = u.order; if (u.fire > 0) { u.fire -= DT; this.damage(u, 2.2 * DT, null); if (!u.alive) return; } if (o?.k === 'attack' || u.force) this.chase(u);
    const main = WEAPONS[d.w[0]]; let shoot = null; if (o?.k === 'shell') { if (main.kind !== 'naval') this.next(u); else if (dist(u.x, u.z, o.x, o.z) > main.range * .94) { if (!u.moving && !u.want) { const a = atan2(u.x - o.x, u.z - o.z), [x, z] = this.nearestOpen(o.x + sin(a) * main.range * .85, o.z + cos(a) * main.range * .85, u); u.path = this.path(u, x, z); u.pi = 0; u.moving = u.path.length > 0; if (!u.moving) this.next(u); } } else { shoot = o; u.moving = false; } }
    const engaged = (u.tgtV || u.tgt) && this.t - (u.lastEngage ?? -99) < 4; let want = 0, a = u.hd;
    if (u.moving && !u.want) { const w = this.follow(u); if (!w) { if (o?.k !== 'shell') this.next(u); else u.moving = false; } else { a = atan2(w[0] - u.x, w[1] - u.z); const df = Math.abs(angDiff(u.hd, a)), left = dist(u.x, u.z, w[0], w[1]), last = u.pi >= u.path.length - 1; want = d.spd * (this.side[u.team].tech.engines ? 1.12 : 1) * (df > 1.7 ? .42 : df > .8 ? .66 : 1) * (o?.k === 'amove' && engaged && d.icon !== 'tb' ? .55 : 1); if (last) want = Math.min(want, 1.4 + left * .22); } }
    if (u.moving && !d.light && !this.keel(u, u.hd)) { // shoal ahead: put the helm over, and back off if the bow is already on it
      const D = this.map.grid.deep, s = angDiff(u.hd, a) < 0 ? -1 : 1, at = f => D[cellIdx(u.x + sin(u.hd) * d.len * f, u.z + cos(u.hd) * d.len * f)]; if (!this.keel(u, a)) for (const f of [.5, 1, 1.5, 2, 2.5, -.5, -1, -1.5]) if (this.keel(u, u.hd + f * s)) { a = u.hd + f * s; break; }
      want = Math.min(want, d.spd * .3); if (!at(.5) && at(-.55)) want = -1.6;
    }
    const k = clamp(u.spd / d.spd * 1.5, .3, 1); if (u.moving) u.hd = turnTo(u.hd, a, d.turn * k * DT); else if (u.faceHd != null) { const h = turnTo(u.hd, u.faceHd, d.turn * .3 * DT); if (d.light || this.roomy(u, h) || !this.roomy(u, u.hd)) u.hd = h; }
    u.spd += clamp(want - u.spd, -d.acc * .6 * DT, d.acc * DT); const nx = u.x + sin(u.hd) * u.spd * DT, nz = u.z + cos(u.hd) * u.spd * DT, bow = cellIdx(u.x + sin(u.hd) * d.len * .42, u.z + cos(u.hd) * d.len * .42);
    if (!(d.light ? this.map.grid.boat : this.map.grid.deep)[bow] && u.spd > 1.2) u.spd *= .94;
    if (C[cellIdx(nx, nz)]) { u.x = nx; u.z = nz; u.stuck = Math.max(0, u.stuck - DT * .5); } else { u.spd *= .8; const sx = u.x + sin(a) * DT, sz = u.z + cos(a) * DT; if (C[cellIdx(sx, sz)] || !C[cellIdx(u.x, u.z)]) { u.x = sx; u.z = sz; } u.stuck += DT; if (u.stuck > 3 && u.moving && !u.want) { u.stuck = 0; const e = u.path[u.path.length - 1]; if (dist(u.x, u.z, e[0], e[1]) < 45) this.next(u); else { this.pathQ.push(u); u.want = true; } } }
    u.still = u.spd > .3 ? 0 : u.still + DT; this.heal(u);
    // gunnery: the main battery needs a broadside to bring every turret to bear
    u.scan -= DT; if (u.scan <= 0) { u.scan = .5; this.acquireShip(u); } for (const q of ['tgt', 'tgtV']) if (u[q] && (!u[q].alive || !u[q].seen[u.team])) u[q] = null;
    const hold = u.hold && !u.force && !shoot && this.t - u.hitT > 4, e = u.force?.alive && u.force.seen[u.team] ? u.force : u.tgtV;
    u.guns.forEach((g, i) => {
      const W = WEAPONS[g.w]; g.cd -= DT;
      if (W.kind === 'naval') {
        const t = shoot || e; if (!t || hold) { g.th = turnTo(g.th, 0, .25 * DT); return; } const D = dist(u.x, u.z, t.x, t.z), aim = atan2(t.x - u.x, t.z - u.z), rel = angDiff(u.hd, aim); g.th = turnTo(g.th, rel, .55 * DT); u.th = u.hd + g.th; if (D > W.range || g.cd > 0 || Math.abs(angDiff(g.th, rel)) > .06) return;
        const land = shoot || foot(t) || !t.d.ship && !t.boat, n = (d.icon === 'ca' ? 6 : 4) * (Math.abs(sin(rel)) > .42 ? 1 : .5); g.cd = W.cd * this.rnd(.92, 1.1) * (land ? 1.55 : 1); u.lastShot = u.lastEngage = this.t; if (shoot && --shoot.n <= 0) this.next(u);
        for (let j = 0; j < n; j++) { const tr = (j / 2) | 0, dl = tr * .16; this.pending.push({ at: this.t + dl, f: () => { if (u.alive) this.salvo(u, g, W, t, land, tr, j % 2, n); } }); } return;
      }
      if (W.kind === 'torp') {
        if (!e || hold || g.cd > 0 || !(e.d.ship || e.afloat) || (e.d.light && !u.force)) return; const D = dist(u.x, u.z, e.x, e.z); if (D > W.range * .86) return; const tof = D / W.v, lx = e.x + sin(e.hd) * e.spd * tof, lz = e.z + cos(e.hd) * e.spd * tof, aim = atan2(lx - u.x, lz - u.z), rel = Math.abs(angDiff(u.hd, aim)); if (d.icon === 'tb' ? rel > .4 : Math.abs(sin(rel)) < .55) return;
        g.cd = W.cd * this.rnd(.95, 1.1) * (this.side[u.team].tech.torpedoes ? .75 : 1); u.lastEngage = u.lastShot = this.t; const n = d.icon === 'tb' ? 2 : 4; for (let j = 0; j < n; j++) this.pending.push({ at: this.t + j * .35, f: () => { if (!u.alive) return; const h = aim + (j - (n - 1) / 2) * .055 + this.rnd(-.015, .015), off = d.beam / 2 + 1.5, T = { id: this.uid++, x: u.x + sin(h) * off, z: u.z + cos(h) * off, hd: h, team: u.team, by: u, W, left: W.range * 1.12 }; T.px = T.x; T.pz = T.z; this.torps.push(T); this.ev('torp', { u, T }); } });
        if (d.icon === 'tb' && u.force) { const f = u.force, away = aim + Math.PI + (this.r() < .5 ? .9 : -.9), [x, z] = this.nearestOpen(u.x + sin(away) * 120, u.z + cos(away) * 120, u); this.begin(u, { k: 'move', x, z }); u.queue = [{ k: 'attack', u: f }]; } return;
      }
      const f = u.tgt; if (!f || hold || g.cd > 0) return; const D = dist(u.x, u.z, f.x, f.z); if (D > W.range) return; g.cd = W.cd * this.rnd(.8, 1.2); u.lastShot = u.lastEngage = this.t; const q = this.rnd(-.3, .3) * d.len; this.bullets(u, null, { x: u.x + sin(u.hd) * q, z: u.z + cos(u.hd) * q, h: Math.min(6, d.eye * .6) }, f, W, D, 1);
    });
  }
  salvo(u, g, W, t, land, tr, side, n) { // one barrel of the main battery
    const D = dist(u.x, u.z, t.x, t.z), tof = .5 + D / W.v, sp = W.spread * (.4 + .6 * D / W.range) * (land ? 1.35 : 1) * ((t.spd || 0) > 7 ? 1.25 : 1) * (u.spd > 6 ? 1.15 : 1), aim = atan2(t.x - u.x, t.z - u.z), l = (this.rnd(-1, 1) + this.rnd(-1, 1)) * .85 * sp, w = (this.rnd(-1, 1) + this.rnd(-1, 1)) * .42 * sp, lead = t.hd !== undefined && t.spd && !shootAt(t) ? t.spd * tof : 0;
    const x = t.x + sin(t.hd || 0) * lead + sin(aim) * l + cos(aim) * w, z = t.z + cos(t.hd || 0) * lead + cos(aim) * l - sin(aim) * w, nt = n / 2, f = nt < 2 ? .3 : [.33, -.33, .2, -.2][tr] ?? 0, mx = u.x + sin(u.hd) * f * u.d.len, mz = u.z + cos(u.hd) * f * u.d.len;
    this.ev('salvo', { u, W, tr, side, x: mx, z: mz, hd: aim }); this.lob(u, u.team, mx, mz, x, z, { ...W, tof, naval: 1, y0: u.d.eye * .45 });
  }
  updateTorps() {
    for (let i = this.torps.length - 1; i >= 0; i--) {
      const T = this.torps[i], s = T.W.v * (this.side[T.team].tech.torpedoes ? 1.2 : 1) * DT; T.px = T.x; T.pz = T.z; T.x += sin(T.hd) * s; T.z += cos(T.hd) * s; T.left -= s; let end = T.left <= 0 || !this.map.grid.boat[cellIdx(T.x, T.z)] ? 1 : 0;
      if (!end) for (const u of this.units) if (u.alive && u.team !== T.team && (u.d.ship || u.boat || u.afloat) && dist(u.x, u.z, T.x, T.z) < 52) { const h = u.boat ? dist(u.x, u.z, T.x, T.z) - 4 : this.hullDist(u, T.x, T.z); if (h < .8) { this.ev('torphit', { u, x: T.x, z: T.z }); u.hitT = this.t; this.damage(u, T.W.ship * this.rnd(.85, 1.15) * (armOf(u)[1] > 60 ? .85 : 1), T.by); if (u.alive && !u.afloat) { u.fire = 10; u.spd *= .5; } end = 2; break; } }
      if (end) { T.dead = 1; if (end === 1) this.ev('torpend', { T }); this.torps.splice(i, 1); }
    }
  }
}
const shootAt = t => t.k === 'shell';
Object.assign(Sim.prototype, Build);
