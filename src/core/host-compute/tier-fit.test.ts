import { describe, expect, it } from 'bun:test';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import type { ComputeEntry } from '../host-entry.js';
import type { CallOwner } from '../owner.js';
import { entryTierFit } from './tier-fit.js';

describe('the WebGL2 tier of a compute entry', () => {
  const entry = { name: 'scale', gl: {} } as unknown as ComputeEntry;

  it('fits a live context, and leaves a lost one to the next tier by its reason (#2718)', async () => {
    const fake = fakeGl();
    const owner = { gl: () => fake.gl } as unknown as CallOwner;
    expect(await entryTierFit(entry, owner, 'webgl2')).toEqual({ tier: 'webgl2', gl: fake.gl });
    fake.lose();
    expect(await entryTierFit(entry, owner, 'webgl2')).toEqual({
      why: 'its WebGL2 context was lost',
    });
  });
});
