// Verifies: Rule 3.9, Rule 6.3, Rule 12.7
import { describe, expect, it } from 'bun:test';
import {
  bothHalves,
  bothRefuse,
  bothTake,
  type BothHalvesOptions,
} from '../../../../testing/both-halves.js';

const PLAIN =
  'export const P = { a: [1, 2.5], k: 3, i: { z: 4, l: [5, 6] }, s: "str", fn: () => 1 };\n' +
  'export const H = { L: [7, 8] };\nexport const O = { a: 1.5, b: 2 };\nexport let va = 4;\n';
const FILES: BothHalvesOptions = {
  fileName: '/a.shade.ts',
  compile: { readDocument: (path) => (path === '/p.ts' ? PLAIN : undefined) },
};
const HEAD = '"use typeshade";\nimport { P, H, O } from "./p";\nimport * as M from "./p";\n';

const programs = (decl: string, body: string): string[] => [
  `${HEAD}${decl}\nexport function f(x: f32): f32 { ${body} }\n`,
  `${HEAD}export function f(x: f32): f32 { ${decl} ${body} }\n`,
];

describe('a pattern over an object of a plain file (issue #3337, Rule 3.9)', () => {
  it.each<[pattern: string, hand: string, body: string, value: number]>([
    ['const { k } = P;', 'const k = P.k;', 'return k;', 3],
    ['const { a: [p, q] } = P;', 'const p = P.a[0], q = P.a[1];', 'return p + q;', 3.5],
    ['const { a: [, q] } = P;', 'const q = P.a[1];', 'return q;', 2.5],
    ['const { L: [p] } = H;', 'const p = H.L[0];', 'return p;', 7],
    ['const { i: { l: [, q], z } } = P;', 'const q = P.i.l[1], z = P.i.z;', 'return q + z;', 10],
    ['const [p, q] = P.a;', 'const p = P.a[0], q = P.a[1];', 'return p + q;', 3.5],
    ['const { a: [p], a: [, q] } = P;', 'const p = P.a[0], q = P.a[1];', 'return p + q;', 3.5],
    ['const { i: { z: p }, i: { z: q } } = P;', 'const p = P.i.z, q = p;', 'return p + q;', 8],
    ['const { a: {}, k } = { a: P, k: 3. };', 'const k = 3.;', 'return k;', 3],
    ['const { t: { k }, b } = { t: P, b: 1. };', 'const k = P.k, b = 1.;', 'return k + b;', 4],
    ['const { k } = P!;', 'const k = P.k;', 'return k;', 3],
    ['const { P: { k }, H: { L: [p] } } = M;', 'const k = M.P.k, p = 7.;', 'return k + p;', 10],
  ])('takes %s', (pattern, hand, body, value) => {
    for (const source of [...programs(pattern, body), ...programs(hand, body)])
      expect(bothTake(source, FILES).result.eval('f', [2])).toBe(value);
  });

  it('keeps the whole object where a declared struct has its fields', () => {
    const struct = 'class T { a: f32; b: f32 }\n';
    const [, inFunction] = programs('const { a, b } = O;', 'return a / 2. + b;');
    const { result } = bothTake(inFunction! + struct, FILES);
    expect(result.eval('f', [2])).toBe(2.75);
  });

  it.each([
    [
      'const { nope } = P;',
      'const nope = P.nope;',
      '"P.nope" of "./p.ts" is undefined, which a shader has no value for.',
    ],
    ['const { va } = M;', 'const va = M.va;', undefined],
    ['const { s } = P;', 'const s = P.s;', undefined],
    ['const { fn } = P;', 'const fn = P.fn;', undefined],
  ])('refuses %s once, with the sentence of the read by hand', (pattern, hand, sentence) => {
    const said = (source: string): string[] => bothSay(source);
    const [byHand] = programs(hand, 'return x;').map(said);
    if (sentence !== undefined) expect(byHand).toEqual([`typeshade TS8072: ${sentence}`]);
    for (const source of programs(pattern, 'return x;')) expect(said(source)).toEqual(byHand!);
  });

  it('refuses a list that is too short', () => {
    for (const source of programs('const { L: [a, b, c] } = H;', 'return x;'))
      bothRefuse(
        source,
        'TS8019',
        'An array pattern takes 3 positions, but its source has 2 elements. Omitted positions ' +
          'also count.',
        FILES,
      );
  });
});

function bothSay(source: string): string[] {
  const { compiler, editor } = bothHalves(source, FILES);
  expect(editor).toEqual(compiler);
  expect(compiler).toHaveLength(1);
  return [...compiler];
}
