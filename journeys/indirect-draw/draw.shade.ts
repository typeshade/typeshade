"use typeshade";

// The kernel and shader half of the indirect-draw journey (change 0185, step I3). The compute
// entries write one draw record each. The vertex entry names its quad and its band from
// `vertex_index` and `instance_index` and reads no vertex buffer: each quad is 2 pixels wide and
// each band 4 pixels high in a 16 by 12 target. The colour of a pixel holds the number of its quad
// in the red byte (16 for each quad) and the number of its band in the green byte (32 for each
// band), so that every byte of a pixel is exact.

declare const rec: storage<array<u32>, "read_write">;

/** The record of a draw without indices: 18 vertices, 2 instances, first vertex 6, first instance 0. */
@compute([1])
export function writeDirectRecord(gid: builtin<"global_invocation_id">): void {
  rec[0] = 18;
  rec[1] = 2;
  rec[2] = 6;
  rec[3] = 0;
}

/** The record of a draw with indices: 12 indices, 2 instances, first index 6, base vertex 6, first instance 0. */
@compute([1])
export function writeIndexedRecord(gid: builtin<"global_invocation_id">): void {
  rec[0] = 12;
  rec[1] = 2;
  rec[2] = 6;
  rec[3] = 6;
  rec[4] = 0;
}

interface VsOut {
  pos: builtin<"position">;
  tint: location<0, vec2>;
}

interface Color {
  color: location<0, vec4>;
}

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
  return {
    pos: vec4(x, y, 0, 1),
    tint: vec2(f32(quad + 1) * 16 / 255, f32(ii + 1) * 32 / 255),
  };
}

@fragment
export function fs(v: VsOut): Color {
  return { color: vec4(v.tint, 0, 1) };
}
