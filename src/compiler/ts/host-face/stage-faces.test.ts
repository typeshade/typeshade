// Verifies: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';

const FILE = 'a.shade.ts';

const UNIFORM = `"use typeshade";
declare const k: uniform<f32>;
@fragment export function plainUniform(p: builtin<"position">): vec4 { return p * k; }
`;

const STORAGE = `"use typeshade";
declare const data: storage<f32[]>;
@fragment export function stored(p: builtin<"position">): vec4 { return p * data[0]; }
`;

const entryOf = (source: string): Record<string, unknown> => {
  bothTake(source, { fileName: FILE });
  const face = hostFace(source, { fileName: FILE });
  expect(face.diagnostics).toEqual([]);
  const fragment = face.exports?.find((e) => e.kind === 'fragment');
  if (fragment?.kind !== 'fragment') throw new Error('no fragment export');
  const text = face.code ?? '';
  expect(text.split('"frag":').length - 1).toBe(fragment.entry.gl === undefined ? 0 : 1);
  return fragment.entry as unknown as Record<string, unknown>;
};

describe('the host face of a fragment entry', () => {
  it('holds the GLSL record once, as gl', () => {
    const entry = entryOf(UNIFORM);
    expect(Object.keys(entry).sort()).toEqual(
      ['name', 'fn', 'params', 'out', 'bindings', 'gl'].sort(),
    );
  });

  it('holds the reason once, as noGl, for a storage binding', () => {
    const entry = entryOf(STORAGE);
    expect(Object.keys(entry)).not.toContain('none');
    expect(Object.keys(entry)).toContain('noGl');
    expect(Object.keys(entry)).not.toContain('frag');
  });
});
