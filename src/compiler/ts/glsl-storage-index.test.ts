import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const program = (body: string): string => `"use typeshade";
class L { a: vec4; b: vec4; s: f32; }
declare const ls: storage<array<L>>;
declare const vs: storage<array<vec4>>;
@fragment export function fs(): vec4 { ${body} }
`;

function both(body: string): { glsl: string | undefined; compiler: string[]; editor: string[] } {
  const src = program(body);
  const r = compile(src);
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', src);
  const g = r.glsl as { fragment?: string } | string | undefined;
  return {
    glsl: typeof g === 'string' ? g : g?.fragment,
    compiler: r.diagnostics.map((d) => `${d.code} ${d.message}`),
    editor: service.getDiagnostics('a.ts').map((d) => `${String(d.code)} ${d.message}`),
  };
}

describe('a storage array of vectors or structs, indexed with an i32, on GLSL (#388)', () => {
  it.each([
    ['return vs[0];', ['_sfetch(vs, int(0u))', '_sfetch(vs, int(3u))']],
    ['return ls[1].b;', ['_sfetch(ls, int(16u))', '_sfetch(ls, int(19u))']],
    ['return vec4(ls[1].s);', ['_sfetch(ls, int(20u))']],
    ['const i = i32(1); return vs[i];', ['(uint(1) * 4u)']],
    ['const i = i32(1); return ls[i].a;', ['(uint(1) * 12u)']],
  ])('%s has GLSL, reading the lanes the index names', (body, lanes) => {
    const r = both(body);
    expect(r.compiler).toEqual([]);
    expect(r.editor).toEqual([]);
    expect(r.glsl).toBeDefined();
    for (const lane of lanes) expect(r.glsl).toContain(lane);
  });

  it('leaves a u32 index as it was', () => {
    const r = both('return ls[u32(1)].b;');
    expect(r.compiler).toEqual([]);
    expect(r.glsl).toContain('_sfetch(ls, int(16u))');
    expect(r.glsl).not.toContain('uint(');
  });
});
