import { describe, expect, it } from 'bun:test';
import { lowerForGlsl } from '../../../../core/backends/glsl/lowering.js';
import { wgslBackend } from '../../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../../core/emit.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { hostFace } from '../../host-face.js';

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x), 0., 0., 1.); }';

function gives(source: string, want: number): string {
  const { result } = bothTake(`"use typeshade";\n${source}\n${ENTRY}\n`);
  const value = (m: typeof result.module): unknown =>
    (compileModule(m, { precision: 'f32' }).fns.fs!([3, 0]) as number[])[0];
  expect(value(result.module)).toBe(want);
  for (const level of ['O0', 'O1', 'O2'] as const)
    expect(value(emitModuleLowered(result.module, wgslBackend, undefined, level).lowered)).toBe(
      want,
    );
  expect(value(lowerForGlsl(result.module))).toBe(want);
  return result.wgsl!;
}

const TWO_POINTERS = /&(cells_\w+)\[[^(]*&\1\[/;
const P = 'interface P { k: f32 }\n';
const M = 'const o = { m(): f32 { return n + q; } };';

const CASES: readonly (readonly [string, string, number])[] = [
  [
    'a local function that writes two numbers',
    `function t(x: f32): f32 { let n = x; let q = 5.; ${M}
  const sw = (): void => { n += 1.; q += n; }; sw(); return o.m() * 100. + n * 10. + q; }`,
    1349,
  ],
  [
    'a function that also takes objects in no cell',
    `${P}function two(a: P, b: P): f32 { a.k += 1.; b.k += a.k; return a.k * 2. + b.k; }
function t(x: f32): f32 { const n: P = { k: x }; const q: P = { k: 5. }; const z: P = { k: 1. };
  const o = { m(): f32 { n.k += 1.; q.k += 2.; return n.k + q.k; } };
  const r = two(n, q) + two(z, n) + two(z, { k: 9. });
  return o.m() * 100. + n.k * 10. + q.k + r + z.k; }`,
    1929,
  ],
  [
    'two arrays',
    `function two(a: array<f32, 2>, b: array<f32, 2>): f32 { a[0] += 1.; b[1] += a[0]; return a[0] + b[1]; }
function t(x: f32): f32 { const n: array<f32, 2> = [1., 2.]; const q: array<f32, 2> = [x, 4.];
  const o = { m(): f32 { n[0] += 1.; q[1] += 2.; return n[0] + q[1]; } };
  return two(n, q) + o.m() * 100. + n[0] * 10. + q[1]; }`,
    1146,
  ],
  [
    'a function that hands them on',
    `function t(x: f32): f32 { let n = x; let q = 5.; ${M}
  const a = (): void => { n += 1.; q += n; }; const b = (): void => { a(); q += 1.; a(); };
  b(); a(); return o.m() * 100. + n * 10. + q; }`,
    2781,
  ],
  [
    'a function value that holds both',
    `function t(x: f32): f32 { let n = x; let q = 5.;
  const f = (a: f32): f32 => { n += a; q += n; return n; }; const g = f;
  return g(1.) * 100. + n * 10. + q; }`,
    449,
  ],
  [
    'a function value that writes both after an object took their values',
    `interface W { k: f32; j: f32 }
function t(x: f32): f32 { let n = x; let q = 5.;
  const f = (a: f32): f32 => { n += a; q += n; return q; }; const g = f;
  const w: W = { k: 3., j: 1. }; w.k = n; const r = g(1.); return w.k * 10. + r * 100.; }`,
    930,
  ],
  [
    'a parameter with the name of the index',
    `function t_sw_cells(a: f32): f32 { return a; }
function t(x: f32): f32 { let n = x; let q = 5.; ${M}
  const sw = (n_cell: f32): void => { n += n_cell; q += n; }; sw(2.);
  return o.m() * 100. + n * 10. + q + t_sw_cells(1.); }`,
    1561,
  ],
  [
    'a captured variable that an argument of the call writes first',
    `function t(x: f32): f32 { let n = x; let q = 5.; ${M.replace('n + q', 'n * 10. + q')}
  const up = (a: f32): f32 => { n += a; return n; }; const rd = (a: f32): f32 => n + a;
  const mb = (a: f32): f32 | undefined => { n += a; return n; };
  const sw = (): f32 => { q += 1.; return rd(mb(1.) ?? 0.); };
  const r = sw(); return o.m() * 100. + r + up(0.) * 0.; }`,
    4608,
  ],
];

describe('a call that hands on two cells of one type (Rule 8.17)', () => {
  for (const [label, source, want] of CASES)
    it(`passes their indexes, which WGSL takes: ${label}`, () => {
      expect(gives(source, want)).not.toMatch(TWO_POINTERS);
    });

  it('keeps the pointer where a call hands on one cell', () => {
    const wgsl = gives(
      `function t(x: f32): f32 { let n = x; const o = { m(): f32 { return n; } };
  const up = (): void => { n += 1.; }; up(); return o.m() + n; }`,
      8,
    );
    expect(wgsl).toMatch(/t_up\(&cells_f32\[n_cell\]\)/);
  });

  it('passes them on through a function that calls itself', () => {
    const { result } = bothTake(`"use typeshade";
${P}function two(a: P, b: P, d: i32): f32 { if (d > 0) { return two(b, a, d - 1); } b.k += 1.; return a.k; }
function t(x: f32): f32 { const n: P = { k: x }; const q: P = { k: 5. };
  const o = { m(): f32 { n.k += 1.; q.k += 2.; return n.k + q.k; } };
  const r = two(n, q, 1); return o.m() * 100. + n.k * 10. + q.k + r; }
${ENTRY}`);
    const { fs } = compileModule(result.module, { precision: 'f32' }).fns;
    expect((fs!([3, 0]) as number[])[0]).toBe(1262);
    expect(result.wgsl).not.toMatch(TWO_POINTERS);
  });

  for (const [label, call] of [
    ['one cell and an object of its own', 'a.k += 1.; return two(a, { k: 1. }, d - 1);'],
    [
      'two objects of its own',
      'const z: P = { k: 1. }; const y: P = { k: 2. }; a.k += b.k; return two(y, z, d - 1);',
    ],
  ] as const)
    it(`keeps the refusal of a function that calls itself with ${label}`, () => {
      bothRefuse(
        `"use typeshade";
${P}function two(a: P, b: P, d: i32): f32 { if (d > 0) { ${call} } b.k += 1.; return a.k; }
function t(x: f32): f32 { const n: P = { k: x }; const q: P = { k: 5. };
  const o = { m(): f32 { n.k += 1.; q.k += 2.; return n.k + q.k; } };
  const r = two(n, q, 1); return o.m() * 100. + n.k * 10. + q.k + r; }
${ENTRY}`,
        'TS8031',
        '"two" is in a call cycle that writes "a", its parameter. This is not supported yet (change 0163).',
      );
    });

  for (const [label, before, after] of [
    ['by its keyword', 'export ', ''],
    ['by a list', '', 'export { two };\n'],
    ['by a list, under another name', '', 'export { two as pair };\n'],
  ] as const)
    it(`keeps the parameters of a function that the file exports ${label}`, () => {
      const source = `export ${P}${before}function two(a: P, b: P): f32 { a.k += 1.; b.k += a.k; return a.k * 2. + b.k; }
${after}function t(x: f32): f32 { const n: P = { k: x }; const q: P = { k: 5. };
  const o = { m(): f32 { n.k += 1.; q.k += 2.; return n.k + q.k; } }; const r = two(n, q); return r + o.m(); }`;
      expect(gives(source, 33)).toContain('fn two_cells(a_cell: u32, b_cell: u32)');
      const face = hostFace(`"use typeshade";\n${source}\n${ENTRY}\n`, { fileName: 'a.shade.ts' });
      expect(JSON.stringify(face)).not.toContain('a_cell: u32, b_cell: u32): f32;');
      expect(JSON.stringify(face.exports)).toContain('is the caller');
    });

  it('refuses an index for a function that a list exports, as for the keyword', () => {
    const why = (fn: string): string =>
      `"f" is a function value, and it reads "a", which changes or may change after the value exists, so the value must hold that same variable or object, and "${fn}" is exported, so a host passes it the object itself. That is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "a" as an argument, or call "f" where its value is needed.`;
    for (const [before, after] of [
      ['export ', ''],
      ['', 'export { up };\n'],
    ])
      bothRefuse(
        `"use typeshade";
export ${P}${before}function up(a: P): f32 { const f = (h: f32): f32 => { a.k += h; return a.k; }; const g = f; return g(1.); }
${after}function t(x: f32): f32 { const n: P = { k: x }; return up(n) + n.k; }
${ENTRY}`,
        'TS8099',
        why('up'),
      );
  });
});
