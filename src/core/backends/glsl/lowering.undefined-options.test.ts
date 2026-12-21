import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { emitGlslEntries, emitGlslFragment, emitGlslModule } from '../glsl.js';
import type { GlslEmitOptions } from './options.js';
import { withPortableLowering } from './lowering.js';

const SOURCE =
  '"use typeshade"\nclass Out { pos: builtin<"position"> }\n@vertex export function vs(vi: builtin<"vertex_index">): Out { return { pos: vec4(f32(vi), 0., 0., 1.) } }\n@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.) }\n';

const READ_AS_ABSENT: GlslEmitOptions = {
  emulateCompute: undefined,
  overrideValues: undefined,
  floatPrecision: undefined,
  parens: undefined,
  plugins: undefined,
  fp64Flavor: undefined,
};

describe('a GLSL emit option that is present with the value undefined reads as absent', () => {
  const { module } = compile(SOURCE);

  it('emitGlslModule gives the text of no options for each stage', () => {
    for (const stage of [undefined, 'vertex', 'fragment'] as const) {
      expect(emitGlslModule(module, stage, READ_AS_ABSENT)).toBe(emitGlslModule(module, stage));
    }
  });

  it('emitGlslFragment merges its own entryPoints key over undefined options', () => {
    const run = emitGlslFragment(module, 'fragment', { ...READ_AS_ABSENT, entryPoints: true });
    expect(run).toEqual(emitGlslFragment(module, 'fragment', { entryPoints: true }));
  });

  it('emitGlslEntries gives the programs of no options', () => {
    const entries = [
      { stage: 'vertex', name: 'vs' },
      { stage: 'fragment', name: 'fs' },
    ] as const;
    expect(emitGlslEntries(module, entries, READ_AS_ABSENT).programs).toEqual(
      emitGlslEntries(module, entries).programs,
    );
  });

  it('withPortableLowering returns the options it was given when the module has no portable compute entry', () => {
    expect(withPortableLowering(module, READ_AS_ABSENT)).toBe(READ_AS_ABSENT);
  });
});
