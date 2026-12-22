// Verifies: Rule 12.7

import { describe, it, expect } from 'bun:test';
import { bothRefuse, bothTake } from '../testing/both-halves.js';

const program = (body: string): string =>
  ['"use typeshade";', 'export function f(x: f32): f32 {', body, '}', ''].join('\n');

const documentationOf = (hover: string | undefined): string =>
  (hover ?? '').split('```').slice(2).join('```').trim();

const displayOf = (hover: string | undefined): string =>
  (hover ?? '').split('```')[1]?.replace(/^ts\n/, '').trim() ?? '';

describe('getHover: a call through an alias shows the documentation of the direct call', () => {
  const cases: readonly {
    readonly name: string;
    readonly body: string;
    readonly alias: string;
    readonly direct: string;
    readonly display: string;
    readonly refusal?: string;
  }[] = [
    {
      name: 'a destructured member of Math',
      body: '  const { min: m } = Math;\n  return m(x, 1.) + Math.min(x, 1.)',
      alias: 'm(x, 1.)',
      direct: 'min(x, 1.)',
      display: 'const m: (a: number, b: number) => number',
    },
    {
      name: 'a member of Math kept in a const',
      body: '  const q = Math.min;\n  return q(x, 2.) + Math.min(x, 2.)',
      alias: 'q(x, 2.)',
      direct: 'min(x, 2.)',
      display: 'const q: (a: number, b: number) => number',
    },
    {
      name: 'a builtin function kept in a const',
      body: '  const mn = min;\n  return mn(x, 2.) + min(x, 2.)',
      alias: 'mn(x, 2.)',
      direct: 'min(x, 2.)',
      display: 'const mn: <f32, 2>(a: f32, b: 2) => f32 (+17 overloads)',
      refusal: 'Unknown identifier "min".',
    },
    {
      name: 'a destructured member of Math under its own name',
      body: '  const { abs } = Math;\n  return abs(x) + Math.abs(x)',
      alias: 'abs(x) +',
      direct: 'abs(x)\n',
      display: 'const abs: (x: number) => number',
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const halves =
        c.refusal === undefined
          ? bothTake(program(c.body))
          : bothRefuse(program(c.body), 'TS8022', c.refusal);
      const alias = halves.hover(c.alias);
      const direct = halves.hover(c.direct);
      expect(displayOf(alias)).toBe(c.display);
      expect(documentationOf(alias)).not.toBe('');
      expect(documentationOf(alias)).toContain('*@param* `');
      expect(documentationOf(alias)).toBe(documentationOf(direct));
    });
  }
});
