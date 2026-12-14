import { describe, expect, it } from 'vitest';
import { compile } from '../compiler/ts/compile.js';
import { wgslBackend } from './backends/wgsl.js';
import { emitModule } from './emit.js';
import { reflectModule } from './reflect/module.js';

const SOURCE =
  '"use typeshade"\n@fragment export function fs(): vec4 { const a: f64 = f64(1.) / f64(3.); return vec4(f32(a), 0., 0., 1.) }\n';

describe('an undefined emit option is an absent one', () => {
  const { module } = compile(SOURCE);

  it('emitModule gives the same text', () => {
    expect(emitModule(module, wgslBackend, { plugins: undefined, fp64Flavor: undefined })).toBe(
      emitModule(module, wgslBackend),
    );
    expect(emitModule(module, wgslBackend, { fp64Flavor: 'integer' })).not.toBe(
      emitModule(module, wgslBackend),
    );
  });

  it('reflectModule gives the same reflection', () => {
    expect(reflectModule(module, { fp64Flavor: undefined })).toEqual(
      reflectModule(module, undefined),
    );
  });
});
