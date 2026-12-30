// Infantry. Poses are solved with two-bone IK, baked to a texture, and played back by one instanced mesh per army.
import * as THREE from 'three';
import { Kit, box, cyl, lathe, ell, limb, move, rot, scale, kitMat } from './kit.js';
import { depthMat, layers } from './shared.js';
import { lerp, clamp, TAU, rng } from '../util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), NB = 14, FPS = 24;
const J = { pelvis: V(0, .96, 0), chest: V(0, 1.08, 0), head: V(0, 1.47, 0), sL: V(.19, 1.4, 0), sR: V(-.19, 1.4, 0), hL: V(.1, .92, 0), hR: V(-.1, .92, 0) }, UA = .285, FA = .265, TH = .43, SH = .42;
const base = { p: [0, .93, 0], pr: [0, 0, 0], c: [.06, 0, 0], h: [0, 0, 0], w: [-.1, 1.1, .2], wr: [.5, .75, 0], fl: [.12, 0, .1], fr: [-.12, 0, -.1], kl: [.15, 0, 1], kr: [-.15, 0, 1], gl: null, gr: null, el: [.6, -1, -.3], er: [-.6, -1, -.3], tl: 0, tr: 0 };
const P = o => ({ ...base, ...o });
const mixPose = (a, b, t) => { const r = {}; for (const k in base) { const x = a[k], y = b[k]; r[k] = x == null || y == null ? (t < .5 ? x : y) : Array.isArray(x) ? x.map((v, i) => lerp(v, y[i], t)) : lerp(x, y, t); } return r; };

function solve(o) { // pose -> 14 bone matrices
  const M = Array.from({ length: NB }, () => new THREE.Matrix4()), E = new THREE.Euler(), m = new THREE.Matrix4(), about = (j, at, r, parent) => { E.set(r[0], r[1], r[2], 'YXZ'); const q = new THREE.Matrix4().makeRotationFromEuler(E); const L = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).multiply(q).multiply(new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z)); return parent ? parent.clone().multiply(L) : L; };
  M[0] = about(J.pelvis, V(...o.p), o.pr); M[1] = about(J.chest, J.chest, o.c, M[0]); M[2] = about(J.head, J.head, o.h, M[1]);
  E.set(o.wr[0], o.wr[1], o.wr[2], 'YXZ'); M[11] = new THREE.Matrix4().makeRotationFromEuler(E).setPosition(...o.w);
  const ik = (S, T, a, b, pole, rs, rj, sg, i0, i1) => { const D = T.clone().sub(S), d = clamp(D.length(), .12, a + b - .004); D.normalize(); const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), pp = pole.clone().addScaledVector(D, -pole.dot(D)).normalize(), K = S.clone().addScaledVector(D, x).addScaledVector(pp, h), H = S.clone().addScaledVector(D, d); const B = (A, C, rest) => { const y = A.clone().sub(C).normalize(), z = pp.clone().multiplyScalar(sg).addScaledVector(y, -pp.dot(y) * sg).normalize(), xx = y.clone().cross(z); return new THREE.Matrix4().makeBasis(xx, y, z).setPosition(A).multiply(new THREE.Matrix4().makeTranslation(-rest.x, -rest.y, -rest.z)); }; M[i0] = B(S, K, rs); M[i1] = B(K, H, rj); return H; };
  const hand = (g, z, x) => g ? V(...g) : V(x, -.035, z).applyMatrix4(M[11]);
  ik(J.sL.clone().applyMatrix4(M[1]), hand(o.gl, .36, .02), UA, FA, V(...o.el), J.sL, V(.19, 1.4 - UA, 0), -1, 3, 4); ik(J.sR.clone().applyMatrix4(M[1]), hand(o.gr, -.02, -.01), UA, FA, V(...o.er), J.sR, V(-.19, 1.4 - UA, 0), -1, 5, 6);
  const leg = (h, f, k, i, s, ft, tilt) => { const A = V(f[0], f[1] + .09, f[2]), H = ik(h.clone().applyMatrix4(M[0]), A, TH, SH, V(...k), h, V(s * .1, .92 - TH, 0), 1, i, i + 1); E.set(tilt, 0, 0); M[ft] = new THREE.Matrix4().makeRotationFromEuler(E).setPosition(H).multiply(m.makeTranslation(-s * .1, -.09, 0)).clone(); };
  leg(J.hL, o.fl, o.kl, 7, 1, 12, o.tl); leg(J.hR, o.fr, o.kr, 9, -1, 13, o.tr); return M;
}

// ---- pose library
const aimS = P({ p: [0, .91, -.02], pr: [.04, -.55, 0], c: [.1, .1, 0], h: [.02, .42, .12], w: [-.12, 1.36, .2], wr: [0, 0, 0], fl: [.16, 0, .26], fr: [-.16, 0, -.22] });
const kneel = P({ p: [0, .5, -.12], pr: [.1, -.45, 0], c: [.12, .1, 0], h: [.02, .32, .12], w: [-.11, .96, .16], wr: [0, 0, 0], fl: [.16, 0, .3], fr: [-.14, .06, -.42], kl: [.1, .3, 1], kr: [-.35, -.6, .5], tr: 1.1 });
const prone = P({ p: [0, .17, -.45], pr: [1.42, 0, 0], c: [-.2, 0, 0], h: [-1.02, 0, .08], w: [-.07, .3, .5], wr: [0, 0, 0], fl: [.26, .02, -1.28], fr: [-.24, .02, -1.24], kl: [1, .1, 0], kr: [-1, .1, 0], el: [1, -.7, 0], er: [-1, -.7, 0], tl: 1.4, tr: 1.4 });
const gunner = P({ p: [0, .2, -.95], pr: [1.2, 0, 0], c: [-.35, 0, 0], h: [-.75, 0, 0], w: [0, -3, 0], gl: [.07, .4, -.22], gr: [-.06, .4, -.26], fl: [.34, .02, -1.72], fr: [-.36, .02, -1.66], kl: [1, .1, 0], kr: [-1, .1, 0], el: [1, -.6, 0], er: [-1, -.6, 0], tl: 1.4, tr: 1.4 });
const crew = P({ p: [0, .46, -.1], pr: [.22, 0, 0], c: [.22, 0, 0], h: [-.12, .3, 0], w: [-.12, .74, .16], wr: [.55, .8, 0], fl: [.16, 0, .26], fr: [-.14, .06, -.42], kl: [.1, .3, 1], kr: [-.35, -.6, .5], tr: 1.1 });
const lieB = P({ p: [0, .13, -.42], pr: [-1.5, .12, .06], c: [-.04, .1, .06], h: [.1, .5, .1], w: [.62, .06, .1], wr: [.02, 1.9, 1.5], gl: [.66, .06, -.8], gr: [-.52, .05, -.52], fl: [.24, .01, .4], fr: [-.2, .02, .28], kl: [.7, .6, 0], kr: [-.5, 1, 0], el: [1, .2, 0], er: [-1, .2, 0], tl: -1, tr: -.8 });
const lieF = P({ p: [0, .14, .4], pr: [1.5, -.1, 0], c: [-.02, .12, .05], h: [.1, .7, 0], w: [-.5, .06, 1.0], wr: [.02, .5, 1.5], gl: [.52, .05, .95], gr: [-.3, .05, 1.28], fl: [.18, .02, -.42], fr: [-.26, .02, -.34], kl: [.8, .1, 0], kr: [-1, .2, 0], el: [1, .1, 0], er: [-1, .1, 0], tl: 1.4, tr: 1.4 });
const lieS = P({ p: [.32, .16, 0], pr: [.25, .3, -1.42], c: [.25, 0, -.05], h: [.2, 0, -.1], w: [.3, .06, .66], wr: [.02, 1.2, 1.5], gl: [.95, .06, .5], gr: [.72, .16, .52], fl: [-.12, .03, .42], fr: [-.42, .05, -.12], kl: [.4, .2, 1], kr: [.2, .4, 1], el: [0, .2, 1], er: [0, .6, 1], tl: .4, tr: .4 });
const runP = (f, low) => { const a = f * TAU, L = s => { const t = ((f + s) % 1 + 1) % 1; return t < .42 ? [lerp(.44, -.42, t / .42), 0, lerp(-.25, .6, t / .42)] : [lerp(-.42, .44, (t - .42) / .58), Math.sin((t - .42) / .58 * Math.PI) * (low ? .2 : .34), lerp(1.0, -.25, (t - .42) / .58)]; }, l = L(0), r = L(.5), bob = Math.abs(Math.sin(a + .6)) * .05; return P({ p: [Math.sin(a) * .02, (low ? .7 : .86) + bob, 0], pr: [low ? .42 : .2, Math.sin(a) * .13, 0], c: [low ? .38 : .14, -Math.sin(a) * .22, 0], h: [low ? -.6 : -.26, 0, 0], w: [-.1 + Math.sin(a) * .02, (low ? .82 : 1.05) + bob * .8, low ? .5 : .28], wr: [-.32, .95 + Math.sin(a) * .08, .1], fl: [.09, l[1], l[0]], fr: [-.09, r[1], r[0]], tl: l[2], tr: r[2] }); };
const crawlP = f => { const a = Math.sin(f * TAU); return { ...prone, p: [a * .05, .19, -.45], pr: [1.42, a * .12, 0], fl: [.3 + a * .08, .03, -1.15 + a * .2], fr: [-.3 + a * .08, .03, -1.15 - a * .2], w: [-.05, .24, .55 + a * .06], wr: [-.1, .5, 0] }; };
const keys = (K, f) => { let i = 0; while (i < K.length - 2 && f > K[i + 1][0]) i++; const [t0, a] = K[i], [t1, b] = K[i + 1]; let t = clamp((f - t0) / (t1 - t0)); t = t * t * (3 - 2 * t); return mixPose(a, b, t); };
const rec = (a, k) => ({ ...a, w: [a.w[0], a.w[1] + .012 * k, a.w[2] - .05 * k], wr: [a.wr[0] - .05 * k, a.wr[1], a.wr[2]], c: [a.c[0] - .05 * k, a.c[1], a.c[2]] });
const hit = P({ p: [0, .84, -.06], pr: [-.25, .15, .05], c: [-.3, .2, 0], h: [-.3, 0, 0], w: [.1, 1.05, .35], wr: [.3, 1.2, .4], gl: [.45, 1.2, .1], gr: [-.42, 1.05, .16], fl: [.14, 0, .2], fr: [-.12, 0, -.24] });
const buck = P({ p: [.02, .5, .08], pr: [.45, -.1, .05], c: [.4, 0, .1], h: [.4, .2, 0], w: [-.3, .45, .55], wr: [.3, .6, .6], gl: [.2, .55, .4], gr: [-.2, .5, .45], fl: [.16, 0, .1], fr: [-.16, .04, -.3], tr: .8 });
const air = P({ p: [0, .9, 0], pr: [-.5, .2, .3], c: [-.35, .3, 0], h: [-.3, .2, 0], w: [.7, 1.3, .3], wr: [1, 1, 0], gl: [.6, 1.5, .1], gr: [-.65, 1.35, -.1], fl: [.35, .35, .35], fr: [-.3, .2, -.4], el: [0, 1, -.5], er: [0, 1, -.5], tl: .6, tr: .9 });
const wind = P({ p: [0, .9, -.05], pr: [0, -.8, 0], c: [-.12, -.3, 0], h: [0, .9, 0], w: [.16, 1.05, .16], wr: [.4, .3, 0], gl: [.2, 1.03, .26], gr: [-.35, 1.42, -.42], fl: [.16, 0, .34], fr: [-.16, 0, -.26], er: [-.5, .3, -1] }), toss = P({ p: [0, .88, .1], pr: [.18, .3, 0], c: [.25, .3, 0], h: [-.1, -.4, 0], w: [.16, .95, .22], wr: [.5, .3, 0], gl: [.2, .93, .3], gr: [-.2, 1.62, .5], fl: [.16, 0, .36], fr: [-.16, .05, -.3], er: [-.6, .6, 0], tr: .5 });
const CLIPS = {
  idle: [36, f => { const a = Math.sin(f * TAU) * .012; return P({ p: [a, .925 + a * .3, 0], c: [.06 + a, a * 2, 0], h: [0, Math.sin(f * TAU) * .35, 0], w: [-.1, 1.09 + a, .2] }); }, 1], stand: [1, () => aimS], kneel: [24, f => { const a = Math.sin(f * TAU) * .008; return { ...kneel, c: [.12 + a, .1, 0], w: [-.11, .96 + a, .16] }; }, 1], prone: [1, () => prone], gunner: [1, () => gunner], crew: [24, f => ({ ...crew, h: [-.12, .3 + Math.sin(f * TAU) * .4, 0] }), 1],
  run: [18, f => runP(f, 0), 1], crouch: [20, f => runP(f, 1), 1], crawl: [28, crawlP, 1], kfire: [6, f => rec(kneel, Math.sin(f * Math.PI))], sfire: [6, f => rec(aimS, Math.sin(f * Math.PI))], pfire: [6, f => rec(prone, Math.sin(f * Math.PI))], gfire: [4, f => ({ ...gunner, gl: [.07, .4 + .012 * Math.sin(f * TAU), -.22], h: [-.75 + .03 * Math.sin(f * TAU), 0, 0] }), 1],
  throw: [22, f => keys([[0, kneel], [.32, wind], [.55, toss], [1, kneel]], f)], dieB: [20, f => keys([[0, aimS], [.22, hit], [.8, lieB], [1, lieB]], f)], dieF: [22, f => keys([[0, aimS], [.2, hit], [.55, buck], [.95, lieF], [1, lieF]], f)], dieS: [20, f => keys([[0, kneel], [.3, buck], [.9, lieS], [1, lieS]], f)], air: [8, f => { const a = Math.sin(f * TAU) * .15; return { ...air, gl: [.6, 1.5 + a, .1], fr: [-.3, .2 + a, -.4] }; }, 1]
};
export const clip = {};
export function bakeAnims() {
  let n = 0; for (const k in CLIPS) { clip[k] = { at: n, n: CLIPS[k][0], loop: !!CLIPS[k][2] }; n += CLIPS[k][0]; }
  const W = NB * 3, D = new Float32Array(W * n * 4); for (const k in CLIPS) { const [c, f, loop] = CLIPS[k]; for (let i = 0; i < c; i++) { const M = solve(f(c < 2 ? 0 : loop ? i / c : i / (c - 1))); M.forEach((m, b) => { const e = m.elements, q = ((clip[k].at + i) * W + b * 3) * 4; for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) D[q + r * 4 + j] = e[j * 4 + r]; }); } }
  const t = new THREE.DataTexture(D, W, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
export const frame = (k, t) => { const c = clip[k], f = c.loop ? (t * FPS) % c.n : Math.min(c.n - 1.001, t * FPS); return c.at + Math.max(0, f); };

function body(axis) {
  const K = new Kit(), jk = axis ? '#565c50' : '#73683f', tr = axis ? '#4b504a' : '#5e5236', web = axis ? '#1d1b18' : '#8a7f56', boot = axis ? '#1c1815' : '#4a3020', skin = '#b07d5c', hel = axis ? '#4a5046' : '#4b4d2d', cl = (c, f, k = 1.5) => ({ c, l: 'cloth', k, r: .96, f, crease: 60 });
  K.add(scale(move(lathe([[.02, .84], [.14, .86], [.155, .96], [.15, 1.06], [.1, 1.12]], 12), 0, 0, 0), 1.08, 1, .82), cl(tr, 0)); K.add(scale(lathe([[.05, 1.0], [.152, 1.02], [.158, 1.15], [.182, 1.3], [.172, 1.4], [.09, 1.47], [.05, 1.49]], 14), 1.12, 1, .78), cl(jk, 1)); if (axis) K.add(scale(lathe([[.17, .84], [.165, .9], [.155, 1.02], [.1, 1.05]], 12), 1.1, 1, .86), cl(jk, 0));
  K.add(scale(lathe([[.16, 1.0], [.166, 1.02], [.166, 1.05], [.16, 1.07]], 14), 1.12, 1, .8), { c: web, l: 'cloth', k: 2, r: .8, f: 0 }); for (const s of [1, -1]) { for (let i = 0; i < 2; i++) K.add(move(rot(box(.075, .09, .045, .012), 0, s * (.35 + i * .5), 0), s * (.07 + i * .075), 1.04, .135 - i * .045), { c: web, l: 'cloth', r: .8, f: 0 }); K.add(limb([s * .07, 1.06, .13], [s * .095, 1.42, .06], .016, .016, 5), { c: web, l: 'cloth', f: 1 }); K.add(limb([s * .05, 1.06, -.13], [s * .095, 1.43, -.05], .016, .016, 5), { c: web, l: 'cloth', f: 1 }); }
  if (axis) { K.add(move(cyl(.055, .055, .26, 10), -.13, .98, -.16), { c: '#4c4f3b', f: 0 }); K.add(move(box(.2, .2, .08, .03), .1, .95, -.16), cl('#74704f', 0)); K.add(move(box(.13, .2, .03, .01), .17, .93, -.06), cl('#2a2520', 0)); } else { K.add(move(box(.27, .3, .13, .04), 0, 1.24, -.19), cl('#7d734c', 1)); K.add(move(cyl(.06, .06, .34, 10, 'x', .02), 0, 1.42, -.19), cl('#5b5a37', 1)); K.add(move(box(.12, .15, .07, .03), .16, .95, -.09), cl('#7d734c', 0)); }
  K.add(move(cyl(.055, .06, .1, 10), 0, 1.5, .005), { c: skin, l: 'cloth', k: .1, r: .55, f: 2 }); K.add(move(ell(.078, .108, .096, 12, 9), 0, 1.6, .012), { c: skin, l: 'cloth', k: .1, r: .55, f: 2 }); K.add(move(ell(.016, .024, .022, 6, 5), 0, 1.592, .108), { c: skin, l: 'cloth', k: .1, r: .55, f: 2 });
  if (axis) K.add(move(scale(lathe([[.133, -.012], [.158, -.03], [.148, .02], [.128, .06], [.112, .11], [.07, .15], [.01, .162]], 18), 1, 1, 1.13), 0, 1.625, 0), { c: hel, r: .72, k: 1, f: 2, crease: 50 }); else K.add(move(scale(lathe([[.126, -.01], [.142, .0], [.132, .035], [.122, .09], [.09, .14], [.01, .165]], 18), 1, 1, 1.14), 0, 1.628, .004), { c: hel, r: .78, k: 1, f: 2, crease: 50 });
  for (const s of [1, -1]) {
    const a = s > 0 ? 3 : 5, l = s > 0 ? 7 : 9, ft = s > 0 ? 12 : 13; K.add(limb([s * .19, 1.4, 0], [s * .19, 1.13, 0], .068, .052, 9), cl(jk, a)); K.add(limb([s * .19, 1.12, 0], [s * .19, .9, 0], .053, .042, 9), cl(jk, a + 1)); K.add(move(ell(.04, .056, .032, 8, 6), s * .19, .835, .005), { c: skin, l: 'cloth', k: .1, r: .6, f: a + 1 });
    K.add(limb([s * .1, .92, 0], [s * .1, .52, 0], .092, .064, 10), cl(tr, l)); K.add(limb([s * .1, .5, 0], [s * .1, axis ? .34 : .3, 0], .066, .056, 9), cl(tr, l + 1)); K.add(limb([s * .1, axis ? .36 : .31, 0], [s * .1, .11, 0], axis ? .062 : .06, .05, 9), axis ? { c: boot, r: .6, l: 'cloth', k: 1, f: l + 1 } : cl('#8b8058', l + 1)); K.add(move(box(.09, .1, .27, .035), s * .1, .055, .045), { c: boot, r: .65, l: 'cloth', k: 1, f: ft });
  }
  return K.build(true);
}
const ST = '#2a2a2d', WD = '#6a4326';
const GUNS = {
  rifle: k => { k.add(move(box(.045, .06, .72, .015), 0, .01, .26), { c: WD, l: 'wood', k: 1.2, r: .6, f: 11 }); k.add(rot(move(box(.042, .11, .3, .015), 0, -.02, -.2), .16, 0, 0), { c: WD, l: 'wood', k: 1.2, r: .6, f: 11 }); k.add(move(cyl(.012, .011, .9, 7, 'z'), 0, .035, .5), { c: ST, m: .6, r: .4, f: 11 }); k.add(move(box(.04, .04, .2, .01), 0, .045, .08), { c: ST, m: .6, r: .4, f: 11 }); },
  smg: k => { k.add(move(box(.045, .065, .34, .012), 0, .02, .1), { c: ST, m: .6, r: .4, f: 11 }); k.add(move(cyl(.013, .012, .26, 7, 'z'), 0, .03, .38), { c: ST, m: .6, f: 11 }); k.add(move(box(.03, .22, .05, .008), 0, -.12, .16), { c: ST, m: .5, f: 11 }); k.add(rot(move(box(.04, .09, .26, .012), 0, -.02, -.2), .2, 0, 0), { c: WD, l: 'wood', f: 11 }); },
  lmg: k => { k.add(move(box(.06, .08, .5, .015), 0, .02, .14), { c: ST, m: .6, r: .4, f: 11 }); k.add(move(cyl(.02, .018, .62, 8, 'z'), 0, .035, .66), { c: ST, m: .6, r: .4, f: 11 }); k.add(rot(move(box(.045, .11, .3, .015), 0, -.02, -.24), .1, 0, 0), { c: WD, l: 'wood', f: 11 }); for (const s of [1, -1]) k.add(limb([0, .02, .82], [s * .1, -.24, .86], .009, .009, 5), { c: ST, f: 11 }); k.add(move(box(.07, .09, .12, .01), .05, -.03, .16), { c: '#3a3a2a', f: 11 }); },
  tube: k => { k.add(move(cyl(.035, .035, 1.5, 12, 'z'), 0, .1, .12), { c: '#4b4d2d', f: 11 }); k.add(move(cyl(.05, .035, .08, 12, 'z'), 0, .1, -.62), { c: '#4b4d2d', f: 11 }); k.add(move(box(.03, .13, .05, .01), 0, 0, 0), { c: ST, f: 11 }); k.add(move(box(.03, .12, .05, .01), 0, 0, .33), { c: ST, f: 11 }); }
};
GUNS.schreck = k => { k.add(move(cyl(.05, .05, 1.6, 12, 'z'), 0, .12, .1), { c: '#8f7c4b', f: 11 }); k.add(move(box(.36, .3, .015, .004), 0, .16, .42), { c: '#8f7c4b', f: 11 }); k.add(move(box(.03, .13, .05, .01), 0, 0, 0), { c: ST, f: 11 }); k.add(move(box(.03, .12, .05, .01), 0, 0, .33), { c: ST, f: 11 }); };
export const gunOf = { rifle: 'rifle', bolt: 'rifle', smg: 'smg', lmg: 'lmg', gpmg: 'lmg', rocket: 'tube', schreck: 'schreck', hmg: null, mortar: null, at57: null, at75: null };

const SKIN = `attribute vec4 iP,iR,iA; uniform highp sampler2D tBones; varying float vTint;
mat4 bone(int b,float f){ int y=int(f); vec4 r0=texelFetch(tBones,ivec2(b*3,y),0),r1=texelFetch(tBones,ivec2(b*3+1,y),0),r2=texelFetch(tBones,ivec2(b*3+2,y),0); return mat4(r0.x,r1.x,r2.x,0.,r0.y,r1.y,r2.y,0.,r0.z,r1.z,r2.z,0.,r0.w,r1.w,r2.w,1.); }
mat4 skin(){ int b=int(aK+.5); float f=fract(iA.x); mat4 m=bone(b,floor(iA.x)); if(f>.02) m=m*(1.-f)+bone(b,floor(iA.x)+1.)*f; if(iA.z>.01) m=m*(1.-iA.z)+bone(b,floor(iA.y))*iA.z; return m; }
mat3 iRot(){ float c=cos(iP.w),s=sin(iP.w),cx=cos(iR.x),sx=sin(iR.x),cz=cos(iR.y),sz=sin(iR.y); return mat3(c,0.,-s,0.,1.,0.,s,0.,c)*mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx)*mat3(cz,sz,0.,-sz,cz,0.,0.,0.,1.); }`;
export class Troops {
  constructor(scene, max = 260) {
    this.tex = bakeAnims(); this.max = max; this.sets = {}; const U = { tBones: { value: this.tex } };
    const mat = kitMat({ uniforms: U, vpars: SKIN, vnor: `mat4 sk=skin(); mat3 ir=iRot(); mat3 rr=ir*mat3(sk); vON=normal; vOP=position; vS=aS; vKK=aK; vNM=normalMatrix*rr; objectNormal=rr*normal; vTint=iR.w;`, vpos: `transformed=iP.xyz+ir*((sk*vec4(position,1.)).xyz*iR.z);`,
      extra: '', color2: 'diffuseColor.rgb*=.8+vTint*.4; if(vS.x==10.&&vS.y>.2) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.125,.08),.35*uNoise*smoothstep(.9,.1,vOP.y));', light: 'if(vS.y<.15){ float wr=clamp((dot(normal,uSunV)+.55)/1.55,0.,1.); reflectedLight.directDiffuse+=uSSS*diffuseColor.rgb*vec3(1.1,.35,.22)*wr*(.3+.7*gSh)*uSunCol*.55; }\n' });
    mat.fragmentShader; const old = mat.onBeforeCompile; mat.onBeforeCompile = s => { old(s); s.fragmentShader = s.fragmentShader.replace('varying vec4 vS;', 'varying vec4 vS; varying float vTint;'); }; this.mat = mat;
    this.dep = depthMat({ uniforms: U, vpars: 'attribute float aK;' + SKIN.replace('varying float vTint;', ''), vpos: 'transformed=iP.xyz+iRot()*((skin()*vec4(position,1.)).xyz*iR.z);' });
    const mk = (key, g) => { const G = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) G.setAttribute(k, g.attributes[k]); G.setIndex(g.index); for (const k of ['iP', 'iR', 'iA']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); } G.instanceCount = 0; const m = new THREE.Mesh(G, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.dep; scene.add(m); this.sets[key] = { G, m, n: 0 }; };
    mk('b0', body(0)); mk('b1', body(1)); for (const k in GUNS) { const K = new Kit(); GUNS[k](K); mk('w' + k, K.build(true)); }
  }
  begin() { for (const k in this.sets) this.sets[k].n = 0; }
  put(key, P, R, A) { const s = this.sets[key]; if (!s || s.n >= this.max) return; const i = s.n++; s.G.attributes.iP.array.set(P, i * 4); s.G.attributes.iR.array.set(R, i * 4); s.G.attributes.iA.array.set(A, i * 4); }
  end() { for (const k in this.sets) { const s = this.sets[k]; s.G.instanceCount = s.n; s.m.visible = s.n > 0; for (const a of ['iP', 'iR', 'iA']) { const t = s.G.attributes[a]; t.clearUpdateRanges(); t.addUpdateRange(0, s.n * 4); t.needsUpdate = true; } } }
}
