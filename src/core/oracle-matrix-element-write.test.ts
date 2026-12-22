import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothTake, NO_LIBRARY_WARNING } from '../testing/both-halves.js';
import { steppedResult } from '../testing/stepped-run.js';
import { compileModule } from './oracle.js';
import { compileModuleJs } from './cpu-codegen.js';
import { withSharedApi } from '../compiler/ts/program/session.js';

function column(values: number[]): number[] {
  ['x', 'y', 'z', 'w'].slice(0, values.length).forEach((name, i) =>
    Object.defineProperty(values, name, {
      get: () => values[i],
      set: (v: number) => (values[i] = v),
    }),
  );
  return values;
}

const matrix =
  (cols: number, rows: number) =>
  (...xs: number[]): number[][] =>
    Array.from({ length: cols }, (_, c) => column(xs.slice(c * rows, c * rows + rows)));

function typescriptValue(source: string, x: number): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source.replace('"use typeshade";', ''), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (x: number) => number> = {};
  new Function('exports', 'f32', 'mat2x2', 'mat3x4', js)(
    exports,
    Math.fround,
    matrix(2, 2),
    matrix(3, 4),
  );
  return exports.h!(x);
}

const program = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const IDENTITY = 'mat2x2(1., 0., 0., 1.)';
const GRID = 'mat3x4(1., 2., 3., 4., 5., 6., 7., 8., 9., 10., 11., 12.)';

const CASES: readonly (readonly [string, string, string])[] = [
  ['a `let` matrix', '', `let a = ${IDENTITY}; a[0][1] = x; return a[0][1];`],
  ['a `const` matrix', '', `const a = ${IDENTITY}; a[0][1] = x; return a[0][1] + a[1][1];`],
  [
    'a local function',
    '',
    `function g(y: f32): f32 { let a = ${IDENTITY}; a[1][0] = y; return a[1][0]; }\nreturn g(x);`,
  ],
  [
    'an object-literal method',
    '',
    `const o = { m(y: f32): f32 { let a = ${IDENTITY}; a[0][1] = y; return a[0][1]; } };\nreturn o.m(x);`,
  ],
  [
    'a compound assignment',
    '',
    `let a = ${IDENTITY}; a[0][1] += x; a[1][1] *= x; return a[0][1] + a[1][1];`,
  ],
  ['an increment', '', `let a = ${IDENTITY}; a[1][1]++; return a[1][1] + x;`],
  ['a component by name', '', `let a = ${IDENTITY}; a[1].x = x; return a[1][0] + a[1][1];`],
  [
    'a matrix of 4 rows',
    '',
    `let a = ${GRID}; a[2][3] = x; a[1][0] = 0.; return a[2][3] * 100. + a[1][0] + a[2][2];`,
  ],
  [
    'indices computed at run time',
    '',
    `let a = ${GRID}; let i = 2; let j = 1; a[i][j] = x; a[j][i] += x; return a[2][1] + a[1][2] * 10.;`,
  ],
  [
    'an element of an array of matrices',
    '',
    `let ms = [${IDENTITY}, ${IDENTITY}]; ms[1][0][1] = x; return ms[1][0][1] + ms[0][0][1];`,
  ],
  [
    'a field that holds a matrix',
    'class S { m: mat2x2; k: f32; }',
    `let s: S = { m: ${IDENTITY}, k: 0. }; s.m[1][0] = x; return s.m[1][0] + s.m[0][0];`,
  ],
];

describe('a write to an element of a matrix column is kept on the CPU (Rule 1.3, #2455)', () => {
  for (const [name, top, body] of CASES) {
    const source = program(top, body);
    const want = typescriptValue(source, 5);

    it(`${name}: the CPU oracle gives the TypeScript value`, () => {
      const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      expect(halves.editor).toEqual([]);
      expect(halves.result.eval('h', [5])).toBe(want);
    });

    it(`${name}: the generated CPU code and the debugger give it too`, () => {
      const { result } = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      for (const make of [compileModule, compileModuleJs]) {
        expect(make(result.module).fns.h!(5)).toBe(want);
      }
      expect(steppedResult(source, 'h', [5])).toBe(want);
    });
  }

  it('keeps the element each invocation of a dispatch writes into one column', () => {
    const { result } = bothTake(`"use typeshade";
declare const mats: storage<array<mat2x2>, "read_write">;
@compute([2, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  mats[0][1][gid.x] = f32(gid.x) + 5.;
}
`);
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(result.module);
      const mats = [[0, 0, 0, 0]];
      cm.setBinding('mats', mats as never);
      cm.dispatch('k', 1);
      expect(mats).toEqual([[0, 0, 5, 6]]);
    }
  });

  it('drops a write at a column index out of range and keeps the matrix whole', () => {
    const source = `"use typeshade";
export function g(x: f32): mat2x2 { let a = ${IDENTITY}; let j = 3; a[j][1] = x; return a; }
`;
    const { result } = bothTake(source);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(result.module).fns.g!(5)).toEqual([1, 0, 0, 1]);
    }
    expect(steppedResult(source, 'g', [5])).toEqual([1, 0, 0, 1]);
  });

  it('writes the element in the WGSL as it is written', () => {
    const { result } = bothTake(program('', `let a = ${IDENTITY}; a[0][1] = x; return a[0][1];`));
    expect(result.wgsl).toMatch(/a\[0\]\[1\] = x;/);
  });
});
