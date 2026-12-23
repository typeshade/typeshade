import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { emitGlslFragment, emitGlslModule, emitGlslStages } from '../../core/backends/glsl.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { checkDocuments } from '../../language-service/check.js';

const program = (second: string): string => `"use typeshade";
@vertex export function vsA(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi), 0., 0., 1.);
}
${second}
@fragment export function fs(): vec4 {
  return vec4(1.);
}
`;

const TWO_VERTEX = program(`@vertex export function vsB(vi: builtin<"vertex_index">): vec4 {
  return vec4(0., f32(vi), 0., 1.);
}`);

const TWO_FRAGMENT = program(`@fragment export function fs2(): vec4 {
  return vec4(0.5);
}`);

const refusal = (stage: string, names: string): string =>
  `glsl-es300: the ${stage} stage has 2 entries (${names}) and a GLSL ES 3.00 shader has one ` +
  `main(); name the one to emit with emitGlslStages's ${stage}Entry option`;

const mains = (glsl: string): number => glsl.match(/\bvoid main\(\)/g)?.length ?? 0;

describe('two entries of one stage, with none named (#213)', () => {
  for (const [label, src, stage, names] of [
    ['two @vertex entries', TWO_VERTEX, 'vertex', 'vsA, vsB'],
    ['two @fragment entries', TWO_FRAGMENT, 'fragment', 'fs2, fs'],
  ] as const) {
    it(`${label}: compile() warns with TS8015, keeps wgsl, and returns no glsl`, () => {
      const r = compile(src);
      expect(r.diagnostics.map((d) => `${d.category} ${d.code} ${d.message}`)).toEqual([
        `warning TS8015 Backend emit failed: ${refusal(stage, names)}`,
      ]);
      expect(r.glsl).toBeUndefined();
      for (const name of names.split(', ')) expect(r.wgsl).toContain(`fn ${name}(`);
    });

    it(`${label}: the language service's GLSL output reports it, and its WGSL does not`, () => {
      const service = createTypeshadeLanguageService();
      service.openDocument('a.ts', src);
      expect(service.getDiagnostics('a.ts')).toEqual([]);
      const glsl = service.getCompiledOutput('a.ts', `glsl-${stage}`)!;
      expect(glsl.text).toBe('');
      expect(glsl.diagnostics).toMatchObject([{ code: 'TS8015', severity: 'warning' }]);
      expect<unknown>(
        glsl.diagnostics.map(({ code, message, severity, span }) => ({
          code,
          message,
          category: severity,
          start: span.start,
          length: span.length,
        })),
      ).toEqual(
        compile(src).diagnostics.map(({ code, message, category, start, length }) => ({
          code,
          message,
          category,
          start,
          length,
        })),
      );
      const wgsl = service.getCompiledOutput('a.ts', 'wgsl')!;
      expect(wgsl.diagnostics).toEqual([]);
      for (const name of names.split(', ')) expect(wgsl.text).toContain(`fn ${name}(`);
    });

    it(`${label}: typeshade check reports the same warning`, () => {
      const result = checkDocuments([{ path: 'a.shade.ts', uri: 'a.shade.ts', text: src }]);
      expect(result.diagnostics.map((d) => `${d.severity} ${d.code} ${d.message}`)).toEqual([
        `warning TS8015 Backend emit failed: ${refusal(stage, names)}`,
      ]);
    });

    it(`${label}: emitGlslModule refuses the stage and spells the other`, () => {
      const { module } = compile(src);
      expect(() => emitGlslModule(module, stage)).toThrow(refusal(stage, names));
      const other = stage === 'vertex' ? 'fragment' : 'vertex';
      expect(mains(emitGlslModule(module, other))).toBe(1);
    });
  }
});

describe('what still emits', () => {
  it("emitGlslStages's vertexEntry picks one main(), holding that entry's body", () => {
    const { vertex, fragment } = emitGlslStages(compile(TWO_VERTEX).module, {
      vertexEntry: 'vsB',
    });
    expect(mains(vertex)).toBe(1);
    expect(vertex).toContain('gl_Position = vec4(0.0, float(vi), 0.0, 1.0);');
    expect(vertex).not.toContain('gl_Position = vec4(float(vi), 0.0, 0.0, 1.0);');
    expect(mains(fragment)).toBe(1);
  });

  it("emitGlslStages's fragmentEntry does the same for the fragment stage", () => {
    const { fragment } = emitGlslStages(compile(TWO_FRAGMENT).module, { fragmentEntry: 'fs2' });
    expect(mains(fragment)).toBe(1);
    expect(fragment).toContain('0.5');
  });

  it('a declarations-only fragment spells no entry, so two of one stage are fine', () => {
    const f = emitGlslFragment(compile(TWO_VERTEX).module, 'vertex');
    expect(mains(f.source)).toBe(0);
  });

  it('one entry per stage compiles to both GLSL stages, as before', () => {
    const src = program('');
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(mains(r.glsl!.vertex)).toBe(1);
    expect(mains(r.glsl!.fragment)).toBe(1);
  });
});
