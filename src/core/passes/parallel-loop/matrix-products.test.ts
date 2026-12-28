import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { startDebugSession } from '../../../debug/session.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';

const program = (elem: 'f32' | 'f64', body: string): string => `"use typeshade";
export function f(xs: array<${elem}>): vec2<${elem}> {
  let v = vec2<${elem}>(1., 2.);
  let a = mat2<${elem}>(1., 0., 0., 1.);
  for (const x of xs) { ${body.replaceAll('ELEM', elem)} }
  return v + a[0];
}
`;

const ordered = (name: string): string =>
  `This loop runs on the CPU because line 5 writes "${name}" with a matrix product, which ` +
  'depends on the order of the iterations. Declare it inside the loop if each iteration ' +
  'starts it over.';

const SCALED =
  'This loop runs on the CPU because line 5 multiplies the matrix "a" by a number, and a ' +
  'kernel loop does not combine a matrix with * yet. Declare it inside the loop if each ' +
  'iteration starts it over.';

const FORMS: readonly (readonly [string, readonly string[], number[]])[] = [
  ['v = v * mat2<ELEM>(x, 1., 0., 1.);', [ordered('v')], [59, 2]],
  ['v = mat2<ELEM>(x, 1., 0., 1.) * v;', [ordered('v')], [25, 11]],
  ['a *= mat2<ELEM>(x, 1., 0., 1.);', [ordered('a')], [25, 19]],
  ['a = a * mat2<ELEM>(x, 1., 0., 1.);', [ordered('a')], [25, 19]],
  ['a = mat2<ELEM>(x, 1., 0., 1.) * a;', [ordered('a')], [25, 11]],
  ['a = a * x;', [SCALED], [25, 2]],
  ['a = x * a;', [SCALED], [25, 2]],
  ['a += mat2<ELEM>(x, 1., 0., 1.);', [], [11, 5]],
  ['v *= vec2<ELEM>(x, 1.);', [], [25, 2]],
];

describe.each(['f32', 'f64'] as const)('a kernel loop over a matrix of %s', (elem) => {
  it.each(FORMS)('gives %s the value of its iterations in order', (body, reasons, value) => {
    const { result, editor } = bothHalves(program(elem, body));
    expect(result.diagnostics.map((d) => `${d.code} ${d.category}: ${d.message}`)).toEqual(
      reasons.map((reason) => `TS8070 warning: ${reason}`),
    );
    expect(editor).toEqual(reasons.map((reason) => `typeshade TS8070: ${reason}`));
    const module = result.module!;
    const xs = [2, 3, 4];
    const session = startDebugSession(module, 'f', [xs], { precision: 'f64' });
    session.continue();
    expect([
      compileModule(module).fns.f!(xs),
      compileModuleJs(module).fns.f!(xs),
      session.result,
    ]).toEqual([value, value, value]);
  });
});
