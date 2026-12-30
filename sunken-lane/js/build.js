// Base building: placing and raising structures, production lines, trenches, wire, mines. Mixed into Sim.
import { clamp, lerp, dist, angDiff, turnTo, smoothstep, TAU, sin, cos, atan2, hypot } from './util.js';
import { stampBuilding, dilate, setCost, cellIdx, cellOf, cellPos, buildingCells, GN, GC, HV, HC, HS, HALF, shore, onBridge } from './map.js';
import { WEAPONS, UNITS, BUILDS, RULES, TECH, OPS } from './data.js';

const DIG = .95, inside = (b, x, z, m) => { const c = cos(b.rot), s = sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w / 2 + m && Math.abs(dx * s + dz * c) < b.d / 2 + m; };
export const rectDist = (b, x, z) => { const c = cos(b.rot), s = sin(b.rot), dx = x - b.x, dz = z - b.z, u = Math.max(0, Math.abs(dx * c - dz * s) - b.w / 2), v = Math.max(0, Math.abs(dx * s + dz * c) - b.d / 2); return hypot(u, v); };
export const linePieces = (key, x0, z0, x1, z1) => { const st = BUILDS[key].step, L = Math.min(60, dist(x0, z0, x1, z1)), n = Math.max(1, Math.round(L / st)), a = L > 1 ? atan2(x1 - x0, z1 - z0) : 0, out = []; for (let i = 0; i < n; i++) { const q = (i + .5) * st; out.push({ x: x0 + sin(a) * q, z: z0 + cos(a) * q, rot: a - Math.PI / 2 }); } return out; };

export const Build = {
  mineOf(t) { return this.units.filter(u => u.alive && u.d.bld && u.team === t); },
  has(t, key, any) { return this.units.some(u => u.alive && u.d.bld && u.team === t && (u.d.key === key || key === 'hq' && u.d.key === 'fleet') && (any || u.prog >= 1)); },
  // the finished building of team t that makes this unit and will get to it soonest
  maker(t, id) { let b = null, bw = 1e9; const role = UNITS[id].icon; for (const u of this.units) if (u.alive && u.d.bld && u.team === t && u.prog >= 1 && u.makes?.includes(role)) { const w = u.line.reduce((a, q) => a + q.T - q.t, 0); if (w < bw) { bw = w; b = u; } } return b; },
  opReady(t, k) { return !(OPS[k].tech && !this.side[t].tech[OPS[k].tech]) && (this.units.some(u => u.alive && u.d.bld && u.team === t && u.prog >= 1 && u.d.ops?.includes(k)) || !!this.map.def.air?.[t]?.includes(k)); },
  // research: one project at a time per facility, more can wait in line
  canStudy(t, k) { const d = TECH[k], s = this.side[t]; return !d ? 'unknown' : s.tech[k] ? 'done' : d.navy && !this.map.def.navy?.[t] ? 'nosea' : this.units.some(u => u.alive && u.team === t && u.d.bld && u.line.some(q => q.tech === k)) ? 'busy' : !this.units.some(u => u.alive && u.team === t && u.d.study && u.prog >= 1) ? 'needs' : d.needs && !this.has(t, d.needs) && !this.units.some(u => u.alive && u.team === t && u.afloat) ? 'needs' : s.supply < d.cost ? 'supply' : null; },
  study(t, k, at) { const why = this.canStudy(t, k); if (why) return why; const L = this.units.filter(u => u.alive && u.team === t && u.d.study && u.prog >= 1 && u.line.length < this.rule.line), b = L.find(u => u.id === at) || L.sort((a, b) => a.line.length - b.line.length || a.id - b.id)[0]; if (!b) return 'full'; this.side[t].supply -= TECH[k].cost; b.line.push({ tech: k, t: 0, T: TECH[k].time * (b.afloat ? 1.3 : 1) }); return null; },
  learn(t, k) { const s = this.side[t]; s.tech[k] = 1; for (const u of this.units) if (u.alive && u.team === t && (k === 'plate' && u.d.cls === 'veh' && !u.decoy || k === 'concrete' && u.d.bld)) { const m = k === 'plate' ? 1.15 : 1.35; u.maxhp *= m; u.hp *= m; } this.ev('tech', { team: t, k }); },

  // Why something cannot be placed here, or null. Lines only check their own ground.
  canPlace(t, key, x, z, rot, free) {
    const d = BUILDS[key], G = this.map.grid; if (!d || key === 'fleet') return 'unknown'; if (this.map.def.ships) return 'water'; if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8) return 'edge';
    if (d.line) { const q = cellIdx(x, z); return !G.inf[q] || G.water[q] || G.kind[q] === 3 || G.kind[q] === 4 || G.kind[q] === 7 || G.kind[q] === 8 ? 'blocked' : this.map.roadD(x, z) < 0 && key === 'trench' ? 'road' : !free && !this.vis[t][q] ? 'unseen' : null; }
    if (!free) { if (d.needs && !this.has(t, d.needs)) return 'needs'; if (d.max && this.mineOf(t).filter(u => u.d.key === key).length >= d.max) return 'max'; }
    if (d.sea && !G.boat) return 'coast'; const b = { x, z, rot, w: d.bw, d: d.bd }, m = d.group === 'base' ? 2.6 : 1; let lo = 1e9, hi = -1e9, wet = 0, n = 0;
    const c = cos(rot), s = sin(rot); for (let v = -d.bd / 2 - m; v <= d.bd / 2 + m + .1; v += 2.2) for (let u = -d.bw / 2 - m; u <= d.bw / 2 + m + .1; u += 2.2) {
      const px = x + u * c + v * s, pz = z - u * s + v * c, q = cellIdx(px, pz), k = G.kind[q]; if (Math.abs(px) > HALF - 5 || Math.abs(pz) > HALF - 5) return 'edge'; if (k === 3 || k === 6 || k === 7 || onBridge(px, pz)) return 'blocked'; if (this.map.inCopse(px, pz)) return 'trees';
      if (G.water[q]) { if (!d.coast) return 'water'; wet++; } else if (!G.inf[q]) return 'blocked'; if (d.group === 'base' && this.map.roadD(px, pz) < .2) return 'road'; const h = this.map.hAt(px, pz); if (!G.water[q]) { lo = Math.min(lo, h); hi = Math.max(hi, h); } n++;
    }
    if (hi - lo > (d.bw > 30 ? 5 : d.group === 'base' ? 3.4 : 2.4)) return 'slope'; if (d.coast) { const sh = shore(x, z); if (!G.ship || sh < 2 || sh > 19) return 'coast'; if (!this.slip(x, z, rot)) return 'coast'; }
    if (this.obj.some(o => dist(o.x, o.z, x, z) < (d.group === 'base' ? 9 : 0))) return 'blocked';
    for (const u of this.units) if (u.alive) { if (u.team !== t && !u.d.bld && u.seen[t] && dist(u.x, u.z, x, z) < 26) return 'enemy'; if (u.d.bld && u.team !== t && u.known?.[t] && dist(u.x, u.z, x, z) < 45) return 'enemy'; if (!u.men && !u.d.bld && !u.d.ship && !u.boat && inside(b, u.x, u.z, 2)) return 'units'; }
    if (free) return null; if (!this.vis[t][cellIdx(x, z)]) return 'unseen';
    if (d.group === 'base' && !this.units.some(u => u.alive && u.d.bld && u.team === t && u.d.group !== 'def' && u.prog >= 1 && dist(u.x, u.z, x, z) < (u.d.key === 'hq' ? 105 : u.d.key === 'fleet' ? 0 : 55)) && !this.obj.some(o => o.own === t && !o.contested && dist(o.x, o.z, x, z) < o.r + 45)) return 'far';
    return null;
  },
  slip(x, z, rot) { const G = this.map.grid; for (let r = 24; r < 90; r += 4) { const q = cellIdx(x + sin(rot) * r, z + cos(rot) * r); if (Math.abs(x + sin(rot) * r) > HALF - 12 || Math.abs(z + cos(rot) * r) > HALF - 12) return null; if (r >= 30 && G.ship[q]) return [x + sin(rot) * r, z + cos(rot) * r]; } return null; },
  seaward(x, z) { return atan2(shore(x - 5, z) - shore(x + 5, z), shore(x, z - 5) - shore(x, z + 5)); }, // heading towards open water

  // A free spot for a building near (x, z): used by the computer player and for bases that start complete.
  findSite(t, key, cx, cz, R = 95, free) {
    const d = BUILDS[key], f = t ? 0 : Math.PI; let best = null, bw = 1e9;
    if (d.coast) { for (let r = 0; r < 250; r += 9) for (let i = 0, n = r ? Math.ceil(r / 3) : 1; i < n; i++) { const a = i / n * TAU + f, x = cx + sin(a) * r, z = cz + cos(a) * r, sh = shore(x, z); if (sh < 5 || sh > 14) continue; const rot = this.seaward(x, z); if (!this.canPlace(t, key, x, z, rot, free)) return [x, z, rot]; } return null; }
    for (let r = 14; r < R; r += 7) for (let i = 0, n = Math.ceil(r / 3.4); i < n; i++) { const a = i / n * TAU + r + f, x = cx + sin(a) * r, z = cz + cos(a) * r, w = r + (this.r() - .5) * 10 + (d.group === 'base' ? Math.max(0, (t ? z - cz : cz - z)) * .7 : 0); if (w >= bw) continue; if (!this.canPlace(t, key, x, z, f, free)) { bw = w; best = [x, z, f]; } }
    return best;
  },

  // Create the building. `done` puts it up complete.
  raise(t, key, x, z, rot, done) {
    const d = BUILDS[key], prov = key === 'fleet' ? this.map.def.fleetMakes : null, b = { type: key, x, z, rot, w: d.bw, d: d.bd, h: d.bh, r: 0, hp: 1e9, maxhp: 1e9, seed: this.uid * 7, state: 0, occ: null, i: this.map.buildings.length, own: t, hard: d.hard, st: 1 };
    const u = { id: this.uid++, d, type: d.id, team: t, x, z, px: x, pz: z, hd: rot, phd: rot, th: rot, pth: rot, alive: true, order: null, queue: [], path: null, pi: 0, spd: 0, sup: 0, tgt: null, tgtV: null, force: null, hold: false, kills: 0, born: this.t, moving: false, seen: [false, false], seenT: [-9, -9], known: [t === 0, t === 1], hitT: -99, still: 9, stuck: 0, scan: this.rnd(.5), garr: null, boat: null, hp: (done ? 1 : .12) * d.hp * (this.side[t].tech.concrete ? 1.35 : 1), maxhp: d.hp * (this.side[t].tech.concrete ? 1.35 : 1), prog: done ? 1 : 0, line: [], makes: prov || d.makes, rally: null, track: 0, fire: 0, guns: (d.w || []).map(w => ({ w, cd: 1, th: 0, n: 0 })), b, afloat: !!d.afloat };
    if (!d.afloat) {
      b.unit = u; this.map.buildings.push(b); this.flat(b); for (const q of buildingCells(b)) for (const o of this.map.cellObj[q] || []) if (o.alive) { o.alive = 0; this.ev('flatten', { o, dir: 0, how: 'clear' }); } stampBuilding(this.map, b, 0); dilate(this.map); this.gv++; this.touch(b.x, b.z);
      for (const m of this.units) if (m.alive && m.men && !m.boat && !m.garr && inside(b, m.x, m.z, 1)) { [m.x, m.z] = this.nearestOpen(m.x, m.z, m); this.settle(m); }
    }
    this.units.push(u); this.ev('raise', { u }); return u;
  },
  flat(b) { // flatten the ground under a new building, with soft edges
    const H = this.map.H, y = b.st && BUILDS[b.type].coast ? Math.max(.9, this.map.hAt(b.x - sin(b.rot) * b.d * .4, b.z - cos(b.rot) * b.d * .4)) : this.map.hAt(b.x, b.z), m = hypot(b.w, b.d) / 2 + 5, coast = BUILDS[b.type]?.coast; b.y = y; const i0 = Math.max(1, Math.floor((b.x - m + HALF) / HC)), i1 = Math.min(HS - 1, Math.ceil((b.x + m + HALF) / HC)), j0 = Math.max(1, Math.floor((b.z - m + HALF) / HC)), j1 = Math.min(HS - 1, Math.ceil((b.z + m + HALF) / HC));
    const c = cos(b.rot), s = sin(b.rot); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * HC - HALF, z = j * HC - HALF, dx = x - b.x, dz = z - b.z, v = dx * s + dz * c; if (coast && v > -b.d * .12) continue; const k = smoothstep(.6, 4.5, rectDist(b, x, z)); H[j * HV + i] = lerp(y - .06, H[j * HV + i], k); }
    this.regrade(i0, i1, j0, j1); this.ev('ground', { i0, i1, j0, j1, b });
  },
  regrade(i0, i1, j0, j1) { const G = this.map.grid; for (let j = cellOf(j0 * HC - HALF); j <= cellOf(j1 * HC - HALF); j++) for (let i = cellOf(i0 * HC - HALF); i <= cellOf(i1 * HC - HALF); i++) { const q = j * GN + i; if (G.kind[q] !== 7) G.gh[q] = this.map.ground(cellPos(i), cellPos(j)); } },

  // ['c'] place something and send engineers to build it
  place(t, us, key, x, z, rot, x1, z1) {
    const d = BUILDS[key], s = this.side[t]; if (!d) return 'unknown';
    if (d.line) { const pcs = linePieces(key, x, z, x1, z1).filter(p => !this.canPlace(t, key, p.x, p.z)); if (!pcs.length) return 'blocked'; while (pcs.length && pcs.length * d.cost > s.supply) pcs.pop(); if (!pcs.length) return 'supply'; s.supply -= pcs.length * d.cost; const site = { id: this.uid++, team: t, key, pcs, i: 0, prog: 0, x: pcs[0].x, z: pcs[0].z, line: 1 }; this.sites.push(site); this.ev('site', { site }); this.crew(us, site); return null; }
    if (d.coast) rot = this.seaward(x, z); const why = s.supply < d.cost ? 'supply' : this.canPlace(t, key, x, z, rot); if (why) return why; s.supply -= d.cost; this.crew(us, this.raise(t, key, x, z, rot, false)); return null;
  },
  crew(us, site) { for (const u of us) if (u.alive && u.d.icon === 'eng') { const q = { k: 'build', site }; if (u.order?.k === 'build' && u.order.site !== site && !this.siteDone(u.order.site, u)) u.queue.push(q); else { u.queue = u.queue.filter(o => o.k === 'build'); this.begin(u, q); } } },
  siteDone(s, u) { return s.line === 1 ? s.i >= s.pcs.length || s.dead : !s.alive || s.prog >= 1 && s.hp >= s.maxhp - 1; },
  workSpot(u, s) { if (s.line === 1) { const p = s.pcs[Math.min(s.i, s.pcs.length - 1)]; return this.nearestOpen(p.x + (u.id % 3 - 1) * 1.6, p.z + 1.6 * (u.team ? -1 : 1), u); } const a = atan2(u.x - s.x, u.z - s.z), c = Math.abs(cos(a - s.hd)), k = Math.abs(sin(a - s.hd)), r = Math.min(s.d.bw / 2 / (k + .01), s.d.bd / 2 / (c + .01)) + 3.2; return this.nearestOpen(s.x + sin(a) * r, s.z + cos(a) * r, u); },
  // engineers at work; called from squad() while the order is 'build'
  labour(u) {
    const s = u.order.site; if (this.siteDone(s, u)) { u.working = false; this.next(u); if (!u.order) { const n = this.sites.find(q => q.team === u.team && !q.dead && dist(q.x, q.z, u.x, u.z) < 45) || this.units.find(b => b.alive && b.d.bld && b.team === u.team && b.prog < 1 && dist(b.x, b.z, u.x, u.z) < 60); if (n) this.begin(u, { k: 'build', site: n }); } return; }
    const p = s.line === 1 ? s.pcs[s.i] : null, near = p ? dist(u.x, u.z, p.x, p.z) < 7 : rectDist(s.b, u.x, u.z) < 7; if (!near) { u.working = false; if (!u.moving && !u.want) { const [x, z] = this.workSpot(u, s); u.order.x = x; u.order.z = z; this.pathQ.push(u); u.want = true; if ((u.tries = (u.tries || 0) + 1) > 6) { u.tries = 0; this.next(u); } } return; }
    if (u.moving && (p ? dist(u.x, u.z, p.x, p.z) < 3 : dist(u.x, u.z, u.order.x, u.order.z) < 1.5 || rectDist(s.b, u.x, u.z) < 4)) { u.moving = false; u.path = null; this.settle(u); } u.tries = 0; u.working = true; u.faceHd = atan2(s.x - u.x, s.z - u.z); if (u.sup > 85) return; const k = DT_ * (this.menAlive(u) / u.men.length) * (u.sup > 50 ? .5 : 1) * (this.side[u.team].tech.concrete ? 1.3 : 1);
    if (p) { s.prog += k; if (s.prog >= BUILDS[s.key].time) { s.prog = 0; this.lay(s.team, s.key, p); s.i++; if (s.i >= s.pcs.length) { s.dead = 1; this.sites = this.sites.filter(q => !q.dead); } else { s.x = s.pcs[s.i].x; s.z = s.pcs[s.i].z; } } return; }
    if (s.prog < 1) { const n = s.crewT === this.tick ? .55 : 1; s.crewT = this.tick; const dp = k * n / s.d.time; s.prog = Math.min(1, s.prog + dp); s.hp = Math.min(s.maxhp, s.hp + s.maxhp * .88 * dp); if (s.prog >= 1) this.ev('built', { u: s }); } else if (this.t - s.hitT > 4) s.hp = Math.min(s.maxhp, s.hp + s.maxhp * .025 * k);
  },
  lay(t, key, p) { // one finished piece of trench, wire and so on
    const G = this.map.grid, q = cellIdx(p.x, p.z); if (!G.inf[q] || G.kind[q] === 3) return; const o = { x: p.x, z: p.z, rot: p.rot + (t ? Math.PI : 0), k: key === 'hogs' ? 'hog' : key, alive: 1, team: t, cell: q };
    if (key === 'mines') { o.id = this.uid++; this.mines.push(o); this.ev('laid', { o }); return; }
    if (key === 'trench') { this.trench(p); this.ev('laid', { o }); return; } (this.map.cellObj[q] ||= []).push(o); this.touch(p.x, p.z);
    if (key === 'bags') { G.kind[q] = 4; G.block[q] = Math.max(G.block[q], 1); G.cover[q] = Math.max(G.cover[q], 2); setCost(G, q, Math.max(1.5, G.inf[q]), 0, G.tank[q] ? Math.max(3, G.tankW[q]) : 0); }
    if (key === 'hogs') { G.kind[q] = 4; G.cover[q] = Math.max(1, G.cover[q]); setCost(G, q, Math.max(1.3, G.inf[q]), 0, 0); }
    if (key === 'wire') { const c = cos(p.rot), s = sin(p.rot); for (const d of [-1.3, 0, 1.3]) { const r = cellIdx(p.x + c * d, p.z - s * d); if (!G.inf[r] || G.kind[r] === 3) continue; G.kind[r] = 8; setCost(G, r, 9, 0, G.tank[r] ? Math.max(1.6, G.tankW[r]) : 0); if (r !== q) (this.map.cellObj[r] ||= []).push(o); } } this.ev('laid', { o });
  },
  trench(p) {
    const H = this.map.H, D = this.map.dug ||= new Float32Array(HV * HV), c = cos(p.rot), s = sin(p.rot), i0 = Math.max(1, Math.floor((p.x - 5 + HALF) / HC)), i1 = Math.min(HS - 1, Math.ceil((p.x + 5 + HALF) / HC)), j0 = Math.max(1, Math.floor((p.z - 5 + HALF) / HC)), j1 = Math.min(HS - 1, Math.ceil((p.z + 5 + HALF) / HC));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i * HC - HALF - p.x, dz = j * HC - HALF - p.z, u = Math.max(0, Math.abs(dx * c - dz * s) - 1.5), v = Math.abs(dx * s + dz * c), r = hypot(u, v), q = j * HV + i, o = r < 1.7 ? -DIG * (1 - smoothstep(.75, 1.7, r)) : u < .6 ? .3 * (1 - smoothstep(1.7, 3.2, r)) : 0, n = D[q] < 0 ? Math.min(D[q], o) : o < 0 ? o : Math.max(D[q], o); H[q] += n - D[q]; D[q] = n; }
    const G = this.map.grid; for (let k = -1.4; k <= 1.41; k += 1.4) { const q = cellIdx(p.x + c * k, p.z - s * k); if (!G.inf[q] || G.kind[q] === 3) continue; G.kind[q] = 7; G.block[q] = 0; G.cover[q] = 3; setCost(G, q, 1.05, 2.4, Math.max(1.7, G.tank[q])); } this.touch(p.x, p.z); this.ev('ground', { i0, i1, j0, j1, p });
  },
  sweep() { // mines go off, or are found by engineers
    for (let i = this.mines.length - 1; i >= 0; i--) { const m = this.mines[i]; for (const u of this.units) { if (!u.alive || u.team === m.team || u.d.bld || u.d.ship || u.boat || u.garr) continue; const d = dist(u.x, u.z, m.x, m.z); if (u.d.icon === 'eng' ? d < 9 : d < (u.men ? 2 : 2.7)) { this.mines.splice(i, 1); m.alive = 0; this.ev('mine', { m, found: u.d.icon === 'eng' }); if (u.d.icon !== 'eng') { this.boom(m.x, m.z, 4.4, u.men ? 120 : 190, 40, m.team, null, {}); if (u.alive && !u.men) u.track = 14; } break; } } }
  },

  structure(u) {
    const d = u.d; if (u.prog < 1) return; if (d.heal && this.tick % 30 === 0 && this.t - u.hitT > 20 && u.hp < u.maxhp) u.hp = Math.min(u.maxhp, u.hp + 2);
    if (u.line.length) { const q = u.line[0]; q.t += DT_; if (q.t >= q.T) { u.line.shift(); this.deliver(u, q); } }
    if (!d.w.length) return; const g = u.guns[0], W = WEAPONS[g.w]; if (W.kind !== 'naval') return this.gunnery(u);
    g.cd -= DT_; u.scan -= DT_; if (u.scan <= 0) { u.scan = .6; let b = null, bs = -9; for (const e of this.units) if (e.alive && e.team !== u.team && e.seen[u.team] && !e.d.bld) { const D = dist(e.x, e.z, u.x, u.z); if (D > W.range || !this.los(u.x, u.z, d.eye, e.x, e.z, e.d.eye || 2, u.b)) continue; const s = 1 - D / W.range + (e.d.ship ? 2 : e.boat ? 1.4 : 0) + (e === u.tgtV ? .3 : 0); if (s > bs) { bs = s; b = e; } } u.tgtV = b; }
    const e = u.force?.alive ? u.force : u.tgtV; if (!e || !e.alive || !e.seen[u.team]) { u.th = turnTo(u.th, u.hd, .1 * DT_); return; } const aim = atan2(e.x - u.x, e.z - u.z); u.th = turnTo(u.th, aim, d.turret * DT_); if (g.cd > 0 || Math.abs(angDiff(u.th, aim)) > .05) return; g.cd = W.cd * this.rnd(.95, 1.15); u.lastShot = u.lastEngage = this.t; for (let j = 0; j < 2; j++) this.salvo(u, g, W, e, !e.d.ship && !e.boat, 0, j, 2);
  },
  deliver(u, q) { // a finished unit leaves the building
    if (q.tech) return this.learn(u.team, q.tech);
    const t = u.team, d = UNITS[q.id], f = u.hd; let x = u.x + sin(f) * (u.d.bd / 2 + 4), z = u.z + cos(f) * (u.d.bd / 2 + 4); if (d.ship) { const p = u.afloat ? this.map.port[t] || u : this.slip(u.x, u.z, f); [x, z] = p?.x !== undefined ? [p.x + this.rnd(-14, 14), p.z] : p || [x, z]; } else if (u.afloat) { x = u.x + this.rnd(-34, 34); z = u.z + (t ? 26 : -26); }
    const n = this.spawn(t, q.id, x, z); if (!n.boat) { const [a, b] = this.nearestOpen(x, z, n); n.x = n.px = a; n.z = n.pz = b; if (n.men) for (const m of n.men) { m.x = m.px = m.tx += a - x; m.z = m.pz = m.tz += b - z; } } n.hd = n.phd = n.arcHd = f; if (!n.men) n.th = n.pth = f; this.ev('arrive', { u: n, from: u }); const r = u.rally || { x: x + sin(f) * (d.ship ? 34 : 13), z: z + cos(f) * (d.ship ? 34 : 13) }; this.order([n], { k: 'move', x: r.x + this.rnd(-6, 6) * this.room, z: r.z + this.rnd(-5, 5) * this.room });
  },
  collapse(u, by) { // the building is gone
    const b = u.b; this.lose(u.team, (u.d.lose ?? 10) * (.3 + .7 * u.prog)); if (by) { by.kills++; this.side[by.team].killed++; } this.side[u.team].blds = (this.side[u.team].blds || 0) + 1; this.ev('collapse', { u, by }); if (u.afloat) return;
    if (b.occ) { const o = b.occ; for (const m of o.men) if (m.alive && this.r() < .5) this.hurt(o, m, 200, null, { x: u.x, z: u.z }, .6); b.state = 2; stampBuilding(this.map, b, 1); if (o.alive) { this.leave(o); this.settle(o); } } b.state = 2; stampBuilding(this.map, b, 1); dilate(this.map); this.gv++; this.touch(b.x, b.z);
  },
};
const DT_ = 1 / 15;
