// Every surface in the game is generated here: tiling height fields turned into colour, roughness and normal maps.
import * as THREE from 'three';
import { Noise, clamp, smoothstep, lerp, rng, TAU } from '../util.js';
import { G } from './shared.js';

const N = new Noise(12), M = new Noise(91);
// each returns [tone 0..1 (.5 neutral), height 0..1, roughness 0..1, hue shift 0..1]
const SURF = [
  (u, v) => { const a = N.fbm(u * 24, v * 24, 3, 24), b = M.fbm(u * 5, v * 5, 4, 5), c = M.at(u * 64, v * 40, 64 / 1) * .5; const h = clamp(.5 + a * .5 + c * .3); return [clamp(.5 + a * .28 + b * .22 + c * .2), h, .86 - h * .08, clamp(.5 + b * .7)]; }, // grass
  (u, v) => { const [f, g] = N.cell(u * 14, v * 14, 14), b = M.fbm(u * 6, v * 6, 5, 6), c = N.fbm(u * 40, v * 40, 2, 40); const h = clamp(.55 + b * .5 - f * .35 + c * .15 + (g - f) * .2); return [clamp(.46 + b * .25 + h * .18 - .08), h, .93 - b * .12, clamp(.5 + b * .5)]; }, // soil
  (u, v) => { const [f, g, id] = N.cell(u * 22, v * 22, 22), [f2, , id2] = M.cell(u * 46, v * 46, 46), b = M.fbm(u * 4, v * 4, 4, 4); const s = clamp(1.1 - f * 1.7), s2 = clamp(1 - f2 * 1.6); const big = id > .55 ? s : 0, h = clamp(Math.max(big, s2 * .55) + b * .12); return [clamp(.42 + (id > .55 ? id * .3 - .08 : id2 * .16) + b * .2), h, .84 + b * .08, clamp(id * .6 + .2)]; }, // gravel
  (u, v) => { // coursed rubble masonry
    const rows = 11, y = v * rows, r = Math.floor(y), n = 6 + ((r * 7) % 3), off = ((r * 37) % 11) / 11, wob = N.at(u * 14, v * 14, 14) * .05, x = (u + off + wob * .25) * n, xi = Math.floor(x), fx = x - xi, fy = y - r + wob; const id = M.p[(((xi % n) + n) % n) * 13 + r * 29 & 255] / 255;
    const e = Math.min(fx * 1.6, (1 - fx) * 1.6, fy, 1 - fy), m = smoothstep(.04, .17, e), b = N.fbm(u * 20, v * 20, 4, 20); const h = clamp(m * (.62 + id * .25) + b * .16); return [clamp(lerp(.62, .34 + id * .34, m) + b * .16), h, .9 - m * .06, id]; },
  (u, v) => { const b = N.fbm(u * 4, v * 4, 5, 4), c = M.fbm(u * 30, v * 30, 3, 30), st = clamp(M.fbm(u * 18, v * 2, 3, 2) * 1.2); const cr = smoothstep(.014, .0, Math.abs(N.fbm(u * 5 + .5, v * 5, 4, 5))) * smoothstep(.25, .6, M.at(u * 3, v * 3, 3)) * .7; return [clamp(.53 + b * .2 - st * .16 - cr * .25), clamp(.6 + b * .25 + c * .14 - cr * .5), .9 + c * .08, clamp(.5 + b)]; }, // plaster
  (u, v) => { const rows = 12, y = v * rows, r = Math.floor(y), n = 10, x = u * n + (r % 2) * .5, xi = Math.floor(x), fx = x - xi, fy = y - r, id = N.p[(((xi % n) + n) % n) * 17 + r * 31 & 255] / 255, b = M.fbm(u * 8, v * 8, 4, 8); const gap = smoothstep(.03, .08, Math.min(fx, 1 - fx)), ed = smoothstep(0, .1, fy); const h = clamp((.35 + (1 - fy) * .5 + id * .12) * gap * (.5 + ed * .5)); return [clamp(.32 + id * .3 + b * .22 + gap * .05), h, .66 + id * .16 + b * .1, id]; }, // slate
  (u, v) => { const n = 7, x = u * n, xi = Math.floor(x), fx = x - xi, id = N.p[(xi * 53 + 7) & 255] / 255, g = N.fbm(u * 40, v * 3 + id * 8, 4, 0), k = smoothstep(.03, .09, Math.min(fx, 1 - fx)); return [clamp((.36 + id * .22 + g * .28) * (.55 + k * .5)), clamp(k * (.6 + g * .3 + id * .1)), .8 + g * .1, id]; }, // wood
  (u, v) => { const b = N.fbm(u * 6, v * 6, 5, 6), c = M.fbm(u * 34, v * 34, 3, 34), s = smoothstep(.35, .55, M.fbm(u * 11, v * 11, 4, 11)); return [clamp(.5 + b * .16 + c * .08), clamp(.55 + c * .16 + b * .1 - s * .15), clamp(.56 + b * .22 + c * .1 + s * .14), clamp(.5 + M.fbm(u * 9, v * 9, 5, 9) * .95)]; }, // painted steel
  (u, v) => { const [f, g, id] = N.cell(u * 7, v * 7, 7), [f2, , i2] = M.cell(u * 19, v * 19, 19), b = N.fbm(u * 9, v * 9, 4, 9); const h = clamp((1 - f * 1.1) * .75 + (1 - f2) * .3 * (1 - id) + b * .15); return [clamp(.3 + id * .3 + i2 * .1 + b * .2 + h * .1), h, .93, id]; }, // rubble
  (u, v) => { const w = N.fbm(u * 5, v * 3, 3, 0) * .12, r = Math.abs(M.fbm((u + w) * 13, v * 4, 4, 0)), h = clamp(r * 2.2); return [clamp(.3 + h * .3 + N.at(u * 40, v * 40, 40) * .08), h, .93, clamp(.5 + N.fbm(u * 4, v * 4, 3, 4))]; }, // bark
  (u, v) => { const wv = (Math.sin(u * TAU * 64) + Math.sin(v * TAU * 64)) * .25, b = N.fbm(u * 7, v * 7, 4, 7), f = Math.abs(M.fbm(u * 4, v * 4, 3, 4)); return [clamp(.5 + b * .2 + wv * .05), clamp(.4 + f * 1.1 + wv * .12 + b * .1), .93, clamp(.5 + b * .6)]; }, // cloth
  (u, v) => { const a = N.fbm(u * 6, v * 6, 4, 6), b = M.fbm(u * 13, v * 13, 3, 13); return [.5, clamp(.5 + a * .5 + b * .25), .08, .5]; }, // water
];
const BUMP = [2.2, 2.7, 2.6, 2.3, 1.1, 2.4, 1.8, .7, 3.6, 3.4, 1.2, 1.6];

export async function makeSurfaces(size, progress) {
  const L = SURF.length, A = new Uint8Array(size * size * 4 * L), B = new Uint8Array(size * size * 4 * L), H = new Float32Array(size * size);
  for (let l = 0; l < L; l++) {
    const o = l * size * size * 4; for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const s = SURF[l](i / size, j / size), q = j * size + i; H[q] = s[1]; for (let k = 0; k < 4; k++) A[o + q * 4 + k] = clamp(s[k]) * 255; }
    const st = BUMP[l] * size / 128; for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const q = j * size + i, x = (H[j * size + (i + 1) % size] - H[j * size + (i + size - 1) % size]) * st, y = (H[((j + 1) % size) * size + i] - H[((j + size - 1) % size) * size + i]) * st, n = 1 / Math.sqrt(x * x + y * y + 1); B[o + q * 4] = (-x * n * .5 + .5) * 255; B[o + q * 4 + 1] = (-y * n * .5 + .5) * 255; B[o + q * 4 + 2] = H[q] * 255; B[o + q * 4 + 3] = 255; }
    await progress?.(l / L);
  }
  const T = d => { const t = new THREE.DataArrayTexture(d, size, size, L); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  G.tSurf.value = T(A); G.tSurfN.value = T(B);
  const n = 256, D = new Uint8Array(n * n * 4), r = rng(5); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = i / n, v = j / n, q = (j * n + i) * 4; D[q] = clamp(.5 + N.fbm(u * 5, v * 5, 6, 5) * .72) * 255; D[q + 1] = clamp(.5 + M.fbm(u * 8, v * 8, 5, 8) * .8) * 255; D[q + 2] = clamp(N.cell(u * 12, v * 12, 12)[0]) * 255; D[q + 3] = r() * 255; }
  const t = new THREE.DataTexture(D, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; G.tNoise.value = t;
}
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
export const canvasTex = (w, h, f, srgb = true) => { const t = new THREE.CanvasTexture(canvas(w, h, f)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

// 2x2 atlas of leaf sprays: broadleaf, narrow (willow/poplar), hedge bramble, wheat ears
export function leafAtlas(S = 512, needles = 0, palm = 0) {
  const R = rng(31), t = canvasTex(S * 2, S * 2, (g) => {
    const leaf = (x, y, a, l, w, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * .45, -w, l, 0); g.quadraticCurveTo(l * .45, w, 0, 0); g.fill(); g.strokeStyle = 'rgba(255,255,220,.13)'; g.lineWidth = S / 400; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * .9, 0); g.stroke(); g.restore(); };
    const col = (h, s, l) => `hsl(${h + (R() - .5) * 16},${s + (R() - .5) * 12}%,${l + (R() - .5) * 15}%)`;
    const spray = (ox, oy, n, len, wid, h, s, l) => { const cx = ox + S / 2, cy = oy + S / 2; for (let b = 0; b < 9; b++) { const a = b / 9 * TAU + R() * .5, L = S * (.3 + R() * .12); g.strokeStyle = 'rgba(70,56,36,1)'; g.lineWidth = S / 110; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); g.stroke(); } for (let i = 0; i < n; i++) { const a = R() * TAU, r = Math.pow(R(), .62) * S * .37, d = 1 - i / n; leaf(cx + Math.cos(a) * r, cy + Math.sin(a) * r, a + (R() - .5) * 1.8, S * len * (.7 + R() * .6), S * wid, col(h, s, l - d * 11)); } };
    const tufts = (ox, oy, h, s, l) => { const cx = ox + S / 2, cy = oy + S / 2; for (let b = 0; b < 15; b++) { const a = b / 15 * TAU + R() * .4, L = S * (.26 + R() * .14), x = cx + Math.cos(a) * L, y = cy + Math.sin(a) * L; g.strokeStyle = 'rgba(74,56,38,1)'; g.lineWidth = S / 100; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); for (let k = 0; k < 46; k++) { const t = .2 + R() * .85, sd = R() < .5 ? 1 : -1; leaf(cx + (x - cx) * t, cy + (y - cy) * t, a + sd * (.35 + R() * .75), S * (.07 + R() * .05), S * .0075, col(h, s, l - 7 + t * 9)); } } };
    const frond = (ox, oy) => { const x0 = ox + S * .02, x1 = ox + S * .98, cy = oy + S / 2; for (let sd = -1; sd < 2; sd += 2) for (let i = 0; i < 74; i++) { const t = i / 73, len = S * .43 * Math.sin(Math.PI * Math.min(1, .16 + t * .86)) ** .6 * (.86 + R() * .2); if (R() < .05) continue; leaf(lerp(x0, x1, t * .97), cy, sd * (1.18 - t * .62) + (R() - .5) * .1, len, S * .011, col(84, 40, 30 + R() * 5)); } g.strokeStyle = '#7d7a42'; g.lineWidth = S / 60; g.beginPath(); g.moveTo(x0, cy); g.lineTo(x1, cy); g.stroke(); };
    g.clearRect(0, 0, S * 2, S * 2); spray(0, 0, 210, .1, .036, 86, 38, 31); if (!needles) spray(S, 0, 240, .13, .018, 82, 32, 35); else tufts(S, 0, needles > 1 ? 104 : 88, 30, needles > 1 ? 22 : 27);
    if (!palm) spray(0, S, 260, .075, .028, 92, 35, 27); else frond(0, S);
    for (let i = 0; i < 26; i++) { const x = S * 1.08 + R() * S * .84, h = S * (.74 + R() * .2), y = S * 2 - 2; g.strokeStyle = col(46, 46, 52); g.lineWidth = S / 130; const tx = x + (R() - .5) * S * .09; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * .6, tx, y - h); g.stroke(); for (let k = 0; k < 13; k++) { const yy = y - h + k * S * .013; leaf(tx, yy, -Math.PI / 2 + (k % 2 ? .5 : -.5), S * .036, S * .009, col(42, 58, 56)); leaf(tx, yy, -Math.PI / 2 + (k % 2 ? .22 : -.22), S * .07, S * .0022, col(46, 55, 64)); } }
  }); t.generateMipmaps = true; return t;
}
// 4x2 atlas of smoke puffs. rgb = normal.xy + thickness detail, a = density
export function puffAtlas(S = 128) {
  const W = S * 4, Hh = S * 2, D = new Uint8Array(W * Hh * 4), h = new Float32Array(S * S);
  for (let k = 0; k < 8; k++) {
    const ox = (k % 4) * S, oy = (k >> 2) * S, sx = k * 7.3, B = []; const r = rng(k + 3); for (let b = 0; b < 26; b++) { const a = r() * TAU, q = Math.sqrt(r()) * .26; B.push([.5 + Math.cos(a) * q, .5 + Math.sin(a) * q, .1 + r() * .11]); }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const u = i / S, v = j / S, w = N.fbm(u * 4 + sx, v * 4, 4) * .07, w2 = M.fbm(u * 4 + sx, v * 4, 4) * .07; let m = 0, s = 0; for (const [x, y, q] of B) { const d = 1 - Math.sqrt((u + w - x) ** 2 + (v + w2 - y) ** 2) / q; if (d > 0) { s += d * .5; m = Math.max(m, Math.sqrt(1 - (1 - d) ** 2) * q * 5); } } const e = smoothstep(.49, .3, Math.sqrt((u - .5) ** 2 + (v - .5) ** 2)); h[j * S + i] = clamp((m * .8 + s * .16 + N.fbm(u * 14 + sx, v * 14, 3) * .1 * (m > 0 ? 1 : 0)) * e); }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const g = (a, b) => h[clamp(b, 0, S - 1) * S + clamp(a, 0, S - 1)], x = (g(i + 1, j) - g(i - 1, j)) * S * .055, y = (g(i, j + 1) - g(i, j - 1)) * S * .055, n = 1 / Math.sqrt(x * x + y * y + .6), q = ((oy + j) * W + ox + i) * 4, H = g(i, j); D[q] = clamp(-x * n * .5 + .5) * 255; D[q + 1] = clamp(-y * n * .5 + .5) * 255; D[q + 2] = H * 255; D[q + 3] = smoothstep(0, .62, H) * 255; }
  }
  const t = new THREE.DataTexture(D, W, Hh); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
