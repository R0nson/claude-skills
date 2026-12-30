# Simulated explosions

`js/gfx/particles.js` plays three short films of real gas and spray instead of drawing explosions from loose puffs:
a shell burst (thrown earth), a fuel fireball and a water column. They are simulated here, offline, and shipped as pictures in `assets/fx/`.

```
pip install numpy scipy numba pillow
python sim.py burst frames_burst 96 128      # also: fuel, splash, plume; arguments are kind, output folder, grid, frames
python bake.py frames_burst burst 8 256 0 1.41 17.5 p
```

- `sim.py` solves the moving gas on a 3D grid (burning fuel, buoyancy, pressure, swirl) and throws ballistic earth or water through it. A run at grid 96 took a few minutes on four cores.
- `bake.py` looks at every frame from the game's camera angle and writes 8 x 8 tiles into two sheets:
  `_a` = light arriving from the right, the left and above; `_b` = opacity, heat, light from the front.
  The shader mixes these by the direction of the sun, so one film works for every hour and every heading.
- Arguments of `bake.py`: frames folder, output name, tiles per side, tile size, first frame, step, height of the view in metres, `p` for a preview.
  The burst uses 17.5 m, the fireball 19 m, the water column 29 m (squeezed to half width).
