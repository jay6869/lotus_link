"""Paints what the lotus and its leaves are made of: colour, and the slope of every vein, crease and rib.
The look was worked out in Blender first; this makes the same patterns small enough for the homepage.
Run: skin.py <assets folder>

petal.webp          two petals stacked, lying flat: base at the bottom, tip at the top
petal-relief.webp   the slope of both from edge to edge, in grey (0.5 is flat)
leaf.webp           a quarter of a lily pad unrolled: across = angle, up = middle to rim. Repeats four times round the leaf
leaf-relief.webp    its slopes the same way: across, then from the middle to the rim"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

assets = Path(sys.argv[1])


def ease(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def mix(a, b, k):
    return a + (b - a) * np.clip(k, 0, 1)[..., None]


def rgb(*c):
    return np.array(c, np.float32) / 255


def light(c):  # screen colour to amounts of light
    return np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)


def screen(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def stretch(h, low, high):
    a, b = np.percentile(h, low), np.percentile(h, high)
    return np.clip((h - a) / (b - a), 0, 1)


def small(a, w, h):
    return cv2.resize(a.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)


def save_colour(name, tiles, quality):
    # Row 0 of a tile is the base or the middle, and WebGL reads the first row of the file as v = 0.
    Image.fromarray((np.clip(np.concatenate(tiles), 0, 1) * 255 + .5).astype(np.uint8)).save(assets / name, quality=quality, method=6)


def save_slopes(name, heights, quality, wrap=False, both=False):
    """Slope per whole width or height of the tile, squeezed into -1..1. scene.js multiplies by the numbers printed here."""
    across, along = [], []
    for h in heights:
        wide = np.concatenate([h[:, -1:], h, h[:, :1]], 1) if wrap else np.pad(h, ((0, 0), (1, 1)), 'edge')
        tall = np.pad(h, ((1, 1), (0, 0)), 'edge')
        across.append((wide[:, 2:] - wide[:, :-2]) * h.shape[1] / 2)
        along.append((tall[2:] - tall[:-2]) * h.shape[0] / 2)
    tiles = []
    for kind, name_ in ((across, 'across'), (along, 'along'))[:2 if both else 1]:
        top = float(np.percentile(np.abs(np.stack(kind)), 99.7))
        print(f'  {name}: {name_} is 1 at a slope of {top:.1f}')
        tiles += [np.clip(k / top, -1, 1) * .5 + .5 for k in kind]
    Image.fromarray((np.concatenate(tiles) * 255 + .5).astype(np.uint8)).save(assets / name, quality=quality, method=6)


def petal(seed, W=1024, H=2048):
    rng = np.random.default_rng(seed)
    v, u = np.mgrid[0:H, 0:W].astype(np.float32)
    v, u = (v + .5) / H, (u + .5) / W * 2 - 1
    ys = v[:, 0]

    def noise(across, along, amp=1.):  # sizes in thousandths of the petal
        sx, sy = across * W / 2000, along * H / 1000
        k = max(1, int(min(sx, sy) / 3))
        n = cv2.GaussianBlur(rng.standard_normal((H // k, W // k)).astype(np.float32), (0, 0), sigmaX=max(.5, sx / k), sigmaY=max(.5, sy / k), borderType=cv2.BORDER_REFLECT)
        n = cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC)
        return (n - n.mean()) / n.std() * amp

    # Veins run from the base and fork on the way up, each with its own weight.
    veins, thick = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)

    def draw(path, wide, power, start, end=1.05):
        d, on = np.abs(u - path[:, None]), ease(start, start + .06, v) * (1 - ease(end - .1, end, v))
        np.maximum(veins, np.exp(-(d / wide[:, None]) ** 2) * on * power, out=veins)
        np.maximum(thick, np.exp(-(d / (wide[:, None] * 3.4)) ** 2) * on * power, out=thick)

    spots = np.linspace(-.90, .90, 19) + rng.uniform(-.020, .020, 19)
    for s in spots:
        path = s * (1 + .05 * np.sin(ys * 2.6 + .4)) + .006 * np.sin(ys * rng.uniform(5, 11) + rng.uniform(0, 6)) + .003 * np.sin(ys * rng.uniform(16, 28) + rng.uniform(0, 6))
        wide, power = rng.uniform(.0056, .0088) * (1.25 - .75 * ys), rng.uniform(.35, 1.) * (1.25 if abs(s) < .04 else 1)
        draw(path, wide, min(1, power), 0)
        for side in (-1, 1):
            if rng.random() > .75:
                continue
            a, gap = rng.uniform(.16, .62), (spots[1] - spots[0]) * rng.uniform(.30, .44)
            fork = path + side * gap * ease(a, a + .20, ys)
            draw(fork, wide * .68, power * .62, a)
            if rng.random() < .45:
                b = min(.86, a + rng.uniform(.14, .3))
                draw(fork + side * gap * .5 * ease(b, b + .16, ys), wide * .55, power * .42, b)
    veins *= 1 - .35 * ease(.86, 1., v)

    # Shape: pleats along the veins, soft creases, a little crumple, a fold down the middle.
    pleat = thick - cv2.GaussianBlur(thick, (0, 0), 17)
    crease = noise(38, 230, .5) + noise(90, 120, .55) + noise(16, 90, .20)
    height = pleat * .56 + veins * .30 + crease * .46 + noise(22, 26, .15) * ease(.2, .8, v) + noise(4, 26, .02)
    height = stretch(height - .5 * np.exp(-(u / .05) ** 2) * (1 - v) ** .5, .2, 99.8)

    # Colour: cream at the base, blush in the middle, pink gathering at the tip and the edges.
    pink = v ** 2.1 * .90 + np.abs(u) ** 2.4 * .24 * ease(.12, .7, v) + noise(120, 160, .040) + noise(5, 120, .034) * ease(.1, .5, v) + noise(30, 40, .014) + veins * .085 * ease(.2, .75, v)
    c = mix(np.broadcast_to(rgb(252, 243, 232), (H, W, 3)), rgb(252, 226, 222), ease(.04, .36, pink))
    c = mix(mix(c, rgb(245, 193, 196), ease(.30, .80, pink)), rgb(226, 128, 146), ease(.74, 1.14, pink) * .92)
    c = mix(c, rgb(240, 231, 176), ease(.24, .0, v + noise(20, 90, .02)) * .75)
    c *= 1 - (veins * .50 * ease(.05, .3, v))[..., None] * rgb(18, 46, 38)
    c *= 1 + (noise(2.4, 30, .012) + noise(26, 34, .010))[..., None]
    tip = ease(.962, 1., v + noise(40, 6, .004))
    c = mix(c, rgb(178, 112, 92), tip * .55)
    c = mix(c, rgb(255, 240, 234), ease(.972, 1., np.abs(u) + noise(3, 22, .006)) * .5 * (1 - ease(.9, 1, v)))
    # The same steps as the Blender material: a paler middle, and pink threads along the veins.
    c = light(c)
    c = mix(c, light(rgb(253, 238, 238)), .74 - .62 * ease(.5, 1, v))
    c = c * mix(np.ones((H, W, 3), np.float32), light(rgb(236, 180, 194)), veins * (.15 + .60 * ease(.08, .45, v)))
    c = c * (1 + (height - .5)[..., None] * rgb(28, 52, 48))  # light pools a little on the ridges
    return screen(small(c, 512, 1024)), small(height, 512, 1024)


def leaf(W=2048, H=1024, RIBS=5):
    rng = np.random.default_rng(5)
    r, th = np.mgrid[0:H, 0:W].astype(np.float32)
    r, th = (r + .5) / H, (th + .5) / W
    rs = r[:, 0]
    quarter = 6.2832 / 4

    def noise(size, amp=1.):
        """Grain as large as `size` of the distance to the middle, the same in both directions, and it repeats across."""
        w, h = 1024, 2048  # angle, and the logarithm of the distance
        n = rng.standard_normal((h, w)).astype(np.float32)
        s = size / quarter * w
        pad = min(w, int(s * 4) + 2)
        n = cv2.GaussianBlur(np.concatenate([n[:, -pad:], n, n[:, :pad]], 1), (0, 0), max(.6, s))[:, pad:-pad]
        n = cv2.remap(np.concatenate([n, n[:, :1]], 1), th * w, (np.log(np.maximum(r, .02)) / quarter * w) % (h - 1), cv2.INTER_LINEAR)
        return (n - n.mean()) / n.std() * amp

    rib, soft = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)

    def draw(path, wide, power, start, end=1.02):
        d = np.abs((th - path[:, None] + .5) % 1 - .5) * quarter * np.maximum(r, .015)
        on = ease(start - .015, start + .05, r) * (1 - ease(end - .12, end, r))
        np.maximum(rib, np.exp(-(d / wide[:, None]) ** 2) * on * power, out=rib)
        np.maximum(soft, np.exp(-(d / (wide[:, None] * 4.5)) ** 2) * on * power, out=soft)

    n = RIBS * 4  # ribs on the whole leaf
    for i in range(RIBS):
        base = (i + .5) / RIBS + rng.uniform(-.024, .024) + .0088 * np.sin(rs * rng.uniform(6, 12) + rng.uniform(0, 6)) * rs
        wide = .0145 * (1.15 - .80 * rs) * (1 - .2 * ease(.3, .6, rs))
        draw(base, wide, 1., 0, .6)
        a = rng.uniform(.36, .52)
        for s in (-1, 1):
            main = base + s * 4 / n * .25 * ease(a, .95, rs) ** .8
            draw(main, wide * .74, .82, a)
            b = rng.uniform(.62, .78)
            for q in (-1, 1):
                draw(main + q * s * 4 / n * .125 * ease(b, 1.02, rs) ** .8, wide * .55, .6, b, 1.)
            for _ in range(4):  # side ribs that leave at an angle
                c = rng.uniform(.18, .9)
                draw(main + s * 4 / n * .30 * np.clip((rs - c) / .3, 0, 1) ** .7, wide * .42, .38, c, min(1., c + .24))
    net = np.exp(-(noise(.030) / .07) ** 2) * .6 + np.exp(-(noise(.022) / .06) ** 2) * .45
    net *= ease(.05, .2, r)
    height = stretch(-.62 * soft + rib * .58 + net * .09 + noise(.12, .075) + noise(.034, .04), .1, 99.9)

    c = mix(np.broadcast_to(rgb(78, 104, 70), (H, W, 3)), rgb(116, 140, 96), .5 + noise(.30, .26) + noise(.06, .10))
    c = mix(c, rgb(146, 164, 104), ease(.42, 0, r) * .55)
    c = mix(mix(c, rgb(168, 182, 128), rib * .70 + soft * .10), rgb(134, 156, 100), net * .20)
    c = mix(c, rgb(150, 120, 74), ease(.93, 1., r + noise(.06, .016)) * .5)
    c = mix(c, rgb(118, 78, 52), ease(.982, 1., r + noise(.03, .006)) * .5)
    c = mix(c, rgb(128, 110, 62), ease(2.6, 3.4, noise(.014)) * .5)
    return small(c, 512, 512), small(height, 512, 512)


a, b, pad = petal(7), petal(23), leaf()
save_colour('petal.webp', [a[0], b[0]], 80)
save_slopes('petal-relief.webp', [a[1], b[1]], 72)
save_colour('leaf.webp', [pad[0]], 80)
save_slopes('leaf-relief.webp', [pad[1]], 66, wrap=True, both=True)
