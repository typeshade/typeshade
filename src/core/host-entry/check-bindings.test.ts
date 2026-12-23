import { describe, expect, it } from 'bun:test';
import type { DrawBinding, EntryBinding } from '../host-entry.js';
import { checkBindings, packed } from './check-bindings.js';

const guard = { name: '_fp64', s: 'texture_2d<f32>', space: 'texture', guard: true };
const e = { name: 'main', bindings: [guard as unknown as DrawBinding] };

describe('the _fp64 guard of an entry', () => {
  it('is not asked of the host, and is not a binding the host can name', () => {
    expect(() => checkBindings(e, {})).not.toThrow();
    expect(() => checkBindings(e, { _fp64: 1 })).toThrow(
      'main(): the entry reaches no binding "_fp64"; it takes none.',
    );
  });
});

describe('a sampler the host leaves out', () => {
  it('is linear filtering and clamping', () => {
    const sampler = { name: 's', s: 'sampler', space: 'sampler' };
    const entry = { name: 'main', bindings: [sampler as unknown as DrawBinding] };
    expect(checkBindings(entry, {}).samplers.get('s')).toEqual({
      filter: 'linear',
      address: 'clamp',
    });
  });
});

describe('a uniform packed for the GPU', () => {
  it('is padded to a multiple of 16 bytes', () => {
    const uniform = { space: 'uniform', writes: false, layout: { k: 's', t: 'f32' } };
    expect(packed(uniform as unknown as EntryBinding, 1).byteLength).toBe(16);
  });
});
