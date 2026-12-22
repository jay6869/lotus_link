"""Packs the ray-traced light and paints the petal. Called by bake.mjs: paint.py <folder with the .ppm files> <assets folder>"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

light, assets = Path(sys.argv[1]), Path(sys.argv[2])


def pack(name, out, tile, tall):
    """Smooths the ray tracing grain inside each tile, then saves without loss: neighbouring tiles must not bleed."""
    px = np.asarray(Image.open(light / name)).astype(np.float32)
    for y in range(0, px.shape[0], tall):
        for x in range(0, px.shape[1], tile):
            px[y:y + tall, x:x + tile] = cv2.GaussianBlur(px[y:y + tall, x:x + tile], (3, 3), 0.7, borderType=cv2.BORDER_REPLICATE)
    px = np.round(px / 5) * 5  # 52 steps are plenty for soft light, and pack much smaller
    Image.fromarray(np.clip(px, 0, 255).astype(np.uint8)).save(assets / out, lossless=True, quality=100, method=6)


def petal(w=384, h=640, seed=7):
    rng = np.random.default_rng(seed)
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    v, u = (v + 0.5) / h, (u + 0.5) / w * 2 - 1

    def noise(across, along):
        n = cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), sigmaX=across, sigmaY=along)
        return n / n.std()

    def ease(a, b, x):
        x = np.clip((x - a) / (b - a), 0, 1)
        return x * x * (3 - 2 * x)

    def mix(a, b, k):
        return a + (b - a) * k[..., None]

    white, blush, rose, cream = (np.array(c, np.float32) for c in ((1, .975, .955), (.995, .880, .860), (.945, .715, .705), (.975, .945, .800)))
    # Pink gathers at the tip and along the edges, unevenly, like a brush running out of paint.
    pink = np.clip(v ** 2.1 * .90 + np.abs(u) ** 2.6 * .16 * ease(.1, .6, v) + noise(26, 60) * .035 + noise(2.2, 70) * .022 * ease(.1, .5, v), 0, 1)
    c = mix(mix(np.broadcast_to(white, (h, w, 3)), blush, ease(.05, .62, pink)), rose, ease(.55, 1.08, pink) * .85)
    c = mix(c, cream, ease(.30, .0, v) * .75)

    # Veins run from base to tip. Some start halfway up, between two older ones, and each has its own weight.
    lines = np.zeros((h, w), np.float32)
    spots = np.linspace(-.93, .93, 27) + rng.uniform(-.020, .020, 27)
    for i, spot in enumerate(spots):
        path = spot * (1 + .05 * np.sin(v * 3 + i)) + .010 * np.sin(v * rng.uniform(4, 9) + rng.uniform(0, 6))
        start = 0 if i % 2 == 0 else rng.uniform(.22, .42)
        if i % 2:
            path = path - np.sign(spot) * .034 * ease(start + .22, start, v)  # it leaves its neighbour in a curve
        wide = rng.uniform(.0050, .0085) * (1.25 - .5 * v)
        lines += np.exp(-((u - path) / wide) ** 2) * rng.uniform(.35, .9) * ease(start, start + .15, v)
    lines += np.exp(-(u / .013) ** 2) * .55
    lines *= ease(.0, .16, v) * ease(1.0, .72, v) * (1 - .55 * ease(.7, 1, np.abs(u)))
    c = c * (1 - np.clip(lines, 0, 1)[..., None] * np.array([.030, .105, .100], np.float32))
    # Fine silk between the veins.
    c = c * (1 + (noise(.8, 26) * .010 + noise(9, 14) * .006)[..., None])
    Image.fromarray((np.clip(c, 0, 1) * 255 + .5).astype(np.uint8)).save(assets / 'petal.webp', quality=86, method=6)


pack('petals.ppm', 'petal-light.webp', 12, 24)
pack('floor.ppm', 'floor-light.webp', 48, 48)
petal()
for name in ('petal-light.webp', 'floor-light.webp', 'petal.webp'):
    print(name, round((assets / name).stat().st_size / 1024), 'KB')
