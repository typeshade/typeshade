// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import type { StructDecl } from '../../../core/ir/nodes.js';
import { f32T, type ShaderType } from '../../../core/ir/types.js';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { agreesWithJavaScript, textureEntry } from '../../../testing/texture-programs.js';
import { ValueTypes } from './value-types.js';

const handle: ShaderType = { kind: 'texture', dim: '2d', elem: 'f32' };
const struct = (name: string): ShaderType => ({ kind: 'struct', name });
const DECLS: StructDecl[] = [
  {
    name: 'Pair',
    fields: [
      { name: 'a', type: handle },
      { name: 'b', type: handle },
    ],
  },
  {
    name: 'Both',
    fields: [
      { name: 'p', type: struct('Pair') },
      { name: 'k', type: f32T },
    ],
  },
];
const typesOf = (): ValueTypes =>
  new ValueTypes(DECLS, { reserved: new Set(['Pair', 'Both']), valueStructs: new Map() });

describe('the values that are left of an object that holds textures', () => {
  it('are none where it holds textures alone, and no struct is made', () => {
    const types = typesOf();
    expect(types.valueOf(struct('Pair'))).toBeUndefined();
    expect(types.valueOf({ kind: 'array', elem: struct('Pair'), size: 2 })).toBeUndefined();
    expect(types.made.size).toBe(0);
  });

  it('have no field for a part that holds textures alone', () => {
    const types = typesOf();
    types.valueOf(struct('Both'));
    expect([...types.made.values()].map(({ fields }) => fields.map((f) => f.name))).toEqual([
      ['k'],
    ]);
  });

  it('give no empty struct to the text', () => {
    const source = textureEntry(
      'const b: Both = { p: { a: tex, b: tex2 }, k: 2. }; out[0] = low(b, 1.) + low({ p: b.p, k: 3. }, 2.);',
      `interface Pair { a: RW; b: RW; }
interface Both { p: Pair; k: f32; }
function low(s: Both, v: f32): f32 { let r = v; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + rd(s.p.b, 0) * s.k; if (r > 50.) { return r; } } return r; }`,
    );
    expect(emitModuleAt(agreesWithJavaScript(source), 'O0')).not.toMatch(/struct \w+ \{\s*\}|Pair/);
  });
});
