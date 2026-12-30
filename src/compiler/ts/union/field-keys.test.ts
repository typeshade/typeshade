import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const DECLARED = `"use typeshade";
type AB = 'a' | 'b';
class Other { kind: 'c' = 'c'; q: f32 = 6.; }
class MayBeNull { kind: AB | null = null; p: f32 = 5.; }
class MayBeAbsent { kind?: AB; p: f32 = 5.; }
class Read { v: f32 = 1.; get kind(): AB { return this.v > 0. ? 'a' : 'b'; } p: f32 = 5.; }
type KF = AB | f32;
const A: AB = 'a';
class Mixed { kind: KF = A; p: f32 = 5.; }
function nullable(x: f32): MayBeNull | Other { if (x > 1.) { return new Other(); } const v = new MayBeNull(); if (x > .6) { const k: AB = 'a'; v.kind = k; } return v; }
function optional(x: f32): MayBeAbsent | Other { if (x > 1.) { return new Other(); } const v = new MayBeAbsent(); if (x > .6) { const k: AB = 'a'; v.kind = k; } return v; }
function getter(x: f32): Read | Other { if (x > 1.) { return new Other(); } const v = new Read(); if (x > .6) { v.v = -1.; } return v; }
function mixed(x: f32): Mixed | Other { if (x > 1.) { return new Other(); } const v = new Mixed(); if (x > .6) { v.kind = 3.; } return v; }
`;

const program = (make: string, body: string): string =>
  `${DECLARED}export function f(x: f32): f32 { const u = ${make}(x); ${body} }\n`;

const SWITCH =
  "switch (u.kind) { case 'a': return u.p; case 'c': return u.q; default: return 9.; }";

function runsAsTypeScript(source: string): void {
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 0.8, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}

describe.each(['nullable', 'optional'])('a discriminant that may hold no key, %s', (make) => {
  it.each([
    ['===', `return u.kind === 'a' ? 1. : 2.;`],
    ['!==', `return u.kind !== 'a' ? 1. : 2.;`],
    ['a narrowed read', `if (u.kind === 'a') { return u.p; } return 1.;`],
    ['the other member', `return u.kind === 'c' ? u.q : u.p;`],
    ['switch', SWITCH],
  ])('%s', (_, body) => {
    runsAsTypeScript(program(make, body));
  });
});

describe.each([
  ['getter', 'Read'],
  ['mixed', 'Mixed'],
])('a discriminant that only its member can read, %s', (make, member) => {
  it('is tested for a key that the member never holds', () => {
    runsAsTypeScript(program(make, `return u.kind === 'c' ? u.q : u.p;`));
  });

  it.each([
    ['===', `return u.kind === 'a' ? 1. : 2.;`],
    ['switch', SWITCH],
  ])('is refused for a key that it may hold, %s', (_, body) => {
    bothRefuse(
      program(make, body),
      'TS8003',
      `"u" is "${member} | Other" here, and ".kind" needs one of its members. Test it first, "if (u instanceof ${member})" or "if (u instanceof Other)".`,
    );
  });

  it('is read after the test that the refusal names', () => {
    const read = make === 'getter' ? `u.kind === 'a' ? 1. : 2.` : 'u.p';
    runsAsTypeScript(program(make, `if (u instanceof ${member}) { return ${read}; } return 3.;`));
  });
});

const WRITING = `"use typeshade";
let n: f32 = 0.;
class Other { kind: 'c' = 'c'; q: f32 = 6.; }
function bump(): void { n += 1.; }
function put(a: array<f32, 2>): void { a[0] = 3.; }
function twice(v: f32): f32 { return v * 2.; }
`;

const got = (body: string, make = 'class G extends Base {}', test: string): string => `${WRITING}
class Base { v: f32 = 1.; l: array<f32, 2> = [1., 2.]; p: f32 = 5.; get kind(): 'a' | 'b' { ${body} } }
${make}
function g(x: f32): G | Other { if (x > 1.) { return new Other(); } return new G(); }
export function f(x: f32): f32 { const u = g(x); ${test} }
`;

const READ_AFTER = `const r = u.kind === 'c' ? u.q : u.p; return r + 10. * n;`;

describe('a test that does not run a getter', () => {
  it.each([
    ['reads a field', `return this.v > 0. ? 'a' : 'b';`],
    ['writes a local', `let t = this.v; t += 1.; return t > 0. ? 'a' : 'b';`],
    ['calls a function that writes nothing', `return twice(this.v) > 0. ? 'a' : 'b';`],
    [
      'calls a function that writes a local list',
      `const a: array<f32, 2> = [1., 2.]; put(a); return a[0] > 0. ? 'a' : 'b';`,
    ],
  ])('is taken when the getter %s', (_, body) => {
    runsAsTypeScript(got(body, undefined, READ_AFTER));
  });

  const refused = `"u" is "G | Other" here, and ".kind" needs one of its members. Test it first, "if (u instanceof G)" or "if (u instanceof Other)".`;

  it.each([
    ['writes a module variable', `n += 1.; return 'a';`, READ_AFTER],
    ['calls a function that writes', `bump(); return 'a';`, READ_AFTER],
    [
      'calls a function that writes a local list and a module variable',
      `const a: array<f32, 2> = [1., 2.]; put(a); bump(); return 'a';`,
      READ_AFTER,
    ],
    ['gives its own list to a function that writes it', `put(this.l); return 'a';`, READ_AFTER],
    ['writes its object', `this.v += 1.; return 'a';`, READ_AFTER],
    ['logs', `console.log(this.v); return 'a';`, READ_AFTER],
    ['writes, under !==', `bump(); return 'a';`, `return u.kind !== 'c' ? u.p + n : u.q;`],
    [
      'writes, in a switch',
      `bump(); return 'a';`,
      `switch (u.kind) { case 'c': return u.q; default: return u.p + n; }`,
    ],
  ])('is refused when the getter %s', (_, body, test) => {
    bothRefuse(got(body, undefined, test), 'TS8003', refused);
  });

  it('is refused when a subclass overrides the getter with one that writes', () => {
    bothRefuse(
      got(
        `return 'a';`,
        `class G extends Base { override get kind(): 'a' | 'b' { n += 1.; return 'a'; } }`,
        READ_AFTER,
      ),
      'TS8003',
      refused,
    );
  });

  it.each([
    ['an early return', `if (u instanceof G) { return 9.; } return u.kind === 'c' ? 1. : 2.;`],
    ['an &&', `return !(u instanceof G) && u.kind === 'c' ? 1. : 2.;`],
  ])('is taken where %s has ruled out the member of the getter', (_, test) => {
    runsAsTypeScript(got(`n += 1.; return 'a';`, undefined, test));
  });
});
