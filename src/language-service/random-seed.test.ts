import { describe, expect, it } from 'bun:test';
import {
  analyzeSourceFile,
  createTypeshadeLanguageService,
  createTypeshadeLanguageServiceWith,
} from './service.js';
import { SHADE_DTS } from './ambient.js';
import { compile } from '../compiler/ts/compile.js';

const URI = 'random-seed.ts';

interface Verdict {
  readonly editor: string[];
  readonly typescript: string[];
  readonly compiler: string[];
  readonly emits: boolean;
}

function measure(source: string): Verdict {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source);
  const shown = service.getDiagnostics(URI);
  const halves = createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge: false });
  halves.openDocument(URI, source);
  const result = compile(source);
  return {
    editor: shown.map((d) => `${d.source ?? '?'} ${String(d.code)} ${d.message.split('\n')[0]!}`),
    typescript: halves
      .getDiagnostics(URI)
      .filter((d) => d.source === 'typescript')
      .map((d) => `TS${String(d.code)} ${d.message.split('\n')[0]!}`),
    compiler: result.diagnostics.map((d) => `${d.code} ${d.message}`),
    emits: result.wgsl !== undefined,
  };
}

const seeded = (annotation: string): string =>
  `"use typeshade"\nexport function f(s: ${annotation}): f32 {\n  return random(s)\n}\n`;

const literal = (written: string): string =>
  `"use typeshade"\nexport function f(): f32 {\n  return random(${written})\n}\n`;

describe('the declaration of `random`', () => {
  it('takes the seed the compiler takes, and returns an f32', () => {
    expect(SHADE_DTS).toContain('declare function random(seed: f32 | vec2 | vec3): f32');
    expect(SHADE_DTS).not.toContain('declare function random(seed: number | vec2 | vec3)');
  });
});

describe('a seed the compiler refuses', () => {
  const refused: Readonly<Record<string, string>> = {
    u32: 'random(seed) seed must be f32, vec2, or vec3; got u32.',
    i32: 'random(seed) seed must be f32, vec2, or vec3; got i32.',
    f64: 'random(seed) seed must be f32, vec2, or vec3; got f64.',
  };

  for (const [annotation, sentence] of Object.entries(refused)) {
    it(`refuses a ${annotation} seed in one sentence, in both halves, and emits nothing`, () => {
      const verdict = measure(seeded(annotation));
      expect(verdict.compiler).toEqual([`TS8003 ${sentence}`]);
      expect(verdict.editor).toEqual([`typeshade TS8003 ${sentence}`]);
      expect(verdict.emits).toBe(false);
    });

    it(`the ${annotation} seed reaches the editor only as the compiler's sentence`, () => {
      expect(measure(seeded(annotation)).typescript).toEqual([]);
    });
  }

  it('a vec4 seed is the shape a required brand gives: TypeScript speaks too', () => {
    const verdict = measure(seeded('vec4'));
    expect(verdict.compiler).toEqual([
      'TS8003 random(seed) seed must be f32, vec2, or vec3; got vec4.',
    ]);
    expect(verdict.typescript.map((d) => d.split(' ')[0])).toEqual(['TS2345']);
    expect(verdict.typescript[0]).toContain(
      "is not assignable to parameter of type 'vec2 | vec3 | f32'",
    );
    expect(verdict.editor).toEqual([
      'typeshade TS8003 random(seed) seed must be f32, vec2, or vec3; got vec4.',
    ]);
    expect(verdict.emits).toBe(false);
  });
});

describe('a seed that must keep compiling', () => {
  const accepted: Readonly<Record<string, string>> = {
    'an f32 parameter': seeded('f32'),
    'a vec2 parameter': seeded('vec2'),
    'a vec3 parameter': seeded('vec3'),
    'a float literal': literal('0.5'),
    'an integer literal': literal('3'),
    'an f32 local from a literal':
      '"use typeshade"\nexport function f(): f32 {\n  const s: f32 = 0.5\n  return random(s)\n}\n',
  };

  for (const [what, source] of Object.entries(accepted)) {
    it(`${what} compiles with no diagnostic in either half`, () => {
      const verdict = measure(source);
      expect(verdict.editor).toEqual([]);
      expect(verdict.compiler).toEqual([]);
      expect(verdict.emits).toBe(true);
    });
  }

  it('the integer literal is the same seed as the float literal it stands for', () => {
    expect(compile(literal('3')).wgsl).toEqual(compile(literal('3.')).wgsl);
  });
});
