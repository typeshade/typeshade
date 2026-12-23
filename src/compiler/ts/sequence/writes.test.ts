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
function loaded(): f32 { return workgroupUniformLoad(flag); }
function put(): f32 { wg[2] = 5.; return 1.; }
function store(): f32 { buf[2] = 5.; return 1.; }
function two(a: f32, b: f32, c: f32): f32 { return a + b + c; }
function maybe(x: f32): f32 | undefined { return x > 0. ? x : undefined; }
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
    ['wg[1] * 100. + loaded()', '(wg[1] * 100.0)', 'loaded()'],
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

describe('workgroupUniformLoad keeps its place beside a call that writes', () => {
  const ORDERS: readonly (readonly [string, readonly string[]])[] = [
    ['workgroupUniformLoad(flag) * 100. + put()', ['workgroupUniformLoad(&flag)', 'put()']],
    [
      'wg[1] * 100. + workgroupUniformLoad(flag) + store()',
      ['wg[1]', 'workgroupUniformLoad(&flag)', 'store()'],
    ],
    [
      'two(wg[1], workgroupUniformLoad(flag), store())',
      ['wg[1]', 'workgroupUniformLoad(&flag)', 'store()'],
    ],
    [
      'wg[1] * 100. + (maybe(workgroupUniformLoad(flag)) ?? 3.)',
      ['wg[1]', 'workgroupUniformLoad(&flag)'],
    ],
  ];
  for (const [value, order] of ORDERS)
    it(value, () => {
      const body = bodyOf(value);
      const at = order.map((part) => body.indexOf(part));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    });

  it('stays in its expression where nothing writes', () => {
    expect(bodyOf('wg[1] * 100. + workgroupUniformLoad(flag)')).toContain(
      '((wg[1] * 100.0) + workgroupUniformLoad(&flag))',
    );
  });
});
