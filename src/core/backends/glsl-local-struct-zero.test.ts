import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from './glsl.js';
import { keepVars } from '../testing/keep-vars.js';
import { f32T } from '../ir/index.js';
import type { ModuleDecl, ShaderType } from '../ir/index.js';

const pair = { kind: 'struct', name: 'Pair' } as ShaderType;
const module: ModuleDecl = {
  consts: [],
  structs: [
    {
      name: 'Pair',
      fields: [
        { name: 'a', type: f32T },
        { name: 'b', type: f32T },
      ],
    },
  ],
  bindings: [],
  funcs: [
    {
      name: 'h',
      params: [],
      ret: f32T,
      body: [
        { s: 'var', name: 'p', type: pair },
        {
          s: 'return',
          expr: {
            op: 'member',
            type: f32T,
            base: { op: 'varref', type: pair, name: 'p' },
            field: 'a',
          },
        },
      ],
    },
  ],
};

describe('a local struct with no initializer starts at the zero that lists its fields', () => {
  it('spells the zero of the struct from the structs of the module', () => {
    const text = keepVars(() => emitGlslModule(module))();
    expect(text).toContain('Pair p = Pair(0.0, 0.0);');
  });
});
