"use typeshade";

class Copy {
  x: u32;
  y: u32;
  width: u32;
  height: u32;
  layer: u32;
  base: u32;
}

declare const U: uniform<Copy>;
declare const texels: storage<array<vec4>, "read">;
declare const pairs: storage<array<vec2>, "read">;
declare const exported: storage<array<vec4>, "read_write">;
declare const toHalf: texture_storage_2d<"rgba16float", "write">;
declare const toFull: texture_storage_2d<"rgba32float", "write">;
declare const toPair: texture_storage_2d<"rg32float", "write">;
declare const toLayers: texture_storage_2d_array<"rgba16float", "write">;
declare const toFullLayers: texture_storage_2d_array<"rgba32float", "write">;
declare const layers: texture_2d_array<f32>;

@compute([8, 8, 1])
export function copyHalf(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(U.x, U.y);
  if (at.x >= U.width || at.y >= U.height) {
    return;
  }
  textureStore(toHalf, at + vec2u(0, U.base), texels[at.y * U.width + at.x]);
}

@compute([8, 8, 1])
export function copyFull(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(U.x, U.y);
  if (at.x >= U.width || at.y >= U.height) {
    return;
  }
  textureStore(toFull, at + vec2u(0, U.base), texels[at.y * U.width + at.x]);
}

@compute([8, 8, 1])
export function copyPair(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(U.x, U.y);
  if (at.x >= U.width || at.y >= U.height) {
    return;
  }
  const p = pairs[at.y * U.width + at.x];
  textureStore(toPair, at + vec2u(0, U.base), vec4(p.x, p.y, 0, 0));
}

@compute([8, 8, 1])
export function copyLayer(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(U.x, U.y);
  if (at.x >= U.width || at.y >= U.height) {
    return;
  }
  textureStore(toLayers, at + vec2u(0, U.base), U.layer, texels[at.y * U.width + at.x]);
}

@compute([8, 8, 1])
export function copyFullLayer(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(U.x, U.y);
  if (at.x >= U.width || at.y >= U.height) {
    return;
  }
  textureStore(toFullLayers, at + vec2u(0, U.base), U.layer, texels[at.y * U.width + at.x]);
}

@compute([8, 8, 1])
export function exportLayer(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(U.x, U.y);
  if (at.x >= U.width || at.y >= U.height) {
    return;
  }
  exported[(U.layer * U.height + at.y) * U.width + at.x] = textureLoad(layers, at, U.layer, 0);
}
