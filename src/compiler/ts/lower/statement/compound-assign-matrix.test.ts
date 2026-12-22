import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';
import { steppedResult } from '../../../../testing/stepped-run.js';

const program = (body: string): string => `"use typeshade";
const M = mat2x2f(5., 6., 7., 8.);
let n = 0;
class P { v: vec2f = vec2f(1., 2.); get w(): vec2f { return this.v; } set w(x: vec2f) { this.v = x; } }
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

  it('steps in the debugger with the same value', () => {
    const source = program('let v = vec2f(1., 2.); v *= M; return vec4f(v, 0., 0.);');
    bothTake(source);
    expect(steppedResult(source, 'f', [])).toEqual([17, 23, 0, 0]);
  });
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
  ])('keeps refusing %s', (body, sentence) => {
    bothRefuse(
      program(`${body} ${TAIL}`),
      'TS8003',
      `Type mismatch: ${sentence}. Types must match.`,
    );
  });
});
