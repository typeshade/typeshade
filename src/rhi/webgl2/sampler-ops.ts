import type { RhiSampler, RhiSamplerDesc } from '../rhi.js';
import type { GL } from './types.js';
import { compareOf } from './draw-state.js';
import { GlSampler } from './handles.js';

const MIP_MIN_FILTER = {
  'nearest nearest': 'NEAREST_MIPMAP_NEAREST',
  'linear nearest': 'LINEAR_MIPMAP_NEAREST',
  'nearest linear': 'NEAREST_MIPMAP_LINEAR',
  'linear linear': 'LINEAR_MIPMAP_LINEAR',
} as const;

function fill(gl: GL, s: WebGLSampler, min: number, desc: RhiSamplerDesc): void {
  const filter = (f: string): number => (f === 'nearest' ? gl.NEAREST : gl.LINEAR);
  const wrap = (a: string): number =>
    a === 'repeat' ? gl.REPEAT : a === 'mirror-repeat' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
  gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, min);
  gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter(desc.magFilter));
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, wrap(desc.addressModeU));
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, wrap(desc.addressModeV));
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_R, wrap(desc.addressModeW));
  gl.samplerParameterf(s, gl.TEXTURE_MIN_LOD, desc.lodMinClamp ?? 0);
  gl.samplerParameterf(s, gl.TEXTURE_MAX_LOD, desc.lodMaxClamp ?? 32);
  if (desc.compare !== undefined) {
    gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, compareOf(gl, desc.compare));
  }
}

export function createGlSampler(
  gl: GL,
  handles: WeakMap<object, object>,
  desc: RhiSamplerDesc,
): RhiSampler {
  const min = desc.lodMinClamp ?? 0;
  const max = desc.lodMaxClamp ?? 32;
  if (!(min >= 0) || !(max >= 0) || min > max)
    throw new TypeError(
      `A sampler's lodMinClamp (${String(min)}) and lodMaxClamp (${String(max)}) must be numbers from 0 up, with the minimum not above the maximum.`,
    );
  const plain = gl.createSampler()!;
  fill(gl, plain, desc.minFilter === 'nearest' ? gl.NEAREST : gl.LINEAR, desc);
  const pair = `${desc.minFilter} ${desc.mipmapFilter}` as keyof typeof MIP_MIN_FILTER;
  const handle = new GlSampler(plain, () => {
    const mip = gl.createSampler()!;
    fill(gl, mip, gl[MIP_MIN_FILTER[pair]], desc);
    return mip;
  });
  handles.set(plain, handle);
  return handle;
}
