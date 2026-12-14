"""For every tile with children: where each child vertex sits on this tile's own (coarser) surface, as a signed distance d
along the vertex normal, so a child can be drawn first on its parent's surface and slide to its own place (geomorph).
One d per position, so tiles that share a border vertex move it the same way. Output: pickle {tile key: (pids, d metres)}."""
import sys, pickle, time, numpy as np
src, out = sys.argv[1], sys.argv[2]
D = pickle.load(open(src, "rb")); pid = D["pid"]; lat = D["lattice"]; octn = D["oct"]
npos = D["npos"]
# one position and one normal per position id (first vertex of it)
first = np.full(npos, -1, np.int64); first[pid[::-1]] = np.arange(len(pid))[::-1]
P = (D["min"] + lat[first].astype(np.float64) * D["step"])
def octdec(o):
    x = (o & 255).astype(np.float64) / 255 * 2 - 1; y = (o >> 8).astype(np.float64) / 255 * 2 - 1
    z = 1 - np.abs(x) - np.abs(y); t = np.clip(-z, 0, None)
    x = x - np.sign(x) * t; y = y - np.sign(y) * t   # sign(0)=0 is harmless here
    n = np.stack([x, y, z], 1); return n / np.linalg.norm(n, axis=1, keepdims=True)
Nn = octdec(octn[first])
res = {}; stats = [0, 0, 0, 0.0]; t0 = time.time()
def closest_d(p, n, A, B, C):
    # closest point on triangles (Ericson), all pairs for the few vertices that had no ray hit
    out = np.zeros(len(p))
    for i in range(len(p)):
        ab = B - A; ac = C - A; ap = p[i] - A
        d1 = (ab * ap).sum(1); d2 = (ac * ap).sum(1)
        bp = p[i] - B; d3 = (ab * bp).sum(1); d4 = (ac * bp).sum(1)
        cp = p[i] - C; d5 = (ab * cp).sum(1); d6 = (ac * cp).sum(1)
        va = d3 * d6 - d5 * d4; vb = d5 * d2 - d1 * d6; vc = d1 * d4 - d3 * d2
        den = va + vb + vc; den = np.where(np.abs(den) < 1e-30, 1e-30, den)
        v = vb / den; w = vc / den
        q = A + ab * v[:, None] + ac * w[:, None]
        # regions outside the face: clamp by testing vertices and edges explicitly
        cand = [q]
        for (S, E) in ((A, B), (B, C), (C, A)):
            se = E - S; tt = np.clip(((p[i] - S) * se).sum(1) / np.maximum((se * se).sum(1), 1e-30), 0, 1)
            cand.append(S + se * tt[:, None])
        inside = (v >= 0) & (w >= 0) & (v + w <= 1)
        dist = [np.where(inside, ((cand[0] - p[i]) ** 2).sum(1), np.inf)] + [((c - p[i]) ** 2).sum(1) for c in cand[1:]]
        dist = np.stack(dist); k = np.unravel_index(np.argmin(dist), dist.shape)
        qq = cand[k[0]][k[1]]; out[i] = float(((qq - p[i]) * n[i]).sum())
    return out
def walk(n, key):
    if "children" not in n: return
    for i, k in enumerate(n["children"]): walk(k, key + (i,))
    own = np.unique(pid[n["indices"]])
    kids = np.unique(np.concatenate([pid[k["indices"]] for k in n["children"]]))
    todo = np.setdiff1d(kids, own, assume_unique=True)
    T = P[pid[n["indices"].reshape(-1, 3)]]; A = T[:, 0]; E1 = T[:, 1] - A; E2 = T[:, 2] - A
    lim = 4 * n["own_error"] + 2 * float(D["step"].max())
    d = np.zeros(len(todo)); miss = np.zeros(len(todo), bool)
    for s in range(0, len(todo), 384):
        o = P[todo[s:s + 384]][:, None, :]; dr = Nn[todo[s:s + 384]][:, None, :]
        h = np.cross(dr, E2[None]); a = (E1[None] * h).sum(2)
        a = np.where(np.abs(a) < 1e-18, 1e-18, a); f = 1 / a
        sv = o - A[None]; u = f * (sv * h).sum(2)
        q = np.cross(sv, E1[None]); v = f * (dr * q).sum(2); t = f * (E2[None] * q).sum(2)
        hit = (u >= -1e-4) & (v >= -1e-4) & (u + v <= 1 + 1e-4)
        at = np.where(hit, np.abs(t), np.inf); j = at.argmin(1); best = t[np.arange(len(j)), j]; bad = ~np.isfinite(at[np.arange(len(j)), j]) | (np.abs(best) > lim)
        d[s:s + 384] = np.where(bad, 0, best); miss[s:s + 384] = bad
    if miss.any():
        dd = closest_d(P[todo[miss]], Nn[todo[miss]], A, T[:, 1], T[:, 2]); d[miss] = np.clip(dd, -lim, lim)
    res[key] = (todo.astype(np.int64), d.astype(np.float32))
    stats[0] += len(todo); stats[1] += int(miss.sum()); stats[2] += 1; stats[3] = max(stats[3], float(np.abs(d).max()) if len(d) else 0)
    if stats[2] % 20 == 0: print(stats, f"{time.time()-t0:.0f}s", flush=True)
walk(D["root"], ())
print("done", stats, f"{time.time()-t0:.0f}s")
pickle.dump({"morph": res, "octpos": octn[first], "first": first}, open(out, "wb"))
