import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import type { EmitPlugin } from '../emit.js';
import { emitGlslEntries } from './glsl.js';

const SOURCE =
  '"use typeshade"\nclass Out { pos: builtin<"position"> }\n@vertex export function vs(vi: builtin<"vertex_index">): Out { const a: f64 = f64(f32(vi)) / f64(3.); return { pos: vec4(f32(a * a), 0., 0., 1.) } }\n@fragment export function fs(): vec4 { return vec4(1., 0., 0., 1.) }\n';

const ENTRIES = [
  { stage: 'vertex', name: 'vs' },
  { stage: 'fragment', name: 'fs' },
] as const;

const suffix: EmitPlugin = { name: 'suffix', transformText: (text) => `${text}\n// plugged` };

describe('emitGlslEntries reads an undefined option as absent', () => {
  const { module } = compile(SOURCE);
  const bare = emitGlslEntries(module, ENTRIES);

  it('plugins: undefined emits what no options emit', () => {
    const run = emitGlslEntries(module, ENTRIES, { plugins: undefined });
    expect(run.programs).toEqual(bare.programs);
    expect(run.texts).toEqual(bare.texts);
  });

  it('fp64Flavor: undefined emits what no options emit', () => {
    const run = emitGlslEntries(module, ENTRIES, { fp64Flavor: undefined });
    expect(run.programs).toEqual(bare.programs);
    expect(emitGlslEntries(module, ENTRIES, { fp64Flavor: 'integer' }).programs).not.toEqual(
      bare.programs,
    );
  });

  it('keeps the plain texts when plugins run and the merge sets plugins to undefined', () => {
    const run = emitGlslEntries(module, ENTRIES, { plugins: [suffix] });
    expect(run.texts).toEqual(bare.programs);
    expect(run.programs).not.toEqual(bare.programs);
  });
});
