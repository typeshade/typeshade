// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { agreesWithJavaScript, RW, textureEntry } from '../../../testing/texture-programs.js';
import { buildManifest } from '../../manifest.js';
import type { ShaderType } from '../../ir/types.js';
import { callWrites, fnWrites } from '../effects.js';
import { mayBeOne, memoryOf } from './shared-memory.js';

const texture = (format: string, access: 'read' | 'write' | 'read_write'): ShaderType =>
  ({ kind: 'storage-texture', dim: '2d', format, access }) as ShaderType;

describe('two names of one kind of memory', () => {
  const memory = memoryOf(texture('r32float', 'read_write'))!;
  const name = (at: string, isBinding: boolean) => ({ name: at, memory, isBinding });

  it('may be one, unless both are bindings', () => {
    expect(mayBeOne(name('a', false), name('b', false))).toBe(true);
    expect(mayBeOne(name('a', false), name('tex', true))).toBe(true);
    expect(mayBeOne(name('tex', true), name('tex2', true))).toBe(false);
    expect(mayBeOne(name('tex', true), name('tex', true))).toBe(true);
  });

  it('may be one texture that is read as a sampled one and stored through a storage one', () => {
    const sampled: ShaderType[] = [
      { kind: 'texture', dim: '2d', elem: 'f32' },
      { kind: 'depth-texture', dim: '2d' },
    ] as ShaderType[];
    const collection = memoryOf({ kind: 'collection', key: 'u32' })!;
    for (const type of sampled) {
      const read = { name: 's', memory: memoryOf(type)!, isBinding: false };
      expect(mayBeOne(read, name('a', false))).toBe(true);
      expect(mayBeOne(name('tex', true), read)).toBe(true);
      expect(mayBeOne({ ...read, isBinding: true }, name('tex', true))).toBe(false);
      expect(mayBeOne(read, { name: 'm', memory: collection, isBinding: false })).toBe(false);
    }
  });

  it('is told by the type without the access, and never for a sampler', () => {
    expect(memoryOf(texture('r32float', 'write'))).toEqual(memory);
    expect(memoryOf(texture('rgba8unorm', 'write'))).not.toEqual(memory);
    expect(memoryOf({ kind: 'sampler' })).toBeUndefined();
  });
});

describe('a texture that two names give a function is read before and after a store', () => {
  it.each([
    [
      'two parameters',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { return rd(a, 0) * 10. + wr(b, 0, 5.); }',
    ],
    [
      'the store first',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { return wr(a, 0, 5.) * 10. + rd(b, 0); }',
    ],
    [
      'a parameter and a binding that it is',
      'out[0] = g(tex);',
      'function g(a: RW): f32 { return rd(tex, 0) * 10. + wr(a, 0, 5.); }',
    ],
    [
      'a binding and a parameter that is it',
      'out[0] = g(tex);',
      'function g(a: RW): f32 { return rd(a, 0) * 10. + wr(tex, 0, 5.); }',
    ],
    [
      'a load that the function writes itself',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { return textureLoad(a, vec2u(0, 0)).x * 10. + wr(b, 0, 5.); }',
    ],
    [
      'an inner function',
      'const g = (a: RW, b: RW): f32 => rd(a, 0) * 10. + wr(b, 0, 5.); out[0] = g(tex, tex);',
      '',
    ],
    [
      'a texture that an inner function captures',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { const h = (v: f32): f32 => wr(b, 0, v); return rd(a, 0) * 10. + h(5.); }',
    ],
    [
      'equal loads around a store',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { const x = rd(a, 0); wr(b, 0, 5.); return x * 10. + rd(a, 0); }',
    ],
    [
      'a loop',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { let r = 0.; for (let i = 0; i < 3; i++) { r += rd(a, 0); wr(b, 0, r); } return r; }',
    ],
    [
      'elements of a list',
      'out[0] = g(tex, tex);',
      'function g(a: RW, b: RW): f32 { const l = [a, b]; return rd(l[0], 0) * 10. + wr(l[1], 0, 5.); }',
    ],
  ])('%s', (_name, main, before) => {
    agreesWithJavaScript(textureEntry(main, before));
  });
});

describe('a function that only names bindings', () => {
  it('keeps two bindings apart', () => {
    const { module } = bothTake(
      textureEntry(
        'out[0] = rd(tex, 0) + wr(tex2, 0, 5.) + g(tex2);',
        'function g(tex: RW): f32 { return wr(tex, 1, 2.); }',
      ),
    ).result;
    const store = { op: 'varref', name: 'tex2', type: texture('r32float', 'read_write') } as const;
    const call = { op: 'call', fn: 'textureStore', args: [store], type: { kind: 'void' } } as const;
    const written = callWrites(call, fnWrites(module));
    expect(module.bindings.map((b) => b.name).filter((n) => written.has(n))).toEqual(['tex2']);
  });
});

describe('a store through a part of an object', () => {
  it('writes each name that may be the texture', () => {
    const { module } = bothTake(
      textureEntry('out[0] = 1.;', 'function put(s: S, a: RW): void { wr(s.t, 0, rd(a, 0)); }'),
    ).result;
    const [store] = module.funcs.find((f) => f.name === 'put')!.body;
    if (store?.s !== 'call' || store.expr.op !== 'call') throw new Error('no call');
    const written = callWrites(store.expr, fnWrites(module));
    expect(['tex', 'tex2', 'tex3', 'a', 's', 'out'].filter((n) => written.has(n))).toEqual([
      'tex',
      'tex2',
      'tex3',
      'a',
      's',
    ]);
  });
});

describe('a store through a name that the module does not have yet', () => {
  it('writes each name that may be the texture, since a pass may add a name', () => {
    const { module } = bothTake(textureEntry('out[0] = rd(tex, 0);')).result;
    const added = {
      op: 'varref',
      name: '_added',
      type: texture('r32float', 'read_write'),
    } as const;
    const store = {
      op: 'call',
      fn: 'textureStore',
      args: [added],
      type: { kind: 'void' },
    } as const;
    const written = callWrites(store, fnWrites(module));
    expect(module.bindings.map((b) => b.name).filter((n) => written.has(n))).toEqual([
      'tex',
      'tex2',
      'tex3',
    ]);
  });
});

describe('the manifest', () => {
  it('marks each binding that a store through a part of an object may write', () => {
    const { module } = bothTake(
      textureEntry(
        'out[0] = 1.;',
        `declare const other: texture_storage_2d<"rgba8unorm", "write">;
function put(l: array<RW, 2>): void { textureStore(l[1], vec2u(0, 0), vec4(1.)); }
@compute([1]) export function second(): void { out[0] = 2.; }`,
      ),
    ).result;
    expect(buildManifest(module).entries.map((e) => e.name)).toEqual(['second', 'main']);
    const { outside } = fnWrites(module).get('put')!;
    expect(module.bindings.map((b) => b.name).filter((n) => outside.has(n))).toEqual([
      'tex',
      'tex2',
      'tex3',
    ]);
    expect(RW).toContain('r32float');
  });
});
