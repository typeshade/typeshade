import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const DECLARED = `"use typeshade";
type K = 'a' | 'b';
type KF = K | f32;
type BF = boolean | f32;
class C { v: f32 = 3.; }
function key(x: f32): K { return x > 1.5 ? 'b' : 'a'; }
function kf(x: f32): KF { if (x > 1.) { return key(x); } return x; }
function bf(x: f32): BF { if (x > 1.) { return true; } return x; }
function fc(x: f32): f32 | C { if (x > 1.) { return new C(); } return x; }
type IF = i32 | f32;
type BI = boolean | i32;
interface A { kind: 'a'; p: f32 }
interface B { kind: 'b'; q: f32 }
interface S { u: A | B }
class D { v: f32 = 7.; }
class H { r: BF = 1.; u: f32 | C = 1.; k: C | D = new C(); }
class G { h: H = new H(); }
function ab(x: f32): A | B { if (x > 1.) { return { kind: 'a', p: x }; } return { kind: 'b', q: x }; }
function bi(x: f32): BI { if (x > 1.) { return true; } return i32(x * 10.); }
function kill(h: H): f32 { h.r = true; return 1.; }
function shown(r: BF | K): f32 { return typeof r === 'number' ? r : typeof r === 'string' ? 60. : 50.; }
`;

const program = (body: string): string => `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;

const WHERE_NUMBER = `let r = bf(x); if (typeof r === 'number')`;

describe('an arithmetic assignment in the branch of a test', () => {
  it.each([
    ['+= beside a key', `let r = kf(x); if (typeof r === 'number') { r += 1.; } return shown(r);`],
    ['++ beside a key', `let r = kf(x); if (typeof r === 'number') { r++; } return shown(r);`],
    [
      '+= beside a class',
      `let r = fc(x); if (typeof r === 'number') { r += 1.; return r; } return 9.;`,
    ],
    ['two in a row', `${WHERE_NUMBER} { r *= 2.; r -= 1.; } return shown(r);`],
    ['an integer literal', `${WHERE_NUMBER} { r += 1; } return shown(r);`],
    ['in a loop', `${WHERE_NUMBER} { for (let i = 0; i < 2; i++) { r += 1.; } } return shown(r);`],
    [
      'after an early return',
      `let r = bf(x); if (typeof r !== 'number') { return 7.; } r += 1.; return r;`,
    ],
    ['after an initial value', `let r: BF = 1.; if (x > 0.7) { r += x; } return r + 1.;`],
    [
      'in a case',
      `let r = kf(x); switch (typeof r) { case 'number': r += 2.; break; default: r = 7.; } return shown(r);`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

describe('a write that runs after the read leaves the test', () => {
  it.each([
    ['r = r + 1.', `${WHERE_NUMBER} { r = r + 1.; } return shown(r);`],
    [
      'a conditional value',
      `let r = kf(x); if (typeof r === 'number') { r = r > 0.7 ? r + 1. : 2.; } return shown(r);`,
    ],
    ['a later statement', `${WHERE_NUMBER} { const q = r; r = true; return q; } return 9.;`],
    [
      'a call after it in one expression',
      `let r = bf(x); const c = (): f32 => { r = true; return 1.; }; if (typeof r === 'number') { const y = r + c(); return y; } return 9.;`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

describe('a write that may run before the read drops the test', () => {
  it.each([
    [
      'later in a loop around both',
      `let o = 0.; ${WHERE_NUMBER} { for (let i = 0; i < 2; i++) { o += typeof r === 'number' ? r : 100.; r = true; } } return o;`,
    ],
    [
      'in the update of the loop',
      `let o = 0.; ${WHERE_NUMBER} { for (let i = 0; i < 2; i++, r = true) { o += typeof r === 'number' ? 1. : 5.; } } return o;`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });

  it('in a call before it', () => {
    bothRefuse(
      program(
        `let r = bf(x); const c = (): f32 => { r = true; return 1.; }; if (typeof r === 'number') { const y = c() + r; return y; } return 9.;`,
      ),
      'TS8003',
      'Type mismatch: cannot + f32 and bool. Types must match, or cast with f32()/i32()/u32(). This is the case where "r" is a bool.',
    );
  });
});

const HELD = `const h = new H(); h.r = bf(x); if (typeof h.r === 'number')`;
const HELD_RESULT = `return typeof h.r === 'number' ? h.r : 50.;`;

describe('the target of a write keeps its union', () => {
  it.each([
    ['of another member', `${HELD} { h.r = true; } ${HELD_RESULT}`],
    ['of the same member', `${HELD} { h.r = 3.; } ${HELD_RESULT}`],
    ['of a compound assignment', `${HELD} { h.r += 1.; } ${HELD_RESULT}`],
    ['of ++ and --', `${HELD} { h.r++; ++h.r; h.r--; } ${HELD_RESULT}`],
    ['of a list assignment', `${HELD} { [h.r] = [true]; } ${HELD_RESULT}`],
    ['of a call that writes it', `${HELD} { h.r = kill(h); } ${HELD_RESULT}`],
    ['of += with such a call', `${HELD} { h.r += kill(h); } ${HELD_RESULT}`],
    [
      'after an early return',
      `const h = new H(); h.r = bf(x); if (typeof h.r !== 'number') { return 7.; } h.r = x > 1.; return typeof h.r === 'number' ? 1. : 2.;`,
    ],
    [
      'in a case',
      `const h = new H(); h.r = bf(x); switch (typeof h.r) { case 'number': h.r = true; break; default: h.r = 4.; } ${HELD_RESULT}`,
    ],
    [
      'beside a class',
      `const h = new H(); if (typeof h.u === 'number') { h.u = new C(); } return h.u instanceof C ? h.u.v : 1.;`,
    ],
    [
      'of two classes',
      `const h = new H(); if (h.k instanceof C) { h.k = new D(); } return h.k instanceof D ? h.k.v : 1.;`,
    ],
    [
      'of two object types',
      `const s: S = { u: ab(x) }; if (s.u.kind === 'a') { const y = s.u.p; s.u = { kind: 'b', q: 9. }; return y; } return s.u.q;`,
    ],
    [
      'a path two deep',
      `const g = new G(); if (typeof g.h.r === 'number') { g.h.r = true; } return typeof g.h.r === 'number' ? 1. : 2.;`,
    ],
    [
      'whose parent stays narrowed',
      `const h = new H(); if (h.k instanceof C) { h.k.v = x; return h.k.v; } return 0.;`,
    ],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });
});

describe('a write inside another function never runs later', () => {
  it.each([
    [
      'a hoisted function declared after the read',
      `${WHERE_NUMBER} { const d = c; const y = d() + r; return y; function c(): f32 { r = true; return 1.; } } return 9.;`,
    ],
    [
      'a hoisted function called by its name',
      `${WHERE_NUMBER} { const y = c() + r; return y; function c(): f32 { r = true; return 1.; } } return 9.;`,
    ],
  ])('%s', (_, body) => {
    bothRefuse(
      program(body),
      'TS8003',
      'Type mismatch: cannot + f32 and bool. Types must match, or cast with f32()/i32()/u32(). This is the case where "r" is a bool.',
    );
  });
});

describe('a union of two numbers takes each arithmetic write as a whole', () => {
  it.each([
    ['+= of a fraction', `let r: IF = 3; r += 0.5; return f32(r);`],
    ['r = r + 0.5', `let r: IF = 3; r = r + 0.5; return f32(r);`],
    ['*= beside u32', `let r: u32 | f32 = u32(3); r *= 1.5; return f32(r);`],
    ['/= by a float', `let r: IF = 3; r /= 2.; return f32(r);`],
  ])('%s', (_, body) => {
    runsAsTypeScript(body);
  });

  it('refuses /= that would divide integers', () => {
    bothRefuse(
      program(`let r: IF = 3; r /= 2; return f32(r);`),
      'TS8003',
      'Cannot / i32 and i32: "r /= 2" would divide integers in one case, and a division of numbers is not an integer division. Convert one side first, e.g. f32(n) / m.',
    );
  });
});

describe('a division of an integer member', () => {
  const divided = (operator: string): string =>
    `Cannot / i32 and i32: "${operator}" would divide integers in one case, and a division of numbers is not an integer division. Convert one side first, e.g. f32(n) / m.`;
  const bool = (operator: string): string =>
    `Type mismatch: cannot ${operator} bool and f32. Types must match`;

  it.each([
    [
      '/=',
      `let r = bi(x); if (typeof r === 'number') { r /= 2; return f32(r); } return 9.;`,
      [`${bool('/=')}. This is the case where "r" is a bool.`, divided('r /= 2')],
    ],
    [
      'r = r / 2',
      `let r = bi(x); if (typeof r === 'number') { r = r / 2; return f32(r); } return 9.;`,
      [
        `${bool('/')}, or cast with f32()/i32()/u32(). This is the case where "r" is a bool.`,
        divided('r / 2'),
      ],
    ],
  ])('refuses %s', (_, body, sentences) => {
    bothRefuse(program(body), 'TS8003', sentences);
  });

  it('leaves the other operators', () => {
    runsAsTypeScript(
      `let r = bi(x); if (typeof r === 'number') { r += 1; r *= 3; r -= 1; r %= 7; r++; return f32(r); } return 9.;`,
    );
  });
});

function runsAsTypeScript(body: string): void {
  const source = program(body);
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 1, 2])
    expect(f(x)).toBe(
      typescriptValue(source, 'f', [x], {
        f32: Math.fround,
        i32: Math.trunc,
        u32: Math.trunc,
      }) as number,
    );
}
