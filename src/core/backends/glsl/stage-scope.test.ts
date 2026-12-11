import { describe, expect, it } from 'vitest';
import { compile, emitGlslStages } from '../../../index.js';
import { shadeExamples } from '../../../../examples/_shade.js';

// Verifies: Rule 7.7

const FRAGMENT_ONLY = `"use typeshade";
function cutOut(p: vec2): vec4 {
  if (length(p) > 1) {
    discard;
  }
  return vec4(p, 0, 1);
}
declare const size: uniform<vec2>;
@fragment
export function fs(p: builtin<"position">): vec4 {
  return cutOut(p.xy / size);
}
`;

describe('the GLSL stage scope of a module with a fragment entry and no vertex entry', () => {
  const { diagnostics, glsl } = compile(FRAGMENT_ONLY, { fileName: 'probe.shade.ts' });

  it('compiles', () => {
    expect(diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('keeps the helper that discards in the fragment text', () => {
    expect(glsl?.fragment).toContain('discard;');
    expect(glsl?.fragment).toContain('void main()');
  });

  it('gives the vertex text no helper, no binding and no discard', () => {
    expect(glsl?.vertex).not.toContain('discard');
    expect(glsl?.vertex).not.toContain('cutOut');
    expect(glsl?.vertex).not.toContain('size');
  });
});

describe('every example with a fragment entry and no vertex entry', () => {
  const fragmentOnly = shadeExamples.filter(
    (e) =>
      e.module.funcs.some((f) => f.stage === 'fragment') &&
      !e.module.funcs.some((f) => f.stage === 'vertex'),
  );

  it('has no discard in the compiled vertex text', () => {
    expect(fragmentOnly.length).toBeGreaterThan(0);
    let emitted = 0;
    for (const e of fragmentOnly) {
      let vertex: string;
      try {
        vertex = emitGlslStages(e.module).vertex;
      } catch {
        continue;
      }
      emitted += 1;
      expect(vertex, e.id).not.toContain('discard');
    }
    expect(emitted).toBeGreaterThan(0);
  });
});
