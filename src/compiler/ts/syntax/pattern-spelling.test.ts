import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';

const said = (pattern: string): string =>
  bothHalves(`"use typeshade";\ndeclare function h(${pattern}: array<f32, 3>): f32;\n`)
    .compiler[0]!;

describe('a pattern is written one way', () => {
  for (const [written, shown] of [
    ['{a,\n  b :c,\n}', '{ a, b: c }'],
    ['[ u,,w ]', '[u, , w]'],
    ['[u, ...rest]', '[u, ...rest]'],
    ['{ a = 1.0, d: [e] }', '{ a = 1.0, d: [e] }'],
    ['{}', '{}'],
  ] as const)
    it(`as ${shown}`, () => {
      expect(said(written)).toContain(`has a destructured parameter, "${shown}",`);
    });
});
