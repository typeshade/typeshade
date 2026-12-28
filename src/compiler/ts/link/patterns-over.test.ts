// Verifies: Rule 3.9, Rule 6.3, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, type BothHalvesOptions } from '../../../testing/both-halves.js';

const LIB =
  '"use typeshade";\nexport const k = 3.;\nexport function h(x: f32): f32 { return x * 5.; }\n' +
  'export namespace N { export const q = 2.; export const { m } = { m: q }; }\n';
const FILES: BothHalvesOptions = {
  fileName: '/a.shade.ts',
  compile: { readDocument: (path) => (path === '/lib.shade.ts' ? LIB : undefined) },
};
const HEAD =
  '"use typeshade";\nimport * as M from "./lib.shade";\nimport { N } from "./lib.shade";\n';

const programs = (decl: string, body: string): string[] => [
  `${HEAD}${decl}\nexport function f(x: f32): f32 { ${body} }\n`,
  `${HEAD}export function f(x: f32): f32 { ${decl} ${body} }\n`,
];

describe('a pattern over a module or an imported namespace (issue #3337, Rule 3.9)', () => {
  it.each<[pattern: string, body: string, value: number]>([
    ['const { q, m } = N;', 'return q * 10. + m;', 22],
    ['const { q: a } = N;', 'return a;', 2],
    ['const { N: { q } } = M;', 'return q;', 2],
    ['const { N: { q }, h: g } = M;', 'return g(q);', 10],
    ['const { a: { k, h }, b } = { a: M, b: 1. };', 'return h(k) + b;', 16],
    ['const [{ k }, b] = [M, vec2(1.)];', 'return k + b.x;', 4],
    ['const { a: { N: { q } }, b } = { a: M, b: 1. };', 'return q + b;', 3],
    ['const {} = M;', 'return x;', 2],
    ['const { a: {}, b } = { a: M, b: 1. };', 'return b;', 1],
  ])('takes %s', (pattern, body, value) => {
    for (const source of programs(pattern, body))
      expect(bothTake(source, FILES).result.eval('f', [2])).toBe(value);
  });

  it('takes a module of a shorthand', () => {
    for (const source of programs('const { M: { k } } = { M };', 'return k;'))
      expect(bothTake(source, FILES).result.eval('f', [2])).toBe(3);
  });

  it('refuses a module that a name of the pattern takes whole', () => {
    for (const source of programs('const [a, b] = [M, 1.];', 'return b;'))
      bothRefuse(
        source,
        'TS8072',
        '"M" is a module namespace, read one name at a time (M.name). It is not a value.',
        FILES,
      );
  });
});
