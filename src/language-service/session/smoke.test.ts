import { describe, expect, it } from 'vitest';
import { createTypeshadeLanguageService } from '../service.js';

describe('smoke', () => {
  it('diagnoses', () => {
    const s = createTypeshadeLanguageService();
    s.openDocument('a.ts', '"use typeshade";\nexport function f(): f32 { return true; }\n');
    const d = s.getDiagnostics('a.ts');
    console.log(JSON.stringify(d.map((x) => [x.code, x.message, x.span, x.source])));
    expect(d.map((x) => [x.code, x.message, x.span, x.source])).toEqual([]);
  });
});
