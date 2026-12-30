# Packs scanned Poly Haven materials (CC0) into three image strips, one tile per surface layer.
#   SRC=<folder with <id>/{d,n,a,h}.jpg> OUT=assets/surf python -I bake.py
# c = colour relative to the tile's mean, stored as sqrt(ratio/4); n = normal xy + height; r = roughness relative to the mean, ambient occlusion
import os, numpy as np
from PIL import Image
S = 512; SRC, OUT = os.environ['SRC'], os.environ['OUT']
# layer: id, saturation of the colour variation, quarter turns, contrast, evening out of large blotches
L = [('leafy_grass', .8, 0, 1, .7), ('brown_mud_03', .8, 0, .9, .6), ('rocky_trail', .8, 0, 1, .6), ('old_stone_wall', .9, 0, 1, .4), ('white_plaster_rough_01', .4, 0, 1, .5), ('roof_slates_02', .9, 0, .9, .6),
     ('wood_planks_grey', 1, 0, 1, .3), ('green_metal_rust', .55, 0, 1.15, .2), ('aerial_rocks_02', .3, 0, .9, .3), ('bark_willow', 1, 0, 1, .4), ('rough_linen', .6, 0, 1.2, .5), None,
     ('damaged_plaster', .9, 0, 1, .2), ('concrete', 1, 1, 1, .3), ('castle_brick_07', .75, 0, .9, .5), ('clay_roof_tiles_02', .55, 0, .95, .5), ('weathered_brown_planks', 1, 0, 1, .3), ('corrugated_iron_02', 1, 0, 1, .3),
     ('rusty_metal_04', .9, 0, .85, .3), ('damp_sand', 1, 0, 1, .7), ('hessian_230', .8, 0, 1, .3), ('thatch_roof_angled', 1, 0, 1, .5), ('withered_grass', .8, 0, 1, .7), ('blue_metal_plate', .3, 0, 1.1, .3), ('cobblestone_floor_08', .9, 0, 1, .4)]
def load(i, k, mode='RGB'):
    a = np.asarray(Image.open(f'{SRC}/{i}/{k}.jpg').convert(mode).resize((S, S), Image.LANCZOS), np.float32) / 255
    return a
def blur(a, r): # wrap-around gaussian
    f = np.fft.fftfreq(S)[:, None] ** 2 + np.fft.fftfreq(S)[None, :] ** 2; g = np.exp(-2 * np.pi ** 2 * r * r * f)
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (g if a.ndim == 2 else g[..., None]), axes=(0, 1)))
C, N, R = [], [], []
for l in L:
    if l is None: C.append(np.full((S, S, 3), .5)); N.append(np.full((S, S, 3), .5)); R.append(np.full((S, S, 3), .5)); continue
    i, sat, turn, con, even = l; d = load(i, 'd') ** 2.2; n = load(i, 'n') * 2 - 1; a = load(i, 'a'); h = load(i, 'h', 'L') if os.path.exists(f'{SRC}/{i}/h.jpg') else np.full((S, S), .5, np.float32)
    big = blur(d, S / 7); m = d.mean((0, 1)); d = d / (big * even + m * (1 - even)); d /= d.mean((0, 1)); lum = d.mean(2, keepdims=True); d = lum + (d - lum) * sat; d = np.maximum(d, 1e-3) ** con; d /= d.mean((0, 1))
    lo, hi = np.percentile(h, [1, 99]); h = np.clip((h - lo) / max(hi - lo, 1e-3), 0, 1); r = a[..., 1] / a[..., 1].mean() * .5
    n = n / np.linalg.norm(n, axis=2, keepdims=True)
    if turn: d, h, r, a = (np.rot90(q, turn).copy() for q in (d, h, r, a)); n = np.rot90(n, turn).copy(); x, y = n[..., 0].copy(), n[..., 1].copy(); n[..., 0], n[..., 1] = -y, x
    C.append(np.sqrt(np.clip(d / 4, 0, 1))); N.append(np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, h])); R.append(np.dstack([r, a[..., 0], np.full((S, S), .5)]))
    print(i, 'rough', round(float(a[..., 1].mean()), 2), 'ao', round(float(a[..., 0].mean()), 2), 'tone sd', round(float(d.mean(2).std()), 2))
for k, X, q in (('c', C, 82), ('n', N, 88), ('r', R, 70)): # rows run bottom to top, the way the texture is read
    im = Image.fromarray((np.clip(np.concatenate([x[::-1] for x in X]), 0, 1) * 255 + .5).astype(np.uint8)); im.save(f'{OUT}/{k}.webp', quality=q, method=6); print(k, im.size, os.path.getsize(f'{OUT}/{k}.webp') // 1024, 'KB')
