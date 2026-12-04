struct Frame {
  m: mat4x4<f32>,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let uv = vec2<f32>(_cse0, (1.0 - (p.y / size.y)));
  let c = (uv - vec2<f32>(0.5, 0.5));
  let n = normalize(vec3<f32>(c.x, c.y, 0.6));
  let toLight = normalize(vec3<f32>(-0.4, 0.5, 0.75));
  let fromLight = normalize(vec3<f32>(0.4, -0.5, -0.75));
  let toEye = vec3<f32>(0.0, 0.0, 1.0);
  let fromEye = vec3<f32>(0.0, 0.0, -1.0);
  let nf = faceForward(n, fromEye, n);
  let highlight = pow(max(dot(reflect(fromLight, nf), toEye), 0.0), 16.0);
  let bent = refract(fromEye, nf, 0.75);
  let diffuse = ldexp(max(dot(nf, toLight), 0.0), -1);
  let gain = determinant(transpose(frame.m));
  let col = (u32((_cse0 * 255.0)) + 1u);
  let lead = firstLeadingBit(col);
  let nibble = extractBits(reverseBits(col), 28u, 4u);
  let word = insertBits(col, countOneBits(col), 8u, 4u);
  let _gv0 = f32(lead);
  let bands = vec3<f32>((_gv0 * 0.125), (f32(nibble) * 0.0625), (f32(extractBits(word, 8u, 4u)) * 0.125));
  let shift = i32(lead);
  let rolled = ((col << u32(shift)) & 255u);
  let inverted = (~rolled & 255u);
  var stepGain: f32 = 0.0;
  switch (i32(nibble) & 3) {
    case 0, 1: {
      stepGain = 0.25;
    }
    case 2: {
      stepGain = 0.5;
    }
    default: {
      stepGain = 1.0;
    }
  }
  let edge = min(fwidthCoarse(_gv0), 1.0);
  let lit = (((bands * diffuse) * stepGain) + vec3<f32>((f32(inverted) * 0.001953125), 0.0, 0.0));
  let tint = (bent * 0.1);
  let base = (lit + tint);
  let _lc0 = (highlight * gain);
  let shine = vec3<f32>(_lc0, _lc0, _lc0);
  let color = mix(base, vec3<f32>(1.0, 1.0, 1.0), edge);
  let out = (color + shine);
  return vec4<f32>(out, 1.0);
}
