import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
declare const src: storage<array<u32>>;
declare const bins: storage<array<atomic<u32>>, "read_write">;
@compute([64]) export function cs(gid: builtin<"global_invocation_id">, lane: builtin<"subgroup_invocation_id">): void {
  const total = subgroupAdd(src[gid.x]);
  const mate = subgroupShuffleXor(vec2u(total, lane), 1);
  const same = subgroupAll(total > 0);
  const first = subgroupBroadcast(total, 0);
  if (subgroupElect()) {
    atomicAdd(bins[0], mate.x + first);
  }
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

describe('the hover and signature help of a call of a subgroup function', () => {
  it('shows the texts of the scalar form of subgroupAdd', () => {
    expect(tagLines(halves.hover('subgroupAdd(src'))).toEqual([
      '*@param* `value` — The value that this lane adds to the sum. Each active lane of the subgroup gives one. WGSL names it `e`.',
      '*@returns* — The sum of `value` over the active lanes of the subgroup. Every active lane gets the same result. Its type is the type of `value`.',
    ]);
  });

  it('shows the texts of the vector form of subgroupShuffleXor', () => {
    expect(tagLines(halves.hover('subgroupShuffleXor(vec2u'))).toEqual([
      '*@param* `value` — The value that this lane offers to the other lanes. WGSL names it `e`.',
      '*@param* `mask` — The `u32` bits that flip the index of this lane to give the index of the lane to read from. It must be the same in every lane of the subgroup.',
      '*@returns* — The `value` of the lane whose index is the index of this lane XOR `mask`. If that lane is not active, the result is indeterminate. Its type is the type of `value`.',
    ]);
  });

  it('shows the texts of subgroupAll, whose result is a bool', () => {
    expect(tagLines(halves.hover('subgroupAll(total'))).toEqual([
      '*@param* `e` — The condition that this lane votes with. Each active lane of the subgroup gives one.',
      '*@returns* — True when `e` is true in every active lane. Every active lane gets the same result.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('subgroupBroadcast(total, ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(item?.label).toBe('subgroupBroadcast(value: u32, sourceLaneIndex: u32): u32');
    expect(help?.activeParameter).toBe(1);
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The value that this lane offers to the other lanes. WGSL names it `e`.',
      'The index of the lane to read from, as an `i32` or `u32`. It must be an integer literal written in the call, from 0 to 127. Lane `sourceLaneIndex` must be active. WGSL names it `id`.',
    ]);
  });
});
