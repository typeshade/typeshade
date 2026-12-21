import { describe, expect, it } from 'bun:test';
import { bothTake, NO_LIBRARY_WARNING } from '../testing/both-halves.js';
import { steppedResult, steppedToEnd } from '../testing/stepped-run.js';
import { compileModule } from './oracle.js';
import { compileModuleJs } from './cpu-codegen.js';

const IDENTITY = 'mat2x2(1., 0., 0., 1.)';

function expectWhole(got: unknown, want: unknown): void {
  expect(got).toEqual(want);
  if (Array.isArray(want)) expect(Object.keys(got as object)).toEqual(Object.keys(want));
}

const program = (top: string, ret: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): ${ret} {\n${body}\n}\n`;

const CASES: readonly (readonly [string, string, string, string, unknown])[] = [
  [
    'a vector component past the end',
    '',
    'vec2',
    'let v = vec2(1., 2.); let i = 3; v[i] = x; return v;',
    [1, 2],
  ],
  [
    'a vector component at -1',
    '',
    'vec2',
    'let v = vec2(1., 2.); let i = -1; v[i] = x; return v;',
    [1, 2],
  ],
  [
    'a vector component in range',
    '',
    'vec2',
    'let v = vec2(1., 2.); let i = 1; v[i] = x; return v;',
    [1, 5],
  ],
  [
    'a compound assignment to a vector component',
    '',
    'vec3',
    'let v = vec3(1., 2., 3.); let i = 3; v[i] += x; v[i - 3] *= x; return v;',
    [5, 2, 3],
  ],
  [
    'a whole matrix column past the end',
    '',
    'mat2x2',
    `let a = ${IDENTITY}; let j = 3; a[j] = vec2(x, x); return a;`,
    [1, 0, 0, 1],
  ],
  [
    'a whole matrix column at -1',
    '',
    'mat2x2',
    `let a = ${IDENTITY}; let j = -1; a[j] = vec2(x, x); return a;`,
    [1, 0, 0, 1],
  ],
  [
    'a compound assignment to a matrix column',
    '',
    'mat2x2',
    `let a = ${IDENTITY}; let j = 2; a[j] += vec2(x, x); a[j - 1] += vec2(x, x); return a;`,
    [1, 0, 5, 6],
  ],
  [
    'a matrix element past the end of its column',
    '',
    'mat2x2',
    `let a = ${IDENTITY}; let j = 1; let i = 2; a[j][i] = x; return a;`,
    [1, 0, 0, 1],
  ],
  [
    'an element of a fixed-size array',
    '',
    'array<f32, 2>',
    'let a: array<f32, 2> = [1., 2.]; let i = 2; a[i] = x; return a;',
    [1, 2],
  ],
  [
    'an element of an array of vectors',
    '',
    'array<vec2, 2>',
    'let a = [vec2(1., 2.), vec2(3., 4.)]; let i = 2; a[i] = vec2(x, x); a[1][i] = x; a[i][0] = x; return a;',
    [
      [1, 2],
      [3, 4],
    ],
  ],
  [
    'a column of an array of matrices',
    '',
    'array<mat2x2, 2>',
    `let ms = [${IDENTITY}, ${IDENTITY}]; let k = 2; let j = 2; ms[k] = ${IDENTITY}; ms[0][j] = vec2(x, x); ms[k][0][1] = x; return ms;`,
    [
      [1, 0, 0, 1],
      [1, 0, 0, 1],
    ],
  ],
  [
    'the vector and the matrix of a struct field',
    'class S { v: vec2; m: mat2x2; }',
    'f32',
    `let s: S = { v: vec2(1., 2.), m: ${IDENTITY} }; let i = 2; s.v[i] = x; s.m[i] = vec2(x, x); s.m[0][i] = x; return s.v[0] + s.v[1] + s.m[0][0] + s.m[1][1];`,
    5,
  ],
];

describe('a write at an index out of range keeps the value whole on the CPU (Rule 1.3, #2468)', () => {
  for (const [name, top, ret, body, want] of CASES) {
    const source = program(top, ret, body);

    it(`${name}: the oracle, the generated code and the debugger drop it alike`, () => {
      const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      expect(halves.editor).toEqual([]);
      expectWhole(halves.result.eval('h', [5]), want);
      for (const make of [compileModule, compileModuleJs]) {
        expectWhole(make(halves.result.module).fns.h!(5), want);
      }
      expectWhole(steppedResult(source, 'h', [5]), want);
    });
  }

  it('drops the write of an invocation whose index is out of range in a dispatch', () => {
    const source = `"use typeshade";
declare const vs: storage<array<vec2>, "read_write">;
@compute([2, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let i = gid.x + 1;
  vs[0][i] = f32(gid.x) + 5.;
  vs[1][i] = f32(gid.x) + 7.;
}
`;
    const { result } = bothTake(source);
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(result.module);
      const vs = [
        [0, 0],
        [0, 0],
      ];
      cm.setBinding('vs', vs as never);
      cm.dispatch('k', 1);
      expect(vs).toEqual([
        [0, 5],
        [0, 7],
      ]);
    }
    const held = [
      [0, 0],
      [0, 0],
    ];
    for (const x of [0, 1])
      steppedToEnd(source, 'k', [[x, 0, 0]], { bindings: { vs: held as never } });
    expect(held).toEqual([
      [0, 5],
      [0, 7],
    ]);
  });

  it('drops an atomic update at an index out of range of a fixed-size array', () => {
    const source = `"use typeshade";
declare const cs: storage<array<atomic<u32>, 2>, "read_write">;
@compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let i = gid.x + 2;
  atomicAdd(cs[i], 1);
  atomicAdd(cs[i - 1], 1);
}
`;
    const { result } = bothTake(source);
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(result.module);
      const cs = [0, 0];
      cm.setBinding('cs', cs as never);
      cm.dispatch('k', 1);
      expect(cs).toEqual([0, 1]);
    }
    const held = [0, 0];
    steppedToEnd(source, 'k', [[0, 0, 0]], { bindings: { cs: held } });
    expect(held).toEqual([0, 1]);
  });

  it('writes the index in the WGSL as it is written', () => {
    const { result } = bothTake(
      program('', 'vec2', 'let v = vec2(1., 2.); let i = 3; v[i] = x; return v;'),
    );
    expect(result.wgsl).toMatch(/v\[i\] = x;/);
  });
});
