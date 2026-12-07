import { describe, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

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
        '  switch (s) {\n    case 0: { const a: i32 = 3; s += a / 2; break; }\n    default: break;\n  }',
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

  it('a shadowing variable that is itself an untyped bit-operator integer is still refused', () => {
    bothRefuse(program('  for (let a = 5 | 0; a < 9; a++) { s += a / 2; }'), 'TS8003', REFUSED);
  });
});
