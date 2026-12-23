import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { createComputeRunner } from '../../compute.js';

const SOURCE = `"use typeshade";
declare function hostScale(x: f32): f32;
declare const src: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
@compute([64]) export function main(id: builtin<"global_invocation_id">) {
  out[id.x] = hostScale(src[id.x]);
}
`;

describe('createComputeRunner on a module with a host symbol (D8)', () => {
  it('refuses it with the same words, before any backend', async () => {
    const { module } = compile(SOURCE, { fileName: '/app/a.shade.ts' });
    let touched = 0;
    const device = new Proxy({}, { get: () => () => void touched++ });
    await expect(createComputeRunner(module, { device: device as never })).rejects.toThrow(
      new TypeError(
        '"a.shade.ts" needs hostScale, which the host\'s shader text supplies. ' +
          'typeshade/runtime does not take host shader text yet: join the text of ' +
          'emitGlslFragment() or compile() with yours in the build.',
      ),
    );
    expect(touched).toBe(0);
  });
});
