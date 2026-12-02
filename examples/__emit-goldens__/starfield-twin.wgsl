struct Uniforms {
  time: f32,
  resolution: vec2<f32>,
  density: f32,
}

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@group(0) @binding(0) var<uniform> U: Uniforms;

fn _ts_smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32 {
  return select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi));
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VsOut {
  let x = ((f32((vi & 1u)) * 4.0) - 1.0);
  let y = ((f32((vi >> 1u)) * 4.0) - 1.0);
  return VsOut(vec4<f32>(x, y, 0.0, 1.0), vec2<f32>(((x * 0.5) + 0.5), ((y * 0.5) + 0.5)));
}

fn hash32(x: u32) -> u32 {
  let a = ((x ^ (x >> 16u)) * 2246822519u);
  let b = ((a ^ (a >> 13u)) * 3266489917u);
  return (b ^ (b >> 16u));
}

fn hash(p: vec2<f32>) -> f32 {
  let h = hash32((u32(i32(p.x)) ^ hash32(u32(i32(p.y)))));
  return (f32((h >> 8u)) * 5.960464477539063e-8);
}

@fragment
fn fs(vo: VsOut) -> @location(0) vec4<f32> {
  let _licm0 = (0.92 - (U.density * 0.25));
  let _licm1 = vec2<f32>(12.3, 45.6);
  let _licm2 = vec2<f32>(78.9, 1.2);
  let _licm3 = vec3<f32>(0.75, 0.85, 1.0);
  let _licm4 = vec3<f32>(1.0, 0.9, 0.75);
  let t = U.time;
  let res = U.resolution;
  let _i0a0 = vo.uv;
  let _i0_asp = (res.x / res.y);
  let _gv0 = (((_i0a0.x * 2.0) - 1.0) * _i0_asp);
  let _gv1 = ((_i0a0.y * 2.0) - 1.0);
  var col: vec3<f32> = vec3<f32>(0.0, 0.0, 0.0);
  for (var i: u32 = 0u; (i < 3u); i = (i + 1u)) {
    let fi = f32(i);
    let scale = ((fi * 14.0) + 18.0);
    let drift = ((fi * 0.014) + 0.01);
    let q = ((vec2<f32>((_gv0 + (t * drift)), _gv1) * scale) + (fi * 37.7));
    let cell = floor(q);
    let f = fract(q);
    let h = hash(cell);
    let gate = step(_licm0, h);
    let sp = ((vec2<f32>(hash((cell + _licm1)), hash((cell + _licm2))) * 0.7) + 0.15);
    let d = distance(f, sp);
    let rad = (0.06 - (fi * 0.012));
    let core = (1.0 - _ts_smoothstep_f32(0.0, rad, d));
    let twinkle = ((sin(((t * ((h * 4.0) + 2.0)) + (h * 40.0))) * 0.4) + 0.6);
    let b = ((((core * core) * twinkle) * gate) * (1.0 - (fi * 0.25)));
    let tint = mix(_licm3, _licm4, h);
    col = (col + (tint * b));
  }
  let s = (_gv1 + (_gv0 * 0.35));
  let band = exp((-((s * s) * 6.0)));
  return vec4<f32>((col + (vec3<f32>(0.09, 0.11, 0.16) * band)), 1.0);
}
