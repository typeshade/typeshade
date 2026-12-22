import { describe, expect, it } from 'bun:test';
import { COREDEF } from '../core/builtins/coredef.js';
import type { CoreDefRow } from '../core/builtins/coredef-types.js';
import { SHADE_DTS } from './ambient.js';
import {
  generatedOverloads,
  overloadOf,
  SCALAR_OF_ARITY,
  scalarOfDeclaration,
} from './builtin-signatures.js';

describe('ScalarOf', () => {
  it('is declared once in the ambient library, as the generator writes it', () => {
    const declaration = scalarOfDeclaration();
    expect(declaration.startsWith('type ScalarOf<A, B = unknown, C = unknown> = ')).toBe(true);
    expect(SHADE_DTS.split(declaration)).toHaveLength(2);
    expect(SCALAR_OF_ARITY).toBe(3);
  });

  it('is what every generated scalar overload returns, and no inline chain is left', () => {
    const scalar = [...generatedOverloads().values()]
      .flat()
      .filter(
        (o) => /^declare function \w+<[A-Z]\w* extends number/.test(o) && !o.endsWith('): void'),
      );
    expect(scalar.length).toBeGreaterThan(0);
    const returning = scalar.filter((o) => /\): ScalarOf<\w+(, \w+)*>$/.test(o));
    expect(returning.map((o) => /function (\w+)/.exec(o)![1])).toContain('pow');
    expect(returning).toContain(
      'declare function pow<Base extends number, Exponent extends number>(base: Base, exponent: Exponent): ScalarOf<Base, Exponent>',
    );
    expect(returning).toContain(
      'declare function clamp<X extends number, Low extends number, High extends number>(x: X, low: Low, high: High): ScalarOf<X, Low, High>',
    );
    expect(SHADE_DTS).not.toMatch(/\[P\d\] extends \[boolean\]/);
    expect(SHADE_DTS).not.toMatch(/\bP\d\b/);
  });

  it('refuses a row whose result reads more arguments than ScalarOf takes', () => {
    const clamp = COREDEF.rows.find(
      (r) => r.kind === 'fn' && r.name === 'clamp' && r.ret === 'T',
    ) as CoreDefRow;
    const wide: CoreDefRow = {
      ...clamp,
      name: 'wide',
      params: ['a', 'b', 'c', 'd'].map((name) => ({ name, type: 'T' })),
      signature: 'fn wide<T: fiu32_f16>(T, T, T, T) -> T',
    };
    expect(overloadOf(clamp)).toMatch(/ScalarOf<X, Low, High>$/);
    expect(() => overloadOf(wide)).toThrow(
      'builtin-signatures: fn wide<T: fiu32_f16>(T, T, T, T) -> T reads its result from 4 arguments, and ScalarOf takes 3',
    );
  });
});
