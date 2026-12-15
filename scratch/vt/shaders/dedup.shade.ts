"use typeshade";

interface Dedup {
  length: atomic<u32>;
  keys: array<u32, 1024>;
}

declare const feedback: texture_2d<u32>;
declare const counts: storage<array<atomic<u32>>, "read_write">;
declare const found: storage<Dedup, "read_write">;
declare const topology: uniform<vec4u>;

function tileKey(tile: vec3u): u32 {
  let base = 0;
  for (let l = 0; l < tile.z; l++) {
    const side = max(topology.x >> l, 1);
    base += side * side;
  }
  const side = max(topology.x >> tile.z, 1);
  return base + tile.y * side + tile.x;
}

@compute([8, 8, 1])
export function dedup(gid: builtin<"global_invocation_id">): void {
  const size = textureDimensions(feedback);
  if (gid.x >= size.x || gid.y >= size.y) {
    return;
  }
  const texel = textureLoad(feedback, vec2i(gid.xy), 0);
  if (texel.w == 0) {
    return;
  }
  const key = tileKey(texel.xyz);
  const before = atomicAdd(counts[key], 1);
  if (before == 0) {
    const slot = atomicAdd(found.length, 1);
    if (slot < 1024) {
      found.keys[slot] = key;
    }
  }
}
