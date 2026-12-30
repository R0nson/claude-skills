// Runs AI-vs-AI battles without graphics. Fails if the simulation breaks its own rules.
//   node test/headless.mjs [maps] [seeds] [nations "us-de,ru-jp"] [verbose]     SIZE=0..3 sets the army size
import { Sim, DT } from '../js/sim.js';
import { HALF, MAPS } from '../js/map.js';
import { NATIONS } from '../js/data.js';
const [, , mA, sA, nA, verbose] = process.argv, maps = mA && mA !== 'all' ? mA.split(',') : MAPS.map(m => m.id), seeds = (sA || '1').split(',').map(Number), K = Object.keys(NATIONS), pairs = nA && nA !== '-' ? nA.split(',').map(p => p.split('-')) : null;
let bad = 0; for (const map of maps) for (const seed of seeds) for (const nats of pairs || [[K[seed % 7], K[(seed * 3 + 2) % 7]]]) {
  const s = new Sim({ seed, map, nats, control: ['ai', 'ai'], spectate: true, size: +(process.env.SIZE || 0) }), ev = {}; let worst = 0, stuck = 0, most = [0, 0]; const t0 = performance.now();
  while (!s.over && s.t < 60 * (+process.env.MAXMIN || 30)) {
    const a = performance.now(); s.step(); worst = Math.max(worst, performance.now() - a); for (const e of s.events) ev[e.t] = (ev[e.t] || 0) + 1; s.events.length = 0; if (s.tick % 75 === 0) { const n = [0, 0]; for (const u of s.units) if (u.alive && !u.d.bld) n[u.team]++; most = most.map((v, t) => Math.max(v, n[t])); }
    for (const u of s.units) { if (![u.x, u.z, u.hd].every(Number.isFinite) || Math.abs(u.x) > HALF || Math.abs(u.z) > HALF) { bad++; console.log('BAD POSITION', u.type, u.x, u.z); u.alive = false; } if (u.alive && u.stuck > 3) stuck++; }
  }
  console.log(`${map.padEnd(8)} seed ${seed} ${nats.join('-')}: ${s.over ? ['south', 'north'][s.over.win] + ' (' + nats[s.over.win] + ')' : 'NO RESULT'} at ${(s.t / 60).toFixed(1)} min | resolve ${s.side.map(x => x.resolve.toFixed(0))} | own ${s.obj.map(o => o.own < 0 ? '-' : o.own).join('')} | men ${s.side.map(x => x.men)} | veh ${s.side.map(x => x.veh)} | ships ${s.side.map(x => x.ships)} | built ${[0, 1].map(t => s.units.filter(u => u.d.bld && u.team === t && u.prog >= 1).length)} lost ${s.side.map(x => x.blds || 0)} | tech ${s.side.map(x => Object.keys(x.tech).join('+')).join(' / ')} | sunk ${ev.sunk || 0}, landed ${ev.ashore || 0}, torp ${ev.torp || 0}/${ev.torphit || 0} | ${((performance.now() - t0) / (s.t / DT)).toFixed(2)} ms/step, worst ${worst.toFixed(0)} | stuck ${stuck} | most units ${most}`);
  if (verbose) console.log(JSON.stringify(ev));
}
if (bad) process.exit(1);
