// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const SOURCE = `"use typeshade";
export interface array { q: f32 }
class Box { constructor(public v: array) {} get(): array { return this.v; } }
export function f(v: array, w: vec2f): f32 { const b = new Box(v); return b.get().q + w.x; }
export function g<vec2f>(x: vec2f): vec2f { return x; }
`;

const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);
const positionOf = (text: string, after = 0) => {
  const lines = SOURCE.slice(0, SOURCE.indexOf(text) + after).split('\n');
  return { line: lines.length - 1, character: lines.at(-1)!.length };
};
const hover = (text: string, after = 0) =>
  service.getHover('a.shade.ts', positionOf(text, after))?.contents;

describe('a declaration of a library type name in the editor', () => {
  it('shows the declaration of the file on a use', () => {
    expect(bothTake(SOURCE).hover('array, w')).toBe('```ts\ninterface array\n```');
  });

  it('shows the library where a type parameter of another function has the name', () => {
    expect(hover('vec2f): f32')).toContain('two-component vector');
  });

  it('shows a method with its class', () => {
    expect(hover('b.get', 2)).toBe('```ts\n(method) Box.get(): array\n```');
  });

  it('lists the declaration as a struct and gives it no library token', () => {
    const symbols = service.getDocumentSymbols('a.shade.ts').map((s) => [s.name, s.kind]);
    expect(symbols).toContainEqual(['array', 'struct']);
    const { line } = positionOf('interface array');
    const tokens = service.getSemanticTokens('a.shade.ts').filter((t) => t.line === line);
    expect(tokens.filter((t) => t.modifiers.includes('gpu')).map((t) => t.length)).toEqual([3]);
  });

  it('completes the name with no text of the library', () => {
    const items = service.getCompletions('a.shade.ts', positionOf('array, w'));
    const item = items.find((i) => i.label === 'array');
    expect(item).toBeDefined();
    expect(item?.documentation).toBeUndefined();
  });
});

describe('a declaration of a vector name in the editor', () => {
  it('shows the declaration of the file on a use, with no text of the library', () => {
    const source =
      '"use typeshade";\nexport interface vec3 { q: f32 }\nexport function f(v: vec3): f32 { return v.q; }\n';
    expect(bothTake(source).hover('vec3): f32')).toBe('```ts\ninterface vec3\n```');
  });
});

describe('a library type name in declare global', () => {
  it('is refused with one report', () => {
    const global = createTypeshadeLanguageService();
    const source =
      '"use typeshade";\ndeclare global { interface vec3f { q: f32 } }\nexport function f(): f32 { return 1.; }';
    global.openDocument('g.shade.ts', source);
    expect(global.getDiagnostics('g.shade.ts').map((d) => d.code)).toEqual(['TS8014']);
  });
});
