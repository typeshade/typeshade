import { describe, expect, it } from 'vitest';
import { bothHalves } from '../../../testing/both-halves.js';
import { packModule } from '../../../compiler/ts/pack.js';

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
    const draw = packModule(h.result.module!).gl!.draws!.fs as { blocks: Record<string, string> };
    expect(draw.blocks).toEqual({ a: 'P', b: 'P_b' });
  });

  it('names three bindings, and steps past a binding that already holds a name', () => {
    const source = TWO.replace(
      'declare const b: uniform<P>;',
      'declare const b: uniform<P>;\ndeclare const P_b: uniform<P>;\ndeclare const c: uniform<P>;',
    ).replace('a.k + b.k', 'a.k + b.k + P_b.k + c.k');
    const h = bothHalves(source, { fileName: 'repro.shade.ts' });
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    const names = [...h.result.glsl!.fragment!.matchAll(/uniform (\w+) \{[^}]*\} (\w+);/g)].map(
      (m) => m[1],
    );
    expect(names).toEqual(['P', 'P_b_1', 'P_P_b', 'P_c']);
    expect(new Set(names).size).toBe(names.length);
  });

  it('gives a binding the same name in both stages', () => {
    const source = `"use typeshade";
interface P {
  k: vec4;
}
declare const a: uniform<P>;
declare const b: uniform<P>;
@vertex
export function vs(): vec4 {
  return b.k;
}
@fragment
export function fs(): vec4 {
  return a.k;
}
`;
    const h = bothHalves(source, { fileName: 'repro.shade.ts' });
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    expect(h.result.glsl!.vertex).toMatch(/uniform P_b \{/);
    expect(h.result.glsl!.fragment).toMatch(/uniform P \{/);
  });

  it('steps past a module constant and avoids a double underscore', () => {
    const source = `"use typeshade";
interface P_ {
  k: vec4;
}
declare const a: uniform<P_>;
declare const b: uniform<P_>;
const P_b = 1;
@fragment
export function fs(): vec4 {
  return a.k + b.k + P_b;
}
`;
    const h = bothHalves(source, { fileName: 'repro.shade.ts' });
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    const names = [...h.result.glsl!.fragment!.matchAll(/uniform (\w+) \{[^}]*\} (\w+);/g)].map(
      (m) => m[1],
    );
    expect(names).toEqual(['P_', 'P_b_1']);
    expect(names.join()).not.toContain('__');
  });

  it('keeps a helper function of the block name apart from the block', () => {
    const source = TWO.replace(
      '@fragment',
      'function P_b(x: number): number {\n  let s = 0;\n  for (let i = 0; i < 4; i++) {\n    s += x;\n  }\n  return s;\n}\n@fragment',
    ).replace('a.k + b.k', 'a.k + b.k + P_b(a.k.x)');
    const h = bothHalves(source, { fileName: 'repro.shade.ts' });
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    const glsl = h.result.glsl!.fragment!;
    expect(glsl).toMatch(/uniform P_b \{/);
    expect(glsl).toMatch(/float P_b_f32\(/);
  });
});
