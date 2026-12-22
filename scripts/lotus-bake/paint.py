"""Packs the ray-traced light. Called by bake.mjs: paint.py <folder with the .ppm files> <assets folder>"""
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


pack('petals.ppm', 'petal-light.webp', 12, 24)
pack('floor.ppm', 'floor-light.webp', 48, 48)
for name in ('petal-light.webp', 'floor-light.webp'):
    print(name, round((assets / name).stat().st_size / 1024), 'KB')
