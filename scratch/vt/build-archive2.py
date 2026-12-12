#!/usr/bin/env python3
"""Builds a TSVT v2 archive: fixed-size BC7 tiles, Morton order, no tile index.

usage: build-archive2.py --source image.jpg --out file.tsvt2 [--skip-levels 1] [--uber 0] [--jobs 4]
Needs tools/bin/bc7tool (tools/fetch-bc7enc.sh), Pillow and NumPy.
"""
import argparse, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

PAYLOAD, BORDER = 128, 4
STRIDE = PAYLOAD + 2 * BORDER
TILE_BYTES = (STRIDE // 4) ** 2 * 16
HERE = os.path.dirname(os.path.abspath(__file__))


def morton(x, y):
    d = 0
    for i in range(16):
        d |= ((x >> i) & 1) << (2 * i) | ((y >> i) & 1) << (2 * i + 1)
    return d


def box(pix):
    h, w = pix.shape[:2]
    nw, nh = max(1, w // 2), max(1, h // 2)
    p = pix.astype(np.uint16)
    x0 = np.minimum(2 * np.arange(nw), w - 1)
    x1 = np.minimum(2 * np.arange(nw) + 1, w - 1)
    y0 = np.minimum(2 * np.arange(nh), h - 1)
    y1 = np.minimum(2 * np.arange(nh) + 1, h - 1)
    s = p[y0][:, x0] + p[y0][:, x1] + p[y1][:, x0] + p[y1][:, x1] + 2
    return (s >> 2).astype(np.uint8)


def tile_rgba(pix, tx, ty):
    h, w = pix.shape[:2]
    ys = (ty * PAYLOAD + np.arange(STRIDE) - BORDER) % h
    xs = (tx * PAYLOAD + np.arange(STRIDE) - BORDER) % w
    rgb = pix[ys][:, xs]
    out = np.empty((STRIDE, STRIDE, 4), np.uint8)
    out[..., :3] = rgb
    out[..., 3] = 255
    return out


def encode(tiles, uber):
    proc = subprocess.run([os.path.join(HERE, 'tools/bin/bc7tool'), str(STRIDE), str(STRIDE), str(uber)], input=b''.join(t.tobytes() for t in tiles), stdout=subprocess.PIPE, check=True)
    return proc.stdout


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--source', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--skip-levels', type=int, default=0)
    ap.add_argument('--uber', type=int, default=0)
    ap.add_argument('--jobs', type=int, default=4)
    a = ap.parse_args()
    Image.MAX_IMAGE_PIXELS = None
    pix = np.asarray(Image.open(a.source).convert('RGB'))
    for _ in range(a.skip_levels):
        pix = box(pix)
    levels = []
    while True:
        h, w = pix.shape[:2]
        levels.append({'pix': pix, 'w': w, 'h': h, 'tx': -(-w // PAYLOAD), 'ty': -(-h // PAYLOAD)})
        if levels[-1]['tx'] == 1 and levels[-1]['ty'] == 1:
            break
        pix = box(pix)
    key = 0
    for l in levels:
        l['key'] = key
        l['side'] = 1 << max(0, (max(l['tx'], l['ty']) - 1).bit_length())
        key += l['tx'] * l['ty']
    header = 64
    table = len(levels) * 32
    data_offset = (header + table + 255) // 256 * 256
    cursor = data_offset
    for l in reversed(levels):
        l['base'] = cursor
        cursor += l['side'] * l['side'] * TILE_BYTES
    out = bytearray(cursor)
    struct.pack_into('<8sIIIIIIIIIII', out, 0, b'TSVTILE2', 2, PAYLOAD, BORDER, levels[0]['w'], levels[0]['h'], len(levels), TILE_BYTES, 3, data_offset, cursor, key)
    for i, l in enumerate(levels):
        struct.pack_into('<8I', out, header + i * 32, l['w'], l['h'], l['tx'], l['ty'], l['key'], l['base'], l['side'], 0)
    for i, l in enumerate(levels):
        order = sorted(((morton(x, y), x, y) for y in range(l['ty']) for x in range(l['tx'])))
        chunks = [order[j:j + 16] for j in range(0, len(order), 16)]

        def work(chunk):
            return encode([tile_rgba(l['pix'], x, y) for _, x, y in chunk], a.uber)

        with ThreadPoolExecutor(a.jobs) as ex:
            blobs = list(ex.map(work, chunks))
        for chunk, blob in zip(chunks, blobs):
            for k, (m, x, y) in enumerate(chunk):
                o = l['base'] + m * TILE_BYTES
                out[o:o + TILE_BYTES] = blob[k * TILE_BYTES:(k + 1) * TILE_BYTES]
        print(f"level {i}: {l['w']}x{l['h']}, {len(order)} tiles", file=sys.stderr)
    open(a.out, 'wb').write(out)
    print(f"wrote {a.out}: {len(out) / 1e6:.2f} MB, {key} tiles, {len(levels)} levels, tile {TILE_BYTES} B")


main()
