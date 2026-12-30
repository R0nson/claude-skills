// Draws every vehicle and gun of one kind in a single call, however many there are, with lighter copies of the model for the distance.
import * as THREE from 'three';

// A lighter copy: corners closer together than `h` metres become one, and triangles that vanish are left out.
// Surfaces facing different ways, layers and moving parts are kept apart, so edges stay crisp and tracks still run.
export function lighter(g, h) {
  const A = g.attributes, P = A.position.array, N = A.normal.array, C = A.color?.array, S = A.aS?.array, K = A.aK?.array, V = A.aV?.array, U = A.uv?.array, I = g.index.array, n = P.length / 3, cell = new Map(), cid = new Int32Array(n), sum = [], vert = new Map(), vid = new Int32Array(n), rep = [];
  for (let i = 0; i < n; i++) { const k = K ? Math.round(K[i] * 64) : 0, a = `${Math.round(P[i * 3] / h)},${Math.round(P[i * 3 + 1] / h)},${Math.round(P[i * 3 + 2] / h)},${k}`; let c = cell.get(a); if (c === undefined) { cell.set(a, c = sum.length); sum.push([0, 0, 0, 0]); } cid[i] = c; const s = sum[c]; s[0] += P[i * 3]; s[1] += P[i * 3 + 1]; s[2] += P[i * 3 + 2]; s[3]++; const x = Math.abs(N[i * 3]), y = Math.abs(N[i * 3 + 1]), z = Math.abs(N[i * 3 + 2]), d = y >= x && y >= z ? (N[i * 3 + 1] > 0 ? 0 : 1) : x >= z ? (N[i * 3] > 0 ? 2 : 3) : (N[i * 3 + 2] > 0 ? 4 : 5), b = c * 512 + d * 64 + (S ? S[i * 4] % 64 : 0); let v = vert.get(b); if (v === undefined) { vert.set(b, v = rep.length); rep.push({ c, i, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, n: 0 }); } vid[i] = v; const q = rep[v]; q.x += N[i * 3]; q.y += N[i * 3 + 1]; q.z += N[i * 3 + 2]; q.n++; if (C) { q.r += C[i * 3]; q.g += C[i * 3 + 1]; q.b += C[i * 3 + 2]; } }
  const seen = new Set(), out = []; for (let t = 0; t < I.length; t += 3) { let a = I[t], b = I[t + 1], c = I[t + 2]; const x = cid[a], y = cid[b], z = cid[c]; if (x === y || y === z || x === z) continue; const m = Math.min(x, y, z), k = m === x ? `${x},${y},${z}` : m === y ? `${y},${z},${x}` : `${z},${x},${y}`; if (seen.has(k)) continue; seen.add(k); out.push(vid[a], vid[b], vid[c]); }
  const R = rep.length, o = new THREE.BufferGeometry(), F = (k, w, f) => { const a = new Float32Array(R * w); for (let i = 0; i < R; i++) f(a, i * w, rep[i]); o.setAttribute(k, new THREE.BufferAttribute(a, w)); };
  F('position', 3, (a, j, q) => { const s = sum[q.c]; a[j] = s[0] / s[3]; a[j + 1] = s[1] / s[3]; a[j + 2] = s[2] / s[3]; }); F('normal', 3, (a, j, q) => { const l = Math.hypot(q.x, q.y, q.z) || 1; a[j] = q.x / l; a[j + 1] = q.y / l; a[j + 2] = q.z / l; }); if (C) F('color', 3, (a, j, q) => { a[j] = q.r / q.n; a[j + 1] = q.g / q.n; a[j + 2] = q.b / q.n; });
  for (const [k, B, w] of [['aS', S, 4], ['aK', K, 1], ['aV', V, 3], ['uv', U, 2]]) if (B) F(k, w, (a, j, q) => { for (let e = 0; e < w; e++) a[j + e] = B[q.i * w + e]; }); o.setIndex(out); o.boundingSphere = g.boundingSphere?.clone() || null; return o;
}

const FAR = [80, 175, 360], CELL = [.05, .12, .27], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), IN = [['iQ', 4], ['iK', 4], ['iC', 3]];
class Batch { // one geometry, any number of copies
  constructor(pool, g, mat, own, shadow) { this.pool = pool; const q = this.g = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); q.boundingSphere = new THREE.Sphere(); this.own = own; this.cap = 16; this.n = 0; const m = this.m = new THREE.InstancedMesh(q, mat, this.cap); if (own) for (const [k, w] of IN) q.setAttribute(k, this.buf(w)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.count = 0; m.visible = false; pool.scene.add(m); }
  buf(w) { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * w), w); a.setUsage(THREE.DynamicDrawUsage); return a; }
  grow() { this.cap *= 2; const m = this.m, up = (a, w) => { const b = this.buf(w); b.array.set(a.array); return b; }; m.instanceMatrix = up(m.instanceMatrix, 16); if (this.own) for (const [k, w] of IN) this.g.setAttribute(k, up(this.g.attributes[k], w)); }
  put(M, U) { if (this.n === this.cap) this.grow(); const i = this.n++; this.m.instanceMatrix.array.set(M.elements, i * 16); if (!this.own) return; const A = this.g.attributes, q = A.iQ.array, k = A.iK.array, c = A.iC.array, r = U.uRoll.value, d = U.uCam2.value; q[i * 4] = r.x; q[i * 4 + 1] = r.y; q[i * 4 + 2] = U.uBurn.value; q[i * 4 + 3] = U.uHeat.value; k[i * 4] = U.uDust.value; k[i * 4 + 1] = U.uCamo.value; k[i * 4 + 2] = U.va[0]; k[i * 4 + 3] = U.va[1]; c[i * 3] = d.r; c[i * 3 + 1] = d.g; c[i * 3 + 2] = d.b; }
  end() { const m = this.m; m.count = this.n; m.visible = this.n > 0; if (this.n) { const f = (a, w) => { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * w); a.needsUpdate = true; }; f(m.instanceMatrix, 16); if (this.own) for (const [k, w] of IN) f(this.g.attributes[k], w); } }
}
export class Pool {
  constructor(scene, mat, marks) { this.scene = scene; this.mat = mat; this.marks = marks; this.B = new Map(); this.L = []; }
  // the light copies are made when a model is first built, not in the middle of a fight
  ready(g) { if (!g.userData.far) g.userData.far = CELL.map(h => lighter(g, h)); return g; }
  batch(g, l, mark) { const a = l ? this.ready(g).userData.far[l - 1] : g; let b = this.B.get(a); if (!b) { this.B.set(a, b = new Batch(this, a, mark ? this.marks : this.mat, !mark, !mark)); this.L.push(b); } return b; }
  begin(cam, k) { for (const b of this.L) b.n = 0; this.k = k; this.eye = cam.position; fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
  sees(x, y, z, r) { sph.center.set(x, y, z); sph.radius = r; return fr.intersectsSphere(sph); }
  put(v) { // the margin keeps the shadows of vehicles just outside the picture
    if (!v.root.visible) return; const p = v.root.position; if (!this.sees(p.x, p.y + 1, p.z, 16) && !v.fly) return; const d = Math.hypot(p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z) * this.k, l = d < FAR[0] ? 0 : d < FAR[1] ? 1 : d < FAR[2] ? 2 : 3;
    for (const q of v.parts) { if (q.mark && d > 190) continue; q.at.updateWorldMatrix(true, false); this.batch(q.g, q.mark ? 0 : l, q.mark).put(q.at.matrixWorld, v.U); }
  }
  end() { for (const b of this.L) b.end(); }
  clear() { for (const b of this.L) { this.scene.remove(b.m); b.m.dispose(); b.g.dispose(); } this.L = []; this.B.clear(); }
}
