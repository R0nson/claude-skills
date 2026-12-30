"""Turn simulated gas into two flipbooks the game can light itself.

  A  light arriving from the right, the left and above
  B  opacity, heat, light from the front
  python bake.py FRAMES_DIR OUT_NAME tiles_per_row tile_px [first] [step] [view height] [preview]
"""
import sys, glob, math, numpy as np
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import affine_transform, gaussian_filter
from PIL import Image
src, out, G, S = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); first = int(sys.argv[5]) if len(sys.argv) > 5 else 0; step = float(sys.argv[6]) if len(sys.argv) > 6 else 1; VH = float(sys.argv[7]) if len(sys.argv) > 7 else 13; PRE = len(sys.argv) > 8; POW = 1 if 'plume' in out else 1.5  # more pictures early, when everything moves fast
ASP = .5 if 'splash' in out else 1.; EL = math.radians(38); files = sorted(glob.glob(src + '/[0-9]*.npz')); n = G * G; F = np.float32
SIG = dict(s=2.6, d=3.4)  # how quickly soot and flying earth swallow light, per metre
def frame(i):
    t = first + (i / (n - 1)) ** POW * step * (n - 1); a, b = [np.load(files[min(len(files) - 1, int(q))]) for q in (t, t + .999)]; w = t % 1; g = lambda k: a[k].astype(F) * (1 - w) + b[k].astype(F) * w if w else a[k].astype(F); h = float(a['h']); s, T, d = g('s'), g('T'), g('d'); NX, NY, NZ = s.shape
    # camera axes: x right, r up on screen, q towards the viewer; looking down by EL. The tile shows VH metres, ground centre at 22% height.
    M = S; vx = VH / M; D = int(VH * 1.0 / vx * .62); c, e = math.cos(EL), math.sin(EL); R = np.array([[1, 0, 0], [0, -e, -c], [0, c, -e]], F).T  # columns are screen axes in grid space, viewer at -y
    R = np.array([[1, 0, 0], [0, e, -c], [0, c, e]], F)  # grid = R @ (right, up, viewer); viewer sits at -y, +z
    A = R * (vx / h); A[:, 0] *= ASP; o = np.array([-M / 2 + .5, -M * .22, -D * .5], F); off = A @ o + np.array([NX / 2 - .5, NY / 2 - .5, -.5 + .0], F); rs = lambda v: affine_transform(v, A, off, (M, M, D), order=1, mode='constant', cval=0, prefilter=False)
    s, T, d = rs(gaussian_filter(s, .7)), rs(gaussian_filter(T, .6)), rs(gaussian_filter(d, .7)); ext = (s * SIG['s'] + d * SIG['d']) * vx; hot = np.clip(T - .55, 0, 9); ext *= 1 / (1 + hot * .5)
    def lit(ax, rev):  # light through the cloud along one axis, with a softer tail for light that bounces inside
        x = np.flip(ext, ax) if rev else ext; t = np.cumsum(x, ax) - x * .5; t = np.flip(t, ax) if rev else t; return .62 * np.exp(-t) + .27 * np.exp(-t * .32) + .11 * np.exp(-t * .1)
    r, l, u, f = lit(0, True), lit(0, False), lit(1, True), lit(2, True); tv = np.exp(-(np.flip(np.cumsum(np.flip(ext, 2), 2), 2) - ext)); wt = tv * (1 - np.exp(-ext)); al = wt.sum(2); k = 1 / np.maximum(al, 1e-4)
    em = (tv * np.clip(T - .35, 0, 4) ** 1.6).sum(2) * vx * 1.05; m = lambda q: (q * wt).sum(2) * k
    return [np.clip(q, 0, 1).T[::-1] for q in (m(r), m(l), m(u), al, 1 - np.exp(-em), m(f))]
with ThreadPoolExecutor(3) as ex: Q = list(ex.map(frame, range(n)))
edge = np.ones((S, S), F); q = np.minimum(np.arange(S), np.arange(S)[::-1]) / (S * .035); q = np.clip(q, 0, 1); edge = np.minimum(q[:, None], q[None, :])
A, B = np.zeros((G * S, G * S, 3), F), np.zeros((G * S, G * S, 3), F)
for i, q in enumerate(Q):
    y, x = i // G * S, i % G * S; a = q[3] * edge; has = np.clip(a * 30, 0, 1)
    for k, z in enumerate((q[0], q[1], q[2])): A[y:y + S, x:x + S, k] = z * has + (1 - has) * gaussian_filter(z * has, 6) / np.maximum(gaussian_filter(has, 6), .05)
    B[y:y + S, x:x + S] = np.stack([a, q[4] * edge, q[5] * has], 2)
sv = lambda a, p: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, quality=86, subsampling=0, optimize=True); sv(A, out + '_a.jpg'); sv(B, out + '_b.jpg')
if PRE:  # what it looks like with an afternoon sun from the upper left
    alb = np.array([.8, .84, .86]) if 'splash' in out else np.array([.42, .37, .31]) if 'burst' in out else np.array([.16, .15, .14]); L = A[..., 1:2] * .9 + A[..., 2:3] * .75 + B[..., 2:3] * .25; c = alb * (L * np.array([1.35, 1.2, .98]) * 1.35 + np.array([.32, .38, .46]) * .6); H = B[..., 1:2]; fire = np.array([6.5, 1.75, .24]) * H ** 2 * (1 + 3 * H * H) + np.array([3., 2.3, 1.2]) * H ** 7 * 3; al = np.clip(B[..., :1], 0, 1); im = np.array([.13, .16, .06]) * (1 - al) + c * al + fire * .6; im = im / (1 + im * .6) * 1.25; Image.fromarray((np.clip(im, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(out + '_pre.jpg', quality=88)
