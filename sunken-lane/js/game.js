// One battle: runs the simulation, the camera, selection and every order the player can give.
import { Sim, DT } from './sim.js';
import { UNITS, WEAPONS, OPS, SIDES, ROSTER } from './data.js';
import { HALF } from './map.js';
import { TAU, clamp, lerp, dist, angDiff } from './util.js';
import { PAPER, RED } from './overlay.js';

export const ORDERS = { // id: [label, key, hint, needs a target?, applies to]
  amove: ['Advance', 'G', 'Move and fight anything met on the way', 1, () => true],
  smoke: ['Smoke', 'V', 'Lay a smoke screen', 1, u => u.d.icon === 'mor'],
  shell: ['Shell area', 'B', 'Bombard a spot, seen or not', 1, u => u.d.icon === 'mor'],
  reverse: ['Reverse', 'R', 'Back up, keeping front armour to the enemy', 1, u => !u.men],
  stop: ['Stop', 'X', 'Halt and take cover', 0, () => true],
  retreat: ['Fall back', 'T', 'Run for the base to recover', 0, () => true],
  hold: ['Hold fire', 'H', 'Wait in ambush until the enemy is close or shoots', 0, () => true]
};
export class Game {
  constructor(view, over, mini, audio) { Object.assign(this, { view, over, mini, audio }); this.sel = new Set(); this.groups = {}; this.marks = []; this.keys = new Set(); this.touch = false; this.mode = null; this.mx = this.my = 0; this.speed = 1; this.paused = false; this.on = {}; this.ptr = new Map(); view.sfx = (k, x, z, v, n) => audio.play(k, x, z, v, n); }
  emit(k, ...a) { this.on[k]?.(...a); }
  begin({ side = 0, level = 1, spectate = false, seed = (Math.random() * 1e6) | 0 }, map) { // `map` is prepared by the caller through view.setMap
    this.sim = new Sim({ seed, level, spectate, control: spectate ? ['ai', 'ai'] : side ? ['ai', 'human'] : ['human', 'ai'] }); this.team = side; this.spectate = spectate; this.level = level; this.acc = 0; this.paused = false; this.speed = 1; this.sel.clear(); this.groups = {}; this.marks = []; this.mode = null; this.face = this.aim = this.hover = this.tip = this.box = null; this.los = false; this.stats = { shots: 0 }; this.seenVeh = new Set(); const v = this.view; v.team = side; v.all = spectate; v.time = 0; v.fires = []; this.over.fl = []; this.over.pings = []; this.mini.pings = [];
    const s = side ? -1 : 1; if (!spectate) Object.assign(v.rig, { x: 0, z: s * 245, tx: 0, tz: s * 258, d: 190, td: 92, yaw: side ? Math.PI : 0, tyaw: side ? Math.PI : 0, tilt: 0, ttilt: 0 }); v.cut = true; return this.sim.map;
  }
  mine() { return this.spectate ? [] : this.sim.units.filter(u => u.alive && u.team === this.team && !u.decoy); }
  picked() { return [...this.sel].filter(u => u.alive); }

  // ------------------------------------------------ frame
  frame(dt) {
    const S = this.sim, V = this.view, live = !this.paused && !(S.over && this.ended > 4), g = live ? dt * this.speed : 0; if (live) { this.acc += g; let n = 0; while (this.acc >= DT && n++ < 6) { S.step(); this.acc -= DT; } if (n > 6) this.acc = 0; } if (S.over) this.ended = (this.ended || 0) + dt;
    this.read(S.events); this.control(dt); for (const u of this.sel) if (!u.alive) { this.sel.delete(u); this.emit('select'); }
    this.over.ground(this); this.audio.listen(V.cam, S.units, dt); V.frame(S, dt, live ? clamp(this.acc / DT) : 1, g); this.over.draw(this, dt);
    this.mt = (this.mt || 0) + dt; if (this.mt > .1) { this.mt = 0; this.mini.draw(this); if (this.los && this.gp) { const v = this.picked().some(u => !u.men) || !this.sel.size && false; V.setLos(S, this.gp.x, this.gp.z, v ? 2.3 : 1.6, 175); } this.hint(); }
  }
  read(ev) { // turn simulation events into messages for the player
    const me = this.team, S = this.sim; for (const e of ev) {
      const say = (text, x, z, tone) => !this.spectate && this.emit('feed', text, x, z, tone); switch (e.t) {
        case 'capture': say(e.team === me ? `${e.o.name} is ours` : e.team < 0 ? `${e.o.name} is contested` : `The enemy took ${e.o.name}`, e.o.x, e.o.z, e.team === me ? 'good' : 'bad'); if (!this.spectate) this.audio.ui(e.team === me ? 'good' : 'bad'); break;
        case 'squadlost': if (e.u.team === me) { say(`${e.u.d.n} lost`, e.u.x, e.u.z, 'bad'); this.ping(e.u.x, e.u.z, RED); } else if (e.by?.team === me) say(`Enemy ${e.u.d.n.toLowerCase()} wiped out`, e.u.x, e.u.z, 'good'); break;
        case 'wreck': if (e.u.team === me) { say(`${e.u.d.n} knocked out`, e.u.x, e.u.z, 'bad'); this.ping(e.u.x, e.u.z, RED); } else if (e.by?.team === me || e.u.seen[me]) say(`Enemy ${e.u.d.n.toLowerCase()} destroyed`, e.u.x, e.u.z, 'good'); break;
        case 'casualty': if (e.u.team === me && S.t - (e.u.warn ?? -30) > 25) { e.u.warn = S.t; this.ping(e.u.x, e.u.z, RED); } break;
        case 'arrive': if (e.u.team === me && !e.u.decoy) { this.emit('arrive', e.u); } break;
        case 'spot': if (e.u.team !== me && !e.u.men && !this.seenVeh.has(e.u.id)) { this.seenVeh.add(e.u.id); say(`${e.u.d.n} sighted`, e.u.x, e.u.z, 'warn'); this.ping(e.u.x, e.u.z, SIDES[e.u.team].color); } break;
        case 'flare': if (e.team !== me && !this.spectate) { say('Incoming artillery. Move out of the smoke', e.x, e.z, 'warn'); this.audio.ui('warn'); this.ping(e.x, e.z, RED); } break;
        case 'plane': if (e.team !== me && e.k === 'strike') say('Enemy aircraft overhead', e.x, e.z, 'warn'); break;
        case 'armourhit': if (!this.spectate && (e.u.team === me || e.u.seen[me])) this.over.floater(e.x, e.y, e.z, e.ok ? (e.side ? ['', 'Side hit', 'Rear hit'][e.side] : 'Penetrated') : 'Bounced', e.u.team === me ? (e.ok ? '#ff9a80' : PAPER) : e.ok ? '#d6ec8c' : '#cfc39c'); break;
        case 'tracked': if (e.u.team === me || e.u.seen[me]) this.over.floater(e.u.x, this.view.map.ground(e.u.x, e.u.z) + 1, e.u.z, 'Track broken', PAPER); break;
        case 'op': { const o = OPS[e.k]; if (e.team === me && !this.spectate) { const m = { x: e.x, z: e.z, r: o.r }; this.marks.push(m); setTimeout(() => this.marks.splice(this.marks.indexOf(m), 1), e.k === 'barrage' ? 12000 : 6500); } break; }
        case 'boom': if (!this.spectate && e.r > 5 && dist(e.x, e.z, this.view.focus.x, this.view.focus.z) < 12 && this.view.rig.d < 60) this.view.hit = .25; break;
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
    this.ft = (this.ft || 0) - dt; if (this.ft > 0) return; this.ft = 9; const S = this.sim, r = this.view.rig; let b = null, bs = 0; for (const u of S.units) { if (!u.alive) continue; let s = S.t - u.lastShot < 5 ? 2 : 0; for (const e of S.units) if (e.alive && e.team !== u.team && dist(e.x, e.z, u.x, u.z) < 85) s += 1 + (S.t - e.lastShot < 5 ? 1.5 : 0) + (e.men ? 0 : .7); if (s > bs) { bs = s; b = u; } } if (b) { r.tx = b.x; r.tz = b.z; } }
  pan(dx, dz) { const r = this.view.rig, c = Math.cos(r.tyaw), s = Math.sin(r.tyaw); r.tx = clamp(r.tx + dx * c + dz * s, -HALF + 8, HALF - 8); r.tz = clamp(r.tz - dx * s + dz * c, -HALF + 8, HALF - 8); }
  dragPan(px, py) { const V = this.view, k = 2 * V.rig.d * Math.tan(V.cam.fov * Math.PI / 360) / V.cssH, sy = clamp((V.cam.position.y - V.focus.y) / V.rig.d, .35, 1); this.pan(-px * k, -py * k / sy); V.rig.x += (V.rig.tx - V.rig.x) * .5; V.rig.z += (V.rig.tz - V.rig.z) * .5; }
  zoom(f, x, y) { const r = this.view.rig, a = r.td; r.td = clamp(r.td * f, 11, 470); if (f < 1 && x !== undefined && a > 14) { const p = this.view.pick(x, y), k = 1 - r.td / a; r.tx = lerp(r.tx, p.x, k); r.tz = lerp(r.tz, p.z, k); } }
  strategic() { const r = this.view.rig; if (r.td > 300) r.td = this.oldD || 90; else { this.oldD = r.td; r.td = 440; } }
  goto(x, z, d) { const r = this.view.rig; r.tx = x; r.tz = z; if (d) r.td = d; }

  // ------------------------------------------------ picking
  unitAt(x, y, own) { let b = null, bd = this.touch ? 34 : 24; const o = {}; for (const u of this.sim.units) { if (!u.alive || !u.show || u.on === false) continue; if (own !== undefined && (u.team === this.team) !== own) continue; let d = u.sx !== undefined ? Math.max(0, Math.hypot(Math.max(0, Math.abs(u.sx - x) - 12), Math.max(0, Math.abs(u.sy - y) - 9)) - 0) : 99; if (!u.garr) { this.view.screen(u.vx, u.vy + 1, u.vz, o); d = Math.min(d, Math.hypot(o.x - x, o.y - y) - clamp((u.men ? 420 : 1100) / this.view.rig.d, 0, 60)); } if (d < bd) { bd = d; b = u; } } return b; }
  houseAt(p) { for (const b of this.sim.map.buildings) { if (b.state === 2) continue; const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * c - dz * s) < b.w / 2 + 1.5 && Math.abs(dx * s + dz * c) < b.d / 2 + 1.5) return b; } return null; }
  houseOn(x, y) { const V = this.view; let b = null, bd = 1e9; const o = {}; for (const h of this.sim.map.buildings) { if (h.state === 2) continue; V.screen(h.x, h.y + h.h * .5, h.z, o); const d = Math.hypot(o.x - x, o.y - y), r = Math.min(h.w, h.d) * .5 * V.cssH / (2 * V.rig.d * Math.tan(V.cam.fov * Math.PI / 360)); if (d < r && d < bd) { bd = d; b = h; } } return b; }
  select(us, add) { if (!add) this.sel.clear(); for (const u of us) this.sel.add(u); if (us.length) this.audio.ui('select'); this.emit('select'); }
  boxSelect(b, add) { const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1), o = {}; const L = this.mine().filter(u => { if (u.sx >= x0 && u.sx <= x1 && u.sy >= y0 && u.sy <= y1 && u.on) return true; if (u.garr) return false; this.view.screen(u.vx, u.vy + 1, u.vz, o); return o.on && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1; }); this.select(L, add); }
  sameType(u) { this.select(this.mine().filter(v => v.d === u.d && v.on !== false), false); }

  // ------------------------------------------------ orders
  setMode(m) { this.mode = this.mode === m ? null : m; this.aim = null; this.emit('mode'); }
  give(o, append, col = PAPER) { const L = this.picked().filter(u => u.team === this.team); if (!L.length) return; this.sim.order(L, o, append); if (o.x !== undefined) this.over.pings.push({ x: o.x, z: o.z, c: col, t: 0 }); this.audio.ui('order'); this.emit('select'); }
  command(k) { // a button or hotkey
    const L = this.picked().filter(ORDERS[k][4]); if (!L.length) return; if (ORDERS[k][3]) return this.setMode(k); if (k === 'hold') { const v = !L.every(u => u.hold); L.forEach(u => u.hold = v); this.audio.ui('order'); this.emit('select'); return; } this.give({ k });
  }
  target(p, u, append) { // left click or tap while a mode is active
    const m = this.mode; if (!m) return; if (m.startsWith('op:')) { const k = m.slice(3), why = this.sim.op(this.team, k, p.x, p.z); if (why) { this.audio.ui('deny'); this.emit('deny', why); } else { this.audio.ui('order'); this.setMode(null); } return; }
    if (m === 'rally') { this.rally = { x: p.x, z: p.z }; this.over.pings.push({ x: p.x, z: p.z, c: PAPER, t: 0 }); this.audio.ui('order'); this.setMode(null); return; }
    const L = this.picked().filter(ORDERS[m][4]); if (m === 'smoke' || m === 'shell') { this.sim.order(L, { k: 'shell', x: p.x, z: p.z, smoke: m === 'smoke' }, append); this.over.pings.push({ x: p.x, z: p.z, c: RED, t: 0 }); this.audio.ui('order'); } else if (m === 'amove' && u && u.team !== this.team) this.give({ k: 'attack', u }, append, RED); else if (L.length) { this.sim.order(L, { k: m, x: p.x, z: p.z }, append); this.over.pings.push({ x: p.x, z: p.z, c: m === 'amove' ? RED : PAPER, t: 0 }); this.audio.ui('order'); } if (!append) this.setMode(null);
  }
  context(x, y, append, hd) { // right click, or a tap on the ground: do the obvious thing
    if (!this.picked().length) return false; const u = this.unitAt(x, y, false), p = this.view.pick(x, y); if (u && hd === undefined) { this.give({ k: 'attack', u }, append, RED); return true; }
    const b = hd === undefined && (this.houseOn(x, y) || this.houseAt(p)), L = this.picked(), inf = L.filter(u => u.men && !u.d.gun); if (b && !b.occ && inf.length) { inf.sort((a, c) => dist(a.x, a.z, b.x, b.z) - dist(c.x, c.z, b.x, b.z)); this.sim.order([inf[0]], { k: 'garrison', b, x: b.x, z: b.z }, append); const rest = L.filter(u => u !== inf[0]); if (rest.length) this.sim.order(rest, { k: 'move', x: p.x, z: p.z }, append); this.over.pings.push({ x: b.x, z: b.z, c: PAPER, t: 0 }); this.audio.ui('order'); this.emit('select'); return true; }
    this.give({ k: 'move', x: p.x, z: p.z, hd }, append); return true;
  }
  buy(id) { const w = this.sim.buy(this.team, id, this.rally); this.audio.ui(w ? 'deny' : 'ui'); if (w) this.emit('deny', w, id); return !w; }
  odds(L, e) { // best chance any selected gun has against this target from where it stands
    let best = null; for (const u of L) { const ws = u.men ? u.men.filter(m => m.alive).map(m => m.w) : u.d.w; for (const w of ws) { const W = WEAPONS[w]; if (!W.pen) continue; const d = dist(u.x, u.z, e.x, e.z), a = Math.abs(angDiff(e.hd, Math.atan2(u.x - e.x, u.z - e.z))), side = a < .85 ? 0 : a < 2.3 ? 1 : 2, arm = e.d.arm[side] * (side ? 1 : 1 / Math.max(.75, Math.cos(a))), pen = W.pen * (W.rocket ? 1 : lerp(1.08, .82, clamp(d / W.range))), k = clamp((pen * 1.14 - arm) / (pen * .28)); if (!best || k > best.k) best = { k, side, d, r: W.range }; } } return best; }
  hint() { // tooltip under the pointer
    this.tip = null; if (this.touch || this.spectate || !this.inside || this.ptr.size) return; const u = this.hover; if (u && u.team !== this.team) { const L = this.picked(), t = [u.d.n]; if (!u.men && L.length) { const o = this.odds(L, u); if (o) { t.push(`${['Front', 'Side', 'Rear'][o.side]} armour: ${o.k > .8 ? 'will penetrate' : o.k > .35 ? 'may penetrate' : o.k > .05 ? 'unlikely' : 'will bounce'}`); if (o.d > o.r) t.push(`Out of range by ${Math.round(o.d - o.r)} m`); if (L.some(s => this.sim.hullDown(u, s.x, s.z))) t.push('Hull-down behind a rise'); } } if (u.garr) t.push('Inside a building'); this.tip = t; }
    else if (!this.mode && this.gp && this.sel.size) { const b = this.houseAt(this.gp); if (b && this.picked().some(u => u.men && !u.d.gun)) this.tip = [b.occ ? 'Building occupied' : 'Occupy building']; }
  }
  // ------------------------------------------------ pointer and keyboard
  bind(el) {
    const P = this.ptr, pos = e => { this.mx = e.clientX; this.my = e.clientY; }; el.addEventListener('contextmenu', e => e.preventDefault()); this.boxMode = false;
    el.addEventListener('pointerdown', e => {
      if (!this.sim) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { } this.touch = e.pointerType === 'touch'; pos(e); this.audio.start(); document.activeElement?.blur?.(); this.orbit = false; const q = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, t: performance.now(), moved: 0 }; P.set(e.pointerId, q);
      if (this.touch) { if (P.size === 1) { clearTimeout(this.lp); this.lp = setTimeout(() => { if (P.size === 1 && q.moved < 9 && !this.mode) { q.box = 1; this.box = { x0: q.x, y0: q.y, x1: q.x, y1: q.y }; navigator.vibrate?.(12); } }, 420); if (this.boxMode) { q.box = 1; } } else { clearTimeout(this.lp); this.box = null; for (const k of P.values()) { k.box = 0; k.multi = 1; } } }
    });
    el.addEventListener('pointermove', e => {
      this.inside = true; const q = P.get(e.pointerId); pos(e); if (e.pointerType !== 'touch') { this.touch = false; } if (!q) { if (e.pointerType !== 'touch' && this.sim) this.point(); return; } const dx = e.clientX - q.x, dy = e.clientY - q.y; q.moved = Math.max(q.moved, Math.hypot(e.clientX - q.x0, e.clientY - q.y0));
      if (this.touch) {
        if (P.size === 2) { const [a, b] = [...P.values()], o = q === a ? b : a, d0 = Math.hypot(q.x - o.x, q.y - o.y), a0 = Math.atan2(q.y - o.y, q.x - o.x); q.x = e.clientX; q.y = e.clientY; const d1 = Math.hypot(q.x - o.x, q.y - o.y), a1 = Math.atan2(q.y - o.y, q.x - o.x); const r = this.view.rig; r.td = clamp(r.td * d0 / Math.max(20, d1), 11, 470); r.d = r.td; r.tyaw += angDiff(a0, a1); r.yaw = r.tyaw; this.dragPan(dx / 2, dy / 2); return; }
        if (q.moved > 9) clearTimeout(this.lp); if (q.box) this.box = { x0: q.x0, y0: q.y0, x1: e.clientX, y1: e.clientY }; else if (P.size === 1 && q.moved > 9 && !this.mode) this.dragPan(dx, dy); else if (this.mode) this.point();
      } else if (q.b === 0) { if (this.mode) this.point(); else if (q.moved > 6 && !this.spectate) this.box = { x0: q.x0, y0: q.y0, x1: e.clientX, y1: e.clientY }; else if (this.spectate) this.dragPan(dx, dy); } else if (q.b === 1) { const r = this.view.rig; r.tyaw -= dx * .006; r.ttilt = clamp(r.ttilt + dy * .004, -.5, .7); } else if (q.b === 2) { if (this.spectate) this.dragPan(dx, dy); else if (q.moved > 16 && this.sel.size) { const a = this.view.pick(q.x0, q.y0), b = this.view.pick(e.clientX, e.clientY); this.face = { x: a.x, z: a.z, hd: Math.atan2(b.x - a.x, b.z - a.z) }; } }
      q.x = e.clientX; q.y = e.clientY;
    });
    const up = e => {
      const q = P.get(e.pointerId); if (!q) return; P.delete(e.pointerId); clearTimeout(this.lp); if (e.type === 'pointercancel') { this.box = this.face = null; return; } const add = e.shiftKey, click = q.moved < (this.touch ? 12 : 7);
      if (this.touch) { if (q.multi) return; if (q.box) { if (this.box && q.moved > 12) this.boxSelect(this.box, false); this.box = null; if (this.boxMode) { this.boxMode = false; this.emit('mode'); } return; } if (this.mode) { this.target(this.view.pick(e.clientX, e.clientY), this.unitAt(e.clientX, e.clientY, false), false); return; } if (!click || this.spectate) return; if (this.los) { this.gp = this.view.pick(e.clientX, e.clientY); return; } const u = this.unitAt(e.clientX, e.clientY, true); if (u && !u.decoy) { const n = performance.now(); if (this.lastU === u && n - this.lastT < 380) this.sameType(u); else this.select([u], false); this.lastU = u; this.lastT = n; } else this.context(e.clientX, e.clientY, false); return; }
      if (this.spectate) return; if (q.b === 0) { if (this.mode) { this.target(this.view.pick(e.clientX, e.clientY), this.unitAt(e.clientX, e.clientY, false), add); return; } if (this.box) { this.boxSelect(this.box, add); this.box = null; return; } const u = this.unitAt(e.clientX, e.clientY, true); if (u && !u.decoy) { const n = performance.now(); if (this.lastU === u && n - this.lastT < 320) this.sameType(u); else if (add && this.sel.has(u)) { this.sel.delete(u); this.emit('select'); } else this.select([u], add); this.lastU = u; this.lastT = n; } else if (!add) this.select([], false); }
      else if (q.b === 2) { if (this.mode) { this.setMode(null); this.face = null; return; } const f = this.face; this.face = null; this.context(q.x0, q.y0, add, f ? f.hd : undefined); }
    }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => { this.inside = false; this.hover = null; });
    el.addEventListener('wheel', e => { if (!this.sim) return; e.preventDefault(); this.orbit = false; this.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -160, 160) * .0016), e.clientX, e.clientY); }, { passive: false });
    addEventListener('keydown', e => { if (!this.sim || this.locked || e.ctrlKey || e.metaKey || e.altKey || /input|select|textarea/i.test(e.target.tagName)) return; this.keys.add(e.code); if (e.repeat) return; if (/^Arrow|Space|Tab/.test(e.code)) e.preventDefault(); const k = e.key.toUpperCase();
      if (/^Digit[1-9]$/.test(e.code)) { const n = e.code[5]; if (e.shiftKey) { if (this.sel.size) { this.groups[n] = this.picked(); this.emit('feed', `Group ${n} set`); } } else { const L = (this.groups[n] || []).filter(u => u.alive); if (L.length) { const again = L.length === this.sel.size && L.every(u => this.sel.has(u)); this.select(L); if (again) this.goto(L[0].x, L[0].z); } } return; }
      if (e.code === 'Space') return this.emit('pause'); if (e.code === 'Escape') { if (this.mode || this.los) { this.mode = null; this.los = false; this.view.setLos(null, null); this.aim = null; this.emit('mode'); } else if (this.sel.size) this.select([]); else this.emit('menu'); return; }
      if (e.code === 'Tab') { const L = this.mine(); if (L.length) { const idle = L.filter(u => !u.moving && !u.order), A = idle.length ? idle : L; this.ti = ((this.ti ?? -1) + 1) % A.length; const u = A[this.ti]; this.select([u]); this.goto(u.x, u.z); } return; } if (this.spectate) return;
      if (k === 'L') return this.toggleLos(); if (k === 'Z') return this.strategic(); if (k === 'F' && this.lastPing) return this.goto(this.lastPing.x, this.lastPing.z); for (const o in ORDERS) if (ORDERS[o][1] === k) return this.command(o); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); });
  }
  toggleLos() { this.los = !this.los; if (!this.los) this.view.setLos(null, null); else if (!this.gp || this.touch) this.gp = this.sel.size ? { x: this.picked()[0].x, z: this.picked()[0].z } : { x: this.view.focus.x, z: this.view.focus.z }; this.emit('mode'); }
  point() { // hover and aiming reticle, limited to once a frame
    if (this.pq) return; this.pq = requestAnimationFrame(() => { this.pq = 0; if (!this.sim) return; this.gp = this.view.pick(this.mx, this.my); this.hover = this.unitAt(this.mx, this.my); const m = this.mode; this.aim = null; if (m) { const r = m.startsWith('op:') ? OPS[m.slice(3)].r : m === 'smoke' ? 10 : m === 'shell' ? 9 : 5; this.aim = { ...this.gp, r }; } });
  }
}
