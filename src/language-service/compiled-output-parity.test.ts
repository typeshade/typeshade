import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import { compile } from '../compiler/ts/compile.js';
import { shadeExamples } from '../../examples/_shade.js';

const EXAMPLES = join(dirname(fileURLToPath(import.meta.url)), '../../examples');

const REORDERED = new Set<string>();

const lines = (text: string | undefined): string[] =>
  (text ?? '')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .sort();

const readExample = (name: string): string | undefined => {
  try {
    return readFileSync(join(EXAMPLES, name), 'utf8');
  } catch {
    return undefined;
  }
};

describe("getCompiledOutput prints compile()'s WGSL and GLSL", () => {
  it('reads a corpus with an override and a rewritten sample in it (the instrument)', () => {
    const texts = shadeExamples.map((e) =>
      compile(readExample(e.file)!, { fileName: e.file, readDocument: readExample }),
    );
    expect(shadeExamples.length).toBeGreaterThan(50);
    expect(texts.some((r) => /^override /m.test(r.wgsl ?? ''))).toBe(true);
    expect(texts.some((r) => /textureSampleGrad\(/.test(r.wgsl ?? ''))).toBe(true);
    expect(texts.some((r) => /^diagnostic\(/m.test(r.wgsl ?? ''))).toBe(false);
  });

  for (const example of shadeExamples) {
    it(example.file, () => {
      const source = readExample(example.file)!;
      const compiled = compile(source, { fileName: example.file, readDocument: readExample });
      const service = createTypeshadeLanguageService({ readDocument: readExample });
      service.openDocument(example.file, source, 1);
      const wgsl = service.getCompiledOutput(example.file, 'wgsl');
      expect(wgsl?.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const pairs: [string | undefined, string | undefined][] = [[wgsl?.text, compiled.wgsl]];
      if (compiled.glsl !== undefined)
        for (const stage of ['vertex', 'fragment'] as const)
          pairs.push([
            service.getCompiledOutput(example.file, `glsl-${stage}`)?.text,
            compiled.glsl[stage],
          ]);
      if (!REORDERED.has(example.file)) {
        for (const [pane, compiler] of pairs) expect(pane).toBe(compiler);
        return;
      }
      for (const [pane, compiler] of pairs) expect(lines(pane)).toEqual(lines(compiler));
      expect(pairs.some(([pane, compiler]) => pane !== compiler)).toBe(true);
    });
  }
});
