// Verifies: Rule 7.9, Rule 8.22
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';
import {
  agrees,
  cpuArrays,
  glslOf,
  program,
  typescriptArrays,
  zeros,
  type Arrays,
} from '../../../../testing/kernel-agreement.js';

const args = [zeros(3), [4, 2, 3, 1], [2, 4]] as unknown as Arrays;

const kernel = (body: string, before = ''): string =>
  `${before}export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { ${body} }
}`;

const NEXT = 'let c = 1.; const next = (d: f32): f32 => { c += d; return c; };';
const END = 'out[i] = r + c * 100.;';

describe('a predicate that writes, on an array of a kernel function (issue #3404)', () => {
  it.each([
    ['some', 'const r = xs.some((x) => next(x) > 4.) ? 1. : 2.;', 501],
    ['every', 'const r = xs.every((x) => next(x) < 4.) ? 1. : 2.;', 502],
    ['findIndex', 'const r = f32(xs.findIndex((x) => next(x) > 4.));', 500],
    ['findLastIndex', 'const r = f32(xs.findLastIndex((x) => next(x) > 2.));', 502],
    ['some that nothing decides', 'const r = xs.some((x) => next(x) > 99.) ? 1. : 2.;', 1102],
    ['findLastIndex at the index 0', 'const r = f32(xs.findLastIndex((x) => next(x) > 9.));', 1100],
  ])('stops where %s decides, on every tier', (_name, body, want) => {
    const m = agrees(kernel(`${NEXT} ${body} ${END}`), args);
    expect(cpuArrays(m, args)[0]).toEqual([want, want, want]);
    expect(glslOf(m)).toContain('_length0');
  });

  it.each([
    [
      'writes the variable itself',
      'const r = xs.some((x) => { c += x; return c > 4.; }) ? 1. : 2.;',
    ],
    [
      'calls a function that calls the writing one',
      'const n2 = (d: f32): f32 => next(d); const r = xs.some((x) => n2(x) > 4.) ? 1. : 2.;',
    ],
    [
      'is a function with a name',
      'const big = (x: f32): bool => next(x) > 4.; const r = xs.some(big) ? 1. : 2.;',
    ],
    [
      'runs another method inside',
      'const r = xs.some((x) => ys.every((y) => next(y) < x)) ? 1. : 2.;',
    ],
    [
      'tests an optional result',
      'const mb = (d: f32): f32 | undefined => { c += d; return d > 2. ? c : undefined; }; const r = xs.some((x) => (mb(x) ?? 9.) > 8.) ? 1. : 2.;',
    ],
    [
      'takes the index',
      'const r = f32(xs.findLastIndex((x, j) => { const q = next(x); return q + f32(j) > 4.; }));',
    ],
    [
      'stands on the right of a read of the variable',
      'const r = c + (xs.some((x) => next(x) > 4.) ? 1. : 2.);',
    ],
  ])('gives the value of TypeScript for a predicate that %s', (_name, body) => {
    agrees(kernel(`${NEXT} ${body} ${END}`), args);
  });

  it.each([
    ['i32', 'c > 4'],
    ['u32', 'c > 4'],
  ])('gives the value of TypeScript for %s elements', (type, test) => {
    agrees(
      `export function f(out: array<${type}>, xs: array<${type}>, ys: array<${type}>) {
  for (let i: u32 = 0; i < out.length; i++) {
    let c: ${type} = 1;
    out[i] = c + ${type}(xs.findIndex((x) => { c += x; return ${test}; }) + 1) + c * 100;
  }
}`,
      args,
    );
  });

  it.each([
    [
      'a field',
      'class S { a: f32 = 1.; }\nfunction bump(s: S, d: f32): f32 { s.a += d; return s.a; }\n',
      'const s = new S(); const r = xs.some((x) => bump(s, x) > 4.) ? 1. : 2.; out[i] = r + s.a * 100.;',
    ],
    [
      'an element',
      '',
      'const a: array<f32, 3> = [1., 2., 3.]; const r = xs.some((x) => { a[i % 3] += x; return a[i % 3] > 4.; }) ? 1. : 2.; out[i] = r + a[0] + a[1] * 10. + a[2] * 100.;',
    ],
    [
      'an element of the array that the loop writes',
      '',
      'const r = xs.some((x) => { out[i] += x; return x < 3.; }) ? 1. : 2.; out[i] += r * 100.;',
    ],
  ])('gives the value of TypeScript for a predicate that writes %s', (_name, before, body) => {
    agrees(kernel(body, before), args);
  });

  it.each([
    [
      'a variable of the module',
      'let c: f32 = 1.; function next(d: f32): f32 { c += d; return c; }\n',
      `c = 1.; const r = xs.some((x) => next(x) > 4.) ? 1. : 2.; ${END}`,
    ],
  ])('gives the value of TypeScript on the CPU tier where it writes %s', (_name, before, body) => {
    const source = program(kernel(body, before));
    const { result, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => d.code).filter((code) => code !== 'TS8070')).toEqual([]);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
    expect(cpuArrays(result.module, args)).toEqual(typescriptArrays(source, args));
  });

  it('gives the value of TypeScript where it calls a held function after the loops', () => {
    const source = program(
      `export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) { ${NEXT} const h = next; const r = xs.some((x) => h(x) > 4.) ? 1. : 2.; out[0] = r + c * 100.; }`,
    );
    const { result, editor } = bothHalves(source);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
    expect(result.diagnostics.map((d) => d.code).filter((code) => code !== 'TS8070')).toEqual([]);
    expect(cpuArrays(result.module, args)).toEqual(typescriptArrays(source, args));
  });

  it('refuses the method where a condition may skip it, as before', () => {
    bothRefuse(
      program(kernel(`${NEXT} const r = i > 0 && xs.some((x) => next(x) > 4.) ? 1. : 2.; ${END}`)),
      'TS8099',
      'A method on an array of "f" is part of an expression that reads or writes a variable that ' +
        'its function also uses, or that may not run it, which is not supported yet. Read it into ' +
        'a const in a statement of its own first.',
    );
  });
});
