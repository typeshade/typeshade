@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  var x: f32 = -0.8;
  var y: f32 = -0.8;
  x = select(x, 0.8, (i == 1u));
  let _ifc0 = (i == 2u);
  x = select(x, 0.0, _ifc0);
  y = select(y, 0.8, _ifc0);
  return vec4<f32>(x, y, 0.0, 1.0);
}

@fragment
fn fs() -> @location(0) vec4<f32> {
  return vec4<f32>(1.0, 0.0, 0.0, 1.0);
}
