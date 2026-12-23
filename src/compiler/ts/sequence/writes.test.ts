// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const kernel = (value: string): string => `"use typeshade";
let wg: workgroup<array<f32, 4>>;
let flag: workgroup<f32>;
declare const buf: storage<array<f32>, "read_write">;
declare const tx: texture_storage_2d<"r32float", "read_write">;
function overWorkgroup(): f32 { workgroupBarrier(); return 1.; }
function overStorage(): f32 { storageBarrier(); return 1.; }
function overTextures(): f32 { textureBarrier(); return 1.; }
function through(): f32 { return overWorkgroup(); }
@compute([4, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {
  wg[lid.x] = 1.;
  buf[lid.x] = ${value};
}
`;

const bodyOf = (value: string): string => {
  const { wgsl } = bothTake(kernel(value)).result;
  return wgsl!.slice(wgsl!.indexOf('fn k('));
};

describe('a barrier counts as a write of the memory that it orders', () => {
  const CASES: readonly (readonly [string, string, string])[] = [
    ['wg[1] * 100. + overWorkgroup()', '(wg[1] * 100.0)', 'overWorkgroup()'],
    ['wg[1] * 100. + through()', '(wg[1] * 100.0)', 'through()'],
    ['buf[1] * 100. + overStorage()', '(buf[1] * 100.0)', 'overStorage()'],
    [
      'textureLoad(tx, vec2u(1, 0)).x + overTextures()',
      'textureLoad(tx, vec2<u32>(1u, 0u)).x',
      'overTextures()',
    ],
    ['wg[1] * 100. + workgroupUniformLoad(flag)', '(wg[1] * 100.0)', 'workgroupUniformLoad(&flag)'],
  ];
  for (const [value, read, call] of CASES)
    it(`reads before it what stands left of it: ${value}`, () => {
      const body = bodyOf(value);
      expect(body).toContain(`let _seq0 = ${read};`);
      expect(body.indexOf(read)).toBeLessThan(body.indexOf(call));
    });

  it('reads after it what stands right of it', () => {
    const body = bodyOf('overWorkgroup() + wg[1]');
    expect(body).toContain('let _seq0 = overWorkgroup();');
    expect(body).toContain('(_seq0 + wg[1])');
  });
});
