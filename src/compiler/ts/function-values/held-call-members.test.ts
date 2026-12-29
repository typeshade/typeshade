// Verifies: Rule 8.17, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const DECLARATIONS = `"use typeshade";
interface Pair { k: array<f32, 2>; w: f32; }
let ga: array<f32, 2> = [1., 2.];
let gp: Pair = { k: [1., 2.], w: 3. };
function plus(x: f32): f32 { return x + 1.; }
function five0(x: f32): f32 { return x * 5.; }
function maybe(x: f32): f32 | undefined { return x > 2. ? undefined : x; }
function up(x: f32): array<f32, 2> { return [x, x + 1.]; }
function five(x: f32): array<f32, 2> { const a: array<f32, 2> = [x, 1.]; a[1] = 5.; return a; }
function shared(x: f32): array<f32, 2> { return ga; }
function left(x: f32): Pair { return { k: [x, 2.], w: x }; }
function right(x: f32): Pair { return { k: [2., x], w: x }; }
function whole(x: f32): Pair { return gp; }
function pick(x: f32): (y: f32) => array<f32, 2> { return x > 0. ? up : five; }
`;
const program = (body: string, before = ''): string =>
  `${DECLARATIONS}${before}export function f(x: f32): f32 {\n  ga = [1., 2.]; ${body}\n}\n` +
  '@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(q.x)); }\n';

const MAKER = `class Maker { h: (x: f32) => array<f32, 2> = up; }
function made(o: Maker, x: f32): f32 { const s = o.h(maybe(x) ?? 2.); ga[0] = 9.; return s[0] * 10. + s[1]; }
`;

const secondName = (name: string, call: string): string =>
  `"${name}" would name an object that "${call}" gives back, which may already have a name, and ` +
  `the function writes an object after that. One object under two names is not supported yet ` +
  `(change 0142, stage 2). Read what you need from the call first, or write through the name ` +
  `that holds the object.`;

const LISTS = 'const h = x > 0. ? up : five;';
const PAIRS = 'const h = x > 0. ? left : right;';

describe('a held call whose functions each make a new object (Rule 8.17)', () => {
  it.each([
    [
      'a name and a later write of a module list',
      `${LISTS} const s = h(maybe(x) ?? plus(2.)); ga[0] = 5.; return s[0] * 10. + s[1];`,
    ],
    ['a plain argument', `${LISTS} const s = h(3.); ga[0] = 5.; return s[0] * 10. + s[1];`],
    [
      'a write through the name',
      `${LISTS} const s = h(3.); s[0] = 7.; return s[0] + s[1] + ga[0];`,
    ],
    [
      'the function that a call gives back',
      'const s = pick(x)(3.); ga[0] = 5.; return s[0] * 10. + s[1];',
    ],
    [
      'a list of functions',
      'const t = [up, five]; const s = t[x > 0. ? 0 : 1](maybe(x) ?? plus(2.)); ga[0] = 5.; return s[0] * 10. + s[1];',
    ],
    [
      'a field of the object',
      `${PAIRS} const k = h(maybe(x) ?? plus(2.)).k; gp.k[0] = 5.; k[1] += 3.; return k[0] * 10. + k[1];`,
    ],
    [
      'the list of a for-of',
      `${LISTS} let r = 0.; for (const y of h(maybe(x) ?? plus(2.))) { r = r * 10. + y; ga[0] = r; } return r;`,
    ],
    [
      'the field that a for-of reads',
      `${PAIRS} let r = 0.; for (const y of h(maybe(x) ?? plus(2.)).k) { r = r * 10. + y; gp.k[1] = r; } return r;`,
    ],
  ])('takes %s', (_name, body) => {
    const source = program(body);
    for (const x of [-1, 1, 3])
      takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it('takes the function that a field holds', () => {
    const held = 'const o = new Maker(); if (x > 0.) { o.h = five; } return made(o, x);';
    const source = program(held, MAKER);
    for (const x of [-1, 1, 3])
      takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it.each(['2.', 'maybe(x) ?? 2.'])(
    'refuses a second name after %s, for a write of any list',
    (arg) => {
      const call = `h(${arg}).k`;
      const held = 'const h = x > 0. ? whole : left;';
      const source = program(`${held} const k = ${call}; ga[0] = 5.; return k[0] * 10. + k[1];`);
      bothRefuse(source, 'TS8099', secondName('k', call));
    },
  );

  it.each([
    ['one function gives back a module list', 'const h = x > 0. ? up : shared;', 'h(3.)'],
    [
      'a function that gives one back comes later in the program',
      'let h = x > 0. ? up : five; if (x > 2.) { h = shared; }',
      'h(maybe(x) ?? plus(2.))',
    ],
    [
      'an arm of the argument has statements of its own',
      'const h = x > 0. ? up : shared; const g = x > 1. ? plus : five0;',
      'h(x > 1. ? g(maybe(x) ?? 3.) : 1.)',
    ],
  ])('refuses a second name where %s', (_name, held, call) => {
    const source = program(`${held} const s = ${call}; ga[0] = 5.; return s[0];`);
    const { compiler } = bothRefuse(source, 'TS8099', secondName('s', call));
    expect(compiler).toHaveLength(1);
  });

  const EITHER = 'const h = x > 0. ? up : shared;';

  it.each([
    ['an optional argument', EITHER, 'h(maybe(x) ?? 2.)'],
    ['a field of the result', 'const h = x > 0. ? whole : left;', 'h(maybe(x) ?? 2.).k'],
    ['an arm that calls a function', '', '(x > 0. ? up(maybe(x) ?? 2.) : ga)'],
    ['an arm that calls a held function', EITHER, '(x > 0. ? h(maybe(x) ?? 2.) : ga)'],
  ])('refuses a second name of a value that is computed first: %s', (_name, held, call) => {
    for (const [kind, rest] of [
      ['const', 'ga[0] = 5.; gp.k[0] = 5.; return s[0];'],
      ['let', 's[0] = 5.; return ga[0];'],
    ] as const) {
      const source = program(`${held} ${kind} s = ${call}; ${rest}`);
      const { compiler } = bothRefuse(source, 'TS8099', secondName('s', call));
      expect(compiler).toHaveLength(1);
    }
  });

  it.each([
    ['reads it only', `${EITHER} const s = h(maybe(x) ?? 2.); return s[0] * 10. + s[1];`],
    [
      'reads it in a local function',
      `${EITHER} const s = h(maybe(x) ?? 2.); const g = (y: f32): f32 => s[0] + y; return g(1.);`,
    ],
    [
      'writes an object that each function makes',
      `${LISTS} const s = h(maybe(x) ?? 2.); s[0] += 3.; ga[0] = 5.; return s[0] * 10. + ga[0];`,
    ],
    [
      'writes an object that each arm makes',
      'const s = x > 0. ? up(maybe(x) ?? 2.) : five(1.); s[0] += 3.; ga[0] = 5.; return s[0];',
    ],
  ])('takes a value that is computed first, where the function %s', (_name, body) => {
    const source = program(body);
    for (const x of [-1, 1, 3])
      takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it('refuses a second name in the head of a for', () => {
    const call = 'h(maybe(x) ?? 2.)';
    const loop = `for (let s = ${call}, i = 0; i < 1; i++) { ga[0] = 5.; r += s[0]; }`;
    const source = program(`${EITHER} let r = 0.; ${loop} return r;`);
    bothRefuse(source, 'TS8099', secondName('s', call));
  });

  it.each(['h(maybe(x) ?? 2.)', '(x > 0. ? up(maybe(x) ?? 2.) : ga)'])(
    'refuses fill on %s, whose write would be lost',
    (call) => {
      const source = program(`${EITHER} ${call}.fill(9.); return ga[0];`);
      bothRefuse(
        source,
        'TS8099',
        `"${call}.fill" writes the array it is called on, which here is a value no name holds: ` +
          'call it on an array variable by its name, or on a storage binding.',
      );
    },
  );

  it.each(['const', 'let'])(
    'takes a %s that names the element of a new list in a for-of',
    (kind) => {
      const pairs = 'const h = x > 0. ? lefts : rights; const o = left(1.); let t = 0.;';
      const makers =
        'function lefts(x: f32): array<Pair, 2> { return [left(x), left(2.)]; }\n' +
        'function rights(x: f32): array<Pair, 2> { return [right(3.), right(x)]; }\n';
      for (const argument of ['2.', 'maybe(x) ?? 2.']) {
        const loop = `for (const q of h(${argument})) { ${kind} r = q; o.w += 1.; t += r.w; }`;
        const source = program(`${pairs} ${loop} return t + o.w;`, makers);
        for (const x of [-1, 1, 3])
          takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
      }
    },
  );

  it('takes fill on a list that is computed first and is new', () => {
    const source = program(`${LISTS} h(maybe(x) ?? 2.).fill(9.); return ga[0];`);
    for (const x of [-1, 1, 3])
      takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it.each([
    ['h(maybe(x) ?? 2.)', 'ga[1] = r;'],
    ['h(maybe(x) ?? 2.)', 'change();'],
    ['x > 0. ? up(maybe(x) ?? 2.) : ga', 'ga[1] = r;'],
  ])('refuses a for-of over %s, which may be a list with a name, beside %s', (list, write) => {
    const loop = `for (const y of ${list}) { r += y; ${write} }`;
    bothRefuse(
      program(
        `${EITHER} let r = 0.; ${loop} return r;`,
        'function change(): void { ga[1] = 7.; }\n',
      ),
      'TS8006',
      'for-of reads its array on every trip, so the array has to be a name: bind it first, ' +
        '`const xs = …; for (const x of xs)`.',
    );
  });

  it('refuses a for-of over a list that a function may give back from a name', () => {
    bothRefuse(
      program(
        'const h = x > 0. ? up : shared; let r = 0.; for (const y of h(maybe(x) ?? plus(2.))) { r += y; ga[1] = r; } return r;',
      ),
      'TS8006',
      'for-of reads its array on every trip, so the array has to be a name: bind it first, ' +
        '`const xs = …; for (const x of xs)`.',
    );
  });
});
