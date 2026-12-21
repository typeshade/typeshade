import { describe, expect, it } from 'bun:test';
import { hostFace } from './host-face.js';

const SOURCE = `"use typeshade";
declare const input: uniform<vec4>;
declare const tint: uniform<vec4>;
@fragment export function fs(p: builtin<"position">): vec4 { return input + tint * p.x; }
`;

describe('the bindings of a full-screen draw, where the GLSL writer respells one (Proposal 0070, C8)', () => {
  it('carries the GLSL spelling of each binding, the authored name where the writer respells none', () => {
    const host = hostFace(SOURCE, { fileName: '/app/m.shade.ts' });
    expect(host.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const fs = host.exports?.find((e) => e.name === 'fs');
    if (fs?.kind !== 'fragment') throw new Error(`fs is ${fs?.kind}`);
    const glsl = Object.fromEntries(fs.entry.bindings.map((b) => [b.name, b.glsl]));
    expect(glsl).toEqual({ input: 'input_', tint: 'tint' });
  });
});
