import { describe, expect, it } from 'bun:test';
import { wgslBackend } from '../../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../../core/emit.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x), 0., 0., 1.); }';
const P = 'interface P { k: f32 }\n';
const VALUE = `${P}type F = (x: f32) => f32;
function mk(p: P): F { return (x: f32) => { p.k += x; return p.k; }; }
`;
const BUMP = 'const o = { m(): f32 { p.k += 1.; return p.k; } };';

const program = (source: string): string => `"use typeshade";\n${source}\n${ENTRY}\n`;

const moduleNames = (text: string): string[] => [
  ...[...text.matchAll(/^(?:var<[^>]*>|const(?= \w+(?:: .*)? = )|override|struct|fn) (\w+)/gm)].map(
    (m) => m[1]!,
  ),
  ...[
    ...text.matchAll(/^(?:const )?(?:[A-Za-z]\w*(?:\[\w*\])?) (\w+)(?: = .*;|;|\(.*\) \{)$/gm),
  ].map((m) => m[1]!),
];

function gives(source: string, want: number): { wgsl: string; glsl: string } {
  const { result } = bothTake(program(source));
  const value = (m: typeof result.module): unknown =>
    (compileModule(m, { precision: 'f32' }).fns.fs!([3, 0]) as number[])[0];
  expect(value(result.module)).toBe(want);
  for (const level of ['O0', 'O1', 'O2'] as const)
    expect(value(emitModuleLowered(result.module, wgslBackend, undefined, level).lowered)).toBe(
      want,
    );
  const texts = { wgsl: result.wgsl!, glsl: result.glsl!.fragment! };
  for (const text of Object.values(texts)) {
    const names = moduleNames(text);
    expect(names.length).toBeGreaterThan(3);
    expect(names).toEqual([...new Set(names)]);
    expect(text).not.toContain('#cell');
  }
  return texts;
}

const twoWays = (callee: string): string =>
  `A function value holds a variable or an object in a cell, and a call passes it to "${callee}" ` +
  `while code that "${callee}" runs reads or writes the cell: one object reached two ways in one ` +
  'call is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). ' +
  'Read what the call needs from it before the call, and pass that value.';

const CASES: readonly (readonly [string, string, number])[] = [
  [
    'a module variable named as the array of cells',
    `${P}let cells_struct_P = 100.;
function t(x: f32): f32 { let p: P = { k: x };
  const o = { m(): f32 { p.k += 1.; return p.k + cells_struct_P; } }; return o.m() + p.k; }`,
    108,
  ],
  [
    'a module variable named as the counter of the cells',
    `${P}let cells_top_struct_P = 100.;
function t(x: f32): f32 { let p: P = { k: x };
  const o = { m(): f32 { p.k += 1.; return p.k + cells_top_struct_P; } }; return o.m() + p.k; }`,
    108,
  ],
  [
    'a module constant named as the array of cells',
    `const cells_f32: array<f32, 2> = [10., 20.];
function t(x: f32): f32 { let n = x; const o = { m(): f32 { n += 1.; return n; } };
  return o.m() + cells_f32[1] + n; }`,
    28,
  ],
  [
    'a function named as the maker of a cell',
    `${P}function cell_new_struct_P(a: f32): f32 { return a * 2.; }
function t(x: f32): f32 { let p: P = { k: x }; ${BUMP} return o.m() + cell_new_struct_P(p.k); }`,
    12,
  ],
  [
    'an interface named as the box of an array',
    `interface cell_box_array_f32_2_ { j: f32; k: f32 }
function t(x: f32): f32 { const z: cell_box_array_f32_2_ = { j: 1., k: 4. };
  let n: array<f32, 2> = [x, 4.]; const o = { m(): f32 { n[0] += 2.; return n[0]; } };
  return o.m() + z.k + n[0]; }`,
    14,
  ],
  [
    'a local array beside the captured object',
    `${P}function t(x: f32): f32 { let p: P = { k: x };
  const cells_struct_P: array<P, 1> = [{ k: 60. }]; ${BUMP} return o.m() + cells_struct_P[0].k + p.k; }`,
    68,
  ],
  [
    'a local number beside a captured number',
    `function t(x: f32): f32 { let n = x; const cells_f32 = 60.;
  const o = { m(): f32 { n += 1.; return n; } }; return o.m() + cells_f32 + n; }`,
    68,
  ],
  [
    'a local inside the method',
    `${P}function t(x: f32): f32 { let p: P = { k: 90. };
  const o = { m(): f32 { const cells_struct_P = 4.; p.k += 1.; return p.k + cells_struct_P; } };
  return o.m(); }`,
    95,
  ],
  [
    'a parameter of a function that makes the object literal',
    `function run(cells_top_f32: f32, cells_f32: f32): f32 { let n = cells_f32;
  const o = { m(): f32 { n += cells_top_f32; return n; } }; return o.m() * 10. + cells_f32 + n; }
function t(x: f32): f32 { return run(x, 5.); }`,
    93,
  ],
  [
    'a local that is written and handed to a function that has one of the same name',
    `${VALUE}function h(q: P): f32 { const cells_q: P = { k: 1. }; cells_q.k += q.k; return cells_q.k; }
function t(x: f32): f32 { const cells_q: P = { k: 2. }; const p: P = { k: x }; const f = mk(p);
  return h(cells_q) + f(1.) * 10. + p.k * 100.; }`,
    443,
  ],
  [
    'two interfaces that differ in an underscore only',
    `interface A_B { k: f32 }
interface A__B { j: f32; k: f32 }
function t(x: f32): f32 { let p: A_B = { k: x }; let q: A__B = { j: 7., k: 5. };
  const o = { m(): f32 { p.k += 1.; q.k += x; return p.k + q.k * 10. + q.j * 100.; } };
  return o.m() + p.k * 1000.; }`,
    4784,
  ],
  [
    'two interfaces that differ in a dollar sign only',
    `interface A_ { k: f32 }
interface A$ { j: f32; k: f32 }
function t(x: f32): f32 { let p: A_ = { k: x }; let q: A$ = { j: 7., k: 5. };
  const o = { m(): f32 { p.k += 1.; q.k += x; return p.k + q.k * 10. + q.j * 100.; } };
  return o.m() + p.k * 1000.; }`,
    4784,
  ],
];

describe('a name of the file that is also a name of the cells (Rules 3.2 and 8.17)', () => {
  for (const [label, source, want] of CASES)
    it(`keeps the two apart: ${label}`, () => {
      gives(source, want);
    });

  it('keeps the names of the cells where no name of the file meets them', () => {
    const { wgsl, glsl } = gives(
      `${P}function t(x: f32): f32 { let p: P = { k: x }; ${BUMP} return o.m() + p.k; }`,
      8,
    );
    for (const text of [wgsl, glsl])
      expect(moduleNames(text)).toEqual(
        expect.arrayContaining(['cells_struct_P', 'cells_top_struct_P', 'cell_new_struct_P']),
      );
  });

  it('gives a name with no double underscore, which GLSL ES 3.00 reserves', () => {
    const { glsl } = gives(
      `interface A_ { k: f32 }
let cells_struct_A_ = 1.;
function t(x: f32): f32 { let p: A_ = { k: x }; ${BUMP} return o.m() + cells_struct_A_; }`,
      5,
    );
    expect(glsl).toContain('cells_struct_A_1');
  });
});

describe('a function of the file named like the maker of a cell (Rule 8.17)', () => {
  const body = 'const a = p.k; const r = f(2.); return a * 100. + p.k * 10. + r;';
  it('is refused where a call reaches one object two ways, as under any other name', () => {
    for (const name of ['foo', 'cell_new_foo'])
      bothRefuse(
        program(`${VALUE}function ${name}(p: P, f: F): f32 { ${body} }
function t(x: f32): f32 { const p: P = { k: x }; const f: F = mk(p); return ${name}(p, f); }`),
        'TS8099',
        twoWays(name),
      );
  });

  it('is refused for a method of a class with such a name', () => {
    bothRefuse(
      program(`${VALUE}class cell_new_C { a: f32 = 1.; m(p: P, f: F): f32 { ${body} } }
function t(x: f32): f32 { const p: P = { k: x }; const f: F = mk(p);
  const c = new cell_new_C(); return c.m(p, f); }`),
      'TS8099',
      twoWays('cell_new_C_m_1'),
    );
  });
});

describe('a refusal that names the cells (Rule 12.5)', () => {
  it('shows a name with no sign that an author cannot write', () => {
    bothRefuse(
      program(`function t(x: f32): f32 { let n = x; let q = 5.;
  const f = (a: f32): f32 => { n += a; q += n; return n; }; const g = f; return g(1.) + n + q; }`),
      'TS8074',
      'This call hands "cells_f32" to "t_f" twice, and "t_f" writes one of the two: one object ' +
        'under two names inside "t_f", which is not supported yet (change 0142, stage 2). Pass ' +
        'two variables, or give "t_f" one parameter for it.',
    );
  });
});
