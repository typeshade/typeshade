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
const unprovenOf = (name: string, shown: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of the elements of ` +
  `"${name}" agree, so "${shown}" does not say which value it compares. Write u32(…) or ` +
  `i32(…) around the elements of "${name}" to choose their value.`;
const elementsOf = (name: string, shown: string): string =>
  `An element of "${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so ` +
  `"${shown}" does not say which value it compares. Write u32(…) or i32(…) around the ` +
  `elements of "${name}" to choose their value.`;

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
        'does not say which value it means. Write "const k = u32(3000000000 | 0)" for the u32 ' +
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

describe('a search reads the elements that a store wrote, as "===" does', () => {
  const OUTSIDE_I32 =
    'The value has to fit: 3000000000 is outside i32, which holds -2147483648 to 2147483647 ' +
    '(§13). Write the i32 with the same bits, -1294967296.';
  const storeOf = (name: string): string =>
    '"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the ' +
    `"u32" written for the elements of "${name}" does not say which value it means. Write ` +
    '"u32(3000000000 | 0)" for the u32 value.';
  const stores: [string, string][] = [
    ['fill', 'xs.fill(3000000000 | 0);'],
    ['an element store', 'xs[0] = 3000000000 | 0;'],
    ['a store in a loop', 'for (let i = 0; i < 2; i++) { xs[i] = 3000000000 | 0; }'],
  ];
  const elements: [string, string, string][] = [
    ['u32', 'const xs = [u32(0), u32(0)];', 'u32(3000000000)'],
    ['i32', 'const xs = [i32(0), i32(0)];', 'i32(-1294967296)'],
  ];
  for (const [store, written] of stores) {
    for (const [kind, declared, sought] of elements) {
      it(`refuses "xs.includes" after ${store} over ${kind} elements`, () => {
        const storeRefused = kind === 'i32' && store !== 'fill' ? [OUTSIDE_I32] : [];
        bothRefuse(
          program(`${declared} ${written}`, `xs.includes(${sought})`),
          'TS8003',
          kind === 'i32' ? [...storeRefused, unprovenOf('xs', 'xs.includes')] : storeOf('xs'),
        );
      });
    }
  }

  it('refuses "xs.indexOf" and "xs.lastIndexOf" after a store', () => {
    for (const method of ['indexOf', 'lastIndexOf']) {
      bothRefuse(
        program(
          'const xs = [u32(0), u32(0)]; xs.fill(3000000000 | 0);',
          `i32(xs.${method}(u32(3000000000))) >= 0`,
        ),
        'TS8003',
        storeOf('xs'),
      );
    }
  });

  it('refuses the search through an alias of the stored array', () => {
    bothRefuse(
      program(
        'const xs = [u32(0), u32(0)]; xs[1] = 3000000000 | 0; const ys = xs;',
        'ys.includes(u32(3000000000))',
      ),
      'TS8003',
      storeOf('xs'),
    );
  });

  it("takes a store with the written remedy, and the oracle gives TypeScript's value", () => {
    const u32 = (x: number): number => x >>> 0;
    const i32 = (x: number): number => x | 0;
    const filled = <T>(n: number, v: T): T[] => new Array<T>(n).fill(v);
    const stored = <T>(xs: T[], i: number, v: T): T[] => ((xs[i] = v), xs);
    const cases: [string, string, boolean][] = [
      [
        'const xs = [u32(0), u32(0)]; xs.fill(u32(3000000000 | 0));',
        'xs.includes(u32(3000000000))',
        filled(2, u32(3000000000 | 0)).includes(u32(3000000000)),
      ],
      [
        'const xs = [i32(0), i32(0)]; xs[0] = i32(3000000000 | 0);',
        'xs.includes(i32(-1294967296))',
        stored([i32(0), i32(0)], 0, i32(3000000000 | 0)).includes(i32(-1294967296)),
      ],
      [
        'const xs = [u32(0), u32(0)]; for (let i = 0; i < 2; i++) { xs[i] = u32(3000000000 | 0); }',
        'xs.indexOf(u32(3000000000)) === 0',
        filled(2, u32(3000000000 | 0)).indexOf(u32(3000000000)) === 0,
      ],
      [
        'const xs = [i32(0), i32(0)]; xs.fill(i32(3000000000 | 0));',
        'xs.includes(i32(-1294967296))',
        filled(2, i32(3000000000 | 0)).includes(i32(-1294967296)),
      ],
      [
        'const xs = [u32(0), u32(0)]; xs[1] = u32(3000000000 | 0);',
        'xs.indexOf(u32(3000000000)) === 1',
        stored([u32(0), u32(0)], 1, u32(3000000000 | 0)).indexOf(u32(3000000000)) === 1,
      ],
      [
        'const xs = [i32(0), i32(0)]; for (let i = 0; i < 2; i++) { xs[i] = i32(3000000000 | 0); }',
        'xs.lastIndexOf(i32(-1294967296)) === 1',
        filled(2, i32(3000000000 | 0)).lastIndexOf(i32(-1294967296)) === 1,
      ],
      [
        'const xs = [u32(0), u32(0)]; xs.fill(u32(7));',
        'xs.includes(u32(7))',
        filled(2, u32(7)).includes(u32(7)),
      ],
      [
        'const xs = [i32(0), i32(0)]; xs[1] = 5;',
        'xs.lastIndexOf(i32(5)) === 1',
        stored([i32(0), i32(0)], 1, i32(5)).lastIndexOf(i32(5)) === 1,
      ],
    ];
    for (const [declarations, test, typescript] of cases) {
      const { result } = bothTake(program(declarations, test));
      expect(result.wgsl).toContain('array_');
      expect(result.eval('t', [])).toBe(typescript ? 1 : 0);
    }
  });
});
