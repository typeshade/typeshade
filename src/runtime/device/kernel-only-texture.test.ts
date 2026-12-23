import { describe, expect, it } from 'bun:test';
import { CPU_MEMORY, cpuFormatGap, cpuFormatNames } from '../../core/cpu-texture.js';
import { isCpuTexture } from '../../core/cpu-texture-brand.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { createDevice, type Device } from '../device.js';

const TIERS: readonly (readonly [string, () => Promise<Device>])[] = [
  ['cpu', () => createDevice({ prefer: ['cpu'] })],
  ['webgl2', () => createDevice({ device: fakeGl().gl })],
];

describe.each(TIERS)('device.texture() right after createDevice() on %s', (tier, open) => {
  it('makes a kernel-only or frame-held texture at once, and refuses one none holds', async () => {
    const device = await open();
    try {
      const made = device.texture({ size: [2, 2], format: 'rgba8snorm' });
      expect(made.format).toBe('rgba8snorm');
      expect(isCpuTexture(made)).toBe(tier === 'cpu');
      expect(() => device.texture({ size: [2, 2], format: 'r16unorm' })).toThrow(
        tier === 'cpu'
          ? `.texture(): ${cpuFormatGap('r16unorm')}.`
          : `.texture(): a r16unorm texture is not supported yet on the webgl2 tier (Rule 11.11); a kernel call holds it in CPU memory, which holds ${cpuFormatNames()}.`,
      );
    } finally {
      await device.dispose();
    }
  });
});

describe('a frame-held texture of the CPU tier', () => {
  it('is read in place by a kernel call', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const texture = device.texture({ size: [2, 2], format: 'rgba8unorm' });
      expect(CPU_MEMORY in texture).toBe(true);
    } finally {
      await device.dispose();
    }
  });
});

describe.each([
  ['cpu', 'rgba8snorm', () => createDevice({ prefer: ['cpu'] })],
  ['webgl2', 'r16unorm', () => createDevice({ device: fakeGl().gl })],
] as const)('device.texture() after dispose() on %s', (_tier, format, open) => {
  it('refuses a format that frames do not hold as a disposed device does', async () => {
    const device = await open();
    await device.dispose();
    expect(() => device.texture({ size: [2, 2], format })).toThrow(
      /^Device #\d+\.texture\(\): this Device was disposed\. Make a new one with createDevice\(\)\.$/,
    );
  });
});
