import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { checkedEditCompiles } from './abstract-const.js';
import { compile } from './compile.js';

describe('the refusal of an undecided division names an edit that compiles (#1246, Rule 12.4)', () => {
  const program = (constant: string): string => `"use typeshade";
${constant};
function h(a: u32): u32 { return a; }
function g() { return K / 2; }
export function t(vi: u32): f32 {
  h(K);
  return f32(vi + g());
}
`;

  it('names the declaration that also settles the mismatch of the caller', () => {
    bothRefuse(
      program('const K = 7'),
      'TS8003',
      '"K" is a u32 where another line reads it, and no operand of "K / 2" has a declared type, ' +
        'so the "/" does not say which division it is. Write "const K: u32 = 7" for the integer ' +
        'division.',
    );
  });

  it('the named edit compiles in both halves', () => {
    expect(bothTake(program('const K: u32 = 7')).result.eval('t', [7])).toBe(10);
  });
});

describe('the check of the named edits compiles a bounded number of programs (#1245)', () => {
  const lines = (count: number): string =>
    Array.from({ length: count }, (_, i) => `  const a_${i} = x * (k / 2);`).join('\n');
  const program = (count: number): string => `"use typeshade";
function h(a: u32): u32 { return a; }
export function t(x: f32): f32 {
  const k = ${count + 1000}; h(k);
${lines(count)}
  return a_0;
}
`;
  const MOST_EDITED_PROGRAMS = 2;
  const spent = (work: () => void): number => {
    const before = checkedEditCompiles();
    work();
    return checkedEditCompiles() - before;
  };

  it.each([1, 40, 100])('%i declaring lines, each with a refused division', (count) => {
    const source = program(count);
    const compiler = spent(() => {
      expect(compile(source).diagnostics).toHaveLength(count);
    });
    const editor = spent(() => {
      const service = createTypeshadeLanguageService();
      service.openDocument('lines.shade.ts', source);
      expect(service.getDiagnostics('lines.shade.ts')).toHaveLength(count);
    });
    expect(compiler).toBeGreaterThan(0);
    expect(compiler).toBeLessThanOrEqual(MOST_EDITED_PROGRAMS);
    expect(editor).toBeGreaterThan(0);
    expect(editor).toBeLessThanOrEqual(MOST_EDITED_PROGRAMS);
  });

  it('both halves refuse each line with the same sentence, which names the edit', () => {
    const { compiler, editor } = bothHalves(program(3));
    expect(compiler).toHaveLength(3);
    expect(editor).toEqual(compiler);
    for (const line of compiler) expect(line).toContain('Write "');
  });
});
