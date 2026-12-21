import { describe, expect, it } from 'bun:test';
import { TEXTURE_FORMATS } from './format-table.js';

const rowOf = (name: string) => {
  const r = TEXTURE_FORMATS.get(name);
  if (r === undefined) throw new Error(`no row for ${name}`);
  return r;
};

describe('TEXTURE_FORMATS follows the WebGPU texture format capability tables', () => {
  it('takes the 16-bit normalized formats as unfilterable and multisampled, behind texture-formats-tier1', () => {
    for (const name of [
      'r16unorm',
      'r16snorm',
      'rg16unorm',
      'rg16snorm',
      'rgba16unorm',
      'rgba16snorm',
    ]) {
      expect(rowOf(name)).toEqual({
        binds: ['unfilterable-float'],
        multisample: true,
        feature: 'texture-formats-tier1',
      });
    }
  });

  it('marks multisampling where a core device has it', () => {
    for (const name of [
      'r8unorm',
      'rgba8unorm',
      'bgra8unorm',
      'r16float',
      'rgba16float',
      'r32float',
      'r8uint',
      'rgba16sint',
      'rgb10a2uint',
    ]) {
      expect(rowOf(name).multisample).toBe(true);
    }
    for (const name of [
      'r8snorm',
      'rgba8snorm',
      'r32uint',
      'r32sint',
      'rg32float',
      'rgba32float',
      'rgba32uint',
      'rg11b10ufloat',
    ]) {
      expect(rowOf(name).multisample).toBeUndefined();
    }
  });

  it('takes the 32-bit float formats as unfilterable without float32-filterable', () => {
    for (const name of ['r32float', 'rg32float', 'rgba32float']) {
      expect(rowOf(name).binds).toEqual(['unfilterable-float']);
    }
  });

  it('marks every depth or stencil format as multisampled', () => {
    for (const name of [
      'stencil8',
      'depth16unorm',
      'depth24plus',
      'depth24plus-stencil8',
      'depth32float',
      'depth32float-stencil8',
    ]) {
      expect(rowOf(name)).toMatchObject({ multisample: true, depthStencil: true });
    }
  });
});
