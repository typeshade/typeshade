// Verifies: Rule 7.9, Rule 12.7 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const fragment = (declarations: string, body: string, result: string): string =>
  `"use typeshade"\n${declarations}\n@fragment export function fs(): vec4 { ${body} return vec4(${result}, 0., 0., 1.); }\n`;

const READONLY_CLASS = 'class S { a: f32; readonly r: f32; }';

const refusal = (target: string): string =>
  `Cannot assign to "${target}" — "r" is readonly, so only the constructor of "S" may assign it.`;

describe('a list assignment that writes a readonly field', () => {
  it('is refused as the plain assignment is, in both halves', () => {
    const body = 'let s: S = { a: 1., r: 2. }; s.r = 2.;';
    bothRefuse(fragment(READONLY_CLASS, body, 's.a'), 'TS8005', refusal('s.r'));
  });

  it('is refused with the same code and sentence', () => {
    const body = 'let s: S = { a: 1., r: 2. }; [s.r] = [5.];';
    bothRefuse(fragment(READONLY_CLASS, body, 's.a'), 'TS8005', refusal('s.r'));
  });

  it('is refused at the second place of the list', () => {
    const body = 'let s: S = { a: 1., r: 2. }; [s.a, s.r] = [5., 6.];';
    bothRefuse(fragment(READONLY_CLASS, body, 's.a'), 'TS8005', refusal('s.r'));
  });

  it('refuses a function that writes a readonly field of its parameter through a list', () => {
    const declarations = `${READONLY_CLASS}
function put(s: S): void { [s.r] = [2.]; }`;
    const body = 'let s: S = { a: 1., r: 2. }; put(s);';
    bothRefuse(fragment(declarations, body, 's.r'), 'TS8005', refusal('s.r'));
  });
});

describe('a list assignment that writes no readonly field', () => {
  it('writes a field and keeps its emit', () => {
    const body = 'let s: S = { a: 1., r: 2. }; [s.a] = [5.];';
    const { wgsl } = bothTake(fragment(READONLY_CLASS, body, 's.a + s.r')).result;
    expect(wgsl).toContain('vec4<f32>(7.0, 0.0, 0.0, 1.0)');
  });

  it('swaps two names', () => {
    const body = 'let a = 1.; let b = 2.; [a, b] = [b, a];';
    const { wgsl } = bothTake(fragment('', body, 'a')).result;
    expect(wgsl).toContain('a = _list_0;\n  b = _list_1;');
  });

  it('lets the constructor write its own readonly field', () => {
    const declarations = 'class S { readonly r: f32; constructor(x: f32) { [this.r] = [x]; } }';
    const body = 'let s = new S(3.);';
    bothTake(fragment(declarations, body, 's.r'));
  });
});

const COUNTING = `let ga: array<f32, 2> = [1., 2.];
let n: f32 = 0.;
function count(): f32 { n += 1.; return n; }
function pair(): array<f32, 2> { n += 1.; return [n, n + 1.]; }
function each(f: (x: f32) => void): void { f(1.); f(2.); }`;

const BARE_BODIES: readonly (readonly [string, string, readonly [number, number, number]])[] = [
  ['a call in the list', 'const h = () => [ga[0], ga[1]] = [count(), 5.]; h();', [1, 5, 1]],
  [
    'a list in parentheses',
    'const h = () => ([ga[0], ga[1]] = [count(), 5.]); h(); h();',
    [2, 5, 2],
  ],
  ['a call that gives the list', 'const h = () => [ga[0], ga[1]] = pair(); h();', [1, 2, 1]],
  ['a swap of two elements', 'const h = () => [ga[0], ga[1]] = [ga[1], ga[0]]; h();', [2, 1, 0]],
  ['a call in a place', 'const h = () => [n, ga[i32(count()) - 6]] = [5., 9.]; h();', [9, 2, 6]],
  ['a callback', 'each((x) => [ga[0], ga[1]] = [count() + x, x]);', [4, 2, 2]],
  [
    'a local named _list',
    'let _list = 5.; const h = () => [ga[0], ga[1]] = [count(), _list]; h();',
    [1, 5, 1],
  ],
];

describe('a list assignment that is the body of an arrow function (Rule 7.9, #2747)', () => {
  for (const [name, body, [first, second, runs]] of BARE_BODIES)
    it(`runs its right-hand side once: ${name}`, () => {
      const source = `"use typeshade"\n${COUNTING}\n@fragment export function fs(): vec4 { ${body} return vec4(ga[0], ga[1], n, 1.); }\n`;
      const { module } = bothTake(source).result;
      for (const make of [compileModule, compileModuleJs])
        expect(make(module).fns.fs!(), make.name).toEqual([first, second, runs, 1]);
    });
});

const LIVE_LISTS: readonly (readonly [string, string, readonly [number, number]])[] = [
  ['the array itself', '[ga[1], ga[0]] = ga', [1, 1]],
  ['the array or a new list', '[ga[1], ga[0]] = n < 1. ? ga : [8., 9.]', [1, 1]],
  ['a choice between two named arrays', '[ga[1], ga[0]] = n < 1. ? ga : gb', [1, 1]],
  ['the array or the result of a call', '[ga[1], ga[0]] = n > 5. ? pair() : ga', [1, 1]],
  [
    'a call in a branch that is not taken',
    '[ga[1], ga[0]] = n > 5. ? (count() > 0. ? ga : gb) : ga',
    [1, 1],
  ],
  [
    'an index of a branch that is not taken',
    '[ga[1], ga[0]] = n > 5. ? rows[i32(count())].a : ga',
    [1, 1],
  ],
  ['an array in an array', '[rows[i].a[1], rows[i].a[0]] = rows[i].a', [1, 1]],
];

describe('a list assignment from an array that its own places write (Rule 7.9, #2747)', () => {
  for (const [name, assignment, want] of LIVE_LISTS)
    for (const body of [
      `${assignment};`,
      `const h = () => ${assignment}; h();`,
      `for (${assignment}; ga[0] > 99.; i++) {}`,
    ])
      it(`reads each element when it stores it: ${name}, in \`${body}\``, () => {
        const source =
          `"use typeshade"\n${COUNTING}\nlet gb: array<f32, 2> = [8., 9.];\nclass Row { a: array<f32, 2>; }\n` +
          `@fragment export function fs(): vec4 { let i = 1; let rows: array<Row, 2> = [{ a: [5., 6.] }, { a: [1., 2.] }]; ` +
          `${body} return vec4(ga[0], ga[1], rows[1].a[0], rows[1].a[1] + n); }\n`;
        const { module } = bothTake(source).result;
        const all = name === 'an array in an array' ? [1, 2, ...want] : [...want, 1, 2];
        for (const make of [compileModule, compileModuleJs])
          expect(make(module).fns.fs!(), make.name).toEqual(all);
      });
});
