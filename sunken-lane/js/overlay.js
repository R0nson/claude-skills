// 2D layer over the battlefield: staff-map unit symbols, health, orders, objective letters, hit reports. Also the minimap.
import { SIDES, UNITS, WEAPONS } from './data.js';
import { HALF, SIZE, GN, riverZ, riverW } from './map.js';
import { G } from './gfx/shared.js';
import { TAU, clamp, dist, angDiff, lerp } from './util.js';

export const PAPER = '#efe8d2', RED = '#e2543a', INK = '#15180f';
// symbols drawn in a unit box -1..1
export function symbol(c, k, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineWidth = .2; c.lineJoin = c.lineCap = 'round'; c.beginPath(); const oval = () => c.ellipse(0, 0, 1.05, .6, 0, 0, TAU);
  switch (k) {
    case 'inf': c.moveTo(-1.1, -.7); c.lineTo(1.1, .7); c.moveTo(1.1, -.7); c.lineTo(-1.1, .7); break;
    case 'mg': c.moveTo(0, .75); c.lineTo(0, -.75); c.moveTo(-.42, -.3); c.lineTo(0, -.78); c.lineTo(.42, -.3); c.moveTo(-.55, .35); c.lineTo(.55, .35); break;
    case 'at': c.moveTo(-.9, .7); c.lineTo(0, -.7); c.lineTo(.9, .7); break;
    case 'mor': c.moveTo(0, .1); c.lineTo(0, -.85); c.moveTo(-.36, -.5); c.lineTo(0, -.88); c.lineTo(.36, -.5); c.moveTo(.36, .42); c.arc(0, .42, .36, 0, TAU); break;
    case 'rec': c.moveTo(-1.1, .7); c.lineTo(1.1, -.7); break;
    case 'apc': oval(); c.moveTo(-.72, -.42); c.lineTo(.72, .42); c.moveTo(.72, -.42); c.lineTo(-.72, .42); break;
    case 'gun': c.moveTo(-.9, .7); c.lineTo(0, -.2); c.lineTo(.9, .7); c.moveTo(0, -.2); c.lineTo(0, -.85); c.moveTo(-.4, -.85); c.lineTo(.4, -.85); break;
    case 'tank': oval(); break;
    case 'td': oval(); c.moveTo(-.55, .34); c.lineTo(0, -.32); c.lineTo(.55, .34); break;
    case 'hvy': oval(); c.stroke(); c.beginPath(); c.ellipse(0, 0, .58, .26, 0, 0, TAU); c.fill(); break;
  }
  c.stroke(); c.restore();
}
export class Overlay {
  constructor(cv) { this.cv = cv; this.c = cv.getContext('2d'); this.fl = []; this.pings = []; }
  resize(w, h) { const p = Math.min(2, devicePixelRatio || 1); this.w = w; this.h = h; this.p = p; this.cv.width = w * p; this.cv.height = h * p; }
  floater(x, y, z, text, col) { if (this.fl.length > 14) this.fl.shift(); this.fl.push({ x, y, z, text, col, t: 0 }); }
  draw(g, dt) {
    const { c, p } = this, V = g.view, S = g.sim, o = {}, d = V.rig.d, far = d > 105; c.setTransform(p, 0, 0, p, 0, 0); c.clearRect(0, 0, this.w, this.h); if (g.clean) return; const font = (n, b = 600) => { c.font = `${b} ${n}px "Barlow Condensed", "Arial Narrow", sans-serif`; };
    // orders of the selected units
    c.setLineDash([6, 5]); c.lineWidth = 1.5; for (const u of g.sel) { if (!u.alive || !u.order || u.order.x === undefined) continue; let a = V.screen(u.vx, u.vy + .5, u.vz, {}); if (!a.on) continue; const L = [u.order, ...u.queue].filter(q => q.x !== undefined); for (const q of L) { const b = V.screen(q.x, V.map.ground(q.x, q.z) + .3, q.z, {}); c.strokeStyle = q.k === 'amove' || q.k === 'shell' ? 'rgba(226,84,58,.85)' : 'rgba(239,232,210,.7)'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); a = b; } } c.setLineDash([]);
    // objectives
    for (const q of S.obj) { V.screen(q.x, V.map.ground(q.x, q.z) + (far ? 6 : 13), q.z, o); if (!o.on) continue; const col = q.own < 0 ? '#d9d2b8' : SIDES[q.own].color, r = far ? 13 : 12; c.globalAlpha = far ? 1 : .8; c.fillStyle = INK; c.beginPath(); c.arc(o.x, o.y, r + 3, 0, TAU); c.fill(); if (q.prog > 0 && q.prog < 1) { c.strokeStyle = SIDES[Math.max(0, q.who)].color; c.lineWidth = 3; c.beginPath(); c.arc(o.x, o.y, r + 2, -Math.PI / 2, -Math.PI / 2 + TAU * q.prog); c.stroke(); } c.fillStyle = col; c.beginPath(); c.arc(o.x, o.y, r - 1, 0, TAU); c.fill(); c.fillStyle = INK; font(17, 700); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(q.key, o.x, o.y + 1); if (far) { font(15); c.lineWidth = 3; c.strokeStyle = 'rgba(18,21,14,.75)'; c.strokeText(q.name, o.x, o.y + 25); c.fillStyle = PAPER; c.fillText(q.name, o.x, o.y + 25); } c.globalAlpha = 1; }
    // unit symbols, nudged apart
    const T = []; for (const u of S.units) { if (!u.alive || !u.show) continue; const b = u.garr, x = b ? b.x : u.vx, z = b ? b.z : u.vz, y = b ? b.y + b.h + 2.5 : u.vy + (u.men ? 2.4 : 3.6); V.screen(x, y, z, o); u.on = o.on; if (!o.on) continue; T.push({ u, x: o.x, y: o.y - (far ? 0 : 8), y0: o.y }); }
    const W = far ? 29 : 23, H = far ? 19 : 15; for (let k = 0; k < 3; k++) for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i], b = T[j], dx = b.x - a.x, dy = b.y - a.y, ox = W + 3 - Math.abs(dx), oy = H + 8 - Math.abs(dy); if (ox > 0 && oy > 0) { if (ox < oy) { const s = (dx < 0 ? -1 : 1) * ox * .5; a.x -= s; b.x += s; } else { const s = (dy < 0 ? -1 : 1) * oy * .5; a.y -= s; b.y += s; } } }
    for (const q of T) {
      const u = q.u, sel = g.sel.has(u), hov = g.hover === u, col = SIDES[u.team].color, st = S.strength(u), dim = u.fall; u.sx = q.x; u.sy = q.y; c.globalAlpha = dim ? .6 : sel || hov || far ? 1 : .86; c.fillStyle = INK; const bx = q.x - W / 2, by = q.y - H / 2; c.fillRect(bx - 2, by - 2, W + 4, H + 8); if (sel || hov) { c.strokeStyle = sel ? PAPER : col; c.lineWidth = 2; c.strokeRect(bx - 3, by - 3, W + 6, H + 10); }
      c.fillStyle = col; c.fillRect(bx, by, W, H); if (u.sup > 45 && Math.sin(S.t * 9 + u.id) > 0) { c.fillStyle = '#f4e27a'; c.fillRect(bx, by, W, H); } c.fillStyle = c.strokeStyle = INK; symbol(c, u.d.icon, q.x, q.y, H * .42); c.fillStyle = '#4a4f3c'; c.fillRect(bx, by + H + 1.5, W, 3); c.fillStyle = st > .55 ? '#cfe08a' : st > .28 ? '#f0c95a' : RED; c.fillRect(bx, by + H + 1.5, W * st, 3);
      if (u.team === g.team && u.hold) { c.fillStyle = PAPER; c.fillRect(bx + W - 5, by - 1, 6, 6); }
    } c.globalAlpha = 1;
    // hit reports
    for (const f of this.fl) { f.t += dt; V.screen(f.x, f.y + 3 + f.t * 2.2, f.z, o); if (!o.on) continue; c.globalAlpha = clamp((1.5 - f.t) * 2); font(16, 700); c.textAlign = 'center'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(18,21,14,.85)'; c.strokeText(f.text, o.x, o.y); c.fillStyle = f.col; c.fillText(f.text, o.x, o.y); } c.globalAlpha = 1; this.fl = this.fl.filter(f => f.t < 1.5);
    if (g.box) { const b = g.box; c.fillStyle = 'rgba(239,232,210,.10)'; c.strokeStyle = PAPER; c.lineWidth = 1.5; c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); c.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
    if (g.tip) { font(15); const L = g.tip, w = Math.max(...L.map(s => c.measureText(s).width)) + 18, h = L.length * 18 + 10; let x = g.mx + 18, y = g.my + 16; if (x + w > this.w - 6) x = g.mx - w - 12; if (y + h > this.h - 6) y = g.my - h - 12; c.fillStyle = 'rgba(21,24,15,.92)'; c.fillRect(x, y, w, h); c.textAlign = 'left'; c.textBaseline = 'middle'; L.forEach((s, i) => { c.fillStyle = i ? '#cfc39c' : PAPER; c.fillText(s, x + 9, y + 14 + i * 18); }); }
  }
  // markers projected onto the ground, drawn by the 3D view
  ground(g) {
    const V = g.view, S = g.sim, F = V.fx, t = V.time; F.begin(); if (!g.clean) {
      for (const o of S.obj) { const cap = o.prog > 0 && o.prog < 1; F.add(o.x, o.z, V.map.ground(o.x, o.z), o.r, 2, o.own < 0 ? '#d9d2b8' : SIDES[o.own].color, .62, 0, (o.contested ? 2 : 0) + (cap ? o.prog : 0), 14); }
      for (const u of g.sel) if (u.alive && !u.garr) { if (u.men) F.add(u.vx, u.vz, u.vy, u.d.cls === 'team' ? 3.2 : 4.4, 0, PAPER, .8, u.hd); else F.add(u.vx, u.vz, u.vy, u.d.r * 1.55, 1, PAPER, .85, u.hd, 0, 2.2); if (u.d.cls === 'team' && u.setup >= 1 && !u.moving) { const W = WEAPONS[u.d.men[0]]; if (W.arc) F.add(u.vx, u.vz, u.vy, W.range, 5, PAPER, .55, u.arcHd, W.arc, 40); else if (W.kind === 'lob') F.add(u.vx, u.vz, u.vy, W.range, 2, PAPER, .25, 0, 0, 40); } else if (u.d.turret === 0) F.add(u.vx, u.vz, u.vy, WEAPONS[u.d.w[0]].range, 5, PAPER, .4, u.hd, u.d.arc, 40); }
      if (g.hover && g.hover.alive && g.hover.team !== g.team && g.hover.show) F.add(g.hover.vx, g.hover.vz, g.hover.vy, 4.4, 4, RED, .9, 0);
      for (const q of this.pings) { q.t += .016; F.add(q.x, q.z, V.map.ground(q.x, q.z), 4.5, 3, q.c, 1, 0, clamp(q.t / .6), 2.5); } this.pings = this.pings.filter(q => q.t < .6);
      const a = g.aim; if (a) F.add(a.x, a.z, V.map.ground(a.x, a.z), a.r, 4, a.bad ? '#8d8a78' : RED, .9, 0, 0, 12); if (g.face) F.add(g.face.x, g.face.z, V.map.ground(g.face.x, g.face.z), 16, 5, PAPER, 1, g.face.hd, .4, 8);
      for (const k of g.marks) F.add(k.x, k.z, V.map.ground(k.x, k.z), k.r, 4, RED, .55, 0, 0, 12);
    } F.end();
  }
}
export class Minimap {
  constructor(cv) { this.cv = cv; this.c = cv.getContext('2d'); this.fog = document.createElement('canvas'); this.fog.width = this.fog.height = GN; this.fc = this.fog.getContext('2d'); this.fi = this.fc.createImageData(GN, GN); this.pings = []; }
  base(map) { // painted from the same field colours the ground uses
    const src = G.tAlb.value.image, n = 320, b = this.bg = document.createElement('canvas'); b.width = b.height = n; const c = b.getContext('2d'), im = c.createImageData(n, n), k = src.width / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const s = (((j + .5) * k | 0) * src.width + ((i + .5) * k | 0)) * 4, o = (j * n + i) * 4; for (let m = 0; m < 3; m++) im.data[o + m] = Math.min(255, src.data[s + m] * 1.42 + 14); im.data[o + 3] = 255; } c.putImageData(im, 0, 0); const X = v => (v + HALF) / SIZE * n;
    c.strokeStyle = '#38505a'; c.lineWidth = 11; c.beginPath(); for (let x = -HALF; x <= HALF; x += 6) c.lineTo(X(x), X(riverZ(x))); c.stroke(); c.fillStyle = 'rgba(24,36,16,.75)'; for (const h of map.hedges) c.fillRect(X(h.x) - .8, X(h.z) - .8, 1.6, 1.6); c.strokeStyle = '#cbb994'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(X(0), X(-18)); c.lineTo(X(0), X(18)); c.stroke(); for (const q of map.buildings) { c.save(); c.translate(X(q.x), X(q.z)); c.rotate(-q.rot); c.fillStyle = '#ded3b5'; c.fillRect(-q.w * n / SIZE / 2, -q.d * n / SIZE / 2, q.w * n / SIZE, q.d * n / SIZE); c.restore(); }
  }
  draw(g) {
    const cv = this.cv, p = Math.min(2, devicePixelRatio || 1), n = Math.round(cv.clientWidth * p); if (!n || !this.bg) return; if (cv.width !== n) cv.width = cv.height = n; const c = this.c, X = v => (v + HALF) / SIZE * n, S = g.sim, V = g.view; c.drawImage(this.bg, 0, 0, n, n);
    if (!V.all) { const D = this.fi.data, F = V.fowF; for (let i = 0; i < F.length; i++) { D[i * 4 + 3] = (255 - F[i]) * .4; D[i * 4] = 14; D[i * 4 + 1] = 17; D[i * 4 + 2] = 10; } this.fc.putImageData(this.fi, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(this.fog, 0, 0, n, n); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; for (const o of S.obj) { c.fillStyle = INK; c.beginPath(); c.arc(X(o.x), X(o.z), 9 * p, 0, TAU); c.fill(); c.fillStyle = o.own < 0 ? '#d9d2b8' : SIDES[o.own].color; if (o.contested && Math.sin(S.t * 8) > 0) c.fillStyle = RED; c.beginPath(); c.arc(X(o.x), X(o.z), 7.5 * p, 0, TAU); c.fill(); c.fillStyle = INK; c.font = `700 ${12 * p}px "Barlow Condensed",sans-serif`; c.fillText(o.key, X(o.x), X(o.z) + p * .5); }
    for (const u of S.units) if (u.alive && u.show) { const s = (u.men ? 2.6 : 3.4) * p, x = X(u.x), y = X(u.z); c.fillStyle = INK; c.fillRect(x - s - p, y - s - p, 2 * s + 2 * p, 2 * s + 2 * p); c.fillStyle = g.sel.has(u) ? PAPER : SIDES[u.team].color; c.fillRect(x - s, y - s, 2 * s, 2 * s); }
    for (const q of this.pings) { q.t += .1; c.strokeStyle = q.c; c.lineWidth = 2 * p; c.globalAlpha = 1 - q.t / 1.6; c.beginPath(); c.arc(X(q.x), X(q.z), (3 + q.t * 11) * p, 0, TAU); c.stroke(); } c.globalAlpha = 1; this.pings = this.pings.filter(q => q.t < 1.6);
    const P = [[0, 0], [V.cssW, 0], [V.cssW, V.cssH], [0, V.cssH]].map(([x, y]) => V.pick(x, y)); c.strokeStyle = PAPER; c.lineWidth = 1.4 * p; c.beginPath(); P.forEach(q => c.lineTo(X(q.x), X(q.z))); c.closePath(); c.stroke();
  }
}
