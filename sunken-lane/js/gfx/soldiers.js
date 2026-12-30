// Infantry. Scanned-and-tailored bodies (assets/men, built by tools/soldiers) driven by motion capture for legs, spine
// and falls, with both arms solved onto the weapon. Every pose is baked to one texture and drawn by instanced meshes.
import * as THREE from 'three';
import { patch, std, depthMat } from './shared.js';
import { lerp, clamp, TAU } from '../util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Quat = THREE.Quaternion, NB = 20, X0 = V(0, 0, 0), UP = V(0, 1, 0);
const PEL = 0, CH = 1, HD = 2, UL = 3, FL = 4, UR = 5, FR = 6, TL = 7, SL = 8, TR_ = 9, SR = 10, GUN = 11, FTL = 12, FTR = 13, HL = 14, HR = 15, SP = 16, NK = 17, CL = 18, CR = 19;
const HEAD = { [PEL]: 'pelvis', [CH]: 'spine_03', [HD]: 'head', [UL]: 'upperarm_l', [FL]: 'lowerarm_l', [UR]: 'upperarm_r', [FR]: 'lowerarm_r', [TL]: 'thigh_l', [SL]: 'calf_l', [TR_]: 'thigh_r', [SR]: 'calf_r', [FTL]: 'foot_l', [FTR]: 'foot_r', [HL]: 'hand_l', [HR]: 'hand_r', [SP]: 'spine_01', [NK]: 'neck_01', [CL]: 'clavicle_l', [CR]: 'clavicle_r' };
const PAR = { [SP]: PEL, [CH]: SP, [NK]: CH, [HD]: NK, [CL]: CH, [CR]: CH, [UL]: CL, [UR]: CR, [FL]: UL, [FR]: UR, [HL]: FL, [HR]: FR, [TL]: PEL, [TR_]: PEL, [SL]: TL, [SR]: TR_, [FTL]: SL, [FTR]: SR }, ORDER = [SP, CH, NK, HD, CL, CR, UL, UR, FL, FR, HL, HR, TL, TR_, SL, SR, FTL, FTR];
const MO = [PEL, SP, CH, NK, HD, UL, FL, HL, UR, FR, HR, TL, SL, FTL, TR_, SR, FTR];
const eul = (r, q = new Quat()) => q.setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), rotv = (v, q) => v.clone().applyQuaternion(q);
const basis = (d, ref) => { const y = d.clone().normalize(), z = ref.clone().addScaledVector(y, -ref.dot(y)).normalize(), x = y.clone().cross(z); return new Quat().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
const turn = (d0, r0, d1, r1) => basis(d1, r1).multiply(basis(d0, r0).invert());

// ---- hand-made poses for the moments nobody filmed: aiming, prone, serving a gun, hanging from a parachute
const base = { p: [0, .93, 0], pr: [0, 0, 0], c: [.06, 0, 0], h: [0, 0, 0], w: [-.1, 1.1, .2], wr: [.5, .75, 0], fl: [.12, 0, .1], fr: [-.12, 0, -.1], kl: [.15, 0, 1], kr: [-.15, 0, 1], gl: null, gr: null, el: [.6, -1, -.3], er: [-.6, -1, -.3], tl: 0, tr: 0, aim: 0, kick: 0 }, P = o => ({ ...base, ...o });
const mixPose = (a, b, t) => { const r = {}; for (const k in base) { const x = a[k], y = b[k]; r[k] = x == null || y == null ? (t < .5 ? x : y) : Array.isArray(x) ? x.map((v, i) => lerp(v, y[i], t)) : lerp(x, y, t); } return r; };
const aimS = P({ p: [0, .91, -.02], pr: [.04, -.62, 0], c: [.16, .16, 0], h: [.3, .5, .2], aim: 1, fl: [.15, 0, .27], fr: [-.17, 0, -.22], er: [-1, -.45, -.1], el: [.35, -1, 0] });
const kneel = P({ p: [0, .5, -.12], pr: [.1, -.5, 0], c: [.2, .12, 0], h: [.26, .42, .2], aim: 1, fl: [.15, 0, .3], fr: [-.15, .06, -.42], kl: [.1, .3, 1], kr: [-.35, -.6, .5], tr: 1.1, er: [-1, -.45, -.1], el: [.35, -1, 0] });
const prone = P({ p: [0, .17, -.45], pr: [1.42, 0, 0], c: [-.24, 0, 0], h: [-.92, .06, .16], w: [-.13, .3, .33], wr: [0, 0, 0], fl: [.3, .02, -1.28], fr: [-.28, .02, -1.24], kl: [1, .1, 0], kr: [-1, .1, 0], el: [1, -.8, 0], er: [-1, -.8, 0], tl: 1.35, tr: 1.35 });
const gunner = P({ p: [0, .2, -.95], pr: [1.2, 0, 0], c: [-.35, 0, 0], h: [-.7, 0, 0], w: [0, -3, 0], gl: [.07, .4, -.2], gr: [-.06, .4, -.24], fl: [.36, .02, -1.72], fr: [-.38, .02, -1.66], kl: [1, .1, 0], kr: [-1, .1, 0], el: [1, -.6, 0], er: [-1, -.6, 0], tl: 1.35, tr: 1.35 });
const crew = P({ p: [0, .46, -.1], pr: [.22, 0, 0], c: [.26, 0, 0], h: [-.1, .3, 0], w: [-.12, .76, .2], wr: [.45, .8, 0], fl: [.16, 0, .26], fr: [-.14, .06, -.42], kl: [.1, .3, 1], kr: [-.35, -.6, .5], tr: 1.1 });
const lieF = P({ p: [0, .14, .4], pr: [1.5, -.1, 0], c: [-.02, .12, .05], h: [.1, .75, 0], w: [-.5, .05, 1.0], wr: [.02, .5, 1.5], gl: [.52, .06, .95], gr: [-.3, .06, 1.26], fl: [.2, .02, -.42], fr: [-.28, .02, -.34], kl: [.8, .1, 0], kr: [-1, .2, 0], el: [1, .1, 0], er: [-1, .1, 0], tl: 1.35, tr: 1.35 });
const air = P({ p: [0, .9, 0], pr: [-.5, .2, .3], c: [-.35, .3, 0], h: [-.3, .2, 0], w: [.7, 1.3, .3], wr: [1, 1, 0], gl: [.6, 1.5, .1], gr: [-.65, 1.35, -.1], fl: [.35, .35, .35], fr: [-.3, .2, -.4], el: [0, 1, -.5], er: [0, 1, -.5], tl: .6, tr: .9 });
// vehicle crews: hips on a seat .45 m up, driving, or standing behind a pintle gun or in an open hatch
const sit = P({ p: [0, .5, 0], pr: [-.1, 0, 0], c: [.16, 0, 0], h: [.02, .2, 0], w: [-.02, .74, .37], wr: [-1.36, 0, 0], fl: [.12, 0, .44], fr: [-.12, 0, .46], kl: [.12, .8, 1], kr: [-.12, .8, 1], el: [.8, -1, -.2], er: [-.8, -1, -.2] }), drive = P({ p: [0, .5, 0], pr: [-.14, 0, 0], c: [.12, 0, 0], h: [.06, 0, 0], w: [0, -3, 0], gl: [.17, .95, .42], gr: [-.17, .95, .42], fl: [.12, .02, .52], fr: [-.12, .02, .5], kl: [.12, .8, 1], kr: [-.12, .8, 1], el: [.7, -1, 0], er: [-.7, -1, 0] });
const mount = P({ p: [0, .94, -.02], pr: [.06, 0, 0], c: [.1, 0, 0], h: [-.06, 0, 0], w: [0, -3, 0], gl: [.07, 1.3, .42], gr: [-.07, 1.3, .42], fl: [.15, 0, .16], fr: [-.16, 0, -.16], el: [.9, -.7, 0], er: [-.9, -.7, 0] }), hatch = P({ p: [0, .94, 0], pr: [0, 0, 0], c: [.12, 0, 0], h: [.02, 0, 0], w: [0, -3, 0], gl: [.27, 1.06, .2], gr: [-.27, 1.06, .2], fl: [.12, 0, .05], fr: [-.12, 0, -.05], el: [.8, .1, -.9], er: [-.8, .1, -.9] });
const rec = (a, k) => a.aim ? { ...a, kick: k * .022, c: [a.c[0] - .03 * k, a.c[1], a.c[2]] } : { ...a, w: [a.w[0], a.w[1] + .006 * k, a.w[2] - .025 * k] };
// weapon carried across the chest, in rest-pose space so it rides with the torso
const PORT = [[-.13, 1.13, .25], [-.62, .95, .1]], LOW = [[-.13, 1.1, .23], [.52, .72, 0]], LEFTY = [[.24, .98, .02], [.42, .1, .1]], TRAIL = [[0, 0, 0], [0, 0, 0]];

class Skeleton {
  constructor(J, M) { // J: rest joints in an arms-out pose. M: motion file
    this.M = M; const j = n => V(...J[n]); this.H = []; for (const b in HEAD) this.H[b] = j(HEAD[b]); const H = this.H; this.leg = (H[TL].distanceTo(H[SL]) + H[SL].distanceTo(H[FTL])) / .867;
    this.L = {}; for (const [a, b, c] of [[UL, FL, HL], [UR, FR, HR], [TL, SL, FTL], [TR_, SR, FTR]]) { const ch = H[c].clone().sub(H[a]).normalize(), e = H[b].clone().sub(H[a]), pole = a === TL || a === TR_ ? V(0, 0, 1) : e.addScaledVector(ch, -e.dot(ch)).normalize(); this.L[a] = { a: H[b].distanceTo(H[a]), b: H[c].distanceTo(H[b]), da: H[b].clone().sub(H[a]), db: H[c].clone().sub(H[b]), pole }; }
    this.G = {}; for (const [h, s] of [[HL, 'l'], [HR, 'r']]) { const k = j('middle_01_' + s), n = V(...J['palm_' + s]); this.G[h] = { k: k.clone().sub(H[h]), n, c: k.clone().addScaledVector(n, .034).sub(H[h]) }; }
  }
  fk(s) { const X = s.X = []; X[PEL] = s.P.clone(); for (const b of ORDER) { const p = PAR[b]; X[b] = rotv(this.H[b].clone().sub(this.H[p]), s.Q[p]).add(X[p]); } return s; }
  chain(s, a, m, e, T, pole) { // two-bone solve from joint a to target T
    const L = this.L[a], S = s.X[a], D = T.clone().sub(S), d = clamp(D.length(), .1, L.a + L.b - .003); D.normalize(); const x = (L.a * L.a - L.b * L.b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L.a * L.a - x * x)), pp = pole.clone().addScaledVector(D, -pole.dot(D)).normalize(), K = S.clone().addScaledVector(D, x).addScaledVector(pp, h), E = S.clone().addScaledVector(D, d);
    s.Q[a] = turn(L.da, L.pole, K.clone().sub(S), pp); s.Q[m] = turn(L.db, L.pole, E.clone().sub(K), pp); s.X[m] = K; s.X[e] = E;
  }
  arm(s, side, T, Qh, pole) { // hand to T; the collarbone gives a little and the forearm shares the twist
    const [c, a, m, e] = side > 0 ? [CL, UL, FL, HL] : [CR, UR, FR, HR]; s.Q[c] = s.Q[CH].clone(); const sh = () => { s.X[c] = rotv(this.H[c].clone().sub(this.H[CH]), s.Q[CH]).add(s.X[CH]); s.X[a] = rotv(this.H[a].clone().sub(this.H[c]), s.Q[c]).add(s.X[c]); }; sh();
    const q = new Quat().setFromUnitVectors(rotv(this.L[a].da, s.Q[CH]).normalize(), T.clone().sub(s.X[a]).normalize()); s.Q[c].premultiply(new Quat().slerp(q, .2)); sh(); this.chain(s, a, m, e, T, pole); s.Q[e] = Qh ? Qh.clone() : s.Q[m].clone();
    if (Qh) { const ax = this.L[a].db.clone().normalize(), r = s.Q[m].clone().invert().multiply(Qh), t = 2 * Math.atan2(V(r.x, r.y, r.z).dot(ax), r.w), w = Math.atan2(Math.sin(t), Math.cos(t)); s.Q[m].multiply(new Quat().setFromAxisAngle(ax, w * .5)); }
  }
  grip(s, side, at, pole, tight) { // close a hand round the weapon at a point on it
    const h = side > 0 ? HL : HR, G = this.G[h], q = s.gq, n = rotv(side > 0 ? V(-.3, .93, .1) : V(.94, .24, .1), q), k = rotv(side > 0 ? V(-.5, .06, .86) : V(.12, tight ? -.55 : -.32, .9), q), Q = turn(G.k, G.n, k, n); this.arm(s, side, rotv(V(...at), q).add(s.gp).sub(rotv(G.c, Q)), Q, pole);
  }
  pose(o) {
    const s = { Q: [], P: V(o.p[0], o.p[1] * this.leg, o.p[2]) }, Q = s.Q; Q[PEL] = eul(o.pr); const half = new Quat().slerp(eul(o.c), .45), hd = eul(o.h); Q[SP] = Q[PEL].clone().multiply(half); Q[CH] = Q[PEL].clone().multiply(eul(o.c)); Q[NK] = Q[CH].clone().multiply(new Quat().slerp(hd, .45)); Q[HD] = Q[CH].clone().multiply(hd); for (const b of [CL, CR, UL, UR, FL, FR, HL, HR, TL, TR_, SL, SR, FTL, FTR]) Q[b] = Q[CH].clone(); this.fk(s);
    for (const [a, m, e, f, k, t, sd] of [[TL, SL, FTL, o.fl, o.kl, o.tl, 1], [TR_, SR, FTR, o.fr, o.kr, o.tr, -1]]) { this.chain(s, a, m, e, V(f[0], f[1] + .0943, f[2]), V(...k)); Q[e] = eul([t, clamp(o.pr[1], -1, 1) * .55 + sd * .16, 0]); }
    if (o.aim) { s.gq = new Quat(); const b = s.X[CH].clone().add(rotv(V(-.135, 1.452, .075).sub(this.H[CH]), Q[CH])); s.gp = b.add(V(0, .045, .34 - o.kick)); } else { s.gq = eul(o.wr); s.gp = V(...o.w); }
    const el = V(...o.el), er = V(...o.er); if (o.gl) this.arm(s, 1, V(...o.gl), null, el); else this.grip(s, 1, [0, -.012, .3], el); if (o.gr) this.arm(s, -1, V(...o.gr), null, er); else this.grip(s, -1, [0, -.02, -.02], er); return s;
  }
  mo(name, f) { // one motion-capture frame
    const M = this.M, c = M.clips[name], i = c.at + (Math.round(f) % c.n + c.n) % c.n, W = 3 + 17 * 4, D = M.D, o = i * W, s = { Q: [], P: V(D[o] / 8192, D[o + 1] / 8192, D[o + 2] / 8192).multiplyScalar(this.leg) }; MO.forEach((b, k) => { const q = o + 3 + k * 4; s.Q[b] = new Quat(D[q + 1], D[q + 2], D[q + 3], D[q]).normalize(); }); s.Q[CL] = s.Q[CH].clone(); s.Q[CR] = s.Q[CH].clone(); return this.fk(s);
  }
  carry(s, [p, r], sway = [0, 0, 0]) { s.gq = s.Q[CH].clone().multiply(eul(r.map((v, i) => v + sway[i]))); s.gp = rotv(V(...p).sub(this.H[CH]), s.Q[CH]).add(s.X[CH]); return s; }
  hold(s, l = 1, r = 1) { const el = rotv(V(.8, -.8, -.4), s.Q[CH]), er = rotv(V(-.8, -.7, -.5), s.Q[CH]); if (l) this.grip(s, 1, [0, -.012, .3], el); if (r) this.grip(s, -1, [0, -.02, -.02], er, 1); return s; }
  crouch(s, dy, lean) { // bend a run: lower hips, keep the feet, fold the back, keep the eyes up
    const kn = [], an = []; for (const [a, m, e] of [[TL, SL, FTL], [TR_, SR, FTR]]) { an.push(s.X[e].clone()); kn.push(s.X[m].clone().sub(s.X[a].clone().lerp(s.X[e], .5)).add(V(0, .02, .12))); } const f = (b, a) => s.Q[b].premultiply(new Quat().setFromAxisAngle(V(1, 0, 0), a)); s.P.y -= dy; s.P.z -= .05; f(PEL, lean * .4); f(SP, lean * .75); f(CH, lean); f(NK, lean * .55); f(HD, lean * .1); s.Q[CL] = s.Q[CH].clone(); s.Q[CR] = s.Q[CH].clone(); this.fk(s);
    [[TL, SL, FTL], [TR_, SR, FTR]].forEach(([a, m, e], i) => { const q = s.Q[e]; this.chain(s, a, m, e, an[i], kn[i]); s.Q[e] = q; }); return s;
  }
  mix(a, b, t) { t = clamp(t); t = t * t * (3 - 2 * t); const s = { Q: a.Q.map((q, i) => q && b.Q[i] ? q.clone().slerp(b.Q[i], t) : q), P: a.P.clone().lerp(b.P, t) }; const g = a.gq || b.gq; if (g) { s.gq = g.clone().slerp(b.gq || g, t); s.gp = (a.gp || b.gp).clone().lerp(b.gp || a.gp, t); } return this.fk(s); }
  drop(s, from, to, t) { const k = clamp(t), e = k * k; s.gq = from.gq.clone().slerp(to.q, k); s.gp = from.gp.clone().lerp(to.p, k); s.gp.y = lerp(from.gp.y, to.p.y, e); return s; }
  write(s, D, row) { const m = new THREE.Matrix4(); for (let b = 0; b < NB; b++) { if (b === GUN) m.compose(s.gp || V(0, -9, 0), s.gq || new Quat(), V(1, 1, 1)); else { m.makeRotationFromQuaternion(s.Q[b]); const t = s.X[b].clone().sub(rotv(this.H[b], s.Q[b])); m.setPosition(t); } const e = m.elements, q = (row * NB * 3 + b * 3) * 4; for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) D[q + r * 4 + j] = e[j * 4 + r]; } }
}

const sn = Math.sin; // clip: [frames, frames per second, pose at frame i of n, loops]
const CLIPS = {
  idle: [77, 30, (S, i, n) => S.hold(S.carry(S.mo('rest', i), LOW, [sn(i / n * TAU) * .02, 0, 0])), 1],
  stand: [1, 24, S => S.pose(aimS)], ready: [124, 30, (S, i, n) => S.hold(S.carry(S.mo('ready', i), LOW)), 1],
  kneel: [30, 24, (S, i, n) => { const a = sn(i / n * TAU) * .008; return S.pose({ ...kneel, c: [kneel.c[0] + a, kneel.c[1], 0] }); }, 1], prone: [1, 24, S => S.pose(prone)], gunner: [1, 24, S => S.pose(gunner)], crew: [36, 24, (S, i, n) => S.pose({ ...crew, h: [-.1, .3 + sn(i / n * TAU) * .4, 0], c: [.26 + sn(i / n * TAU * 2) * .02, 0, 0] }), 1],
  run: [22, 30, (S, i, n) => S.hold(S.carry(S.mo('run', i), PORT, [0, sn(i / n * TAU) * .1, sn(i / n * TAU * 2) * .05])), 1], sprint: [21, 30, (S, i, n) => S.hold(S.carry(S.mo('run2', i), PORT, [.1, sn(i / n * TAU) * .12, 0])), 1],
  crouch: [22, 30, (S, i, n) => S.hold(S.carry(S.crouch(S.mo('run', i), .17, .5), [[-.12, 1.13, .3], [-1.0, .75, 0]], [0, sn(i / n * TAU) * .08, 0])), 1],
  crawl: [34, 30, (S, i) => { const s = S.mo('crawl', i); s.gp = s.X[HR].clone().add(V(.02, -.03, .06)); s.gq = eul([.04, .12, .5]); return s; }, 1],
  work: [72, 30, (S, i) => { const s = S.mo('dig', i), a = s.X[HL], b = s.X[HR], up = a.y > b.y ? a : b, lo = up === a ? b : a, d = lo.clone().sub(up).normalize(); s.gq = new Quat().setFromRotationMatrix(new THREE.Matrix4().lookAt(d, X0, V(0, 1, .2))); s.gp = up.clone().lerp(lo, .4); const m = lo.clone().sub(up), L = m.length(), P = (h, t) => rotv(V(0, 0, t), s.gq).add(s.gp); const arm = (sd, t) => { const G = S.G[sd > 0 ? HL : HR], n = rotv(V(sd * -.5, sd > 0 ? .8 : -.7, 0), s.gq), k = rotv(V(-sd * .3, 0, sd > 0 ? .9 : .5), s.gq), Q = turn(G.k, G.n, k, n); S.arm(s, sd, P(0, t).sub(rotv(G.c, Q)), Q, rotv(V(sd, -.5, -.5), s.Q[CH])); }; arm(up === a ? 1 : -1, -.4 * L); arm(up === a ? -1 : 1, .6 * L); return s; }, 1],
  chute: [40, 24, (S, i, n) => { const a = sn(i / n * TAU) * .06; return S.pose(P({ p: [0, .9, 0], pr: [a, 0, a], c: [.05, 0, 0], h: [.25, 0, 0], w: [0, -3, 0], gl: [.22, 1.9, .06], gr: [-.22, 1.9, .06], fl: [.1, .06, .12 + a], fr: [-.1, .02, .02 - a], el: [1, .1, 0], er: [-1, .1, 0], tl: .5, tr: .5 })); }, 1],
  sit: [120, 24, (S, i, n) => { const a = i / n * TAU; return S.pose({ ...sit, h: [.04 + sn(a * 2) * .05, sn(a) * .55, 0], c: [.16 + sn(a * 3) * .02, sn(a) * .06, sn(a * 2) * .02] }); }, 1],
  drive: [60, 24, (S, i, n) => { const a = i / n * TAU, d = sn(a) * .03; return S.pose({ ...drive, gl: [.17, .95 + d, .42], gr: [-.17, .95 - d, .42], h: [.06, sn(a) * .22, 0] }); }, 1],
  mount: [60, 24, (S, i, n) => { const a = i / n * TAU; return S.pose({ ...mount, h: [-.06, sn(a) * .12, 0], c: [.1 + sn(a * 2) * .015, 0, 0] }); }, 1],
  hatch: [120, 24, (S, i, n) => { const a = i / n * TAU; return S.pose({ ...hatch, h: [.02 + sn(a * 2) * .05, sn(a) * .8, 0], c: [.12, sn(a) * .16, 0] }); }, 1],
  kfire: [6, 24, (S, i, n) => S.pose(rec(kneel, sn(i / (n - 1) * Math.PI)))], sfire: [6, 24, (S, i, n) => S.pose(rec(aimS, sn(i / (n - 1) * Math.PI)))], pfire: [6, 24, (S, i, n) => S.pose(rec(prone, sn(i / (n - 1) * Math.PI)))], gfire: [4, 24, (S, i, n) => S.pose({ ...gunner, gl: [.07, .4 + .01 * sn(i / n * TAU), -.2], h: [-.7 + .02 * sn(i / n * TAU), 0, 0] }), 1],
  throw: [44, 48, (S, i, n) => { const k = i / (n - 1), s = S.hold(S.carry(S.mo('throw', 4 + k * 50), LEFTY), 1, 0); return k < .14 ? S.mix(S.pose(kneel), s, k / .14) : k > .84 ? S.mix(s, S.pose(kneel), (k - .84) / .16) : s; }],
  dieB: [35, 30, (S, i) => { const f = S.hold(S.carry(S.mo('back', 0), LOW)), s = S.mo('back', i); if (i < 5) return S.mix(f, S.drop(s, f, { q: eul([.02, 1.9, 1.5]), p: V(.55, .05, .2) }, i / 18), i / 5); return S.drop(s, f, { q: eul([.02, 1.9, 1.5]), p: V(.55, .05, .2) }, i / 18); }],
  dieF: [38, 30, (S, i) => { const f = S.hold(S.carry(S.mo('tumble', 0), PORT)), q = i < 27 ? S.mo('tumble', i) : S.mo('tumble', 27), L = S.pose({ ...lieF, p: [0, .14, 2.0], gl: [.52, .06, 2.5], gr: [-.3, .06, 2.8], fl: [.2, .02, 1.16], fr: [-.28, .02, 1.24], w: [-.5, .05, 2.4] }); let s = i < 4 ? S.mix(f, q, i / 4) : q; if (i > 24) s = S.mix(s, L, (i - 24) / 13); return S.drop(s, f, { q: eul([.02, .5, 1.5]), p: V(-.5, .05, 2.3) }, i / 24); }],
  dieS: [54, 36, (S, i) => { const f = S.pose(kneel), a = S.mo('crumple', Math.min(45, 6 + i)), L = S.mo('lie', 0); a.gq = L.gq = f.gq; a.gp = L.gp = f.gp; let s = i < 9 ? S.mix(f, a, i / 9) : a; if (i > 26) s = S.mix(s, L, (i - 26) / 27); return S.drop(s, f, { q: eul([.03, -.8, 1.5]), p: V(-.55, .05, .35) }, i / 22); }],
  dieP: [16, 24, (S, i, n) => S.pose(mixPose(prone, { ...prone, p: [0, .15, -.45], pr: [1.5, .06, .06], c: [-.02, .08, .05], h: [.02, .8, .05], w: [-.16, .06, .42], wr: [.02, .1, 1.3], gl: [.36, .06, .34], gr: [-.3, .06, .3] }, (t => t * t * (3 - 2 * t))(i / (n - 1))))],
  air: [8, 24, (S, i, n) => { const a = sn(i / n * TAU) * .15; return S.pose({ ...air, gl: [.6, 1.5 + a, .1], fr: [-.3, .2 + a, -.4] }); }, 1]
};
export const clip = {}; let ROWS = 0; for (const k in CLIPS) { const [n, fps, , loop] = CLIPS[k]; clip[k] = { at: ROWS, n, fps, loop: !!loop }; ROWS += n + 1; }
clip.run.v = 3.97; clip.sprint.v = 4.71; clip.crouch.v = 3.97; clip.crawl.v = .75; // metres a second the filmed stride covers
export const frame = (k, t) => { const c = clip[k], f = c.loop ? ((t * c.fps) % c.n + c.n) % c.n : Math.min(c.n - 1.001, t * c.fps); return c.at + Math.max(0, f); };

const ARMS = { us: { rifle: 'garand', bolt: 'garand', smg: 'thompson', lmg: 'bar', gpmg: 'bar' }, ua: { smg: 'ppsh', lmg: 'dp', gpmg: 'dp' }, ru: { smg: 'ppsh', lmg: 'dp', gpmg: 'dp' }, it: { smg: 'beretta', lmg: 'breda', gpmg: 'breda' }, de: { smg: 'mp40', lmg: 'mg42', gpmg: 'mg42' }, jp: { smg: 'type100', lmg: 't96', gpmg: 't96' }, fr: { smg: 'thompson', lmg: 'fm', gpmg: 'fm' } }, ANY = { rifle: 'bolt', bolt: 'bolt', atr: 'atr', charge: 'charge', rocket: 'bazooka', schreck: 'schreck', spade: 'spade' };
export const gunOf = (w, nat) => ARMS[nat]?.[w] || ANY[w] || null;

// ---- files
const URL_ = f => new URL('../../assets/men/' + f, import.meta.url).href, cache = new Map(), once = (k, f) => { if (!cache.has(k)) cache.set(k, f().catch(e => { cache.delete(k); throw e; })); return cache.get(k); };
async function blob(name) { // binary kept as base64 text, because some hosts only hand out unknown file types as downloads
  const r = await fetch(URL_(name + '.json')); if (!r.ok) throw new Error(`Could not load ${name}`); const s = atob((await r.json()).b64), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); const b = u.buffer, n = new DataView(b).getUint32(0, true); return { h: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), b, o: 4 + n }; }
const tl = new THREE.TextureLoader(); async function tex(f, srgb) { const t = await tl.loadAsync(URL_(f)); t.flipY = false; t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; }
const pack = name => once(name, async () => {
  const [{ h, b, o }, tC, tN, tM] = await Promise.all([blob(name), tex(name + '_c.webp', 1), tex(name + '_n.jpg'), tex(name + '_m.webp')]); let at = o; const nv = h.nv, take = (T, n) => { const a = new T(b, at, n); at += Math.ceil(a.byteLength / 4) * 4; return a; }, A = (T, k, norm) => new THREE.BufferAttribute(take(T, nv * k), k, norm);
  const at_ = { position: A(Int16Array, 3, false), normal: A(Int8Array, 3, true), uv: A(Uint16Array, 2, true), bI: A(Uint8Array, 4, false), bW: A(Uint8Array, 4, true) }, sets = {}; for (const k in h.sets) sets[k] = h.sets[k].map(n => new THREE.BufferAttribute(take(Uint16Array, n * 3), 1)); return { J: h.J, at: at_, sets, U: { tC: { value: tC }, tN: { value: tN }, tM: { value: tM } } };
});
const motion = () => once('motion', async () => { const { h, b, o } = await blob('motion'); return { ...h, D: new Int16Array(b.slice(o)) }; });

const SKIN = `attribute vec4 iP,iR,iA,bI,bW; uniform highp sampler2D tBones;
void acc(inout vec4 a,inout vec4 b,inout vec4 c,int x,int y,float w){ a+=w*texelFetch(tBones,ivec2(x,y),0); b+=w*texelFetch(tBones,ivec2(x+1,y),0); c+=w*texelFetch(tBones,ivec2(x+2,y),0); }
void at(inout vec4 a,inout vec4 b,inout vec4 c,float fr,float w){ int y=int(fr); float f=fract(fr); for(int i=0;i<4;i++){ float k=bW[i]*w; if(k<.004) continue; int x=int(bI[i]+.5)*3; if(f>.02){ acc(a,b,c,x,y,k*(1.-f)); acc(a,b,c,x,y+1,k*f); } else acc(a,b,c,x,y,k); } }
void skin(out vec4 a,out vec4 b,out vec4 c){ a=b=c=vec4(0.); at(a,b,c,iA.x,1.-iA.z); if(iA.z>.01) at(a,b,c,iA.y,iA.z); }
mat3 iRot(){ float c=cos(iP.w),s=sin(iP.w),cx=cos(iR.x),sx=sin(iR.x),cz=cos(iR.y),sz=sin(iR.y); return mat3(c,0.,-s,0.,1.,0.,s,0.,c)*mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx)*mat3(cz,sz,0.,-sz,cz,0.,0.,0.,1.); }`;
const POS = 'vec4 p4=vec4(position/8192.,1.); transformed=iP.xyz+iRot()*(vec3(dot(ka,p4),dot(kb,p4),dot(kc,p4))*iR.z);';
export class Troops {
  constructor(scene, max = 128) { this.scene = scene; this.max = max; this.sets = {}; this.rows = {}; this.eye = V(0, 40, 0); this.k = 1; this.U = { tBones: { value: null } }; this.mats = {}; this.dep = depthMat({ uniforms: this.U, vpars: SKIN, vpos: 'vec4 ka,kb,kc; skin(ka,kb,kc); ' + POS }); this.dep.side = THREE.DoubleSide; this.busy = new Map(); }
  mat(name, U) {
    if (this.mats[name]) return this.mats[name]; const gun = name === 'arms', m = std({ side: THREE.DoubleSide }); return this.mats[name] = patch(m, {
      uniforms: { ...U, ...this.U }, defines: gun ? '#define ARMS\n' : '', vpars: SKIN + ' varying vec2 vT; varying vec3 vON; varying mat3 vNM; varying float vTint;',
      vnor: 'vec4 ka,kb,kc; skin(ka,kb,kc); mat3 rr=iRot()*mat3(ka.x,kb.x,kc.x,ka.y,kb.y,kc.y,ka.z,kb.z,kc.z); vT=uv; vON=normal; vNM=normalMatrix*rr; objectNormal=rr*normal; vTint=iR.w;', vpos: POS,
      fpars: 'uniform sampler2D tC,tN,tM; varying vec2 vT; varying vec3 vON; varying mat3 vNM; varying float vTint; vec3 mk;\n',
      color: `mk=texture2D(tM,vT).rgb; diffuseColor.rgb=texture2D(tC,vT).rgb;
#ifndef ARMS
 float cl=1.-mk.b; diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.80,.82,.86),vec3(1.16,1.12,1.02),fract(vTint*7.3)),cl*uNoise); diffuseColor.rgb*=mix(1.,mix(.72,1.12,fract(vTint*3.7)),mk.b);
#endif`, surf: `roughnessFactor=mk.g;
#ifdef ARMS
 metalnessFactor=mk.b;
#endif`, normal: 'normal=normalize(vNM*normalize(mix(vON,texture2D(tN,vT).xyz*2.-1.,uNrm)))*faceDirection; { vec3 vw=normalize(vViewPosition); float nv=dot(normal,vw); if(nv<.12) normal=normalize(normal+vw*(.12-nv)); }',
      light: `reflectedLight.indirectDiffuse*=mk.r; reflectedLight.indirectSpecular*=mk.r; reflectedLight.directDiffuse*=.55+.45*mk.r;
#ifndef ARMS
 { float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.); reflectedLight.indirectDiffuse*=1.+(1.-mk.b)*.7*pow(1.-nv,3.); float wr=clamp((dot(normal,uSunV)+.5)/1.5,0.,1.); reflectedLight.directDiffuse+=uSSS*mk.b*diffuseColor.rgb*vec3(1.05,.34,.2)*wr*(.3+.7*gSh)*uSunCol*.5; }
#endif
` });
  }
  mk(key, attrs, lods, mat) {
    this.sets[key] = lods.map((ix, i) => { const G = new THREE.InstancedBufferGeometry(); for (const k in attrs) G.setAttribute(k, attrs[k]); G.setIndex(ix); const I = {}; for (const k of ['iP', 'iR', 'iA']) { const a = I[k] = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); } G.instanceCount = 0; G._maxInstanceCount = Infinity; const m = new THREE.Mesh(G, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.dep; m.visible = false; this.scene.add(m); return { G, m, I, n: 0, max: this.max }; });
  }
  bake(J) { // bone matrices for this build of man; everyone shares one texture, stacked by skeleton
    const id = J.head.join(); if (this.rows[id] !== undefined) return this.rows[id]; const S = new Skeleton(J, this.M), D = new Float32Array(NB * 3 * 4 * ROWS), old = this.D, at = old ? old.length / (NB * 12) : 0; for (const k in CLIPS) { const [n, , f, loop] = CLIPS[k], a = clip[k].at; for (let i = 0; i < n; i++) S.write(f(S, i, n), D, a + i); D.copyWithin((a + n) * NB * 12, (loop ? a : a + n - 1) * NB * 12, ((loop ? a : a + n - 1) + 1) * NB * 12); }
    if (old) { this.D = new Float32Array(old.length + D.length); this.D.set(old); this.D.set(D, old.length); } else this.D = D; this.U.tBones.value?.dispose(); const t = this.U.tBones.value = new THREE.DataTexture(this.D, NB * 3, this.D.length / (NB * 12), THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return this.rows[id] = at;
  }
  async ensure(nats) {
    await Promise.all([...nats].map(n => { if (!this.busy.has(n)) this.busy.set(n, (async () => { const [M, arms, b] = await Promise.all([motion(), pack('arms'), pack(n)]); this.M = M; this.off ??= {}; this.off[n] = this.bake(b.J); if (!this.sets.wbolt) for (const k in arms.sets) if (!this.sets['w' + k]) this.mk('w' + k, arms.at, arms.sets[k], this.mat('arms', arms.U)); this.mk('b_' + n, b.at, b.sets[n], this.mat(n, b.U)); })().catch(e => { this.busy.delete(n); throw e; })); return this.busy.get(n); }));
  }
  meshes() { return Object.values(this.sets).flatMap(s => s.map(l => l.m)); }
  begin() { for (const k in this.sets) for (const l of this.sets[k]) l.n = 0; }
  put(key, nat, x, y, z, hd, pitch, roll, size, seed, fr, prev, bl) {
    const S = this.sets[key]; if (!S) return; const e = this.eye, d = Math.sqrt((x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2) * this.k, s = S[d < 34 ? 0 : d < 120 ? 1 : 2]; if (s.n >= s.max) this.grow(s); const i = s.n++ * 4, o = this.off[nat] || 0, P = s.I.iP.array, R = s.I.iR.array, A = s.I.iA.array;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = hd; R[i] = pitch; R[i + 1] = roll; R[i + 2] = size; R[i + 3] = seed; A[i] = fr + o; A[i + 1] = prev + o; A[i + 2] = bl;
  }
  grow(s) { s.max *= 2; for (const k in s.I) { const a = new THREE.InstancedBufferAttribute(new Float32Array(s.max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); a.array.set(s.I[k].array); s.I[k] = a; s.G.setAttribute(k, a); } }
  end() { for (const k in this.sets) for (const s of this.sets[k]) { s.G.instanceCount = s.n; s.m.visible = s.n > 0; if (s.n) for (const a in s.I) { const t = s.I[a]; t.clearUpdateRanges(); t.addUpdateRange(0, s.n * 4); t.needsUpdate = true; } } }
}
