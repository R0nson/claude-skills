// The enemy commander. Plays by the same rules and the same line of sight as the player.
import { dist, clamp } from './util.js';
import { UNITS, WEAPONS } from './data.js';

export class Commander {
  constructor(sim, team, level) { this.s = sim; this.t = team; this.level = level; this.jobs = new Map(); this.nextBuy = 0; this.nextOp = 40; this.mood = 0; this.p = team ? 'ge_' : 'us_'; }
  mine() { return this.s.units.filter(u => u.alive && u.team === this.t && !u.decoy); }
  seen() { return this.s.units.filter(u => u.alive && u.team !== this.t && u.seen[this.t]); }
  think() {
    const s = this.s, me = this.mine(), foe = this.seen(), b = s.map.base[this.t], sd = s.side[this.t];
    this.shop(me, foe, sd); this.ops(foe, me, sd);
    // how badly do we want each point?
    const pts = s.obj.map(o => { const def = me.filter(u => dist(u.x, u.z, o.x, o.z) < o.r + 14), en = foe.filter(u => dist(u.x, u.z, o.x, o.z) < o.r + 30), threat = en.reduce((a, u) => a + u.d.cap, 0), have = def.reduce((a, u) => a + u.d.cap * s.strength(u), 0); let w = o.own === this.t ? (threat ? 3.2 + threat * .3 - have * .35 : 1.1 - have * .4) : 3.4 - have * .22 + (o.own < 0 ? .6 : 0) - threat * .12 * (this.level < 2 ? 1 : .7); if (o.id === 0) w += .7; w -= dist(o.x, o.z, b.x, b.z) / 420; return { o, w, threat, have, en }; });
    for (const u of me) {
      const j = this.jobs.get(u.id) || {}; const str = s.strength(u); this.jobs.set(u.id, j);
      if (u.fall) continue; if (j.rest) { if (str > .85 || s.t > j.rest) j.rest = 0; else continue; }
      if (u.men ? (str < .4 && s.t - u.hitT < 6 && u.sup > 30) : (str < .34 && s.t - u.hitT < 9)) { if (u.men || s.r() < .5) { s.order([u], { k: 'retreat' }); j.o = null; j.rest = s.t + 70; continue; } }
      if (!u.men && u.tgtV && str < .6 && s.t - u.hitT < 2 && s.r() < .12) { const a = Math.atan2(u.x - u.tgtV.x, u.z - u.tgtV.z); s.order([u], { k: 'reverse', x: u.x + Math.sin(a) * 26, z: u.z + Math.cos(a) * 26 }); j.until = s.t + 7; continue; }
      if (s.t < (j.until || 0)) continue; const engaged = s.t - (u.lastEngage || -99) < 5; const at = j.o && dist(u.x, u.z, j.o.x, j.o.z) < j.o.r;
      if (u.order && !engaged && s.t - (j.since || 0) < 45) continue; if (engaged && (at || u.d.cls === 'team') && s.t - (j.since || 0) < 40) continue;
      // tank hunters and guns go where the armour is
      const support = u.d.icon === 'mor' || u.d.icon === 'gun' || u.d.aid; let best = null, bw = -9;
      for (const p of pts) { let w = p.w - dist(u.x, u.z, p.o.x, p.o.z) / (support ? 150 : 210) + (j.o === p.o ? .7 : 0) + s.r() * .5; if ((u.d.icon === 'at' || u.d.icon === 'gun' || u.d.icon === 'td') && p.en.some(e => !e.men)) w += 1.4; if (support && p.o.own !== this.t) w -= 1.1; if (u.d.icon === 'rec') w += p.o.own < 0 ? 1.5 : 0; if (w > bw) { bw = w; best = p; } }
      if (!best) continue; const o = best.o; best.w -= u.d.cap * .22; if (j.o === o && at && s.t - (j.since || 0) < 60) continue; j.o = o; j.since = s.t;
      const f = this.t ? -1 : 1; let x = o.x + (s.r() - .5) * o.r * 1.1, z = o.z + (s.r() - .5) * o.r * 1.1; // keep support weapons on our side of the point
      if (support) { z = o.z + f * (u.d.icon === 'mor' ? 75 : u.d.aid ? 42 : 30) + (s.r() - .5) * 16; x = o.x + (s.r() - .5) * 46; } else if (u.d.icon === 'mg') z = o.z + f * (8 + s.r() * 14); else if (!u.men && best.threat) z += f * 24; else if (u.d.icon === 'rec') z = o.z + f * 10;
      if (u.d.cls === 'inf' && o.own === this.t && s.r() < .35) { const h = s.map.buildings.find(b => !b.occ && b.state < 1 && dist(b.x, b.z, o.x, o.z) < o.r + 8); if (h) { s.order([u], { k: 'garrison', b: h }); continue; } }
      if (this.level > 0 && !u.men && s.r() < .4) x += (s.r() < .5 ? -1 : 1) * 30; // flank a little
      const toFoe = best.en[0] ? Math.atan2(best.en[0].x - x, best.en[0].z - z) : (this.t ? 0 : Math.PI); s.order([u], { k: 'amove', x, z, hd: toFoe });
    }
  }
  shop(me, foe, sd) {
    const s = this.s; if (s.t < this.nextBuy) return; this.nextBuy = s.t + [7, 4, 2.5][this.level] + s.r() * 3; const n = k => me.filter(u => u.d.icon === k).length + sd.queue.filter(q => UNITS[q.id].icon === k).length;
    for (const u of foe) if (!u.men && !u.d.light) this.armor = s.t; const tanks = Math.max(foe.filter(u => !u.men && !u.d.light).length, s.t - (this.armor ?? -999) < 90 ? 1 : 0), P = this.p, W = [];
    const add = (id, w) => W.push([P + id, w]); add('rifle', 3.2 - n('inf') * .55); add('mg', 1.6 - n('mg') * .8); add('mortar', s.t > 70 ? 1.3 - n('mor') : 0); add('jeep', s.t < 60 ? 1.1 - n('rec') * 2 : .2 - n('rec')); add('half', 1.2 - n('apc') * 1.1); add('at', .5 + tanks * 1.1 - n('at') * .8); add('gun', .7 + tanks * .9 - n('gun') * .9); const T = P === 'us_' ? ['sherman', 'm10', 'heavy'] : ['pz4', 'stug', 'heavy']; add(T[0], 3 - n('tank') * .6); add(T[1], 1.4 + tanks * .8 - n('td') * .8); add(T[2], 3.2 - n('hvy') * 1.3);
    W.sort((a, b) => b[1] + s.r() * .8 - a[1] - s.r() * .8);
    for (const [id, w] of W.slice(0, 4)) { if (w <= 0) continue; const d = UNITS[id]; if (s.t < d.unlock) continue; if (sd.supply < d.cost && w > 2.4 && s.t > 90) return; if (!s.canBuy(this.t, id)) { s.buy(this.t, id); return; } }
  }
  ops(foe, me, sd) {
    const s = this.s; if (s.t < this.nextOp) return; this.nextOp = s.t + [16, 9, 6][this.level]; let best = null, bn = 0;
    for (const u of foe) { if (u.moving) continue; const n = foe.filter(v => dist(v.x, v.z, u.x, u.z) < 26).reduce((a, v) => a + v.d.cap, 0); if (n > bn && !me.some(m => dist(m.x, m.z, u.x, u.z) < 38)) { bn = n; best = u; } }
    if (best && bn >= 4 && !s.canOp(this.t, 'strike') && s.r() < .6) return s.op(this.t, 'strike', best.x, best.z);
    if (best && bn >= 4 && !s.canOp(this.t, 'barrage')) return s.op(this.t, 'barrage', best.x, best.z);
    if (s.t > 120 && s.r() < .1 && !s.canOp(this.t, 'decoy') && sd.supply > 220) { const o = s.obj.filter(o => o.own !== this.t)[0]; if (o) { const f = this.t ? -1 : 1; return s.op(this.t, 'decoy', o.x + 40, o.z + f * 70); } }
    if (!foe.length && s.r() < .25 && sd.supply > 160 && !s.canOp(this.t, 'recon')) { const o = s.obj.find(o => o.own === 1 - this.t); if (o) s.op(this.t, 'recon', o.x, o.z); }
    const hurt = me.find(u => u.men && u.sup > 70 && u.moving); if (hurt && s.r() < .3 && !s.canOp(this.t, 'smoke')) s.op(this.t, 'smoke', hurt.x, hurt.z + (this.t ? 16 : -16));
  }
}
