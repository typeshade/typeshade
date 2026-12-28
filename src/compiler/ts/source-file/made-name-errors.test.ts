// Verifies: Rule 12.5, Rule 12.7
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';

const H = 'function h(a: f32): f32 { return a * 5.; }\n';

const inModule = (top: string, body = 'return x;'): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${body} }\n`;
const inFunction = (decl: string): string => inModule(H, `${decl} return x;`);

const nope = 'Unknown identifier "nope".';
const NO_SUM = 'Type mismatch: cannot + vec2 and vec3. Vectors must have the same size.';

describe('a mistake in the source of a pattern is said once (issue #3337)', () => {
  it.each([
    ['TS8022', nope, 'const { a: [p, q], b } = { a: nope, b: 1. };'],
    ['TS8022', nope, 'const { a: p, a: q, b } = { a: nope, b: 1. };'],
    ['TS8022', nope, 'const { a: { m: p }, b } = { a: nope, b: 1. };'],
    ['TS8003', NO_SUM, 'const { a: { x: p, y: q } } = { a: vec2(1.) + vec3(1.) };'],
  ])('%s: %s for %s', (code, sentence, pattern) => {
    bothRefuse(inModule(pattern), code, sentence);
    bothRefuse(inFunction(pattern), code, sentence);
  });

  it('names a source that has no value, and not the pattern', () => {
    const list = `${H}const hs = [h, h];\n`;
    for (const pattern of ['const [g] = hs;', 'const [g, k] = hs;'])
      bothRefuse(inModule(list + pattern), 'TS8022', 'Unknown identifier "hs".');
    bothRefuse(inModule(`${list}const g = hs[0];`), 'TS8022', 'Unknown identifier "hs".');
  });

  it('names the one name that a pattern binds, as the declaration by hand', () => {
    const why =
      'Module const "a" must be constant: a literal, a whole earlier module const, a ' +
      'constructor over those, or arithmetic over those. It may call a math builtin over ' +
      'those, but not a declared function or a derivative, and it cannot read a resource, or ' +
      'take a component, field or element inside a larger expression.';
    const value = 'vec2(1., 2.) < vec2(2., 1.)';
    bothRefuse(inModule(`const { x: a } = ${value};`), 'TS8003', why);
    bothRefuse(inModule(`const a = (${value}).x;`), 'TS8003', why);
  });

  it('shows the read of a source as it is written', () => {
    const size = 'const xs: array<f32, n> = [1., 2.]; return xs[1];';
    const why = (read: string): string =>
      `"n" is not the length of an array: "${read}" is not supported yet in the length of a ` +
      'written array type.';
    const made = 'const { x: n } = vec2u(2, 3);';
    bothRefuse(inModule(made, size), 'TS8002', why('vec2u(2, 3).x'));
    bothRefuse(inModule('const a = [2, 3];\nconst [n] = a;', size), 'TS8002', why('a[0]'));
  });
});
