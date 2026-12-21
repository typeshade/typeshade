// Verifies: Rule 3.2, Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string =>
  `'use typeshade';\nconst a = -7 | 0;\nexport function f(): i32 {\n  let s: i32 = 0;\n${body}\n  return s;\n}\n`;

const REFUSED =
  '"a" is an integer by its bit operator, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "i32(a) / 2" for the integer division.';

describe('a declaration that shadows a module constant is the declaration of its name', () => {
  it('a for initializer', () => {
    bothTake(program('  for (let a: i32 = 0; a < 4; a++) { s += a / 2; }'));
  });

  it('an array destructuring pattern', () => {
    bothTake(program('  const [a]: [i32] = [3];\n  s += a / 2;'));
  });

  it('a case block declaration', () => {
    bothTake(
      program(
        '  switch (s) {\n    case 0: const a: i32 = 3; s += a / 2; break;\n    default: break;\n  }',
      ),
    );
  });

  it('a block declaration', () => {
    bothTake(program('  { const a: i32 = 3; s += a / 2; }'));
  });

  it('a parameter of a nested function', () => {
    bothTake(program('  const g = (a: i32): i32 => a / 2;\n  s += g(3);'));
  });

  it('the module constant itself is still refused', () => {
    bothRefuse(program('  s += a / 2;'), 'TS8003', REFUSED);
  });

  it('a shadowing loop variable reads as the same loop with a name that shadows nothing', () => {
    const loop = (name: string): string =>
      program(`  for (let ${name} = 5 | 0; ${name} < 9; ${name}++) { s += ${name} / 2; }`);
    const reading = (name: string) =>
      bothHalves(loop(name)).compiler.map((line) => line.replaceAll(name, 'v'));
    expect(reading('a')).toEqual(reading('j'));
    expect(bothHalves(loop('a')).editor.map((l) => l.replaceAll('a', 'v'))).toEqual(
      bothHalves(loop('j')).editor.map((l) => l.replaceAll('j', 'v')),
    );
  });

  it('a shadowing untyped bit-operator integer in a block is still refused', () => {
    bothRefuse(program('  { let a = 5 | 0; s += a / 2; }'), 'TS8003', REFUSED);
  });
});

const counted = (header: string, body: string, result = 'u32'): string =>
  `'use typeshade';\nexport function f(n: u32): ${result} {\n  let s: ${result} = 0;\n  ${header} { ${body} }\n  return s;\n}\n`;

describe('the counter of a for keeps the type Rule 7.5 gives it (Rule 5.1)', () => {
  it('a counter bounded by a u32 divides as u32', () => {
    const { result } = bothTake(counted('for (let i = 0; i < n; i++)', 's += i / 2;'));
    expect(result.wgsl).toContain('(i / 2u)');
  });

  it('a counter with a literal bound is an i32', () => {
    const { result } = bothTake(counted('for (let i = 0; i < 4; i++)', 's += i / 2;', 'i32'));
    expect(result.wgsl).toContain('return 2;');
  });

  it('a counter divides inside a declaration of the body', () => {
    bothTake(counted('for (let i = 0; i < n; i++)', 'const q = i / 2; s += q;'));
  });

  it('a counter takes a remainder and a division', () => {
    bothTake(counted('for (let i = 0; i < n; i++)', 's += i % 3 / 2;'));
  });

  it('a counter is the divisor', () => {
    bothTake(counted('for (let i = 1; i < n; i++)', 's += 10 / i;'));
  });

  it('a second declarator of the header', () => {
    bothTake(counted('for (let i = 0, j = 10; i < 4; i++)', 's += j / 2;', 'i32'));
  });

  it('an element of a for-of over array<i32, 4>', () => {
    const source = `'use typeshade';\nexport function f(xs: array<i32, 4>): i32 {\n  let s: i32 = 0;\n  for (const x of xs) { s += x / 2; }\n  return s;\n}\n`;
    expect(bothTake(source).result.wgsl).toContain('_x / 2)');
  });

  it('an element of a for-of over array<u32, 4>', () => {
    const source = `'use typeshade';\nexport function f(xs: array<u32, 4>): u32 {\n  let s: u32 = 0;\n  for (const x of xs) { s += x / 2; }\n  return s;\n}\n`;
    expect(bothTake(source).result.wgsl).toContain('_x / 2u)');
  });
});
