import { describe, expect, it } from 'bun:test';
import { emitConst, emitFuncs, emitModule, emitStruct, wgslBackend, wgslType } from './wgsl.js';
import { f32T, fn, module, u32T, f64T, vec3f64T, mat2f64T, boolT, vec3fT } from '../ir/index.js';
import type { ConstDecl, FuncDecl, ModuleDecl, ShaderType, StructDecl } from '../ir/index.js';

const code = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (e) {
    return (e as { code?: string }).code ?? 'no-code';
  }
  return undefined;
};

const boolConst = (wgslValue: number): ConstDecl => ({
  name: 'FLAG',
  type: boolT,
  wgslValue,
  cpuValue: wgslValue,
});

const noop = fn('noop', { x: f32T }, f32T, (p, b) => {
  b.ret(p.x);
});

describe('wgslType refuses a pre-lowering type', () => {
  it('f64, vec64 and a matrix of f64 raise SD0040', () => {
    expect(code(() => wgslType(f64T))).toBe('SD0040');
    expect(code(() => wgslType(vec3f64T))).toBe('SD0040');
    expect(code(() => wgslType(mat2f64T))).toBe('SD0040');
  });
  it('a Map or a Set parameter is not a WGSL type', () => {
    const collection: ShaderType = { kind: 'collection', key: 'u32' };
    expect(() => wgslType(collection)).toThrow(/not a WGSL type/);
  });
});

describe('wgslType spells a texture per dim', () => {
  it('spells every sampled dim with underscores', () => {
    const spell = (dim: 'cube-array' | '2d-array' | '2d-ms' | '2d' | 'cube' | '3d' | '1d') =>
      wgslType({ kind: 'texture', dim, elem: 'f32' } as ShaderType);
    expect(spell('2d-array')).toBe('texture_2d_array<f32>');
    expect(spell('2d-ms')).toBe('texture_multisampled_2d<f32>');
    expect(spell('2d')).toBe('texture_2d<f32>');
    expect(spell('cube')).toBe('texture_cube<f32>');
    expect(spell('3d')).toBe('texture_3d<f32>');
    expect(spell('1d')).toBe('texture_1d<f32>');
    expect(spell('cube-array')).toBe('texture_cube_array<f32>');
  });
  it('spells a storage texture with its format and access in the type', () => {
    expect(
      wgslType({ kind: 'storage-texture', dim: '2d-array', format: 'rgba8unorm', access: 'write' }),
    ).toBe('texture_storage_2d_array<rgba8unorm, write>');
    expect(
      wgslType({ kind: 'storage-texture', dim: '2d', format: 'rgba8unorm', access: 'write' }),
    ).toBe('texture_storage_2d<rgba8unorm, write>');
  });
  it('spells a depth texture without an element type', () => {
    expect(wgslType({ kind: 'depth-texture', dim: '2d-ms' })).toBe('texture_depth_multisampled_2d');
  });
});

describe('a bool constant that arrives as a number', () => {
  it('spells 1 as true and 0 as false', () => {
    expect(emitConst(boolConst(1))).toBe('const FLAG: bool = true;');
    expect(emitConst(boolConst(0))).toBe('const FLAG: bool = false;');
  });
  it('refuses any other number with SD0017, NaN included', () => {
    expect(code(() => emitConst(boolConst(2)))).toBe('SD0017');
    expect(code(() => emitConst(boolConst(Number.NaN)))).toBe('SD0017');
  });
});

describe('emitStruct field attributes', () => {
  it('writes @align, then @size, then the attribute, then the name', () => {
    const s: StructDecl = {
      name: 'S',
      fields: [{ name: 'a', type: f32T, align: 16, size: 32, attr: '@location(0)' }],
    } as StructDecl;
    expect(emitStruct(s)).toBe('struct S {\n  @align(16) @size(32) @location(0) a: f32,\n}');
  });
  it('writes a field nothing padded with no layout attribute', () => {
    const s: StructDecl = { name: 'S', fields: [{ name: 'a', type: u32T }] } as StructDecl;
    expect(emitStruct(s)).toBe('struct S {\n  a: u32,\n}');
  });
});

describe('the directive header', () => {
  it('writes diagnostic lines before the sorted enable lines', () => {
    const m = {
      ...module({ enables: ['subgroups', 'f16'], funcs: [noop] }),
      diagnostics: [{ severity: 'off', rule: 'derivative_uniformity' }],
    } as ModuleDecl;
    expect(wgslBackend.modulePreamble!(m)).toBe(
      'diagnostic(off, derivative_uniformity);\nenable f16;\nenable subgroups;',
    );
  });
  it('writes nothing for a module that needs nothing', () => {
    expect(wgslBackend.modulePreamble!(module({ funcs: [noop] }))).toBe('');
    expect(emitModule(module({ funcs: [noop] }))).not.toMatch(/^(enable|requires|diagnostic)/m);
  });
});

describe('a non-scalar constant with no valueExpr', () => {
  it('is refused with SD0017', () => {
    const c: ConstDecl = { name: 'K', type: vec3fT, wgslValue: 1, cpuValue: 1 };
    expect(code(() => emitConst(c))).toBe('SD0017');
  });
});

describe('a kernel function', () => {
  it('is not emitted', () => {
    const kernel = { ...noop, name: 'hostSide', kernel: true } as FuncDecl;
    const wgsl = emitFuncs([kernel, fn('kept', { x: f32T }, f32T, (p, b) => b.ret(p.x))]);
    expect(wgsl).not.toContain('hostSide');
    expect(wgsl).toContain('fn kept(');
  });
});
