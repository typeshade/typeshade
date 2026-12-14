"use typeshade";

// The draw-offsets journey's shaders (change 0188): a vertex entry that names its quad and its band
// from `vertex_index` and `instance_index` and reads no vertex buffer. Each quad is 2 pixels wide
// and each band is 4 pixels high, in a 16 by 12 target, so the host's offsets choose the pixels.

interface VsOut {
  pos: builtin<"position">;
  tint: location<0, vec2>;
}

interface Color {
  color: location<0, vec4>;
}

/** Quad `vi / 6` of band `ii`: 2 pixels of 16 wide, 4 pixels of 12 high, row 0 at the top. The six
 *  vertices of a quad are the corners (0, 0), (1, 0), (0, 1), (0, 1), (1, 0), (1, 1). */
@vertex
export function vs(
  vi: builtin<"vertex_index">,
  ii: builtin<"instance_index">,
): VsOut {
  const quad = vi / 6;
  const corner = vi % 6;
  let right = 0;
  if (corner == 1 || corner == 4 || corner == 5) {
    right = 1;
  }
  let down = 0;
  if (corner == 2 || corner == 3 || corner == 5) {
    down = 1;
  }
  const x = -1 + (f32(quad) + f32(right)) * 0.25;
  const y = 1 - (f32(ii) + f32(down)) * (2 / 3);
  return { pos: vec4(x, y, 0, 1), tint: vec2(f32(quad + 1) / 8, f32(ii + 1) / 4) };
}

@fragment
export function fs(v: VsOut): Color {
  return { color: vec4(v.tint, 0.5, 1) };
}
