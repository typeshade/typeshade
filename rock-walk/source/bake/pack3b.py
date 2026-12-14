"""Round 3: pack the given scans (name:tag:pagefile ...), object-space normal pages, new layout at scale 1. Pack both rocks, geometry and texture pages, into one static scene file (TSGW0002).
Vertex = 16 bytes: [x y z u16 lattice, oct normal u16] [u v u16, d s16, 0]. d = signed distance along the normal to the parent tile's
surface in units of the parent's 'cds' (for the geomorph). Each tile payload starts with the list of texture pages it touches.
Order: header | texture mip 5 | geometry L0 | texture mip 4 | geometry L1..L6 | texture mips 3, 2, 1, 0.
Texture pages inside a mip follow the Hilbert order of the leaf tiles that use them, so geometry and texture of one place sit together."""
import pickle, sys, zlib, json, os, struct, math
import numpy as np, meshoptimizer as mo
OUT = sys.argv[1]; SPEC = [a.split(":") for a in sys.argv[2:]]; BLOCK = 65536; MAXL = 6; import os; PG = int(os.environ.get('PAGE', 256)); G = 8192 // PG; NM = G.bit_length(); LISTMAX = int(os.environ.get('LISTMAX', 48))
def deflate(b):
    c = zlib.compressobj(9, zlib.DEFLATED, -15); return c.compress(bytes(b)) + c.flush()
def hilbert3(X, b):
    X = np.array(X, np.int64).copy(); M = 1 << (b - 1); Q = M
    while Q > 1:
        P = Q - 1
        for i in range(3):
            m = (X[:, i] & Q) != 0
            X[m, 0] ^= P
            t = (X[~m, 0] ^ X[~m, i]) & P
            X[~m, 0] ^= t; X[~m, i] ^= t
        Q >>= 1
    for i in range(1, 3): X[:, i] ^= X[:, i - 1]
    t = np.zeros(len(X), np.int64); Q = M
    while Q > 1:
        m = (X[:, 2] & Q) != 0; t[m] ^= Q - 1; Q >>= 1
    for i in range(3): X[:, i] ^= t
    idx = np.zeros(len(X), np.int64)
    for bit in range(b - 1, -1, -1):
        for i in range(3): idx = (idx << 1) | ((X[:, i] >> bit) & 1)
    return idx
def walk(n, out, parent=None, key=()):
    n["parent"] = parent; n["key"] = key; out.append(n)
    for i, k in enumerate(n.get("children", [])): walk(k, out, n, key + (i,))
    return out
def cell_of(t):
    x = y = z = 0; m = t["morton"]
    for l in range(t["level"]):
        d = (m >> (3 * (t["level"] - 1 - l))) & 7
        x = (x << 1) | (d & 1); y = (y << 1) | ((d >> 1) & 1); z = (z << 1) | ((d >> 2) & 1)
    return x, y, z
mo.encode_vertex_version(1); mo.encode_index_version(1)
assets = []; cost = {"pos": 0, "pos_n": 0, "pos_n_uv": 0, "full": 0, "index": 0}
for name, tag, pfile in SPEC:
    d = pickle.load(open(f"c{tag}.pkl", "rb")); M = pickle.load(open(f"m{tag}.pkl", "rb")); TX = pickle.load(open(pfile, "rb"))
    ts = walk(d["root"], []); lat = d["lattice"]; pid = d["pid"]; uv = d["uv"]; octpos = M["octpos"]
    cells = np.array([cell_of(t) for t in ts], np.int64); lv = np.array([t["level"] for t in ts])
    keys = hilbert3(cells << (MAXL - lv)[:, None], MAXL) >> (3 * (MAXL - lv))
    for t, k in zip(ts, keys): t["hkey"] = int(k)
    ts.sort(key=lambda t: (t["level"], t["hkey"]))
    for i, t in enumerate(ts): t["i"] = i
    for t in ts:
        ch = t.get("children", [])
        if ch:
            ids = sorted(c["i"] for c in ch); assert ids == list(range(ids[0], ids[0] + len(ids))), "children not contiguous"
            t["first"] = ids[0]; t["nch"] = len(ids)
        else: t["first"] = 0; t["nch"] = 0
    # morph distance per position, per parent
    dpos = np.zeros(d["npos"], np.float64); maxd = 0.0
    for t in ts:
        t["cds"] = 0.0
        if t["key"] in M["morph"]:
            pp, dd = M["morph"][t["key"]]; t["_m"] = (pp, dd.astype(np.float64))
            if len(dd): t["cds"] = float(np.abs(dd).max()) / 127.0; maxd = max(maxd, float(np.abs(dd).max()))
    uvpx = uv.astype(np.float64) / 65535 * 8192
    for t in ts:
        idx = t["indices"]; u, inv = np.unique(idx, return_inverse=True); nv = len(u)
        loc = np.ascontiguousarray(inv.astype(np.uint32)); out = np.empty_like(loc)
        mo.optimize_vertex_cache(out, loc, vertex_count=nv)
        remap = np.empty(nv, np.uint32); mo.optimize_vertex_fetch_remap(remap, out, vertex_count=nv)
        F = np.ascontiguousarray(remap[out]); vb = np.zeros((nv, 8), np.uint16)
        vb[remap, :3] = lat[u]; vb[remap, 3] = octpos[pid[u]]; vb[remap, 4:6] = uv[u]
        p = t["parent"]
        if p is not None and p["cds"] > 0:
            pp, dd = p["_m"]; dpos[pp] = dd
            dq = np.clip(np.round(dpos[pid[u]] / p["cds"]), -127, 127).astype(np.int16)
            dpos[pp] = 0
            vb[remap, 6] = dq.view(np.uint16)
        assert nv < 65536
        ei = mo.encode_index_buffer(F, vertex_count=nv); ev = mo.encode_vertex_buffer(vb)
        # what each vertex attribute costs after the codec and deflate
        a = np.zeros((nv, 4), np.uint16); a[:, :3] = vb[:, :3]; cost["pos"] += len(deflate(mo.encode_vertex_buffer(a)))
        a[:, 3] = vb[:, 3]; cost["pos_n"] += len(deflate(mo.encode_vertex_buffer(a)))
        b = vb.copy(); b[:, 6] = 0; cost["pos_n_uv"] += len(deflate(mo.encode_vertex_buffer(b)))
        cost["full"] += len(deflate(ev)); cost["index"] += len(deflate(ei))
        # texture pages touched (mip 0 ids), then the list at the finest mip where it has at most LISTMAX entries
        T = uvpx[idx.reshape(-1, 3)]; lo = np.floor(T.min(1) / PG).astype(int).clip(0, G - 1); hi = np.floor(T.max(1) / PG).astype(int).clip(0, G - 1)
        s = set(); same = (lo == hi).all(1)
        s.update((lo[same, 1] * G + lo[same, 0]).tolist())
        for l, h in zip(lo[~same], hi[~same]):
            for yy in range(l[1], h[1] + 1):
                for xx in range(l[0], h[0] + 1): s.add(yy * G + xx)
        p0 = np.array(sorted(s)); mt = 0
        while True:
            w = G >> mt; ids = np.unique(((p0 // G) >> mt) * w + ((p0 % G) >> mt))
            if len(ids) <= LISTMAX or mt == NM - 1: break
            mt += 1
        t["mt"] = mt; t["pages"] = ids; t["p0"] = p0
        trailer = struct.pack("<BBH", mt, 0, len(ids)) + ids.astype("<u2").tobytes()
        assert len(ev) < 65536
        t["vcount"] = nv; t["tcount"] = len(F) // 3; t["vbytes"] = len(ev)
        t["data"] = deflate(struct.pack("<H", len(trailer)) + trailer + ev + ei); t["lo"] = vb[:, :3].min(0); t["hi"] = vb[:, :3].max(0)
        t["_vb"] = vb; t["_F"] = F
    # texture pages: order inside a mip = first leaf tile (in file order) that uses the page
    pages = TX["pages"]; firstleaf = {}
    for t in ts:
        if t["nch"]: continue
        for q in t["p0"].tolist():
            x, y = q % G, q // G
            for m in range(NM):
                k = (m, x >> m, y >> m)
                if k not in firstleaf: firstleaf[k] = t["i"]
    missing = [k for k in firstleaf if k not in pages]; assert not missing, missing[:5]
    plist = sorted(firstleaf.keys(), key=lambda k: (-k[0], firstleaf[k], k[2], k[1]))
    unused = [k for k in pages if k not in firstleaf]
    assets.append({"name": name, "tiles": ts, "min": d["min"], "step": d["step"], "lat": lat, "d": d, "plist": plist, "pages": pages, "texel": d["texel"], "tx": TX, "maxd": maxd})
    print(name, len(ts), "tiles", sum(len(t["data"]) for t in ts), "bytes geometry;", len(plist), "pages", sum(len(pages[k]) for k in plist), "bytes texture; pages built but not referenced:", len(unused), "max |d|", round(maxd, 4))
    st = {}
    for t in ts: st.setdefault(t["level"], []).append((t["mt"], len(t["pages"])))
    for L in sorted(st): print("   level", L, "tiles", len(st[L]), "list mip min/max", min(a for a, b in st[L]), max(a for a, b in st[L]), "pages in list mean/max", round(sum(b for a, b in st[L]) / len(st[L]), 1), max(b for a, b in st[L]))
print("vertex bytes after codec+deflate:", cost)

# ---- grain above the source's top mip: a small tileable image of the scan's own finest octave (relative brightness contrast),
# drawn one octave finer than the source where texels grow larger than pixels. Self-similarity of rock surfaces is the assumption.
from PIL import Image
import io as _io
DT = 128
def gblur(a, sig):
    n = a.shape[0]; f = np.fft.fftfreq(n); g = np.exp(-2 * (np.pi * sig) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
def periodic(u):   # Moisan's periodic plus smooth decomposition: the periodic part tiles without seams
    M, N = u.shape; v = np.zeros_like(u)
    v[0, :] += u[-1, :] - u[0, :]; v[-1, :] += u[0, :] - u[-1, :]; v[:, 0] += u[:, -1] - u[:, 0]; v[:, -1] += u[:, 0] - u[:, -1]
    cy = 2 * np.cos(2 * np.pi * np.arange(M) / M)[:, None]; cx = 2 * np.cos(2 * np.pi * np.arange(N) / N)[None, :]
    den = cx + cy - 4; den[0, 0] = 1; S = np.fft.fft2(v) / den; S[0, 0] = 0
    return u - np.real(np.fft.ifft2(S))
for a in assets:
    ks = [k for k in a["plist"] if k[0] == 0]; rng = np.random.default_rng(7); pick = rng.choice(len(ks), min(60, len(ks)), replace=False)
    best = []
    for i in pick:
        img = np.asarray(Image.open(_io.BytesIO(a["pages"][ks[i]])).convert("RGB"), np.float64)[2:2 + PG, 2:2 + PG] / 255
        L = img @ np.array([0.2126, 0.7152, 0.0722]); c = L if PG <= DT else L[(PG - DT) // 2:(PG + DT) // 2, (PG - DT) // 2:(PG + DT) // 2]
        if c.mean() < 0.05: continue
        rel = c / np.maximum(gblur(c, 6), 1e-3) - 1; hp = rel - gblur(rel, 1.0)
        best.append((hp.std(), hp))
    best.sort(key=lambda t: t[0]); hp = periodic(best[len(best) // 2][1]); hp -= hp.mean()
    std = float(hp.std()); R = 0.5
    q = np.clip(np.round(128 + hp * 0.7 / R * 127), 1, 255).astype(np.uint8)   # 0.7: one octave finer is weaker (rough 1/f falloff)
    a["detail"] = {"size": DT, "std_top_octave": round(std, 4), "b64": __import__("base64").b64encode(q.tobytes()).decode()}
    print(a["name"], "grain tile", DT, "px, top-octave contrast std", round(std, 4))

# ---- scene placement (round 3): every copy at scale 1, so the texel and triangle sizes on screen are the scan's own
GROUND = -0.25
def rest(ai, x, z, rot, sink):
    a = assets[ai]; lo = float(a["min"][1]); return {"asset": ai, "pos": [x, round(GROUND - lo - sink, 4), z], "rot": rot, "scale": 1}
inst = [rest(0, 0.0, 0.0, 0.4, 0.05), rest(0, 5.6, -3.2, 2.1, 0.05), rest(0, -5.2, -2.6, 4.0, 0.05),
        rest(1, 2.6, 2.4, 0.0, 0.02), rest(1, -2.3, 2.9, 1.7, 0.02), rest(1, 0.4, 4.3, 3.3, 0.02), rest(1, 4.6, 1.1, 5.0, 0.02)]
TXI = assets[0]["tx"]
meta = {"version": 3, "block": BLOCK, "ground": GROUND,
        "tex": {"size": TXI["size"], "page": TXI["page"], "gutter": TXI["gutter"], "mips": NM, "w": TXI["w"], "h": TXI["h"], "ny": TXI["ny"], "nstride": TXI["nstride"], "normal": "object", "quality": TXI["quality"]},
        "assets": [{"name": a["name"], "tiles": len(a["tiles"]), "min": [float(v) for v in a["min"]], "step": [float(v) for v in a["step"]],
                    "tris": int(a["d"]["ntri"]), "verts": int(len(a["lat"])), "positions": int(a["d"]["npos"]), "texel": a["texel"], "pages": len(a["plist"]), "detail": a["detail"]} for a in assets],
        "instances": inst}
def table(a):
    ts = a["tiles"]; n = len(ts)
    off = np.zeros(n, "<u4"); ln = np.array([len(t["data"]) for t in ts], "<u4"); er = np.array([t["error"] for t in ts], "<f4"); cds = np.array([t["cds"] for t in ts], "<f4")
    u16 = np.zeros((n, 10), "<u2")
    for i, t in enumerate(ts): u16[i] = [t["first"], t["vcount"], t["tcount"], t["vbytes"], *t["lo"], *t["hi"]]
    u8 = np.array([[t["nch"], t["level"]] for t in ts], np.uint8)
    grids = []
    for m in range(NM):
        w = G >> m; g = np.zeros(w * w, "<u2")
        for o, k in enumerate(a["plist"]):
            if k[0] == m: g[k[2] * w + k[1]] = o + 1
        grids.append(g)
    poff = np.zeros(len(a["plist"]), "<u4"); pln = np.array([len(a["pages"][k]) for k in a["plist"]], "<u4")
    return {"off": off, "ln": ln, "er": er, "cds": cds, "u16": u16, "u8": u8, "grids": grids, "poff": poff, "pln": pln}
def pad4(b): return b + b"\0" * (-len(b) % 4)
def build_header(tabs):
    js = json.dumps(meta, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
    parts = [struct.pack("<I", len(js)), js]
    for T in tabs:
        parts += [T["off"].tobytes(), T["ln"].tobytes(), T["er"].tobytes(), T["cds"].tobytes(), T["u16"].tobytes(), pad4(T["u8"].tobytes())]
        parts += [pad4(b"".join(g.tobytes() for g in T["grids"])), T["poff"].tobytes(), T["pln"].tobytes()]
    raw = b"".join(parts); return raw, deflate(raw)
order = []   # ("g", asset, tile) or ("t", asset, page ordinal)
def tex(m):
    for ai, a in enumerate(assets): order.extend(("t", ai, o) for o, k in enumerate(a["plist"]) if k[0] == m)
def geo(L):
    for ai, a in enumerate(assets): order.extend(("g", ai, t) for t in a["tiles"] if t["level"] == L)
for m in range(NM - 1, 4, -1): tex(m)
geo(0); tex(4)
for L in range(1, MAXL + 1): geo(L)
for m in (3, 2, 1, 0): tex(m)
tabs = [table(a) for a in assets]
raw, z = build_header(tabs); marks = {}
H = len(z) + 64
for it in range(2):   # the header area has a fixed size with slack, so the offsets do not depend on how well they deflate
    cur = 16 + H
    for kind, ai, x in order:
        if kind == "g": tabs[ai]["off"][x["i"]] = cur; x["offset"] = cur; cur += len(x["data"]); marks["geo L%d end" % x["level"]] = cur
        else: tabs[ai]["poff"][x] = cur; k = assets[ai]["plist"][x]; cur += len(assets[ai]["pages"][k]); marks["tex mip %d end" % k[0]] = cur
    raw, z = build_header(tabs)
    if it == 0: H = len(z) + 512
assert len(z) <= H, (len(z), H)
blob = bytearray(b"TSGW0002" + struct.pack("<II", len(z), len(raw)) + z + b"\0" * (H - len(z)))
for kind, ai, x in order:
    if kind == "g": assert len(blob) == x["offset"]; blob += x["data"]
    else: assert len(blob) == tabs[ai]["poff"][x]; blob += assets[ai]["pages"][assets[ai]["plist"][x]]
os.makedirs(OUT, exist_ok=True)
open(OUT + "/scene.bin", "wb").write(blob)
geo_bytes = sum(len(t["data"]) for a in assets for t in a["tiles"]); tex_bytes = sum(len(a["pages"][k]) for a in assets for k in a["plist"])
info = {"file_bytes": len(blob), "blocks": math.ceil(len(blob) / BLOCK), "header_deflated": len(z), "header_raw": len(raw), "marks": marks, "geometry_bytes": geo_bytes, "texture_bytes": tex_bytes,
        "vertex_cost": cost,
        "per_asset": [{"name": a["name"], "tiles": len(a["tiles"]), "geometry": sum(len(t["data"]) for t in a["tiles"]), "pages": len(a["plist"]), "texture": sum(len(a["pages"][k]) for k in a["plist"]),
                       "texture_by_mip": {m: [sum(1 for k in a["plist"] if k[0] == m), sum(len(a["pages"][k]) for k in a["plist"] if k[0] == m)] for m in range(NM)},
                       "gpu_bytes_all_tiles": sum(t["vcount"] * 16 + t["tcount"] * 6 for t in a["tiles"]), "texel_mm": a["texel"] * 1000, "max_morph_m": a["maxd"],
                       "list_bytes": sum(4 + 2 * len(t["pages"]) for t in a["tiles"])} for a in assets]}
json.dump(info, open(OUT + "/pack-info.json", "w"), indent=1); print(json.dumps(info, indent=1))
ref = {}
for ai, a in enumerate(assets):
    for t in (a["tiles"][0], a["tiles"][len(a["tiles"]) // 2], a["tiles"][-1]):
        ref[f"{ai}:{t['i']}"] = {"v": t["_vb"].reshape(-1).tolist(), "i": t["_F"].tolist(), "mt": t["mt"], "pages": t["pages"].tolist()}
json.dump(ref, open(OUT + "/ref-tiles.json", "w"))
