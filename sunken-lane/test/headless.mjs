// Runs AI-vs-AI battles without graphics. Fails if the simulation breaks its own rules.
import { Sim, DT } from '../js/sim.js';
import { HALF } from '../js/map.js';
const seeds = (process.argv[2] || '7,8,9,10').split(',').map(Number), limit = 60 * 30, wins = [0, 0, 0]; let bad = 0;
for (const seed of seeds) {
  const s = new Sim({ seed, control: ['ai', 'ai'], spectate: true }), ev = {}; let worst = 0, stuck = 0; const t0 = performance.now();
  while (!s.over && s.t < limit) {
    const a = performance.now(); s.step(); worst = Math.max(worst, performance.now() - a); for (const e of s.events) ev[e.t] = (ev[e.t] || 0) + 1; s.events.length = 0;
    for (const u of s.units) { if (![u.x, u.z, u.hd].every(Number.isFinite) || Math.abs(u.x) > HALF || Math.abs(u.z) > HALF) { bad++; console.log('BAD POSITION', u.type, u.x, u.z); u.alive = false; } if (u.alive && u.stuck > 3) stuck++; }
  }
  wins[s.over ? s.over.win : 2]++;
  console.log(`seed ${seed}: ${s.over ? ['Allied', 'Axis'][s.over.win] + ' win' : 'no result'} at ${(s.t / 60).toFixed(1)} min | resolve ${s.side.map(x => x.resolve.toFixed(0))} | men lost ${s.side.map(x => x.men)} | vehicles lost ${s.side.map(x => x.veh)} | ${((performance.now() - t0) / (s.t / DT)).toFixed(2)} ms/step, worst ${worst.toFixed(0)} ms | stuck ticks ${stuck}`);
  if (process.argv[3]) console.log(ev);
}
console.log(`Allied ${wins[0]}, Axis ${wins[1]}, undecided ${wins[2]}`); if (bad) process.exit(1);
