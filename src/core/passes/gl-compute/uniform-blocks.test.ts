// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { buildGlCompute } from '../gl-compute.js';

const program = (bindings: readonly string[]): ReturnType<typeof buildGlCompute> => {
  const source = `"use typeshade";
${bindings.map((b) => `declare const ${b}: uniform<f32>;`).join('\n')}
declare const out: storage<array<f32>, "read_write">;
@compute([8, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = ${bindings.join(' + ')};
}
`;
  const { result } = bothTake(source);
  return buildGlCompute(result.module, 'cs');
};

const identifiers = (text: string): string[] =>
  [...text.matchAll(/\b[A-Za-z_]\w*\b/gu)].map((m) => m[0]);

describe('the block of a bare uniform of a WebGL2 pass program (#2103)', () => {
  it('an authored name keeps the block name it had', () => {
    const p = program(['x']);
    expect(p.uniforms.map((u) => [u.name, u.block])).toEqual([['x', '_PhU_x']]);
    expect(p.vertex).toContain('uniform _PhU_x {');
  });

  it('a name with a leading underscore gets a block name GLSL can spell, and the host reads it', () => {
    const p = program(['_x']);
    const block = p.uniforms[0]!.block;
    expect(p.uniforms[0]!.name).toBe('_x');
    expect(identifiers(block).some((i) => i.includes('__'))).toBe(false);
    expect(p.vertex).toContain(`uniform ${block} {`);
    expect(identifiers(p.vertex).filter((i) => i.includes('__'))).toEqual([]);
  });

  it.each([
    ['é', 'ts_PhU_ue9'],
    ['$u', 'ts_PhU_u'],
  ])('%s, which GLSL cannot spell, gets a block and the compile ends (#3249)', (name, block) => {
    const p = program([name]);
    expect(p.uniforms.map((u) => [u.name, u.block])).toEqual([[name, block]]);
    expect(p.vertex).toContain(`uniform ${block} {`);
    expect(p.vertex).not.toMatch(/[^\x00-\x7F]/u);
  });

  it('two names that would give one block name get two', () => {
    const p = program(['x', '_x', '__x']);
    const blocks = p.uniforms.map((u) => u.block);
    expect(new Set(blocks).size).toBe(3);
    for (const block of blocks) expect(p.vertex).toContain(`uniform ${block} {`);
    expect(identifiers(p.vertex).filter((i) => i.includes('__'))).toEqual([]);
  });
});
