import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { TS_CODES } from '../codes.js';

const NEGATIVE = (i: number): string => `Index ${i} is out of range: an index cannot be negative.`;

const kernel = (body: string): string => `"use typeshade";
declare const src: storage<array<f32>>;
declare const bins: storage<array<atomic<u32>>, "read_write">;
declare const dst: storage<array<f32>, "read_write">;
const I = -1;
@compute([64, 1, 1])
export function k(gid: builtin<"global_invocation_id">): void {
  ${body}
}
`;

describe('a constant negative index of a runtime-sized array (Rules 12.6, 13.3)', () => {
  it.each([
    ['a read', 'dst[0] = src[-1];'],
    ['a read in parentheses', 'dst[0] = src[(-1)];'],
    ['a write', 'dst[-1] = 1;'],
    ['a compound assignment', 'dst[-1] += 1;'],
    ['an atomic operand', 'atomicAdd(bins[(-1)], 1);'],
    ['a module constant', 'dst[0] = src[I];'],
    ['a unary minus', 'dst[0] = src[-(1)];'],
  ])('refuses %s', (_name, body) => {
    bothRefuse(kernel(body), TS_CODES.INDEX_OOB, NEGATIVE(-1));
  });

  it('refuses the lowest i32', () => {
    bothRefuse(kernel('dst[0] = src[-2147483648];'), TS_CODES.INDEX_OOB, NEGATIVE(-2147483648));
  });

  it.each([
    ['zero', 'dst[0] = src[0];'],
    ['an invocation id', 'dst[gid.x] = src[gid.x];'],
    ['the highest i32', 'dst[0] = src[2147483647];'],
    ['an i32 variable', 'const n: i32 = i32(gid.x) - 5; dst[0] = src[n];'],
    ['an atomic at zero', 'atomicAdd(bins[0], 1);'],
  ])('takes %s', (_name, body) => {
    bothTake(kernel(body));
  });
});
