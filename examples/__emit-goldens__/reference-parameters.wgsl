struct Ray {
  origin: vec2<f32>,
  dir: vec2<f32>,
}

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn advance(r: ptr<function, Ray>, t: f32) {
  (*r).origin = ((*r).origin + ((*r).dir * t));
}

fn liftAll(ws: ptr<function, array<f32, 3>>, k: f32) {
  liftAll_liftAt(ws, k, 0);
  liftAll_liftAt(ws, k, 1);
  liftAll_liftAt(ws, k, 2);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = vec2<f32>((p.x / size.x), (1.0 - (p.y / size.y)));
  var a: f32 = (p.x / size.x);
  var b: f32 = (1.0 - (p.y / size.y));
  let _ifc0 = (a > b);
  let _ifc1 = select(a, b, _ifc0);
  b = select(b, a, _ifc0);
  a = _ifc1;
  var r: Ray = Ray(uv, vec2<f32>(0.5, -0.25));
  advance(&r, (b - a));
  var w: array<f32, 3> = array<f32, 3>(a, b, 0.5);
  liftAll(&w, 0.25);
  var basis: mat2x2<f32> = mat2x2<f32>(vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0));
  basis[1] = (basis[1] * 0.5);
  let q = (basis * (uv - vec2<f32>(0.5, 0.5)));
  return vec4<f32>(fract((r.origin.x * 3.0)), (w[0] * w[1]), (w[2] * (1.0 - length(q))), 1.0);
}

fn liftAll_liftAt(ws: ptr<function, array<f32, 3>>, k: f32, i: i32) {
  (*ws)[i] = mix((*ws)[i], 1.0, k);
}
