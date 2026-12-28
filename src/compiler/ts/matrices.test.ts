// Verifies: Rule 4.8 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { emitModule, emitGlslModule } from '../../index.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const errorsOf = (src: string): string[] =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => d.message);

const SHAPES = [2, 3, 4] as const;
const ALL: readonly (readonly [2 | 3 | 4, 2 | 3 | 4])[] = SHAPES.flatMap((c) =>
  SHAPES.map((r) => [c, r] as const),
);

const nameOf = (cols: number, rows: number): string => `mat${cols}x${rows}`;
const comps = (n: number): string => Array.from({ length: n }, (_, i) => `${i + 1}.`).join(', ');

describe('the nine shapes', () => {
  it.each(ALL)(
    'mat%ix%i declares, constructs, multiplies and transposes on both targets',
    (cols, rows) => {
      const m = nameOf(cols, rows);
      const src = `"use typeshade"
export function build(): ${m} { return ${m}(${comps(cols * rows)}) }
export function apply(a: ${m}, v: vec${cols}): vec${rows} { return a * v }
export function flip(a: ${m}): ${nameOf(rows, cols)} { return transpose(a) }
export function scale(a: ${m}): ${m} { return a * 2. }
export function scaleLeft(a: ${m}): ${m} { return 2. * a }
export function row(a: ${m}, v: vec${rows}): vec${cols} { return v * a }
`;
      const r = compile(src);
      expect(
        r.diagnostics.filter((d) => d.category === 'error'),
        m,
      ).toEqual([]);
      const wgsl = emitModule(r.module);
      expect(wgsl, m).toContain(`mat${cols}x${rows}<f32>`);
      const glsl = emitGlslModule(r.module, 'vertex');
      expect(glsl, m).toContain(cols === rows ? `mat${cols}` : `mat${cols}x${rows}`);
    },
  );

  it.each(ALL)('the CPU agrees with a hand product for mat%ix%i', (cols, rows) => {
    const m = nameOf(cols, rows);
    const r = compile(`"use typeshade"
export function apply(a: ${m}, v: vec${cols}): vec${rows} { return a * v }
export function row(a: ${m}, v: vec${rows}): vec${cols} { return v * a }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const cpu = compileModule(r.module);
    const mat = Array.from({ length: cols * rows }, (_, i) => i + 1);
    for (let pick = 0; pick < cols; pick++) {
      const v = Array.from({ length: cols }, (_, i) => (i === pick ? 1 : 0));
      const want = mat.slice(pick * rows, pick * rows + rows);
      expect(cpu.fns.apply!(mat, v), `${m} * e${pick}`).toEqual(want);
    }
    for (let pick = 0; pick < rows; pick++) {
      const v = Array.from({ length: rows }, (_, i) => (i === pick ? 1 : 0));
      const want = Array.from({ length: cols }, (_, c) => mat[c * rows + pick]!);
      expect(cpu.fns.row!(mat, v), `e${pick} * ${m}`).toEqual(want);
    }
  });
});

describe('the two CPU backends agree on every shape', () => {
  it.each(ALL)('mat%ix%i: interpreter and codegen give the same numbers', (cols, rows) => {
    const m = nameOf(cols, rows);
    const r = compile(`"use typeshade"
export function t(a: ${m}): ${nameOf(rows, cols)} { return transpose(a) }
export function apply(a: ${m}, v: vec${cols}): vec${rows} { return a * v }
export function row(a: ${m}, v: vec${rows}): vec${cols} { return v * a }
export function col(a: ${m}): vec${rows} { return a[0] }
export function write(a: ${m}, v: vec${rows}): ${m} { let w = a; w[0] = v; return w }
`);
    expect(
      r.diagnostics.filter((d) => d.category === 'error'),
      m,
    ).toEqual([]);
    const interp = compileModule(r.module);
    const gen = compileModuleJs(r.module);
    const mat = Array.from({ length: cols * rows }, (_, i) => i + 1);
    const vc = Array.from({ length: cols }, (_, i) => i + 1);
    const vr = Array.from({ length: rows }, (_, i) => i + 1);
    expect(gen.fns.t!(mat), `${m} transpose`).toEqual(interp.fns.t!(mat));
    expect(gen.fns.apply!(mat, vc), `${m} * v`).toEqual(interp.fns.apply!(mat, vc));
    expect(gen.fns.row!(mat, vr), `v * ${m}`).toEqual(interp.fns.row!(mat, vr));
    expect(gen.fns.col!(mat), `${m}[0]`).toEqual(interp.fns.col!(mat));
    expect(gen.fns.write!(mat, vr), `${m}[0] = v`).toEqual(interp.fns.write!(mat, vr));
  });
});

describe('the products', () => {
  it('m * s, s * m and v * m type per the spec table', () => {
    expect(
      errorsOf(`"use typeshade";
export function a(m: mat3): mat3 { return m * 2.; }
export function b(m: mat3): mat3 { return 2. * m; }
export function c(m: mat3, v: vec3): vec3 { return v * m; }
export function d(m: mat2x3, v: vec3): vec2 { return v * m; }
export function e(m: mat2x3, v: vec2): vec3 { return m * v; }
export function f(x: mat3x2, y: mat2x3): mat2x2 { return x * y; }
export function g(x: mat2x3, y: mat3x2): mat3x3 { return x * y; }
`),
    ).toEqual([]);
  });

  it('refuses a scalar of the wrong element kind and a product that does not meet', () => {
    expect(
      errorsOf(`"use typeshade"\nexport function a(m: mat3, s: i32): mat3 { return m * s }\n`),
    ).not.toEqual([]);
    const bad = errorsOf(`"use typeshade";
export function a(m: mat2x3, v: vec3): vec3 { return m * v; }
`);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('mat2x3 and vec3.');
  });

  it('the shared dimension cancels, and the CPU proves the orientation', () => {
    const r = compile(`"use typeshade";
export function mul(a: mat3x2, b: mat2x3): mat2x2 { return a * b; }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const out = compileModule(r.module).fns.mul!(
      [1, 2, 3, 4, 5, 6],
      [1, 0, 0, 0, 1, 0],
    ) as number[];
    expect(out).toEqual([1, 2, 3, 4]);
  });

  it('refuses two matrices of ONE non-square shape, which have one type key', () => {
    for (const [c, r] of ALL.filter(([c, r]) => c !== r)) {
      const name = nameOf(c, r);
      const errors = errorsOf(
        `"use typeshade"\nexport function f(a: ${name}, b: ${name}): ${name} { return a * b }\n`,
      );
      expect(errors, name).toHaveLength(1);
      expect(errors[0], name).toContain(`${name} and ${name}.`);
      expect(errors[0], name).toContain('matKxR * matCxK -> matCxR');
    }
    for (const n of SHAPES) {
      const name = nameOf(n, n);
      expect(
        errorsOf(
          `"use typeshade"\nexport function f(a: ${name}, b: ${name}): ${name} { return a * b }\n`,
        ),
        name,
      ).toEqual([]);
    }
  });

  it('types every pair of the nine shapes by the WGSL rule, and refuses the rest', () => {
    for (const [lc, lr] of ALL) {
      for (const [rc, rr] of ALL) {
        const src = (result: string): string =>
          `"use typeshade"\nexport function f(a: ${nameOf(lc, lr)}, b: ${nameOf(rc, rr)}): ${result} { return a * b }\n`;
        const label = `${nameOf(lc, lr)} * ${nameOf(rc, rr)}`;
        if (lc === rr) {
          expect(errorsOf(src(nameOf(rc, lr))), label).toEqual([]);
        } else {
          expect(errorsOf(src(nameOf(lc, lr))), label).not.toEqual([]);
        }
      }
    }
  });
});

describe('the operators a matrix does and does not have', () => {
  it('adds and subtracts two matrices of the SAME shape, and nothing else', () => {
    expect(
      errorsOf(`"use typeshade";
export function a(x: mat2x3, y: mat2x3): mat2x3 { return x + y; }
export function b(x: mat3, y: mat3): mat3 { return x - y; }
`),
    ).toEqual([]);
    expect(
      errorsOf(
        `"use typeshade"\nexport function f(x: mat3x2, y: mat2x3): mat2x2 { return x + y }\n`,
      ),
    ).not.toEqual([]);
  });

  it('refuses matrix division, which neither target has', () => {
    for (const op of ['/', '%']) {
      expect(
        errorsOf(
          `"use typeshade"\nexport function f(x: mat3, y: mat3): mat3 { return x ${op} y }\n`,
        ),
        op,
      ).not.toEqual([]);
    }
  });

  it('holds the compound spellings to the same rules as the operators', () => {
    const stmt = (decl: string, body: string): string =>
      `"use typeshade"\nexport function f(${decl}): f32 {\n  ${body}\n  return 1.;\n}\n`;
    for (const op of ['*', '/', '%']) {
      expect(
        errorsOf(stmt('a: mat2x3, b: mat2x3', `let c = a;\n  c ${op}= b;`)),
        `mat2x3 ${op}= mat2x3`,
      ).toHaveLength(1);
    }
    expect(errorsOf(stmt('a: mat3, b: mat3', 'let c = a;\n  c *= b;'))).toEqual([]);
    for (const op of ['/', '%']) {
      expect(
        errorsOf(stmt('a: mat3, b: mat3', `let c = a;\n  c ${op}= b;`)),
        `mat3 ${op}= mat3`,
      ).toHaveLength(1);
    }
  });

  it('takes an f64 or an f32 scalar beside an emulated-double matrix, and no f64 beside an f32 one', () => {
    bothTake(`"use typeshade";
export function f(m: mat3<f64>, s: f64, x: f32): mat3<f64> { return m * s + s * m + m * x; }
`);
    for (const body of [
      'export function f(m: mat3, s: f64): mat3 { return m * s }',
      'export function f(m: mat3, s: f64): mat3 { return s * m }',
    ]) {
      const errors = errorsOf(`"use typeshade"\n${body}\n`);
      expect(errors, body).toHaveLength(1);
      expect(errors[0], body).toContain('mat3x3');
      expect(errors[0], body).not.toContain('Backend emit failed');
    }
  });

  it('lets a function the file declares take the call of a matrix constructor', () => {
    const declared = 'function mat3(x: f32): f32 { return x * 2.; }';
    const r = compile(`"use typeshade";
${declared}
export function f(m: mat3): f32 { return mat3(m[0].x); }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(compileModule(r.module).fns.f!([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(2);
    bothRefuse(
      `"use typeshade";
${declared}
export function f(a: vec3, b: vec3, c: vec3): f32 { return mat3(a, b, c); }
`,
      'TS8019',
      '"mat3" expects 1 argument(s), got 3.',
    );
  });
});

describe('the constructors', () => {
  it('build from columns, from components, from a larger matrix, and empty', () => {
    expect(
      errorsOf(`"use typeshade";
export function cols(a: vec3, b: vec3, c: vec3): mat3 { return mat3(a, b, c); }
export function parts(): mat3 { return mat3(1.,0.,0., 0.,1.,0., 0.,0.,1.); }
export function zero(): mat2 { return mat2(); }
export function trunc(m: mat4): mat3 { return mat3(m); }
export function wide(a: vec3, b: vec3): mat2x3 { return mat2x3(a, b); }
`),
    ).toEqual([]);
  });

  it('the four forms agree with each other on the CPU', () => {
    const r = compile(`"use typeshade";
export function fromCols(a: vec3, b: vec3, c: vec3): mat3 { return mat3(a, b, c); }
export function fromParts(): mat3 { return mat3(1.,2.,3., 4.,5.,6., 7.,8.,9.); }
export function zero(): mat3 { return mat3(); }
export function truncated(m: mat4): mat3 { return mat3(m); }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const cpu = compileModule(r.module);
    expect(cpu.fns.fromCols!([1, 2, 3], [4, 5, 6], [7, 8, 9])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(cpu.fns.fromParts!()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(cpu.fns.zero!()).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const m4 = Array.from({ length: 16 }, (_, i) => i + 1);
    expect(cpu.fns.truncated!(m4)).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11]);
  });

  it('refuses a widening construction, a wrong column width and a wrong count', () => {
    expect(
      errorsOf(`"use typeshade"\nexport function f(m: mat2): mat4 { return mat4(m) }\n`)[0],
    ).toContain('truncates a matrix and does not grow one');
    expect(
      errorsOf(`"use typeshade";
export function f(a: vec2, b: vec2, c: vec2): mat3 { return mat3(a, b, c); }
`)[0],
    ).toContain('takes 3 vec3 columns');
    expect(
      errorsOf(`"use typeshade"\nexport function f(): mat3 { return mat3(1., 2.) }\n`)[0],
    ).toContain('takes 3 vec3 columns');
  });
});

describe('transpose and determinant', () => {
  it.each(ALL)('transpose(mat%ix%i) is a mat with the dimensions swapped', (cols, rows) => {
    const r = compile(
      `"use typeshade"\nexport function t(m: ${nameOf(cols, rows)}): ${nameOf(rows, cols)} { return transpose(m) }\n`,
    );
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const mat = Array.from({ length: cols * rows }, (_, i) => i + 1);
    const want = Array.from({ length: cols * rows }, (_, i) => {
      const outCol = Math.floor(i / cols);
      const outRow = i % cols;
      return mat[outRow * rows + outCol]!;
    });
    expect(compileModule(r.module).fns.t!(mat)).toEqual(want);
  });

  it('determinant applies to the square shapes and to no other', () => {
    for (const n of SHAPES) {
      expect(
        errorsOf(`"use typeshade"\nexport function d(m: mat${n}): f32 { return determinant(m) }\n`),
        `mat${n}`,
      ).toEqual([]);
    }
    for (const [cols, rows] of ALL.filter(([c, r]) => c !== r)) {
      const errors = errorsOf(
        `"use typeshade"\nexport function d(m: ${nameOf(cols, rows)}): f32 { return determinant(m) }\n`,
      );
      expect(errors, nameOf(cols, rows)).toHaveLength(1);
      expect(errors[0]).toContain('takes a square matrix');
    }
  });

  it('determinant of a 2 and a 3 agrees with the hand computation', () => {
    const r = compile(`"use typeshade";
export function d2(m: mat2): f32 { return determinant(m); }
export function d3(m: mat3): f32 { return determinant(m); }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const cpu = compileModule(r.module);
    expect(cpu.fns.d2!([1, 2, 3, 4])).toBe(1 * 4 - 3 * 2);
    expect(cpu.fns.d3!([1, 2, 3, 4, 5, 6, 5, 7, 9])).toBe(0);
    expect(cpu.fns.d3!([2, 0, 0, 0, 3, 0, 0, 0, 4])).toBe(24);
  });
});
