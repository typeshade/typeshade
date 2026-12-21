// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { beforeAll, describe, expect, it } from 'bun:test';
import { mock } from 'bun:test';

mock.module('../core/cpu-in-build.js', () => ({ CPU_IN_BUILD: false }));

let createDevice: typeof import('./device.js').createDevice;
beforeAll(async () => {
  ({ createDevice } = await import('./device.js'));
});

describe('createDevice in a build with no CPU tier (change 0195, Rule 11.11)', () => {
  it('skips a prefer that names only the CPU tier, with the reason, and opens none', async () => {
    await expect(createDevice({ prefer: ['cpu'] })).rejects.toThrow(
      'createDevice(): no tier of prefer opened (cpu: not in this build).',
    );
  });

  it('records the skip beside the reason of each other tier it tried', async () => {
    await expect(createDevice({ prefer: ['webgl2', 'cpu'] })).rejects.toThrow(
      /no tier of prefer opened \(cpu: not in this build; webgl2: there is no WebGL2 context\)/,
    );
  });

  it('still refuses a name that is no tier', async () => {
    await expect(createDevice({ prefer: ['gpu' as 'cpu'] })).rejects.toThrow('is not a tier');
  });

  it('lists no CPU tier for a device opened on the context of the host', async () => {
    const { HOST_GL_TIERS } = await import('./device/host-gl.js');
    expect(HOST_GL_TIERS).toEqual(['webgl2']);
  });
});
