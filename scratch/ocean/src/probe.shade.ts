"use typeshade";

import { O, fresnel, schlick, transmittance } from "./optics.shade.ts";

declare const probeOut: storage<array<vec4>, "read_write">;
declare const probeIn: storage<array<vec4>, "read_write">;

@compute([1, 1, 1])
export function opticsProbe(gid: builtin<"global_invocation_id">): void {
  for (let i: u32 = 0; i < 8; i++) {
    const q = probeIn[i];
    const t = transmittance(q.y);
    probeOut[i * 2] = vec4(fresnel(q.x, O.index), schlick(q.x, O.index), 0, 0);
    probeOut[i * 2 + 1] = vec4(t, 0);
  }
}
