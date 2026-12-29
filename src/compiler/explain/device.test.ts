import { describe, expect, it } from 'bun:test';
import { deviceOf } from './device.js';

describe('the device of a renderer string of ANGLE', () => {
  it('is the name between the vendor and Direct3D 11', () => {
    const device = (name: string, id: string) =>
      deviceOf(`ANGLE (Vendor, ${name}${id} Direct3D11 vs_5_0 ps_5_0, D3D11)`);
    expect(device('NVIDIA GeForce RTX 2080', ' (0x00001E87)')).toBe('NVIDIA GeForce RTX 2080');
    expect(device('Microsoft Basic Render Driver', ' (0x0000008C)')).toBe(
      'Microsoft Basic Render Driver',
    );
    expect(device('A card with no id', '')).toBe('A card with no id');
  });

  it('is the whole string of another renderer', () => {
    expect(deviceOf('ANGLE (Intel, Mesa, OpenGL 4.6)')).toBe('ANGLE (Intel, Mesa, OpenGL 4.6)');
  });
});
