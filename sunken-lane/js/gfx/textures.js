// Surfaces: scanned materials packed by tools/surfaces/bake.py, plus generated noise, water ripples, leaves and smoke.
import * as THREE from 'three';
import { Noise, clamp, smoothstep, lerp, rng, TAU } from '../util.js';
import { G } from './shared.js';

const N = new Noise(12), M = new Noise(91), LAYERS = 25, TILE = 512;
const strip = async (k, size) => { // one tall image, a tile per layer; read as raw numbers
  const im = new Image(); im.src = new URL(`../../assets/surf/${k}.webp`, import.meta.url).href; await im.decode(); const c = document.createElement('canvas'); c.width = size; c.height = size; const g = c.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(size * size * 4 * LAYERS); g.imageSmoothingQuality = 'high'; for (let l = 0; l < LAYERS; l++) { g.drawImage(im, 0, l * TILE, TILE, TILE, 0, 0, size, size); out.set(g.getImageData(0, 0, size, size).data, l * size * size * 4); } return out;
};
// tSurf: colour relative to the layer's mean + relative roughness. tSurfN: normal xy, height, ambient occlusion
export async function makeSurfaces(size, progress) {
  await progress?.(0); const [A, B, R] = await Promise.all(['c', 'n', 'r'].map(k => strip(k, size))); await progress?.(.5); for (let i = 0; i < A.length; i += 4) { A[i + 3] = R[i]; B[i + 3] = R[i + 1]; }
  { const l = 11, o = l * size * size * 4, H = new Float32Array(size * size), st = 1.6 * size / 128; for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const u = i / size, v = j / size; H[j * size + i] = clamp(.5 + N.fbm(u * 6, v * 6, 4, 6) * .5 + M.fbm(u * 13, v * 13, 3, 13) * .25); } for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const q = j * size + i, x = (H[j * size + (i + 1) % size] - H[j * size + (i + size - 1) % size]) * st, y = (H[((j + 1) % size) * size + i] - H[((j + size - 1) % size) * size + i]) * st, n = 1 / Math.sqrt(x * x + y * y + 1); B[o + q * 4] = (-x * n * .5 + .5) * 255; B[o + q * 4 + 1] = (-y * n * .5 + .5) * 255; B[o + q * 4 + 2] = H[q] * 255; B[o + q * 4 + 3] = 255; } } // water ripples
  await progress?.(.9); const T = d => { const t = new THREE.DataArrayTexture(d, size, size, LAYERS); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = size > 256 ? 8 : 4; t.needsUpdate = true; return t; };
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
    const spray = (ox, oy, n, len, wid, h, s, l) => { // twigs with side shoots and paired leaves, open enough to see through
      const cx = ox + S / 2, cy = oy + S / 2, T = []; for (let b = 0; b < n; b++) { const a = b / n * TAU + (R() - .5) * .7, L = S * (.27 + R() * .19), bend = (R() - .5) * .9; T.push([cx, cy, a, L, bend]); for (let k = 0; k < 2; k++) { const t = .3 + R() * .4, aa = a + bend * t * .5; T.push([cx + Math.cos(aa) * L * t, cy + Math.sin(aa) * L * t, a + (k ? 1 : -1) * (.5 + R() * .5), L * (.35 + R() * .25), (R() - .5) * .6]); } }
      T.sort((a, b) => a[3] - b[3]); T.forEach(([x, y, a, L, bend], q) => { const d = 1 - q / T.length, P = t => { const aa = a + bend * t * .5; return [x + Math.cos(aa) * L * t, y + Math.sin(aa) * L * t, aa + bend * .5 * t]; }; g.strokeStyle = 'rgba(66,54,36,1)'; g.lineWidth = S / 130; g.beginPath(); g.moveTo(x, y); for (let k = 1; k < 6; k++) g.lineTo(...P(k / 5).slice(0, 2)); g.stroke(); const m = Math.max(4, Math.round(L / S / len * 2.6)); for (let k = 1; k <= m; k++) { const [px, py, pa] = P(k / m); for (const sd of [-1, 1]) if (R() < .9) leaf(px, py, pa + sd * (.55 + R() * .75), S * len * (.65 + R() * .6), S * wid * (.8 + R() * .5), col(h, s, l - d * 9 + (sd > 0 ? 3 : -2))); } const e = P(1); leaf(e[0], e[1], e[2], S * len, S * wid, col(h, s, l + 3)); }); };
    const tufts = (ox, oy, h, s, l) => { const cx = ox + S / 2, cy = oy + S / 2; for (let b = 0; b < 15; b++) { const a = b / 15 * TAU + R() * .4, L = S * (.26 + R() * .14), x = cx + Math.cos(a) * L, y = cy + Math.sin(a) * L; g.strokeStyle = 'rgba(74,56,38,1)'; g.lineWidth = S / 100; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); for (let k = 0; k < 46; k++) { const t = .2 + R() * .85, sd = R() < .5 ? 1 : -1; leaf(cx + (x - cx) * t, cy + (y - cy) * t, a + sd * (.35 + R() * .75), S * (.07 + R() * .05), S * .0075, col(h, s, l - 7 + t * 9)); } } };
    const frond = (ox, oy) => { const x0 = ox + S * .02, x1 = ox + S * .98, cy = oy + S / 2; for (let sd = -1; sd < 2; sd += 2) for (let i = 0; i < 74; i++) { const t = i / 73, len = S * .43 * Math.sin(Math.PI * Math.min(1, .16 + t * .86)) ** .6 * (.86 + R() * .2); if (R() < .05) continue; leaf(lerp(x0, x1, t * .97), cy, sd * (1.18 - t * .62) + (R() - .5) * .1, len, S * .011, col(84, 40, 30 + R() * 5)); } g.strokeStyle = '#7d7a42'; g.lineWidth = S / 60; g.beginPath(); g.moveTo(x0, cy); g.lineTo(x1, cy); g.stroke(); };
    g.clearRect(0, 0, S * 2, S * 2); spray(0, 0, 8, .075, .026, 86, 36, 30); if (!needles) spray(S, 0, 9, .098, .013, 82, 30, 33); else tufts(S, 0, needles > 1 ? 104 : 88, 30, needles > 1 ? 22 : 27);
    if (!palm) spray(0, S, 9, .062, .023, 92, 34, 26); else frond(0, S);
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
