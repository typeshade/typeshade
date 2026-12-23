// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';

const LIB = `"use typeshade";
/** Projects a point. */
export declare function hostProject(p: vec2, height: f32): vec4;
`;

const MAIN = `"use typeshade";
import { hostProject } from './lib.shade.ts';
export function at(p: vec2): vec4 { return hostProject(p, 0.); }
`;

const service = createTypeshadeLanguageService({
  readDocument: (file) => (file.endsWith('lib.shade.ts') ? LIB : undefined),
});
service.openDocument('a.shade.ts', MAIN);
service.openDocument('lib.shade.ts', LIB);

const at = (text: string, needle: string, nth = 0): { line: number; character: number } => {
  let offset = text.indexOf(needle);
  for (let i = 0; i < nth; i++) offset = text.indexOf(needle, offset + 1);
  const before = text.slice(0, offset).split('\n');
  return { line: before.length - 1, character: before.at(-1)!.length };
};

const PLACES: readonly (readonly [string, string, string, number])[] = [
  ['the declaration', 'lib.shade.ts', LIB, 0],
  ['an import', 'a.shade.ts', MAIN, 0],
  ['a call', 'a.shade.ts', MAIN, 1],
];

describe('the editor on a host function (D10)', () => {
  for (const [name, uri, text, nth] of PLACES) {
    it(`shows the signature, the doc comment and who supplies it on ${name}`, () => {
      const shown = service.getHover(uri, at(text, 'hostProject', nth))!.contents;
      expect(shown).toContain('hostProject(p: vec2, height: f32): vec4');
      expect(shown).toContain('supplied by the host');
      expect(shown).toContain('Projects a point.');
    });
  }

  it('says nothing of the kind on a function with a body', () => {
    expect(service.getHover('a.shade.ts', at(MAIN, 'at('))!.contents).not.toContain(
      'supplied by the host',
    );
  });

  it('goes to the declaration', () => {
    const found = service.getDefinition('a.shade.ts', at(MAIN, 'hostProject', 1));
    expect(found.map((d) => [d.uri, d.range.start])).toEqual([
      ['lib.shade.ts', at(LIB, 'hostProject')],
    ]);
  });

  it('completes the name', () => {
    const labels = service.getCompletions('a.shade.ts', at(MAIN, 'p, 0.')).map((c) => c.label);
    expect(labels).toContain('hostProject');
  });
});
