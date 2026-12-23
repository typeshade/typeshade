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

const HOLDS_LIST =
  'const whole = (): array<f32, 2> => ga; const poke = (): i32 => { ga[1] = 9.; return 0; }; ' +
  'const at = (): i32 => 1; const made = (): array<f32, 2> => { return [3., 4.]; }; ' +
  'const maybe = (): f32 | undefined => 7.; const held = new Held(); ' +
  'const opt = (): array<f32, 2> | undefined => [3., 4.]; ' +
  'const named = (): array<f32, 2> | undefined => ga; ' +
  'const none = (): array<f32, 2> | undefined => { if (n > 9.) { return [5., 6.]; } return undefined; }; ';

const listProgram = (body: string): string =>
  `"use typeshade"\n${COUNTING}\nlet gz: array<f32, 2> = [1., 2.];\nclass Held { k: f32 = 0.; get now(): array<f32, 2> { return ga; } }\nclass Two { a: array<f32, 2> = [3., 4.]; b: array<f32, 2> = [5., 6.]; dup(): array<f32, 2> { return this.a.slice(); } get flipped(): array<f32, 2> { return [this.a[1], this.a[0]]; } own(c: bool): array<f32, 2> { if (c) { return this.a; } return this.a.slice(); } }\nclass Far { a: vec2 = vec2(1., 2.); }\n@fragment export function fs(): vec4 { ` +
  `${HOLDS_LIST}${body} return vec4(ga[0], ga[1], gz[1], n); }\n`;

const changed = (place: string): string =>
  `This list assignment may change its list while it stores the elements, and "${place}" runs a ` +
  'call. TypeScript reads each element of the list just before it stores it, which is not ' +
  'supported yet with such a call. Write one assignment for each place instead, in their order, ' +
  'and read the element of the list in it.';

const givenBack = (list: string, copied = list): string =>
  `"${list}" may give back an array that already has a name, and this list assignment writes ` +
  'elements of such an array. TypeScript reads each element of the list just before it stores ' +
  'it, which is not supported yet for a list that a call gives back. Copy the list first: ' +
  `${copied}.slice().`;

const CHOSEN =
  'This list assignment writes elements of "ga", which it may also take as its list. TypeScript ' +
  'reads each element of the list just before it stores it, which is not supported yet for this ' +
  'choice of lists. Write the choice as an if, with one list assignment in each branch.';

const LOST_LISTS: readonly (readonly [string, string])[] = [
  ['[gz[poke()], n] = ga', changed('gz[poke()]')],
  ['[n, gz[poke()]] = ga', changed('gz[poke()]')],
  ['[ga[at()], ga[0]] = ga', changed('ga[at()]')],
  ['[ga[1], ga[0]] = whole()', givenBack('whole()')],
  ['[ga[1], ga[0]] = n < 1. ? ga : whole()', givenBack('whole()')],
  ['[ga[1], ga[0]] = named() ?? ga', givenBack('named()', '(named() ?? ga)')],
  ['[ga[1], ga[0]] = held.now', givenBack('held.now')],
  ['[ga[1], ga[0]] = new Two().own(n < 1.)', givenBack('new Two().own(n < 1.)')],
];

const EDITED: readonly (readonly [string, readonly [number, number, number, number]])[] = [
  ['gz[poke()] = ga[0]; n = ga[1];', [1, 9, 2, 9]],
  ['ga[at()] = ga[0]; ga[0] = ga[1];', [1, 1, 2, 0]],
  ['[ga[1], ga[0]] = (named() ?? ga).slice();', [2, 1, 2, 0]],
  ['[ga[1], ga[0]] = opt() ?? ga;', [4, 3, 2, 0]],
  ['[ga[1], ga[0]] = none() ?? ga;', [1, 1, 2, 0]],
  ['const r = new Two(); [r.a[at()], r.a[0]] = r.b; ga[0] = r.a[0]; ga[1] = r.a[1];', [6, 5, 2, 0]],
  ['[ga[1], ga[0]] = whole().slice();', [2, 1, 2, 0]],
  ['const r = new Two(); [ga[1], ga[0]] = r.dup();', [4, 3, 2, 0]],
  [
    'const r = new Two(); [r.a[1], r.a[0]] = r.dup(); ga[0] = r.a[0]; ga[1] = r.a[1];',
    [4, 3, 2, 0],
  ],
  [
    'const r = new Two(); [r.a[1], r.a[0]] = r.flipped; ga[0] = r.a[0]; ga[1] = r.a[1];',
    [3, 4, 2, 0],
  ],
  ['[ga[1], ga[0]] = ga.slice();', [2, 1, 2, 0]],
  ['const h = () => [ga[1], ga[0]] = n < 1. ? ga.slice() : gz; h();', [2, 1, 2, 0]],
  ['[gz[poke()], n] = ga.slice();', [1, 9, 2, 2]],
  [
    'let c = 0.; const inc = (): f32 => { c += 1.; return c; }; const u = inc; u(); ' +
      '[gz[poke()], n] = (n < 1. ? ga : gz).slice();',
    [1, 9, 2, 2],
  ],
  [
    'if (n < 1.) { [ga[1], ga[0]] = ga; } else { [ga[1], ga[0]] = [maybe() ?? 1., 2.]; }',
    [1, 1, 2, 0],
  ],
  ['[gz[at()], n] = ga;', [1, 2, 1, 2]],
  ['[gz[1], n] = made();', [1, 2, 3, 4]],
  ['[gz[i32(maybe() ?? 1.) - 6], n] = ga;', [1, 2, 1, 2]],
  ['[gz[poke()], n] = [5., 6.];', [1, 9, 2, 6]],
];

const POKE_IS_LOST: ReadonlySet<string> = new Set([
  '[gz[at()], n] = ga;',
  '[gz[1], n] = made();',
  '[gz[i32(maybe() ?? 1.) - 6], n] = ga;',
]);

describe('a list assignment whose list changes while it is stored (Rule 7.9, OD-13, #2781)', () => {
  for (const [assignment, sentence] of LOST_LISTS)
    for (const body of assignment.includes('??')
      ? [`${assignment};`]
      : [`${assignment};`, `const h = () => ${assignment}; h();`])
      it(`is refused: \`${body}\``, () => {
        bothRefuse(listProgram(body), 'TS8099', sentence);
      });

  it('is refused for a place whose moved call writes the list', () => {
    const late = 'const late = (): f32 | undefined => { ga[1] = 9.; return 1.; }; ';
    const place = 'gz[i32(late() ?? 0.)]';
    bothRefuse(listProgram(`${late}[${place}, n] = ga;`), 'TS8099', changed(place));
  });

  it('is refused for a choice that holds a moved call', () => {
    bothRefuse(
      listProgram('[ga[1], ga[0]] = n < 1. ? ga : [maybe() ?? 1., 2.];'),
      'TS8099',
      CHOSEN,
    );
  });

  for (const [body, want] of EDITED)
    it(`is taken with the edit of the sentence, or where nothing changes the list: \`${body}\``, () => {
      const { module, diagnostics } = bothTake(listProgram(body), {
        allowedWarnings: ['ga is written in poke, and no write of it reaches fs'],
      }).result;
      expect(diagnostics.map((d) => d.code)).toEqual(POKE_IS_LOST.has(body) ? ['TS8082'] : []);
      for (const make of [compileModule, compileModuleJs])
        expect(make(module).fns.fs!(), make.name).toEqual([...want]);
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
