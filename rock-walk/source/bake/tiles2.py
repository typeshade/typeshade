"""Tile tree of one scan, as build/tiles.py (lattice weld, centroid octree, leaf <= 4096, max level 6,
meshopt simplify to half with LockBorder + ErrorAbsolute, error = own + max(children)), but a vertex is
(lattice position, texture coordinate), so UV seams stay as duplicate positions, and the scan's vertex normal is kept."""
import sys, json, os, pickle, math, time
import numpy as np
import meshoptimizer as mo

gltf_path, out = sys.argv[1], sys.argv[2]
LEAF, MAXL, RATIO = 4096, 6, 0.5
g = json.load(open(gltf_path))
bufs = [open(os.path.join(os.path.dirname(gltf_path), b["uri"]), "rb").read() for b in g["buffers"]]
def acc(i):
    a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]
    off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    dt = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
    assert "byteStride" not in v or v["byteStride"] == comps * np.dtype(dt).itemsize
    return np.frombuffer(bufs[v["buffer"]], dt, a["count"] * comps, off).reshape(-1, comps) if comps > 1 else np.frombuffer(bufs[v["buffer"]], dt, a["count"], off)
P = []; T = []; N = []; I = []; base = 0
for m in g["meshes"]:
    for p in m["primitives"]:
        pos = acc(p["attributes"]["POSITION"]); idx = acc(p["indices"]).astype(np.int64)
        P.append(pos); T.append(acc(p["attributes"]["TEXCOORD_0"])); N.append(acc(p["attributes"]["NORMAL"])); I.append(idx + base); base += len(pos)
raw = np.concatenate(P).astype(np.float32); ridx = np.concatenate(I); ruv = np.concatenate(T).astype(np.float64); rn = np.concatenate(N).astype(np.float64)
print(f"source: {len(raw)} vertices, {len(ridx)//3} triangles, uv range {ruv.min(0)} {ruv.max(0)}")
out_uv = int(((ruv < 0) | (ruv > 1)).any(1).sum()); print("uv outside 0..1, clamped:", out_uv, "vertices"); ruv = ruv.clip(0, 1)
mn = raw.min(0).astype(np.float64); mx = raw.max(0).astype(np.float64)
step = np.float32((mx - mn) / 65535).astype(np.float64); minF = np.float32(mn).astype(np.float64)
q = np.round((raw.astype(np.float64) - mn) / np.where(step == 0, 1, step)).astype(np.int64)
pkey = q[:, 0] + q[:, 1] * 65536 + q[:, 2] * 4294967296
quv = np.clip(np.round(ruv * 65535), 0, 65535).astype(np.int64)
# position ids in first-occurrence order (as the position-only build), then vertices = unique (position id, uv)
uk, first, inv = np.unique(pkey, return_index=True, return_inverse=True)
order = np.argsort(first, kind="stable"); rank = np.empty(len(uk), np.int64); rank[order] = np.arange(len(uk))
pid_raw = rank[inv]; lattice_pos = q[first[order]].astype(np.uint16)
vkey = np.stack([pid_raw, quv[:, 0], quv[:, 1]], 1)
uv_, vfirst, vinv = np.unique(vkey, axis=0, return_index=True, return_inverse=True)
vinv = vinv.reshape(-1)
order = np.argsort(vfirst, kind="stable"); rank = np.empty(len(uv_), np.int64); rank[order] = np.arange(len(uv_))
remap = rank[vinv]; src = vfirst[order]
pid = pid_raw[src]; lattice = lattice_pos[pid]; uvq = quv[src].astype(np.uint16)
nrm = rn[src]; nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
def oct8(n):
    s = np.abs(n).sum(1, keepdims=True); p = n[:, :2] / s
    neg = n[:, 2] < 0
    px = np.where(neg, (1 - np.abs(p[:, 1])) * np.where(p[:, 0] >= 0, 1, -1), p[:, 0])
    py = np.where(neg, (1 - np.abs(p[:, 0])) * np.where(p[:, 1] >= 0, 1, -1), p[:, 1])
    return (np.clip(np.round((px * 0.5 + 0.5) * 255), 0, 255).astype(np.uint16) | (np.clip(np.round((py * 0.5 + 0.5) * 255), 0, 255).astype(np.uint16) << 8))
octn = oct8(nrm)
positions = (minF + lattice.astype(np.float64) * step).astype(np.float32)
tri = remap[ridx].reshape(-1, 3); ptri = pid[tri]
ok = (ptri[:, 0] != ptri[:, 1]) & (ptri[:, 1] != ptri[:, 2]) & (ptri[:, 0] != ptri[:, 2])
tri = tri[ok]
print(f"welded: {len(lattice_pos)} positions, {len(lattice)} vertices with uv ({len(lattice)/len(lattice_pos):.3f}x), {len(tri)} triangles")
# texel density: world size of one texel of the 8192 map, per triangle
W = positions.astype(np.float64)[tri]; U = uvq.astype(np.float64)[tri] / 65535
aw = np.linalg.norm(np.cross(W[:, 1] - W[:, 0], W[:, 2] - W[:, 0]), axis=1) / 2
au = np.abs((U[:, 1, 0] - U[:, 0, 0]) * (U[:, 2, 1] - U[:, 0, 1]) - (U[:, 2, 0] - U[:, 0, 0]) * (U[:, 1, 1] - U[:, 0, 1])) / 2
good = au > 1e-12; tw = np.sqrt(aw[good] / au[good]) / 8192
print(f"surface {aw.sum():.2f} m2, atlas used {au.sum()*100:.1f}%, texel mm: p5 {np.percentile(tw,5)*1000:.3f} median {np.median(tw)*1000:.3f} p95 {np.percentile(tw,95)*1000:.3f}; area-weighted {math.sqrt(aw.sum()/au.sum())/8192*1000:.3f}")
side = float((mx - mn).max())
cen = (positions[tri[:, 0]].astype(np.float64) + positions[tri[:, 1]] + positions[tri[:, 2]]) / 3
cen = cen.astype(np.float32).astype(np.float64)
def cells(c, level):
    n = 1 << level
    return np.clip(np.floor((c - mn) / side * n), 0, n - 1).astype(np.int64)
posc = np.ascontiguousarray(positions)
tiles = []
def build(level, morton, tris):
    node = {"level": level, "morton": morton, "ntris_src": int(len(tris))}
    if len(tris) > LEAF and level < MAXL:
        c = cells(cen[tris], level + 1)
        o = (c[:, 0] & 1) | ((c[:, 1] & 1) << 1) | ((c[:, 2] & 1) << 2)
        kids = [build(level + 1, morton * 8 + k, tris[o == k]) for k in range(8) if (o == k).any()]
        node["children"] = kids
        joined = np.ascontiguousarray(np.concatenate([k["indices"] for k in kids]).astype(np.uint32))
        total = len(joined) // 3
        target = max(1, min(LEAF, int(math.floor(total * RATIO)))) * 3
        dst = np.empty_like(joined); err = np.zeros(1, np.float32)
        n = mo.simplify(dst, joined, posc, target_index_count=target, target_error=1e9,
                        options=mo.SIMPLIFY_LOCK_BORDER | mo.SIMPLIFY_ERROR_ABSOLUTE, result_error=err)
        res = dst[:n].reshape(-1, 3); pt = pid[res]   # a collapse along a seam can leave a triangle whose two corners are the same position: drop it
        res = res[(pt[:, 0] != pt[:, 1]) & (pt[:, 1] != pt[:, 2]) & (pt[:, 0] != pt[:, 2])]
        node["indices"] = np.ascontiguousarray(res.reshape(-1)); node["error"] = float(err[0]) + max(k["error"] for k in kids)
        node["own_error"] = float(err[0])
    else:
        node["indices"] = np.ascontiguousarray(tri[tris].reshape(-1).astype(np.uint32)); node["error"] = 0.0; node["leaf"] = True
    tiles.append(node)
    return node
t0 = time.time()
sys.setrecursionlimit(10000)
root = build(0, 0, np.arange(len(tri)))
print(f"tiles: {len(tiles)}, root error {root['error']:.4f}, {time.time()-t0:.1f}s")
def open_edges(lists):   # on position ids, so UV seams do not count as holes
    e = []
    for l in lists:
        t = pid[l.reshape(-1, 3).astype(np.int64)]
        for k in range(3):
            a = t[:, k]; b = t[:, (k + 1) % 3]
            e.append(np.minimum(a, b) * 4294967296 + np.maximum(a, b))
    u, c = np.unique(np.concatenate(e), return_counts=True)
    return int((c == 1).sum())
full = open_edges([tri.reshape(-1).astype(np.uint32)])
rng = np.random.default_rng(1); cuts = []
for s in range(10):
    stop = 0.15 + 0.7 * rng.random(); picked = []
    def walk(n):
        if "children" not in n or (n["level"] > 0 and rng.random() < stop): picked.append(n["indices"])
        else:
            for k in n["children"]: walk(k)
    walk(root); cuts.append(open_edges(picked))
print("open edges: full", full, "random cuts", cuts)
lv = {}
for t in tiles:
    L = lv.setdefault(t["level"], [0, 0, 0, 0.0, 1e9]); L[0] += 1; L[1] += len(t["indices"]) // 3; L[2] = max(L[2], len(t["indices"]) // 3)
    if not t.get("leaf"): L[3] = max(L[3], t["error"]); L[4] = min(L[4], t["error"])
for k in sorted(lv): print(k, lv[k])
pickle.dump({"root": root, "lattice": lattice, "uv": uvq, "oct": octn, "pid": pid, "min": minF, "step": step, "side": side, "mn": mn, "ntri": len(tri), "npos": len(lattice_pos),
             "texel": float(math.sqrt(aw.sum() / au.sum()) / 8192)}, open(out, "wb"))
