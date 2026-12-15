#!/usr/bin/env python3
"""Reorders a TSVT v2 archive into v3: the same BC7 tiles, grouped in region blocks.

A region is a quadtree subtree of depth D (default 3: 1 + 4 + 16 tiles). Its block holds the root tile,
then the 4 children in Morton order, then the 16 grandchildren in Morton order: coarse to fine.
Region blocks of a band stand in Morton order of the region root, so a region's address needs no index.

usage: build-archive3.py --in file.tsvt2 --out file.tsvt3 [--depth 3]
"""
import argparse, struct, sys


def morton(x, y):
    d = 0
    for i in range(16):
        d |= ((x >> i) & 1) << (2 * i) | ((y >> i) & 1) << (2 * i + 1)
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='src', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--depth', type=int, default=3)
    a = ap.parse_args()
    data = open(a.src, 'rb').read()
    assert data[:8] == b'TSVTILE2'
    h = struct.unpack_from('<8sIIIIIIIIIII', data, 0)
    levelCount, tileBytes = h[6], h[7]
    levels = []
    for i in range(levelCount):
        w, hh, tx, ty, key, base, side, _ = struct.unpack_from('<8I', data, 64 + i * 32)
        levels.append(dict(w=w, h=hh, tx=tx, ty=ty, key=key, base=base, side=side))
    bands = []
    b = 0
    while b * a.depth < levelCount:
        depth = min(a.depth, levelCount - b * a.depth)
        root = b * a.depth + depth - 1
        rl = levels[root]
        bands.append(dict(depth=depth, root=root, rside=1 << max(0, (max(rl['tx'], rl['ty']) - 1).bit_length()), tiles=(4 ** depth - 1) // 3))
        b += 1
    table = 64 + levelCount * 32 + len(bands) * 16
    cursor = (table + 255) // 256 * 256
    data_offset = cursor
    for band in reversed(bands):
        band['regionBytes'] = band['tiles'] * tileBytes
        band['base'] = cursor
        cursor += band['rside'] ** 2 * band['regionBytes']
    out = bytearray(cursor)
    struct.pack_into('<8sIIIIIIIIIIII', out, 0, b'TSVTILE3', 3, h[2], h[3], h[4], h[5], levelCount, tileBytes, h[8], data_offset, cursor, h[11], a.depth)
    for i, l in enumerate(levels):
        struct.pack_into('<8I', out, 64 + i * 32, l['w'], l['h'], l['tx'], l['ty'], l['key'], 0, 0, 0)
    for i, band in enumerate(bands):
        struct.pack_into('<4I', out, 64 + levelCount * 32 + i * 16, band['base'], band['regionBytes'], band['depth'], band['root'])
    for lv, l in enumerate(levels):
        band = bands[lv // a.depth]
        k = band['root'] - lv
        for ty in range(l['ty']):
            for tx in range(l['tx']):
                src = l['base'] + morton(tx, ty) * tileBytes
                inner = (4 ** k - 1) // 3 + morton(tx & ((1 << k) - 1), ty & ((1 << k) - 1))
                dst = band['base'] + morton(tx >> k, ty >> k) * band['regionBytes'] + inner * tileBytes
                out[dst:dst + tileBytes] = data[src:src + tileBytes]
    open(a.out, 'wb').write(out)
    print(f"wrote {a.out}: {len(out) / 1e6:.2f} MB, {len(bands)} bands, region {bands[0]['regionBytes']} B", file=sys.stderr)


main()
