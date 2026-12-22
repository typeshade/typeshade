import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';

const NAME = '/p/lib.shade.ts';
const TEXT = `"use typeshade";\nexport async function lum(c: vec3): f32 {\n  return c.x;\n}\n`;
const SAID =
  '"lum" is async, and a shader function runs to completion in one call: there is no event loop to wait on. Remove "async" and each "await".';

const compiled = (): string[][] =>
  compile(TEXT, { fileName: NAME }).diagnostics.map((d) => [String(d.code), d.message]);

describe('a compile starts from no refusal of an earlier run on the same text', () => {
  it('compile() refuses what the editor refused in the file it holds open, and the editor still does', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(NAME, TEXT);
    try {
      const shown = (): string[][] =>
        service.getDiagnostics(NAME).map((d) => [String(d.code), d.message]);
      expect(shown()).toEqual([['TS8013', SAID]]);
      expect(compiled()).toEqual([['TS8013', SAID]]);
      expect(compiled()).toEqual([['TS8013', SAID]]);
      service.updateDocument(NAME, `${TEXT}\n`);
      service.updateDocument(NAME, TEXT);
      expect(shown()).toEqual([['TS8013', SAID]]);
    } finally {
      service.closeDocument(NAME);
    }
  });
});
