import type { MipPlan } from '../../core/mip-format.js';

const scaleOf = (plan: MipPlan): string => `vec4f(${plan.max.map((m) => `${m}.0`).join(', ')})`;

export const BLIT_WGSL = (plan: MipPlan): string => `@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn taps(n: u32, i: u32) -> vec2u {
  if (n == 1u) { return vec2u(0u, 1u); }
  return vec2u(2u * i, select(3u, 2u, n % 2u == 0u));
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let n = textureDimensions(src);
  let c = vec2u(p.xy);
  let tx = taps(n.x, c.x);
  let ty = taps(n.y, c.y);
  let d = tx.y * ty.y;
${
  plan.rule === 'unorm'
    ? `  let scale = ${scaleOf(plan)};
  var s = vec4u(0u);
  for (var y = 0u; y < ty.y; y++) {
    for (var x = 0u; x < tx.y; x++) {
      s += vec4u(round(textureLoad(src, vec2u(tx.x + x, ty.x + y), 0) * scale));
    }
  }
  return vec4f((2u * s + vec4u(d)) / vec4u(2u * d)) / scale;`
    : `  var total = vec4f(0.0);
  for (var y = 0u; y < ty.y; y++) {
    var row = vec4f(0.0);
    for (var x = 0u; x < tx.y; x++) {
      row += textureLoad(src, vec2u(tx.x + x, ty.x + y), 0);
    }
    total += row;
  }
  return total / f32(d);`
}
}`;

export const BLIT_VERTEX_GLSL = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const BLIT_FRAGMENT_GLSL = (plan: MipPlan): string => `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D src;
layout(location = 0) out vec4 o;
ivec2 taps(int n, int i) {
  if (n == 1) { return ivec2(0, 1); }
  return ivec2(2 * i, n % 2 == 0 ? 2 : 3);
}
void main() {
  ivec2 n = textureSize(src, 0);
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 tx = taps(n.x, c.x);
  ivec2 ty = taps(n.y, c.y);
  int d = tx.y * ty.y;
${
  plan.rule === 'unorm'
    ? `  vec4 scale = vec4(${plan.max.map((m) => `${m}.0`).join(', ')});
  uvec4 s = uvec4(0u);
  for (int y = 0; y < ty.y; y++) {
    for (int x = 0; x < tx.y; x++) {
      s += uvec4(round(texelFetch(src, ivec2(tx.x + x, ty.x + y), 0) * scale));
    }
  }
  uint du = uint(d);
  o = vec4((2u * s + uvec4(du)) / uvec4(2u * du)) / scale;`
    : `  vec4 total = vec4(0.0);
  for (int y = 0; y < ty.y; y++) {
    vec4 row = vec4(0.0);
    for (int x = 0; x < tx.y; x++) {
      row += texelFetch(src, ivec2(tx.x + x, ty.x + y), 0);
    }
    total += row;
  }
  o = total / float(d);`
}
}
`;
