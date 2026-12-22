import { describe, expect, it } from 'bun:test';
import { SAMPLER_DEFAULTS, samplerStateOf } from './sampler-state.js';

describe('a sampler member that is present with the value undefined reads as absent', () => {
  it('takes the default of each member, and has no compare key', () => {
    const state = samplerStateOf({
      magFilter: undefined,
      minFilter: undefined,
      mipmapFilter: undefined,
      addressModeU: undefined,
      addressModeV: undefined,
      addressModeW: undefined,
      lodMinClamp: undefined,
      lodMaxClamp: undefined,
      maxAnisotropy: undefined,
      compare: undefined,
      format: undefined,
    });
    expect(state).toStrictEqual(SAMPLER_DEFAULTS);
    expect(Object.keys(state)).toEqual(Object.keys(SAMPLER_DEFAULTS));
  });

  it('keeps a member that is set, over an undefined one', () => {
    expect(samplerStateOf({ magFilter: 'linear', minFilter: undefined })).toStrictEqual({
      ...SAMPLER_DEFAULTS,
      magFilter: 'linear',
    });
  });
});
