"""Round 3 page pyramid. Each page is one WebP 260 x 1076: colour 256 px + 2 px gutter (rows 0..259), then the OBJECT-SPACE
normal at the SAME resolution as the colour, as three grey images x, y, z (rows 272..531, 544..803, 816..1075), so shading no
longer depends on which LOD level of the mesh is drawn, and nothing is kept below the source's 8K.

Object normals are baked from the full-resolution scan mesh: the mesh is rasterised in UV space at 4096 px, and at each texel
the scan's tangent-space normal map is turned into object space with the same derivative cotangent frame the page shader used
(T, B from the triangle's position and uv edges, N = interpolated vertex normal). No reduction: normal mip 0 is 8192 px like the colour. Sources are the 8K PNGs (16 bit, read as 8 bit).
Usage: tex3.py tag diff.jpg nor_gl.jpg quality out.pkl"""
import sys, pickle, io, time, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
tag, diff, nor, quality, out = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
import os
PAGE = int(os.environ.get("PAGE", 256)); GUT, SIZE = 2, 8192; STRIDE = {256: 272, 128: 144}[PAGE]
R = 8192  # bake resolution = source resolution
t0 = time.time()
d = pickle.load(open(f"c{tag}.pkl", "rb"))
def leaves(n, o):
    if "children" in n:
        for k in n["children"]: leaves(k, o)
    else: o.append(n["indices"])
    return o
tri = np.concatenate(leaves(d["root"], [])).reshape(-1, 3).astype(np.int64)
P = d["min"][None, :] + d["lattice"].astype(np.float64) * d["step"][None, :]
UV = d["uv"].astype(np.float64) / 65535 * R
o = d["oct"].astype(np.int64); e = np.stack([(o & 255) / 255 * 2 - 1, (o >> 8) / 255 * 2 - 1], 1)
z = 1 - np.abs(e).sum(1); t = np.maximum(-z, 0); xy = e - np.where(e >= 0, t[:, None], -t[:, None])
NV = np.concatenate([xy, z[:, None]], 1); NV /= np.linalg.norm(NV, axis=1, keepdims=True)
tm = np.asarray(Image.open(nor).convert("RGB"), np.float32)[:, :, :2] / 255 * 2 - 1
assert tm.shape[:2] == (R, R)
print(tag, "triangles", len(tri), "load", f"{time.time()-t0:.0f}s", flush=True)
acc = np.zeros((R, R, 3), np.float32); cov = np.zeros((R, R), bool)
U0, U1, U2 = UV[tri[:, 0]], UV[tri[:, 1]], UV[tri[:, 2]]
lo = np.ceil(np.minimum(np.minimum(U0, U1), U2) - 0.5).astype(np.int64); hi = np.floor(np.maximum(np.maximum(U0, U1), U2) - 0.5).astype(np.int64)
lo = np.clip(lo, 0, R - 1); hi = np.clip(hi, 0, R - 1)
w = hi[:, 0] - lo[:, 0] + 1; h = hi[:, 1] - lo[:, 1] + 1
ok = (w > 0) & (h > 0); size = np.maximum(w, h)
E1 = P[tri[:, 1]] - P[tri[:, 0]]; E2 = P[tri[:, 2]] - P[tri[:, 0]]; D1 = U1 - U0; D2 = U2 - U0
area = D1[:, 0] * D2[:, 1] - D1[:, 1] * D2[:, 0]
ok &= np.abs(area) > 1e-12
done = 0
for k in (1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 4096):
    sel = np.nonzero(ok & (size <= k) & (size > k // 2 if k > 1 else True))[0]
    for c0 in range(0, len(sel), max(1, 2_000_000 // (k * k))):
        s = sel[c0:c0 + max(1, 2_000_000 // (k * k))]
        gy, gx = np.meshgrid(np.arange(k), np.arange(k), indexing="ij")
        X = lo[s, 0][:, None] + gx.reshape(1, -1); Y = lo[s, 1][:, None] + gy.reshape(1, -1)
        valid = (X <= hi[s, 0][:, None]) & (Y <= hi[s, 1][:, None])
        px = X + 0.5 - U0[s, 0][:, None]; py = Y + 0.5 - U0[s, 1][:, None]
        a = area[s][:, None]
        b1 = (px * D2[s, 1][:, None] - py * D2[s, 0][:, None]) / a
        b2 = (D1[s, 0][:, None] * py - D1[s, 1][:, None] * px) / a
        b0 = 1 - b1 - b2; eps = -1e-6
        inside = valid & (b0 >= eps) & (b1 >= eps) & (b2 >= eps)
        ti, ci = np.nonzero(inside)
        if not len(ti): continue
        S = s[ti]; xx = X[ti, ci]; yy = Y[ti, ci]; w0 = b0[ti, ci][:, None]; w1 = b1[ti, ci][:, None]; w2 = b2[ti, ci][:, None]
        n = NV[tri[S, 0]] * w0 + NV[tri[S, 1]] * w1 + NV[tri[S, 2]] * w2; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        e1 = E1[S]; e2 = E2[S]; d1 = D1[S]; d2 = D2[S]
        dp2perp = np.cross(e2, n); dp1perp = np.cross(n, e1)
        sg = np.sign(np.einsum("ij,ij->i", e1, dp2perp))[:, None]
        T = (dp2perp * d1[:, :1] + dp1perp * d2[:, :1]) * sg; B = (dp2perp * d1[:, 1:] + dp1perp * d2[:, 1:]) * sg
        inv = 1 / np.sqrt(np.maximum(np.maximum((T * T).sum(1), (B * B).sum(1)), 1e-30))[:, None]
        tt = tm[yy, xx].astype(np.float64); tz = np.sqrt(np.maximum(1 - (tt * tt).sum(1), 0))[:, None]
        on = T * inv * tt[:, :1] - B * inv * tt[:, 1:] + n * tz; on /= np.maximum(np.linalg.norm(on, axis=1, keepdims=True), 1e-12)
        acc[yy, xx] = on; cov[yy, xx] = True; done += len(ti)
print(tag, "covered texels", int(cov.sum()), f"({cov.mean()*100:.1f}%)", f"{time.time()-t0:.0f}s", flush=True)
# fill around the charts so that filtering and mips never pull in empty texels
for it in range(24):
    if cov.all(): break
    s = np.zeros_like(acc); c = np.zeros((R, R), np.float32); cf = cov.astype(np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        s += np.roll(acc * cf[:, :, None], (dy, dx), (0, 1)); c += np.roll(cf, (dy, dx), (0, 1))
    new = (~cov) & (c > 0); acc[new] = s[new] / c[new][:, None]; cov |= new
acc[~cov] = (0, 0, 1)
def nrm(a): return a / np.maximum(np.linalg.norm(a, axis=2, keepdims=True), 1e-12)
def half(a): return nrm(a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 3).mean((1, 3)))
nf = nrm(acc); del acc; assert nf.shape[0] == SIZE
print(tag, "object normals baked", f"{time.time()-t0:.0f}s", flush=True)
# pages
uv = d["uv"].astype(np.float64) / 65535 * SIZE; Tt = uv[tri]; n0 = SIZE // PAGE
lo2 = np.floor((Tt.min(1) - 1) / PAGE).astype(int).clip(0, n0 - 1); hi2 = np.floor((Tt.max(1) + 1) / PAGE).astype(int).clip(0, n0 - 1)
used = np.zeros((n0, n0), bool); span = (hi2 - lo2).max(1)
for i in np.nonzero(span > 0)[0]: used[lo2[i, 1]:hi2[i, 1] + 1, lo2[i, 0]:hi2[i, 0] + 1] = True
used[lo2[span == 0, 1], lo2[span == 0, 0]] = True
im = Image.open(diff).convert("RGB"); assert im.size == (SIZE, SIZE)
pages = {}; mip = 0; tot = []
while True:
    a = np.asarray(im); n = a.shape[0] // PAGE
    q = np.clip(np.round((nf * 0.5 + 0.5) * 255), 0, 255).astype(np.uint8)
    ap = np.pad(a, ((GUT, GUT), (GUT, GUT), (0, 0)), mode="edge"); bp = np.pad(q, ((GUT, GUT), (GUT, GUT), (0, 0)), mode="edge"); by = 0
    W = PAGE + 2 * GUT
    for y, x in zip(*np.nonzero(used)):
        img = np.empty((3 * STRIDE + W, W, 3), np.uint8)
        col = ap[y * PAGE:y * PAGE + W, x * PAGE:x * PAGE + W]
        img[:W] = col; img[W:STRIDE] = col[-1:]
        t_ = bp[y * PAGE:y * PAGE + W, x * PAGE:x * PAGE + W]
        for c in range(3):
            r0 = STRIDE * (c + 1); img[r0:r0 + W] = t_[:, :, c:c + 1]
            if c < 2: img[r0 + W:r0 + STRIDE] = t_[-1:, :, c:c + 1]
        buf = io.BytesIO(); Image.fromarray(img).save(buf, "WEBP", quality=quality, method=4)
        pages[(mip, int(x), int(y))] = buf.getvalue(); by += len(buf.getvalue())
    tot.append((mip, int(used.sum()), by)); print("mip", mip, "pages", int(used.sum()), "bytes", by, f"{time.time()-t0:.0f}s", flush=True)
    if n == 1: break
    im = im.reduce(2); nf = half(nf)
    used = used.reshape(n // 2, 2, n // 2, 2).any((1, 3)); mip += 1
print("total", sum(t[2] for t in tot), "bytes,", sum(t[1] for t in tot), "pages")
pickle.dump({"pages": pages, "page": PAGE, "gutter": GUT, "size": SIZE, "quality": quality, "w": PAGE + 2 * GUT, "h": 3 * STRIDE + PAGE + 2 * GUT, "ny": STRIDE, "nstride": STRIDE, "nx2": 0, "np": PAGE, "normal": "object"}, open(out, "wb"))
