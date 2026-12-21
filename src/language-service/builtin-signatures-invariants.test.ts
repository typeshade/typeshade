import { describe, expect, it } from 'bun:test';
import { OVERLAID_COREDEF } from '../core/builtins/overlay.js';
import { generatedOverloads, overloadOf } from './builtin-signatures.js';
import { createTypeshadeLanguageService } from './service.js';

describe('generated overload parameter names', () => {
  const overloads = generatedOverloads();
  const all = [...overloads.values()].flat();

  it('never leaves a placeholder name p0, p1, … in a signature', () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.filter((signature) => /[(,] ?p\d+[?:]/.test(signature))).toEqual([]);
  });

  it('gives a parameter the name of its row, or else the name of the table of parameter names', () => {
    expect(overloads.get('clamp')?.[0]).toContain('(x: V, low: V, high: V)');
    expect(overloads.get('abs')?.[1]).toContain('<X extends number>(x: X)');
  });

  it('keeps no a0, a1, … name and no P0, P1, … type parameter in a signature', () => {
    expect(all.filter((signature) => /\ba\d+:|\bP\d+\b/.test(signature))).toEqual([]);
  });

  it('names the location and value parameters of an atomic and the array of arrayLength', () => {
    expect(overloads.get('atomicAdd')).toEqual([
      'declare function atomicAdd<T extends u32 | i32>(location: atomic<T>, value: T): T',
    ]);
    expect(overloads.get('atomicCompareExchangeWeak')?.[0]).toContain(
      '(location: atomic<T>, compare: T, value: T)',
    );
    expect(overloads.get('arrayLength')?.[0]).toContain('(xs: array<T>)');
  });
});

describe('generatedOverloads order', () => {
  it('lists the names and the overloads of each name in core.def row order', () => {
    const generated = generatedOverloads();
    const expected = new Map<string, string[]>();
    for (const row of OVERLAID_COREDEF.rows) {
      if (row.kind !== 'fn' || !generated.has(row.name)) continue;
      const overload = overloadOf(row);
      if (overload !== undefined && generated.get(row.name)!.includes(overload)) {
        expected.set(row.name, [...(expected.get(row.name) ?? []), overload]);
      }
    }
    expect([...generated.keys()]).toEqual([...expected.keys()]);
    for (const [name, overloads] of generated)
      expect<unknown>(overloads).toEqual(expected.get(name));
    expect([...generated.values()].some((overloads) => overloads.length > 1)).toBe(true);
  });
});

describe('ScalarOf argument slots', () => {
  it('end at the first unknown, so a slot after it is never read', () => {
    const source =
      '"use typeshade";\n' +
      'export function f(a: i32, b: f32) {\n' +
      '  const x: ScalarOf<i32, unknown, f32> = a\n' +
      '  const y: ScalarOf<unknown, f32> = 1\n' +
      '  const z: ScalarOf<f32, f32> = b\n' +
      '  const w: ScalarOf<unknown, i32> = 1\n' +
      '}\n';
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', source);
    const typeOf = (line: number, name: string): string | undefined => {
      const character = source.split('\n')[line]!.indexOf(` ${name}:`) + 1;
      const hover = service.getHover('a.ts', { line, character });
      return hover?.contents.match(/: (\S+)\n/)?.[1];
    };
    expect(typeOf(2, 'x')).toBe('i32');
    expect(typeOf(3, 'y')).toBe('number');
    expect(typeOf(4, 'z')).toBe('f32');
    expect(typeOf(5, 'w')).toBe('number');
  });
});
