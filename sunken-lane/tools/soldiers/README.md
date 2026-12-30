# Soldier pipeline

Rebuilds `assets/men/`: one body per nation, 18 weapons in a shared atlas, and the motion clips. The game only needs the output, so nobody has to run this to play.

    export MEN_SRC=/path/to/sources
    python bake.py us ua ru it de jp fr   # bodies, about 20 s each
    python arms.py                        # weapons
    python mocap.py                       # motion clips

Needs Python with numpy, scipy, trimesh, embreex, xatlas, meshoptimizer and pillow. `MEN_SRC` holds the downloads:

| Folder | Source | Licence |
|---|---|---|
| `x/mpfb`, `x/` clothes packs | MakeHuman community assets | CC0, except those listed below |
| `x/cmu/CMU_EcstasyMotion_BVH` | Carnegie Mellon motion capture database, BVH conversion by B. Hahne | Free for any use |
| `ph/` | Poly Haven models | CC0 |
| `pt/` | Poly Haven textures | CC0 |

CC-BY clothing used as a base and remodelled: jacket and trousers by Elvaerwyn and punkduck, riding boots by punkduck, biker boots by Mindfront.

`soldier.py` describes each nation's kit, `parts.py` builds helmets, webbing and pouches, `mos.py` makes the lower detail levels.
