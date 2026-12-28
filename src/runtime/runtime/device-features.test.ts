// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { loadForm, wholeForm } from '../../core/load-form.js';
import type { Pack } from '../../core/manifest-types.js';
import type { RhiDevice } from '../../rhi/rhi.js';
import { checkDeviceFeatures } from './device-features.js';

const FALLBACK = { wgsl: 'fallback', bindings: [1], entries: [2] };
const WHOLE = {
  wgsl: 'native',
  glsl: { vertex: 'v', fragment: 'f' },
  bindings: [],
  entries: [],
  features: [],
  optionalFeatures: ['atomic-vec2u-min-max'],
  atomicFallback: FALLBACK,
  gl: { draws: {} },
} as unknown as Pack;
const LACKING = {
  backend: 'webgpu',
  caps: { hasFeature: () => false },
} as unknown as RhiDevice;

describe('the copy that a device without the feature loads (changes 0194, 0223)', () => {
  it('holds every field of a whole manifest, with the fallback form in place', () => {
    const copy = checkDeviceFeatures(WHOLE, LACKING);
    expect(copy).toEqual({ ...WHOLE, ...FALLBACK } as unknown as Pack);
    expect(Object.keys(copy)).toEqual(Object.keys(WHOLE));
  });

  it.each([
    ['a plain', (p: Pack) => p],
    ['a frozen', (p: Pack) => Object.freeze(p)],
    ['a proxied', (p: Pack) => new Proxy(p, {})],
  ])('follows %s load form: it refuses the GLSL, and then gives it', (_how, hold) => {
    const own = loadForm({ ...WHOLE, gl: 0, glsl: 0 } as unknown as Pack, 'a.shade.ts');
    const light = hold(own);
    const copy = checkDeviceFeatures(light, LACKING);
    expect(copy).not.toBe(light);
    expect(copy.wgsl).toBe('fallback');
    expect(Object.keys(copy)).toEqual(Object.keys(WHOLE));
    expect(() => copy.gl).toThrow('"gl" of a.shade.ts is not in this page');
    expect(() => copy.glsl).toThrow('"glsl" of a.shade.ts is not in this page');
    wholeForm(own, { gl: WHOLE.gl, glsl: WHOLE.glsl });
    expect({ ...copy }).toEqual({ ...WHOLE, ...FALLBACK } as unknown as Pack);
  });
});
