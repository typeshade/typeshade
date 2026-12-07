import { describe, expect, it } from 'vitest';
import { moduleDeclaredNames } from './declared-names.js';
import type { ModuleDecl } from './nodes.js';
import { f32T } from './types.js';

describe('moduleDeclaredNames', () => {
  it('returns the names of every kind of module-level declaration', () => {
    const m = {
      funcs: [{ name: 'fn0', params: [], ret: f32T, body: [] }],
      bindings: [{ name: 'bind0' }],
      consts: [{ name: 'const0' }],
      structs: [{ name: 'Struct0' }],
      vars: [{ name: 'var0' }],
      externs: [{ name: 'extern0' }],
      overrides: [{ name: 'override0' }],
    } as unknown as ModuleDecl;
    expect([...moduleDeclaredNames(m)].sort()).toEqual([
      'Struct0',
      'bind0',
      'const0',
      'extern0',
      'fn0',
      'override0',
      'var0',
    ]);
  });

  it('accepts a module without the optional declaration lists', () => {
    const m = { funcs: [], bindings: [], consts: [], structs: [] } as unknown as ModuleDecl;
    expect(moduleDeclaredNames(m).size).toBe(0);
  });
});
