// Deterministic battle simulation. No rendering here: the view reads state and drains `events`.
import { rng, clamp, lerp, dist, angDiff, turnTo, smoothstep, TAU } from './util.js';
import { buildMap, stampBuilding, dilate, cellIdx, cellOf, cellPos, GN, GC, HV, HC, HALF, HS, onBridge, riverDist, riverW } from './map.js';
import { WEAPONS, UNITS, OPS, RULES } from './data.js';
import { Commander } from './ai.js';

export const DT = 1 / 15;
const FORM = [[0, 0], [-2.2, -1.2], [2.2, -1.2], [-4.4, -2.6], [4.4, -2.6], [0, -3.2], [-2.4, -4.8], [2.4, -4.8], [0, -6.2]];
const LINE = [[0, 0], [-2.3, .2], [2.3, .2], [-4.6, -.2], [4.6, -.2], [-6.9, -.6], [6.9, -.6], [-1.1, -2.4], [1.2, -2.5]];
const CREW = { mg: [[0, 0], [-.95, -.35], [.95, -.7], [-2.2, -1.6]], mor: [[-.7, -.5], [.75, -.1], [1.6, -1.4]], gun: [[-.55, -1.5], [.62, -1.35], [-1.3, -2.2], [1.5, -2.6]] };

export class Sim {
  constructor({ seed = 7, control = ['human', 'ai'], level = 1, spectate = false } = {}) {
    this.r = rng(seed); this.map = buildMap(); this.t = 0; this.tick = 0; this.units = []; this.shells = []; this.events = []; this.smokes = []; this.reveals = []; this.pending = []; this.uid = 1; this.over = null;
    this.side = [0, 1].map(t => ({ supply: RULES.start, income: 0, resolve: RULES.resolve, cap: 0, cds: {}, queue: [], lost: 0, killed: 0, men: 0, veh: 0 }));
    this.obj = this.map.objectives.map(o => ({ ...o, own: -1, prog: 0, who: -1, contested: false }));
    this.obj[3].own = 0; this.obj[4].own = 1;
    this.vis = [0, 1].map(() => new Uint8Array(GN * GN)); this.visNext = [0, 1].map(() => new Uint8Array(GN * GN)); this.pathQ = []; this.level = level; this.ver = 0;
    const mult = [.82, 1, 1.28][level]; this.mult = [1, 1];
    this.ai = [0, 1].map(t => control[t] === 'ai' ? new Commander(this, t, spectate ? 1 : level) : null);
    if (!spectate) for (const t of [0, 1]) if (this.ai[t]) this.mult[t] = mult;
    this.gScore = new Float32Array(GN * GN); this.stampA = new Int32Array(GN * GN); this.came = new Int32Array(GN * GN); this.pid = 0;
    for (const t of [0, 1]) { const p = t ? 'ge_' : 'us_', b = this.map.base[t], s = t ? 1 : -1; this.spawn(p + 'rifle', b.x - 14, b.z + s * 30, true); this.spawn(p + 'rifle', b.x + 16, b.z + s * 34, true); this.spawn(p + 'mg', b.x, b.z + s * 22, true); }
    this.updateVis(true);
  }
  ev(t, o) { if (this.events.length < 4000) this.events.push({ t, ...o }); }
  rnd(a = 1, b) { return b === undefined ? this.r() * a : a + this.r() * (b - a); }

  // ---------------------------------------------------------------- units
  spawn(id, x, z, instant) {
    const d = UNITS[id], t = d.t, hd = t ? 0 : Math.PI;
    const u = { id: this.uid++, d, type: id, team: t, x, z, px: x, pz: z, hd, phd: hd, y: 0, alive: true, order: null, queue: [], path: null, pi: 0, spd: 0, sup: 0, tgt: null, tgtV: null, force: null, hold: false, kills: 0, born: this.t, moving: false, seen: [false, false], seenT: [-9, -9], hitT: -99, still: 0, stuck: 0, scan: this.rnd(.5), arcHd: hd, garr: null, fall: false };
    if (d.cls === 'veh') { u.hp = u.maxhp = d.hp; u.th = u.pth = hd; u.guns = d.w.map(w => ({ w, cd: this.rnd(1, 2.5) })); u.track = 0; u.fire = 0; u.hull = false; }
    else {
      u.men = d.men.map((w, i) => { const [ox, oz] = this.off(FORM[i], hd); return { i, w, x: x + ox, z: z + oz, px: x + ox, pz: z + oz, hd, phd: hd, hp: 100, alive: true, cd: this.rnd(.5, 3), st: 'idle', cover: 0, tx: x + ox, tz: z + oz, fireT: -9, vis: 1 }; });
      u.setup = d.cls === 'team' ? 1 : 1; u.crewK = d.icon; u.nade = 8;
    }
    this.units.push(u); this.side[t].cap += d.cap; this.ev('spawn', { u }); return u;
  }
  off([a, b], hd) { const c = Math.cos(hd), s = Math.sin(hd); return [a * c + b * s, -a * s + b * c]; }
  menAlive(u) { let n = 0; if (u.men) for (const m of u.men) if (m.alive) n++; return n; }
  strength(u) { return u.men ? this.menAlive(u) / u.men.length : u.hp / u.maxhp; }

  canBuy(t, id) { const d = UNITS[id], s = this.side[t]; return this.t < d.unlock ? 'locked' : s.supply < d.cost ? 'supply' : s.cap + s.queue.reduce((a, q) => a + UNITS[q.id].cap, 0) + d.cap > RULES.cap ? 'cap' : null; }
  buy(t, id, rally) { const why = this.canBuy(t, id); if (why) return why; const s = this.side[t]; s.supply -= UNITS[id].cost; s.queue.push({ id, at: this.t + 6 + s.queue.length * 1.5, rally }); return null; }
  canOp(t, k) { const o = OPS[k], s = this.side[t]; return this.t < o.unlock ? 'locked' : (s.cds[k] || 0) > this.t ? 'cooldown' : s.supply < o.cost ? 'supply' : null; }
  op(t, k, x, z) {
    const why = this.canOp(t, k); if (why) return why; const o = OPS[k], s = this.side[t]; s.supply -= o.cost; s.cds[k] = this.t + o.cd; const at = (d, f) => this.pending.push({ at: this.t + d, f });
    const dir = t ? 1 : -1; this.ev('op', { k, x, z, team: t });
    if (k === 'recon') { this.ev('plane', { x, z, dir, team: t, k, tin: 4 }); at(4, () => this.reveals.push({ x, z, r: o.r, team: t, until: this.t + 18 })); }
    if (k === 'smoke') for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, q = i ? 15 : 0, sx = x + Math.cos(a) * q, sz = z + Math.sin(a) * q; at(3 + i * .22, () => this.smoke(sx, sz, 13, 28)); }
    if (k === 'decoy') { const b = this.map.base[t], id = t ? 'ge_pz4' : 'us_sherman'; for (let i = 0; i < 3; i++) at(1 + i * 1.6, () => { const u = this.spawn(id, b.x + (i - 1) * 9, b.z, true); this.side[t].cap -= u.d.cap; u.decoy = true; u.hp = u.maxhp = 12; this.order([u], { k: 'move', x: x + (i - 1) * 11, z: z + dir * -2 }); }); }
    if (k === 'barrage') { this.ev('flare', { x, z, team: t }); for (let i = 0; i < 14; i++) at(5 + i * .62 + this.rnd(.4), () => { const a = this.rnd(TAU), q = Math.sqrt(this.rnd()) * o.r; this.lob(null, t, x + dir * -60, z - dir * 420, x + Math.cos(a) * q, z + Math.sin(a) * q, { he: 8.2, hedmg: 96, sup: 30, tof: 1.5, big: 1 }); }); }
    if (k === 'strike') { this.ev('plane', { x, z, dir, team: t, k, tin: 5 }); for (let i = 0; i < 2; i++) at(5 + i * .28, () => { const bx = x + this.rnd(-5, 5), bz = z + dir * (i * 13 - 7) + this.rnd(-4, 4); this.boom(bx, bz, 12.5, 170, 150, t, null, { big: 2 }); }); }
    return null;
  }
  smoke(x, z, r, dur) { this.smokes.push({ x, z, r, until: this.t + dur, born: this.t }); this.ev('smoke', { x, z, r, dur }); }

  // ---------------------------------------------------------------- orders
  order(us, o, append) {
    us = us.filter(u => u.alive); const n = us.length; if (!n) return; let cx = 0, cz = 0; for (const u of us) { cx += u.x / n; cz += u.z / n; }
    const hd = o.hd ?? Math.atan2(o.x - cx, o.z - cz); const sorted = [...us].sort((a, b) => (a.d.cls === 'veh' ? 1 : 0) - (b.d.cls === 'veh' ? 1 : 0));
    sorted.forEach((u, i) => {
      const q = { ...o }; if (q.k === 'move' || q.k === 'amove' || q.k === 'reverse') {
        if (n > 1) { const w = Math.min(n, 5), col = i % w, row = (i / w) | 0, sp = 13, [ox, oz] = this.off([(col - (w - 1) / 2) * sp, -row * 13], hd); q.x += ox; q.z += oz; }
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
    if (q.k === 'shell') { q.n = q.smoke ? 4 : 8; return; }
    if (q.k === 'retreat') { const b = this.map.base[u.team]; [q.x, q.z] = this.nearestOpen(b.x + this.rnd(-22, 22), b.z + this.rnd(-6, 6), u); }
    if (q.k === 'garrison') { const b = q.b; if (b.occ || b.state > 1 || !u.men || u.d.gun) { u.order = null; return; } const s = Math.sin(b.rot), c = Math.cos(b.rot); [q.x, q.z] = this.nearestOpen(b.x + s * (b.d / 2 + 2.5), b.z + c * (b.d / 2 + 2.5), u); }
    if (u.men && u.setup > 0 && u.d.cls === 'team') u.setup = 0;
    this.pathQ.push(u); u.want = true;
  }
  next(u) { u.order = null; u.moving = false; u.path = null; u.fall = false; u.reverse = false; if (u.queue.length) this.begin(u, u.queue.shift()); else this.settle(u); }
  costGrid(u) { const G = this.map.grid; return u.men ? (u.d.gun ? G.lightW : G.inf) : u.d.light ? G.lightW : G.tankW; }
  nearestOpen(x, z, u) {
    x = clamp(x, -HALF + 8, HALF - 8); z = clamp(z, -HALF + 8, HALF - 8); const C = this.costGrid(u), ci = cellOf(x), cj = cellOf(z); if (C[cj * GN + ci]) return [x, z];
    for (let r = 1; r < 22; r++) { let b = null, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = ci + i, c = cj + j; if (a < 1 || c < 1 || a > GN - 2 || c > GN - 2 || !C[c * GN + a]) continue; const d = dist(cellPos(a), cellPos(c), x, z); if (d < bd) { bd = d; b = [cellPos(a), cellPos(c)]; } } if (b) return b; }
    return [x, z];
  }
  leave(u) { const b = u.garr; if (!b) return; b.occ = null; u.garr = null; const s = Math.sin(b.rot), c = Math.cos(b.rot); [u.x, u.z] = this.nearestOpen(b.x + s * (b.d / 2 + 2.5), b.z + c * (b.d / 2 + 2.5), u); for (const m of u.men) if (m.alive) { const [ox, oz] = this.off(FORM[m.i], b.rot); m.x = m.px = u.x + ox * .6; m.z = m.pz = u.z + oz * .4 + .1; m.vis = 1; m.in = false; } u.px = u.x; u.pz = u.z; }

  // ---------------------------------------------------------------- A* on the gameplay grid
  path(u, tx, tz) {
    const C = this.costGrid(u), { gScore: g, stampA: st, came } = this, id = ++this.pid; const s = cellIdx(u.x, u.z), e = cellIdx(tx, tz); if (s === e) return [[tx, tz]];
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
    const P = []; for (let q = best; q !== -1; q = came[q]) P.push(q); P.reverse(); const out = []; let i = 0;
    while (i < P.length - 1) { let k = Math.min(P.length - 1, i + 26); while (k > i + 1 && !this.clear(C, P[i], P[k])) k--; i = k; out.push([cellPos(P[k] % GN), cellPos((P[k] / GN) | 0)]); }
    if (best === e) { if (out.length) out[out.length - 1] = [tx, tz]; else out.push([tx, tz]); } return out;
  }
  clear(C, a, b) { // straight line is no worse than the path it replaces
    const ax = a % GN, az = (a / GN) | 0, bx = b % GN, bz = (b / GN) | 0, n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2), c0 = Math.max(C[a], C[b]) * 1.12 + .02;
    for (let k = 1; k < n; k++) { const t = k / n, c = C[Math.round(lerp(az, bz, t)) * GN + Math.round(lerp(ax, bx, t))]; if (!c || c > c0) return false; } return true;
  }

  // ---------------------------------------------------------------- sight
  inSmoke(ax, az, bx, bz) { for (const s of this.smokes) { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = clamp(((s.x - ax) * dx + (s.z - az) * dz) / l); if (dist(ax + dx * t, az + dz * t, s.x, s.z) < s.r * .8 * Math.min(1, (this.t - s.born) / 2 + .3)) return true; } return false; }
  los(ax, az, ah, bx, bz, bh, skipB) {
    const G = this.map.grid, L = dist(ax, az, bx, bz), n = Math.ceil(L / 2.2); if (n < 2) return true; const ay = this.map.ground(ax, az) + ah, by = this.map.ground(bx, bz) + bh;
    for (let k = 1; k < n; k++) { const t = k / n, d = t * L, x = lerp(ax, bx, t), z = lerp(az, bz, t), q = cellIdx(x, z), y = lerp(ay, by, t); if (this.map.hAt(x, z) > y) return false; if (d > 6.5 && L - d > 5 && G.gh[q] + G.block[q] > y) { if (skipB && skipB.cells.includes(q)) continue; return false; } }
    return !this.smokes.length || !this.inSmoke(ax, az, bx, bz);
  }
  viewshed(x, z, h, R, out, own) {
    const G = this.map.grid, gh = G.gh, block = G.block, y0 = this.map.ground(x, z) + h, rays = Math.ceil(R * TAU / GC * 1.1), sm = this.smokes.length, st = GC * .85, k = 1 / GC, ox = (x + HALF) * k, oz = (z + HALF) * k;
    out[cellIdx(x, z)] = 1; for (let a = 0; a < rays; a++) {
      const th = a / rays * TAU, dx = Math.cos(th), dz = Math.sin(th); let mx = -9;
      for (let d = GC * .6; d < R; d += st) {
        const cx = (ox + dx * d * k) | 0, cz = (oz + dz * d * k) | 0; if (cx <= 0 || cz <= 0 || cx >= GN || cz >= GN) break;
        const q = cz * GN + cx, gy = gh[q] - y0; if (gy + 1.7 >= mx * d) out[q] = 1;
        const top = d > 6.5 && block[q] > 0 && !(own && own.cells.includes(q)) ? gy + block[q] : gy; if (top > mx * d) mx = top / d; if (sm && this.pointSmoke(x + dx * d, z + dz * d)) break;
      }
    }
  }
  look(u, out) { // units that have not moved reuse their last view
    const R = u.d.sight * (u.sup > 80 ? .6 : 1), h = u.garr ? 5.2 : u.men ? 1.6 : 2.4; let c = u.view;
    if (!c || dist(c.x, c.z, u.x, u.z) > .9 || c.R !== R || c.ver !== this.ver || this.smokes.length || c.sm) {
      const tmp = this.tmpV ||= new Uint8Array(GN * GN); tmp.fill(0); this.viewshed(u.x, u.z, h, R, tmp, u.garr); const cells = this.tmpC ||= new Int32Array(GN * GN); let n = 0; for (let i = 0; i < tmp.length; i++) if (tmp[i]) cells[n++] = i;
      c = u.view = { x: u.x, z: u.z, R, ver: this.ver, sm: this.smokes.length, cells: cells.slice(0, n) };
    }
    for (const q of c.cells) out[q] = 1;
  }
  pointSmoke(x, z) { for (const s of this.smokes) if (dist(x, z, s.x, s.z) < s.r * .8) return true; return false; }
  updateVis(all) {
    const step = this.tick % 8; for (const t of [0, 1]) {
      if (step === 0 || all) this.visNext[t].fill(0);
      for (const u of this.units) if (u.alive && u.team === t && (all || u.id % 8 === step)) this.look(u, this.visNext[t]);
      if (step === 7 || all) {
        for (const r of this.reveals) if (r.team === t && r.until > this.t) { const c = Math.ceil(r.r / GC), ci = cellOf(r.x), cj = cellOf(r.z); for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) if (i * i + j * j < c * c && ci + i >= 0 && cj + j >= 0 && ci + i < GN && cj + j < GN) this.visNext[t][(cj + j) * GN + ci + i] = 1; }
        const v = this.vis[t]; this.vis[t] = this.visNext[t]; this.visNext[t] = v;
        for (const u of this.units) if (u.alive && u.team !== t) {
          let s = this.vis[t][cellIdx(u.x, u.z)]; // men who sit still in cover are hard to spot
          if (s && (u.men || u.d.gun) && u.still > 3 && this.t - u.lastShot > 6) { const near = this.nearestEnemyDist(u); const k = this.map.grid.kind[cellIdx(u.x, u.z)]; if (near > (u.garr ? 40 : k === 1 || k === 2 || k === 5 ? 45 : 95)) s = this.reveals.some(r => r.team === t && r.until > this.t && dist(r.x, r.z, u.x, u.z) < r.r) ? 1 : 0; }
          if (s) u.seenT[t] = this.t; u.seen[t] = this.t - u.seenT[t] < 1.6; if (u.seen[t] && !u.spotted) { u.spotted = 1; this.ev('spot', { u, by: t }); }
        }
      }
    }
  }
  nearestEnemyDist(u) { if (this.t - (u.neT ?? -9) < .3) return u.ne; let b = 999; for (const e of this.units) if (e.alive && e.team !== u.team) b = Math.min(b, dist(e.x, e.z, u.x, u.z)); u.neT = this.t; return u.ne = b; }

  // ---------------------------------------------------------------- main step
  step() {
    if (this.over) return; this.tick++; this.t += DT;
    for (let i = 0; i < this.pending.length; i++) if (this.pending[i].at <= this.t) { const p = this.pending.splice(i--, 1)[0]; p.f(); }
    for (let k = 0; k < 3 && this.pathQ.length; k++) { const u = this.pathQ.shift(); u.want = false; if (u.alive && u.order && u.order.x !== undefined) { u.path = this.path(u, u.order.x, u.order.z); u.pi = 0; u.moving = u.path.length > 0; if (!u.moving) this.next(u); else if (u.men) u.setupT = 0; } }
    for (const u of this.units) if (u.alive) { u.px = u.x; u.pz = u.z; u.phd = u.hd; if (u.men) this.squad(u); else { u.pth = u.th; this.vehicle(u); } }
    this.separate(); this.updateShells(); this.updateVis();
    if (this.tick % 5 === 0) this.capture(DT * 5);
    this.smokes = this.smokes.filter(s => s.until > this.t); this.reveals = this.reveals.filter(s => s.until > this.t);
    for (const t of [0, 1]) { const s = this.side[t]; while (s.queue.length && s.queue[0].at <= this.t) { const q = s.queue.shift(), b = this.map.base[t], u = this.spawn(q.id, b.x + this.rnd(-16, 16), b.z + (t ? -6 : 6)); this.ev('arrive', { u }); const r = q.rally || { x: b.x, z: b.z + (t ? 26 : -26) }; this.order([u], { k: 'move', x: r.x + this.rnd(-8, 8), z: r.z + this.rnd(-5, 5) }); } if (this.ai[t] && this.tick % 15 === t * 7) this.ai[t].think(); }
    if (this.tick % 90 === 0) this.units = this.units.filter(u => u.alive || this.t - u.died < 2);
  }
  capture(dt) {
    let own = [0, 0]; for (const o of this.obj) {
      const n = [0, 0]; for (const u of this.units) if (u.alive && !u.decoy && !u.fall && dist(u.x, u.z, o.x, o.z) < o.r) n[u.team] += u.men ? 1.5 : .8;
      o.contested = n[0] > 0 && n[1] > 0; const t = n[0] > n[1] ? 0 : 1;
      if (!o.contested && n[t] > 0 && o.own !== t) { if (o.who !== t) { o.who = t; o.prog = 0; } o.prog += dt * Math.min(3, n[t]) / (o.own < 0 ? 16 : 24); if (o.prog >= 1) { const was = o.own; o.own = t; o.prog = 0; o.who = -1; this.ev('capture', { o, team: t, was }); } }
      else if (!o.contested && o.prog > 0) o.prog = Math.max(0, o.prog - dt / 20);
      if (o.own >= 0) own[o.own]++;
    }
    for (const t of [0, 1]) { const s = this.side[t]; s.income = (RULES.base + own[t] * RULES.perPoint + Math.max(0, own[1 - t] - own[t]) * RULES.relief) * this.mult[t]; s.supply = Math.min(1500, s.supply + s.income * dt); s.own = own[t]; const d = own[1 - t] - own[t]; if (d > 0) this.lose(t, d * RULES.drain * dt); }
  }
  lose(t, n) { const s = this.side[t]; s.resolve = Math.max(0, s.resolve - n); if (s.resolve <= 0 && !this.over) { this.over = { win: 1 - t }; this.ev('over', this.over); } }

  separate() {
    const U = this.units; for (let i = 0; i < U.length; i++) { const a = U[i]; if (!a.alive || a.men) continue; for (let j = i + 1; j < U.length; j++) { const b = U[j]; if (!b.alive || b.men) continue; const dx = b.x - a.x, dz = b.z - a.z, r = a.d.r + b.d.r, d = Math.sqrt(dx * dx + dz * dz) || .01; if (d < r) { const p = (r - d) / d * .3, wa = a.moving ? 1 : .35, wb = b.moving ? 1 : .35; this.nudge(a, -dx * p * wa - dz * p * .5, -dz * p * wa + dx * p * .5); this.nudge(b, dx * p * wb + dz * p * .5, dz * p * wb - dx * p * .5); } } }
  }
  nudge(u, dx, dz) { const m = Math.sqrt(dx * dx + dz * dz), k = m > .14 ? .14 / m : 1, x = u.x + dx * k, z = u.z + dz * k; if (this.costGrid(u)[cellIdx(x, z)]) { u.x = x; u.z = z; } }

  follow(u) { // returns [tx, tz, remaining] for the current waypoint or null
    if (!u.path) return null; for (; ;) { const w = u.path[u.pi]; if (!w) return null; const last = u.pi === u.path.length - 1; if (dist(u.x, u.z, w[0], w[1]) < (last ? .7 : u.men ? 1.6 : 3)) { u.pi++; if (last) return null; continue; } return w; }
  }

  // ---------------------------------------------------------------- infantry
  settle(u) { // spread out and take the best nearby cover, facing the threat
    if (!u.men) return; const G = this.map.grid, f = u.order?.face ?? u.faceHd ?? u.hd, crew = u.d.cls === 'team' ? CREW[u.crewK] : null, taken = [];
    if (crew) u.arcHd = f; for (const m of u.men) if (m.alive) {
      const [ox, oz] = this.off(crew ? crew[Math.min(m.slot ?? m.i, crew.length - 1)] : LINE[m.i], f); let bx = u.x + ox, bz = u.z + oz;
      if (!crew) { let bs = -9; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const x = u.x + ox + i * 1.6, z = u.z + oz + j * 1.6, q = cellIdx(x, z); if (!G.inf[q] || G.water[q]) continue; let c = G.cover[q]; if (G.kind[q] === 1 || G.kind[q] === 4) c = 2.4; const s = c * 2 - Math.sqrt(i * i + j * j) * .7 - (taken.some(t => dist(t[0], t[1], x, z) < 1.35) ? 6 : 0); if (s > bs) { bs = s; bx = x; bz = z; } } const q = cellIdx(bx, bz), hs = this.map.cellObj[q]; if (hs && G.kind[q] !== 2) for (const o of hs) if (o.alive) { const s = Math.sin(f), c = Math.cos(f), d = (bx - o.x) * s + (bz - o.z) * c; const push = (o.k === 'hedge' ? -1.15 : -.75) - d; bx += s * push; bz += c * push; break; } taken.push([bx, bz]); }
      m.tx = bx; m.tz = bz;
    }
  }
  squad(u) {
    const d = u.d, G = this.map.grid, n = this.menAlive(u); if (!n) return this.kill(u);
    u.sup = Math.max(0, u.sup - DT * (u.garr ? 10 : u.fall ? 14 : 6.5)); const pinned = u.sup > 85 && !u.fall, supp = u.sup > 50 && !u.fall; u.pinned = pinned;
    if (u.garr) { u.x = u.garr.x; u.z = u.garr.z; for (const m of u.men) { m.px = m.x; m.pz = m.z; m.phd = m.hd; } this.fight(u); this.shellOrder(u); this.heal(u); return; }
    if (u.order?.k === 'attack' || u.force) this.chase(u); this.shellOrder(u);
    let moved = false; const fighting = u.order?.k === 'amove' && u.tgt && this.t - u.lastEngage < 1.2;
    if (u.moving && !u.want && !pinned && !fighting) {
      const w = this.follow(u); if (!w) { const o = u.order; if (o?.k === 'garrison' && !o.b.occ && o.b.state < 2 && dist(u.x, u.z, o.x, o.z) < 6) { u.garr = o.b; o.b.occ = u; u.order = null; u.moving = false; u.path = null; for (const m of u.men) m.in = true; this.ev('garrison', { u, b: u.garr }); return; } if (o) u.faceHd = o.face ?? u.hd; this.next(u); }
      else { const c = this.costGrid(u)[cellIdx(u.x, u.z)] || 1.5, wet = G.water[cellIdx(u.x, u.z)] && !onBridge(u.x, u.z); const sp = d.spd * (u.fall ? 1.35 : supp ? .55 : 1) / Math.max(.85, Math.min(2.2, c)) * (wet ? .6 : 1); u.hd = turnTo(u.hd, Math.atan2(w[0] - u.x, w[1] - u.z), DT * 4); const a = Math.atan2(w[0] - u.x, w[1] - u.z); u.x += Math.sin(a) * sp * DT; u.z += Math.cos(a) * sp * DT; moved = true; u.spd = sp; }
    } else if (fighting && !u.dug) { u.dug = true; u.faceHd = Math.atan2(u.tgt.x - u.x, u.tgt.z - u.z); this.settle(u); }
    if (moved) { u.dug = false; u.still = 0; } else { u.still += DT; u.spd = 0; }
    if (d.cls === 'team') { const su = WEAPONS[d.men[0]].setup; u.setup = moved ? 0 : Math.min(1, u.setup + DT / su); }
    const crew = d.cls === 'team'; let k = 0;
    for (const m of u.men) {
      m.px = m.x; m.pz = m.z; m.phd = m.hd; if (!m.alive) continue; if (crew) m.slot = k++;
      if (moved) { const [ox, oz] = this.off(crew ? CREW[u.crewK][Math.min(m.slot, 3)] : FORM[m.i], u.hd); m.tx = u.x + ox; m.tz = u.z + oz; }
      const dx = m.tx - m.x, dz = m.tz - m.z, r = Math.sqrt(dx * dx + dz * dz); let sp = 0;
      if (r > .16 && !(pinned)) { sp = Math.min(r / DT, d.spd * (u.fall ? 1.6 : supp ? .7 : 1.18) * (moved ? clamp(r / 1.2, .7, 1.25) : 1)); let ax = dx / r, az = dz / r; const nx = m.x + ax * sp * DT, nz = m.z + az * sp * DT, q = cellIdx(nx, nz); if (G.inf[q] || !G.inf[cellIdx(m.x, m.z)]) { m.x = nx; m.z = nz; } else if (G.inf[cellIdx(nx, m.z)]) m.x = nx; else if (G.inf[cellIdx(m.x, nz)]) m.z = nz; else if (r > 7) { m.x = lerp(m.x, m.tx, .04); m.z = lerp(m.z, m.tz, .04); } }
      m.mv = sp > .8; m.cover = this.coverAt(m.x, m.z); const face = m.mv ? Math.atan2(dx, dz) : u.tgt && this.t - u.lastEngage < 4 ? Math.atan2(u.tgt.x - m.x, u.tgt.z - m.z) : (crew ? u.arcHd : u.faceHd ?? u.hd);
      m.hd = turnTo(m.hd, face, DT * 7);
      m.st = m.mv ? (u.fall || !supp ? 'run' : 'crouch') : pinned ? 'prone' : crew && m.slot === 0 ? (d.icon === 'mg' ? 'gunner' : 'kneel') : crew ? 'kneel' : u.tgt || supp || m.cover > 1 || this.t - u.hitT < 10 ? (m.cover === 0 && (supp || m.i % 3 === 0) ? 'prone' : 'kneel') : 'idle';
    }
    if (!u.fall) this.fight(u); this.heal(u);
    if (u.fall && !u.moving && !u.want) u.fall = false;
  }
  coverAt(x, z) { const G = this.map.grid, q = cellIdx(x, z); return Math.max(G.cover[q], G.cover[q - 1] > 1 || G.cover[q + 1] > 1 || G.cover[q - GN] > 1 || G.cover[q + GN] > 1 ? 2 : 0); }
  heal(u) {
    if (this.t - u.hitT < 7 || this.tick % 60 !== u.id % 60) return; const n = u.men ? this.menAlive(u) : 0; if (u.decoy) return;
    const near = dist(u.x, u.z, this.map.base[u.team].x, this.map.base[u.team].z) < 48 || this.units.some(h => h.alive && h.team === u.team && h.d.aid && h !== u && !h.moving && dist(h.x, h.z, u.x, u.z) < 32) || this.obj.some(o => o.own === u.team && !o.contested && dist(o.x, o.z, u.x, u.z) < o.r); if (!near) return;
    const s = this.side[u.team]; if (u.men) { if (n < u.men.length && s.supply > 9) { const m = u.men.find(m => !m.alive), a = u.men.find(m => m.alive); s.supply -= 8; const j = u.men.indexOf(m), nm = { ...a, i: m.i, w: m.w, hp: 100, x: a.x + this.rnd(-1, 1), z: a.z + 1.2, alive: true, cd: 2, id2: (m.id2 || 0) + 1 }; nm.px = nm.x; nm.pz = nm.z; if (u.d.cls === 'team' && !u.men[0].alive) { nm.w = u.d.men[j]; } u.men[j] = nm; this.settle(u); this.ev('reinforce', { u, m: nm }); } else for (const m of u.men) if (m.alive) m.hp = Math.min(100, m.hp + 25); }
    else if (u.hp < u.maxhp && !u.moving) { u.hp = Math.min(u.maxhp, u.hp + u.maxhp * .05); if (u.track > 0) u.track = Math.max(0, u.track - 6); this.ev('repair', { u }); }
  }
  shellOrder(u) { // mortar told to hit a spot
    const o = u.order; if (o?.k !== 'shell') return; const w = WEAPONS[u.d.men?.[0]]; if (!w || w.kind !== 'lob') { u.order = null; return; } const d = dist(u.x, u.z, o.x, o.z); if (d > w.range || d < w.min) { this.next(u); return; }
    u.faceHd = u.arcHd = Math.atan2(o.x - u.x, o.z - u.z); const m = u.men.find(m => m.alive); if (!m || u.setup < 1) return; m.cd -= DT; if (m.cd <= 0) { m.cd = w.cd * .8; const a = this.rnd(TAU), q = Math.sqrt(this.rnd()) * w.spread * .8; this.ev('lobfire', { u, m }); u.lastShot = this.t; this.lob(u, u.team, m.x, m.z, o.x + Math.cos(a) * q, o.z + Math.sin(a) * q, { ...w, smoke: o.smoke, tof: 2.2 + d / 95 }); if (--o.n <= 0) this.next(u); }
  }
  chase(u) {
    const f = u.force; if (!f || !f.alive || !f.seen[u.team]) { u.force = null; if (u.order?.k === 'attack') this.next(u); return; }
    const rng_ = this.maxRange(u, f) * .88, d = dist(u.x, u.z, f.x, f.z); const ok = d < rng_ && this.los(u.x, u.z, 2, f.x, f.z, 1.6, u.garr);
    if (ok) { if (u.moving) { u.moving = false; u.path = null; u.faceHd = Math.atan2(f.x - u.x, f.z - u.z); this.settle(u); } } else if (!u.moving && !u.want && !u.garr) { const a = Math.atan2(u.x - f.x, u.z - f.z), k = Math.min(d * .75, rng_ * .8); const [x, z] = this.nearestOpen(f.x + Math.sin(a) * k, f.z + Math.cos(a) * k, u); u.order.x = x; u.order.z = z; this.pathQ.push(u); u.want = true; }
  }
  maxRange(u, f) { let r = 0; for (const w of u.men ? u.men.filter(m => m.alive).map(m => m.w) : u.d.w) { const W = WEAPONS[w]; if (f && !f.men && !(W.pen > 15)) continue; r = Math.max(r, W.range); } return r || 80; }

  // ---------------------------------------------------------------- shooting
  acquire(u) {
    let bi = null, bs = 0, bv = null, vs = 0; const eye = u.garr ? 5 : u.men ? 1.5 : 2.3, mr = this.maxRange(u), lob = u.men && WEAPONS[u.d.men[0]].kind === 'lob';
    for (const e of this.units) {
      if (!e.alive || e.team === u.team || !e.seen[u.team]) continue; const d = dist(u.x, u.z, e.x, e.z); if (d > (lob ? 235 : mr) + 3) continue;
      if (lob) { if (!e.men || d < 40 || e.moving) continue; const s = 2 - d / 235 + (e.d.cls === 'team' ? 1 : 0) + (e.garr ? .6 : 0); if (s > bs && !this.units.some(f => f.alive && f.team === u.team && dist(f.x, f.z, e.x, e.z) < 15)) { bs = s; bi = e; } continue; }
      if (!this.los(u.x, u.z, eye, e.x, e.z, e.garr ? 4.5 : e.men ? 1.1 : 2.2, u.garr || e.garr)) continue;
      let s = 1.6 - d / mr; if (e === u.force) s += 9;
      if (e.men) { s += e.d.cls === 'team' ? .5 : 0; s += e.d.icon === 'at' && !u.men ? .6 : 0; if (e.pinned) s -= .4; if (s > bs) { bs = s; bi = e; } } else { s += (1 - e.hp / e.maxhp) * .5; if (s > vs) { vs = s; bv = e; } }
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
      if (!m.alive) continue; m.cd -= DT; if (m.cd > 0) continue; const W = WEAPONS[m.w]; const at = W.pen > 90; let e = at ? u.tgtV || (this.r() < .02 && !team ? u.tgt : W.setup ? u.tgt : null) : u.tgt && u.tgt.men ? u.tgt : u.tgtV && (u.tgtV.d.light) ? u.tgtV : null; if (u.force && u.force.alive && (at || u.force.men)) e = u.force; if (!e) { m.cd = .3; continue; }
      if (team && m === main) { if (u.setup < 1) continue; if (W.arc) { const a = Math.atan2(e.x - u.x, e.z - u.z), df = Math.abs(angDiff(u.arcHd, a)); if (df > W.arc && !u.garr) { u.turnT = (u.turnT || 0) + DT; if (u.turnT > .8 && !u.pinned) { u.arcHd = u.faceHd = a; u.setup = .25; u.turnT = 0; this.settle(u); } continue; } u.aim = a; } }
      const o = u.garr ? this.window(u.garr, e, m.i) : m; const d = dist(o.x, o.z, e.x, e.z); if (d > W.range + (u.garr ? 10 : 0)) { m.cd = .4; continue; }
      if (m.mv && (W.kind !== 'bullet' || W.burst > 5)) continue; if (u.pinned && this.r() < .7) { m.cd = 1; continue; }
      m.cd = W.cd * this.rnd(.75, 1.3) * (u.sup > 50 ? 1.5 : 1); m.fireT = this.t; u.lastShot = this.t; u.lastEngage = this.t; if (!u.garr) m.hd = turnTo(m.hd, Math.atan2(e.x - m.x, e.z - m.z), 3);
      if (W.kind === 'lob') { const a = this.rnd(TAU), q = Math.sqrt(this.rnd()) * W.spread; this.ev('lobfire', { u, m }); this.lob(u, u.team, m.x, m.z, e.x + Math.cos(a) * q, e.z + Math.sin(a) * q, { ...W, tof: 2.2 + d / 95 }); u.faceHd = u.arcHd = Math.atan2(e.x - u.x, e.z - u.z); continue; }
      const sup = u.sup > 50 ? .55 : 1; if (W.kind === 'bullet') this.bullets(u, m, o, e, W, d, (m.mv ? .3 : 1) * sup); else this.shell(u, m, o, 1.45, e, W, d, sup);
      if (u.d.nade && !u.garr && d < 27 && this.t > u.nade && e.men) { u.nade = this.t + 16; m.st = 'throw'; m.throwT = this.t; this.lob(u, u.team, m.x, m.z, e.x + this.rnd(-3, 3), e.z + this.rnd(-3, 3), { he: 4, hedmg: 72, sup: 26, tof: 1.5, nade: 1 }); }
    }
  }
  window(b, e, i) { const a = Math.atan2(e.x - b.x, e.z - b.z), c = Math.cos(b.rot), s = Math.sin(b.rot), dx = e.x - b.x, dz = e.z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c; let px, pz; if (Math.abs(lz) / b.d > Math.abs(lx) / b.w) { pz = Math.sign(lz) * b.d / 2; px = ((i % 4) / 3 - .5) * b.w * .7; } else { px = Math.sign(lx) * b.w / 2; pz = ((i % 3) / 2 - .5) * b.d * .6; } return { x: b.x + px * c + pz * s, z: b.z - px * s + pz * c, h: b.h > 5 && i % 2 ? 4.4 : 1.7, a }; }
  bullets(u, m, o, e, W, d, k) {
    const sh = { t: 'shot', w: W, team: u.team, u, m, x: o.x, z: o.z, h: o.h || (m ? (m.st === 'prone' ? .35 : m.st === 'kneel' || m.st === 'gunner' ? .95 : 1.4) : u.d.light ? 2.1 : 1.9), hits: [] };
    if (e.men) {
      const al = e.men.filter(x => x.alive); if (!al.length) return; const tm = al[(this.r() * al.length) | 0]; const cov = e.garr ? .24 : [1, .68, .4][tm.cover]; const acc = W.acc * lerp(1, W.far, clamp(d / W.range)) * cov * k * (tm.st === 'prone' ? .55 : 1) * (e.moving ? .85 : 1) * (e.fall ? .55 : 1);
      sh.tx = e.garr ? this.window(e.garr, u, tm.i).x : tm.x; sh.tz = e.garr ? this.window(e.garr, u, tm.i).z : tm.z; sh.th = e.garr ? 2.5 : .9; let hit = 0; const p = Math.min(.95, acc); if (this.r() < p) hit = 1; if (W.burst > 4 && this.r() < p * .35) hit++;
      sh.hit = hit; e.sup = Math.min(110, e.sup + W.sup * (e.garr ? .35 : [1.25, .9, .55][tm.cover]) * (this.r() * .5 + .75)); e.hitT = this.t; e.lastHitBy = u;
      while (hit--) { const v = hit ? al[(this.r() * al.length) | 0] : tm; if (v.alive) this.hurt(e, v, W.dmg * this.rnd(.8, 1.4), u, o); }
    } else { sh.tx = e.x + this.rnd(-1, 1); sh.tz = e.z + this.rnd(-1, 1); sh.th = 1.4; sh.metal = 1; e.hitT = this.t; if (e.decoy) this.damage(e, 5, u); else if ((W.pen || 8) > e.d.arm[1] && this.r() < W.acc * k) this.damage(e, W.pen ? 5 : 3, u); }
    this.events.length < 4000 && this.events.push(sh);
  }
  hurt(e, m, dmg, by, from, blast) {
    m.hp -= dmg; if (m.hp > 0 || !m.alive) return; m.alive = false; const w = e.garr && this.window(e.garr, from || e, m.i); this.ev('casualty', { u: e, m, x: w ? w.x : m.x, z: w ? w.z : m.z, hd: m.hd, st: m.st, from: from ? { x: from.x, z: from.z } : null, blast: blast || 0, inside: !!e.garr });
    this.side[e.team].men++; this.lose(e.team, .4); e.sup = Math.min(110, e.sup + 8); if (by) { by.kills++; this.side[by.team].killed++; } if (!this.menAlive(e)) this.kill(e, by);
  }
  // hull-down: the ground hides the hull but not the turret
  hullDown(e, sx, sz) { const L = dist(sx, sz, e.x, e.z); if (L < 25) return false; const f = (h) => { const n = 14, ay = this.map.ground(sx, sz) + 2.1, by = this.map.ground(e.x, e.z) + h; for (let k = 1; k < n; k++) { const s = Math.min(26, L * .6) * k / n + 2.6, t = 1 - s / L, x = lerp(sx, e.x, t), z = lerp(sz, e.z, t), q = cellIdx(x, z), w = this.map.grid.kind[q] === 4 || this.map.grid.kind[q] === 6 ? this.map.grid.block[q] : 0; if (this.map.hAt(x, z) + w > lerp(ay, by, t)) return false; } return true; }; return !f(.85) && f(2.3); }
  shell(u, g, o, h, e, W, d, k) {
    const hd = Math.atan2(e.x - o.x, e.z - o.z), hull = !e.men && this.hullDown(e, o.x, o.z); let acc = W.acc * lerp(1, W.far, clamp(d / W.range)) * k * (e.spd > 3 ? .78 : 1) * (hull ? .55 : 1) * (e.d.low ? .9 : 1) * (e.d.light ? .85 : 1), hit = e.men ? false : this.r() < acc;
    let tx = e.x, tz = e.z; if (e.men) { const al = e.men.filter(m => m.alive), m = al[(this.r() * al.length) | 0] || e, s = W.he > 3 ? 2.6 : 3.2; tx = m.x + this.rnd(-s, s); tz = m.z + this.rnd(-s, s); if (e.garr) { const w = this.window(e.garr, u, m.i || 0); tx = w.x; tz = w.z; } } else if (!hit) { const s = this.rnd(3, 8) * (this.r() < .5 ? -1 : 1), l = this.rnd(-4, 12); tx += Math.cos(hd) * s + Math.sin(hd) * l; tz += -Math.sin(hd) * s + Math.cos(hd) * l; } else { const t = d / W.v; tx += Math.sin(e.hd) * e.spd * t * (e.reverse ? -1 : 1); tz += Math.cos(e.hd) * e.spd * t * (e.reverse ? -1 : 1); }
    const mz = u.men ? (W.rocket ? .5 : 1.6) : 4.2, x0 = o.x + Math.sin(hd) * mz, z0 = o.z + Math.cos(hd) * mz; const s = { k: 'shell', W, team: u.team, by: u, x0, z0, y0: this.map.ground(o.x, o.z) + (o.h || h), x1: tx, z1: tz, y1: this.map.ground(tx, tz) + (hit ? (hull ? 2.2 : 1.4) : e.garr ? 2.4 : .1), t0: this.t, tof: Math.max(.06, d / W.v), e: hit ? e : null, hull, sx: o.x, sz: o.z, d, bld: e.garr }; this.shells.push(s); u.lastShot = this.t; this.ev('gunfire', { u, m: g, W, s, hd });
  }
  lob(u, t, x0, z0, x1, z1, o) { const s = { k: 'lob', W: o, team: t, by: u, x0, z0, y0: this.map.ground(clamp(x0, -HALF, HALF), clamp(z0, -HALF, HALF)) + 1, x1, z1, y1: this.map.ground(x1, z1), t0: this.t, tof: o.tof, big: o.big, nade: o.nade }; this.shells.push(s); this.ev('lob', { s }); }
  updateShells() {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i]; if (this.t < s.t0 + s.tof) continue; this.shells.splice(i, 1);
      if (s.k === 'lob') { if (s.W.smoke) this.smoke(s.x1, s.z1, 10, 22); else this.boom(s.x1, s.z1, s.W.he, s.W.hedmg, s.W.sup, s.team, s.by, { big: s.big ? 1 : 0, nade: s.nade }); continue; }
      const e = s.e; if (e && e.alive) this.armour(s, e); else { this.boom(s.x1, s.z1, s.W.he, s.W.hedmg, 18, s.team, s.by, { small: s.W.he < 3, y: s.bld ? 2.4 : 0 }); }
    }
  }
  armour(s, e) {
    const W = s.W, a = Math.atan2(s.sx - e.x, s.sz - e.z), rel = Math.abs(angDiff(e.hd, a)), side = rel < .85 ? 0 : rel < 2.3 ? 1 : 2; let arm = e.d.arm[side]; if (s.hull) arm = e.d.arm[0] * 1.1; const pen = W.pen * (W.rocket ? 1 : lerp(1.08, .82, clamp(s.d / W.range))) * this.rnd(.86, 1.14), ang = side === 0 ? 1 / Math.max(.75, Math.cos(rel)) : 1; e.hitT = this.t; e.lastHitBy = s.by; if (e.decoy) return this.damage(e, 99, s.by);
    const ok = pen > arm * ang; this.ev('armourhit', { u: e, x: s.x1, z: s.z1, y: s.y1, ok, side, hd: Math.atan2(s.x1 - s.x0, s.z1 - s.z0), W });
    if (ok) { const over = clamp(pen / (arm * ang), 1, 1.7); this.damage(e, W.dmg * this.rnd(.85, 1.2) * (.8 + .22 * over) * (side ? 1.12 : 1), s.by); if (e.alive && side && this.r() < .3) { e.track = 14; this.ev('tracked', { u: e }); } if (e.alive && e.hp < e.maxhp * .3 && this.r() < .35) e.fire = 6; } else this.damage(e, 2.5, s.by);
  }
  damage(e, n, by) { if (!e.alive) return; if (e.decoy && by) { e.hp = 0; } else e.hp -= n; if (e.hp <= 0) this.kill(e, by); }
  kill(u, by) {
    if (!u.alive) return; u.alive = false; u.died = this.t; const s = this.side[u.team]; if (u.garr) { u.garr.occ = null; } if (u.decoy) { this.ev('decoydown', { u }); return; }
    s.cap -= u.d.cap; s.lost++; if (!u.men) { s.veh++; this.lose(u.team, u.d.cap * 1.7); if (by) { by.kills++; this.side[by.team].killed++; } this.ev('wreck', { u, by }); const q = cellIdx(u.x, u.z), G = this.map.grid; if (G.inf[q]) { G.cover[q] = 2; G.block[q] = Math.max(G.block[q], 1.6); G.inf[q] = Math.max(G.inf[q], 1.8); if (!onBridge(u.x, u.z)) G.light[q] = G.lightW[q] = 0; G.tank[q] = G.tankW[q] = Math.max(6, G.tankW[q]); } this.boomFx(u); }
    else { this.lose(u.team, 1.5); this.ev('squadlost', { u, by }); }
  }
  boomFx(u) { for (const e of this.units) if (e.alive && e.men && dist(e.x, e.z, u.x, u.z) < 14) for (const m of e.men) if (m.alive && dist(m.x, m.z, u.x, u.z) < 6 && this.r() < .4) this.hurt(e, m, 90, null, u, 1); }
  boom(x, z, r, dmg, sup, team, by, o = {}) {
    const G = this.map.grid, wet = G.water[cellIdx(x, z)] && !onBridge(x, z); this.ev('boom', { x, z, r, wet, y: o.y || 0, ...o });
    for (const u of this.units) {
      if (!u.alive) continue; const D = dist(u.x, u.z, x, z); if (D > r * 2.4 + 12) continue;
      if (u.garr) { if (D < r + 6) { u.sup = Math.min(110, u.sup + sup * .5); u.hitT = this.t; for (const m of u.men) if (m.alive && this.r() < .06 * r * dmg / 100) this.hurt(u, m, dmg, by, { x, z }, 1); } continue; }
      if (u.men) { let near = false; for (const m of u.men) { if (!m.alive) continue; const d = dist(m.x, m.z, x, z); if (d < r * 2.2) near = true; if (d < r) { const p = Math.pow(1 - d / r, .8) * dmg * [1.25, 1.1, .72][m.cover] * (m.st === 'prone' ? .6 : 1); this.hurt(u, m, p * this.rnd(.6, 1.35), by && by.team !== u.team ? by : null, { x, z }, 1 - d / r); } if (!u.alive) break; } if (near) { u.sup = Math.min(110, u.sup + sup * (u.team === team ? .5 : 1)); u.hitT = this.t; } }
      else if (D < r + 1.5) { const k = 1 - D / (r + 1.5), a = u.d.arm[2]; u.hitT = this.t; if (u.decoy) this.damage(u, 99, by); else this.damage(u, dmg * k * (u.d.light ? .7 : a > 60 ? .28 : .4), by); if (u.alive && k > .5 && this.r() < .3) u.track = 10; }
    }
    if (r >= 3 && !wet && !onBridge(x, z) && !o.y) this.crater(x, z, r);
    for (const b of this.map.buildings) if (b.state < 2) { const D = dist(b.x, b.z, x, z) - Math.min(b.w, b.d) / 2; if (D < r * .9) { b.hp -= dmg * clamp(1 - D / (r * .9)) * (r > 7 ? 1.6 : r > 3 ? .8 : .4); const ns = b.hp <= 0 ? 2 : b.hp < b.maxhp * .5 ? 1 : 0; if (ns > b.state) { b.state = ns; this.ver++; this.ev('building', { b }); if (ns === 2) { if (b.occ) { const u = b.occ; for (const m of u.men) if (m.alive && this.r() < .55) this.hurt(u, m, 200, by, { x, z }, .6); if (u.alive) { stampBuilding(this.map, b, 1); this.leave(u); this.settle(u); } } stampBuilding(this.map, b, 1); dilate(this.map); } } } }
    const c = Math.ceil(r / GC); if (r > 2.2) for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) { const L = this.map.cellObj[cellIdx(x + i * GC, z + j * GC)]; if (L) for (const q of L) if (q.alive && dist(q.x, q.z, x, z) < r * (q.k === 'tree' ? .42 : q.k === 'hedge' ? .5 : .6) && this.r() < .85) this.flatten(q, Math.atan2(q.x - x, q.z - z), 'blast'); }
  }
  flatten(o, dir, how) { // hedge, wall, tree or sandbags destroyed: open the cell
    o.alive = 0; this.ver++; this.ev('flatten', { o, dir, how }); const G = this.map.grid, q = o.cell; if ((this.map.cellObj[q] || []).some(p => p.alive) || G.kind[q] === 2 && o.k === 'tree' && this.map.inCopse(o.x, o.z)) return; G.kind[q] = 0; G.block[q] = 0; G.cover[q] = 1; G.inf[q] = 1.1; G.tank[q] = G.tankW[q] = 1.2; G.light[q] = G.lightW[q] = 1.6;
  }
  crater(x, z, r) {
    const R = r * .62, D = r * .15, H = this.map.H, gx = (x + HALF) / HC, gz = (z + HALF) / HC, k = Math.ceil(R * 1.7 / HC) + 1, i0 = Math.max(1, Math.floor(gx - k)), i1 = Math.min(HS - 1, Math.ceil(gx + k)), j0 = Math.max(1, Math.floor(gz - k)), j1 = Math.min(HS - 1, Math.ceil(gz + k));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = dist(i, j, gx, gz) * HC / R; if (d < 1.7) H[j * HV + i] += d < 1 ? -D * (1 - d * d) * 1.05 : D * .32 * Math.sin((d - 1) / .7 * Math.PI); }
    const G = this.map.grid, c = Math.ceil(R / GC); for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) { const cx = x + i * GC, cz = z + j * GC; if (dist(cellPos(cellOf(cx)), cellPos(cellOf(cz)), x, z) < R + 1) { const q = cellIdx(cx, cz); G.gh[q] = this.map.ground(cellPos(cellOf(cx)), cellPos(cellOf(cz))); if (G.kind[q] === 5) G.kind[q] = 0; if (r > 4) G.cover[q] = Math.max(G.cover[q], 2); } }
    this.ev('crater', { x, z, r: R, i0, i1, j0, j1 });
  }

  // ---------------------------------------------------------------- vehicles
  vehicle(u) {
    const d = u.d, G = this.map.grid; u.track = Math.max(0, u.track - DT); if (u.fire > 0) { u.fire -= DT; this.damage(u, 1.6 * DT, null); if (!u.alive) return; }
    if (u.order?.k === 'attack' || u.force) this.chase(u); if (u.order?.k === 'shell') u.order = null;
    const engaged = (u.tgtV || u.tgt) && this.t - (u.lastEngage || -9) < 2.5, wait = u.order?.k === 'amove' && engaged && !u.decoy; let want = 0, tx, tz;
    if (u.moving && !u.want && u.track <= 0 && !wait) {
      const w = this.follow(u); if (!w) { const o = u.order; if (o?.face !== undefined) u.faceHd = o.face; else u.faceHd = null; this.next(u); }
      else {
        tx = w[0]; tz = w[1]; let a = Math.atan2(tx - u.x, tz - u.z); const rev = u.reverse || (u.order.k === 'move' && u.pi >= u.path.length - 1 && dist(u.x, u.z, tx, tz) < 20 && Math.abs(angDiff(u.hd, a)) > 2.2 && !d.light); u.rev = rev; const df = angDiff(u.hd, rev ? a + Math.PI : a);
        const q = cellIdx(u.x, u.z), c = this.costGrid(u)[q] || 2, wet = G.water[q] && !onBridge(u.x, u.z), slope = (this.map.ground(u.x + Math.sin(u.hd) * 3, u.z + Math.cos(u.hd) * 3) - this.map.ground(u.x, u.z)) / 3 * (rev ? -1 : 1); u.hd = turnTo(u.hd, rev ? a + Math.PI : a, d.turn * DT * (d.light ? clamp(Math.abs(u.spd) / 3, .35, 1) : 1));
        const k = d.light ? clamp(1.25 - Math.abs(df) * .8, .25, 1) : Math.abs(df) > .9 ? 0 : 1 - Math.abs(df) * .7; want = d.spd * (rev ? .5 : 1) * k / clamp(c, .85, 2.4) * (wet ? .5 : 1) * clamp(1 - slope * 1.4, .4, 1.15); { const wd = dist(u.x, u.z, tx, tz), nw = u.path[u.pi + 1]; if (!nw) want = Math.min(want, 1.2 + wd * .7); else { const bend = Math.abs(angDiff(Math.atan2(tx - u.x, tz - u.z), Math.atan2(nw[0] - tx, nw[1] - tz))); want = Math.min(want, 2.2 + wd * .55 + d.spd * Math.max(0, 1 - bend * 1.1)); } }
        // yield to a friend directly ahead
        const fx = u.x + Math.sin(a) * 6.5, fz = u.z + Math.cos(a) * 6.5; for (const o of this.units) if (o !== u && o.alive && !o.men && o.team === u.team && dist(o.x, o.z, fx, fz) < 4.2) { if (!o.moving && !o.want) { this.nudge(o, Math.cos(a) * .12, -Math.sin(a) * .12); want *= .5; } else if (o.id < u.id) want *= .35; }
      }
    } else if (u.faceHd != null && !engaged && u.track <= 0) { u.hd = turnTo(u.hd, u.faceHd, d.turn * DT); }
    u.spd += clamp(want - u.spd, -7 * DT, (d.light ? 5 : 3) * DT); const sp = u.spd;
    if (sp > .05) {
      const s = u.rev && u.moving ? -1 : 1, nx = u.x + Math.sin(u.hd) * sp * DT * s, nz = u.z + Math.cos(u.hd) * sp * DT * s, q = cellIdx(nx, nz), C = d.light ? G.light : G.tank;
      if (C[q]) { u.x = nx; u.z = nz; u.stuck = Math.max(0, u.stuck - DT); } else if (tx !== undefined) { const a = Math.atan2(tx - u.x, tz - u.z), mx = u.x + Math.sin(a) * 1.5 * DT, mz = u.z + Math.cos(a) * 1.5 * DT; if (C[cellIdx(mx, mz)] || !C[cellIdx(u.x, u.z)]) { u.x = mx; u.z = mz; } u.spd *= .8; u.stuck += DT; if (u.stuck > .9) { const w = this.map.grid.water[cellIdx(u.x + Math.sin(a) * 2, u.z + Math.cos(a) * 2)] || this.map.grid.kind[cellIdx(u.x + Math.sin(a) * 2, u.z + Math.cos(a) * 2)] === 3; if (!w) { u.x += Math.sin(a) * 2.4 * DT; u.z += Math.cos(a) * 2.4 * DT; u.hd = turnTo(u.hd, a, d.turn * DT); } else if (u.stuck > 2 && !u.want) { u.stuck = 0; this.pathQ.push(u); u.want = true; } } }
      if (!d.light && this.tick % 2 === 0) for (const k of [1.2, 3]) { const c = cellIdx(u.x + Math.sin(u.hd) * k * s, u.z + Math.cos(u.hd) * k * s); for (const o of [c, c + 1, c - 1, c + GN, c - GN]) { const L = this.map.cellObj[o]; if (L) for (const p of L) if (p.alive && dist(p.x, p.z, u.x + Math.sin(u.hd) * 1.8 * s, u.z + Math.cos(u.hd) * 1.8 * s) < 2.7) { this.flatten(p, u.hd + (s < 0 ? Math.PI : 0), 'crush'); u.spd *= p.k === 'hedge' ? .82 : p.k === 'tree' ? .6 : .85; } } }
      u.still = 0;
    } else u.still += DT;
    if (u.moving && !wait && u.track <= 0 && !u.want) { if (dist(u.x, u.z, u.lx ?? 1e9, u.lz ?? 1e9) < 1.2) { u.lt = (u.lt || 0) + DT; if (u.lt > 3.5) { u.lt = 0; if (++u.stuck > 4) this.next(u); else { this.pathQ.push(u); u.want = true; } } } else { u.lx = u.x; u.lz = u.z; u.lt = 0; } }
    // gunnery
    u.scan -= DT; if (u.scan <= 0) { u.scan = .45; this.acquire(u); if (u.tgtV || (u.lastHitBy && this.t - u.hitT < 8 && !u.lastHitBy.men)) { const e = u.tgtV || u.lastHitBy; u.hull = this.hullDown(u, e.x, e.z); } else u.hull = false; }
    for (const k of ['tgt', 'tgtV']) if (u[k] && (!u[k].alive || !u[k].seen[u.team])) u[k] = null;
    this.heal(u); if (u.decoy) { if (this.tick % 10 === 0) for (const e of this.units) if (e.alive && e.team !== u.team && dist(e.x, e.z, u.x, u.z) < 36) { this.damage(u, 99, e); break; } u.th = turnTo(u.th, u.hd, .5 * DT); return; }
    let e = u.tgtV || u.tgt; const mainAT = WEAPONS[d.w[0]].kind === 'shell'; if (!mainAT) e = u.tgt && u.tgt.men ? u.tgt : u.tgtV && u.tgtV.d.light ? u.tgtV : null; if (u.force?.alive && u.force.seen[u.team]) e = u.force;
    const hold = u.hold && !u.force && (this.t - u.hitT > 3 || u.hitT < 0) && this.nearestEnemyDist(u) > 50; if (!e || hold) { u.th = turnTo(u.th, u.hd, (d.turret || 1) * .6 * DT); return; }
    const a = Math.atan2(e.x - u.x, e.z - u.z); if (d.turret) u.th = turnTo(u.th, a, d.turret * DT); else { const df = angDiff(u.hd, a); u.th = u.hd + clamp(df, -d.arc, d.arc); if (Math.abs(df) > d.arc * .7 && !u.moving && u.track <= 0) u.hd = turnTo(u.hd, a, d.turn * .8 * DT); }
    const dd = dist(u.x, u.z, e.x, e.z);
    u.guns.forEach((g, i) => {
      g.cd -= DT; if (g.cd > 0) return; const W = WEAPONS[g.w]; if (W.kind === 'bullet') { const f = u.tgt && u.tgt.men ? u.tgt : e.d.light ? e : null; if (!f || dist(u.x, u.z, f.x, f.z) > W.range || Math.abs(angDiff(u.th, Math.atan2(f.x - u.x, f.z - u.z))) > .5) return; g.cd = W.cd * this.rnd(.8, 1.25); u.lastShot = u.lastEngage = this.t; this.bullets(u, null, u, f, W, dist(u.x, u.z, f.x, f.z), u.spd > 2 ? .5 : 1); return; }
      if (dd > W.range || Math.abs(angDiff(u.th, a)) > .035) return; if (u.spd > 5) return; g.cd = W.cd * this.rnd(.92, 1.12); u.lastEngage = this.t; g.fireT = this.t; this.shell(u, null, u, d.low ? 1.6 : 2.2, e, W, dd, u.spd > 1 ? .4 : 1);
    });
  }
}
