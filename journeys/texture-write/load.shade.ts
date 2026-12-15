"use typeshade";

// The kernel half of the texture-write journey (change 0050, step W3). It loads each texel of a
// 4 x 4 `rgba8uint` texture that the host wrote with `Texture.write()`, and stores its four
// bytes as four `u32` numbers, in the order of the format's channels.

declare const tex: texture_2d<u32>;
declare const out: storage<array<u32>, "read_write">;

@compute([16])
export function load(gid: builtin<"global_invocation_id">): void {
  const i = gid.x;
  if (i * 4 >= out.length) {
    return;
  }
  const t = textureLoad(tex, vec2u(i % 4, i / 4), 0);
  out[i * 4] = t.x;
  out[i * 4 + 1] = t.y;
  out[i * 4 + 2] = t.z;
  out[i * 4 + 3] = t.w;
}
