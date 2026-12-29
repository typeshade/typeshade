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

function runsAsTypeScript(body: string): void {
  const source = program(body);
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 1, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}
