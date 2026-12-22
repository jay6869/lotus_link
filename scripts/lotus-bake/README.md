# Light and texture for the homepage's lotus

The lotus on the homepage (`website/scene.js`) is drawn live, but its shadows are worked out here once and shipped as small pictures, so phones only have to look them up.

`bake.mjs` bends the petals with the page's own shader at 17 points of the story, `light.cpp` ray traces them, and `paint.py` packs the result:

- `petal-light.webp`: for 32 petals and sepals, how much sky each side sees (red outside, green inside) and how much sun gets past the others (blue)
- `floor-light.webp`: the same for the water and the leaf under the flower

`skin.py` paints what the flower is made of. The look was worked out first in a Blender scene, and this makes the same patterns small enough for a phone:

- `petal.webp`, `petal-relief.webp`: two petals, their colours and the slope of every vein and crease
- `leaf.webp`, `leaf-relief.webp`: a quarter of a lily pad, repeated round the leaf

It prints how steep the relief is. Those numbers go into `PETAL_F` and `PAD_F` in `scene.js` (`ACROSS`, `ALONG`), doubled.

Run it again after changing the petals (`OWN`, `SHAPE`, `petals` or the petal shader), the sun, or `open` and `az` in `WIDE`. It needs `g++`, Python with `numpy`, `opencv-python` and `pillow`, and `playwright-core` with Chrome. None of these are needed to build the app or the site.

```bash
PLAYWRIGHT_FROM=/folder/with/playwright-core/ CHROME=/path/to/chrome node scripts/lotus-bake/bake.mjs
node scripts/lotus-bake/bake.mjs 40   # quick and slightly grainy, for trying things out
python3 scripts/lotus-bake/skin.py website/assets   # only the colours and relief
```

Then make `pond.webp`, `pond-tall.webp` and `share.jpg` again from the new first shot.
