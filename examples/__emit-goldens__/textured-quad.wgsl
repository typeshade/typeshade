override tint: f32 = 0.85;
override desaturate: f32 = 0.0;

@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let uv = vec2<f32>(_cse0, (1.0 - (p.y / size.y)));
  let texel = textureSample(tex, smp, uv);
  let dims = textureDimensions(tex);
  let width = f32(dims.x);
  let edge = clamp(((_cse0 * width) / (width + 1.0)), 0.0, 1.0);
  let grey = dot(texel.rgb, vec3<f32>(0.299, 0.587, 0.114));
  let mixed = mix(texel.rgb, vec3<f32>(grey, grey, grey), vec3<f32>(desaturate, desaturate, desaturate));
  let shaded = (mixed * (tint * edge));
  return vec4<f32>(shaded, texel.a);
}
