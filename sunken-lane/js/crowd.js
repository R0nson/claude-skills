// What lets one battle step handle hundreds of units: who is close by, what can be seen from where, and shared routes.
// Everything here gives the same answer on every machine. Caches only save time; they never change a result.
import { GN, GC, HALF, cellIdx, cellPos } from './map.js';
import { TAU, sin, cos } from './util.js';

// ---- neighbours: units sorted into 20 m squares once per step
const SQ = 20, NS = Math.ceil(HALF * 2 / SQ), sq = v => { const i = ((v + HALF) / SQ) | 0; return i < 0 ? 0 : i >= NS ? NS - 1 : i; };
export class Near {
  constructor() { this.head = new Int32Array(NS * NS); this.next = new Int32Array(256); this.u = []; this.out = []; }
  fill(units, want) {
    this.head.fill(-1); const L = this.u; L.length = 0; for (const u of units) if (u.alive && (!want || want(u))) { u.ix = L.length; L.push(u); } if (this.next.length < L.length) this.next = new Int32Array(L.length * 2);
    for (let i = L.length - 1; i >= 0; i--) { const q = sq(L[i].z) * NS + sq(L[i].x); this.next[i] = this.head[q]; this.head[q] = i; }
  }
  // everyone in the squares touching a circle; callers still check the distance. The list is reused by the next call
  at(x, z, r, out = this.out) { out.length = 0; const a = sq(x - r - 1.5), b = sq(x + r + 1.5), c = sq(z - r - 1.5), d = sq(z + r + 1.5); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (let k = this.head[j * NS + i]; k >= 0; k = this.next[k]) out.push(this.u[k]); return out; }
}

// ---- sight: a fan of rays that doubles as it spreads, laid out once per radius
const FAN = new Map(), STEP = GC * .85;
function fan(R) {
  const key = Math.round(R * 4); let f = FAN.get(key); if (f) return f; let K = 0; for (let d = GC * .6; d < R; d += STEP) K++; const N = Math.ceil(Math.ceil(R * TAU / GC * 1.1) / 8) * 8, D = new Float64Array(K); for (let k = 0, d = GC * .6; k < K; k++, d += STEP) D[k] = d;
  const bands = [], cut = [0, K >> 3, K >> 2, K >> 1, K]; for (let b = 0; b < 4; b++) { const n = N >> (3 - b), k0 = cut[b], k1 = cut[b + 1], m = k1 - k0, I = new Int16Array(n * m * 2), O = new Int32Array(n * m); for (let a = 0; a < n; a++) { const th = (a + .5) / n * TAU, dx = cos(th), dz = sin(th); for (let k = 0; k < m; k++) { const d = D[k0 + k]; I[(a * m + k) * 2] = Math.floor(dx * d / GC + .5); I[(a * m + k) * 2 + 1] = Math.floor(dz * d / GC + .5); O[a * m + k] = I[(a * m + k) * 2 + 1] * GN + I[(a * m + k) * 2]; } } bands.push({ n, k0, m, I, O }); }
  f = { N, D, bands, mx: new Float64Array(N), my: new Float64Array(N) }; FAN.set(key, f); return f;
}
const MARK = new Int32Array(GN * GN), OUT = new Uint16Array(GN * GN); let stamp = 0;
// cells visible from the middle of cell `c` at eye height y0 (absolute). `smoke` marks cells that hide what is behind them, `skip` is the building the eyes are in
export function viewCells(G, c, y0, R, smoke, skip) {
  const { D, bands, mx, my } = fan(R), gh = G.gh, block = G.block, ci = c % GN, cj = (c / GN) | 0, id = ++stamp; let n = 0, A = mx, B = my; OUT[n++] = c; MARK[c] = id; for (let i = 0; i < bands[0].n; i++) A[i] = -9;
  const far = D.length * STEP / GC + 2, inside = ci > far && cj > far && ci < GN - far && cj < GN - far && !smoke && !skip; // well inside the map nothing has to be checked at each step
  for (let b = 0; b < 4; b++) {
    const { n: rays, k0, m, I, O } = bands[b]; if (b) { for (let i = 0; i < rays; i++) B[i] = A[i >> 1]; const t = A; A = B; B = t; }
    if (inside) for (let a = 0, p = 0; a < rays; a++) { let hi = A[a]; for (let k = 0; k < m; k++, p++) { const q = c + O[p], d = D[k0 + k], gy = gh[q] - y0, lim = hi * d; if (gy + 1.7 >= lim && MARK[q] !== id) { MARK[q] = id; OUT[n++] = q; } const top = d > 6.5 ? gy + block[q] : gy; if (top > lim) hi = top / d; } A[a] = hi; }
    else for (let a = 0, p = 0; a < rays; a++) {
      let hi = A[a]; if (hi > 1e8) { p += m * 2; continue; }
      for (let k = 0; k < m; k++, p += 2) {
        const x = ci + I[p], z = cj + I[p + 1]; if (x <= 0 || z <= 0 || x >= GN || z >= GN) { hi = 1e9; p += (m - k) * 2; break; }
        const q = z * GN + x, d = D[k0 + k], gy = gh[q] - y0; if (gy + 1.7 >= hi * d && MARK[q] !== id) { MARK[q] = id; OUT[n++] = q; }
        const top = d > 6.5 && !(skip && skip.includes(q)) ? gy + block[q] : gy; if (top > hi * d) hi = top / d; if (smoke && smoke[q]) { hi = 1e9; p += (m - k) * 2; break; }
      }
      A[a] = hi;
    }
  }
  return OUT.slice(0, n);
}

// ---- routes: one search spreading out from a destination serves everyone who is sent there
export class Field {
  constructor(C, at, tick) { this.C = C; this.at = at; this.born = tick; this.g = new Float32Array(GN * GN).fill(Infinity); this.to = new Int32Array(GN * GN).fill(-1); this.done = new Uint8Array(GN * GN); this.k = new Float32Array(4096); this.v = new Int32Array(4096); this.n = 0; this.work = 0; this.g[at] = 0; this.push(0, at); }
  push(k, v) { let i = this.n++; if (i >= this.k.length) { const a = new Float32Array(i * 2), b = new Int32Array(i * 2); a.set(this.k); b.set(this.v); this.k = a; this.v = b; } const K = this.k, V = this.v; while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.k, V = this.v, v = V[0], n = --this.n; if (n > 0) { const k = K[n], w = V[n]; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = w; } return v; }
  reach(s) { // spread until the search has settled cell s; false when there is no way
    const { C, g, to, done } = this; while (!done[s] && this.n) { const q = this.pop(); if (done[q]) continue; done[q] = 1; this.work++; const c = C[q], gq = g[q]; if (!c && q !== this.at) continue; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const w = q + j * GN + i; if (w < 0 || w >= GN * GN || done[w] || !C[w] && w !== s || i && j && (!C[q + i] || !C[q + j * GN])) continue; const ng = gq + (c || 1) * (i && j ? 1.414 : 1); if (ng < g[w] - 1e-4) { g[w] = ng; to[w] = q; this.push(ng, w); } } }
    return !!done[s];
  }
}
export const midCell = c => [cellPos(c % GN), cellPos((c / GN) | 0)];
export { cellIdx };
