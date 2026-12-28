// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';
import { asShown, withShownTypes } from './shown-types.js';

const SOURCE = `"use typeshade";
export interface array { q: f32 }
function same<vec2>(a: vec2): vec2 { return a; }
export function f(v: array, w: vec2f): f32 {
  const n = 2;
  const list = new Array(n).fill(w);
  const twice = list[0] * 2.;
  const own = [v, v];
  return twice.x + own[1].q + same(w).y;
}
`;

const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);
const hover = (text: string) => {
  const lines = SOURCE.slice(0, SOURCE.indexOf(text)).split('\n');
  const at = { line: lines.length - 1, character: lines.at(-1)!.length };
  return service.getHover('a.shade.ts', at)?.contents.split('\n')[1];
};

describe('a type that the editor shows where the file hides its name', () => {
  it('names the type of the library and the type of the file apart', () => {
    expect(service.getDiagnostics('a.shade.ts')).toEqual([]);
    expect(hover('list =')).toBe('const list: builtin array<builtin vec2, 2>');
    expect(hover('twice =')).toBe('const twice: builtin vec2');
    expect(hover('v: array')).toBe('(parameter) v: array');
    expect(hover('f(v')).toBe('function f(v: array, w: builtin vec2): f32');
  });

  it('shows the scope of the projection at no position', () => {
    const lines = SOURCE.split('\n');
    const shown = lines.flatMap((text, line) =>
      [...text.matchAll(/\w+/g)].flatMap(({ index, 0: word }) => [
        service.getHover('a.shade.ts', { line, character: index }),
        service.getSignatureHelp('a.shade.ts', { line, character: index + word.length + 1 }),
        service.getDefinition('a.shade.ts', { line, character: index }),
        service.rename('a.shade.ts', { line, character: index }, 'renamed'),
      ]),
    );
    expect(JSON.stringify(shown)).not.toContain('globalThis');
  });
});

describe('a text of TypeScript', () => {
  it.each([
    [
      "Type 'number' is not assignable to type 'globalThis.vec3'.",
      "Type 'number' is not assignable to type 'builtin vec3'.",
    ],
    [`Type 'import("/a").vec3' is no type 'vec3'.`, "Type 'vec3' is no type 'builtin vec3'."],
    [`Type 'import("/a").Foo' is no type 'Foo'.`, `Type 'import("/a").Foo' is no type 'Foo'.`],
    ["Type 'vec3' is not generic.", "Type 'vec3' is not generic."],
  ])('%s', (text, shown) => {
    expect(withShownTypes(text)).toBe(shown);
  });

  it('keeps a member of globalThis that is no library type', () => {
    expect(asShown('globalThis.Foo')).toBe('globalThis.Foo');
  });
});
