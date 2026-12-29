// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { insertedAt } from './insert.js';

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function numbers(segment: string): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = DIGITS.indexOf(char);
    value += (digit & 31) << shift;
    shift += 5;
    if (digit & 32) continue;
    out.push(value & 1 ? -(value >>> 1) : value >>> 1);
    value = 0;
    shift = 0;
  }
  return out;
}

function positions(mappings: string): [number, number, number, number][] {
  let line = 0;
  let column = 0;
  return mappings.split(';').flatMap((segments, generatedLine) => {
    let generated = 0;
    return segments
      .split(',')
      .filter((segment) => segment !== '')
      .map((segment): [number, number, number, number] => {
        const [a, , c, d] = numbers(segment) as [number, number, number, number];
        generated += a;
        line += c;
        column += d;
        return [generatedLine, generated, line, column];
      });
  });
}

describe('the text the plugin inserts before the first import (change 0220)', () => {
  const code = "'use strict';\nconst a = 1; import { b } from './b.js';\nexport const c = a + b;\n";
  const at = code.indexOf('import');
  const out = insertedAt('/app/a.js', code, at, 'import "x";');

  it('stays on the line, after the directive', () => {
    expect(out.code.split('\n')).toEqual([
      "'use strict';",
      `const a = 1; import "x";import { b } from './b.js';`,
      'export const c = a + b;',
      '',
    ]);
  });

  it('maps each token to where it was', () => {
    const before = code.split('\n');
    const after = out.code.split('\n');
    const held = positions(out.map.mappings);
    expect(held.length).toBeGreaterThan(20);
    for (const [generatedLine, generated, line, column] of held) {
      expect(generatedLine).toBe(line);
      expect(after[generatedLine]!.slice(generated, generated + 3)).toBe(
        before[line]!.slice(column, column + 3),
      );
    }
  });
});
