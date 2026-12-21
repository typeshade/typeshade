import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';

const entry = (size: string, pre = ''): string => `"use typeshade"
declare const dst: storage<array<f32>, "read_write">;
${pre}
@compute(${size})
export function cs(gid: builtin<"global_invocation_id">): void {
  dst[gid.x] = 1;
}
`;

const kernel = (size: string, pre = ''): string => `"use typeshade"
${pre}
@workgroup_size(${size}) export function k(a: array<f32>) { a[0] = 1. }
`;

const NOT_SHAPE = (written: string, why: string): string =>
  `compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; "${written}" is not a workgroup shape${why}.`;
const WRITTEN = ': a size written as a number is at most 2147483647';
const GRID = ': the sizes multiply to at most 4294967295';

const onlyDefaultLimitWarnings = (editor: readonly string[]): string[] =>
  editor.filter((line) => !line.includes('TS8026'));

describe('the workgroup size that WGSL can carry', () => {
  it.each([
    ['[64, 1e40, 1]', WRITTEN],
    ['[64, 1, 4294967296]', WRITTEN],
    ['[2147483648]', WRITTEN],
    ['[4294967295]', WRITTEN],
    ['[65536, 65536, 1]', GRID],
    ['[2147483647, 2, 2]', GRID],
  ])('both halves refuse @compute(%s)', (size, why) => {
    bothRefuse(entry(size), 'TS8037', NOT_SHAPE(size, why));
  });

  it('refuses a product of module constants that overflows', () => {
    bothRefuse(entry('[T, T, 1]', 'const T: u32 = 65536'), 'TS8037', NOT_SHAPE('[T, T, 1]', GRID));
  });

  it.each([
    ['[2147483647]', ''],
    ['[65535, 65537, 1]', ''],
    ['[2147483647, 2, 1]', ''],
    ['[T]', 'const T: u32 = 4294967295'],
    ['[T]', 'const T: u32 = 2147483648'],
    ['[T, 1, 1]', 'const T: i32 = 2147483647'],
    ['[T, T, 1]', 'const T: override<u32> = 65536'],
    ['[T]', 'const T: override<u32> = 4294967295'],
    ['[T, 65536, 1]', 'const T: override<u32> = 65536'],
  ])('both halves take @compute(%s) with %s, as Tint does', (size, pre) => {
    const halves = bothHalves(entry(size, pre));
    expect(halves.compiler).toEqual([]);
    expect(onlyDefaultLimitWarnings(halves.editor)).toEqual([]);
  });

  it('refuses a kernel extent that is written over 2147483647 and takes the limit itself', () => {
    const sentence =
      'workgroup_size takes an array of one whole number, as "@workgroup_size([64])", or a module constant in it, as "@workgroup_size([TILE])"; "[2147483648]" is not one.';
    bothRefuse(kernel('[2147483648]'), 'TS8037', sentence);
    const limit = bothHalves(kernel('[2147483647]'));
    expect(limit.compiler).toEqual([]);
    expect(onlyDefaultLimitWarnings(limit.editor)).toEqual([]);
    const constant = bothHalves(kernel('[T]', 'const T: u32 = 4294967295'));
    expect(constant.compiler).toEqual([]);
  });
});
