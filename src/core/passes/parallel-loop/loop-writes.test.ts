import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { startDebugSession } from '../../../debug/session.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';

const program = (body: string): string => `"use typeshade";
export function f(xs: array<f32>): vec2f {
  let v = vec2f(1., 2.);
  let a = mat2x2f(1., 0., 0., 1.);
  for (const x of xs) { ${body} }
  return v + a[0];
}
`;

const sentence = (name: string): string =>
  `This loop runs on the CPU because line 5 writes "${name}" with a matrix product, which ` +
  'depends on the order of the iterations. Declare it inside the loop if each iteration ' +
  'starts it over.';

const STEP = 'mat2x2f(x, 1., 0., 1.)';
const FORMS: readonly (readonly [string, string, readonly number[]])[] = [
  [`v *= ${STEP};`, 'v', [59, 2]],
  [`v = v * ${STEP};`, 'v', [59, 2]],
  [`v = ${STEP} * v;`, 'v', [25, 11]],
  [`v = (v * ${STEP}) * mat2x2f(1., 0., 0., 1.);`, 'v', [59, 2]],
  [`v = v * (${STEP} * mat2x2f(1., 0., 0., 1.));`, 'v', [59, 2]],
  [`a *= ${STEP};`, 'a', [25, 19]],
  [`a = a * ${STEP};`, 'a', [25, 19]],
  [`a = ${STEP} * a;`, 'a', [25, 11]],
];

describe('a matrix product is no reduction of a kernel loop (#2673)', () => {
  it.each(FORMS)('runs %s in the order of the iterations', (body, name, expected) => {
    const source = program(body);
    const { result, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => `${d.code} ${d.category}: ${d.message}`)).toEqual([
      `TS8070 warning: ${sentence(name)}`,
    ]);
    expect(editor).toEqual([`typeshade TS8070: ${sentence(name)}`]);
    const module = result.module!;
    const xs = [2, 3, 4];
    const stepped = (precision: 'f32' | 'f64'): unknown => {
      const session = startDebugSession(module, 'f', [xs], { precision });
      session.continue();
      return session.result;
    };
    expect([
      compileModule(module).fns.f!(xs),
      compileModuleJs(module).fns.f!(xs),
      compileModule(module, { precision: 'f32' }).fns.f!(xs),
      stepped('f32'),
      stepped('f64'),
    ]).toEqual([expected, expected, expected, expected, expected]);
  });
});

const scaled =
  'This loop runs on the CPU because line 5 multiplies the matrix "a" by a number, and a ' +
  'kernel loop does not combine a matrix with * yet. Declare it inside the loop if each ' +
  'iteration starts it over.';

describe('a matrix scaled in a kernel loop (#2673)', () => {
  it.each(['a *= x;', 'a = a * x;', 'a = x * a;'])('says why %s runs on the CPU', (body) => {
    const source = program(body);
    const { result, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => `${d.code} ${d.category}: ${d.message}`)).toEqual([
      `TS8070 warning: ${scaled}`,
    ]);
    expect(editor).toEqual([`typeshade TS8070: ${scaled}`]);
    const module = result.module!;
    const xs = [2, 3, 4];
    const stepped = (precision: 'f32' | 'f64'): unknown => {
      const session = startDebugSession(module, 'f', [xs], { precision });
      session.continue();
      return session.result;
    };
    expect([
      compileModule(module).fns.f!(xs),
      compileModuleJs(module).fns.f!(xs),
      stepped('f32'),
      stepped('f64'),
    ]).toEqual([
      [25, 2],
      [25, 2],
      [25, 2],
      [25, 2],
    ]);
  });
});
