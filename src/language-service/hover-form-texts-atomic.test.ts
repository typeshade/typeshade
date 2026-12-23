import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
declare const bins: storage<array<atomic<u32>, 8>, "read_write">;
@compute([8]) export function cs(gid: builtin<"global_invocation_id">): void {
  const before = atomicAdd(bins[gid.x], 1);
  const swapped = atomicCompareExchangeWeak(bins[gid.x], before, 2);
  atomicStore(bins[gid.x], swapped.old_value);
}
`;

const VISIBILITY = `"use typeshade";
declare const vis: storage<array<atomic<vec2u>, 64>, "read_write">;
@compute([64]) export function cs(gid: builtin<"global_invocation_id">): void {
  atomicStoreMax(vis[gid.x], vec2u(gid.x, 1));
  atomicStoreMin(vis[gid.x], vec2u(gid.x, 2));
}
`;

const halves = bothTake(SOURCE);
const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);

const tagLines = (hover: string | undefined): string[] =>
  (hover ?? '').split('\n\n').filter((section) => /^\*@(param|returns)\*/.test(section));

const helpAt = (needle: string) =>
  service.getSignatureHelp(
    'a.shade.ts',
    service.positionAt('a.shade.ts', SOURCE.indexOf(needle) + needle.length),
  );

describe('the hover and signature help of a call of an atomic', () => {
  it('shows the parameter and result texts of the form of atomicAdd', () => {
    expect(tagLines(halves.hover('atomicAdd(bins'))).toEqual([
      '*@param* `location` — The atomic to update, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding. WGSL names it `atomic_ptr`.',
      '*@param* `value` — The value to add to `location`. Its type is the element type of `location`. WGSL names it `v`.',
      '*@returns* — The value that `location` held before the call.',
    ]);
  });

  it('shows the texts of the form of atomicCompareExchangeWeak, which returns a struct', () => {
    expect(tagLines(halves.hover('atomicCompareExchangeWeak(bins'))).toEqual([
      '*@param* `location` — The atomic to update, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding. WGSL names it `atomic_ptr`.',
      '*@param* `compare` — The value that `location` must hold for the store to happen. Its type is the element type of `location`. WGSL names it `cmp`.',
      '*@param* `value` — The value to store in `location` when it holds `compare`. Its type is the element type of `location`. WGSL names it `v`.',
      '*@returns* — A struct. Its field `old_value` is the value that `location` held before the call. Its field `exchanged` is true when `value` was stored. The store can fail even when `location` holds `compare`; read `exchanged`.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('atomicAdd(bins[gid.x], ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(item?.label).toBe('atomicAdd(location: atomic<u32>, value: u32): u32');
    expect(help?.activeParameter).toBe(1);
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The atomic to update, such as `bins[i]`. It lives in a `workgroup<atomic<T>>` variable or in a `read_write` storage binding. WGSL names it `atomic_ptr`.',
      'The value to add to `location`. Its type is the element type of `location`. WGSL names it `v`.',
    ]);
  });

  it('says that a compute entry runs a 64-bit store without the device feature and on WebGL2', () => {
    const visibility = bothTake(VISIBILITY);
    for (const name of ['atomicStoreMax', 'atomicStoreMin']) {
      const hover = visibility.hover(`${name}(vis`) ?? '';
      expect(hover).toContain(
        'where the WebGPU device lacks the `atomic-vec2u-min-max` feature, and on WebGL2, a `@compute` entry runs through added passes with the same result, and a `@fragment` entry is not supported yet',
      );
    }
  });
});
