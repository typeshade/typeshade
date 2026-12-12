import numpy as np

np.seterr(over='ignore')
U = np.uint32


def pcg(v):
    v = v.astype(np.uint32)
    s = v * U(747796405) + U(2891336453)
    w = ((s >> ((s >> U(28)) + U(4))) ^ s) * U(277803737)
    return (w >> U(22)) ^ w


def lattice(ix, iy, octave):
    h = pcg(pcg(ix + U(octave) * U(2654435761)) ^ (iy * U(2246822519) + U(octave)))
    return (h >> U(8)).astype(np.float32) * np.float32(2.0 ** -23) - np.float32(1)


def value_noise(x, y, octave):
    sc = np.float32(2.0 ** -(octave + 2))
    px = x.astype(np.float32) * sc
    py = y.astype(np.float32) * sc
    fx, fy = np.floor(px), np.floor(py)
    ix, iy = fx.astype(np.uint32), fy.astype(np.uint32)
    tx, ty = px - fx, py - fy
    u = tx * tx * (np.float32(3) - np.float32(2) * tx)
    v = ty * ty * (np.float32(3) - np.float32(2) * ty)
    a, b = lattice(ix, iy, octave), lattice(ix + U(1), iy, octave)
    c, d = lattice(ix, iy + U(1), octave), lattice(ix + U(1), iy + U(1), octave)
    mix = lambda p, q, t: p * (np.float32(1) - t) + q * t
    return mix(mix(a, b, u), mix(c, d, u), v)
