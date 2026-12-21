import { describe, expect, it } from 'bun:test';
import {
  arrayT,
  f32T,
  f64T,
  i32T,
  matT,
  vec2fT,
  vec3fT,
  vec4fT,
  type ShaderType,
} from '../../../core/ir/types.js';
import type { StructDecl } from '../../../core/ir/index.js';
import { typeLayout } from '../../../core/reflect/layout.js';
import { Sizer } from './sizer.js';

const struct = (name: string): ShaderType => ({ kind: 'struct', name });
const decl = (name: string, ...types: ShaderType[]): StructDecl => ({
  name,
  fields: types.map((type, i) => ({ name: `f${i}`, type })),
});
const table = (...decls: StructDecl[]): Map<string, StructDecl> =>
  new Map(decls.map((d) => [d.name, d]));

describe('the layout of a struct that the sizer measured once', () => {
  const shapes: Record<string, StructDecl[]> = {
    scalar: [decl('A', f32T)],
    'vec3 padding': [decl('A', f32T, vec3fT, f32T), decl('B', struct('A'), f32T)],
    'vec2 then scalar': [decl('A', vec2fT, f32T), decl('B', f32T, struct('A'))],
    'array of structs': [decl('A', vec3fT, f32T), decl('B', arrayT(struct('A'), 3), i32T)],
    'matrix field': [decl('A', matT(3, 3), f32T), decl('B', f32T, struct('A'), vec4fT)],
    'two-row matrix': [decl('A', matT(2, 3), f32T), decl('B', arrayT(struct('A'), 2))],
    'nested three deep': [
      decl('A', vec3fT),
      decl('B', struct('A'), f32T),
      decl('C', f32T, arrayT(struct('B'), 2), struct('A')),
    ],
    'emulated double': [decl('A', f64T, f32T), decl('B', struct('A'), f32T)],
    'empty struct': [decl('A'), decl('B', struct('A'), f32T)],
  };

  it.each(Object.entries(shapes))('equals typeLayout for %s', (_, decls) => {
    const structs = table(...decls);
    const sizer = new Sizer(structs);
    for (const d of decls) {
      expect(sizer.layoutOf(struct(d.name))).toEqual(typeLayout(struct(d.name), 'std430', structs));
      expect(sizer.layoutOf(arrayT(struct(d.name), 5))).toEqual(
        typeLayout(arrayT(struct(d.name), 5), 'std430', structs),
      );
    }
  });
});

describe('the work of the sizer', () => {
  const chain = (n: number, last: StructDecl): StructDecl[] =>
    Array.from({ length: n - 1 }, (_, i) =>
      decl(`S${i}`, struct(`S${i + 1}`), struct(`S${i + 1}`)),
    ).concat(last);

  it('measures each struct once on a graph with 2^28 paths', () => {
    const decls = chain(28, decl('S27', f32T));
    const sizer = new Sizer(table(...decls));
    expect(sizer.layoutOf(struct('S0'))).toEqual({ size: 4 * 2 ** 27, align: 4 });
    expect(sizer.structsMeasured).toBe(28);
    sizer.layoutOf(arrayT(struct('S0'), 2));
    sizer.layoutOf(struct('S13'));
    expect(sizer.structsMeasured).toBe(28);
  });

  it('skips a struct that holds itself and measures no struct of the cycle', () => {
    const decls = chain(28, decl('S27', f32T, struct('S0')));
    const sizer = new Sizer(table(...decls));
    expect(sizer.layoutOf(struct('S0'))).toBe(undefined);
    expect(sizer.layoutOf(arrayT(struct('S5'), 2))).toBe(undefined);
    expect(sizer.structsMeasured).toBe(0);
  });

  it('skips a struct that the module does not declare', () => {
    expect(new Sizer(table(decl('A', struct('Missing')))).layoutOf(struct('A'))).toBe(undefined);
  });
});
