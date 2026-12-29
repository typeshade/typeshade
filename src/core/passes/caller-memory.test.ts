import { describe, expect, it } from 'bun:test';
import { f32T, vec4fT, type ShaderType } from '../ir/types.js';
import { namesCallerMemory, structsWithHandles } from './caller-memory.js';

const struct: ShaderType = { kind: 'struct', name: 'S' };
const fixed: ShaderType = { kind: 'array', elem: f32T, size: 2 };

describe('namesCallerMemory', () => {
  it.each<readonly [string, ShaderType]>([
    [
      'a storage texture',
      { kind: 'storage-texture', dim: '2d', format: 'rgba8unorm', access: 'write' },
    ],
    ['an array with no size', { kind: 'array', elem: f32T }],
    ['a Set', { kind: 'collection', key: f32T } as unknown as ShaderType],
    ['an atomic', { kind: 'atomic', elem: 'u32' }],
    ['a sampler', { kind: 'sampler' }],
  ])('holds for %s with no mode', (_name, type) => {
    expect(namesCallerMemory({ name: 'p', type })).toBe(true);
  });

  it.each<readonly [string, ShaderType]>([
    ['a scalar', f32T],
    ['a vector', vec4fT],
    ['a struct', struct],
    ['an array with a size', fixed],
  ])('holds for %s only where the mode is inout', (_name, type) => {
    expect(namesCallerMemory({ name: 'p', type })).toBe(false);
    expect(namesCallerMemory({ name: 'p', type, mode: 'inout' })).toBe(true);
  });
});

describe('structsWithHandles', () => {
  it('finds a struct in a struct, in any order of the declarations', () => {
    const named = (name: string): ShaderType => ({ kind: 'struct', name });
    const field = (type: ShaderType) => [{ name: 'f', type }];
    const structs = [
      { name: 'Outer', fields: field({ kind: 'array', elem: named('Middle'), size: 2 }) },
      { name: 'Middle', fields: field(named('Inner')) },
      { name: 'Inner', fields: field({ kind: 'sampler' }) },
      { name: 'Plain', fields: field(f32T) },
    ];
    expect([...structsWithHandles(structs)].sort()).toEqual(['Inner', 'Middle', 'Outer']);
  });
});
