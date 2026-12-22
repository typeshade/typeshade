import { describe, expect, it } from 'bun:test';
import { inheritDeclaredNames, moduleDeclaredNames } from './declared-names.js';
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

  it('returns the spellings of an extern', () => {
    const m = {
      funcs: [],
      bindings: [],
      consts: [],
      structs: [],
      externs: [
        { name: 'gain', spelling: { wgsl: 'gain_w', glsl: 'gain_g' } },
        { name: 'bias', spelling: { glsl: 'bias_g' } },
        { name: 'plain' },
      ],
    } as unknown as ModuleDecl;
    expect([...moduleDeclaredNames(m)].sort()).toEqual([
      'bias',
      'bias_g',
      'gain',
      'gain_g',
      'gain_w',
      'plain',
    ]);
  });

  it('carries the names of the module a view was cut from', () => {
    const whole = {
      funcs: [
        { name: 'helper0', params: [], ret: f32T, body: [] },
        { name: 'entry0', params: [], ret: f32T, body: [] },
      ],
      bindings: [],
      consts: [],
      structs: [],
    } as unknown as ModuleDecl;
    const view = { ...whole, funcs: [whole.funcs[1]!] };
    expect(moduleDeclaredNames(view).has('helper0')).toBe(false);
    inheritDeclaredNames(whole, view);
    expect([...moduleDeclaredNames(view)].sort()).toEqual(['entry0', 'helper0']);
  });

  it('passes inherited names on through a chain of views', () => {
    const whole = {
      funcs: [{ name: 'helper0', params: [], ret: f32T, body: [] }],
      bindings: [],
      consts: [],
      structs: [],
    } as unknown as ModuleDecl;
    const first = { ...whole, funcs: [] };
    const second = { ...first };
    inheritDeclaredNames(whole, first);
    inheritDeclaredNames(first, second);
    expect(moduleDeclaredNames(second).has('helper0')).toBe(true);
  });

  it('keeps a module that inherits from itself unchanged', () => {
    const m = { funcs: [], bindings: [], consts: [], structs: [] } as unknown as ModuleDecl;
    inheritDeclaredNames(m, m);
    expect(moduleDeclaredNames(m).size).toBe(0);
  });
});
