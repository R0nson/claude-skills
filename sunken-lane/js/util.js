// Small maths, seeded randomness and noise shared by the simulation and the renderer.
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dist = (ax, az, bx, bz) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz)); // far faster than Math.hypot
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const turnTo = (a, b, step) => { const d = angDiff(a, b); return Math.abs(d) <= step ? b : a + Math.sign(d) * step; };

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash2(i, j, k = 0) {
  let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(k | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Noise {
  constructor(seed = 1) {
    const r = rng(seed); const p = this.p = new Uint8Array(512); const a = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
    for (let i = 0; i < 512; i++) p[i] = a[i & 255];
    this.gx = new Float32Array(256); this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const t = r() * TAU; this.gx[i] = Math.cos(t); this.gy[i] = Math.sin(t); }
  }
  // 2D gradient noise, about -1..1. A period makes it tile.
  at(x, y, per = 0) {
    const { p, gx, gy } = this; let xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi;
    let x1 = xi + 1, y1 = yi + 1;
    if (per) { xi = ((xi % per) + per) % per; yi = ((yi % per) + per) % per; x1 = ((x1 % per) + per) % per; y1 = ((y1 % per) + per) % per; }
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = p[p[xi & 255] + (yi & 255)], b = p[p[x1 & 255] + (yi & 255)], c = p[p[xi & 255] + (y1 & 255)], d = p[p[x1 & 255] + (y1 & 255)];
    const n0 = gx[a] * xf + gy[a] * yf, n1 = gx[b] * (xf - 1) + gy[b] * yf, n2 = gx[c] * xf + gy[c] * (yf - 1), n3 = gx[d] * (xf - 1) + gy[d] * (yf - 1);
    return (n0 + u * (n1 - n0) + v * (n2 + u * (n3 - n2) - n0 - u * (n1 - n0))) * 1.5;
  }
  fbm(x, y, oct = 4, per = 0, gain = .5) { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * this.at(x, y, per); n += a; a *= gain; x *= 2; y *= 2; per *= 2; } return s / n; }
  // tiling cellular noise: returns [F1, F2, cell hash]
  cell(x, y, per, jit = 1) {
    const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ((xi + i) % per + per) % per, cy = ((yi + j) % per + per) % per;
      const h = this.p[this.p[cx & 255] + (cy & 255)], h2 = this.p[h + 37];
      const dx = xi + i + .5 + (h / 255 - .5) * jit - x, dy = yi + j + .5 + (h2 / 255 - .5) * jit - y, d = dx * dx + dy * dy;
      if (d < f1) { f2 = f1; f1 = d; id = h / 255; } else if (d < f2) f2 = d;
    }
    return [Math.sqrt(f1), Math.sqrt(f2), id];
  }
}
