// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../service.js';
import type { TypeshadeLanguageService } from '../service.js';

const URI = '/a.shade.ts';
const LIB = '/lib.shade.ts';
const HEAD = '"use typeshade";\n';
const S = 'interface S { v: f32; w: f32 }\n';

const PROGRAMS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'a pattern and a literal of one local': {
    [URI]: `${S}export function f(s: S): f32 { const { v } = s; const t: S = { v, w: 1. }; return t.v + v; }`,
  },
  'a plain local in a literal': {
    [URI]: `${S}export function f(s: S): f32 { const v = s.v; const t: S = { v, w: 1. }; return t.v + v; }`,
  },
  'a nested literal': {
    [URI]: `${S}interface O { i: S }\nexport function f(s: S): f32 { const { v, w } = s; const t: O = { i: { v, w } }; return t.i.v + v + w; }`,
  },
  'two literals and a loop': {
    [URI]: `${S}export function f(s: S): f32 { const { v } = s; let t: S = { v, w: 1. }; for (let i = 0; i < 2; i++) { t = { v, w: t.w + v }; } return t.v + v; }`,
  },
  'a module uniform': {
    [URI]: `${S}const v = uniform<f32>(0);\nexport function f(): f32 { const t: S = { v, w: 1. }; return t.v + v; }`,
  },
  'an arrow that returns a literal': {
    [URI]: `${S}export const g = (x: f32): S => { const v = x; return { v, w: x }; };\nexport function f(): f32 { return g(1.).v; }`,
  },
  'an imported struct': {
    [LIB]: `export ${S}`,
    [URI]: `import { S } from './lib.shade';\nexport function f(s: S): f32 { const { v } = s; const t: S = { v, w: 1. }; return t.v + v; }`,
  },
  'an imported value in a literal': {
    [LIB]: 'export const v: f32 = 1.;\n',
    [URI]: `import { v } from './lib.shade';\n${S}export function f(): f32 { const t: S = { v, w: 1. }; return t.v + v; }`,
  },
};

type Files = Readonly<Record<string, string>>;

function wgslOf(files: Files): string {
  const result = compile(files[URI]!, { fileName: URI, readDocument: (name) => files[name] });
  expect(result.diagnostics).toEqual([]);
  return result.wgsl!;
}

function opened(files: Files): TypeshadeLanguageService {
  const service = createTypeshadeLanguageService({ readDocument: (name) => files[name] });
  for (const [uri, text] of Object.entries(files)) service.openDocument(uri, text);
  return service;
}

interface Edit {
  readonly uri: string;
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

function editsAt(service: TypeshadeLanguageService, uri: string, offset: number): Edit[] {
  const found = service.rename(uri, service.positionAt(uri, offset), 'zz');
  return Object.entries(found)
    .flatMap(([at, edits]) =>
      edits.map((edit) => ({
        uri: at,
        start: service.offsetAt(at, edit.range.start),
        end: service.offsetAt(at, edit.range.end),
        newText: edit.newText,
      })),
    )
    .sort((a, b) => a.uri.localeCompare(b.uri) || a.start - b.start);
}

function applied(files: Files, edits: readonly Edit[]): Files {
  const after: Record<string, string> = { ...files };
  for (const { uri, start, end, newText } of [...edits].reverse()) {
    after[uri] = after[uri]!.slice(0, start) + newText + after[uri]!.slice(end);
  }
  return after;
}

describe('every caret of one symbol renames the same places', () => {
  it.each(Object.entries(PROGRAMS))(
    '%s',
    (_name, sources) => {
      const files = Object.fromEntries(
        Object.entries(sources).map(([uri, text]) => [uri, HEAD + text]),
      );
      const before = wgslOf(files);
      const service = opened(files);
      const sets = new Map<string, readonly Edit[]>();
      let renamed = 0;
      for (const found of files[URI]!.matchAll(/(?<![\w$.'/])[A-Za-z_]\w*|(?<=\.)[A-Za-z_]\w*/g)) {
        for (let at = found.index; at <= found.index + found[0].length; at++) {
          const edits = editsAt(service, URI, at);
          if (edits.length === 0) continue;
          renamed++;
          const key = JSON.stringify(edits);
          if (sets.has(key)) continue;
          sets.set(key, edits);
          const after = applied(files, edits);
          const { uri, start, end } = edits[0]!;
          const name = files[uri]!.slice(start, end);
          expect(wgslOf(after).replace(/\bzz\b/g, name), `${name} at ${at}`).toBe(before);
          expect(opened(after).getDiagnostics(URI), `${name} at ${at}`).toEqual([]);
        }
      }
      expect(renamed).toBeGreaterThan(0);
      for (const edits of sets.values()) {
        for (const edit of edits.filter((e) => e.uri === URI && !e.newText.startsWith('zz:'))) {
          expect(editsAt(service, URI, edit.start), `the caret at ${edit.start}`).toEqual([
            ...edits,
          ]);
        }
      }
    },
    60000,
  );
});
