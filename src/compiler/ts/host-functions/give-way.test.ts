// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { giveWayToHosts } from './give-way.js';

const D = '"use typeshade";\n';

const renamed = (name: string, taken: readonly string[] = []): string[] => {
  const funcs = [name, ...taken].map((n) => ({ name: n }));
  const module = { funcs, consts: [], vars: [], structs: [] };
  giveWayToHosts(module as unknown as Parameters<typeof giveWayToHosts>[0], new Set([name]));
  return funcs.map((f) => f.name);
};

describe('the name that a compiler-made declaration gives way to', () => {
  it('holds no two underscores, which neither WGSL nor GLSL takes', () => {
    expect(renamed('cell_new_array_f32_2_')).toEqual(['cell_new_array_f32_2_1']);
    expect(renamed('a__b')).toEqual(['a_b_1']);
  });

  it('is still a new name', () => {
    expect(renamed('f_', ['f_1'])).toEqual(['f_2', 'f_1']);
  });

  it('keeps every helper defined where the host takes the name of a cell helper', () => {
    const host = 'cell_new_array_f32_2_';
    const { result } = bothTake(
      `${D}declare function ${host}(x: f32): f32;
@fragment export function fs(q: location<0, f32>): location<0, vec4> {
  const a: array<f32, 2> = [1., 2.];
  const set = (i: i32, v: f32) => { a[i] = v; };
  const also = set;
  also(0, ${host}(q));
  return vec4(a[0], a[1], 0., 1.);
}
`,
      { allowedWarnings: ['Backend emit failed: the module needs host symbols'] },
    );
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      const called = [...text.matchAll(/\b(cell_new_\w+)\(/g)].map((m) => m[1]!);
      expect(new Set(called)).toEqual(new Set([host, `${host}1`]));
      expect(text).toMatch(new RegExp(`\\b${host}1\\(.*\\{`));
      expect(text).not.toMatch(/\w__\w/);
    }
  });
});
