// Verifies: Rule 5.1
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const program = (declarations: string, test: string): string => `"use typeshade"
export function t(): f32 {
  ${declarations}
  return ${test} ? 1. : 0.;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const WRAPPED = 'const xs = [3000000000 | 0, 3000000001 | 0];';
const elementsOf = (name: string, shown: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of the elements of ` +
  `"${name}" agree, so "${shown}" does not say which value it compares. Write u32(…) or ` +
  `i32(…) around the elements of "${name}" to choose their value.`;

describe('a search of an array compares its elements and its argument as "===" does', () => {
  it.each(['includes', 'indexOf', 'lastIndexOf'])(
    'refuses "xs.%s" over elements whose u32 bits and TypeScript value differ',
    (method) => {
      const test =
        method === 'includes'
          ? `xs.${method}(u32(3000000000))`
          : `i32(xs.${method}(u32(3000000000))) >= 0`;
      bothRefuse(program(WRAPPED, test), 'TS8003', elementsOf('xs', `xs.${method}`));
    },
  );

  it('refuses the search when both sides carry the same two readings, as "===" does', () => {
    bothRefuse(
      program(WRAPPED, 'xs.includes(3000000000 | 0)'),
      'TS8003',
      elementsOf('xs', 'xs.includes'),
    );
  });

  it('follows the elements through an alias', () => {
    bothRefuse(
      program(`${WRAPPED} const ys = xs;`, 'ys.includes(u32(3000000000))'),
      'TS8003',
      elementsOf('ys', 'ys.includes'),
    );
  });

  it('refuses an argument whose u32 bits and TypeScript value differ', () => {
    bothRefuse(
      program('const xs = [u32(3000000000), u32(1)];', 'xs.includes(3000000000 | 0)'),
      'TS8003',
      '"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the ' +
        '"xs.includes" does not say which value it means. Write "u32(3000000000 | 0)" for the ' +
        'u32 value.',
    );
    bothRefuse(
      program('const xs = [u32(7), u32(1)]; const k = 3000000000 | 0;', 'xs.includes(k)'),
      'TS8003',
      '"k" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "xs.includes" ' +
        'does not say which value it means. Write "const k: u32 = 3000000000 | 0" for the u32 ' +
        'value.',
    );
  });

  it("takes the written remedy, and the oracle gives TypeScript's value", () => {
    const u32 = (x: number): number => x >>> 0;
    const i32 = (x: number): number => x | 0;
    const cases: [string, string, boolean][] = [
      [
        'const xs = [u32(3000000000 | 0), u32(3000000001 | 0)];',
        'xs.includes(u32(3000000000))',
        [u32(3000000000 | 0), u32(3000000001 | 0)].includes(u32(3000000000)),
      ],
      [
        'const xs = [i32(3000000000 | 0), i32(3000000001 | 0)];',
        'xs.includes(i32(-1294967296))',
        [i32(3000000000 | 0), i32(3000000001 | 0)].includes(i32(-1294967296)),
      ],
      [
        'const xs = [i32(3000000000 | 0), i32(3000000001 | 0)];',
        'xs.indexOf(i32(-1294967295)) === 1',
        [i32(3000000000 | 0), i32(3000000001 | 0)].indexOf(i32(-1294967295)) === 1,
      ],
      [
        'const xs = [u32(3000000000), u32(1)];',
        'xs.includes(u32(3000000000 | 0))',
        [u32(3000000000), u32(1)].includes(u32(3000000000 | 0)),
      ],
      ['const xs = [u32(5), u32(1)];', 'xs.lastIndexOf(u32(1)) >= 0', true],
      ['const xs = [i32(7), i32(1)];', 'xs.includes(7)', true],
      [
        'const xs = [i32(-1294967296), i32(6)];',
        'xs.includes(3000000000 | 0)',
        [i32(-1294967296), i32(6)].includes(3000000000 | 0),
      ],
    ];
    for (const [declarations, test, typescript] of cases) {
      const { result } = bothTake(program(declarations, test));
      expect(result.wgsl).toContain('array_');
      expect(result.eval('t', [])).toBe(typescript ? 1 : 0);
    }
  });
});
