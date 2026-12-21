import { describe, expect, it } from 'bun:test';
import { COMPRESSION_FEATURES as CALL_FEATURES } from '../../core/host-entry/request-device.js';
import { COMPRESSED_FORMATS, COMPRESSION_FEATURES, compressedFormatOf } from './formats.js';

describe('the compressed format table', () => {
  it('names the three features that the call layer requests', () => {
    expect([...CALL_FEATURES]).toEqual([...COMPRESSION_FEATURES]);
  });

  it('holds the 52 names of WebGPU, each once, with its family and feature', () => {
    expect(COMPRESSED_FORMATS).toHaveLength(52);
    expect(new Set(COMPRESSED_FORMATS.map((f) => f.name)).size).toBe(52);
    const count = (family: string) => COMPRESSED_FORMATS.filter((f) => f.family === family).length;
    expect([count('bc'), count('etc2'), count('astc')]).toEqual([14, 10, 28]);
    for (const f of COMPRESSED_FORMATS) expect(f.feature).toBe(`texture-compression-${f.family}`);
  });

  it.each([
    ['bc1-rgba-unorm', 4, 4, 8],
    ['bc1-rgba-unorm-srgb', 4, 4, 8],
    ['bc2-rgba-unorm', 4, 4, 16],
    ['bc3-rgba-unorm-srgb', 4, 4, 16],
    ['bc4-r-snorm', 4, 4, 8],
    ['bc5-rg-unorm', 4, 4, 16],
    ['bc6h-rgb-float', 4, 4, 16],
    ['bc7-rgba-unorm', 4, 4, 16],
    ['etc2-rgb8unorm', 4, 4, 8],
    ['etc2-rgb8a1unorm-srgb', 4, 4, 8],
    ['etc2-rgba8unorm', 4, 4, 16],
    ['eac-r11unorm', 4, 4, 8],
    ['eac-rg11snorm', 4, 4, 16],
    ['astc-4x4-unorm', 4, 4, 16],
    ['astc-5x4-unorm-srgb', 5, 4, 16],
    ['astc-8x5-unorm', 8, 5, 16],
    ['astc-10x8-unorm', 10, 8, 16],
    ['astc-12x12-unorm-srgb', 12, 12, 16],
  ])('gives %s a block of %ix%i texels in %i bytes', (name, bw, bh, bytes) => {
    const f = compressedFormatOf(name)!;
    expect([f.blockWidth, f.blockHeight, f.blockBytes]).toEqual([bw, bh, bytes]);
  });

  it('knows no uncompressed format', () => {
    expect(compressedFormatOf('rgba8unorm')).toBeUndefined();
    expect(compressedFormatOf('depth32float')).toBeUndefined();
  });
});
