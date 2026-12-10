import { describe, expect, it } from 'vitest';
import { bothHalves } from '../../../testing/both-halves.js';
import { reflect } from '../../reflect.js';

const TWO = `"use typeshade";
interface P {
  k: vec4;
}
declare const a: uniform<P>;
declare const b: uniform<P>;
@fragment
export function fs(): vec4 {
  return a.k + b.k;
}
`;

describe('GLSL uniform block names', () => {
  it('gives two bindings of one struct two distinct block names', () => {
    const h = bothHalves(TWO, { fileName: 'repro.shade.ts' });
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    const glsl = h.result.glsl!.fragment!;
    const blocks = [...glsl.matchAll(/uniform (\w+) \{[^}]*\} (\w+);/g)].map((m) => [m[1], m[2]]);
    expect(blocks).toEqual([
      ['P', 'a'],
      ['P_b', 'b'],
    ]);
  });

  it('binds each block of the draw manifest by the name the text declares', () => {
    const h = bothHalves(TWO, { fileName: 'repro.shade.ts' });
    const entries = reflect(h.result.module!).bindGroups.flatMap((g) => g.entries);
    expect(entries.map((e) => e.emittedGlsl)).toEqual(['a', 'b']);
  });
});
