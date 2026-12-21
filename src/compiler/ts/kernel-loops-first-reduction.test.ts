import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';

const SOURCE = `"use typeshade";
@workgroup_size([128])
export function k(a: array<f32>): f32 {
  for (let i = 0; i < a.length; i++) { a[i] = a[i] * 2.; }
  let s = 0.;
  for (let i = 0; i < a.length; i++) { s += a[i]; }
  let t = 0.;
  for (let i = 0; i < a.length; i++) { t += a[i]; }
  return s + t;
}
`;

describe('a kernel function with two reducing loops is refused once, on the first', () => {
  it('reports one TS8077 on the line of the first reducing loop', () => {
    const halves = bothHalves(SOURCE);
    const refusals = halves.result.diagnostics.filter((d) => d.code === 'TS8077');
    expect(refusals).toHaveLength(1);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.editor).toEqual(halves.compiler);
    const line = SOURCE.slice(0, refusals[0]!.start).split('\n').length;
    expect(line).toBe(6);
  });
});
