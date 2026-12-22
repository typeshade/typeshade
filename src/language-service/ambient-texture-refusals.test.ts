// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { ambientService } from './ambient-fixtures.js';

describe('every texture program a GPU compiler rejects reaches the editor', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };

  const FRAGMENT_TAIL = `interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}`;

  const reported: Readonly<Record<string, string>> = {
    'textureSample on a cube array in a vertex entry': `declare const envs: texture_cube_array<f32>
declare const smp: sampler
${FRAGMENT_TAIL}
@vertex export function vs(i: builtin<"vertex_index">): V {
  const c = textureSample(envs, smp, vec3(0., 0., 1.), 0)
  return { pos: c, uv: vec2(0., 0.) }
}`,
    'textureStore in a vertex entry': `declare const dst: texture_storage_2d<"rgba8unorm", "write">
${FRAGMENT_TAIL}
@vertex export function vs(i: builtin<"vertex_index">): V {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) }
}`,
    'a fractional layer on a storage array': `declare const dst: texture_storage_2d_array<"rgba8unorm", "write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), 1.5, vec4(1., 0., 0., 1.))
}`,
    'a three-wide coordinate on a 2d storage texture': `declare const acc: texture_storage_2d<"r32float", "read_write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const v = textureLoad(acc, vec3i(0, 0, 0))
  textureStore(acc, vec2i(0, 0), v)
}`,
  };

  for (const [name, body] of Object.entries(reported)) {
    it(`${name}: reported, because Tint reports it too`, () => {
      expect(diagnosticsOf(body), body).not.toEqual([]);
    });
  }

  const SCALAR_HEAD = `interface U {
  lvl: i32;
  dref: i32;
}
declare const u: uniform<U>
declare const atlas: texture_2d<f32>
declare const shadowMap: texture_depth_2d
declare const cmp: sampler_comparison
declare const smp: sampler
${FRAGMENT_TAIL}`;

  const nowReported: Readonly<Record<string, string>> = {
    'an integer variable as a level': `${SCALAR_HEAD}
@fragment export function fs(v: V): vec4 {
  return textureSampleLevel(atlas, smp, v.uv, u.lvl)
}`,
    'an integer variable as a reference depth': `${SCALAR_HEAD}
@fragment export function fs(v: V): vec4 {
  return vec4(textureSampleCompare(shadowMap, cmp, v.uv, u.dref), 0., 0., 1.)
}`,
  };

  for (const [name, body] of Object.entries(nowReported)) {
    it(`${name}: reported, since #164 types the argument`, () => {
      const diagnostics = diagnosticsOf(body);
      expect(diagnostics, body).not.toEqual([]);
      expect(diagnostics.join(' / ')).toContain('must be an f32');
    });
  }
});

describe('the editor accepts an unsigned texture coordinate, as the compiler and the spec do', () => {
  const tscErrors = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service
      .getDiagnostics('a.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => `${d.code}: ${d.message}`);
  };

  const LOAD = `declare const t: texture_2d<f32>
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureLoad(t, vec2u(0, 0), 0)
}`;

  const STORE = `declare const dst: texture_storage_2d<"rgba8unorm", "write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2u(0, 0), vec4(1., 0., 0., 1.))
}`;

  it('the COMPILER takes both, which is what makes the editor the odd one out', () => {
    const load = compile(`"use typeshade"\n${LOAD}\n`);
    expect(load.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(load.wgsl ?? '').toContain('textureLoad(t, vec2<u32>(0u, 0u), 0u)');
    const store = compile(`"use typeshade"\n${STORE}\n`);
    expect(store.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('tsc takes an unsigned coordinate on textureLoad', () => {
    expect(tscErrors(LOAD)).toEqual([]);
  });

  it('tsc takes an unsigned coordinate on textureStore', () => {
    expect(tscErrors(STORE)).toEqual([]);
  });
});

describe('vector arithmetic in a texture read stays clean, whichever argument is blamed (#387)', () => {
  const program = (body: string): string =>
    `"use typeshade";\ndeclare const hdr: texture_2d<f32>;\ndeclare const smp: sampler;\n` +
    `declare const cmp: sampler_comparison;\n@fragment\n` +
    `export function fs(p: builtin<"position">): vec4 { ${body} return c; }\n`;
  const halves = (body: string): { compiler: string[]; editor: string[] } => {
    const src = program(body);
    const service = ambientService();
    service.openDocument('a.ts', src);
    return {
      compiler: compile(src)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => String(d.code)),
      editor: service
        .getDiagnostics('a.ts')
        .filter((d) => d.severity === 'error')
        .map((d) => String(d.code)),
    };
  };

  it.each([
    'const size = vec2(textureDimensions(hdr)); const c = textureSample(hdr, smp, p.xy / size);',
    'const c = textureSample(hdr, smp, p.xy / 64.);',
    'const c = textureSample(hdr, smp, p.xy * 0.01);',
    'const c = textureSampleLevel(hdr, smp, p.xy / 64., 0.);',
  ])('%s: neither half reports', (body) => {
    expect(halves(body)).toEqual({ compiler: [], editor: [] });
  });

  it('a coordinate of the wrong size, or the wrong sampler, is still refused in both halves', () => {
    expect(halves('const c = textureSample(hdr, smp, p.xyz / 64.);')).toEqual({
      compiler: ['TS8041'],
      editor: ['TS8041'],
    });
    expect(halves('const c = textureSample(hdr, cmp, p.xy / 64.);')).toEqual({
      compiler: ['TS8003'],
      editor: ['TS8003'],
    });
  });
});
