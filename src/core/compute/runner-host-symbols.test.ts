import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { createComputeRunner } from '../../compute.js';
import { reflect } from '../reflect.js';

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

  it('names the symbols in the order of reflect().requires and the file of the module', async () => {
    const { module } = compile(
      `"use typeshade";
declare const u_gain: extern<f32>;
declare function hostScale(x: f32): f32;
declare const out: storage<array<f32>, "read_write">;
@compute([64]) export function main(id: builtin<"global_invocation_id">) {
  out[id.x] = hostScale(u_gain);
}
`,
      { fileName: '/app/order.shade.ts' },
    );
    const names = reflect(module).requires.map((r) => r.name);
    await expect(createComputeRunner(module)).rejects.toThrow(
      `"order.shade.ts" needs ${names.join(' and ')},`,
    );
  });

  it('takes a module whose kernel function alone calls a host function, as reflect() does', async () => {
    const { module } = compile(
      `"use typeshade";
declare function hostScale(x: f32): f32;
declare const out: storage<array<f32>, "read_write">;
export function kern(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = hostScale(a[i]); } }
@compute([1]) export function main() { out[0] = 1.; }
`,
      { fileName: '/app/kernel.shade.ts' },
    );
    expect(reflect(module).requires).toEqual([]);
    const refusal = await createComputeRunner(module).then(
      () => '',
      (e: Error) => e.message,
    );
    expect(refusal).not.toContain('which the host');
  });
});
