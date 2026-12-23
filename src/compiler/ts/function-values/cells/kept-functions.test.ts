import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { hostFace } from '../../host-face.js';

describe('a kernel keeps what the compiler knows of it beside a variable in a cell (Rule 8.17)', () => {
  const CELL = `function cap(x: f32): f32 { let n = x; const o = { m(): f32 { n += 1.; return n; } }; return o.m() + n; }
`;
  const face = (source: string) => {
    const { result } = bothTake(`"use typeshade";\n${source}\n`);
    expect(result.diagnostics).toEqual([]);
    const { exports } = hostFace(`"use typeshade";\n${source}\n`, { fileName: 'a.shade.ts' });
    const kernel = (exports ?? []).find((e) => e.kind === 'kernel');
    if (kernel?.kind !== 'kernel') throw new Error('no kernel export');
    const { params, result: returns, gpu } = kernel.face;
    return { params, returns, sizes: gpu?.loops.map((l) => l.wg) };
  };
  const KERNELS: readonly (readonly [string, string])[] = [
    [
      'its workgroup size',
      `@workgroup_size([128]) export function k(a: array<f32>): void { for (let i: u32 = 0; i < a.length; i++) { a[i] = a[i] * 2.; } }`,
    ],
    [
      'the array that it makes',
      `export function k(size: u32): f32[] { const out = new Float32Array(size); for (let i: u32 = 0; i < size; i++) { out[i] = f32(i) * 2.; } return out; }`,
    ],
    [
      'the list that it grows',
      `export function k(a: array<f32>): f32[] { const out: f32[] = []; for (let i: u32 = 0; i < a.length; i++) { if (a[i] > 1.) { out.push(a[i]); } } return out; }`,
    ],
  ];
  for (const [label, kernel] of KERNELS)
    it(`keeps ${label}`, () => {
      expect(face(`${kernel}\n${CELL}`)).toEqual(face(kernel));
    });

  for (const [label, before, own] of [
    ['beside a cell', CELL, ''],
    [
      'with a cell of its own',
      '',
      'let n = 1.; const o = { m(): f32 { n += 1.; return n; } }; s = o.m() + n;',
    ],
  ] as const)
    it(`keeps the refusal of a loop that reduces, in a kernel ${label}`, () => {
      bothRefuse(
        `"use typeshade";
${before}@workgroup_size([128]) export function total(xs: array<f32>): f32 { let s: f32 = 0.; ${own} for (let i: u32 = 0; i < xs.length; i++) { s += xs[i]; } return s; }
`,
        'TS8077',
        '"total" has a loop that reduces, which always runs in workgroups of 256. Declare "total" ' +
          'without workgroup_size, or put the reduction in a function of its own.',
      );
    });
});
