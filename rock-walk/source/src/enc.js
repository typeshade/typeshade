// Texture pages arrive as WebP (the smallest thing to send) and are block-compressed on the GPU before they go into the atlas,
// the way id Tech 5 turned its streamed pages into DXT at load time: the network carries the small format, the GPU holds the
// format it can sample without unpacking. One compute pass per batch of pages, no CPU readback.
//   bc:  colour BC1 (4 bits per texel), normal BC5 (8 bits)          desktop GPUs
//   etc: colour ETC2 RGB (4 bits), normal EAC RG11 (8 bits)           phones (Apple, Mali, Adreno)
//   raw: colour RGBA8 (32 bits), normal RG8 (16 bits)                 anything else
// The normal is an object-space unit vector stored as two octahedral coordinates. The octahedral map is continuous except
// around the direction opposite its pole, so each page picks its pole (one of six axes) from its mean normal and the slot keeps
// that choice in a small table the shader reads.

export const ENC_WGSL = /* wgsl */ `
struct P { nstride : u32, nb : u32, cRow : u32, nRow : u32, cLayer : u32, nLayer : u32, mode : u32, pad : u32 };
@group(0) @binding(0) var src : texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> outC : array<u32>;
@group(0) @binding(2) var<storage, read_write> outN : array<u32>;
@group(0) @binding(3) var<storage, read_write> axisOut : array<u32>;
@group(0) @binding(4) var<uniform> prm : P;

fn texel(x : u32, y : u32, l : u32) -> vec4f { return textureLoad(src, vec2u(x, y), l, 0); }
fn nrm(x : u32, y : u32, l : u32) -> vec3f {
  let s = prm.nstride;
  return vec3f(texel(x, y + s, l).r, texel(x, y + 2u * s, l).r, texel(x, y + 3u * s, l).r) * 2.0 - 1.0;
}

// ---- pole per page: the axis closest to the page's mean normal
var<workgroup> acc : array<vec3f, 64>;
@compute @workgroup_size(64) fn poles(@builtin(local_invocation_index) li : u32, @builtin(workgroup_id) wg : vec3u) {
  let l = wg.x; let W = prm.nb * 4u;
  var s = vec3f(0.0);
  for (var i = li; i < (W / 2u) * (W / 2u); i += 64u) { let x = (i % (W / 2u)) * 2u; let y = (i / (W / 2u)) * 2u; s += nrm(x, y, l); }
  acc[li] = s; workgroupBarrier();
  for (var k = 32u; k > 0u; k >>= 1u) { if (li < k) { acc[li] += acc[li + k]; } workgroupBarrier(); }
  if (li == 0u) {
    let m = acc[0]; let a = abs(m);
    var c = 4u; if (m.z < 0.0) { c = 5u; }
    if (a.x >= a.y && a.x >= a.z) { c = select(0u, 1u, m.x < 0.0); } else if (a.y >= a.z) { c = select(2u, 3u, m.y < 0.0); }
    axisOut[l] = c;
  }
}
fn toPole(n : vec3f, c : u32) -> vec3f {
  switch c { case 0u { return vec3f(n.y, n.z, n.x); } case 1u { return vec3f(n.y, n.z, -n.x); }
    case 2u { return vec3f(n.z, n.x, n.y); } case 3u { return vec3f(n.z, n.x, -n.y); }
    case 5u { return vec3f(n.x, n.y, -n.z); } default { return n; } }
}
fn sgn(v : vec2f) -> vec2f { return select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn octa(n0 : vec3f) -> vec2f {
  let n = n0 / max(abs(n0.x) + abs(n0.y) + abs(n0.z), 1e-6);
  var p = n.xy; if (n.z < 0.0) { p = (1.0 - abs(p.yx)) * sgn(p); }
  return clamp(p * 0.5 + 0.5, vec2f(0.0), vec2f(1.0));
}

// ---- BC1 (opaque): principal axis, inset, one least-squares refinement
fn q565(c : vec3f) -> u32 { let q = vec3u(clamp(round(c * vec3f(31.0, 63.0, 31.0) / 255.0), vec3f(0.0), vec3f(31.0, 63.0, 31.0))); return (q.x << 11u) | (q.y << 5u) | q.z; }
fn x565(v : u32) -> vec3f { let r = (v >> 11u) & 31u; let g = (v >> 5u) & 63u; let b = v & 31u;
  return vec3f(f32((r << 3u) | (r >> 2u)), f32((g << 2u) | (g >> 4u)), f32((b << 3u) | (b >> 2u))); }
fn bc1Idx(px : ptr<function, array<vec3f, 16>>, a : u32, b : u32) -> vec2u {   // x: indices, y: error*?
  let p0 = x565(a); let p1 = x565(b); let p2 = (2.0 * p0 + p1) / 3.0; let p3 = (p0 + 2.0 * p1) / 3.0;
  var bits = 0u; var err = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let c = (*px)[i];
    let d0 = dot(c - p0, c - p0); let d1 = dot(c - p1, c - p1); let d2 = dot(c - p2, c - p2); let d3 = dot(c - p3, c - p3);
    var k = 0u; var d = d0;
    if (d1 < d) { k = 1u; d = d1; } if (d2 < d) { k = 2u; d = d2; } if (d3 < d) { k = 3u; d = d3; }
    bits |= k << (2u * i); err += d;
  }
  return vec2u(bits, u32(min(err, 4e9)));
}
fn bc1(px : ptr<function, array<vec3f, 16>>) -> vec2u {
  var mean = vec3f(0.0); for (var i = 0u; i < 16u; i++) { mean += (*px)[i]; } mean /= 16.0;
  var cxx = 0.0; var cxy = 0.0; var cxz = 0.0; var cyy = 0.0; var cyz = 0.0; var czz = 0.0;
  var mn = vec3f(255.0); var mx = vec3f(0.0);
  for (var i = 0u; i < 16u; i++) { let d = (*px)[i] - mean; cxx += d.x * d.x; cxy += d.x * d.y; cxz += d.x * d.z; cyy += d.y * d.y; cyz += d.y * d.z; czz += d.z * d.z;
    mn = min(mn, (*px)[i]); mx = max(mx, (*px)[i]); }
  var ax = mx - mn;
  for (var it = 0; it < 4; it++) { ax = vec3f(cxx * ax.x + cxy * ax.y + cxz * ax.z, cxy * ax.x + cyy * ax.y + cyz * ax.z, cxz * ax.x + cyz * ax.y + czz * ax.z);
    let l = max(abs(ax.x), max(abs(ax.y), abs(ax.z))); if (l > 0.0) { ax /= l; } }
  if (dot(ax, ax) < 1e-8) { ax = vec3f(1.0); }
  var tmin = 1e9; var tmax = -1e9;
  for (var i = 0u; i < 16u; i++) { let t = dot((*px)[i] - mean, ax); tmin = min(tmin, t); tmax = max(tmax, t); }
  let la = dot(ax, ax);
  var e0 = mean + ax * (tmax / la); var e1 = mean + ax * (tmin / la);
  let ins = (e0 - e1) / 16.0; e0 = clamp(e0 - ins, vec3f(0.0), vec3f(255.0)); e1 = clamp(e1 + ins, vec3f(0.0), vec3f(255.0));
  var a = q565(e0); var b = q565(e1);
  if (a == b) { return vec2u(a | (b << 16u), 0u); }
  if (a < b) { let t = a; a = b; b = t; }
  var r = bc1Idx(px, a, b);
  // least squares on the chosen weights
  var s00 = 0.0; var s01 = 0.0; var s11 = 0.0; var v0 = vec3f(0.0); var v1 = vec3f(0.0);
  for (var i = 0u; i < 16u; i++) {
    let k = (r.x >> (2u * i)) & 3u;
    var w = 1.0; if (k == 1u) { w = 0.0; } else if (k == 2u) { w = 2.0 / 3.0; } else if (k == 3u) { w = 1.0 / 3.0; }
    let c = (*px)[i]; s00 += w * w; s01 += w * (1.0 - w); s11 += (1.0 - w) * (1.0 - w); v0 += w * c; v1 += (1.0 - w) * c;
  }
  let det = s00 * s11 - s01 * s01;
  if (abs(det) > 1e-4) {
    let f0 = clamp((v0 * s11 - v1 * s01) / det, vec3f(0.0), vec3f(255.0)); let f1 = clamp((v1 * s00 - v0 * s01) / det, vec3f(0.0), vec3f(255.0));
    var a2 = q565(f0); var b2 = q565(f1);
    if (a2 != b2) { if (a2 < b2) { let t = a2; a2 = b2; b2 = t; }
      let r2 = bc1Idx(px, a2, b2); if (r2.y < r.y) { a = a2; b = b2; r = r2; } }
  }
  return vec2u(a | (b << 16u), r.x);
}
// ---- BC4, one channel 0..255: 8-value mode, nearest of the eight
fn bc4(v : ptr<function, array<f32, 16>>) -> vec2u {
  var lo = 255.0; var hi = 0.0; for (var i = 0u; i < 16u; i++) { lo = min(lo, (*v)[i]); hi = max(hi, (*v)[i]); }
  let r0 = u32(clamp(round(hi), 0.0, 255.0)); let r1 = u32(clamp(round(lo), 0.0, 255.0));
  if (r0 == r1) { return vec2u(r0 | (r1 << 8u), 0u); }
  var lo32 = 0u; var hi32 = 0u;
  for (var i = 0u; i < 16u; i++) {
    let t = ((*v)[i] - f32(r1)) / f32(r0 - r1) * 7.0;   // 0 at r1, 7 at r0
    let s = u32(clamp(round(t), 0.0, 7.0));            // palette step from r1
    var k = 0u; if (s == 7u) { k = 0u; } else if (s == 0u) { k = 1u; } else { k = 8u - s; }   // index 2..7 = (8-i) r0 + (i-1) r1
    let bit = 16u + 3u * i;
    if (bit < 32u) { lo32 |= k << bit; if (bit > 29u) { hi32 |= k >> (32u - bit); } } else { hi32 |= k << (bit - 32u); }
  }
  return vec2u(r0 | (r1 << 8u) | lo32, hi32);
}
// ---- ETC1-compatible ETC2 RGB: differential (5+3 bits) or individual (4+4), both flips, best of eight tables
const ETAB = array<vec2f, 8>(vec2f(2.0, 8.0), vec2f(5.0, 17.0), vec2f(9.0, 29.0), vec2f(13.0, 42.0), vec2f(18.0, 60.0), vec2f(24.0, 80.0), vec2f(33.0, 106.0), vec2f(47.0, 183.0));
fn bswap(v : u32) -> u32 { return (v >> 24u) | ((v >> 8u) & 0xff00u) | ((v << 8u) & 0xff0000u) | (v << 24u); }
struct Sub { err : f32, tab : u32, idx : u32 };   // idx: code per pixel slot (2 bits per block pixel index, packed by pixel i)
fn etcSub(px : ptr<function, array<vec3f, 16>>, base : vec3f, flip : u32, s : u32) -> Sub {
  var best = Sub(1e30, 0u, 0u);
  for (var t = 0u; t < 8u; t++) {
    let m = ETAB[t]; var err = 0.0; var idx = 0u;
    for (var i = 0u; i < 16u; i++) {
      let x = i & 3u; let y = i >> 2u; let inS = select(select(0u, 1u, x >= 2u), select(0u, 1u, y >= 2u), flip == 1u);
      if (inS != s) { continue; }
      let c = (*px)[i]; var bk = 0u; var bd = 1e30;
      for (var k = 0u; k < 4u; k++) {
        var md = m.x; if (k == 1u || k == 3u) { md = m.y; } if (k >= 2u) { md = -md; }
        let q = clamp(base + vec3f(md), vec3f(0.0), vec3f(255.0)); let d = c - q; let e = dot(d, d);
        if (e < bd) { bd = e; bk = k; }
      }
      err += bd; idx |= bk << (2u * i);
    }
    if (err < best.err) { best = Sub(err, t, idx); }
  }
  return best;
}
fn x5(v : u32) -> f32 { return f32((v << 3u) | (v >> 2u)); }
fn etc(px : ptr<function, array<vec3f, 16>>) -> vec2u {
  var bestErr = 1e30; var outH = 0u; var outL = 0u;
  for (var flip = 0u; flip < 2u; flip++) {
    var avg = array<vec3f, 2>(vec3f(0.0), vec3f(0.0));
    for (var i = 0u; i < 16u; i++) { let x = i & 3u; let y = i >> 2u; let s = select(select(0u, 1u, x >= 2u), select(0u, 1u, y >= 2u), flip == 1u); avg[s] += (*px)[i] / 8.0; }
    let q0 = vec3i(clamp(round(avg[0] * 31.0 / 255.0), vec3f(0.0), vec3f(31.0))); let q1 = vec3i(clamp(round(avg[1] * 31.0 / 255.0), vec3f(0.0), vec3f(31.0)));
    let dd = q1 - q0; let diff = all(dd >= vec3i(-4)) && all(dd <= vec3i(3));
    var b0 : vec3f; var b1 : vec3f; var H : u32;
    if (diff) {
      b0 = vec3f(x5(u32(q0.x)), x5(u32(q0.y)), x5(u32(q0.z))); b1 = vec3f(x5(u32(q1.x)), x5(u32(q1.y)), x5(u32(q1.z)));
      H = (u32(q0.x) << 27u) | ((u32(dd.x) & 7u) << 24u) | (u32(q0.y) << 19u) | ((u32(dd.y) & 7u) << 16u) | (u32(q0.z) << 11u) | ((u32(dd.z) & 7u) << 8u) | 2u;
    } else {
      let r0 = vec3u(clamp(round(avg[0] * 15.0 / 255.0), vec3f(0.0), vec3f(15.0))); let r1 = vec3u(clamp(round(avg[1] * 15.0 / 255.0), vec3f(0.0), vec3f(15.0)));
      b0 = vec3f(r0 * vec3u(17u)); b1 = vec3f(r1 * vec3u(17u));
      H = (r0.x << 28u) | (r1.x << 24u) | (r0.y << 20u) | (r1.y << 16u) | (r0.z << 12u) | (r1.z << 8u);
    }
    let s0 = etcSub(px, b0, flip, 0u); let s1 = etcSub(px, b1, flip, 1u);
    let e = s0.err + s1.err;
    if (e < bestErr) {
      bestErr = e; outH = H | (s0.tab << 5u) | (s1.tab << 2u) | flip;
      let codes = s0.idx | s1.idx; var L = 0u;
      for (var i = 0u; i < 16u; i++) { let k = (codes >> (2u * i)) & 3u; let x = i & 3u; let y = i >> 2u; let j = x * 4u + y; L |= ((k >> 1u) << (16u + j)) | ((k & 1u) << j); }
      outL = L;
    }
  }
  return vec2u(bswap(outH), bswap(outL));
}
// ---- EAC R11, one channel 0..255
const EACT = array<array<i32, 8>, 16>(
  array<i32, 8>(-3, -6, -9, -15, 2, 5, 8, 14), array<i32, 8>(-3, -7, -10, -13, 2, 6, 9, 12), array<i32, 8>(-2, -5, -8, -13, 1, 4, 7, 12), array<i32, 8>(-2, -4, -6, -13, 1, 3, 5, 12),
  array<i32, 8>(-3, -6, -8, -12, 2, 5, 7, 11), array<i32, 8>(-3, -7, -9, -11, 2, 6, 8, 10), array<i32, 8>(-4, -7, -8, -11, 3, 6, 7, 10), array<i32, 8>(-3, -5, -8, -11, 2, 4, 7, 10),
  array<i32, 8>(-2, -6, -8, -10, 1, 5, 7, 9), array<i32, 8>(-2, -5, -8, -10, 1, 4, 7, 9), array<i32, 8>(-2, -4, -8, -10, 1, 3, 7, 9), array<i32, 8>(-2, -5, -7, -10, 1, 4, 6, 9),
  array<i32, 8>(-3, -4, -7, -10, 2, 3, 6, 9), array<i32, 8>(-1, -2, -3, -10, 0, 1, 2, 9), array<i32, 8>(-4, -6, -8, -9, 3, 5, 7, 8), array<i32, 8>(-3, -5, -7, -9, 2, 4, 6, 8));
fn eacErr(v : ptr<function, array<f32, 16>>, base : i32, m : i32, t : u32) -> f32 {
  var err = 0.0;
  for (var i = 0u; i < 16u; i++) {
    var bd = 1e30;
    for (var k = 0u; k < 8u; k++) { let q = f32(clamp(base * 8 + 4 + EACT[t][k] * m * 8, 0, 2047)); let d = (*v)[i] - q; bd = min(bd, d * d); }
    err += bd;
  }
  return err;
}
fn eac(v8 : ptr<function, array<f32, 16>>) -> vec2u {
  var v : array<f32, 16>; var lo = 1e9; var hi = -1e9;
  for (var i = 0u; i < 16u; i++) { v[i] = (*v8)[i] * 2047.0 / 255.0; lo = min(lo, v[i]); hi = max(hi, v[i]); }
  var be = 1e30; var bb = 0; var bm = 1; var bt = 0u;
  for (var t = 0u; t < 16u; t++) {
    let tmin = f32(EACT[t][3]); let tmax = f32(EACT[t][7]);
    let mEst = (hi - lo) / ((tmax - tmin) * 8.0);
    for (var dm = 0; dm < 2; dm++) {
      let m = clamp(i32(floor(mEst)) + dm, 1, 15);
      let bEst = i32(round(((lo + hi) * 0.5 - 4.0 - (tmax + tmin) * 0.5 * f32(m) * 8.0) / 8.0));
      for (var db = -1; db <= 1; db++) {
        let b = clamp(bEst + db, 0, 255); let e = eacErr(&v, b, m, t);
        if (e < be) { be = e; bb = b; bm = m; bt = t; }
      }
    }
  }
  var hiBits = 0u; var loBits = 0u;   // 48-bit index field, first pixel (x 0, y 0) most significant, column by column
  for (var j = 0u; j < 16u; j++) {
    let x = j >> 2u; let y = j & 3u; let i = y * 4u + x;
    var bk = 0u; var bd = 1e30;
    for (var k = 0u; k < 8u; k++) { let q = f32(clamp(bb * 8 + 4 + EACT[bt][k] * bm * 8, 0, 2047)); let d = v[i] - q; if (d * d < bd) { bd = d * d; bk = k; } }
    let sh = 45u - 3u * j;   // position in the 48-bit field
    if (sh >= 32u) { hiBits |= bk << (sh - 32u); } else { loBits |= bk << sh; if (sh > 29u) { hiBits |= bk >> (32u - sh); } }
  }
  let H = (u32(bb) << 24u) | (u32(bm) << 20u) | (bt << 16u) | (hiBits & 0xffffu);
  return vec2u(bswap(H), bswap(loBits));
}

@compute @workgroup_size(64) fn encode(@builtin(global_invocation_id) gid : vec3u) {
  let nb = prm.nb; let b = gid.x; if (b >= nb * nb) { return; }
  let l = gid.z; let bx = b % nb; let by = b / nb;
  var px : array<vec3f, 16>; var nu : array<f32, 16>; var nv : array<f32, 16>;
  let pole = axisOut[l];
  for (var i = 0u; i < 16u; i++) {
    let x = bx * 4u + (i & 3u); let y = by * 4u + (i >> 2u);
    px[i] = texel(x, y, l).rgb * 255.0;
    let o = octa(toPole(nrm(x, y, l), pole)) * 255.0; nu[i] = o.x; nv[i] = o.y;
  }
  if (prm.mode == 0u) {
    let c = bc1(&px); let ci = l * prm.cLayer + by * prm.cRow + bx * 2u; outC[ci] = c.x; outC[ci + 1u] = c.y;
    let r = bc4(&nu); let g = bc4(&nv); let ni = l * prm.nLayer + by * prm.nRow + bx * 4u; outN[ni] = r.x; outN[ni + 1u] = r.y; outN[ni + 2u] = g.x; outN[ni + 3u] = g.y;
  } else if (prm.mode == 1u) {
    let c = etc(&px); let ci = l * prm.cLayer + by * prm.cRow + bx * 2u; outC[ci] = c.x; outC[ci + 1u] = c.y;
    let r = eac(&nu); let g = eac(&nv); let ni = l * prm.nLayer + by * prm.nRow + bx * 4u; outN[ni] = r.x; outN[ni + 1u] = r.y; outN[ni + 2u] = g.x; outN[ni + 3u] = g.y;
  } else {
    // raw: rows of texels; colour 4 bytes, normal 2 bytes
    for (var j = 0u; j < 4u; j++) {
      let row = by * 4u + j;
      for (var i = 0u; i < 4u; i++) { let c = vec4u(vec3u(clamp(round(px[j * 4u + i]), vec3f(0.0), vec3f(255.0))), 255u);
        outC[l * prm.cLayer + row * prm.cRow + bx * 4u + i] = c.x | (c.y << 8u) | (c.z << 16u) | (c.w << 24u); }
      for (var i = 0u; i < 2u; i++) { let k = j * 4u + i * 2u;
        let a = vec2u(u32(round(nu[k])), u32(round(nv[k]))); let c = vec2u(u32(round(nu[k + 1u])), u32(round(nv[k + 1u])));
        outN[l * prm.nLayer + row * prm.nRow + bx * 2u + i] = a.x | (a.y << 8u) | (c.x << 16u) | (c.y << 24u); }
    }
  }
}
`;

export const ENC_FORMATS = {
  bc: { color: 'bc1-rgba-unorm-srgb', normal: 'bc5-rg-unorm', cB: 8, nB: 16, block: 4, feature: 'texture-compression-bc', bppColor: 4, bppNormal: 8 },
  etc: { color: 'etc2-rgb8unorm-srgb', normal: 'eac-rg11unorm', cB: 8, nB: 16, block: 4, feature: 'texture-compression-etc2', bppColor: 4, bppNormal: 8 },
  raw: { color: 'rgba8unorm-srgb', normal: 'rg8unorm', cB: 4, nB: 2, block: 1, feature: null, bppColor: 32, bppNormal: 16 },
};
// the mode a device supports, best first (BC is decoded more accurately than ETC1-style blocks on desktop parts)
export function pickEncMode(features) { if (features.has('texture-compression-bc')) return 'bc'; if (features.has('texture-compression-etc2')) return 'etc'; return 'raw'; }

const ceil256 = (n) => Math.ceil(n / 256) * 256;
export class PageEncoder {
  // w: page width with gutters (multiple of 4); h: staging image height; nstride: rows between the normal channels; layers: pages per batch
  constructor({ device, mode, w, h, nstride, layers = 4 }) {
    this.device = device; this.mode = mode; this.F = ENC_FORMATS[mode]; this.w = w; this.layers = layers;
    const F = this.F, nb = w / 4; this.nb = nb;
    // buffer rows: one row of blocks (compressed) or one row of texels (raw); bytesPerRow padded to 256 for the copy
    this.rows = mode === 'raw' ? w : nb;
    this.cBpr = ceil256((mode === 'raw' ? w : nb) * F.cB); this.nBpr = ceil256((mode === 'raw' ? w : nb) * F.nB);
    this.cLayerBytes = this.cBpr * this.rows; this.nLayerBytes = this.nBpr * this.rows;
    const SU = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC;
    this.outC = device.createBuffer({ size: this.cLayerBytes * layers, usage: SU });
    this.outN = device.createBuffer({ size: this.nLayerBytes * layers, usage: SU });
    this.prm = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.prm, 0, new Uint32Array([nstride, nb, this.cBpr / 4, this.nBpr / 4, this.cLayerBytes / 4, this.nLayerBytes / 4, mode === 'bc' ? 0 : mode === 'etc' ? 1 : 2, 0]));
    this.staging = device.createTexture({ size: [w, h, layers], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    this.axisTmp = device.createBuffer({ size: 4 * layers, usage: SU });   // one u32 per layer: the page's pole
    const mod = device.createShaderModule({ code: ENC_WGSL });
    this.bgl = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }, { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }, { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } }] });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.bgl] });
    this.pPoles = device.createComputePipeline({ layout, compute: { module: mod, entryPoint: 'poles' } });
    this.pEnc = device.createComputePipeline({ layout, compute: { module: mod, entryPoint: 'encode' } });
    this.bg = device.createBindGroup({ layout: this.bgl, entries: [{ binding: 0, resource: this.staging.createView({ dimension: '2d-array' }) },
      { binding: 1, resource: { buffer: this.outC } }, { binding: 2, resource: { buffer: this.outN } }, { binding: 3, resource: { buffer: this.axisTmp } }, { binding: 4, resource: { buffer: this.prm } }] });
    this.encoded = 0;
  }
  // Encode the first n staging layers and copy them into the atlases at the given texel origins; also write each page's pole.
  // targets: [{ x, y, sx, sy }] (atlas texel origin, slot) ; color, normal: atlas textures ; axisTex: r32uint, one texel per slot
  run(n, targets, color, normal, axisTex) {
    const d = this.device, enc = d.createCommandEncoder(), F = this.F;
    const cp = enc.beginComputePass();
    cp.setBindGroup(0, this.bg);
    cp.setPipeline(this.pPoles); cp.dispatchWorkgroups(n, 1, 1);
    cp.setPipeline(this.pEnc); cp.dispatchWorkgroups(Math.ceil(this.nb * this.nb / 64), 1, n);
    cp.end();
    for (let i = 0; i < n; i++) {
      const t = targets[i];
      enc.copyBufferToTexture({ buffer: this.outC, offset: i * this.cLayerBytes, bytesPerRow: this.cBpr, rowsPerImage: this.w }, { texture: color, origin: [t.x, t.y, 0] }, [this.w, this.w, 1]);
      enc.copyBufferToTexture({ buffer: this.outN, offset: i * this.nLayerBytes, bytesPerRow: this.nBpr, rowsPerImage: this.w }, { texture: normal, origin: [t.x, t.y, 0] }, [this.w, this.w, 1]);
      if (axisTex) enc.copyBufferToTexture({ buffer: this.axisTmp, offset: i * 4 }, { texture: axisTex, origin: [t.sx, t.sy, 0] }, [1, 1, 1]);
    }
    d.queue.submit([enc.finish()]);
    this.encoded += n;
    return enc;
  }
}
