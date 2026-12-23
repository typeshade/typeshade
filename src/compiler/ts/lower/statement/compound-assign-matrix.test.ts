import { describe, expect, it } from 'bun:test';
import type { CpuValue } from '../../../../core/cpu-runtime.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';
import { steppedResult } from '../../../../testing/stepped-run.js';

const program = (body: string): string => `"use typeshade";
const M = mat2x2f(5., 6., 7., 8.);
let n = 0;
let w = vec2f(0.);
class P { v: vec2f = vec2f(1., 2.); get w(): vec2f { return this.v; } set w(x: vec2f) { this.v = x; } turn(): void { this.v *= M; } }
function next(): i32 { n++; return 0; }
export function f(): vec4f { ${body} }
`;

function run(body: string): { wgsl: string; glsl: string; values: unknown[] } {
  const { result } = bothTake(program(body));
  const module = result.module!;
  return {
    wgsl: result.wgsl!,
    glsl: result.glsl!.library!,
    values: [
      compileModule(module).fns.f!(),
      compileModuleJs(module).fns.f!(),
      compileModule(module, { precision: 'f32' }).fns.f!(),
    ],
  };
}

const CASES: readonly (readonly [string, string, string, readonly number[]])[] = [
  ['a name', 'let v = vec2f(1., 2.); v *= M; return vec4f(v, 0., 0.);', 'v *= M;', [17, 23, 0, 0]],
  [
    'a square matrix',
    'let a = mat2x2f(1., 2., 3., 4.); a *= M; return vec4f(a[0], a[1]);',
    'a *= M;',
    [23, 34, 31, 46],
  ],
  [
    'a swizzle',
    'let q = vec3f(1., 9., 2.); q.xz *= M; return vec4f(q, 0.);',
    '(q.xz * M)',
    [17, 9, 23, 0],
  ],
  [
    'an element whose index writes, read once',
    'let a: array<vec2f, 2> = [vec2f(1., 2.), vec2f(3., 4.)]; a[next()] *= M; return vec4f(a[0], f32(n), 0.);',
    'a[_seq0] *= M;',
    [17, 23, 1, 0],
  ],
  [
    'a field and an accessor',
    'const p = new P(); p.v *= M; p.w *= M; return vec4f(p.v, 0., 0.);',
    'p.v *= M;',
    [223, 303, 0, 0],
  ],
  [
    'a for update clause',
    'let v = vec2f(1., 2.); for (let j = 0; j < 2; v *= M) { j++; } return vec4f(v, 0., 0.);',
    'v *= M)',
    [223, 303, 0, 0],
  ],
  [
    'a vec3',
    'const m = mat3x3f(1., 2., 3., 4., 5., 6., 7., 8., 10.); let v = vec3f(1., 2., 3.); v *= m; return vec4f(v, 0.);',
    'v *= m;',
    [14, 32, 53, 0],
  ],
  [
    'a vec4',
    'const m = mat4x4f(1., 2., 0., 0., 0., 1., 0., 0., 0., 0., 1., 3., 4., 0., 0., 1.); let v = vec4f(1., 2., 3., 4.); v *= m; return v;',
    'v *= m;',
    [5, 2, 15, 8],
  ],
  [
    'a non-square matrix times a square one',
    'let a = mat2x3f(1., 2., 3., 4., 5., 6.); a *= M; return vec4f(a[0].x, a[0].y, a[1].x, a[1].z);',
    'a *= M;',
    [29, 40, 39, 69],
  ],
  [
    'a module variable',
    'w = vec2f(1., 2.); w *= M; return vec4f(w, 0., 0.);',
    'w *= M;',
    [17, 23, 0, 0],
  ],
  [
    'a method',
    'const p = new P(); p.turn(); return vec4f(p.v, 0., 0.);',
    '.v *= M;',
    [17, 23, 0, 0],
  ],
  [
    'a closure',
    'let v = vec2f(1., 2.); const turn = (): void => { v *= M; }; turn(); return vec4f(v, 0., 0.);',
    '*= M;',
    [17, 23, 0, 0],
  ],
  [
    'a matrix scaled by a number',
    'let a = mat2x2f(1., 2., 3., 4.); const x = M[0].x; a *= x; return vec4f(a[0], a[1]);',
    'a *= x;',
    [5, 10, 15, 20],
  ],
];

describe('*= by a square matrix is the product v * m (#2673)', () => {
  it.each(CASES)('%s', (_name, body, emitted, expected) => {
    const { wgsl, glsl, values } = run(body);
    expect(wgsl).toContain(emitted);
    expect(glsl).toContain(emitted);
    expect(values).toEqual([expected, expected, expected]);
  });

  it('gives what v = v * m gives, and not what m * v gives', () => {
    const compound = run('let v = vec2f(1., 2.); v *= M; return vec4f(v, 0., 0.);');
    const written = run('let v = vec2f(1., 2.); v = v * M; return vec4f(v, 0., 0.);');
    const swapped = run('let v = vec2f(1., 2.); v = M * v; return vec4f(v, 0., 0.);');
    expect(compound.values).toEqual(written.values);
    expect(compound.values).not.toEqual(swapped.values);
  });

  it.each(['f32', 'f64'] as const)(
    'steps in the debugger at %s with the same value',
    (precision) => {
      const source = program('let v = vec2f(1., 2.); v *= M; return vec4f(v, 0., 0.);');
      bothTake(source);
      expect(steppedResult(source, 'f', [], { precision })).toEqual([17, 23, 0, 0]);
    },
  );

  it('multiplies two matrices in the debugger at f64', () => {
    const source = program('let a = mat2x2f(1., 2., 3., 4.); a *= M; return vec4f(a[0], a[1]);');
    expect(steppedResult(source, 'f', [], { precision: 'f64' })).toEqual([23, 34, 31, 46]);
  });

  it.each(['f32', 'f64'] as const)('scales a matrix in the debugger at %s', (precision) => {
    const source = program('let a = M; a *= 2.; return vec4f(a[0], a[1]);');
    bothTake(source);
    expect(steppedResult(source, 'f', [], { precision })).toEqual([10, 12, 14, 16]);
  });

  it('writes a storage variable', () => {
    const { result } = bothTake(`"use typeshade";
declare const o: storage<array<vec2f>, "read_write">;
@compute([1]) export function k(): void { o[0] *= mat2x2f(5., 6., 7., 8.); }
`);
    const cpu = compileModule(result.module!);
    const o = [[1, 2]];
    cpu.setBinding('o', o as unknown as CpuValue);
    cpu.dispatch('k', 1);
    expect(o).toEqual([[17, 23]]);
    expect(result.wgsl).toContain('o[0] *= ');
  });

  it.each([
    'let v = vec2f(1., 2.); v *= v.x > 0. ? M : M; return vec4f(v, 0., 0.);',
    'let a = M; a *= a[0].x > 0. ? M : M; return vec4f(a[0], a[1]);',
  ])('takes a conditional matrix in both halves: %s', (body) => {
    bothTake(program(body));
  });

  it.each(['let v = vec2f(1., 2.); v *= M;', 'let a = M; a *= M;', 'let s = 2.; s /= M[0].x;'])(
    'reports the determinism of the written-out form: %s',
    (body) => {
      const written = body.replace(/(\w+) ([*/])= ([^;]+);$/, '$1 = $1 $2 $3;');
      const rows = (b: string): string[] =>
        bothTake(program(`${b} return vec4f(0.);`)).result.determinism.map(
          (e) => `${e.op} ${e.count}`,
        );
      expect(written).not.toBe(body);
      expect(rows(body)).toEqual(rows(written));
      expect(rows(body).length).toBeGreaterThan(0);
    },
  );
});

const TAIL = 'return vec4f(0.);';

describe('*= by a matrix whose product is not the target type (#2673)', () => {
  it('refuses a non-square matrix and names the product type', () => {
    bothRefuse(
      program(`let v = vec3f(1.); v *= mat2x3f(1., 0., 0., 0., 1., 0.); ${TAIL}`),
      'TS8003',
      'Type mismatch: cannot *= vec3 and mat2x3. The product vec3 * mat2x3 is vec2. ' +
        '*= on a vec3 takes a mat3x3.',
    );
  });

  it('refuses a non-square target times a matrix that does not keep its type', () => {
    bothRefuse(
      program(
        `let a = mat2x3f(1., 2., 3., 4., 5., 6.); a *= mat3x2f(1., 0., 0., 1., 0., 0.); ${TAIL}`,
      ),
      'TS8003',
      'Type mismatch: cannot *= mat2x3 and mat3x2. The product mat2x3 * mat3x2 is mat3x3. ' +
        '*= on a mat2x3 takes a mat2x2.',
    );
  });

  it('refuses two non-square matrices of one shape', () => {
    bothRefuse(
      program(`let a = mat2x3f(1., 2., 3., 4., 5., 6.); a *= a; ${TAIL}`),
      'TS8003',
      'Type mismatch: cannot *= mat2x3 and mat2x3. *= on a mat2x3 takes a mat2x2.',
    );
  });

  it('refuses a repeated swizzle as the target', () => {
    const halves = bothHalves(program(`let v = vec2f(1.); v.xx *= M; ${TAIL}`));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]!.startsWith('typeshade TS8018: ')).toBe(true);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('refuses a square matrix of another size', () => {
    bothRefuse(
      program(`let v = vec2f(1.); v *= mat3x3f(1., 0., 0., 0., 1., 0., 0., 0., 1.); ${TAIL}`),
      'TS8003',
      'Type mismatch: cannot *= vec2 and mat3x3. *= on a vec2 takes a mat2x2.',
    );
  });

  it.each([
    ['let v = vec2f(1.); v /= M;', 'cannot /= vec2 and mat2x2'],
    ['let v = vec2f(1.); v += M;', 'cannot += vec2 and mat2x2'],
    ['let v = vec2i(1, 2); v *= M;', 'cannot *= vec2i and mat2x2'],
    ['let a = M; a *= vec2f(1.);', 'cannot *= mat2x2 and vec2'],
    ['let a = M; a *= i32(2);', 'cannot *= mat2x2 and i32'],
    ['let a = M; a /= 2.;', 'cannot /= mat2x2 and f32'],
  ])('keeps refusing %s', (body, sentence) => {
    bothRefuse(
      program(`${body} ${TAIL}`),
      'TS8003',
      `Type mismatch: ${sentence}. Types must match.`,
    );
  });

  const WIDEN =
    'A matrix of f32 is not widened to a matrix of doubles; convert it with mat3x3<f64>(x).';
  const onDoubles = (body: string): string => `"use typeshade";
export function f(v: vec3f64, m: mat3<f64>, n: mat2<f64>, k: mat3): void { ${body} }
`;

  it.each([
    [
      'let r = v; r *= n;',
      'cannot *= vec3f64 and mat2x2<f64>. *= on a vec3f64 takes a mat3x3<f64>.',
    ],
    [
      'let r = m; r *= n;',
      'cannot *= mat3x3<f64> and mat2x2<f64>. *= on a mat3x3<f64> takes a mat3x3<f64>.',
    ],
    ['let r = v; r *= k;', `cannot *= vec3f64 and mat3x3. ${WIDEN}`],
    ['let r = m; r *= k;', `cannot *= mat3x3<f64> and mat3x3. ${WIDEN}`],
    [
      'let r = k; r *= m;',
      'cannot *= mat3x3 and mat3x3<f64>. A matrix of doubles is not narrowed to a matrix of f32; convert the value with mat3x3(x).',
    ],
    ['let r = m; r *= v;', 'cannot *= mat3x3<f64> and vec3f64. Types must match.'],
    [
      'let r = m; r *= i32(2);',
      'cannot *= mat3x3<f64> and i32. A matrix takes a scalar of its own element type. Cast the scalar: f64(x).',
    ],
    ['let r = m; r /= 2.;', 'cannot /= mat3x3<f64> and f64. Types must match.'],
  ])('refuses on doubles: %s', (body, sentence) => {
    bothRefuse(onDoubles(body), 'TS8003', `Type mismatch: ${sentence}`);
  });
});
