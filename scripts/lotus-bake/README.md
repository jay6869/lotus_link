# Light for the homepage's lotus

The lotus on the homepage (`website/scene.js`) is drawn live, but its shadows are worked out here once and shipped as small pictures, so phones only have to look them up.

`bake.mjs` bends the petals with the page's own shader at 17 points of the story, `light.cpp` ray traces them, and `paint.py` packs the result and paints the petal:

- `petal-light.webp`: for 32 petals and sepals, how much sky each side sees (red outside, green inside) and how much sun gets past the others (blue)
- `floor-light.webp`: the same for the water and the leaf under the flower
- `petal.webp`: the petal's colours and veins

Run it again after changing the petals (`OWN`, `SHAPE`, `petals` or the petal shader), the sun, or `open` and `az` in `WIDE`. It needs `g++`, Python with `numpy`, `opencv-python` and `pillow`, and `playwright-core` with Chrome. None of these are needed to build the app or the site.

```bash
PLAYWRIGHT_FROM=/folder/with/playwright-core/ CHROME=/path/to/chrome node scripts/lotus-bake/bake.mjs
node scripts/lotus-bake/bake.mjs 40   # quick and slightly grainy, for trying things out
```

Then make `pond.webp`, `pond-tall.webp` and `share.jpg` again from the new first shot.
