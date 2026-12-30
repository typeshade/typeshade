#!/usr/bin/env python3
"""Residual statistics for the generator of gen/sandgen.shade.ts (DESIGN 7.4).

usage: residual.py work/sand-4k.rgb work/gen-4k.f32 [--json out/results/residual.json]
For each predictor P, residual = actual - P, quantized with step Q. Reports the size of the quantized residual
(zlib level 6 on the int8 bytes of 128 x 128 tiles, and the order-0 entropy), the PSNR of the reconstruction and the
fraction of tiles whose quantized residual is all zero. BC7 of the original is 128 x 128 x 1 B = 16384 B per tile.
"""
import json, math, subprocess, sys, zlib, os
import numpy as np

N, T = 4096, 128
rgb = np.fromfile(sys.argv[1], np.uint8).reshape(N, N, 3).astype(np.float32)
gen = np.fromfile(sys.argv[2], np.float32).reshape(N, N, 3) * 255


def box(a):
    return (a[0::2, 0::2] + a[0::2, 1::2] + a[1::2, 0::2] + a[1::2, 1::2]) / 4


def up2(a):
    def ax(a, axis):
        a = np.moveaxis(a, axis, 0)
        prev = np.concatenate([a[:1], a[:-1]])
        nxt = np.concatenate([a[1:], a[-1:]])
        out = np.empty((a.shape[0] * 2,) + a.shape[1:], a.dtype)
        out[0::2] = 0.75 * a + 0.25 * prev
        out[1::2] = 0.75 * a + 0.25 * nxt
        return np.moveaxis(out, 0, axis)
    return ax(ax(a, 0), 1)


parent_up = up2(box(rgb))
gen_detail = gen - up2(box(gen))
mean = rgb.reshape(-1, 3).mean(0)
predictors = {
    'none (mid grey 128)': np.full_like(rgb, 128),
    'constant image mean': np.broadcast_to(mean, rgb.shape),
    'generator': gen,
    'parent mip, bilinear': parent_up,
    'parent mip + generator detail': parent_up + gen_detail,
}


def entropy_bytes(q):
    total = 0.0
    for c in range(3):
        v, n = np.unique(q[..., c], return_counts=True)
        p = n / n.sum()
        total += -(p * np.log2(p)).sum() * q[..., c].size / 8
    return total


def tiles(a):
    return a.reshape(N // T, T, N // T, T, 3).transpose(0, 2, 1, 3, 4).reshape(-1, T, T, 3)


sample = np.arange(0, (N // T) ** 2, 4)
actual_t = tiles(rgb)
rows = []
for name, pred in predictors.items():
    pred = np.asarray(pred, np.float32)
    for Q in (2, 4, 8, 16):
        q = np.clip(np.round((rgb - pred) / Q), -127, 127).astype(np.int8)
        recon = np.clip(pred + q.astype(np.float32) * Q, 0, 255)
        mse = float(((recon - rgb) ** 2).mean())
        psnr = 10 * math.log10(255 ** 2 / mse) if mse > 0 else 99
        qt = tiles(q)
        zero = float((np.abs(qt).reshape(len(qt), -1).max(1) == 0).mean())
        zbytes = float(np.mean([len(zlib.compress(qt[i].tobytes(), 6)) for i in sample]))
        ebytes = float(np.mean([entropy_bytes(qt[i]) for i in sample]))
        rows.append(dict(predictor=name, Q=Q, psnr=psnr, zeroTiles=zero, zlibBytesPerTile=zbytes, entropyBytesPerTile=ebytes, residualStd=float((rgb - pred).std())))
        print(f"{name:32s} Q={Q:2d} PSNR {psnr:5.1f} dB  zero tiles {zero * 100:5.1f} %  zlib {zbytes:7.0f} B  entropy {ebytes:7.0f} B  std {rows[-1]['residualStd']:.1f}", flush=True)

rt = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../tools/bin/bc7rt')
ids = np.arange(0, (N // T) ** 2, 16)
sq = 0.0
cnt = 0
for i in ids:
    t = actual_t[i].astype(np.uint8)
    rgba = np.dstack([t, np.full((T, T, 1), 255, np.uint8)])
    dec = np.frombuffer(subprocess.run([rt, str(T), str(T), '0'], input=rgba.tobytes(), stdout=subprocess.PIPE, check=True).stdout, np.uint8).reshape(T, T, 4)
    sq += float(((dec[..., :3].astype(np.float32) - t) ** 2).sum())
    cnt += T * T * 3
bc7_psnr = 10 * math.log10(255 ** 2 / (sq / cnt))
print(f"BC7 (bc7enc uber 0) of the original: PSNR {bc7_psnr:.1f} dB, 16384 B per 128 x 128 tile (8 bpp, fixed), tiles measured {len(ids)}")
out = dict(rows=rows, bc7Psnr=bc7_psnr, bc7BytesPerTile=16384, meanRgb=mean.tolist())
if '--json' in sys.argv:
    json.dump(out, open(sys.argv[sys.argv.index('--json') + 1], 'w'), indent=1)
