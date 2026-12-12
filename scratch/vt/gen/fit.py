#!/usr/bin/env python3
"""Fits the parameters of gen/sandgen.shade.ts (mean, tint, 8 octave amplitudes) to the 4K sand image.

The luma power spectrum of the image is split into 8 octave rings. The power of each noise octave in the same
rings is measured with the NumPy mirror of the generator. A non-negative least squares gives the amplitudes.
usage: fit.py work/sand-4k.rgb gen/sandgen.shade.ts
"""
import re, sys, json, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sandgen_np as g

N = 4096
rgb = np.fromfile(sys.argv[1], np.uint8).reshape(N, N, 3).astype(np.float32) / 255
y = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
mean = rgb.reshape(-1, 3).mean(0)
S = 2048
crop = y[:S, :S] - y[:S, :S].mean()
fx = np.fft.fftfreq(S)
radius = np.hypot(fx[:, None], fx[None, :])
rings = [(2.0 ** -(j + 3), 2.0 ** -(j + 2)) for j in range(8)]
masks = [(radius >= lo) & (radius < hi) for lo, hi in rings]
power = lambda a: np.abs(np.fft.fft2(a)) ** 2
p_img = power(crop)
target = np.array([p_img[m].sum() for m in masks])
xs, ys = np.meshgrid(np.arange(S, dtype=np.uint32), np.arange(S, dtype=np.uint32))
M = np.zeros((8, 8))
for k in range(8):
    n = g.value_noise(xs, ys, k)
    pn = power(n - n.mean())
    M[:, k] = [pn[m].sum() for m in masks]
a2 = np.full(8, 1e-3)
for _ in range(20000):
    a2 *= (M.T @ target) / np.maximum(M.T @ (M @ a2), 1e-30)
amp = np.sqrt(a2)
cov_y = float(((y - y.mean()) ** 2).mean())
fit_var = float((M @ a2).sum() / (S * S) / (S * S))
tint = np.array([((rgb[..., c] - mean[c]) * (y - y.mean())).mean() / cov_y for c in range(3)], np.float32)
print('amplitudes', amp.round(4).tolist())
print('mean', mean.round(4).tolist(), 'tint', tint.round(4).tolist())
print('image luma std', cov_y ** 0.5, 'generator luma std (from fit)', fit_var ** 0.5)
src = open(sys.argv[2]).read()
src = re.sub(r'const MEAN: vec3 = vec3\([^)]*\);', 'const MEAN: vec3 = vec3(%.6f, %.6f, %.6f);' % tuple(mean), src)
src = re.sub(r'const TINT: vec3 = vec3\([^)]*\);', 'const TINT: vec3 = vec3(%.6f, %.6f, %.6f);' % tuple(tint), src)
for k in range(8):
    src = re.sub(r's \+= [0-9.e-]+ \* valueNoise\(x, y, %d,' % k, 's += %.6f * valueNoise(x, y, %d,' % (amp[k], k), src)
open(sys.argv[2], 'w').write(src)
json.dump({'amplitudes': amp.tolist(), 'mean': mean.tolist(), 'tint': tint.tolist()}, open('work/sandgen-params.json', 'w'), indent=1)
