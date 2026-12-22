import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { TS_CODES } from '../codes.js';
import { hostFace } from '../host-face.js';
import {
  relatedSitesOf,
  setRelatedSites,
  noteCycleMembers,
  cycleMembersOf,
  usesOf,
  type TsCompilerDiagnostic,
} from '../diagnostic.js';
import { compileTsSource } from '../source-file.js';
import { giveHostNamesToDiagnostics } from './give-host-names.js';

const BROKEN = '"use typeshade";\nexport function f( { return 1 }';
const NO_DIRECTIVE = 'let x = 1;';
const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

describe('the file name of a compile result', () => {
  it.each([
    'a.shade.ts',
    '/w/a.shade.ts',
    'C:/w/a.shade.ts',
    'file:///w/a.shade.ts',
    'untitled:Untitled-1',
  ])('carries %s on every diagnostic of a syntax error', (fileName) => {
    const { diagnostics } = compileTsSource(BROKEN, { fileName });
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.every((d) => d.code === TS_CODES.SYNTAX)).toBe(true);
    expect(new Set(diagnostics.map((d) => d.fileName))).toEqual(new Set([fileName]));
  });

  it('carries the file name on a missing-directive diagnostic', () => {
    const { diagnostics } = compileTsSource(NO_DIRECTIVE, { fileName: 'untitled:Untitled-1' });
    expect(diagnostics.map((d) => d.fileName)).toEqual(['untitled:Untitled-1']);
  });

  it('carries the file name on the span of each lowered function', () => {
    const { funcs } = compileTsSource(SHADER, { fileName: 'untitled:Untitled-1' });
    expect(funcs.length).toBeGreaterThan(0);
    expect(funcs.map((f) => f.span?.file)).toEqual(funcs.map(() => 'untitled:Untitled-1'));
  });

  it.each([
    ['./a.shade.ts', 'a.shade.ts'],
    ['w/../a.shade.ts', 'a.shade.ts'],
    ['C:\\w\\a.shade.ts', 'C:/w/a.shade.ts'],
  ])('normalizes %s to %s on a diagnostic, as TypeScript normalizes a name', (given, named) => {
    const { diagnostics } = compileTsSource(BROKEN, { fileName: given });
    expect(new Set(diagnostics.map((d) => d.fileName))).toEqual(new Set([named]));
  });

  it('keeps a rooted file name as the program holds it', () => {
    const { diagnostics } = compileTsSource(BROKEN, { fileName: '/w/a.shade.ts' });
    expect(diagnostics[0]!.fileName).toBe('/w/a.shade.ts');
  });

  it.each(['a.shade.ts', 'untitled:Untitled-1'])(
    'carries %s on a diagnostic that compile() adds after the front end',
    (fileName) => {
      const { diagnostics } = compile(SHADER, { fileName, resources: null as never });
      expect(diagnostics.length).toBeGreaterThan(0);
      expect(new Set(diagnostics.map((d) => d.fileName))).toEqual(new Set([fileName]));
    },
  );

  it('lists the file name of a module in the files of hostFace', () => {
    expect(hostFace(SHADER, { fileName: 'untitled:Untitled-1' }).files).toEqual([
      'untitled:Untitled-1',
    ]);
  });
});

describe('giveHostNamesToDiagnostics', () => {
  const at = (fileName: string, start: number): TsCompilerDiagnostic => ({
    message: 'm',
    fileName,
    line: 1,
    character: start + 1,
    category: 'error',
    start,
    length: 1,
    endLine: 1,
    endCharacter: start + 2,
  });

  it('keeps the related sites, the uses and the cycle members of a renamed diagnostic', () => {
    const own = at('/host/b.shade.ts', 3);
    setRelatedSites(own, [at('/host/io.shade.ts', 5), at('/host/b.shade.ts', 7)]);
    noteCycleMembers(own, []);
    const diagnostics = [own];
    giveHostNamesToDiagnostics(diagnostics, '/host/b.shade.ts', 'b.shade.ts');
    const [renamed] = diagnostics;
    expect(renamed!.fileName).toBe('b.shade.ts');
    expect(relatedSitesOf(renamed!).map((s) => [s.fileName, s.start])).toEqual([
      ['/host/io.shade.ts', 5],
      ['b.shade.ts', 7],
    ]);
    expect(cycleMembersOf(renamed!)).toEqual([]);
    expect(usesOf(renamed!)).toEqual(usesOf(own));
  });

  it('renames a related site of the program on a diagnostic of another file', () => {
    const other = at('/host/io.shade.ts', 2);
    setRelatedSites(other, [at('/host/b.shade.ts', 9)]);
    const diagnostics = [other];
    giveHostNamesToDiagnostics(diagnostics, '/host/b.shade.ts', 'b.shade.ts');
    expect(diagnostics[0]!.fileName).toBe('/host/io.shade.ts');
    expect(relatedSitesOf(diagnostics[0]!).map((s) => s.fileName)).toEqual(['b.shade.ts']);
  });
});
