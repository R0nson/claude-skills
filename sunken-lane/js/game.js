// One battle: runs the simulation, the camera, selection and every order the player can give.
import { Sim, DT, armOf } from './sim.js';
import { UNITS, WEAPONS, OPS, TEAMS, BUILDS, TECH } from './data.js';
import { HALF, shore } from './map.js';
import { linePieces } from './build.js';
import { TAU, clamp, lerp, dist, angDiff, packIds } from './util.js';
import { PAPER, RED } from './overlay.js';

const naval = u => !!u.d.ship && u.d.w.some(w => WEAPONS[w].kind === 'naval');
export const ORDERS = { // id: [label, key, hint, needs a target?, applies to]
  build: ['Build', 'C', 'Choose something to build', 0, u => u.d.icon === 'eng'],
  amove: ['Advance', 'G', 'Move and fight anything met on the way', 1, u => !u.d.bld],
  smoke: ['Smoke', 'V', 'Lay a smoke screen', 1, u => u.d.icon === 'mor'],
  shell: ['Shell area', 'B', 'Bombard a spot, seen or not', 1, u => u.d.icon === 'mor' || naval(u)],
  reverse: ['Reverse', 'R', 'Back up, keeping front armour to the enemy', 1, u => !u.men && !u.d.bld && !u.d.ship],
  stop: ['Stop', 'X', 'Halt and take cover', 0, u => !u.d.bld],
  retreat: ['Fall back', 'T', 'Run for the base to recover', 0, u => !u.d.bld],
  hold: ['Hold fire', 'H', 'Wait in ambush until the enemy is close or shoots', 0, u => !u.d.bld],
  rally: ['Rally point', 'Y', 'Choose where new units go', 1, u => !!u.makes?.length],
  repair: ['Repair', 'P', 'Send the nearest engineers', 0, u => !!u.d.bld && !u.afloat],
  raze: ['Demolish', '', 'Take it down for half its cost', 0, u => !!u.d.bld && !['hq', 'fleet'].includes(u.d.key)],
};
export const WHY = { locked: 'not available yet', supply: 'not enough supply', cap: 'army at full strength', cooldown: 'still being readied', tech: 'needs research', needs: 'needs a building first', full: 'that queue is full', busy: 'already being researched', done: 'already researched', nosea: 'no use here' };
export const NOPLACE = { water: 'Cannot stand in water', edge: 'Too close to the edge', blocked: 'Something is in the way', road: 'Keep the road clear', unseen: 'No one can see this spot', needs: 'Needs another building first', max: 'You have the most allowed', coast: 'Must stand on the shore by deep water', trees: 'Trees are in the way', slope: 'Too steep', enemy: 'Too close to the enemy', units: 'Vehicles are in the way', far: 'Too far from your base or a point you hold', supply: 'Not enough supply' };
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;

// Solo play: orders reach the simulation at once. net.js has the counterpart for several players.
export class Solo {
  constructor(sim, team) { this.sim = sim; this.team = team; this.paused = false; this.wait = 0; this.rate = 1; }
  send(c) { this.sim.cmd(this.team, c); }
  step() { this.sim.step(); return true; }
  pause(v) { this.paused = v; }
}
const QUIET = new Set(['shot', 'gunfire', 'lobfire', 'lob', 'boom', 'smoke', 'flare', 'armourhit', 'casualty', 'spot', 'op', 'plane', 'shotdown', 'chutes', 'salvo', 'torp', 'torphit', 'torpend', 'tracked', 'reinforce', 'repair']);

export class Game {
  constructor(view, over, mini, audio) {
    Object.assign(this, { view, over, mini, audio }); this.sel = new Set(); this.groups = {}; this.marks = []; this.keys = new Set(); this.touch = false; this.mode = null; this.mx = this.my = 0; this.speed = 1; this.on = {}; this.ptr = new Map(); view.sfx = (k, x, z, v, n) => audio.play(k, x, z, v, n);
  }
  emit(k, ...a) { this.on[k]?.(...a); }
  get paused() { return !!this.link?.paused; }
  begin({ side = 0, level = 1, spectate = false, seed = (Math.random() * 1e6) | 0, map = 'valcourt', nats = ['us', 'de'], base = 0, size = 0, control, link }) {
    this.sim = new Sim({ seed, level, spectate, map, nats, base, size, control: control || (spectate ? ['ai', 'ai'] : side ? ['ai', 'human'] : ['human', 'ai']) });
    this.team = side; this.spectate = spectate; this.level = level; this.acc = 0; this.speed = 1; this.link = link ? link(this.sim, side) : new Solo(this.sim, side); this.sel.clear(); this.groups = {}; this.marks = []; this.mode = this.place = null; this.face = this.aim = this.hover = this.tip = this.box = null; this.los = false; this.seenVeh = new Set(); this.ended = 0; this.lastPing = null;
    const v = this.view; v.team = side; v.all = spectate; v.time = 0; v.fires = []; this.over.fl = []; this.over.pings = []; this.mini.pings = []; const s = side ? -1 : 1, b = this.sim.map.base[side], sea = !!this.sim.map.def.ships, z = b.z - s * (sea ? 30 : 16);
    if (!spectate) Object.assign(v.rig, { x: b.x, z: b.z, tx: b.x + (innerWidth > 900 ? (side ? -1 : 1) * (sea ? 26 : 13) : 0), tz: z, d: 190, td: sea ? 210 : 92, yaw: side ? Math.PI : 0, tyaw: side ? Math.PI : 0, tilt: 0, ttilt: 0 }); v.cut = true; return this.sim.map;
  }
  mine() { return this.spectate ? [] : this.sim.units.filter(u => u.alive && u.team === this.team && !u.decoy && !u.d.bld); }
  works() { return this.spectate ? [] : this.sim.units.filter(u => u.alive && u.team === this.team && u.d.bld); }
  picked() { return [...this.sel].filter(u => u.alive); }
  engineers() { return this.picked().filter(u => u.d.icon === 'eng'); }
  // engineers for a job at (x, z): the selected ones, or else the nearest with nothing to do
  crew(x, z) { const L = this.engineers(); if (L.length) return L; const A = this.mine().filter(u => u.d.icon === 'eng'), I = A.filter(u => u.order?.k !== 'build' && !u.fall), p = (I.length ? I : A).sort((a, b) => dist(a.x, a.z, x, z) - dist(b.x, b.z, x, z))[0]; return p ? [p] : []; }

  // ------------------------------------------------ frame
  advance(dt) { // run as many simulation steps as this frame needs
    const S = this.sim, L = this.link; if (L.paused) { L.idle?.(dt); return false; } if (S.over && this.ended > 4) return false; this.acc += dt * this.speed * L.rate; let n = 0; while (this.acc >= DT && n++ < 8) { if (!L.step(S)) { this.acc = Math.min(this.acc, DT); break; } this.acc -= DT; } if (n > 8) this.acc = 0; return true;
  }
  hidden(dt) { this.advance(Math.min(dt, 2)); const E = this.sim.events; this.read(E.filter(e => e.t === 'over')); for (let i = E.length - 1; i >= 0; i--) if (QUIET.has(E[i].t)) E.splice(i, 1); } // keeps a shared battle going while the page is in the background
  frame(dt) {
    const S = this.sim, V = this.view, live = this.advance(dt), g = live && !this.link.wait ? dt * this.speed : 0; if (S.over) this.ended = (this.ended || 0) + dt;
    this.read(S.events); this.control(dt); for (const u of this.sel) if (!u.alive) { this.sel.delete(u); this.emit('select'); }
    if (this.place) this.placing(); this.over.ground(this); this.audio.listen(V.cam, S.units, dt, S.map.def.sea ? clamp(.75 - shore(V.focus.x, V.focus.z) / 70) : 0); V.frame(S, dt, live ? clamp(this.acc / DT) : 1, g); this.over.draw(this, dt);
    this.mt = (this.mt || 0) + dt; if (this.mt > .1) { this.mt = 0; this.mini.draw(this); if (this.los && this.gp) { const v = this.picked().some(u => !u.men); V.setLos(S, this.gp.x, this.gp.z, v ? 2.3 : 1.6, 175); } this.hint(); }
  }
  read(ev) { // turn simulation events into messages for the player
    const me = this.team, S = this.sim, sp = this.spectate; for (const e of ev) {
      const say = (text, x, z, tone) => !sp && this.emit('feed', text, x, z, tone), u = e.u, mine = u && u.team === me; switch (e.t) {
        case 'capture': say(e.team === me ? `${e.o.name} is ours` : `The enemy took ${e.o.name}`, e.o.x, e.o.z, e.team === me ? 'good' : 'bad'); if (!sp) this.audio.ui(e.team === me ? 'good' : 'bad'); break;
        case 'squadlost': if (mine) { say(`${u.d.n} lost`, u.x, u.z, 'bad'); this.ping(u.x, u.z, RED); } else if (e.by?.team === me) say(`Enemy ${u.d.n} wiped out`, u.x, u.z, 'good'); break;
        case 'wreck': if (mine) { say(`${u.d.n} knocked out`, u.x, u.z, 'bad'); this.ping(u.x, u.z, RED); } else if (e.by?.team === me || u.seen[me]) say(`Enemy ${u.d.n} destroyed`, u.x, u.z, 'good'); break;
        case 'sunk': if (mine) { say(`${u.d.n} sunk`, u.x, u.z, 'bad'); this.ping(u.x, u.z, RED); if (!sp) this.audio.ui('bad'); } else if (u.seen[me]) say(`Enemy ${u.d.n} sunk`, u.x, u.z, 'good'); break;
        case 'collapse': if (mine) { if (!e.by && !u.d.lose0) break; say(u.d.lose0 && !e.by ? `${u.d.n} taken down` : `${u.d.n} destroyed`, u.x, u.z, 'bad'); this.ping(u.x, u.z, RED); } else if (u.known?.[me]) say(`Enemy ${u.d.n.toLowerCase()} destroyed`, u.x, u.z, 'good'); break;
        case 'casualty': if (mine && S.t - (u.warn ?? -30) > 25) { u.warn = S.t; this.ping(u.x, u.z, RED); } break;
        case 'arrive': if (mine && !u.decoy) { say(`${u.d.n} ${e.drop ? 'landed' : 'ready'}`, u.x, u.z); if (!sp) this.audio.ui('ready'); } break;
        case 'built': if (mine) { say(`${u.d.n} finished`, u.x, u.z, 'good'); if (!sp) this.audio.ui('build'); } break;
        case 'tech': if (e.team === me) { say(`${TECH[e.k].n} researched`, undefined, undefined, 'good'); if (!sp) this.audio.ui('good'); } break;
        case 'spot': if (!mine && e.by === me && !u.men && !u.d.bld && !this.seenVeh.has(u.id)) { this.seenVeh.add(u.id); say(`${u.d.n} sighted`, u.x, u.z, 'warn'); this.ping(u.x, u.z, TEAMS[u.team].color); } break;
        case 'flare': if (e.team !== me && !sp) { say('Incoming artillery. Move out of the smoke', e.x, e.z, 'warn'); this.audio.ui('warn'); this.ping(e.x, e.z, RED); } break;
        case 'plane': if (e.team !== me && ['strike', 'bombers'].includes(e.k)) say('Enemy aircraft overhead', e.x, e.z, 'warn'); break;
        case 'shotdown': say(e.team === me ? 'Our aircraft was shot down' : 'Enemy aircraft shot down', e.x, e.z, e.team === me ? 'bad' : 'good'); break;
        case 'chutes': if (e.team !== me) { say('Enemy paratroopers', e.x, e.z, 'warn'); this.ping(e.x, e.z, RED); } break;
        case 'mine': if (e.found && e.m.team !== me) say('Mine cleared', e.m.x, e.m.z); break;
        case 'armourhit': if (!sp && (mine || u.seen[me])) this.over.floater(e.x, e.y, e.z, e.ok ? (e.side ? ['', 'Side hit', 'Rear hit'][e.side] : 'Penetrated') : 'Bounced', mine ? (e.ok ? '#ff9a80' : PAPER) : e.ok ? '#d6ec8c' : '#cfc39c'); break;
        case 'tracked': if (mine || u.seen[me]) this.over.floater(u.x, this.view.map.ground(u.x, u.z) + 1, u.z, 'Track broken', PAPER); break;
        case 'op': if (e.team === me && !sp) { const m = { x: e.x, z: e.z, r: OPS[e.k].r }; this.marks.push(m); setTimeout(() => this.marks = this.marks.filter(q => q !== m), ['barrage', 'rockets'].includes(e.k) ? 12000 : 7000); } break;
        case 'boom': if (!sp && e.r > 5 && dist(e.x, e.z, this.view.focus.x, this.view.focus.z) < 12 && this.view.rig.d < 60) this.view.hit = .25; break;
        case 'over': this.ended = 0; this.emit('over', e.win); break;
      }
    }
  }
  ping(x, z, c) { this.mini.pings.push({ x, z, c, t: 0 }); this.lastPing = { x, z }; }

  // ------------------------------------------------ camera
  control(dt) {
    const r = this.view.rig, K = this.keys, sp = r.td * 1.05 * dt; let dx = 0, dz = 0; if (K.has('KeyW') || K.has('ArrowUp')) dz -= 1; if (K.has('KeyS') || K.has('ArrowDown')) dz += 1; if (K.has('KeyA') || K.has('ArrowLeft')) dx -= 1; if (K.has('KeyD') || K.has('ArrowRight')) dx += 1;
    if (document.fullscreenElement && this.inside && !this.touch) { const m = 6, w = this.view.cssW, h = this.view.cssH; if (this.mx < m) dx = -1; if (this.mx > w - m) dx = 1; if (this.my < m) dz = -1; if (this.my > h - m) dz = 1; }
    if (dx || dz) this.pan(dx * sp, dz * sp); if (K.has('KeyQ')) r.tyaw += dt * 1.5; if (K.has('KeyE')) r.tyaw -= dt * 1.5; if (this.spectate && this.orbit) { r.tyaw += dt * .035; this.follow(dt); }
  }
  follow(dt) { // unattended camera drifts to the hottest part of the front
    this.ft = (this.ft || 0) - dt; if (this.ft > 0) return; this.ft = 9; const S = this.sim, r = this.view.rig; let b = null, bs = 0; for (const u of S.units) { if (!u.alive || u.d.bld) continue; let s = S.t - u.lastShot < 5 ? 2 : 0; for (const e of S.units) if (e.alive && e.team !== u.team && dist(e.x, e.z, u.x, u.z) < 85) s += 1 + (S.t - e.lastShot < 5 ? 1.5 : 0) + (e.men ? 0 : .7); if (s > bs) { bs = s; b = u; } } if (b) { r.tx = b.x; r.tz = b.z; } }
  pan(dx, dz) { const r = this.view.rig, c = Math.cos(r.tyaw), s = Math.sin(r.tyaw); r.tx = clamp(r.tx + dx * c + dz * s, -HALF + 8, HALF - 8); r.tz = clamp(r.tz - dx * s + dz * c, -HALF + 8, HALF - 8); }
  dragPan(px, py) { const V = this.view, k = 2 * V.rig.d * Math.tan(V.cam.fov * Math.PI / 360) / V.cssH, sy = clamp((V.cam.position.y - V.focus.y) / V.rig.d, .35, 1); this.pan(-px * k, -py * k / sy); V.rig.x += (V.rig.tx - V.rig.x) * .5; V.rig.z += (V.rig.tz - V.rig.z) * .5; }
  zoom(f, x, y) { const r = this.view.rig, a = r.td; r.td = clamp(r.td * f, 9, 470); if (f < 1 && x !== undefined && a > 14) { const p = this.view.pick(x, y), k = 1 - r.td / a; r.tx = lerp(r.tx, p.x, k); r.tz = lerp(r.tz, p.z, k); } }
  strategic() { const r = this.view.rig; if (r.td > 300) r.td = this.oldD || 90; else { this.oldD = r.td; r.td = 440; } }
  goto(x, z, d) { const r = this.view.rig; r.tx = x; r.tz = z; if (d) r.td = d; }

  // ------------------------------------------------ picking
  unitAt(x, y, own) {
    let b = null, bd = this.touch ? 34 : 24; const o = {}, q = {}, V = this.view; for (const u of this.sim.units) {
      if (!u.alive || !u.show || u.on === false || u.d.bld) continue; if (own !== undefined && (u.team === this.team) !== own) continue; let d = u.sx !== undefined ? Math.hypot(Math.max(0, Math.abs(u.sx - x) - 12), Math.max(0, Math.abs(u.sy - y) - 9)) : 99;
      if (u.d.len > 14 && u.d.ship) { const s = Math.sin(u.hd) * u.d.len * .46, c = Math.cos(u.hd) * u.d.len * .46; V.screen(u.vx - s, 2, u.vz - c, o); V.screen(u.vx + s, 2, u.vz + c, q); const ex = q.x - o.x, ey = q.y - o.y, t = clamp(((x - o.x) * ex + (y - o.y) * ey) / (ex * ex + ey * ey || 1)); d = Math.min(d, Math.hypot(o.x + ex * t - x, o.y + ey * t - y) - clamp(u.d.beam * 900 / V.rig.d / 2, 0, 90)); }
      else if (!u.garr) { V.screen(u.vx, u.vy + 1, u.vz, o); d = Math.min(d, Math.hypot(o.x - x, o.y - y) - clamp((u.men ? 420 : 1100) / V.rig.d, 0, 60)); } if (d < bd) { bd = d; b = u; }
    } return b;
  }
  bldAt(x, y, own) { // buildings the players put up
    const V = this.view, p = V.pick(x, y); let b = null, bd = 1e9; const o = {}; for (const u of this.sim.units) { if (!u.alive || !u.d.bld || !u.show || own !== undefined && (u.team === this.team) !== own) continue; const B = u.b, c = Math.cos(B.rot), s = Math.sin(B.rot), dx = p.x - B.x, dz = p.z - B.z; let d; if (Math.abs(dx * c - dz * s) < B.w / 2 + 1 && Math.abs(dx * s + dz * c) < B.d / 2 + 1) d = 0; else { V.screen(B.x, (u.afloat ? 4 : B.y) + B.h * .5, B.z, o); d = Math.hypot(o.x - x, o.y - y); const r = Math.max(u.sx === undefined ? 0 : 14, Math.min(B.w, B.d) * .5 * V.cssH / (2 * V.rig.d * Math.tan(V.cam.fov * Math.PI / 360))); if (d > r && !(u.on && Math.abs(u.sx - x) < 15 && Math.abs(u.sy - y) < 13)) continue; } if (d < bd) { bd = d; b = u; } } return b;
  }
  houseAt(p) { for (const b of this.sim.map.buildings) { if (b.state === 2) continue; const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * c - dz * s) < b.w / 2 + 1.5 && Math.abs(dx * s + dz * c) < b.d / 2 + 1.5) return b; } return null; }
  houseOn(x, y) { const V = this.view; let b = null, bd = 1e9; const o = {}; for (const h of this.sim.map.buildings) { if (h.state === 2) continue; V.screen(h.x, h.y + h.h * .5, h.z, o); const d = Math.hypot(o.x - x, o.y - y), r = Math.min(h.w, h.d) * .5 * V.cssH / (2 * V.rig.d * Math.tan(V.cam.fov * Math.PI / 360)); if (d < r && d < bd) { bd = d; b = h; } } return b; }
  canHold(b) { return b && !b.occ && b.state < 2 && (!b.st || b.own === this.team && BUILDS[b.type].hold && b.unit.prog >= 1); }
  siteAt(p) { for (const s of this.sim.sites) if (s.team === this.team) for (let i = s.i; i < s.pcs.length; i++) if (dist(p.x, p.z, s.pcs[i].x, s.pcs[i].z) < 3) return s; return null; }
  select(us, add) { if (!add) this.sel.clear(); else if (us.some(u => !u.d.bld)) for (const u of this.sel) if (u.d.bld) this.sel.delete(u); for (const u of us) this.sel.add(u); if (us.length) this.audio.ui('select'); this.emit('select'); }
  boxSelect(b, add) { const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1), o = {}; const L = this.mine().filter(u => { if (u.sx >= x0 && u.sx <= x1 && u.sy >= y0 && u.sy <= y1 && u.on) return true; if (u.garr) return false; this.view.screen(u.vx, u.vy + 1, u.vz, o); return o.on && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1; }); this.select(L, add); }
  sameType(u) { this.select((u.d.bld ? this.works() : this.mine()).filter(v => v.d === u.d && v.on !== false), false); }

  // ------------------------------------------------ orders
  send(c) { this.link.send(c); }
  issue(us, k, o = {}, append) { this.send(['o', packIds(us.map(u => u.id)), k, o.x === undefined ? null : r1(o.x), o.z === undefined ? null : r1(o.z), o.hd === undefined || o.hd === null ? null : r3(o.hd), o.ref ?? null, append ? 1 : 0]); }
  mark(x, z, c = PAPER) { this.over.pings.push({ x, z, c, t: 0 }); }
  setMode(m) { this.mode = this.mode === m ? null : m; this.aim = null; this.place = null; this.view.ghost?.(null); if (this.mode?.startsWith('build:')) this.place = { key: this.mode.slice(6), rot: this.team ? 0 : Math.PI, x: 0, z: 0, why: 'unseen', step: 0, set: false }; if (this.mode) { if (this.touch) { this.gp = this.view.pick(this.view.cssW / 2, this.view.cssH * .42); if (this.place) Object.assign(this.place, { x: this.gp.x, z: this.gp.z, x1: this.gp.x + 9, z1: this.gp.z, set: true }); } else this.point(); } this.emit('mode'); }
  give(k, o, append, col = PAPER) { const L = this.picked().filter(u => u.team === this.team && !u.d.bld); if (!L.length) return; this.issue(L, k, o, append); if (o?.x !== undefined) this.mark(o.x, o.z, col); this.audio.ui('order'); this.emit('select'); }
  command(k) { // a button or hotkey
    const L = this.picked().filter(ORDERS[k][4]); if (!L.length) return; if (k === 'build') return this.emit('page', 'build'); if (ORDERS[k][3]) return this.setMode(k); if (k === 'hold') { const v = !L.every(u => u.hold); this.send(['h', packIds(L.map(u => u.id)), v ? 1 : 0]); this.audio.ui('order'); setTimeout(() => this.emit('select'), 60); return; }
    if (k === 'repair') { const b = L[0]; if (b.prog >= 1 && b.hp >= b.maxhp - 1) return this.emit('feed', 'It does not need repairs'); const E = this.crew(b.x, b.z); if (!E.length) return this.deny('You have no engineers'); this.send(['r', packIds(E.map(u => u.id)), b.id]); this.audio.ui('order'); return; }
    if (k === 'raze') { for (const b of L) this.send(['s', b.id]); return; } this.give(k);
  }
  deny(text) { this.audio.ui('deny'); this.emit('feed', text, undefined, undefined, 'warn'); }
  target(p, u, append) { // left click or tap while a mode is active
    const m = this.mode; if (!m) return; if (m.startsWith('op:')) { const k = m.slice(3), why = this.sim.canOp(this.team, k); if (why) this.deny(`${OPS[k].n}: ${WHY[why]}`); else { this.send(['p', k, r1(p.x), r1(p.z)]); this.audio.ui('order'); this.setMode(null); } return; }
    if (m === 'rally') { for (const b of this.picked()) if (b.makes?.length) this.send(['y', b.id, r1(p.x), r1(p.z)]); this.mark(p.x, p.z); this.audio.ui('order'); this.setMode(null); return; }
    const L = this.picked().filter(ORDERS[m][4]); if (m === 'smoke' || m === 'shell') { this.issue(L, 'shell', { x: p.x, z: p.z, ref: m === 'smoke' ? 1 : 0 }, append); this.mark(p.x, p.z, RED); this.audio.ui('order'); } else if (m === 'amove' && u && u.team !== this.team && u.seen[this.team]) this.give('attack', { ref: u.id }, append, RED); else if (L.length) { this.issue(L, m, { x: p.x, z: p.z }, append); this.mark(p.x, p.z, m === 'amove' ? RED : PAPER); this.audio.ui('order'); } if (!append) this.setMode(null);
  }
  context(x, y, append, hd) { // right click, or a tap on the ground: do the obvious thing
    const L = this.picked(); if (!L.length) return false; const p = this.view.pick(x, y);
    if (L.every(u => u.d.bld)) { let n = 0; for (const b of L) if (b.makes?.length) { n = 1; this.send(['y', b.id, r1(p.x), r1(p.z)]); } if (n) { this.mark(p.x, p.z); this.audio.ui('order'); } return !!n; }
    if (hd === undefined) {
      const e = this.unitAt(x, y, false) || this.bldAt(x, y, false); if (e) { if (e.seen[this.team]) this.give('attack', { ref: e.id }, append, RED); else this.give('amove', { x: e.x, z: e.z }, append, RED); return true; }
      const E = this.engineers(), own = this.bldAt(x, y, true); if (E.length) { const s = own && !own.afloat && (own.prog < 1 || own.hp < own.maxhp - 1) ? own : this.siteAt(p); if (s) { this.send(['r', packIds(E.map(u => u.id)), s.id]); this.mark(s.x, s.z); this.audio.ui('order'); const rest = L.filter(u => !E.includes(u)); if (rest.length) this.issue(rest, 'move', p, append); return true; } }
      const b = this.houseOn(x, y) || this.houseAt(p), inf = L.filter(u => u.men && !u.d.gun); if (this.canHold(b) && inf.length) { inf.sort((a, c) => dist(a.x, a.z, b.x, b.z) - dist(c.x, c.z, b.x, b.z)); this.issue([inf[0]], 'garrison', { x: b.x, z: b.z, ref: this.sim.map.buildings.indexOf(b) }, append); const rest = L.filter(u => u !== inf[0]); if (rest.length) this.issue(rest, 'move', p, append); this.mark(b.x, b.z); this.audio.ui('order'); this.emit('select'); return true; }
    }
    this.give('move', { x: p.x, z: p.z, hd }, append); return true;
  }
  get lot() { return this.sim.scale > 1 ? this.lots || 1 : 1; }
  buy(id, n = this.lot) { const w = this.sim.canBuy(this.team, id); if (w) { this.deny(`${UNITS[id].n}: ${WHY[w]}`); return false; } const at = this.picked().find(b => b.makes?.includes(UNITS[id].icon)); this.send(['b', id, at?.id ?? null, n]); this.audio.ui('ui'); return true; }
  study(k) { const w = this.sim.canStudy(this.team, k); if (w) { if (w !== 'done' && w !== 'busy') this.deny(`${TECH[k].n}: ${w === 'needs' ? this.sim.units.some(u => u.alive && u.team === this.team && u.d.study && u.prog >= 1) ? `needs a ${BUILDS[TECH[k].needs]?.n.toLowerCase()}` : 'build a research facility first' : WHY[w]}`); return false; } const at = this.picked().find(b => b.d.study); this.send(['t', k, at?.id ?? null]); this.audio.ui('ui'); return true; }

  // ------------------------------------------------ building
  placing() { // keep the see-through model and the reason text up to date
    const p = this.place, S = this.sim, d = BUILDS[p.key], t = this.team, sd = S.side[t]; if (!p.set) return;
    if (d.line) { p.pcs = p.step || this.touch ? linePieces(p.key, p.x, p.z, p.x1 ?? p.x, p.z1 ?? p.z) : [{ x: p.x, z: p.z, rot: p.rot }]; p.pcs.forEach(q => q.why = S.canPlace(t, p.key, q.x, q.z)); const ok = p.pcs.filter(q => !q.why); p.why = ok.length ? sd.supply < d.cost ? 'supply' : null : p.pcs[0].why; p.cost = ok.length * d.cost; return; }
    p.r = d.coast ? S.seaward(p.x, p.z) : p.rot; const why = S.canPlace(t, p.key, p.x, p.z, p.r); p.why = sd.supply < d.cost && !['needs', 'max'].includes(why) ? 'supply' : why; p.cost = d.cost; this.view.ghost({ key: p.key, nat: S.nats[t], x: p.x, z: p.z, y: this.view.map.ground(p.x, p.z), rot: p.r, ok: !p.why });
  }
  put(keep) { // send the engineers to work
    const p = this.place, d = BUILDS[p.key]; if (!p.set) return; this.placing(); if (p.why) { this.deny(NOPLACE[p.why] || 'Cannot build here'); return; } const E = this.crew(p.x, p.z); if (!E.length) return this.deny('You have no engineers. Train a squad first'); this.send(['c', packIds(E.map(u => u.id)), p.key, r1(p.x), r1(p.z), r3(p.r ?? p.rot), r1(p.x1 ?? p.x), r1(p.z1 ?? p.z)]); this.audio.ui('order'); this.mark(p.x, p.z); if (keep || d.line) { p.step = 0; if (this.touch && d.line) { const dx = p.x1 - p.x, dz = p.z1 - p.z; Object.assign(p, { x: p.x1, z: p.z1, x1: p.x1 + dx, z1: p.z1 + dz }); } } else this.setMode(null);
  }
  turn(a) { if (this.place) { this.place.rot += a; this.emit('mode'); } }

  odds(L, e) { // best chance any selected gun has against this target from where it stands
    let best = null; for (const u of L) { const ws = u.men ? u.men.filter(m => m.alive).map(m => m.w) : u.d.w; for (const w of ws) { const W = WEAPONS[w]; if (!W.pen) continue; const d = dist(u.x, u.z, e.x, e.z), a = Math.abs(angDiff(e.hd, Math.atan2(u.x - e.x, u.z - e.z))), side = a < .85 ? 0 : a < 2.3 ? 1 : 2, arm = (armOf(e) || [20, 20, 20])[side] * (side ? 1 : 1 / Math.max(.75, Math.cos(a))), pen = W.pen * (this.sim.side[this.team].tech.shells && !W.rocket ? 1.12 : 1) * (W.rocket ? 1 : lerp(1.08, .82, clamp(d / W.range))), k = clamp((pen * 1.14 - arm) / (pen * .28)); if (!best || k > best.k) best = { k, side, d, r: W.range }; } } return best; }
  hint() { // tooltip under the pointer
    this.tip = null; if (this.touch || this.spectate || !this.inside || this.ptr.size && !this.place) return; const u = this.hover, p = this.place;
    if (p && p.set) { const d = BUILDS[p.key], t = [d.n]; if (d.line && p.pcs) { const n = p.pcs.filter(q => !q.why).length; t.push(p.step ? `${n} ${n === 1 ? 'section' : 'sections'}, ${p.cost} supply` : 'Drag a line, or click both ends'); } else t.push(`${d.cost} supply`); if (p.why) t.push(NOPLACE[p.why] || 'Cannot build here'); else if (!d.line && !d.coast) t.push('Drag to turn it'); this.tip = t; return; }
    if (u && u.team !== this.team) { const L = this.picked().filter(q => !q.d.bld), t = [u.d.n]; if (!u.men && !u.d.bld && L.length) { const o = this.odds(L, u); if (o) { t.push(u.d.ship ? (o.k > .5 ? 'will penetrate' : o.k > .05 ? 'may penetrate' : 'will bounce') : `${['Front', 'Side', 'Rear'][o.side]} armour: ${o.k > .8 ? 'will penetrate' : o.k > .35 ? 'may penetrate' : o.k > .05 ? 'unlikely' : 'will bounce'}`); if (o.d > o.r) t.push(`Out of range by ${Math.round(o.d - o.r)} m`); if (!u.d.ship && L.some(s => this.sim.hullDown(u, s.x, s.z))) t.push('Hull-down behind a rise'); } } if (u.d.bld) t.push(`${Math.round(u.hp / u.maxhp * 100)}% intact`); if (u.garr) t.push('Inside a building'); this.tip = t; }
    else if (!this.mode && this.gp && this.sel.size) { const own = u?.d.bld && this.engineers().length && !u.afloat ? u : null; if (own && own.prog < 1) this.tip = [`Help build the ${own.d.n.toLowerCase()}`]; else if (own && own.hp < own.maxhp - 1) this.tip = [`Repair the ${own.d.n.toLowerCase()}`]; else { const b = this.houseAt(this.gp); if (b && this.picked().some(u => u.men && !u.d.gun)) { if (this.canHold(b)) this.tip = [b.st ? 'Man this position' : 'Occupy building']; else if (b.occ && !b.st) this.tip = ['Building occupied']; } } }
  }
  // ------------------------------------------------ pointer and keyboard
  bind(el) {
    const P = this.ptr, pos = e => { this.mx = e.clientX; this.my = e.clientY; }; el.addEventListener('contextmenu', e => e.preventDefault()); this.boxMode = false;
    el.addEventListener('pointerdown', e => {
      if (!this.sim) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { } this.touch = e.pointerType === 'touch'; pos(e); this.audio.start(); document.activeElement?.blur?.(); this.orbit = false; const q = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, t: performance.now(), moved: 0 }; P.set(e.pointerId, q); const p = this.place;
      if (p && e.button === 0 && P.size === 1) { const a = this.view.pick(e.clientX, e.clientY); if (BUILDS[p.key].line) { if (p.step === 1 && !this.touch) { p.x1 = a.x; p.z1 = a.z; p.step = 2; } else Object.assign(p, { x: a.x, z: a.z, x1: a.x, z1: a.z, step: 1, set: true, fresh: true }); } else { Object.assign(p, { x: a.x, z: a.z, set: true, hold: !this.touch }); } return; }
      if (this.touch) { if (P.size === 1) { clearTimeout(this.lp); this.lp = setTimeout(() => { if (P.size === 1 && q.moved < 9 && !this.mode) { q.box = 1; this.box = { x0: q.x, y0: q.y, x1: q.x, y1: q.y }; navigator.vibrate?.(12); } }, 420); if (this.boxMode) { q.box = 1; } } else { clearTimeout(this.lp); this.box = null; for (const k of P.values()) { k.box = 0; k.multi = 1; } } }
    });
    el.addEventListener('pointermove', e => {
      this.inside = true; const q = P.get(e.pointerId), p = this.place; pos(e); if (e.pointerType !== 'touch') { this.touch = false; } if (!q) { if (e.pointerType !== 'touch' && this.sim) this.point(); return; } const dx = e.clientX - q.x, dy = e.clientY - q.y; q.moved = Math.max(q.moved, Math.hypot(e.clientX - q.x0, e.clientY - q.y0));
      if (this.touch) {
        if (P.size === 2) { const [a, b] = [...P.values()], o = q === a ? b : a, d0 = Math.hypot(q.x - o.x, q.y - o.y), a0 = Math.atan2(q.y - o.y, q.x - o.x); q.x = e.clientX; q.y = e.clientY; const d1 = Math.hypot(q.x - o.x, q.y - o.y), a1 = Math.atan2(q.y - o.y, q.x - o.x); const r = this.view.rig; r.td = clamp(r.td * d0 / Math.max(20, d1), 9, 470); r.d = r.td; r.tyaw += angDiff(a0, a1); r.yaw = r.tyaw; this.dragPan(dx / 2, dy / 2); return; }
        if (p) { const a = this.view.pick(e.clientX, e.clientY); if (BUILDS[p.key].line) { p.x1 = a.x; p.z1 = a.z; } else { p.x = a.x; p.z = a.z; } q.x = e.clientX; q.y = e.clientY; return; }
        if (q.moved > 9) clearTimeout(this.lp); if (q.box) this.box = { x0: q.x0, y0: q.y0, x1: e.clientX, y1: e.clientY }; else if (P.size === 1 && q.moved > 9 && !this.mode) this.dragPan(dx, dy); else if (this.mode) this.point();
      } else if (q.b === 0 && p) { const a = this.view.pick(e.clientX, e.clientY); if (BUILDS[p.key].line) { p.x1 = a.x; p.z1 = a.z; } else if (q.moved > 14) p.rot = Math.atan2(a.x - p.x, a.z - p.z); }
      else if (q.b === 0) { if (this.mode) this.point(); else if (q.moved > 6 && !this.spectate) this.box = { x0: q.x0, y0: q.y0, x1: e.clientX, y1: e.clientY }; else if (this.spectate) this.dragPan(dx, dy); } else if (q.b === 1) { const r = this.view.rig; r.tyaw -= dx * .006; r.ttilt = clamp(r.ttilt + dy * .004, -.5, .7); } else if (q.b === 2) { if (this.spectate) this.dragPan(dx, dy); else if (q.moved > 16 && this.picked().some(u => !u.d.bld)) { const a = this.view.pick(q.x0, q.y0), b = this.view.pick(e.clientX, e.clientY); this.face = { x: a.x, z: a.z, hd: Math.atan2(b.x - a.x, b.z - a.z) }; } }
      q.x = e.clientX; q.y = e.clientY;
    });
    const up = e => {
      const q = P.get(e.pointerId), p = this.place; if (!q) return; P.delete(e.pointerId); clearTimeout(this.lp); if (e.type === 'pointercancel') { this.box = this.face = null; if (p) p.hold = false; return; } const add = e.shiftKey, click = q.moved < (this.touch ? 12 : 7);
      if (p && q.b === 0) { if (this.touch) { this.emit('mode'); return; } p.hold = false; if (BUILDS[p.key].line) { if (p.step === 2 || q.moved > 10) this.put(add); else if (p.step === 1) this.emit('mode'); } else this.put(add); return; }
      if (this.touch) { if (q.multi) return; if (q.box) { if (this.box && q.moved > 12) this.boxSelect(this.box, false); this.box = null; if (this.boxMode) { this.boxMode = false; this.emit('mode'); } return; } if (this.mode) { this.target(this.view.pick(e.clientX, e.clientY), this.unitAt(e.clientX, e.clientY, false), false); return; } if (!click || this.spectate) return; if (this.los) { this.gp = this.view.pick(e.clientX, e.clientY); return; } this.click(e.clientX, e.clientY, false, true); return; }
      if (this.spectate) return; if (q.b === 0) { if (this.mode) { this.target(this.view.pick(e.clientX, e.clientY), this.unitAt(e.clientX, e.clientY, false) || this.bldAt(e.clientX, e.clientY, false), add); return; } if (this.box) { this.boxSelect(this.box, add); this.box = null; return; } this.click(e.clientX, e.clientY, add, false); }
      else if (q.b === 2) { if (this.mode) { this.setMode(null); this.face = null; return; } const f = this.face; this.face = null; this.context(q.x0, q.y0, add, f ? f.hd : undefined); }
    }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { this.inside = false; this.hover = null; });
    el.addEventListener('wheel', e => { if (!this.sim) return; e.preventDefault(); this.orbit = false; this.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -160, 160) * .0016), e.clientX, e.clientY); }, { passive: false });
    addEventListener('keydown', e => { if (!this.sim || this.locked || e.ctrlKey || e.metaKey || e.altKey || /input|select|textarea/i.test(e.target.tagName)) return; this.keys.add(e.code); if (e.repeat) return; if (/^Arrow|Space|Tab/.test(e.code)) e.preventDefault(); const k = e.key.toUpperCase();
      if (/^Digit[1-9]$/.test(e.code)) { const n = e.code[5]; if (e.shiftKey) { if (this.sel.size) { this.groups[n] = this.picked(); this.emit('feed', `Group ${n} set`); } } else { const L = (this.groups[n] || []).filter(u => u.alive); if (L.length) { const again = L.length === this.sel.size && L.every(u => this.sel.has(u)); this.select(L); if (again) this.goto(L[0].x, L[0].z); } } return; }
      if (e.code === 'Space') return this.emit('pause'); if (e.code === 'Escape') { if (this.mode || this.los) { if (this.mode) this.setMode(this.mode); this.los = false; this.view.setLos(null, null); this.aim = null; this.emit('mode'); } else if (this.sel.size) this.select([]); else this.emit('menu'); return; }
      if (e.code === 'Tab') return this.nextIdle(this.mine()); if (this.spectate) return; if (this.place && k === 'R') return this.turn(TAU / 16);
      if (k === 'U') return this.select(this.mine().filter(u => u.d.icon !== 'eng')); if (k === 'N') return this.nextIdle(this.mine().filter(u => u.d.icon === 'eng')); if (k === 'M') { const h = this.works().find(u => ['hq', 'fleet'].includes(u.d.key)); if (h) { this.select([h]); this.goto(h.x, h.z); } return; }
      if (k === 'L') return this.toggleLos(); if (k === 'Z') return this.strategic(); if (k === 'F' && this.lastPing) return this.goto(this.lastPing.x, this.lastPing.z); for (const o in ORDERS) if (ORDERS[o][1] === k && this.picked().some(ORDERS[o][4])) return this.command(o); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); });
  }
  nextIdle(L) { if (!L.length) return; const idle = L.filter(u => !u.moving && !u.order), A = idle.length ? idle : L; this.ti = ((this.ti ?? -1) + 1) % A.length; const u = A[this.ti]; this.select([u]); this.goto(u.x, u.z); }
  click(x, y, add, tap) { // pick something of ours; a tap elsewhere is an order
    let u = this.unitAt(x, y, true); if (u?.decoy) u = null; const b = u ? null : this.bldAt(x, y, true);
    if (tap && b && this.picked().some(q => !q.d.bld)) { if (this.engineers().length && (b.prog < 1 || b.hp < b.maxhp - 1) || b.d.hold && this.canHold(b.b)) { this.context(x, y, false); return; } }
    u ||= b; if (!u) { if (tap) { if (!this.context(x, y, false)) this.select([], false); } else if (!add) this.select([], false); return; } const n = performance.now(); if (this.lastU === u && n - this.lastT < 360) this.sameType(u); else if (add && this.sel.has(u)) { this.sel.delete(u); this.emit('select'); } else this.select(u.pack?.length && !u.d.bld ? u.pack.filter(v => v.alive) : [u], add && !u.d.bld); this.lastU = u; this.lastT = n;
  }
  toggleLos() { this.los = !this.los; if (!this.los) this.view.setLos(null, null); else if (!this.gp || this.touch) this.gp = this.sel.size ? { x: this.picked()[0].x, z: this.picked()[0].z } : { x: this.view.focus.x, z: this.view.focus.z }; this.emit('mode'); }
  point() { // hover and aiming reticle, limited to once a frame
    if (this.pq) return; this.pq = requestAnimationFrame(() => {
      this.pq = 0; if (!this.sim) return; this.gp = this.view.pick(this.mx, this.my); const m = this.mode, p = this.place; this.aim = null; this.hover = p ? null : this.unitAt(this.mx, this.my) || this.bldAt(this.mx, this.my);
      if (p) { if (p.step === 1) { p.x1 = this.gp.x; p.z1 = this.gp.z; } else if (!p.hold) { p.x = this.gp.x; p.z = this.gp.z; p.set = true; } } else if (m) { const r = m.startsWith('op:') ? OPS[m.slice(3)].r : m === 'smoke' ? 10 : m === 'shell' ? 9 : 5; this.aim = { ...this.gp, r }; }
    });
  }
}
