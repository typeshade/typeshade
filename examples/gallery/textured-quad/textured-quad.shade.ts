"use typeshade";

// The gated example for textures, samplers and overrides (#8 A7). Before it, nothing the
// compile gate emitted declared a handle resource or a specialization constant from this
// surface, so the gate said as much about A7 as it did before A7 existed.
//
// It carries all four of the item's declarations — a 2D texture, a sampler, an override with
// a stated default and one with none — and reads the texture through `textureSample`, which
// is fragment-only on both targets (the level of detail comes from screen-space derivatives).
// `textureDimensions` is read in the same stage so the unfiltered query has coverage too.

declare const tex: texture_2d<f32>;
declare const smp: sampler;
const tint: override<f32> = 0.85;
declare const desaturate: override<f32>;
declare const size: uniform<vec2>;

@fragment
export function fs(p: builtin<"position">): vec4 {
  const uv = vec2(p.x / size.x, 1 - p.y / size.y);
  const texel = textureSample(tex, smp, uv);
  // Read the real extent, so the unfiltered query has coverage too. Spelled component-wise
  // rather than `vec2(textureDimensions(tex))`: the element-converting constructor is A8, on
  // its own branch, and this example must compile on main plus this item alone.
  const dims = textureDimensions(tex);
  const width = f32(dims.x);
  // `clamp`, not `saturate`: that alias is A6, on its own branch.
  const edge = clamp(uv.x * width / (width + 1), 0, 1);
  const grey = dot(texel.rgb, vec3(0.299, 0.587, 0.114));
  // The vector `t` and the annotated `const` are both spellings around the editor's ambient
  // lib, not the compiler: `mix<T extends Numeric>(a: T, b: T, t: T)` has no scalar-`t`
  // overload, and vector arithmetic evaluates to `number` in TypeScript, so passing either
  // result straight on is a TS2345 it does not filter. Both are #21's family; the compiler
  // takes the scalar form and this file would too.
  const mixed = mix(texel.rgb, vec3(grey, grey, grey), vec3(desaturate, desaturate, desaturate));
  const shaded: vec3 = mixed * (tint * edge);
  return vec4(shaded, texel.a);
}
