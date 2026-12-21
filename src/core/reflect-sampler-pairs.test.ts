// Verifies: Rule 3.4, Rule 11.10.

import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import type { ModuleDecl } from './ir/index.js';
import { reflect, type BindEntry, type SamplerPair } from './reflect.js';
import { emitGlslEntries, emitGlslModule } from './backends/glsl.js';
import { buildManifest } from './manifest.js';

const moduleOf = (source: string): ModuleDecl => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
};

const COLOR = `interface Color { c: location<0, vec4>; }`;
const entry = (name: string, body: string): string => `
@fragment export function ${name}(p: builtin<"position">): Color {
${body}
}`;
const program = (decls: string, ...entries: string[]): string =>
  `"use typeshade";\n${COLOR}\n${decls}\n${entries.join('\n')}\n`;

const sample = (t: string, s: string): string => `textureSample(${t}, ${s}, p.xy)`;

const rows = (m: ModuleDecl): readonly SamplerPair[] => reflect(m).samplerPairs;

const entriesOf = (m: ModuleDecl): BindEntry[] =>
  reflect(m).bindGroups.flatMap((g) => [...g.entries]);

const glslUniforms = (glsl: string): string[] =>
  [...glsl.matchAll(/^uniform (?:\w+ )*?(\w+);/gm)].map((u) => u[1]!);

const withRaw = (m: ModuleDecl, entryName: string): ModuleDecl => ({
  ...m,
  funcs: m.funcs.map((f) =>
    f.name === entryName ? { ...f, body: [{ s: 'raw', wgsl: 'let z = 1.0;' }, ...f.body] } : f,
  ),
});

const ONE = program(
  `declare const tex: texture_2d<f32>;\ndeclare const smp: sampler;`,
  entry('fs', `  return { c: ${sample('tex', 'smp')} };`),
);

describe('a sampler record has no GLSL name (answer 5)', () => {
  it('the one texture and one sampler of the proposal, before and after', () => {
    const m = moduleOf(ONE);
    const r = reflect(m);
    const reduced = r.bindGroups[0]!.entries.map((e) => ({
      name: e.name,
      ...(e.emittedGlsl !== undefined ? { emittedGlsl: e.emittedGlsl } : {}),
      resourceKind: e.resourceKind,
    }));
    expect(reduced).toEqual([
      { name: 'tex', emittedGlsl: 'tex', resourceKind: 'texture' },
      { name: 'smp', resourceKind: 'sampler' },
    ]);
    expect(r.samplerPairs).toEqual([{ entry: 'fs', texture: 'tex', sampler: 'smp', glsl: 'tex' }]);
    expect(r).not.toHaveProperty('pairsUnknown');
  });

  it('is absent on a plain and a comparison sampler, present on every other kind', () => {
    const m = moduleOf(
      program(
        `declare const tex: texture_2d<f32>;
declare const smp: sampler;
declare const shadow: texture_depth_2d;
declare const cmp: sampler_comparison;
declare const params: uniform<vec4>;
declare const data: storage<array<f32>, "read">;
declare const out: texture_storage_2d<"rgba8unorm", "write">;`,
        entry(
          'fs',
          `  return { c: ${sample('tex', 'smp')} + params + vec4(data[0], textureSampleCompare(shadow, cmp, p.xy, 0.5), 0., 0.) };`,
        ),
      ),
    );
    for (const e of entriesOf(m)) {
      if (e.resourceKind === 'sampler') expect(e, e.name).not.toHaveProperty('emittedGlsl');
      else expect(e.emittedGlsl, e.name).toEqual(expect.any(String));
    }
    expect(entriesOf(m).map((e) => e.resourceKind)).toEqual(
      expect.arrayContaining([
        'sampler',
        'texture',
        'uniform-buffer',
        'storage-buffer',
        'storage-texture',
      ]),
    );
  });

  it('is absent on a sampler of the manifest, and the manifest keeps the pairs it had', () => {
    const m = moduleOf(ONE);
    const p = buildManifest(m);
    const byName = Object.fromEntries(p.bindings.map((b) => [b.name, b]));
    expect(byName.tex).toHaveProperty('emittedGlsl', 'tex');
    expect(byName.smp).not.toHaveProperty('emittedGlsl');
    expect(p.gl?.draws?.fs).toHaveProperty('samplers', { tex: 'smp' });
  });

  it('is absent on a sampler of the host draw manifest', () => {
    const p = packModule(moduleOf(ONE));
    expect(p.bindings.find((b) => b.name === 'smp')).not.toHaveProperty('emittedGlsl');
  });
});

describe('the representable cases', () => {
  it('one texture, one sampler: one row', () => {
    expect(rows(moduleOf(ONE))).toEqual([
      { entry: 'fs', texture: 'tex', sampler: 'smp', glsl: 'tex' },
    ]);
  });

  it('two textures, one sampler: two rows with the same sampler and a uniform each', () => {
    const m = moduleOf(
      program(
        `declare const a: texture_2d<f32>;\ndeclare const b: texture_2d<f32>;\ndeclare const smp: sampler;`,
        entry('fs', `  return { c: ${sample('a', 'smp')} + ${sample('b', 'smp')} };`),
      ),
    );
    expect(rows(m)).toEqual([
      { entry: 'fs', texture: 'a', sampler: 'smp', glsl: 'a' },
      { entry: 'fs', texture: 'b', sampler: 'smp', glsl: 'b' },
    ]);
    expect(glslUniforms(emitGlslModule(m, 'fragment'))).toEqual(['a', 'b']);
  });

  it('one texture, two samplers in one entry: two rows and no glsl, which the GLSL emit refuses', () => {
    const m = moduleOf(
      program(
        `declare const tex: texture_2d<f32>;\ndeclare const s1: sampler;\ndeclare const s2: sampler;`,
        entry('fs', `  return { c: ${sample('tex', 's1')} + ${sample('tex', 's2')} };`),
      ),
    );
    expect(rows(m)).toEqual([
      { entry: 'fs', texture: 'tex', sampler: 's1' },
      { entry: 'fs', texture: 'tex', sampler: 's2' },
    ]);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(
      /a texture with more than one sampler is not supported yet on the WebGL2 tier/,
    );
  });

  it('a depth texture and its comparison sampler: one row naming the shadow uniform', () => {
    const m = moduleOf(
      program(
        `declare const dtex: texture_depth_2d;\ndeclare const cmp: sampler_comparison;`,
        entry(
          'fs',
          `  const l = textureSampleCompare(dtex, cmp, p.xy, 0.5);\n  return { c: vec4(l) };`,
        ),
      ),
    );
    expect(rows(m)).toEqual([{ entry: 'fs', texture: 'dtex', sampler: 'cmp', glsl: 'dtex' }]);
    expect(emitGlslModule(m, 'fragment')).toContain('uniform sampler2DShadow dtex;');
  });

  it('a pair made through a helper and a let alias has its row, and no glsl where the GLSL refuses the helper', () => {
    const m = moduleOf(
      program(
        `declare const tex: texture_2d<f32>;\ndeclare const smp: sampler;
function look(t: texture_2d<f32>, s: sampler, uv: vec2): vec4 { return textureSample(t, s, uv); }`,
        entry('fs', `  const t = tex;\n  const s = smp;\n  return { c: look(t, s, p.xy) };`),
      ),
    );
    expect(rows(m)).toEqual([{ entry: 'fs', texture: 'tex', sampler: 'smp' }]);
  });

  it('has no row for a texture only loaded and a sampler no call uses', () => {
    const m = moduleOf(
      program(
        `declare const tex: texture_2d<f32>;\ndeclare const unused: sampler;`,
        entry('fs', `  return { c: textureLoad(tex, vec2i(p.xy), 0) };`),
      ),
    );
    expect(rows(m)).toEqual([]);
    expect(reflect(m).samplerPairs).toEqual([]);
    expect(entriesOf(m).map((e) => e.name)).toEqual(['tex', 'unused']);
  });

  it('is empty for a module with no binding', () => {
    const m = moduleOf(program('', entry('fs', `  return { c: vec4(p.x) };`)));
    expect(reflect(m).samplerPairs).toEqual([]);
  });
});

describe('a pair belongs to an entry (answer 6, F12)', () => {
  const F12 = program(
    `declare const t1: texture_2d<f32>;
declare const t2: texture_2d<f32>;
declare const s1: sampler;
declare const s2: sampler;`,
    entry('one', `  return { c: ${sample('t1', 's1')} + ${sample('t2', 's1')} };`),
    entry('two', `  return { c: ${sample('t1', 's1')} + ${sample('t1', 's2')} };`),
  );

  it('gives rows per entry, and no glsl only on the rows of the texture that has two samplers', () => {
    const m = moduleOf(F12);
    expect(rows(m)).toEqual([
      { entry: 'one', texture: 't1', sampler: 's1', glsl: 't1' },
      { entry: 'one', texture: 't2', sampler: 's1', glsl: 't2' },
      { entry: 'two', texture: 't1', sampler: 's1' },
      { entry: 'two', texture: 't1', sampler: 's2' },
    ]);
  });

  it('agrees with the manifest: entry one has pairs, entry two has the refusal', () => {
    const draws = buildManifest(moduleOf(F12)).gl?.draws as Record<string, unknown>;
    expect(draws.one).toHaveProperty('samplers', { t1: 's1', t2: 's1' });
    expect(draws.two).toHaveProperty('none');
  });

  it('gives two rows for a pair that two entries make', () => {
    const m = moduleOf(
      program(
        `declare const tex: texture_2d<f32>;\ndeclare const smp: sampler;`,
        entry('a', `  return { c: ${sample('tex', 'smp')} };`),
        entry('b', `  return { c: ${sample('tex', 'smp')} * 2. };`),
      ),
    );
    expect(rows(m).map((r) => [r.entry, r.texture, r.sampler])).toEqual([
      ['a', 'tex', 'smp'],
      ['b', 'tex', 'smp'],
    ]);
  });

  it('reads a module with no entry whole, with rows that have no entry', () => {
    const m = moduleOf(`"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
export function look(uv: vec2): vec4 { return textureSample(tex, smp, uv); }
`);
    expect(rows(m)).toEqual([{ texture: 'tex', sampler: 'smp', glsl: 'tex' }]);
  });
});

describe('an entry that reaches a raw statement has no row (answer 2)', () => {
  const TWO = program(
    `declare const t1: texture_2d<f32>;
declare const t2: texture_2d<f32>;
declare const smp: sampler;`,
    entry('opaque', `  return { c: ${sample('t1', 'smp')} };`),
    entry('plain', `  return { c: ${sample('t2', 'smp')} };`),
  );

  it('leaves the rows of the other entry exact and sets pairsUnknown', () => {
    const r = reflect(withRaw(moduleOf(TWO), 'opaque'));
    expect(r.samplerPairs).toEqual([{ entry: 'plain', texture: 't2', sampler: 'smp', glsl: 't2' }]);
    expect(r.pairsUnknown).toBe(true);
  });

  it('leaves the flag absent where no entry reaches a raw statement', () => {
    expect(reflect(moduleOf(TWO))).not.toHaveProperty('pairsUnknown');
  });

  it('gives no row and the flag for a module with no entry and a raw statement', () => {
    const m = moduleOf(`"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
export function look(uv: vec2): vec4 { return textureSample(tex, smp, uv); }
`);
    const r = reflect(withRaw(m, 'look'));
    expect(r.samplerPairs).toEqual([]);
    expect(r.pairsUnknown).toBe(true);
  });
});

describe('SamplerPair.glsl is the uniform the GLSL declares', () => {
  const SRC = program(
    `declare const texture: texture_2d<f32>;
declare const shadow: texture_depth_2d;
declare const smp: sampler;
declare const cmp: sampler_comparison;`,
    entry(
      'fs',
      `  return { c: ${sample('texture', 'smp')} + vec4(textureSampleCompare(shadow, cmp, p.xy, 0.5)) };`,
    ),
  );

  it('equals the emittedGlsl of the texture entry and a uniform of the emitted GLSL, for each row', () => {
    const m = moduleOf(SRC);
    const uniforms = glslUniforms(emitGlslModule(m, 'fragment'));
    const byName = new Map(entriesOf(m).map((e) => [e.name, e]));
    expect(rows(m)).toHaveLength(2);
    for (const row of rows(m)) {
      expect(row.glsl, row.texture).toBe(byName.get(row.texture)!.emittedGlsl);
      expect<unknown>(uniforms, row.texture).toContain(row.glsl);
    }
    expect(rows(m).find((r) => r.texture === 'texture')!.glsl).not.toBe('texture');
  });

  it('declares no uniform for a sampler', () => {
    const m = moduleOf(SRC);
    const uniforms = glslUniforms(emitGlslModule(m, 'fragment'));
    const samplers = entriesOf(m).filter((e) => e.resourceKind === 'sampler');
    expect(samplers.map((e) => e.name)).toEqual(['smp', 'cmp']);
    for (const s of samplers) expect(uniforms).not.toContain(s.name);
    expect(uniforms.sort()).toEqual(
      rows(m)
        .map((r) => r.glsl!)
        .sort(),
    );
  });
});

describe('reflect() and the manifest hold one pairing', () => {
  it('agree for each draw that the manifest records a pair for', () => {
    const m = moduleOf(
      program(
        `declare const a: texture_2d<f32>;\ndeclare const b: texture_2d<f32>;
declare const s1: sampler;\ndeclare const s2: sampler;`,
        entry('fs', `  return { c: ${sample('a', 's1')} + ${sample('b', 's2')} };`),
      ),
    );
    const draw = buildManifest(m).gl?.draws?.fs as { samplers: Record<string, string | null> };
    const fromRows = Object.fromEntries(rows(m).map((r) => [r.texture, r.sampler]));
    expect<unknown>(fromRows).toEqual(draw.samplers);
  });
});

describe('a row names a uniform only where the GLSL of its entry declares it', () => {
  const DECLS = `declare const tex: texture_2d<f32>;\ndeclare const smp: sampler;
function look(t: texture_2d<f32>, s: sampler, uv: vec2): vec4 { return textureSample(t, s, uv); }`;
  const PAIR = { entry: 'fs', texture: 'tex', sampler: 'smp' };
  const draw = (m: ModuleDecl): Record<string, unknown> =>
    (buildManifest(m).gl?.draws as Record<string, Record<string, unknown>>).fs!;
  const texts = (m: ModuleDecl): string =>
    String(emitGlslEntries(m, [{ stage: 'fragment', name: 'fs' }]).texts[0]);

  it('has no glsl where the entry passes the sampler to a helper and the GLSL refuses it', () => {
    const m = moduleOf(program(DECLS, entry('fs', `  return { c: look(tex, smp, p.xy) };`)));
    expect(emitGlslEntries(m, [{ stage: 'fragment', name: 'fs' }]).programs[0]).toBeInstanceOf(
      Error,
    );
    expect(rows(m)).toEqual([PAIR]);
    expect(draw(m)).toHaveProperty('none');
  });

  it('has no glsl where the entry is refused for another reason', () => {
    const m = moduleOf(`"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut { pos: builtin<"position">; uv: location<0, vec2, { interpolate: "linear" }>; }
declare const tex: texture_2d<f32>;\ndeclare const smp: sampler;
@vertex export function vs(v: VsIn): VsOut { return { pos: vec4(v.position, 0., 1.), uv: v.position }; }
${COLOR}
@fragment export function fs(i: VsOut): Color { return { c: ${sample('tex', 'smp').replace('p.xy', 'i.uv')} }; }
`);
    expect(emitGlslEntries(m, [{ stage: 'fragment', name: 'fs' }]).programs[0]).toBeInstanceOf(
      Error,
    );
    expect(rows(m)).toEqual([PAIR]);
  });

  it.each([
    [
      'in the entry',
      program(
        DECLS,
        entry('fs', `  const u = ${sample('tex', 'smp')};\n  return { c: vec4(1.) };`),
      ),
    ],
    [
      'through a helper',
      program(DECLS, entry('fs', `  const u = look(tex, smp, p.xy);\n  return { c: vec4(1.) };`)),
    ],
  ])('has no glsl for a sample call that is dead, %s', (_label, source) => {
    const m = moduleOf(source);
    expect(texts(m)).not.toContain('uniform');
    expect(rows(m).map(({ glsl, ...row }) => [row, glsl])).toEqual([[PAIR, undefined]]);
    expect(draw(m)).toHaveProperty('samplers', {});
  });

  it('keeps glsl on a live call, which the GLSL declares', () => {
    const m = moduleOf(program(DECLS, entry('fs', `  return { c: ${sample('tex', 'smp')} };`)));
    expect(rows(m)).toEqual([{ ...PAIR, glsl: 'tex' }]);
    expect(glslUniforms(texts(m))).toEqual(['tex']);
  });
});
