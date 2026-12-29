// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const DECLARED = `"use typeshade";
type F = (a: f32) => f32;
type K = 'a' | 'b';
class C { v: f32 = 3.; }
function g(a: f32): f32 { return a * 2.; }
function pick(x: f32): K { return x > 1.5 ? 'b' : 'a'; }
`;
const INPUTS = [0, 0.75, 1.2, 2];

function runsAsTypeScript(source: string): void {
  const { result } = bothTake(source);
  expect(INPUTS.map((x) => result.eval('f', [x]))).toEqual(
    INPUTS.map((x) => typescriptValue(source, 'f', [x])),
  );
}

function runsAtEachLevel(source: string): void {
  for (const x of INPUTS) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
}

const program = (union: string, above: string, below: string, body: string): string =>
  `${DECLARED}function mk(x: f32): ${union} { if (x > 1.) { return ${above}; } return ${below}; }
export function f(x: f32): f32 { const r = mk(x); ${body} }
`;

const UNIONS = [
  ['K | f32', 'pick(x)', 'x'],
  ['K | i32', 'pick(x)', '3'],
  ['K | boolean', 'pick(x)', 'x > .5'],
  ['K | C', 'pick(x)', 'new C()'],
  ['K | f32 | null', 'pick(x)', 'null'],
  ['K | f32 | undefined', 'pick(x)', 'undefined'],
  ['F | f32', 'g', 'x'],
  ['F | K', 'g', 'pick(x)'],
  ['F | C', 'g', 'new C()'],
  ['F | f32 | null', 'g', 'null'],
] as const;

describe('typeof reads a key as a string and a function value as a function', () => {
  for (const [union, above, below] of UNIONS)
    for (const word of ['number', 'string', 'function', 'object', 'boolean'])
      it(`${union} against "${word}"`, () => {
        for (const body of [
          `if (typeof r === '${word}') { return 100.; } return 7.;`,
          `return '${word}' !== typeof r ? 100. : 7.;`,
          `switch (typeof r) { case '${word}': { return 100.; } default: { return 7.; } }`,
        ])
          runsAsTypeScript(program(union, above, below, body));
      });
});

describe('a tested key member is read as its own type', () => {
  for (const body of [
    `if (typeof r === 'string') { return r === 'b' ? 1. : 2.; } return r + 10.;`,
    `return typeof r === 'number' ? r + 10. : r === 'b' ? 1. : 2.;`,
    `return typeof r === 'string' && r === pick(x) ? 1. : 2.;`,
    `return typeof r !== 'string' || r === 'b' ? 1. : 2.;`,
  ])
    it(body, () => {
      runsAtEachLevel(program('K | f32', 'pick(x)', 'x', body));
    });
});

describe('an integer-written literal is the number of a union that has a key', () => {
  const show = (union: string, number: string): string =>
    `${DECLARED}function show(r: ${union}): f32 { if (typeof r === 'string') { return r === 'b' ? 200. : 100.; } return ${number}; }\n`;
  for (const body of [
    'return show(1);',
    'const r: K | f32 = 0; return show(r);',
    'let r: K | f32 = 1.5; r = 1; return show(r);',
    'const r: K | f32 = x > 1. ? pick(x) : 1; return show(r);',
    'const o: K | f32 | undefined = x > 1. ? pick(x) : undefined; return show(o ?? 1);',
    'const o: { r: K | f32 } = { r: 1 }; return show(o.r);',
  ])
    it(body, () => {
      runsAtEachLevel(`${show('K | f32', 'r')}export function f(x: f32): f32 { ${body} }\n`);
    });
  it('is the i32 of K | i32', () => {
    runsAtEachLevel(
      `${show('K | i32', 'f32(r)')}export function f(x: f32): f32 { return show(1); }\n`,
    );
  });
});

describe('a strict comparison of two kinds of value is never equal', () => {
  for (const [union, above, below, body] of [
    ['K | f32', 'pick(x)', 'x', 'return r === 0. ? 1. : 2.;'],
    ['K | f32', 'pick(x)', 'x', 'return r !== 0.75 ? 1. : 2.;'],
    ['K | f32', 'pick(x)', 'x', 'return 0. === r ? 1. : 2.;'],
    ['K | f32', 'pick(x)', 'x', 'const k = pick(x); return r === k ? 1. : 2.;'],
    ['K | f32', 'pick(x)', 'x', 'const s = mk(x * 1.5); return r === s ? 1. : 2.;'],
    ['K | f32', 'pick(x)', 'x', 'return r === mk(x) ? 1. : 2.;'],
    ['boolean | f32', 'true', 'x', 'const s = mk(1.2); return r === s ? 1. : 2.;'],
    ['K | f32 | undefined', 'pick(x)', 'undefined', 'return r === 0. ? 1. : 2.;'],
    ['K | f32 | null', 'pick(x)', 'null', 'return r === mk(0.) ? 1. : 2.;'],
    ['i32 | f32 | undefined', 'x', 'undefined', 'return r === 0. ? 1. : 2.;'],
    ['i32 | f32 | null', 'x', 'null', 'return 0. != r ? 1. : 2.;'],
    ['f32 | C', 'x', 'new C()', 'return r === 1.2 ? 1. : 2.;'],
    ['K | f32 | undefined', 'pick(x)', 'undefined', 'return r !== mk(2.) ? 1. : 2.;'],
  ] as const)
    it(`${union}: ${body}`, () => {
      runsAtEachLevel(program(union, above, below, body));
    });

  it('null and undefined are two values to === and one to ==', () => {
    for (const operator of ['===', '!==', '==', '!='])
      runsAtEachLevel(`${DECLARED}function mk(x: f32): f32 | K | null | undefined {
  if (x > 1.5) { return null; }
  if (x > 1.) { return undefined; }
  return x;
}
export function f(x: f32): f32 {
  const a = mk(x) ${operator} mk(1.2);
  const b = mk(x) ${operator} mk(2.);
  return (a ? 1. : 2.) + (b ? 10. : 20.);
}
`);
  });

  it('the left side keeps its value when the right side changes it', () => {
    const union = 'i32 | f32 | undefined';
    for (const [above, body] of [
      [
        '',
        `let m = x; const h = (): ${union} => { m = 5.; return x; }; return m === h() ? 1. : 2.;`,
      ],
      [
        '',
        `let r = mk(x); const h = (): ${union} => { r = undefined; return .75; }; return r === h() ? 1. : 2.;`,
      ],
      [
        '',
        `let r = mk(x); const h = (): ${union} => { r = 9.; return .75; }; return r !== h() ? 1. : 2.;`,
      ],
      [
        `class S { p: ${union}; clear(): ${union} { this.p = undefined; return 0.; } }`,
        'const s = new S(); s.p = x; return s.p === s.clear() ? 1. : 2.;',
      ],
      [
        `function w(a: array<${union}, 2>): ${union} { a[0] = undefined; return .75; }`,
        `const a: array<${union}, 2> = [mk(x), 1.5]; return a[0] === w(a) ? 1. : 2.;`,
      ],
    ] as const)
      runsAtEachLevel(`${DECLARED}${above}
function mk(x: f32): ${union} { if (x > 1.5) { return undefined; } return x; }
export function f(x: f32): f32 { ${body} }
`);
  });

  it('a union that holds a vector is refused with its case', () => {
    for (const union of ['f32 | vec3', 'f32 | vec3 | undefined'])
      expect(
        bothHalves(
          program(union, 'vec3(x)', 'x', 'const e = r === mk(0.); return 1.;'),
        ).compiler.join(),
      ).toContain('This is the case where "r" is an f32 and "mk(0.)" is a vec3');
  });

  it('each side runs once', () => {
    runsAtEachLevel(`${DECLARED}let n: f32 = 0.;
function mk(x: f32): K | f32 | undefined { n += 1.; if (x > 1.) { return pick(x); } return undefined; }
export function f(x: f32): f32 { const e = mk(x) === mk(2.); return e ? n + 10. : n; }
`);
  });
});

describe('a key case is no number to an operator', () => {
  const said = (keys: string, op: string): string =>
    `A value of ${keys} is one of its members, and "${op}" has nothing to do with one: compare it with === or !==, or switch over it.`;
  const where = 'This is the case where "r" is a "a" | "b".';
  it('in a union the case is named', () => {
    bothRefuse(
      program('K | f32', 'pick(x)', 'x', 'return r + 1.;'),
      'TS8003',
      `${said('"a" | "b"', '+')} ${where}`,
    );
  });
  for (const op of ['+', '-', '~'])
    it(`the unary ${op}`, () => {
      const body = `const n = ${op}r; return 1.;`;
      expect(bothHalves(program('K | i32', 'pick(x)', '3', body)).compiler).toEqual([
        `typeshade TS8003: ${said('"a" | "b"', op)} ${where}`,
      ]);
      const plain = `${DECLARED}export function f(x: f32): f32 { const k = pick(x); const n = ${op}k; return 1.; }\n`;
      const { compiler, editor } = bothHalves(plain);
      expect(compiler).toEqual([`typeshade TS8003: ${said('"a" | "b"', op)}`]);
      expect(editor).toEqual(compiler);
    });
  it('a builtin', () => {
    for (const [union, below, call, name] of [
      ['K | f32', 'x', 'max(r, 1.)', 'max'],
      ['K | i32', '3', 'abs(r)', 'abs'],
      ['K | i32', '3', 'clamp(r, 0, 9)', 'clamp'],
      ['K | f32', 'x', 'f32(r)', 'f32'],
    ] as const) {
      const { compiler, editor } = bothHalves(
        program(union, 'pick(x)', below, `const n = ${call}; return 1.;`),
      );
      expect(compiler).toEqual([
        `typeshade TS8003: ${said('"a" | "b"', name)} This is the case where "r" is a "a" | "b".`,
      ]);
      expect(editor).toContain(compiler[0]!);
    }
  });
});

describe('a union tells its members apart by their literals', () => {
  const TYPES = `${DECLARED}type Z = 'c' | 'd';
type S = 'b';
function one(x: f32): S { return 'b'; }
function first(x: f32): 'a' { return 'a'; }
`;
  it('a u32 and a key are two members', () => {
    for (const union of ['u32 | K | f32', 'K | u32', 'u32 | K | C'])
      for (const test of [
        `typeof r === 'number' ? 1. : 2.`,
        `typeof r === 'string' ? (r === 'b' ? 1. : 2.) : 3.`,
      ])
        runsAsTypeScript(program(union, 'pick(x)', 'u32(1)', `return ${test};`));
  });
  it('a u32 and a key are one union in either order', () => {
    for (const read of ['const r: K | u32 = mk(x);', 'let r: K | u32 = u32(0); r = mk(x);'])
      runsAsTypeScript(`${DECLARED}function mk(x: f32): u32 | K { return x > 1. ? pick(x) : u32(1); }
export function f(x: f32): f32 { ${read} return typeof r === 'string' ? (r === 'b' ? 1. : 2.) : f32(r) + 10.; }
`);
  });
  it('a key and a u32 are no two arms of one type', () => {
    const source = (body: string): string => `${DECLARED}
function number(x: f32): u32 | undefined { return x > 1. ? u32(7) : undefined; }
export function f(x: f32): f32 { ${body} }
`;
    for (const [body, message] of [
      [
        'const r: K | u32 = select(u32(0), pick(x), x > 1.); return 1.;',
        'select arm type mismatch: u32 vs "a" | "b".',
      ],
      [
        'const r = x > 1. ? pick(x) : u32(0); return 1.;',
        'Ternary arm type mismatch: "a" | "b" vs u32.',
      ],
      [
        'const r: K | u32 = number(x) ?? pick(x); return 1.;',
        '"pick(x)" is "a" | "b", a key and not a number, and this place is u32. Compare it with a member, or switch over it.',
      ],
      [
        'const r = array(pick(x), u32(0)); return 1.;',
        'array(...) infers one element type from its elements; element 0 is "a" | "b" and element 1 is u32. Cast the odd one, or write the type out: array<"a" | "b", 2>(...).',
      ],
    ] as const)
      bothRefuse(source(body), 'TS8003', message);
  });
  it('an optional key leaves an optional number a number', () => {
    runsAsTypeScript(`${DECLARED}function key(x: f32): K | undefined { return x > 1. ? pick(x) : undefined; }
function number(x: f32): u32 | undefined { return x > 1. ? u32(7) : undefined; }
export function f(x: f32): f32 { const n = number(x) ?? u32(5); return f32(n) + ((key(x) ?? pick(2.)) === 'b' ? 10. : 20.); }
`);
  });
  it('a generic has one instance for each key type and one for a number', () => {
    const read = `(a === 'b' ? 1. : 2.) + (b === 'd' ? 10. : 20.) + f32(n) * 100.`;
    const types = `${DECLARED}type Q = 'c' | 'd';
function other(x: f32): Q { return x > 1. ? 'd' : 'c'; }
function or<T>(v: T | undefined, d: T): T { return v ?? d; }
class Held<T> { v: T; constructor(v: T) { this.v = v; } }
`;
    for (const body of [
      `const a = or<K>(pick(x), pick(2.)); const b = or<Q>(other(x), other(0.)); const n = or<u32>(u32(x), u32(3));`,
      `const n = or(u32(x), u32(3)); const b = or(other(x), other(0.)); const a = or(pick(x), pick(2.));`,
      `const a = new Held<K>(pick(x)).v; const b = new Held<Q>(other(x)).v; const n = new Held<u32>(u32(x)).v;`,
    ])
      runsAsTypeScript(`${types}export function f(x: f32): f32 { ${body} return ${read}; }\n`);
  });
  it('two keys whose literals hold the escape of the instance name stay two', () => {
    runsAsTypeScript(`"use typeshade";
type J = 'z2dz-' | 'zz';
type L = '-z2dz' | 'zz';
function id<T>(v: T): T { return v; }
export function f(x: f32): f32 {
  const j: J = x > 1. ? 'zz' : 'z2dz-'; const l: L = x > 1. ? 'zz' : '-z2dz';
  return (id<J>(j) === 'zz' ? 1. : 2.) + (id<L>(l) === 'zz' ? 10. : 20.);
}
`);
  });
  it('two key types are one key of all their literals', () => {
    runsAsTypeScript(`${TYPES}function show(r: K | Z): f32 { return r === 'b' ? 1. : r === 'd' ? 2. : 3.; }
export function f(x: f32): f32 { const r: K | Z = pick(x); return show(r) + show('d') * 10.; }
`);
    for (const union of ['K | Z | f32', 'K | Z | boolean'])
      runsAsTypeScript(`${TYPES}function mk(x: f32): ${union} { return pick(x); }
function show(r: K | Z): f32 { switch (r) { case 'a': { return 1.; } case 'b': { return 2.; } case 'c': { return 3.; } case 'd': { return 4.; } } return 5.; }
export function f(x: f32): f32 { const r = mk(x); return typeof r === 'string' ? show(r) + show('c') * 10. : 9.; }
`);
  });
  it('a key whose ids agree enters a larger key type', () => {
    runsAsTypeScript(`${TYPES}function show(r: K | f32): f32 { return typeof r === 'string' ? (r === 'a' ? 1. : 2.) : r; }
export function f(x: f32): f32 { const k: K = first(x); return show(first(x)) + (k === 'a' ? 10. : 20.); }
`);
  });
  it('so does a list of such keys', () => {
    runsAsTypeScript(`${TYPES}type W = 'a' | 'b' | 'c';
function show(r: array<W, 2> | f32): f32 { if (typeof r === 'number') { return r; } return r[1] === 'b' ? 11. : 12.; }
export function f(x: f32): f32 { const a: array<K, 2> = [pick(x), pick(x)]; return show(a); }
`);
  });
  it('a key whose ids differ is refused', () => {
    for (const union of ['K | f32', 'K | boolean', 'K | C'])
      bothRefuse(
        `${TYPES}export function f(x: f32): f32 { const r: ${union} = one(x); return 1.; }\n`,
        'TS8099',
        'A value of type "b" as "a" | "b" is not supported yet: write the same string literals in both types.',
      );
  });
});

describe('a read of an untested member names its typeof test', () => {
  for (const [union, above, body, said] of [
    [
      'K | f32',
      'pick(x)',
      'const k: K = r; return k === "a" ? 1. : 2.;',
      `"r" is ""a" | "b" | f32" here, and "k" is declared a "a" | "b". Test it first, "if (typeof r === "string")".`,
    ],
    [
      'F | f32',
      'g',
      'const h: F = r; return h(x);',
      `"r" is "(p1: f32) => f32 | f32" here, and "h" is declared a (p1: f32) => f32. Test it first, "if (typeof r === "function")".`,
    ],
  ] as const)
    it(union, () => {
      const { compiler, editor } = bothHalves(program(union, above, 'x', body));
      expect(compiler).toEqual([`typeshade TS8003: ${said}`]);
      expect(editor).toContain(`typeshade TS8003: ${said}`);
    });
});
