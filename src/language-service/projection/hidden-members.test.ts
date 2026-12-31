import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { planInsertions } from '../projection.js';
import { createTypeshadeLanguageService } from '../service.js';

const marksIn = (body: string): string[] => {
  const source = `"use typeshade";\n${body}\n`;
  return planInsertions(source, 'a.shade.ts').map(
    ({ at, text }) => `${source.slice(source.lastIndexOf('class', at), at)}|${text}`,
  );
};

const MARK = '; readonly [key: symbol]: never;';

describe('a class with a member that keyof leaves out has a mark in the program of the editor', () => {
  it.each([
    'private k: f32 = 0.;',
    'protected k: f32 = 0.;',
    '#k: f32 = 0.;',
    'constructor(private readonly k: f32) {}',
    'private get k(): f32 { return 1.; }',
    'private k(): f32 { return 1.; }',
  ])('marks: %s', (member) => {
    expect(marksIn(`class A { ${member} }`)).toEqual([`class A { ${member} |${MARK}`]);
  });

  it.each([
    'k: f32 = 0.; // private',
    'constructor(k: f32) {}',
    'private static k: f32 = 0.;',
    'static #k: f32 = 0.;',
    'private k: f32 = 0.; [key: symbol]: f32;',
  ])('does not mark: %s', (member) => {
    expect(marksIn(`class A { ${member} }`)).toEqual([]);
  });

  it('does not mark a class of a file with no directive, or a class with no closing brace', () => {
    const plain = 'class A { private k = 0; }\n';
    expect(planInsertions(plain, 'a.ts')).toEqual([]);
    expect(marksIn('class A { private k: f32 = 0.;')).toEqual([]);
  });

  it('leaves keyof of the class to its public members in each value position', () => {
    bothTake(`"use typeshade";
class P { private k: f32 = 1.; a: f32 = 1.; b: f32 = 2.; }
function f<T extends { [K in keyof T]: f32 }>(v: T): f32 { return 1.; }
@fragment
export function main(): vec4 { return vec4(f(new P())); }
`);
  });

  it('completes a modifier of the first member as in a class with no mark', () => {
    const labels = (source: string): string[] => {
      const service = createTypeshadeLanguageService();
      service.openDocument('a.shade.ts', `"use typeshade";\n${source}\n`);
      const at = { line: 1, character: source.indexOf('read') + 4 };
      return service.getCompletions('a.shade.ts', at).map((c) => c.label);
    };
    expect(labels('class P { readonly n!: f32; private k!: f32; }')).toEqual(
      labels('class P { readonly n!: f32; k!: f32; }'),
    );
  });

  it('quotes a class of a file that is not open as its author wrote it', () => {
    const lib = `"use typeshade";
export function g(): f32 { const C = class { private k: f32 = 1.; }; return 1.; }
`;
    const service = createTypeshadeLanguageService({
      readDocument: (file) => (file === 'lib.shade.ts' ? lib : undefined),
    });
    service.openDocument(
      'a.shade.ts',
      `"use typeshade";
import { g } from "./lib.shade";
@fragment
export function main(): vec4 { return vec4(g()); }
`,
    );
    const output = service.getCompiledOutput('a.shade.ts', 'wgsl');
    expect(output?.diagnostics.map((d) => d.message).join()).toContain(
      'class { private k: f32 = 1.; }',
    );
  });

  it('marks each class where it stands', () => {
    expect(
      marksIn('class A { n!: f32; }\nnamespace N { export class B<T> { private v!: T; } }'),
    ).toEqual([`class B<T> { private v!: T; |${MARK}`]);
  });

  it('keeps the refusal of an index signature that the author writes', () => {
    const halves = bothHalves(`"use typeshade";
class A { private k: f32 = 0.; readonly [key: symbol]: unknown; }
export function f(): f32 { return 1.; }
`);
    const refusal =
      'typeshade TS8035: An index signature has no layout; a struct is exactly the fields written here.';
    expect(halves.compiler).toEqual([refusal]);
    expect(halves.editor).toEqual([refusal]);
  });

  it('shows the mark at no position, and keeps the positions of the line', () => {
    const lib = `"use typeshade";\nexport class P { private k: f32 = 1.; n: f32 = 2.; }\n`;
    const source = `"use typeshade";
import { P } from "./lib.shade";
class A { private k: f32 = 1.; n: f32 = 2.; }
export function f(): f32 {
  const a = { ...new A() };
  return a.n + new A().n + new P().n;
}
`;
    const service = createTypeshadeLanguageService({
      readDocument: (file) => (file === 'lib.shade.ts' ? lib : undefined),
    });
    service.openDocument('a.shade.ts', source);
    const lines = source.split('\n');
    const words = lines.flatMap((text, line) =>
      [...text.matchAll(/\w+/g)].map(({ index }) => ({ line, character: index })),
    );
    const shown = words.flatMap((at) => [
      service.getHover('a.shade.ts', at),
      service.getDefinition('a.shade.ts', at),
      service.getCompletions('a.shade.ts', at),
    ]);
    expect(JSON.stringify(shown)).not.toContain('symbol]');
    const empty = createTypeshadeLanguageService();
    empty.openDocument(
      'e.shade.ts',
      `"use typeshade";
class E { private k: f32 = 1.; }
export function f(): f32 { const e = { ...new E() }; return 1.; }
`,
    );
    expect(empty.getHover('e.shade.ts', { line: 2, character: 33 })?.contents).toContain('e: {}');
    const at = (line: number, text: string) => ({ line, character: lines[line]!.indexOf(text) });
    expect(service.getHover('a.shade.ts', at(2, 'n: f32'))?.range).toEqual({
      start: at(2, 'n: f32'),
      end: at(2, ': f32 = 2.'),
    });
    const [definition] = service.getDefinition('a.shade.ts', at(5, 'n;')) ?? [];
    expect(definition).toMatchObject({
      uri: 'lib.shade.ts',
      range: { start: { line: 1, character: lib.split('\n')[1]!.indexOf('n: f32') } },
    });
  });
});
