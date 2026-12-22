import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const atModule = (init: string): string =>
  `"use typeshade";\nconst K: i32 = ${init};\nexport function f(): i32 {\n  return K;\n}\n`;

const inFunction = (init: string): string =>
  `"use typeshade";\nexport function f(): i32 {\n  const K: i32 = ${init};\n  return K;\n}\n`;

const valueOf = (source: string): unknown => {
  const { result } = bothTake(source);
  const cpu = compileModule(result.module, { precision: 'f32' });
  return (cpu.fns['f'] as () => unknown)();
};

const MODULE_QUOTIENT = 'Module const "K" is i32, but 3.5 is not an integer.';
const FUNCTION_QUOTIENT =
  'Type mismatch: cannot let/const K i32 and f32 — no implicit int/float conversion. ' +
  'Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';

describe('an integer constant expression reads the same at both scopes (issue 1965)', () => {
  it('7 % 2 folds to 1 at module scope and in a function', () => {
    expect(valueOf(atModule('7 % 2'))).toBe(1);
    expect(valueOf(inFunction('7 % 2'))).toBe(1);
  });

  it('8 / 2 folds to 4 at both scopes', () => {
    expect(valueOf(atModule('8 / 2'))).toBe(4);
    expect(valueOf(inFunction('8 / 2'))).toBe(4);
  });

  it('7 / 2 stays refused at both scopes, with the sentence of each', () => {
    bothRefuse(atModule('7 / 2'), 'TS8003', MODULE_QUOTIENT);
    bothRefuse(inFunction('7 / 2'), 'TS8003', FUNCTION_QUOTIENT);
  });
});
