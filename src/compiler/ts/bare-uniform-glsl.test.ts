// Verifies: Rule 4.8, Rule 6.8, Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { hostFace } from './host-face.js';
import { packModule } from './pack.js';
import type { PackLayout } from '../../core/manifest.js';
import { repack } from '../../emit.js';
import { checkDocuments } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { reflect } from '../../core/reflect.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { minify, mangle } from '../../emit-prod.js';

const FILE = '/bare-uniform.shade.ts';
const sourceOf = (type: string, value: string, wrapped = false): string => `"use typeshade";
${wrapped ? `interface Params { value: ${type}; }` : ''}
declare const U: uniform<${wrapped ? 'Params' : type}>;
@fragment export function fs(): location<0, vec4> {
  return vec4(${value.replaceAll('U', wrapped ? 'U.value' : 'U')}, 0., 0., 1.);
}`;

function both(source: string) {
  const result = compile(source, { fileName: FILE });
  const checked = checkDocuments([{ path: FILE, uri: FILE, text: source }]);
  expect<unknown>(
    checked.diagnostics.map(({ code, message, offset, length, severity }) => ({
      code,
      message,
      start: offset,
      length,
      category: severity,
    })),
  ).toEqual(
    result.diagnostics.map(({ code, message, start, length, category }) => ({
      code,
      message,
      start,
      length,
      category,
    })),
  );
  return result;
}

const scalars = ['f32', 'i32', 'u32'] as const;
const cases: { type: string; value: string; layout: PackLayout }[] = scalars.map((type) => ({
  type,
  value: 'f32(U)',
  layout: { kind: 'scalar', type },
}));
for (const type of scalars)
  for (const size of [2, 3, 4])
    cases.push({
      type: `vec${size}${type === 'f32' ? '' : type === 'i32' ? 'i' : 'u'}`,
      value: `(${Array.from({ length: size }, (_, i) => `f32(U[${i}])`).join(' + ')})`,
      layout: { kind: 'vector', size, type },
    });
for (const columns of [2, 3, 4])
  for (const rows of [3, 4])
    cases.push({
      type: `mat${columns}x${rows}`,
      value: `(${Array.from({ length: columns }, (_, c) =>
        Array.from({ length: rows }, (_, r) => `U[${c}][${r}]`).join(' + '),
      ).join(' + ')})`,
      layout: { kind: 'matrix', columns, rows, columnStride: 16 },
    });

describe('bare uniform values keep their logical contract on WebGL2', () => {
  it.each(cases)(
    '$type gains a block in both checks and keeps its host layout',
    ({ type, value, layout }) => {
      const source = sourceOf(type, value);
      const result = both(source);
      expect(result.diagnostics).toEqual([]);
      const authored = JSON.stringify(result.module);
      const pack = packModule(result.module, { ir: true });
      const binding = pack.bindings.find((b) => b.name === 'U')!;
      expect(binding.layout).toEqual(layout);
      expect(binding.group).toBe(0);
      expect(binding.binding).toBe(0);
      expect(result.module.bindings[0]!.type.kind).not.toBe('struct');
      expect(result.module.structs).toEqual([]);
      const draw = pack.gl!.draws!.fs!;
      expect(draw).not.toHaveProperty('none');
      if ('none' in draw) throw new Error(draw.none);
      expect(draw.blocks).toEqual({ U: expect.any(String) });
      expect(draw.fragment).toContain(`uniform ${draw.blocks.U} {`);
      expect(draw.fragment).toContain('U._value_');
      expect(repack(pack)).toEqual(pack);
      expect<unknown>(emitModule(result.module)).toBe(result.wgsl);
      expect(JSON.stringify(result.module)).toBe(authored);
      const face = hostFace(source, { fileName: FILE });
      expect(face.diagnostics).toEqual([]);
      const entry = face.exports?.find((e) => e.kind === 'fragment');
      expect(entry?.kind).toBe('fragment');
      if (entry?.kind !== 'fragment') throw new Error('Missing host fragment');
      expect(entry.entry.noGl).toBeUndefined();
      expect(entry.entry.gl?.blocks).toEqual(draw.blocks);
      const service = createTypeshadeLanguageService();
      service.openDocument(FILE, source);
      try {
        expect(service.getDiagnostics(FILE)).toEqual([]);
        expect(service.getHover(FILE, { line: 2, character: 14 })).toBeDefined();
      } finally {
        service.closeDocument(FILE);
      }
      expect(both(sourceOf(type, value, true)).diagnostics).toEqual([]);
    },
  );

  it.each([2, 3, 4])(
    'keeps mat%ix2 refused, bare and nested, with the same remedy and span',
    (columns) => {
      for (const wrapped of [false, true]) {
        const source = sourceOf(`mat${columns}x2`, 'U[0][0]', wrapped);
        const result = both(source);
        expect(result.diagnostics).toHaveLength(1);
        const diagnostic = result.diagnostics[0]!;
        expect(diagnostic.code).toBe('TS8051');
        expect(diagnostic.message).toContain('uniform');
        expect(diagnostic.message).toContain(`mat${columns}x2`);
        expect(diagnostic.message).toContain('16');
        expect(diagnostic.start).toBe(source.indexOf('uniform<'));
        expect(diagnostic.length).toBe(`uniform<${wrapped ? 'Params' : `mat${columns}x2`}>`.length);
        expect(diagnostic.message).toBe(
          `"${wrapped ? 'Params.value' : 'U'}" is in a uniform: mat${columns}x2 in std140 is not supported — ` +
            'WGSL gives a two-row matrix a column stride of 8 and GLSL std140 rounds every column to 16, ' +
            'so the two targets would disagree on this field and every field after it; ' +
            `carry it as mat${columns}x4 (measured: both targets stride 16) or as ${columns} vec2 fields.`,
        );
        expect(result.wgsl).toBeUndefined();
        expect(result.glsl).toBeUndefined();
      }
    },
  );

  it.each([
    ['array<vec4u, 3>', 'f32(U[0].x)'],
    ['array<vec4, 2>', 'U[1].x'],
    ['array<vec3, 2>', 'U[1].x'],
    ['array<mat4, 2>', 'U[1][0][0]'],
  ])('gives a bare %s a block in both halves and keeps its host layout', (type, value) => {
    const source = sourceOf(type, value);
    const result = both(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.module.structs).toEqual([]);
    expect(result.module.bindings[0]!.type.kind).toBe('array');
    expect(result.glsl?.fragment).toMatch(/layout\(std140\) uniform U_block_? \{/);
    expect(result.glsl?.fragment).toContain('U._value_');
    const pack = packModule(result.module, { ir: true });
    const draw = pack.gl!.draws!.fs!;
    if ('none' in draw) throw new Error(draw.none);
    expect(draw.blocks).toEqual({ U: expect.any(String) });
    expect<unknown>(emitModule(result.module)).toBe(result.wgsl);
  });

  it('wraps the uniform array of the report in a block', () => {
    const source = `"use typeshade";
declare const words: uniform<array<vec4u, 3>>;
@fragment export function fs(p: builtin<"position">): location<0, vec4> {
  let acc: u32 = 0;
  for (let k: u32 = 0; k < 3; k++) acc = acc | words[k].x;
  return vec4(f32(acc), 0., 0., 1.);
}`;
    const result = both(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.glsl?.fragment).toContain('uvec4[3] _value_;');
    expect(result.glsl?.fragment).toContain('words._value_[0u].x');
    expect<unknown>(emitGlslStages(result.module).fragment).toBe(result.glsl?.fragment);
  });

  it('keeps a list of lists as a real backend shortfall, in both halves', () => {
    const result = both(sourceOf('array<array<vec4, 2>, 2>', 'U[0][0].x'));
    expect(result.diagnostics.map((d) => [d.code, d.category])).toEqual([['TS8015', 'warning']]);
    expect(result.diagnostics[0]!.message).toContain('must be a struct');
    expect(result.wgsl).toBeDefined();
    expect(result.glsl).toBeUndefined();
  });

  it.each<[string, string, PackLayout | undefined, string]>([
    [
      'array<vec2<f64>, 2>',
      'f32(U[1].y)',
      {
        kind: 'array',
        length: 2,
        stride: 16,
        element: { kind: 'vector', size: 2, type: 'f64', lo: 8 },
      },
      'vec2(U._value_[1].hi.y, U._value_[1].lo.y)',
    ],
    [
      'array<vec3<f64>, 2>',
      'f32(U[1].z)',
      {
        kind: 'array',
        length: 2,
        stride: 32,
        element: { kind: 'vector', size: 3, type: 'f64', lo: 16 },
      },
      'vec2(U._value_[1].hi.z, U._value_[1].lo.z)',
    ],
    [
      'array<vec4<f64>, 2>',
      'f32(U[1].x)',
      {
        kind: 'array',
        length: 2,
        stride: 32,
        element: { kind: 'vector', size: 4, type: 'f64', lo: 16 },
      },
      'vec2(U._value_[1].hi.x, U._value_[1].lo.x)',
    ],
    [
      'array<mat3<f64>, 2>',
      'f32(U[1][2][0])',
      undefined,
      'vec2(U._value_[1].c2.hi.x, U._value_[1].c2.lo.x)',
    ],
  ])(
    'gives a bare %s of doubles a block, one struct of two planes an element',
    (type, value, layout, read) => {
      const result = both(sourceOf(type, value));
      expect(result.diagnostics).toEqual([]);
      expect(result.glsl?.fragment).toMatch(
        /layout\(std140\) uniform U_block_ \{\n  DF64\w+\[2\] _value_;/,
      );
      expect(result.glsl?.fragment).toContain(read);
      const pack = packModule(result.module, { ir: true });
      expect(pack.bindings.find((b) => b.name === 'U')!.layout).toEqual(layout);
      const draw = pack.gl!.draws!.fs!;
      if ('none' in draw) throw new Error(draw.none);
      expect(draw.blocks).toEqual({ U: 'U_block_' });
    },
  );

  it.each([
    ['vec2f64', 'f32(dot(U, U))', 'DF64Vec2'],
    ['vec3f64', 'f32(length(U))', 'DF64Vec3'],
    ['vec4f64', 'f32((U + U).w)', 'DF64Vec4'],
    ['mat2<f64>', 'f32((U * vec2f64(1., 2.)).x)', 'DF64Mat2'],
  ])('holds a bare %s in a block of its own, beside its struct', (type, value, struct) => {
    const result = both(sourceOf(type, value));
    expect(result.diagnostics).toEqual([]);
    const glsl = result.glsl!.fragment!;
    expect(glsl).toContain(`layout(std140) uniform U_block_ {\n  ${struct} U;\n};`);
    expect(glsl.indexOf(`struct ${struct} {`)).toBeGreaterThan(-1);
    expect(glsl.indexOf(`struct ${struct} {`)).toBeLessThan(glsl.indexOf('uniform U_block_'));
    expect(reflect(result.module).bindGroups[0]!.entries[0]!.glslBlock).toBe('U_block_');
    const draw = packModule(result.module).gl!.draws!.fs!;
    if ('none' in draw) throw new Error(draw.none);
    expect(draw.blocks).toEqual({ U: 'U_block_' });
  });

  it('gives two uniforms of one double vector type two blocks', () => {
    const result = both(`"use typeshade";
declare const eye: uniform<vec2f64>;
declare const at: uniform<vec2f64>;
@fragment export function fs(): location<0, vec4> {
  const seen = at - eye;
  return vec4(f32(seen.x), f32(seen.y), 0., 1.);
}`);
    expect(result.diagnostics).toEqual([]);
    const blocks = [...result.glsl!.fragment!.matchAll(/uniform (\w+) \{\n  (\w+ \w+);\n\};/g)];
    expect(blocks.map(([, block, member]) => [block, member])).toEqual([
      ['eye_block_', 'DF64Vec2 eye'],
      ['at_block_', 'DF64Vec2 at'],
    ]);
  });

  it.each(['float', 'integer'] as const)(
    'keeps f64 host layouts and the %s flavor across re-emission',
    (fp64Flavor) => {
      for (const [type, value] of [
        ['f64', 'f32(U * U)'],
        ['vec2f64', 'f32(U.x * U.y)'],
      ]) {
        const result = both(sourceOf(type!, value!));
        expect(result.diagnostics).toEqual([]);
        const packed = packModule(result.module, { ir: true, emit: { fp64Flavor } });
        expect(packed.bindings.find((b) => b.name === 'U')!.layout).toMatchObject({ type: 'f64' });
        expect(packed.gl?.draws?.fs).not.toHaveProperty('none');
        expect(repack(packed)).toEqual(packed);
        expect(packed.bindings.some((b) => b.name === '_fp64')).toBe(fp64Flavor === 'float');
      }
    },
  );

  it('keeps shared blocks, unused omission, shadowing and generated-name collisions', () => {
    const source = `"use typeshade";
declare const U: uniform<f32>;
declare const idle: uniform<f32>;
const U_block_: f32 = 0.25;
function local(U: f32): f32 { return U + U_block_; }
@vertex export function vs(vi: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(vi) + U, 0., 0., 1.);
}
@fragment export function fs(): location<0, vec4> {
  let v: f32 = U;
  if (v > 0.) { const U: f32 = 0.5; v += local(U); }
  return vec4(v + U, 0., 0., 1.);
}`;
    const result = both(source);
    expect(result.diagnostics).toEqual([]);
    const pack = packModule(result.module, { ir: true });
    const vertex = pack.gl!.vertices!.vs!;
    const fragment = pack.gl!.draws!.fs!;
    if ('none' in vertex || 'none' in fragment) throw new Error('Missing render stage');
    expect(vertex.blocks).toEqual(fragment.blocks);
    expect(Object.keys(vertex.blocks)).toEqual(['U']);
    expect(vertex.blocks.U).not.toBe('U_block_');
    expect(fragment.fragment).not.toContain('U_1._value_');
    expect(repack(pack)).toEqual(pack);
    const optimized = emitGlslStages(result.module, { plugins: [mangle(), minify()] });
    expect(optimized.fragment).toContain(vertex.blocks.U);
  });
});
