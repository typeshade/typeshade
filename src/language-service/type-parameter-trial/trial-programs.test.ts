import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';
import { shader, UNCALLED } from './trial-fixtures.js';

const PAIR = 'T extends f32 | vec2';
const generic = (name: string, body: string): string =>
  `export function ${name}<${PAIR}>(f: T): T { ${body} }`;

const right = (name: string): string => generic(name, 'return f * 2.;');
const wrong = (name: string): string => generic(name, 'return f * vec3(1.);');

const linesOfReports = (declarations: readonly string[], body = UNCALLED): readonly number[] => {
  const source = shader(declarations.join('\n'), body);
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  const lines = service.getDiagnostics('a.shade.ts').map(({ range }) => range.start.line);
  return [...new Set(lines)];
};

describe('the trial of the generics of one file (Rule 12.7)', () => {
  it('judges each generic by itself', () => {
    expect(linesOfReports([right('a'), wrong('b'), right('c')])).toEqual([2]);
  });

  it('judges a generic beside one that the program calls', () => {
    const call = 'return vec4(a(uv), 1., 1.);';
    expect(linesOfReports([right('a'), wrong('b'), right('c')], call)).toEqual([2]);
  });

  it('keeps the reports of a generic whose instance breaks another function', () => {
    const scalarOnly = 'function k<T extends f32 | vec2>(f: T): T { const s: f32 = f; return f; }';
    const caller = generic('b', 'return k(f * 2.);');
    const call = 'return vec4(k(uv.x));';
    expect(linesOfReports([scalarOnly, right('a'), caller, right('c')], call)).toEqual([3]);
  });

  it('judges generics that call each other', () => {
    const declarations = [generic('a', 'return b(f * 2.);'), generic('b', 'return f * 2.;')];
    expect(linesOfReports(declarations)).toEqual([]);
  });

  it('judges a local generic inside a generic', () => {
    const inner = (body: string): string =>
      `const k = <U extends f32 | vec2>(x: U): U => ${body}; return f * 2.;`;
    expect(linesOfReports([generic('a', inner('x * 2.'))])).toEqual([]);
    expect(linesOfReports([generic('a', inner('x * vec3(1.)'))])).toEqual([1]);
  });

  it.each([
    ['a rest parameter', `function e<${PAIR}>(f: T, ...g: T[]): T { return f * 2.; }`],
    ['a private method', `class B { private e<${PAIR}>(f: T): T { return f * 2.; } }`],
    [
      'more than 64 bindings',
      'type N = f32 | i32 | u32 | vec2 | vec3 | vec4 | vec2i | vec3i | vec4i;\n' +
        'function e<T extends N, U extends N>(f: T, g: U): T { return f * f; }',
    ],
  ])('keeps the reports of a generic that it cannot call: %s', (_, declaration) => {
    const { compiler, editor } = bothHalves(shader(declaration, UNCALLED));
    expect(compiler).toEqual([]);
    expect(editor[0]).toStartWith("typescript 2322: Type 'number' is not assignable to type 'T'.");
  });
});

describe('the trial in a program of several files (Rule 12.7)', () => {
  const files: Record<string, string> = {
    '/types.shade.ts': '"use typeshade";\nexport type N = f32 | vec2;\n',
    '/library.shade.ts': `"use typeshade";\nimport type { N } from './types.shade';\n${[
      'export function e<T extends N>(f: T): T { return f * 2.; }',
      wrong('w'),
    ].join('\n')}\n`,
    '/entry.shade.ts': shader(
      `import { e } from './library.shade';\n${generic('g', 'return e(f * 2.);')}`,
      'return vec4(e(uv), 1., 1.);',
    ),
  };
  const linesIn = (service: ReturnType<typeof createTypeshadeLanguageService>, uri: string) =>
    service.getDiagnostics(uri).map(({ range }) => range.start.line);

  it('judges a library alone and beside the program that imports it', () => {
    const service = createTypeshadeLanguageService({ readDocument: (uri) => files[uri] });
    service.openDocument('/library.shade.ts', files['/library.shade.ts']!);
    expect(linesIn(service, '/library.shade.ts')).toEqual([3, 3]);
    service.openDocument('/entry.shade.ts', files['/entry.shade.ts']!);
    expect(linesIn(service, '/entry.shade.ts')).toEqual([]);
    expect(linesIn(service, '/library.shade.ts')).toEqual([3, 3]);
  });

  it('judges each edit of an open file', () => {
    const service = createTypeshadeLanguageService();
    const reportsOf = (declaration: string): readonly number[] => {
      service.openDocument('/a.shade.ts', shader(declaration, UNCALLED));
      return linesIn(service, '/a.shade.ts');
    };
    expect(reportsOf(right('a'))).toEqual([]);
    expect(reportsOf(wrong('a'))).toEqual([1, 1]);
    expect(reportsOf(right('a'))).toEqual([]);
  });
});
