struct Mover {
  pos: vec2<f32>,
  vel: vec2<f32>,
}

struct Ring {
  center: Mover,
  radius: f32,
  width: f32,
}

struct Dot {
  center: Mover,
  size: f32,
}

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn _smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32 {
  return select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi));
}

fn Mover_step(self_: ptr<function, Mover>, dt: f32) {
  (*self_).pos += ((*self_).vel * dt);
}

fn Ring_advance(self_: ptr<function, Ring>, dt: f32) {
  Mover_step(&(*self_).center, dt);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = vec2<f32>((((2.0 * p.x) / size.x) - 1.0), (1.0 - ((2.0 * p.y) / size.y)));
  var ring: Ring = Ring(Mover(vec2<f32>(0.0), vec2<f32>(0.0)), 0.3, 0.04);
  ring.center.vel = vec2<f32>(0.5, 0.2);
  Ring_advance(&ring, 0.5);
  var spot: Dot = Dot(Mover(vec2<f32>(0.0), vec2<f32>(0.0)), 0.1);
  spot.center.pos = vec2<f32>(-0.45, -0.3);
  var col: vec3<f32> = vec3<f32>(0.06, 0.07, 0.12);
  let _i3_d = abs((length((uv - ring.center.pos)) - ring.radius));
  let _i3_ret = (1.0 - _smoothstep_f32((ring.width * 0.5), ring.width, _i3_d));
  col = mix(col, vec3<f32>(0.95, 0.7, 0.3), _i3_ret);
  col = mix(col, vec3<f32>(0.3, 0.7, 0.95), (1.0 - _smoothstep_f32((spot.size * 0.8), spot.size, length((uv - spot.center.pos)))));
  return vec4<f32>(col, 1.0);
}
