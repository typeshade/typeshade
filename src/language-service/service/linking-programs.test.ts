import { describe, expect, it } from 'bun:test';
import { analyzeSourceFile } from '../service.js';
import { LanguageSession } from '../session/language-session.js';
import { DocumentAnalyses } from './document-analyses.js';
import { programOf } from './linking-programs.js';

const TEXT = '"use typeshade";\nexport function k(): f32 {\n  return 1.;\n}\n';

describe('the program of a document a hover asks for', () => {
  it('is none for a document that is not open, and analyses nothing for it', () => {
    const analysed: string[] = [];
    const session = new LanguageSession({ readDocument: () => TEXT });
    const analyses = new DocumentAnalyses(session, (text, fileName, projection, imports) => {
      analysed.push(fileName);
      return analyzeSourceFile(text, fileName, projection, imports);
    });
    session.openDocument('/p/main.shade.ts', TEXT, undefined);
    expect(programOf(session, analyses, '/p/lib.shade.ts')).toBeUndefined();
    expect(analysed).toEqual([]);
    expect(programOf(session, analyses, '/p/main.shade.ts')?.uri).toBe('/p/main.shade.ts');
    expect(analysed).toEqual(['/p/main.shade.ts']);
  });
});
