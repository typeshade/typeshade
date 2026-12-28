import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { wgslBackend } from './backends/wgsl.js';
import { emitModule, type EmitPlugin } from './emit.js';
import { emitIdentity } from './emit-identity.js';
import { reflectModule } from './reflect/module.js';

const SOURCE =
  '"use typeshade"\n@fragment export function fs(p: builtin<"position">): vec4 { const a: f64 = f64(p.x) / f64(3.); return vec4(f32(a), 0., 0., 1.) }\n';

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

  it('a plugin whose hooks are undefined changes nothing and is named by its name', () => {
    const plugin: EmitPlugin = {
      name: 'quiet',
      identity: undefined,
      transformIR: undefined,
      transformText: undefined,
    };
    expect(emitModule(module, wgslBackend, { plugins: [plugin] })).toBe(
      emitModule(module, wgslBackend),
    );
    expect(emitIdentity('wgsl', { plugins: [plugin] })).toBe(
      emitIdentity('wgsl', { plugins: [{ name: 'quiet' }] }),
    );
  });
});
