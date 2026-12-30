// Several players, one battle. Every machine runs the same simulation; only orders travel.
//
// A room is a small shared noticeboard: each player owns one record and sees everyone else's latest record.
// Everything needed to catch up is always in the record, so a lost or merged update never matters.
// Room transports: the Claude artifact host, a WebSocket relay (server.mjs), or tabs of one browser.
import { NATIONS } from './data.js';
import { MAPS } from './map.js';

export const PROTO = 5, TURN = 2, MAXP = 4;
const now = () => performance.now(), enc = new TextEncoder(), size = o => enc.encode(JSON.stringify(o)).length;

// ---------------------------------------------------------------- transports: {me, set(patch), leave(), onpeers(list), onstate(bool)}
class Tabs { // same browser, for trying things out
  static async open(code) { const r = new Tabs(); r.me = Math.random().toString(36).slice(2, 10); r.p = {}; r.L = new Map(); r.c = new BroadcastChannel('sunken-lane-' + code); r.c.onmessage = e => { const m = e.data; if (m.id === r.me) return; if (m.bye) r.L.delete(m.id); else { if (!r.L.has(m.id)) r.dirty = 1; r.L.set(m.id, { p: m.p, t: now() }); } r.tell(); }; r.i = setInterval(() => { for (const [k, v] of r.L) if (now() - v.t > 4000) { r.L.delete(k); r.tell(); } r.flush(1); }, 700); r.b = () => r.c.postMessage({ id: r.me, bye: 1 }); addEventListener('pagehide', r.b); r.flush(1); await new Promise(f => setTimeout(f, 120)); return r; }
  set(patch) { merge(this.p, patch); if (!this.q) { this.q = 1; setTimeout(() => { this.q = 0; this.flush(); }, 15); } }
  flush() { this.c.postMessage({ id: this.me, p: this.p }); }
  tell() { this.onpeers?.([{ id: this.me, p: this.p, me: true }, ...[...this.L].map(([id, v]) => ({ id, p: v.p }))]); }
  leave() { this.b(); clearInterval(this.i); this.c.close(); removeEventListener('pagehide', this.b); }
}
class Relay { // the WebSocket relay in server.mjs, used when the game is self-hosted
  static open(code) { return new Promise((ok, no) => { const r = new Relay(); r.p = {}; r.L = new Map(); const w = r.w = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/relay/${code}`), t = setTimeout(() => { w.close(); no(new Error('No answer from the server')); }, 6000); w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.full) { clearTimeout(t); return no(new Error('That game is full')); } if (m.me) { clearTimeout(t); r.me = m.me; for (const [k, p] of m.peers) r.L.set(k, p); ok(r); } else if (m.gone) r.L.delete(m.gone); else if (m.id) r.L.set(m.id, m.p); r.tell(); }; w.onerror = () => { clearTimeout(t); no(new Error('No multiplayer server here')); }; w.onclose = () => { r.ok = false; r.dead = true; r.onstate?.(false); }; }); }
  set(patch) { merge(this.p, patch); if (!this.q) { this.q = 1; setTimeout(() => { this.q = 0; if (this.w.readyState === 1) this.w.send(JSON.stringify(this.p)); }, 15); } }
  tell() { this.onpeers?.([{ id: this.me, p: this.p, me: true }, ...[...this.L].map(([id, p]) => ({ id, p }))]); }
  leave() { this.w.onclose = null; this.w.close(); }
}
const WHY = { not_permitted: 'You need to be signed in and have access to this page', not_granted: 'You need to be signed in and have access to this page', limit_reached: 'No free room right now. Try again shortly', revoked: 'Your access to this page has changed' };
class Host { // the page is a Claude artifact: people the page is shared with can meet in a named room
  static async open(code) {
    const lobby = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(() => r(null), 70000))]); if (!lobby) throw new Error('Multiplayer is not available for this page'); const r = new Host(); r.lobby = lobby; r.name = 'sl-' + code; r.p = {}; r.me = Math.random().toString(36).slice(2, 10);
    try { await r.enter(); } catch (e) { throw new Error(WHY[e?.code] || 'Could not reach the other players. Try again'); } r.set({ k: r.me }); for (let i = 0; i < 80 && !r.in; i++) { await new Promise(f => setTimeout(f, 100)); r.tell(); } if (!r.in) { r.leave(); throw new Error('Could not join. ' + WHY.not_granted); } return r;
  }
  async enter() { // also used to come back when the room itself was lost
    const n = this.n = await this.lobby.join(this.name); let over = false; const lost = e => { if (over || this.gone || this.n !== n) return; over = true; this.state(false); if (['upstream_error', 'limit_reached'].includes(e?.code)) this.again(1); else this.dead = true; };
    this.off?.(); const a = n.onPeers(c => this.map(c.peers), lost), b = n.onConnection(v => { clearTimeout(this.ct); this.ok = v; if (v) this.onstate?.(true); else this.ct = setTimeout(() => this.onstate?.(false), 2000); }, lost); this.off = () => { a(); b(); };
  }
  state(v) { this.ok = v; this.onstate?.(v); }
  again(k) { setTimeout(async () => { if (this.gone) return; try { await this.enter(); await this.n.presence(this.p); this.state(true); } catch { if (k < 8) this.again(k + 1); else this.dead = true; } }, Math.min(8000, 700 * k)); }
  map(L) { const M = new Map(); for (const q of L) { const k = q.presence?.k; if (typeof k !== 'string') continue; if (k === this.me) { this.in = true; continue; } if (!M.has(k) || M.get(k).at < q.updatedAt) M.set(k, { id: k, p: q.presence, at: q.updatedAt }); } this.onpeers?.([{ id: this.me, p: this.p, me: true }, ...M.values()]); }
  set(patch) { merge(this.p, patch); this.n.presence(patch).catch(e => { if (e?.code === 'invalid_argument') console.error('record refused', e.message); }); }
  tell() { this.map(this.n.peers()); }
  leave() { this.gone = true; clearTimeout(this.ct); try { this.off?.(); this.n.leave().catch(() => { }); } catch { } }
}
const merge = (o, p) => { for (const k in p) if (p[k] === null) delete o[k]; else o[k] = p[k]; };
export const transport = () => window.claude?.use ? Host : new URLSearchParams(location.search).has('tabs') ? Tabs : /^https?:$/.test(location.protocol) ? Relay : Tabs;
export const newCode = () => Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz'[(Math.random() * 23) | 0]).join('');
export const cleanCode = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);

// ---------------------------------------------------------------- the lobby
const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, n) : '', nat = v => NATIONS[v] ? v : 'us', int = (v, a, b, d) => Number.isInteger(v) && v >= a && v <= b ? v : d;
export const safeCfg = c => ({ map: MAPS.some(m => m.id === c?.map) ? c.map : 'valcourt', level: int(c?.level, 0, 2, 1), base: int(c?.base, 0, 1, 0), size: int(c?.size, 0, 3, 0), foe: nat(c?.foe) });
export class Lobby {
  constructor(room, code, me) { this.room = room; this.code = code; this.cfg = safeCfg(me.cfg); this.mine = { v: PROTO, nm: str(me.name, 18) || 'Player', t: me.team | 0, na: nat(me.nat), r: 0, j: Date.now() }; room.onpeers = L => this.peers(L); room.onstate = v => { this.on = v; this.changed?.(); }; this.on = true; this.L = []; this.set({}); room.tell?.(); this.beat = setInterval(() => room.tell?.(), 1500); }
  set(p) { Object.assign(this.mine, p); this.room.set({ ...this.mine, c: this.cfg }); this.peers(this.last || []); }
  setCfg(c) { Object.assign(this.cfg, c); this.set({ r: 0 }); }
  peers(L) {
    this.last = L; const P = L.filter(q => q.me || q.p && q.p.v !== undefined && q.p.j).map(q => { const p = q.me ? { ...this.mine, c: this.cfg, up: this.room.p.up } : q.p; return { id: q.id, me: !!q.me, nm: str(p.nm, 18) || 'Player', t: int(p.t, 0, 1, 0), na: nat(p.na), r: !!p.r, j: Number(p.j) || 9e15, bad: p.v !== PROTO, c: p.c, up: p.up, go: p.go, raw: p }; }).sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1)).slice(0, MAXP);
    this.L = P; this.host = P[0]; if (this.host && !this.host.me) { const c = safeCfg(this.host.c); if (JSON.stringify(c) !== JSON.stringify(this.cfg)) { this.cfg = c; } } this.match?.peers(L); if (!this.match && !this.starting && this.host?.go && !this.host.me && this.host.go.id !== this.done) { const g = this.host.go; if (Array.isArray(g.s) && g.s.some(s => s?.id === this.room.me)) { this.done = g.id; this.starting = true; this.start?.({ ...g, c: safeCfg(g.c), n: [0, 1].map(i => nat(g.n?.[i])), s: g.s.slice(0, MAXP) }); } } this.changed?.();
  }
  get isHost() { return !!this.host?.me; }
  team(t) { return this.L.filter(p => p.t === t); }
  nations() { return [0, 1].map(t => this.team(t)[0]?.na || this.cfg.foe); }
  get ready() { return this.L.length > 1 && this.L.every(p => !p.bad && !p.up && (p.r || p.me)); }
  launch() { const g = { id: Math.random().toString(36).slice(2, 8), seed: (Math.random() * 1e6) | 0, c: this.cfg, n: this.nations(), s: this.L.map(p => ({ id: p.id, t: p.t, nm: p.nm })) }; this.done = g.id; this.starting = true; this.room.set({ go: g }); this.start?.(g); }
  begun(m) { this.match = m; this.starting = false; }
  back() { this.match = null; this.starting = false; this.room.set({ go: null, up: null, n: null, q: null, a: null, h: null, d: null }); this.set({ r: 0, j: this.mine.j }); }
  leave() { clearInterval(this.beat); this.room.onpeers = null; this.room.onstate = null; this.room.leave(); }
}

// ---------------------------------------------------------------- lockstep
// Orders given now are stamped with a turn slightly in the future. A turn runs once every player's orders for it are known.
export class Match {
  constructor(room, go, sim, team) {
    Object.assign(this, { room, sim, team, id: go.id }); this.seats = go.s.map(s => ({ id: s.id, team: s.t ? 1 : 0, nm: str(s.nm, 18) || 'Player', n: -1, got: new Map(), up: s.id === room.me, live: true, seen: now(), ack: -1, sums: new Map(), old: [], said: {}, claim: null, end: null })); this.me = this.seats.find(s => s.id === room.me); this.turn = 0; this.sub = 0; this.box = []; this.mineQ = new Map(); this.sent = -1; this.delay = 3; this.rtt = 160; this.stamps = new Map(); this.paused = false; this.wait = 0; this.rate = 1; this.level = go.c.level; this.began = now(); this.sums = new Map(); this.me.up = true;
    room.set({ up: go.id, n: -1, q: [], a: {}, h: null, x: null, go: room.p.go || null }); this.commit(this.delay - 1);
  }
  // ---- called by the game
  send(c) { this.box.push(c); }
  pause(v) { this.box.push(['z', v ? 1 : 0]); this.flushPaused(); }
  idle() { this.pump(); } // while paused turns still pass, so that the order to resume gets through
  flushPaused() { if (this.paused) this.pump(); }
  pump() { const t = now(); if (t - (this.pt || 0) < 1000 / 15 * TURN) return; this.pt = t; this.sub = 0; if (this.open()) this.sub = 0; }
  step(S) {
    if (this.sub === 0 && !this.open()) return false; if (this.paused) { this.sub = 0; return true; } this.sub = (this.sub + 1) % TURN; S.step(); return true;
  }
  open() { // start the next turn if everyone's orders for it are here
    const t = this.turn, all = this.seats.every(s => !s.live || s === this.me || s.end !== null && s.end <= t || s.up && s.n >= t); if (this.sent < t) this.commit(t + this.delay); if (!all) { this.wait ||= now(); this.late(); return false; } if (this.wait && now() - this.wait > 60) this.stall = now(); this.wait = 0;
    if (t % 30 === 0) { const h = this.sim.sum(); this.sums.set(t, h); for (const k of this.sums.keys()) if (k < t - 300) this.sums.delete(k); this.room.set({ h: [t, h] }); this.compare(); }
    for (const s of this.seats) if (s.live && s.end !== null && s.end <= t) this.drop(s);
    for (const s of this.seats) { const L = s === this.me ? this.mineQ.get(t) : s.got.get(t); if (L) for (const c of L) this.run(s, c); if (L && s !== this.me) { s.old.push([t, L]); if (s.old[0][0] < t - 16) s.old.shift(); } s.got.delete(t); } this.turn = t + 1; this.commit(this.turn + this.delay - 1); this.pace(); return true;
  }
  run(s, c) { if (!Array.isArray(c)) return; if (c[0] === 'z') { this.paused = !!c[1]; this.onpause?.(this.paused, s.nm); return; } if (!s.live) return; try { this.sim.cmd(s.team, c); } catch (e) { console.warn('order skipped', e); } }
  // ---- my own orders
  commit(upto) {
    if (upto <= this.sent) return; const low = Math.min(...this.seats.filter(s => s !== this.me && s.live).map(s => s.ack), this.turn - 1 + 0); for (const k of this.mineQ.keys()) if (k <= Math.min(low, this.turn - 1)) this.mineQ.delete(k);
    let q = [...this.mineQ].filter(([k]) => k > Math.min(...this.seats.filter(s => s !== this.me && s.live).map(s => s.ack), 1e9)); const room_ = Math.min(2500, 3900 - size({ ...this.room.p, q: 0 })) - size(q), take = []; let used = 0; while (this.box.length) { const l = size(this.box[0]) + 2; if (l > 2400) { this.box.shift(); continue; } if (used + l > room_) break; used += l; take.push(this.box.shift()); }
    if (take.length) { this.mineQ.set(this.sent + 1, take); q.push([this.sent + 1, take]); } this.sent = upto; this.stamps.set(upto, now()); this.room.set({ n: upto, q });
  }
  pace() { // change how far ahead we commit, and catch up if the others are ahead of us
    const need = Math.min(9, Math.max(2, Math.ceil((this.rtt / 2 + 45) / (1000 / 15 * TURN)) + 1 + (this.stall && now() - this.stall < 8000 ? 1 : 0))); if (need > this.delay || now() - (this.dt || 0) > 6000) { this.delay = need; this.dt = now(); } const O = this.seats.filter(s => s.live && s !== this.me); if (!O.length) { this.rate = 1; return; } const ahead = Math.min(...O.map(s => s.n)) - this.turn; this.rate = ahead > 10 ? Math.min(3, 1 + (ahead - 10) * .2) : 1;
  }
  // ---- everyone else's record arrived
  peers(L) {
    if (this.out) return; const ack = {}; let ch = 0; for (const s of this.seats) {
      if (s === this.me) continue; const q = L.find(p => p.id === s.id); s.here = !!q; if (q) { const p = q.p || {}; s.seen = now(); if (p.up === this.id) {
        s.up = true; if (!s.claim) { if (Array.isArray(p.q)) for (const e of p.q) if (Array.isArray(e) && Number.isInteger(e[0]) && e[0] > s.n && Array.isArray(e[1])) s.got.set(e[0], e[1]); if (Number.isInteger(p.n) && p.n > s.n && p.n < this.turn + 400) { s.n = p.n; ch = 1; } }
        const a = p.a?.[this.me.id]; if (Number.isInteger(a) && a > s.ack) { s.ack = a; const t0 = this.stamps.get(a); if (t0) this.rtt += (now() - t0 - this.rtt) * .1; for (const k of this.stamps.keys()) if (k <= a) this.stamps.delete(k); }
        if (Array.isArray(p.h)) { s.sums.set(p.h[0], p.h[1]); this.compare(); }
        if (s.live && !s.claim && p.x && typeof p.x === 'object') for (const [i, c] of Object.entries(p.x)) { const g = this.seats[i]; if (!g || g === s || !c || !Number.isInteger(c.n) || c.n > this.turn + 400) continue; if (g === this.me) { this.alone(); return; } if (!g.live) continue; s.said[i] = c.n; this.give(g, c); } } } ack[s.id] = s.n; }
    if (ch) this.room.set({ a: ack }); this.settle();
  }
  // ---- a player is gone. Everyone left publishes the last turn they have from that player, takes over any newer one they
  // see, and once all name the same turn the computer or a team mate goes on from there. No one moves past it before that.
  give(g, c) {
    const first = !g.claim, n = g.n; if (Array.isArray(c?.q)) for (const e of c.q) if (Array.isArray(e) && Number.isInteger(e[0]) && e[0] > n && Array.isArray(e[1])) g.got.set(e[0], e[1]); if (c) g.n = Math.max(n, c.n); if (!first && g.n === n) return;
    g.claim = { n: g.n, q: [...g.old, ...[...g.got].filter(([k]) => k <= g.n)].filter(([k]) => k > g.n - 16) }; while (g.claim.q.length && size(g.claim.q) > 1200) g.claim.q.shift(); const x = {}; this.seats.forEach((s, i) => { if (s.claim) x[i] = s.claim; }); this.room.set({ x });
  }
  settle() { this.seats.forEach((g, i) => { if (g.claim && g.end === null && this.seats.every(s => s === this.me || !s.live || s.claim || s.said[i] === g.n)) g.end = g.n + 1; }); }
  alone() { // the others went on without this player, or the connection is gone for good
    if (this.out) return; this.out = true; this.room.set({ up: null }); for (const s of this.seats) if (s !== this.me) this.drop(s, true); this.onalone?.();
  }
  compare() { if (this.split) return; for (const s of this.seats) for (const [t, h] of s.sums) { const m = this.sums.get(t); if (m === undefined) { if (t < this.turn - 60) s.sums.delete(t); continue; } if (m !== h) { this.split = true; this.onsplit?.(s.nm, t); return; } s.sums.delete(t); } }
  // ---- someone is slow or gone
  missing() { return this.seats.filter(s => s.live && s !== this.me && !(s.up && s.n >= this.turn)); }
  late() {
    if (this.room.dead) return this.alone(); if (this.room.ok === false) { this.back = now(); if (now() - this.wait > 60000) this.alone(); return; } if (now() - (this.back || -1e9) < 6000) return; // my own line is down: do not blame the others
    const w = now() - this.wait, miss = this.missing(), mute = s => this.seats.some((g, i) => g.claim && g.end === null && s.said[i] !== g.n); for (const s of this.seats) if (s !== this.me && s.live && !s.claim && (!s.here && now() - s.seen > 5000 || miss.includes(s) && !s.up && now() - this.began > 120000 || (miss.includes(s) || mute(s)) && w > (s.n < 9 ? 120000 : 25000))) this.give(s); this.settle();
  }
  drop(s, quiet) { if (!s.live) return; s.live = false; this.paused = false; const ai = !this.seats.some(q => q.live && q.team === s.team); if (ai) this.sim.setAI(s.team, this.level); if (!quiet) this.ondrop?.(s.nm, ai); }
}
