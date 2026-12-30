// Every model gets a small blurred volume of itself. Shaders read it to find corners (dark, grimy) and edges (worn, bright).
// All volumes share one 3D texture; the slot number travels in each vertex's surface attribute.
import * as THREE from 'three';
import { G } from './shared.js';

const NX = 8, NY = 4, NZ = 4, MAX = NX * NY * NZ, SLOTS = 512, PAD = 3;
export class Vox {
  constructor(r, low) {
    this.r = r; this.s = low ? [24, 24, 48] : [32, 32, 64]; const [x, y, z] = this.s, t = this.t = new THREE.Data3DTexture(new Uint8Array(x * NX * y * NY * z * NZ * 2), x * NX, y * NY, z * NZ); t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    this.D = new Float32Array(SLOTS * 2 * 4); const d = this.d = new THREE.DataTexture(this.D, SLOTS, 2, THREE.RGBAFormat, THREE.FloatType); d.needsUpdate = true; G.tVox.value = t; G.tSlot.value = d; G.uVox.value.set(x * NX, y * NY, z * NZ); G.uVoxS.value.set(x, y, z); this.free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i); this.ids = Array.from({ length: SLOTS - 1 }, (_, i) => SLOTS - 1 - i); this.own = {};
    const n = x * y * z; this.v = new Uint8Array(n); this.a = new Float32Array(n); this.b = new Float32Array(n); this.q = new Int32Array(n);
  }
  release(tag) { for (const [reg, ids] of this.own[tag] || []) { this.free.push(reg); this.ids.push(...ids); } this.own[tag] = []; }
  // parts: [{ g: geometry, x, y, z, a }] share one volume; ground: treat everything below y = 0 as solid
  bake(parts, { tag = 'model', ground = false } = {}) {
    if (!this.free.length || this.ids.length < parts.length) return; const [X, Y, Z] = this.s, S = [X, Y, Z], { v, q } = this, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = parts.map(p => { const A = p.g.attributes.position.array, c = Math.cos(p.a || 0), s = Math.sin(p.a || 0), o = new Float32Array(A.length); for (let i = 0; i < A.length; i += 3) { o[i] = A[i] * c + A[i + 2] * s + (p.x || 0); o[i + 1] = A[i + 1] + (p.y || 0); o[i + 2] = -A[i] * s + A[i + 2] * c + (p.z || 0); for (let k = 0; k < 3; k++) { if (o[i + k] < lo[k]) lo[k] = o[i + k]; if (o[i + k] > hi[k]) hi[k] = o[i + k]; } } return o; });
    if (ground) lo[1] = Math.max(lo[1], -.15); const sc = S.map((n, k) => (n - PAD * 2) / Math.max(hi[k] - lo[k], .3)), m = Math.min(...sc) * 6; for (let k = 0; k < 3; k++) sc[k] = Math.min(sc[k], m); const of = S.map((n, k) => n / 2 - (lo[k] + hi[k]) / 2 * sc[k]); if (ground) of[1] = PAD - lo[1] * sc[1]; v.fill(0);
    parts.forEach((p, n) => { const A = P[n], I = p.g.index?.array, N = I ? I.length : A.length / 3, w = i => (I ? I[i] : i) * 3; for (let i = 0; i < N; i += 3) { const a = w(i), b = w(i + 1), c = w(i + 2), ax = A[a] * sc[0] + of[0], ay = A[a + 1] * sc[1] + of[1], az = A[a + 2] * sc[2] + of[2], ux = A[b] * sc[0] + of[0] - ax, uy = A[b + 1] * sc[1] + of[1] - ay, uz = A[b + 2] * sc[2] + of[2] - az, wx = A[c] * sc[0] + of[0] - ax, wy = A[c + 1] * sc[1] + of[1] - ay, wz = A[c + 2] * sc[2] + of[2] - az, L = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(wx), Math.abs(wy), Math.abs(wz), Math.abs(ux - wx), Math.abs(uy - wy), Math.abs(uz - wz)), k = Math.min(120, Math.ceil(L * 1.5)) || 1; for (let s = 0; s <= k; s++) for (let t = 0; t <= k - s; t++) { const f = s / k, h = t / k, x = (ax + ux * f + wx * h) | 0, y = (ay + uy * f + wy * h) | 0, z = (az + uz * f + wz * h) | 0; if (x >= 0 && y >= 0 && z >= 0 && x < X && y < Y && z < Z) v[(z * Y + y) * X + x] = 1; } } });
    if (ground) for (let z = 0; z < Z; z++) for (let y = 0; y < PAD; y++) for (let x = 0; x < X; x++) v[(z * Y + y) * X + x] = 1; // whatever air cannot reach from outside is solid
    let h = 0, e = 0; const push = i => { if (!v[i]) { v[i] = 2; q[e++] = i; } }; for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) if (!x || !z || x === X - 1 || z === Z - 1 || y === Y - 1 || !y) push((z * Y + y) * X + x); while (h < e) { const i = q[h++], x = i % X, y = ((i / X) | 0) % Y, z = (i / (X * Y)) | 0; if (x) push(i - 1); if (x < X - 1) push(i + 1); if (y) push(i - X); if (y < Y - 1) push(i + X); if (z) push(i - X * Y); if (z < Z - 1) push(i + X * Y); }
    const src = this.a, D = new Uint8Array(X * Y * Z * 2); for (let c = 0; c < 2; c++) { for (let i = 0; i < src.length; i++) src[i] = v[i] === 2 ? 0 : 1; for (let k = 0; k < 2; k++) this.blur(c ? 4 : 1); for (let i = 0; i < src.length; i++) D[i * 2 + c] = src[i] * 255 + .5; }
    const reg = this.free.pop(), rx = reg % NX * X, ry = ((reg / NX) | 0) % NY * Y, rz = ((reg / (NX * NY)) | 0) * Z, t = new THREE.Data3DTexture(D, X, Y, Z); t.format = THREE.RGFormat; t.unpackAlignment = 1; this.r.copyTextureToTexture(t, this.t, null, new THREE.Vector3(rx, ry, rz)); t.dispose(); const ids = []; const T = this.D;
    parts.forEach(p => { const id = this.ids.pop(), o = [p.x || 0, p.y || 0, p.z || 0]; ids.push(id); if (p.a) o.fill(0); for (let k = 0; k < 3; k++) { T[id * 4 + k] = of[k] + o[k] * sc[k] + [rx, ry, rz][k]; T[(SLOTS + id) * 4 + k] = sc[k]; } T[id * 4 + 3] = reg; T[(SLOTS + id) * 4 + 3] = p.y || 0; const A = p.g.attributes.aS; for (let i = 0; i < A.count; i++) A.array[i * 4] = A.array[i * 4] % 64 + 64 * id; A.needsUpdate = true; }); this.d.needsUpdate = true; (this.own[tag] ||= []).push([reg, ids]);
  }
  blur(R) { // box blur along each axis with running sums
    let { a, b } = this; const [X, Y, Z] = this.s, w = 1 / (R * 2 + 1), run = (n, st, o1, n1, s1, n2, s2) => { for (let j = 0; j < n2; j++) for (let i = 0; i < n1; i++) { const o = o1 + i * s1 + j * s2; let s = 0; for (let k = 0; k <= R && k < n; k++) s += a[o + k * st]; for (let k = 0; k < n; k++) { b[o + k * st] = s * w; if (k + R + 1 < n) s += a[o + (k + R + 1) * st]; if (k - R >= 0) s -= a[o + (k - R) * st]; } } [a, b] = [b, a]; };
    run(X, 1, 0, Y, X, Z, X * Y); run(Y, X, 0, X, 1, Z, X * Y); run(Z, X * Y, 0, X, 1, Y, X); this.a.set(a === this.a ? this.a : a);
  }
}
export const VOX = /* glsl */`
uniform highp sampler3D tVox; uniform highp sampler2D tSlot; uniform vec3 uVox,uVoxS; uniform float uAO; float kH=0.;
// x: how open the point is to the sky, y: how solid its surroundings are (about .55 flat, less on edges, more in corners)
vec2 voxAO(vec3 p,vec3 n,float slot){ if(slot<.5) return vec2(1.,.55); ivec2 i=ivec2(int(slot+.5),0); vec4 o=texelFetch(tSlot,i,0); vec4 s4=texelFetch(tSlot,i+ivec2(0,1),0); vec3 s=s4.xyz; kH=s4.w; vec3 v=p*s+o.xyz,d=normalize(n*s); float r=o.w; vec3 lo=vec3(mod(r,8.),mod(floor(r/8.),4.),floor(r/32.))*uVoxS+.5,hi=lo+uVoxS-1.;
 #define VX(k) texture(tVox,clamp(v+d*(k),lo,hi)/uVox)
 float c=VX(-.2).r,a=VX(1.9).r,b=VX(4.4).g,e=VX(9.).g; return vec2(clamp(1.-(max(a-.05,0.)*.62+max(b-.05,0.)*.78+max(e-.02,0.)*.5),.08,1.),c); }
`;
