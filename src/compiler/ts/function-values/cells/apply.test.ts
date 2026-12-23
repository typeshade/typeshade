import { describe, expect, it } from 'bun:test';
import { emitModule, wgslBackend } from '../../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../../core/emit.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { hostFace } from '../../host-face.js';

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y), 0., 0., 1.); }';

const CASES: readonly (readonly [string, string, readonly number[]])[] = [
  [
    'a function that takes a cell and has a name that WGSL reserves',
    `interface P { k: f32 }
type F = (a: f32) => f32;
function mk(p: P, q: P): F { q.k += 5; return (a: f32) => { p.k += 1; return p.k + a; }; }
function bump(p: P): f32 { p.k += 1; return p.k; }
function use(p: P, q: P, v: f32): f32 { const g: F = mk(p, q); q.k = q.k + v; return g(1) + q.k * 10; }
function t(x: f32, y: f32): f32 { const p: P = { k: x }; const q: P = { k: y }; const a = use(p, q, bump(q) + bump(p)); return a + p.k * 1000 + q.k * 100000; }`,
    [805086, 1303134],
  ],
  [
    'a number in a cell, read on the left of a call behind ??',
    `function t(x: f32, y: f32): f32 { let c = x; const up = (a: f32): f32 => { c += a; return c; };
  const o = (a: f32): f32 | undefined => { const g = up; return g(a); };
  return c + (o(1) ?? 3) * 10 + c * 100 + (c > 2 && (o(2) ?? 0) > 1 ? c * 1000 : 0); }`,
    [6443, 221],
  ],
  [
    'a default that a parameter hides, around a variable in a cell',
    `let B: f32 = 5;
function d(i: f32, v: f32 = B): f32 { return v + i; }
function t(x: f32, y: f32): f32 { B = 5; const m = (B: f32): f32 => { let q = B; const g = (a: f32): f32 => { q += a; return d(q); }; const h = g; return h(1) + d(q) * 10 + B * 100; }; return m(x); }`,
    [399, 177],
  ],
  [
    'a new object that takes a cell, with a call behind ?? in it',
    `interface P { k: f32 }
let n: f32 = 1;
function e(): f32 | undefined { n += 10; return n; }
function hold(p: P, v: f32): f32 { const g = (a: f32): f32 => { p.k += a; return p.k; }; const h = g; return h(v) + p.k * 10; }
function t(x: f32, y: f32): f32 { n = 1; return n + hold({ k: e() ?? 1 }, n) * 1000 + n * 7; }`,
    [242078, 242078],
  ],
  [
    'a variable in a cell, read by a literal whose fields are written in another order',
    `interface R { a: f32; b: f32 }
function t(x: f32, y: f32): f32 { let c = x; const up = (a: f32): f32 => { c += a; return c; }; const g = up; const r: R = { b: g(1), a: c }; return r.a * 100 + r.b + c * 10000; }`,
    [40404, 20202],
  ],
];

describe('a variable in a cell keeps the order and the names of the code around it (Rule 8.17)', () => {
  for (const [label, source, want] of CASES)
    it(`gives the TypeScript value on the oracle and at every level: ${label}`, () => {
      const { result } = bothTake(`"use typeshade";\n${source}\n${ENTRY}\n`);
      const values = (m: typeof result.module): unknown[] => {
        const { fs } = compileModule(m, { precision: 'f32' }).fns;
        return [
          [3, -1.5],
          [1, 2],
        ].map((uv) => (fs!(uv) as number[])[0]);
      };
      expect(values(result.module)).toEqual([...want]);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const { lowered } = emitModuleLowered(result.module, wgslBackend, undefined, level);
        expect(values(lowered)).toEqual([...want]);
      }
    });

  it('calls the function that WGSL renames by its new name', () => {
    const { result } = bothTake(`"use typeshade";\n${CASES[0]![1]}\n${ENTRY}\n`);
    expect(emitModule(result.module)).not.toMatch(/\buse\(/);
  });
});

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
