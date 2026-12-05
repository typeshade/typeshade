"use typeshade";

// Default parameter values (roadmap 0.3 item T7, §14): `function vignette(uv: vec2, strength:
// f32 = 0.8)` is ordinary TypeScript, and `vignette(uv)` is how it is then called. Neither WGSL
// nor GLSL has default arguments, so the emitted function keeps every parameter and the missing
// ones are filled in where the call is written: the WGSL below reads `vignette(uv, 0.8)`. A
// default may read a module const (`WARM`) and call a helper (`grade`), because it is lowered
// once in the module's scope; it may not read another parameter, since at the call site that
// parameter is an expression and would run twice. One shader, both targets, three calls that
// each omit a different argument.

declare const size: uniform<vec2>;

const WARM: vec3 = vec3(1, 0.72, 0.42);

function grade(c: vec3, gamma: f32 = 2.2): vec3 {
  return max(c, vec3(0)) ** vec3(1 / gamma);
}

function vignette(uv: vec2, strength: f32 = 0.8, softness: f32 = 1.35): f32 {
  return 1 - strength * smoothstep(0, softness, dot(uv, uv));
}

function bands(uv: vec2, tint: vec3 = WARM, count: f32 = 6): vec3 {
  const t = fract(uv.y * count) * 0.35 + 0.65;
  return tint * t;
}

@fragment
export function fs(p: builtin<"position">): vec4 {
  const uv = vec2(2 * p.x / size.x - 1, 1 - 2 * p.y / size.y);
  // Every argument written, one omitted, all the optional ones omitted.
  const cool = bands(uv, vec3(0.38, 0.6, 1), 10);
  const warm = bands(uv);
  const mixed = mix(cool, warm, smoothstep(-1, 1, uv.x));
  // Annotated for the editor: the ambient lib types vector arithmetic loosely.
  const lit: vec3 = mixed * vignette(uv);
  return vec4(grade(lit), 1);
}
