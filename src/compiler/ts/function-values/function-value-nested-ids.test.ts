// Verifies: Rule 8.17, Rule 8.18, Rule 7.10, Rule 12.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type S3 = 'a' | 'b' | 'c';
type S2 = 'a' | 'b';
type AC = 'a' | 'c';
type W = (x: S3) => f32;
function p(x: S3): f32 { return x === 'c' ? 3. : x === 'b' ? 2. : 1.; }
function q(x: S3): f32 { return x === 'c' ? 6. : x === 'b' ? 5. : 4.; }
function gu(): W { return p; }
function gv(): W { return q; }
`;

const program = (set: string, declarations: string, body: string): string =>
  `${HEAD}type Y = (x: ${set}) => f32;\nfunction z(x: ${set}): f32 { return 9.; }\n` +
  `${declarations}\nexport function t(k: f32): f32 { ${body} }`;

function runs(source: string): void {
  for (const k of [0.5, 3]) {
    takesAsTypeScript(source, 't', [k], typescriptValue(source, 't', [k]));
  }
}

const SETS: [string, string][] = [
  ['S2', 'b'],
  ['AC', 'c'],
];

const PLACES: [string, string, (value: string, use: (held: string) => string) => string][] = [
  ['a const', '', (value, use) => `const v: M = ${value}; ${use('v')}`],
  ['a return', 'function pf(): M { return VALUE; }', (_, use) => use('pf()')],
  [
    'an element',
    '',
    (value, use) => `const l: array<M, 2> = [${value}, g2]; ${use('l[k > 1. ? 1 : 0]')}`,
  ],
  ['a choice', '', (value, use) => `const v: M = k > 1. ? ${value} : g2; ${use('v')}`],
  ['a held value', '', (value, use) => `const h = ${value}; const v: M = h; ${use('v')}`],
  [
    'an argument',
    'function u(g: M, k: f32): f32 { USE }',
    (value) => `const h = k > 1. ? ${value} : g2; return u(h, k) + u(${value}, k);`,
  ],
];

describe.each(SETS)(
  'a function whose result is a function type over other literals: %s',
  (set, m) => {
    const RESULTS: [string, string, string, string, (held: string) => string][] = [
      [
        'fewer parameters',
        'W',
        '(n: f32) => Y',
        'n',
        (v) => `const f = ${v}(k); return f('${m}');`,
      ],
      [
        'an optional result',
        'W | undefined',
        '() => Y | undefined',
        '',
        (v) => `const f: Y = ${v}() ?? z; return f('${m}');`,
      ],
      [
        'a null result',
        'W | null',
        '() => Y | null',
        '',
        (v) => `const f: Y = ${v}() ?? z; return f('${m}');`,
      ],
      [
        'both, with fewer parameters',
        'W | undefined',
        '(n: f32) => Y | undefined',
        'n',
        (v) => `const f: Y = ${v}(k) ?? z; return f('${m}');`,
      ],
    ];

    for (const [form, gives, wanted, , use] of RESULTS) {
      it.each(PLACES)(`${form}, in %s`, (_, declared, body) => {
        const made =
          `type M = ${wanted};\nfunction g1(): ${gives} { return p; }\n` +
          `function g2(): ${gives} { return q; }\n` +
          declared.replace('VALUE', 'g1').replace('USE', use('g'));
        runs(program(set, made, body('g1', use)));
      });
    }

    it('an arrow function that writes the other result type', () => {
      runs(program(set, '', `const v: () => Y = (): W => p; return v()('${m}');`));
      runs(
        program(
          set,
          '',
          `const v: () => Y | undefined = (): W | undefined => p; const f: Y = v() ?? z; return f('${m}');`,
        ),
      );
    });

    it('a constant of the file', () => {
      const made =
        `type X = (x: f32) => Y;\nfunction a(x: f32): W { return x > 1. ? p : q; }\n` +
        'const TOP: X = a;';
      runs(program(set, made, `const w = TOP(k); return w('${m}');`));
      runs(program(set, made, `return TOP(k)('${m}');`));
      runs(program(set, made, `const h: X = TOP; return h(k)('${m}');`));
      runs(
        program(
          set,
          `function a(x: f32): W | undefined { return x > 1. ? p : undefined; }\n` +
            'const TOP: (x: f32) => Y | undefined = a;',
          `const f: Y = TOP(k) ?? z; return f('${m}');`,
        ),
      );
      runs(
        program(
          set,
          `function a(x: S3): W { return x === '${m}' ? p : q; }\nconst TOP: (x: ${set}) => Y = a;`,
          `return TOP('${m}')('${m}');`,
        ),
      );
    });

    it('a value handed to a type argument that is written', () => {
      const made = `type O = Y | undefined;\nfunction id<Q>(v: Q): Q { return v; }`;
      runs(program(set, made, `const g = id<O>(p); const G: Y = g ?? z; return G('${m}');`));
      runs(
        program(
          set,
          `${made}\nfunction mk(k: f32): W | undefined { return k > 1. ? p : undefined; }`,
          `const g = id<O>(mk(k)); const G: Y = g ?? z; return G('${m}');`,
        ),
      );
    });

    it('a held function where the type adds an optional parameter', () => {
      const made = `type O = (x: ${set}, n?: f32) => f32;\nfunction u(o: O): f32 { return o('${m}', 2.); }`;
      runs(
        program(
          set,
          made,
          `const h = k > 1. ? p : q; const o: O = h; return o('${m}') + o('${m}', 2.) + u(h);`,
        ),
      );
    });

    it('a null that moves into a type with both absent values', () => {
      const made = `function mk(k: f32): W | null { return k > 1. ? p : null; }`;
      const body =
        'const h = mk(k); const v: Y | null | undefined = h; ' +
        `const f: Y = v ?? z; return (v === null ? 10. : v === undefined ? 20. : 30.) + f('${m}');`;
      runs(program(set, made, body));
    });

    const FROM_BOTH = {
      'a const': 'const a: O = mn(); const b: O = mu();',
      'an argument': 'const a = same(mn()); const b = same(mu());',
      'a type argument': 'const a = id<O>(mn()); const b = id<O>(mu());',
      'a function result':
        'const s: () => O = mn; const r: () => O = mu; const a = s(); const b = r();',
    };
    it.each(Object.entries(FROM_BOTH))(
      'a null and an undefined that move into one type stay apart: %s',
      (_, moved) => {
        const made =
          'type O = Y | null | undefined;\n' +
          'function mn(): W | null { return null; }\n' +
          'function mu(): W | undefined { return undefined; }\n' +
          'function same(o: O): O { return o; }\nfunction id<T>(v: T): T { return v; }';
        const use = 'return (a === null ? 1. : 2.) + (b === null ? 10. : 20.);';
        const other = moved.replaceAll('mn', 'm0').replaceAll('mu', 'mn').replaceAll('m0', 'mu');
        runs(program(set, made, `${moved} ${use}`));
        runs(program(set, made, `${other} ${use}`));
      },
    );
  },
);

it('a held function of a wider set takes the parameter of a type that lifts the result', () => {
  const body =
    'const h = k > 1. ? p : q; const v: (x: S2) => f32 | undefined = h; ' +
    "const b: S2 = k > 2. ? 'b' : 'a'; return v(b) ?? 7.;";
  runs(program('S2', '', body));
});

describe('a refusal', () => {
  it('names the literals where an arrow function would not help', () => {
    const type = `type O = (x: S2, n?: f32) => f32 | undefined;`;
    const halves = bothHalves(
      program('S2', type, "const h = k > 1. ? p : q; const o: O = h; return o('b') ?? 7.;"),
    );
    const said =
      'typeshade TS8099: A value of type (p1: "a" | "b" | "c") => f32 as (p1: "a" | "b", ' +
      'p2?: f32) => f32 | undefined is not supported yet: write the same string ' +
      'literals in both types.';
    expect(halves.compiler).toEqual([said]);
    expect(halves.editor).toEqual([said]);
  });

  it('of a constant of the file is the only one where its result is called with a string', () => {
    bothRefuse(
      program('AC', 'const TOP: (x: f32) => (y: AC) => f32 = p;', "return TOP(k)('c');"),
      'TS8003',
      'Type mismatch: cannot let/const TOP (p1: f32) => (p1: "a" | "c") => f32 and ' +
        '(p1: "a" | "b" | "c") => f32. Types must match.',
    );
  });
});
