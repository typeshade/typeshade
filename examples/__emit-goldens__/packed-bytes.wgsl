struct Palette {
  weights: u32,
  texels: u32,
}

@group(0) @binding(0) var<uniform> palette: Palette;
@group(0) @binding(1) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let _cse1 = (1.0 - (p.y / size.y));
  let lit = dot4U8Packed(palette.weights, palette.texels);
  let signedLit = dot4I8Packed(palette.weights, palette.texels);
  let bytes = unpack4xU8(palette.texels);
  let signedBytes = unpack4xI8(palette.texels);
  let _gv0 = vec4<u32>((bytes.x + 300u), bytes.y, bytes.z, bytes.w);
  let truncated = pack4xU8(_gv0);
  let clamped = pack4xU8Clamp(_gv0);
  let signedPacked = pack4xI8(signedBytes);
  let signedClamped = pack4xI8Clamp(vec4<i32>((signedBytes.x * 400), signedBytes.y, 3, 4));
  let a = (f32((lit % 211u)) / 211.0);
  let b = (f32(u32((signedLit & 255))) / 255.0);
  let c = (f32(((truncated ^ clamped) % 97u)) / 97.0);
  let d = (f32(((signedPacked ^ signedClamped) % 63u)) / 63.0);
  return vec4<f32>((a * _cse0), (b * _cse1), ((c * 0.5) + (d * 0.5)), 1.0);
}
