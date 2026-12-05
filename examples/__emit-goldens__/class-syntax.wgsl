const Ring_MIN_WIDTH: f32 = 0.01;

struct Ring {
  width: f32,
  center: vec2<f32>,
  radius: f32,
}

var<private> Ring_drawn: f32 = 0.0;

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn Ring_set_width(self_: ptr<function, Ring>, w: f32) {
  (*self_).width = max(w, Ring_MIN_WIDTH);
}

fn Ring_set_relativeWidth(self_: ptr<function, Ring>, f: f32) {
  Ring_set_width(self_, ((*self_).radius * f));
}

fn Ring_coverage(self_: ptr<function, Ring>, p: vec2<f32>) -> f32 {
  return (1.0 - smoothstep(0.0, 0.012, (abs((length((p - (*self_).center)) - (*self_).radius)) - ((*self_).width * 0.5))));
}

fn Ring_count() {
  Ring_drawn += 1.0;
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = vec2<f32>((((2.0 * p.x) / size.x) - 1.0), (1.0 - ((2.0 * p.y) / size.y)));
  var a: Ring = Ring(0.05, vec2<f32>(0.0), 0.5);
  Ring_set_relativeWidth(&a, 0.16);
  var b: Ring = Ring(0.05, vec2<f32>(0.35, 0.2), 0.3);
  Ring_set_width(&b, (b.width - 0.1));
  Ring_count();
  Ring_count();
  let ink = max(Ring_coverage(&a, uv), Ring_coverage(&b, uv));
  let tint = mix(vec3<f32>(0.07, 0.08, 0.14), vec3<f32>(0.95, 0.74, 0.32), ink);
  return vec4<f32>((tint * (Ring_drawn * 0.5)), 1.0);
}
