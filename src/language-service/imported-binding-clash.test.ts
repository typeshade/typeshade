import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../testing/both-halves.js';

const VIEW = `"use typeshade";
export class View { m: mat4x4<f32> = mat4x4<f32>(); }
export declare const V: uniform<View>;
export function f(): f32 { return V.m[0][0]; }
`;

const importer = (body: string): string => `"use typeshade";
import { f, View } from './view.shade.js';
${body}
export function g(): f32 { return f(); }
`;

const options = (fileName: string, view: string) => ({
  fileName,
  compile: { readDocument: (name: string) => (name.endsWith('view.shade.ts') ? view : undefined) },
});

const SENTENCE = (importerName: string, viewName: string): string =>
  `Binding "V" is declared in both "${importerName}" and "${viewName}". A program is one module, and the host knows a binding by its name. To share it, declare it in one file and import it in the other; for two resources, rename one.`;

describe('a binding declared in a module and again in the module that imports it (TS8023)', () => {
  it('both halves refuse it, at the declaration of the importer', () => {
    const source = importer('declare const V: uniform<View>;');
    const halves = bothRefuse(
      source,
      'TS8023',
      SENTENCE('/b.shade.ts', '/view.shade.ts'),
      options('/b.shade.ts', VIEW),
    );
    const span = halves.result.diagnostics.find((d) => d.code === 'TS8023')!;
    expect(source.slice(span.start, span.start + span.length)).toBe('V');
    expect(span.fileName).toBe('/b.shade.ts');
  });

  it('both halves take an importer that does not declare it again', () => {
    bothTake(importer(''), options('/b.shade.ts', VIEW));
  });
});
