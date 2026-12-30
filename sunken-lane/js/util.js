// Small maths, seeded randomness and noise shared by the simulation and the renderer.
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dist = (ax, az, bx, bz) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz)); // far faster than Math.hypot
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const turnTo = (a, b, step) => { const d = angDiff(a, b); return Math.abs(d) <= step ? b : a + Math.sign(d) * step; };

// Browsers disagree about the last digits of Math.sin and friends. Two players' battles must match to the last bit,
// so the simulation uses these versions, built only from + - * / and sqrt, which every browser computes identically.
const PIO2 = Math.PI / 2;
const kS = (x, z) => x + x * z * (-1.66666666666666324348e-01 + z * (8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)))));
const kC = z => 1 - .5 * z + z * z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 - z * 1.13596475577881948265e-11)))));
export const sin = a => { const k = Math.round(a / PIO2), x = a - k * PIO2, z = x * x; switch (k & 3) { case 0: return kS(x, z); case 1: return kC(z); case 2: return -kS(x, z); default: return -kC(z); } };
export const cos = a => { const k = Math.round(a / PIO2), x = a - k * PIO2, z = x * x; switch (k & 3) { case 0: return kC(z); case 1: return -kS(x, z); case 2: return -kC(z); default: return kS(x, z); } };
const kA = x => { const z = x * x, w = z * z; return x - x * (z * (3.33333333333329318027e-01 + w * (1.42857142725034663711e-01 + w * (9.09088713343650656196e-02 + w * (6.66107313738753120669e-02 + w * (4.97687799461593236017e-02 + w * 1.62858201153657823623e-02))))) + w * (-1.99999999998764832476e-01 + w * (-1.11111104054623557880e-01 + w * (-7.69187620504482999495e-02 + w * (-5.83357013379057348645e-02 - w * 3.65315727442169155270e-02))))); };
export const atan2 = (y, x) => {
  const ay = y < 0 ? -y : y, ax = x < 0 ? -x : x; if (!ax && !ay) return 0; const sw = ay > ax, t = sw ? ax / ay : ay / ax;
  let r = t > .4142135623730951 ? Math.PI / 4 + kA((t - 1) / (t + 1)) : kA(t); if (sw) r = PIO2 - r; if (x < 0) r = Math.PI - r; return y < 0 ? -r : r;
};
export const exp = x => { if (x < -700) return 0; const k = Math.round(x / Math.LN2), r = x - k * Math.LN2; let s = 1, t = 1; for (let i = 1; i < 14; i++) { t *= r / i; s += t; } const b = k < 0 ? .5 : 2; for (let i = k < 0 ? -k : k; i > 0; i--) s *= b; return s; };
export const hypot = (x, y) => Math.sqrt(x * x + y * y);

export function rng(seed) {
  let a = seed >>> 0; const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.state = () => a; return f;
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
    for (let i = 0; i < 256; i++) { const t = r() * TAU; this.gx[i] = cos(t); this.gy[i] = sin(t); }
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
// lists of unit numbers travel short: sorted, each as the step from the one before, in base 36
export const packIds = L => { const S = [...L].sort((a, b) => a - b); let p = 0; return S.length < 5 ? S : S.map(i => { const d = i - p; p = i; return d.toString(36); }).join('.'); };
export const unpackIds = l => { if (Array.isArray(l)) return l.slice(0, 60); if (typeof l !== 'string' || l.length > 3000) return []; let p = 0; return l.split('.').slice(0, 400).map(s => p += parseInt(s, 36) || 0); };
