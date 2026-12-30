"""Explosions and burning wrecks, simulated once and kept as pictures (see bake.py).

A gas solver on a staggered grid over flat ground: MacCormack advection, an exact cosine-transform
pressure solve, burning fuel that heats, expands and leaves soot, buoyancy and vorticity confinement.

  python sim.py burst|fuel|splash|plume OUT [cells across] [frames]
"""
import sys, os, time, math
import numpy as np, numba as nb
from scipy.fft import dctn, idctn
kind, out = sys.argv[1], sys.argv[2]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 96; FR = int(sys.argv[4]) if len(sys.argv) > 4 else 64
os.makedirs(out, exist_ok=True); TH = int(os.environ.get('TH', 3)); nb.set_num_threads(TH)
SP = kind == 'splash'; THROWN = kind in ('burst', 'splash'); W = dict(burst=15., fuel=15., plume=9., splash=13.)[kind]; h = W / N; NZ = int(N * dict(burst=.95, fuel=1.15, plume=1.7, splash=2.1)[kind]); NX = NY = N; rng = np.random.default_rng(dict(burst=3, fuel=8, plume=5, splash=11)[kind]); F = np.float32

@nb.njit(fastmath=True, inline='always')
def tri(a, x, y, z):
    X, Y, Z = a.shape; x = min(max(x, 0.), X - 1.001); y = min(max(y, 0.), Y - 1.001); z = min(max(z, 0.), Z - 1.001); i = int(x); j = int(y); k = int(z); f = x - i; g = y - j; e = z - k
    c00 = a[i, j, k] * (1 - e) + a[i, j, k + 1] * e; c01 = a[i, j + 1, k] * (1 - e) + a[i, j + 1, k + 1] * e; c10 = a[i + 1, j, k] * (1 - e) + a[i + 1, j, k + 1] * e; c11 = a[i + 1, j + 1, k] * (1 - e) + a[i + 1, j + 1, k + 1] * e
    return (c00 * (1 - g) + c01 * g) * (1 - f) + (c10 * (1 - g) + c11 * g) * f
@nb.njit(fastmath=True, inline='always')
def vel(u, v, w, x, y, z): return tri(u, x + .5, y, z), tri(v, x, y + .5, z), tri(w, x, y, z + .5)  # cell-centre coordinates
@nb.njit(parallel=True, fastmath=True)
def sl(a, u, v, w, d, ox, oy, oz):  # semi-Lagrangian, midpoint rule; (ox, oy, oz) is where the samples sit in cell-centre coordinates
    r = np.empty_like(a); X, Y, Z = a.shape
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                x = i + ox; y = j + oy; z = k + oz; p, q, s = vel(u, v, w, x, y, z); p, q, s = vel(u, v, w, x - .5 * d * p, y - .5 * d * q, z - .5 * d * s); r[i, j, k] = tri(a, x - d * p - ox, y - d * q - oy, z - d * s - oz)
    return r
@nb.njit(parallel=True, fastmath=True)
def fixup(a, f, b, u, v, w, d, ox, oy, oz):  # MacCormack correction, limited to the values around the source point
    r = np.empty_like(a); X, Y, Z = a.shape
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                x = i + ox; y = j + oy; z = k + oz; p, q, s = vel(u, v, w, x, y, z); p, q, s = vel(u, v, w, x - .5 * d * p, y - .5 * d * q, z - .5 * d * s); I = min(max(int(x - d * p - ox), 0), X - 2); J = min(max(int(y - d * q - oy), 0), Y - 2); K = min(max(int(z - d * s - oz), 0), Z - 2)
                lo = 1e9; hi = -1e9
                for A in range(2):
                    for B in range(2):
                        for C in range(2): e = a[I + A, J + B, K + C]; lo = min(lo, e); hi = max(hi, e)
                r[i, j, k] = min(max(f[i, j, k] + .5 * (a[i, j, k] - b[i, j, k]), lo), hi)
    return r
def adv(a, U, d, o): f = sl(a, *U, d, *o); return fixup(a, f, sl(f, *U, -d, *o), *U, d, *o)
@nb.njit(parallel=True, fastmath=True)
def confine(u, v, w, eps, h, dt, wt):  # give back the small curls that the grid smooths away
    X, Y, Z = wt.shape; cx = np.zeros((X, Y, Z), np.float32); cy = np.zeros_like(cx); cz = np.zeros_like(cx); m = np.zeros_like(cx)
    for i in nb.prange(1, X - 1):
        for j in range(1, Y - 1):
            for k in range(1, Z - 1):
                a = ((w[i, j + 1, k] - w[i, j - 1, k]) - (v[i, j, k + 1] - v[i, j, k - 1])) * .5 / h; b = ((u[i, j, k + 1] - u[i, j, k - 1]) - (w[i + 1, j, k] - w[i - 1, j, k])) * .5 / h; c = ((v[i + 1, j, k] - v[i - 1, j, k]) - (u[i, j + 1, k] - u[i, j - 1, k])) * .5 / h; cx[i, j, k] = a; cy[i, j, k] = b; cz[i, j, k] = c; m[i, j, k] = math.sqrt(a * a + b * b + c * c)
    for i in nb.prange(2, X - 2):
        for j in range(2, Y - 2):
            for k in range(2, Z - 2):
                if wt[i, j, k] < .004: continue
                a = m[i + 1, j, k] - m[i - 1, j, k]; b = m[i, j + 1, k] - m[i, j - 1, k]; c = m[i, j, k + 1] - m[i, j, k - 1]; l = math.sqrt(a * a + b * b + c * c) + 1e-4; a /= l; b /= l; c /= l; q = eps * h * dt * min(1., wt[i, j, k] * 6)
                u[i, j, k] += q * (b * cz[i, j, k] - c * cy[i, j, k]); v[i, j, k] += q * (c * cx[i, j, k] - a * cz[i, j, k]); w[i, j, k] += q * (a * cy[i, j, k] - b * cx[i, j, k])
lam = sum(np.meshgrid(*[(2 - 2 * np.cos(np.pi * np.arange(n) / n)) for n in (NX, NY, NZ)], indexing='ij')).astype(F); lam[0, 0, 0] = 1
def project(u, v, w, div):  # make the flow expand by `div` and nothing else
    b = (u[1:] - u[:-1] + v[:, 1:] - v[:, :-1] + w[:, :, 1:] - w[:, :, :-1]) - div * h; b -= b.mean(); p = dctn(b, type=2, workers=TH, overwrite_x=True); p /= -lam; p[0, 0, 0] = 0; p = idctn(p, type=2, workers=TH, overwrite_x=True)
    u[1:-1] -= p[1:] - p[:-1]; v[:, 1:-1] -= p[:, 1:] - p[:, :-1]; w[:, :, 1:-1] -= p[:, :, 1:] - p[:, :, :-1]; w[:, :, 0] = 0
def noise(sc, seed):  # smooth random field, used to break up the sources
    r = np.random.default_rng(seed); n = [max(3, int(s * h / sc) + 3) for s in (NX, NY, NZ)]; g = r.normal(size=n).astype(F); x, y, z = [np.linspace(0, m - 1.01, s, dtype=F) for m, s in zip(n, (NX, NY, NZ))]
    from scipy.ndimage import map_coordinates; return map_coordinates(g, np.stack(np.meshgrid(x, y, z, indexing='ij')), order=2, mode='nearest').astype(F)

X, Y, Z = np.meshgrid((np.arange(NX, dtype=F) + .5) * h - W / 2, (np.arange(NY, dtype=F) + .5) * h - W / 2, (np.arange(NZ, dtype=F) + .5) * h, indexing='ij')
u = np.zeros((NX + 1, NY, NZ), F); v = np.zeros((NX, NY + 1, NZ), F); w = np.zeros((NX, NY, NZ + 1), F); s, T, fl, du = [np.zeros((NX, NY, NZ), F) for _ in range(4)]  # soot, heat, fuel, earth
C = (0., 0., 0.); jets = []
if THROWN:  # earth and water are thrown, not blown: streamers of clods and dust, slowed by the air according to their size
    NS, NP = 90, 260000; el = np.where(rng.random(NS) < .72, rng.normal(1.12, .24, NS), rng.uniform(.12, .5, NS)); el = np.minimum(el, math.pi - el); az = rng.uniform(0, math.tau, NS); sp = rng.uniform(.55, 1., NS) ** 1.5 * np.where(el > .55, 25, 18); wd = rng.uniform(.02, .085, NS)
    if SP: el = np.where(rng.random(NS) < .84, math.pi / 2 - np.abs(rng.normal(0, .06, NS)), rng.uniform(.8, 1.35, NS)); sp = np.where(el > 1.38, 12 + 14.5 * rng.random(NS) ** .8, rng.uniform(5, 9, NS)); wd = rng.uniform(.006, .02, NS); ms0 = 1
    ms = rng.uniform(.3, 1., NS) ** 2
    k = rng.choice(NS, NP, p=ms / ms.sum()); q = rng.random(NP) ** .8; q = np.clip(q + .035 * np.sin(q * rng.uniform(20, 60, NS)[k] + k), 0, 1); e = el[k] + rng.normal(0, 1, NP) * wd[k] * (1.5 - q); a = az[k] + rng.normal(0, 1, NP) * wd[k] * (1.5 - q) / np.maximum(.3, np.cos(el[k])); V = (np.stack([np.cos(a) * np.cos(e), np.sin(a) * np.cos(e), np.sin(e)], 1) * (sp[k] * (.12 + .88 * q))[:, None]).astype(F); Q = np.stack([rng.normal(0, .3 - .08 * SP, NP), rng.normal(0, .3 - .08 * SP, NP), np.abs(rng.normal(.1, .12, NP))], 1).astype(F); fine = rng.random(NP).astype(F); dr = ((.003 + .055 * fine ** 4) if SP else (.025 + .30 * fine ** 3)).astype(F); lag = np.where(q > .2, 0, rng.uniform(0, .08, NP)).astype(F)
@nb.njit(fastmath=True)
def fly(Q, V, dr, fine, u, v, w, h, W, dt, lin):
    for i in range(len(Q)):
        if Q[i, 2] < 0: continue
        x = (Q[i, 0] + W / 2) / h - .5; y = (Q[i, 1] + W / 2) / h - .5; z = Q[i, 2] / h - .5; a, b, c = vel(u, v, w, x, y, z); f = fine[i]; g = .25 + .75 * f; a = a * g - V[i, 0]; b = b * g - V[i, 1]; c = c * g - V[i, 2]; k = min(.9, dr[i] * math.sqrt(a * a + b * b + c * c) * dt + (.5 + 5 * f * f) * dt * lin); V[i, 0] += a * k; V[i, 1] += b * k; V[i, 2] += c * k - 9.8 * dt * (1 - .93 * min(1., f * 1.6)); Q[i, 0] += V[i, 0] * dt; Q[i, 1] += V[i, 1] * dt; Q[i, 2] += V[i, 2] * dt
@nb.njit(fastmath=True)
def splat(Q, m, h, W, X, Y, Z):
    r = np.zeros((X, Y, Z), np.float32)
    for i in range(len(Q)):
        x = (Q[i, 0] + W / 2) / h - .5; y = (Q[i, 1] + W / 2) / h - .5; z = max(0., Q[i, 2] / h - .5)
        if Q[i, 2] < 0 or x < 1 or y < 1 or x > X - 3 or y > Y - 3 or z > Z - 3: continue
        a = int(x); b = int(y); c = int(z); f = x - a; g = y - b; e = z - c
        for A in range(2):
            for B in range(2):
                for C in range(2): r[a + A, b + B, c + C] += m[i] * (f if A else 1 - f) * (g if B else 1 - g) * (e if C else 1 - e)
    return r
if kind == 'fuel':
    for i in range(10): a = i / 10 * math.tau + rng.uniform(-.3, .3); e = rng.uniform(.25, 1.2); jets.append((np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)]), rng.uniform(8, 17), rng.uniform(.45, .8), rng.uniform(.08, .22)))
def push(m, d, sp):  # drive the flow inside mask m
    for a, k in ((u, 0), (v, 1), (w, 2)):
        q = np.zeros_like(a); L = [slice(None)] * 3; R = [slice(None)] * 3; L[k] = slice(1, None); R[k] = slice(None, -1); q[tuple(R)] += m * .5; q[tuple(L)] += m * .5; t = d[k] * sp; a += (t - a) * np.clip(q, 0, 1)
n3, n4, n5 = noise(1.1, 3), noise(1.1, 4), noise(1.1, 5); n1, n2 = np.clip(noise(.8, 1), -1.5, 1.5), np.clip(noise(.35, 2), -1.5, 1.5); t = 0.; SUB = dict(burst=3, fuel=2, plume=2, splash=2)[kind]; fps = 30.; T0 = time.time(); warm = 70 if kind == 'plume' else 0
P = dict(burst=dict(rate=9., heat=1.8, soot=.22, exp=4., buoy=7., wt=.75, cool=1.5, conf=2.6, drag=.45, gust=16.), splash=dict(rate=9., heat=0., soot=0., exp=0., buoy=0., wt=0., cool=3., conf=1.5, drag=.3, gust=5.), fuel=dict(rate=1.7, heat=2.3, soot=1.25, exp=2.6, buoy=9., wt=.12, cool=.62, conf=2.6, drag=.25, gust=24.), plume=dict(rate=3.2, heat=2.2, soot=.6, exp=2.2, buoy=7.5, wt=.2, cool=1.1, conf=2.5, drag=.12, gust=9.))[kind]
for f in range(-warm, FR):
    for _ in range(SUB):
        dt = 1 / fps / SUB
        if kind == 'burst' and t < .06: m = np.exp(-((X ** 2 + Y ** 2) / .55 + (Z - .25) ** 2 / .4) * np.maximum(.25, 1 + .35 * n2)); fl += m * dt * 50; T += m * dt * 45; s += m * dt * 14
        if kind == 'fuel' and t < .2: m = np.exp(-((X ** 2 + Y ** 2) / 1.5 + (Z - .7) ** 2 / .9) * np.maximum(.25, 1 + .45 * n1 + .3 * n2)); fl += m * dt * 13; T += m * dt * 8; s += m * dt * 1.2
        if kind == 'plume': m = np.exp(-(((X - .5 * math.sin(t * 1.7)) ** 2 + (Y - .4 * math.cos(t * 2.3)) ** 2) / .5 + (Z - .25) ** 2 / .12) * (1 + .4 * np.sin(n1 * 3 + t * 7) + .3 * np.sin(n2 * 3 - t * 11))); fl += m * dt * 7; T += m * dt * 5; s += m * dt * .8
        for d, sp, r, te in jets:
            if t < te: q = np.clip(X * d[0] + Y * d[1] + Z * d[2], .2, 1.8); m = np.exp(-((X - d[0] * q) ** 2 + (Y - d[1] * q) ** 2 + (Z - d[2] * q) ** 2) / (r * r) * np.maximum(.25, 1 + .4 * n2)); push(np.clip(m * 1.4, 0, 1), d, sp); fl += m * dt * 6; T += m * dt * 4
        burn = np.minimum(fl, P['rate'] * dt * (.25 + fl)) * (T > .12); fl -= burn; T += burn * P['heat']; s += burn * P['soot']; div = burn / dt * P['exp'] * .16
        a = (P['buoy'] * T - P['wt'] * (s * .4 + (0 if THROWN else du * 1.6))) * dt; w[:, :, 1:-1] += .5 * (a[:, :, 1:] + a[:, :, :-1]); confine(u, v, w, P['conf'], h, dt, s + T * .5 + du * .3); g0 = P['gust'] * dt * math.exp(-t * 1.1) if kind != 'plume' else P['gust'] * dt; ph = t * 3.1; wt = np.minimum(1, (s + du + T * .5) * 3); u[1:-1] += g0 * .5 * (np.sin(n3 * 5 + ph)[1:] * wt[1:] + np.sin(n3 * 5 + ph)[:-1] * wt[:-1]); v[:, 1:-1] += g0 * .5 * (np.sin(n4 * 5 - ph)[:, 1:] * wt[:, 1:] + np.sin(n4 * 5 - ph)[:, :-1] * wt[:, :-1]); w[:, :, 1:-1] += g0 * .5 * (np.sin(n5 * 5 + ph)[:, :, 1:] * wt[:, :, 1:] + np.sin(n5 * 5 + ph)[:, :, :-1] * wt[:, :, :-1]); k = math.exp(-P['drag'] * dt); u *= k; v *= k; w *= k; project(u, v, w, div)
        U = (u.copy(), v.copy(), w.copy()); d = dt / h; s, T, fl = [np.maximum(adv(q, U, d, C), 0) for q in (s, T, fl)]; u, v, w = adv(u, U, d, (-.5, 0., 0.)), adv(v, U, d, (0., -.5, 0.)), adv(w, U, d, (0., 0., -.5))
        T /= (1 + P['cool'] * dt * (1 + 1.3 * np.minimum(T, 4))); s *= math.exp(-dt * (.5 if kind == 'burst' else .12)); t += dt
        if THROWN: fly(Q, V, dr, fine, u, v, w, h, W, dt, .12 if SP else .5)
    if THROWN:
        from scipy.ndimage import gaussian_filter as gf; m = (np.random.default_rng(1).gamma(.35, 1 / .35, NP) * 40 / NP / h ** 3).astype(F); c = splat(Q[fine < .45], m, h, W, NX, NY, NZ); e = splat(Q[fine >= .45], m, h, W, NX, NY, NZ); du = gf(c, .5) + gf(e, (.05 + .22 * t ** .7) * (.55 if SP else 1) / h) * math.exp(-t * (.6 if SP else .28)); du = du.astype(F)
    if f >= 0: np.savez(f'{out}/{f:03d}.npz', s=s.astype(np.float16), T=T.astype(np.float16), d=du.astype(np.float16), h=h)
    if f % 8 == 0 or f == FR - 1: print(f, 'soot', round(float(s.max()), 2), 'heat', round(float(T.max()), 2), 'fuel', round(float(fl.max()), 2), 'speed', round(float(max(abs(w).max(), abs(u).max())), 1), 'top', round(float(Z[(s + du) > .05].max(initial=0)), 1), round(time.time() - T0, 1), flush=True)
