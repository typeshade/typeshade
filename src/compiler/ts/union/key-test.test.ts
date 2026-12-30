import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const DECLARED = `"use typeshade";
type AB = 'a' | 'b';
interface P { kind: AB; v: f32 }
interface Q { kind: 'c'; w: f32 }
interface R { kind: 'a' | 'c'; z: f32 }
type U = P | Q;
class CP { readonly kind: AB; v: f32 = 1.; constructor(k: AB) { this.kind = k; } }
class CQ { readonly kind: 'c' = 'c'; w: f32 = 2.; }
function key(x: f32): AB { return x > 1. ? 'b' : 'a'; }
function mk(x: f32): U { if (x > 1.8) { return { kind: 'c', w: 9. }; } return { kind: key(x), v: x }; }
function cls(x: f32): CP | CQ { if (x > 1.8) { return new CQ(); } return new CP(key(x)); }
function pr(x: f32): P | R {
  if (x > 1.2) { return { kind: x > 1.8 ? 'a' : 'c', z: 4. }; }
  return { kind: key(x), v: x };
}
function some(x: f32): U | undefined { if (x > 1.8) { return undefined; } return mk(x); }
`;

const program = (body: string): string => `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;

describe('a test of a discriminant that holds one of several keys reads the key', () => {
  it.each([
    ['===', `const u = mk(x); return u.kind === 'a' ? 1. : 2.;`],
    ['!==, with the literal on the left', `const u = mk(x); return 'b' !== u.kind ? 1. : 2.;`],
    ['the key of the other member', `const u = mk(x); return u.kind === 'c' ? u.w : u.v;`],
    ['a key that both members have', `const u = pr(x); return u.kind === 'a' ? 1. : 2.;`],
    [
      'a key after a key',
      `const u = mk(x); if (u.kind === 'a') { return 1.; } if (u.kind === 'c') { return u.w; } return u.v;`,
    ],
    ['classes', `const u = cls(x); return u.kind === 'a' ? 1. : u.kind === 'b' ? 2. : 3.;`],
    [
      'an absent state beside it',
      `const u = some(x); if (u === undefined) { return 0.; } return u.kind === 'a' ? 1. : 2.;`,
    ],
    [
      'a test in a condition',
      `const u = mk(x); return (u.kind === 'a' && x > 0.) || u.kind === 'c' ? 1. : 2.;`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

describe('a switch on such a discriminant takes the case of the key', () => {
  it.each([
    [
      'a case for each key',
      `const u = mk(x); switch (u.kind) { case 'a': return 1.; case 'b': return 2.; default: return u.w; }`,
    ],
    [
      'one body for keys of two members',
      `const u = mk(x); switch (u.kind) { case 'a': case 'c': return 1.; default: return 2.; }`,
    ],
    [
      'a default that holds the other key',
      `const u = mk(x); switch (u.kind) { case 'b': return 1.; case 'c': return u.w; default: return u.v; }`,
    ],
    [
      'no default',
      `const u = mk(x); switch (u.kind) { case 'b': return 1.; case 'c': return 2.; } return 3.;`,
    ],
    [
      'break and continue',
      `const u = mk(x); let n = 0.; for (let i = 0; i < 2; i++) { switch (u.kind) { case 'a': continue; case 'b': n += 5.; break; default: n += 1.; } n += 0.5; } return n;`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

describe('a test of one key does not leave out its member', () => {
  it('after !==, where TypeScript keeps both members', () => {
    const sentence = `typeshade TS8003: "u" is "P | Q" here, and ".w" needs one of its members. Test it first, "if (u.kind === "c")".`;
    const { compiler, editor } = bothHalves(
      program(`const u = mk(x); if (u.kind !== 'a') { return u.w; } return 1.;`),
    );
    expect(compiler).toEqual([sentence]);
    expect(editor).toEqual([sentence, expect.stringContaining('typescript 2339')]);
  });
});

function runsAsTypeScript(body: string): void {
  const source = program(body);
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 1.1, 1.5, 2])
    expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}
