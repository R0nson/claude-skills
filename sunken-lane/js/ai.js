// The enemy commander. Plays by the same rules and the same line of sight as the player.
import { dist, sin, cos, atan2 } from './util.js';
import { UNITS, WEAPONS, BUILDS, TECH } from './data.js';

export class Commander {
  constructor(sim, team, level) { this.s = sim; this.t = team; this.level = level; this.jobs = new Map(); this.nextBuy = 0; this.nextOp = 40; this.nextWork = 3; this.forts = new Map(); this.by = {}; for (const id of sim.roster[team]) this.by[UNITS[id].icon] = id; this.D = sim.map.def; this.k = sim.scale; }
  mine() { return this.s.units.filter(u => u.alive && u.team === this.t && !u.decoy && !u.d.bld); }
  seen() { return this.s.units.filter(u => u.alive && u.team !== this.t && u.seen[this.t]); }
  think() {
    const s = this.s, all = this.mine(), foe = this.seen(), b = s.map.base[this.t], sd = s.side[this.t], me = all.filter(u => !u.d.ship && u.d.icon !== 'eng'), eng = all.filter(u => u.d.icon === 'eng'), fleet = all.filter(u => u.d.ship), landFoe = foe.filter(u => !u.d.ship);
    this.shop(all, foe, sd); this.ops(foe, all, sd); this.research(sd);
    // how badly do we want each point?
    const pts = s.obj.map(o => { const mineHere = (o.sea ? fleet : me), foes = o.sea ? foe : landFoe, def = mineHere.filter(u => dist(u.x, u.z, o.x, o.z) < o.r + 14), en = foes.filter(u => dist(u.x, u.z, o.x, o.z) < o.r + 30), threat = en.reduce((a, u) => a + u.d.cap, 0) / this.k, have = def.reduce((a, u) => a + u.d.cap * s.strength(u), 0) / this.k; let w = o.own === this.t ? (threat ? 3.2 + threat * .3 - have * .35 : 1.1 - have * .4) : 3.4 - have * .22 + (o.own < 0 ? .6 : 0) - threat * .12 * (this.level < 2 ? 1 : .7); if (o.id === 0) w += .7; w -= dist(o.x, o.z, b.x, b.z) / 420; return { o, w, threat, have, en }; });
    // holding most of the ground: go for the enemy base
    const held = s.obj.filter(o => o.own === this.t).length, home = s.units.find(u => u.alive && u.d.bld && u.team !== this.t && u.d.lose > 30 && !u.afloat); if (home && held > s.obj.length / 2 && me.length > 6 * this.k) pts.push({ o: { id: -1, x: home.x, z: home.z, r: 42, own: 1 - this.t }, w: 1.1 + (held === s.obj.length ? 1.8 : 0) + this.level * .25, threat: 3, have: 0, en: landFoe.filter(u => dist(u.x, u.z, home.x, home.z) < 80) });
    // someone is in our base
    const mb = s.units.filter(u => u.alive && u.d.bld && u.team === this.t && !u.afloat && u.d.group === 'base'); for (const u of mb) { const en = landFoe.filter(e => !e.d.bld && dist(e.x, e.z, u.x, u.z) < 55); if (en.length) { pts.push({ o: { id: -2, x: u.x, z: u.z + (this.t ? 14 : -14), r: 34, own: this.t }, w: 3 + en.length * .3 / this.k, threat: en.length / this.k, have: 0, en }); break; } }
    this.navy(fleet, foe, pts); this.works(eng, foe, sd, pts);
    for (const u of me) {
      const j = this.jobs.get(u.id) || {}; const str = s.strength(u); this.jobs.set(u.id, j);
      if (u.fall) continue; if (j.rest) { if (str > .85 || s.t > j.rest) j.rest = 0; else continue; }
      if (u.boat && u.order && s.t - (j.since || 0) < 70) continue;
      if (!u.boat && (u.men ? (str < .4 && s.t - u.hitT < 6 && u.sup > 30) : (str < .34 && s.t - u.hitT < 9))) { if (u.men || s.r() < .5) { s.order([u], { k: 'retreat' }); j.o = null; j.rest = s.t + 70; continue; } }
      if (!u.men && !u.boat && u.tgtV && str < .6 && s.t - u.hitT < 2 && s.r() < .12) { const a = atan2(u.x - u.tgtV.x, u.z - u.tgtV.z); s.order([u], { k: 'reverse', x: u.x + sin(a) * 26, z: u.z + cos(a) * 26 }); j.until = s.t + 7; continue; }
      if (s.t < (j.until || 0)) continue; const engaged = s.t - (u.lastEngage ?? -99) < 5; const at = j.o && dist(u.x, u.z, j.o.x, j.o.z) < j.o.r;
      if (u.garr && !j.o && !engaged && s.t < 60) continue;
      if (u.order && !engaged && s.t - (j.since || 0) < 45) continue; if (engaged && (at || u.d.cls === 'team') && s.t - (j.since || 0) < 40) continue;
      // tank hunters and guns go where the armour is
      const support = u.d.icon === 'mor' || u.d.icon === 'gun' || u.d.aid; let best = null, bw = -9;
      for (const p of pts) { if (p.o.sea) continue; let w = p.w - dist(u.x, u.z, p.o.x, p.o.z) / (support ? 150 : 210) + (j.o === p.o ? .7 : 0) + s.r() * .5; if ((u.d.icon === 'at' || u.d.icon === 'gun' || u.d.icon === 'td') && p.en.some(e => !e.men)) w += 1.4; if (support && p.o.own !== this.t) w -= 1.1; if (u.d.icon === 'rec') w += p.o.own < 0 ? 1.5 : 0; if (w > bw) { bw = w; best = p; } }
      if (!best) continue; const o = best.o; best.w -= u.d.cap * .22 / this.k; if (j.o === o && at && s.t - (j.since || 0) < 60) continue; j.o = o; j.since = s.t;
      const f = this.t ? -1 : 1; const wide = s.room; let x = o.x + (s.r() - .5) * o.r * 1.1 * wide, z = o.z + (s.r() - .5) * o.r * 1.1 * Math.min(wide, 1.7); // keep support weapons on our side of the point
      if (support) { z = o.z + f * (u.d.icon === 'mor' ? 75 : u.d.aid ? 42 : 30) + (s.r() - .5) * 16 * wide; x = o.x + (s.r() - .5) * 46 * wide; } else if (u.d.icon === 'mg') z = o.z + f * (8 + s.r() * 14); else if (!u.men && best.threat) z += f * 24; else if (u.d.icon === 'rec') z = o.z + f * 10;
      if (s.map.grid.boat?.[this.cell(x, z)]) { x = o.x + (s.r() - .5) * o.r * .8; z = o.z + (s.r() - .5) * o.r * .8; } // not out in the water
      if (u.d.cls !== 'veh' && !u.d.gun && u.d.icon !== 'mor' && o.own === this.t && s.r() < .35) { const h = s.map.buildings.find(b => !b.occ && b.state < 1 && (!b.st || b.own === this.t && BUILDS[b.type].hold && b.unit.prog >= 1) && dist(b.x, b.z, o.x, o.z) < o.r + 12); if (h) { s.order([u], { k: 'garrison', b: h }); continue; } }
      if (this.level > 0 && !u.men && s.r() < .4) x += (s.r() < .5 ? -1 : 1) * 30; // flank a little
      const toFoe = best.en[0] ? atan2(best.en[0].x - x, best.en[0].z - z) : (this.t ? 0 : Math.PI); s.order([u], { k: 'amove', x, z, hd: toFoe });
    }
  }
  cell(x, z) { return Math.min(255, Math.max(0, ((z + 320) / 2.5) | 0)) * 256 + Math.min(255, Math.max(0, ((x + 320) / 2.5) | 0)); }
  navy(fleet, foe, pts) {
    const s = this.s, ships = foe.filter(e => e.d.ship), afloat = foe.filter(e => e.boat), port = s.map.port[this.t]; if (!fleet.length) return;
    for (const u of fleet) {
      const j = this.jobs.get(u.id) || {}; this.jobs.set(u.id, j); const str = u.hp / u.maxhp; if (j.rest) { if (str > .8 || s.t > j.rest) j.rest = 0; else continue; }
      if (str < .32 && s.t - u.hitT < 8 && port && this.level > 0) { s.order([u], { k: 'retreat' }); j.rest = s.t + 80; continue; }
      if (s.t < (j.until || 0)) continue; const near = (l, m) => { let b = null, bd = m; for (const e of l) { const d = dist(e.x, e.z, u.x, u.z) - (e.d.ship && !e.d.light && u.d.icon === 'tb' ? 60 : 0); if (d < bd) { bd = d; b = e; } } return b; };
      if (u.d.icon === 'tb') { // torpedo runs on big ships, guns on landing craft
        const big = u.guns[0].cd < 6 && near(ships.filter(e => !e.d.light), 280), e = big || near(afloat, 220) || near(ships.filter(e => e.d.light), 170);
        if (e) { s.order([u], { k: 'attack', u: e }); j.until = s.t + (big ? 12 : 7); continue; }
        if (u.guns[0].cd > 8 && ships.length && u.order?.k !== 'move') { const e2 = near(ships, 150); if (e2) { const a = atan2(u.x - e2.x, u.z - e2.z); s.order([u], { k: 'move', x: u.x + sin(a) * 90, z: u.z + cos(a) * 90 }); j.until = s.t + 7; continue; } }
      } else {
        const e = near(ships, 330) || near(afloat, 260); // keep moving on an arc so that all turrets bear and torpedoes miss
        if (e) { const r = WEAPONS[u.d.w[0]].range * (u.d.icon === 'ca' ? .72 : .66), a = atan2(u.x - e.x, u.z - e.z) + (j.dir ||= s.r() < .5 ? 1 : -1) * (.45 + s.r() * .3); if (s.r() < .2) j.dir = -j.dir; s.order([u], { k: 'amove', x: e.x + sin(a) * r, z: e.z + cos(a) * r }); j.until = s.t + 9 + s.r() * 5; j.o = null; continue; }
      }
      if (u.order && s.t - (j.since || 0) < 50) continue; let best = null, bw = -9;
      for (const p of pts) { let w = (p.o.sea ? p.w : (p.o.own === this.t ? .4 : 1.4) + p.threat * .25) - dist(u.x, u.z, p.o.x, p.o.z) / 260 + (j.o === p.o ? .5 : 0) + s.r() * .6; if (w > bw) { bw = w; best = p; } }
      if (!best) continue; const o = best.o; best.w -= u.d.cap * .28 / this.k; if (o.sea && j.o === o && dist(u.x, u.z, o.x, o.z) < o.r && s.t - (j.since || 0) < 60) continue; j.o = o; j.since = s.t; j.until = s.t + 6;
      if (o.sea) { s.order([u], { k: 'amove', x: o.x + (s.r() - .5) * o.r, z: o.z + (s.r() - .5) * o.r }); continue; }
      const a = atan2(u.x - o.x, u.z - o.z) + (s.r() - .5) * .8, r = u.d.icon === 'tb' ? 60 : u.d.icon === 'ca' ? 170 : 125; s.order([u], { k: 'amove', x: o.x + sin(a) * r, z: o.z + cos(a) * r });
    }
  }
  shop(me, foe, sd) {
    const s = this.s, D = this.D; if (s.t < this.nextBuy) return; this.nextBuy = s.t + [7, 4, 2.5][this.level] + s.r() * 3; const lines = s.units.flatMap(u => u.alive && u.d.bld && u.team === this.t ? u.line : []), N = {}, K = this.k, n = k => (N[k] || 0) / K; for (const u of me) N[u.d.icon] = (N[u.d.icon] || 0) + 1; for (const q of lines) if (q.id) { const i = UNITS[q.id].icon; N[i] = (N[i] || 0) + 1; } let queued = lines.length;
    for (const u of foe) if (!u.men && !u.d.light && !u.d.ship && !u.d.bld) this.armor = s.t; const tanks = Math.max(foe.filter(u => !u.men && !u.d.light && !u.d.ship && !u.d.bld).length / K, s.t - (this.armor ?? -999) < 90 ? 1 : 0);
    for (let round = Math.ceil(K); round > 0; round--) { const W = [];
    const add = (k, w) => { if (this.by[k]) W.push([this.by[k], w + s.r() * .8]); };
    if (!D.ships) { add('eng', s.t > 20 && (N.eng || 0) < (s.t > 100 ? 2 : 1) * Math.min(3, Math.ceil(Math.sqrt(K))) ? 2.9 : -1); add('inf', 3.2 - n('inf') * .55); add('mg', 1.6 - n('mg') * .8); add('mor', s.t > 70 ? 1.3 - n('mor') : 0); add('rec', s.t < 60 ? 1.1 - n('rec') * 2 : .2 - n('rec')); add('apc', 1.2 - n('apc') * 1.1); add('at', .5 + tanks * 1.1 - n('at') * .8); add('gun', .7 + tanks * .9 - n('gun') * .9); add('tank', 3.6 - n('tank') * .6); add('td', 1.4 + tanks * .8 - n('td') * .8); add('hvy', 3.2 - n('hvy') * 1.3); }
    if (D.navy?.[this.t]) { const e = foe.filter(u => u.d.ship).length, isl = D.kind === 'islands' ? .6 : 0, sea = D.ships ? 1.4 : isl; if (e) this.fleetSeen = s.t; const hot = s.t - (this.fleetSeen ?? -999) < 120 ? .9 : 0; add('tb', 1.7 + sea + hot - n('tb') * (D.ships ? .55 : 1)); add('dd', 2.3 + sea + hot - n('dd') * (D.ships ? .7 : 1.3)); add('ca', (s.t > 200 ? 2.2 : 0) + sea + hot - n('ca') * (D.ships ? 1 : 1.9)); }
    W.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    let got = 0; for (const [id, w] of W.slice(0, 4)) { if (w <= .3 || queued > 5 * K) continue; const d = UNITS[id], why = s.canBuy(this.t, id); if (why === 'needs' || why === 'tech' || why === 'locked' || why === 'full') continue; if (this.save && sd.supply < d.cost + this.save && (N.inf || 0) > 1) continue; if (sd.supply < d.cost && w > 2.4 && s.t > 90) return; if (!s.canBuy(this.t, id)) { s.buy(this.t, id); N[d.icon] = (N[d.icon] || 0) + 1; queued++; got = 1; break; } } if (!got) return; }
  }
  research(sd) {
    const s = this.s, t = this.t; if (s.t < (this.nextLab || 60)) return; this.nextLab = s.t + [20, 11, 8][this.level]; if (!this.plan) { const D = this.D, g = D.ships ? [['cruisers', 0], ['torpedoes', 1], ['engines', 1], ['radar', 1], ['supply', 1]] : [['supply', 0], ['heavy', 0], ['shells', 1], ['cruisers', 1], ['training', 1], ['plate', 2], ['bombers', 2], ['rockets', 2], ['paras', 2], ['medicine', 2], ['torpedoes', 3], ['engines', 3], ['radar', 3], ['concrete', 3]]; this.plan = g.map(([k, w]) => [k, w + s.r() * 1.3]).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(q => q[0]); }
    if (!this.D.ships && s.t < 150 || s.units.some(u => u.alive && u.team === t && u.d.bld && u.line.some(q => q.tech))) return; const k = this.plan.find(k => ![ 'done', 'nosea', 'needs', 'busy' ].includes(s.canStudy(t, k))); if (!k) return; if (s.canStudy(t, k) === 'supply') { this.wish = sd.cap > 18 ? TECH[k].cost * .6 : 0; return; } this.wish = 0; s.study(t, k);
  }
  // what the engineers do: raise the base in a sensible order, repair, then dig in around the points we hold
  works(eng, foe, sd, pts) {
    const s = this.s, t = this.t; if (this.D.ships) { this.save = this.wish || 0; return; } if (s.t < this.nextWork) return; this.save = this.wish || 0; this.nextWork = s.t + [5, 3, 2][this.level]; const B = s.mineOf(t), up = k => B.filter(u => u.d.key === k).length, fleet = B.find(u => u.afloat), hq = B.find(u => u.d.key === 'hq');
    const idle = eng.filter(u => !u.fall && !u.boat && u.order?.k !== 'build' && s.t > (this.jobs.get(u.id)?.until || 0)); const beach = s.obj.find(o => o.own === t && !o.sea), at = hq || (fleet ? beach : s.map.base[t]);
    for (const u of eng) if (u.men && !u.fall && s.strength(u) < .5 && s.t - u.hitT < 5) { s.order([u], { k: 'retreat' }); this.jobs.set(u.id, { until: s.t + 30 }); }
    const half = B.find(u => u.prog < 1 && !eng.some(e => e.order?.site === u)); if (half && idle.length) { s.crew([idle.pop()], half); }
    const broke = B.find(u => u.prog >= 1 && !u.afloat && u.hp < u.maxhp * .7 && s.t - u.hitT > 8); if (broke && idle.length) s.crew([idle.pop()], broke);
    const near = eng.filter(e => e.boat); for (const u of near) if (!u.order && beach) s.order([u], { k: 'move', x: beach.x, z: beach.z + (t ? -12 : 12) });
    if (!at) return; const want = [], K = this.k; const mk = (k, n, when = 0) => { if (up(k) < n && s.t >= when) want.push(k); };
    if (fleet) { mk('barracks', 1, 200); mk('supply', 2, 120); mk('battery', 1, 300); } else { if (!hq) mk('hq', 1); mk('barracks', 1); mk('supply', 1); mk('depot', 1, 40); mk('supply', 2, 80); if (this.D.navy?.[t]) mk('yard', 1, this.D.kind === 'islands' ? 60 : 140); mk('factory', 1, 120); mk('lab', 1, 190); mk('supply', 3, 230); mk(s.r() < .5 ? 'battery' : 'air', 1, 290); mk('battery', 1, 360); mk('air', 1, 400); mk('barracks', 2, K > 1 ? 150 : 450); mk('supply', 4, 420); if (K > 2) { mk('depot', 2, 200); mk('factory', 2, 260); mk('barracks', 3, 320); mk('factory', 3, 420); mk('barracks', 4, 520); } }
    const tk = s.units.filter(u => u.alive && u.team === t && ['tank', 'td', 'hvy'].includes(u.d.icon) && !u.decoy).length + (B.find(u => u.d.key === 'factory')?.line.length || 0), dry = up('factory') && B.find(u => u.d.key === 'factory').prog >= 1 && tk < 2 + s.t / 240; if (dry) { this.save = 0; }
    const key = want.find(k => !(dry && ['battery', 'air', 'barracks', 'lab'].includes(k) && (k !== 'lab' || !tk)) && !(this.noSite?.[k] > s.t) && !(BUILDS[k].needs && !s.has(t, BUILDS[k].needs))); if (key) { const c = BUILDS[key].cost; if (sd.supply < c) { if (!dry) this.save = key === 'barracks' || sd.cap > 12 + s.t / 28 ? c : c * .35; if (idle.length || sd.supply < c * .5) return; } else { const e = idle.pop() || eng.find(u => u.order?.k === 'build' && !u.boat); if (e) { const p = s.findSite(t, key, at.x, at.z); if (p) s.place(t, [e], key, p[0], p[1], p[2]); else (this.noSite ||= {})[key] = s.t + 40; return; } } }
    // field works
    if (!idle.length || sd.supply < 90 || s.t < 75) return; const u = idle.pop(), f = t ? 1 : -1, o = pts.map(p => p.o).filter(o => o.id >= 0 && !o.sea && o.own === t && (this.forts.get(o.id) || 0) < 5).sort((a, b) => dist(a.x, a.z, u.x, u.z) - dist(b.x, b.z, u.x, u.z) || a.id - b.id)[0]; if (!o) return;
    const n = this.forts.get(o.id) || 0; this.forts.set(o.id, n + 1); const tank = s.t - (this.armor ?? -999) < 200, k = [tank ? 'nest' : 'pillbox', 'trench', 'wire', tank ? 'hogs' : 'bags', s.r() < .5 ? 'flak' : tank ? 'pillbox' : 'mines'][n], d = BUILDS[k];
    if (this.D.navy?.[1 - t] && n === 0 && s.r() < .5 && sd.supply > 230) { const p = s.findSite(t, 'coastal', o.x, o.z, 60); if (p) { s.place(t, [u], 'coastal', p[0], p[1], t ? 0 : Math.PI); return; } }
    if (d.line) { const w = k === 'trench' ? 15 : 20, x = o.x + (s.r() - .5) * 26, z = o.z + f * (k === 'trench' ? o.r * .6 : o.r + 12); s.place(t, [u], k, x - w / 2, z, 0, x + w / 2, z + (s.r() - .5) * 5); } else { const p = s.findSite(t, k, o.x, o.z + f * o.r * .5, 40); if (p) s.place(t, [u], k, p[0], p[1], p[2]); }
  }
  ops(foe, me, sd) {
    const s = this.s; if (s.t < this.nextOp) return; this.nextOp = s.t + [16, 9, 6][this.level]; let best = null, bn = 0;
    for (const u of foe) { if (u.moving || u.spd > 2 || u.afloat) continue; const n = foe.filter(v => dist(v.x, v.z, u.x, u.z) < 26).reduce((a, v) => a + (v.d.bld ? 2 : v.d.cap), 0); if (n > bn && !me.some(m => dist(m.x, m.z, u.x, u.z) < 38)) { bn = n; best = u; } }
    if (best && bn >= 6 && !s.canOp(this.t, 'bombers')) return s.op(this.t, 'bombers', best.x, best.z);
    if (best && best.men && bn >= 4 && !s.canOp(this.t, 'rockets')) return s.op(this.t, 'rockets', best.x, best.z);
    if (!s.canOp(this.t, 'paras') && sd.cap < 34) { const o = s.obj.find(o => o.own === 1 - this.t && !o.sea && !foe.some(u => dist(u.x, u.z, o.x, o.z) < 50)); if (o) return s.op(this.t, 'paras', o.x, o.z); }
    if (best && bn >= 4 && !s.canOp(this.t, 'strike') && s.r() < .6) return s.op(this.t, 'strike', best.x, best.z);
    if (best && bn >= 4 && !s.canOp(this.t, 'barrage')) return s.op(this.t, 'barrage', best.x, best.z);
    if (s.opKeys.includes('decoy') && s.t > 120 && s.r() < .1 && !s.canOp(this.t, 'decoy') && sd.supply > 220) { const o = s.obj.filter(o => o.own !== this.t)[0]; if (o) { const f = this.t ? -1 : 1; return s.op(this.t, 'decoy', o.x + 40, o.z + f * 70); } }
    if (!foe.length && s.r() < .25 && sd.supply > 160 && !s.canOp(this.t, 'recon')) { const o = s.obj.find(o => o.own === 1 - this.t); if (o) s.op(this.t, 'recon', o.x, o.z); }
    const hurt = me.find(u => u.men && !u.boat && u.sup > 70 && u.moving); if (hurt && s.r() < .3 && !s.canOp(this.t, 'smoke')) s.op(this.t, 'smoke', hurt.x, hurt.z + (this.t ? 16 : -16));
  }
}
