import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../service.js';
import { shader, UNCALLED } from './trial-fixtures.js';

const PAIR = 'T extends f32 | vec2';
const generic = (name: string, body: string): string =>
  `export function ${name}<${PAIR}>(f: T): T { ${body} }`;

const right = (name: string): string => generic(name, 'return f * 2.;');
const wrong = (name: string): string => generic(name, 'return f * vec3(1.);');

interface Reports {
  readonly compiler: readonly string[];
  readonly editor: readonly string[];
}

const NUMBER_TO_T = '2322';
const LEFT_OPERAND = '2362';
const NOTHING: Reports = { compiler: [], editor: [] };
const keptAt = (...lines: readonly number[]): Reports => ({
  compiler: [],
  editor: lines.flatMap((line) => [
    `${String(line)}: ${NUMBER_TO_T}`,
    `${String(line)}: ${LEFT_OPERAND}`,
  ]),
});

const reportsIn = (
  source: string,
  uri = '/a.shade.ts',
  readDocument?: (uri: string) => string | undefined,
): Reports => {
  const service = createTypeshadeLanguageService(readDocument && { readDocument });
  service.openDocument(uri, source);
  return {
    compiler: compile(source, { fileName: uri, ...(readDocument && { readDocument }) })
      .diagnostics.filter(({ category }) => category === 'error')
      .map(({ line, code }) => `${String(line - 1)}: ${String(code)}`),
    editor: service
      .getDiagnostics(uri)
      .map(({ range, code }) => `${String(range.start.line)}: ${String(code)}`),
  };
};

const reportsOf = (declarations: readonly string[], body = UNCALLED): Reports =>
  reportsIn(shader(declarations.join('\n'), body));

const CALLS_A = 'return vec4(a(uv), 1., 1.);';
const scalarOnly = (name: string): string => generic(name, 'const s = f as f32; return f;');

describe('the trial of the generics of one file (Rule 12.7)', () => {
  it('judges each generic by itself', () => {
    const declarations = [right('a'), wrong('b'), right('c')];
    expect(reportsOf(declarations)).toEqual(keptAt(2));
    expect(reportsOf(declarations, CALLS_A)).toEqual(keptAt(2));
  });

  it('judges a good generic beside an error of another function', () => {
    const bad = 'function bad(): f32 { return vec2(1.); }';
    const only: Reports = { compiler: ['1: TS8003'], editor: ['1: TS8003'] };
    expect(reportsOf([bad, right('a')])).toEqual(only);
    expect(reportsOf([bad, generic('a', 'return f * bad();')])).toEqual(only);
  });

  it('keeps the reports of each generic whose instance breaks one helper', () => {
    const callers = [generic('b', 'return k(f * 2.);'), generic('d', 'return k(f * 2.);')];
    const declarations = [scalarOnly('k'), right('a'), callers[0]!, right('c'), callers[1]!];
    expect(reportsOf(declarations, 'return vec4(k(uv.x));')).toEqual(keptAt(3, 5));
  });

  it('keeps the reports of each caller of a broken method', () => {
    const holder = `class K { static k<${PAIR}>(f: T): T { const s = f as f32; return f; } }`;
    const callers = [generic('b', 'return K.k(f * 2.);'), generic('d', 'return K.k(f * 2.);')];
    const declarations = [holder, right('a'), callers[0]!, callers[1]!];
    expect(reportsOf(declarations, 'return vec4(K.k(uv.x));')).toEqual(keptAt(3, 4));
  });

  it('keeps the reports of the callers of an instance that the program breaks first', () => {
    const declarations = [scalarOnly('k'), generic('b', 'return k(f * 2.);'), right('a')];
    expect(reportsOf(declarations, 'return vec4(k(uv), 1., 1.);')).toEqual({
      compiler: ['1: TS8003'],
      editor: ['1: TS8003', ...keptAt(2).editor],
    });
  });

  it('keeps no report of a caller of a generic that is wrong itself', () => {
    const caller = generic('b', 'return k(f * 2.);');
    expect(reportsOf([wrong('k'), caller])).toEqual(keptAt(1));
    expect(reportsOf([caller, wrong('k')])).toEqual(keptAt(2));
  });

  it('keeps all reports when an error belongs to no generic', () => {
    const signature = `function k<${PAIR}>(f: T): mat2x2<T> { return f; }`;
    const reports = reportsOf([signature, generic('b', 'k(f); return f * 2.;'), right('a')]);
    expect(reports).toEqual({ compiler: [], editor: ['1: 2344', ...keptAt(2, 3).editor] });
  });

  it('judges generics that call each other', () => {
    const declarations = [generic('a', 'return b(f * 2.);'), generic('b', 'return f * 2.;')];
    expect(reportsOf(declarations)).toEqual(NOTHING);
  });

  it('judges a local generic inside a generic', () => {
    const inner = (body: string): string =>
      `const k = <U extends f32 | vec2>(x: U): U => ${body}; return f * 2.;`;
    expect(reportsOf([generic('a', inner('x * 2.'))])).toEqual(NOTHING);
    const { compiler, editor } = reportsOf([generic('a', inner('x * vec3(1.)'))]);
    expect(compiler).toEqual([]);
    expect([...editor].sort()).toEqual([...keptAt(1, 1).editor].sort());
  });

  it('knows a type that the editor inferred after an added function', () => {
    const inferred = [
      'function mk() { return 3000000000 | 0; }',
      'function t(): u32 { return u32(mk()); }',
    ];
    expect(reportsOf([right('a'), ...inferred])).toEqual(NOTHING);
  });

  it.each([
    ['a rest parameter', `function e<${PAIR}>(f: T, ...g: T[]): T { return f * 2.; }`],
    ['a private method', `class B { private e<${PAIR}>(f: T): T { return f * 2.; } }`],
    [
      'a method of a class with a type parameter that is no number',
      `class B<K> { k: K; constructor(k: K) { this.k = k; } e<${PAIR}>(f: T): T { return f * 2.; } }`,
    ],
    [
      'a method of a class with no name',
      `export default class { e<${PAIR}>(f: T): T { return f * 2.; } }`,
    ],
    [
      'a class with no name',
      `export default class<${PAIR}> { v: T; constructor(v: T) { this.v = v; } m(): T { return this.v * 2.; } }`,
    ],
    [
      'a function parameter whose input writes no type',
      `function e<${PAIR}>(f: T, g: (x) => T): T { return f * 2.; }`,
    ],
    ['a parameter that writes no type', `function e<${PAIR}>(f: T, g, h: T): T { return f * 2.; }`],
    ['a method of an object', `const o = { e<${PAIR}>(f: T): T { return f * 2.; } };`],
    [
      'an abstract class',
      `abstract class B<${PAIR}> { v: T; constructor(v: T) { this.v = v; } e(): T { return this.v * 2.; } }`,
    ],
    [
      'a second type parameter with no constraint',
      `function e<${PAIR}, U>(f: T, g: U): T { return f * 2.; }`,
    ],
    [
      'a function parameter whose type is an alias',
      `type G = (x: vec2) => vec2; function e<${PAIR}>(f: T, g: G): T { return f * 2.; }`,
    ],
  ])('keeps the reports of a generic that it cannot call: %s', (_, declaration) => {
    expect(reportsOf([declaration, right('a')])).toEqual(keptAt(1));
  });

  it('judges two generics on one line', () => {
    expect(reportsIn(shader(right('a') + right('c'), UNCALLED))).toEqual(NOTHING);
    expect(reportsIn(shader(right('a') + wrong('c'), UNCALLED))).toEqual(keptAt(1));
  });

  it('keeps the reports of a local generic inside a wrong one', () => {
    const inner = 'const k = <U extends f32 | vec2>(x: U): U => x * 2.;';
    const { compiler, editor } = reportsOf([
      generic('a', `${inner} return f * vec3(1.);`),
      right('b'),
    ]);
    expect(compiler).toEqual([]);
    expect([...editor].sort()).toEqual([...keptAt(1, 1).editor].sort());
  });

  it('keeps the reports of a caller of a wrong helper that calls itself', () => {
    const helper = generic('k', 'const s = f as f32; return k(f);');
    const { editor } = reportsOf([helper, generic('b', 'return k(f * 2.);'), right('a')]);
    expect(editor).toEqual(keptAt(2).editor);
  });

  it('judges a generic that the compiler warns about', () => {
    const warned = generic(
      'a',
      'let k: f32 | undefined = 2.; const c = (): void => { k = undefined; }; if (k !== undefined) { c(); return f * k; } return f * 2.;',
    );
    expect(reportsOf([warned])).toEqual(NOTHING);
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
  const read = (uri: string): string | undefined => files[uri];

  it('judges a library alone and beside the program that imports it', () => {
    const service = createTypeshadeLanguageService({ readDocument: read });
    const linesIn = (uri: string): readonly string[] =>
      service
        .getDiagnostics(uri)
        .map(({ range, code }) => `${String(range.start.line)}: ${String(code)}`);
    service.openDocument('/library.shade.ts', files['/library.shade.ts']!);
    expect(linesIn('/library.shade.ts')).toEqual(keptAt(3).editor);
    service.openDocument('/entry.shade.ts', files['/entry.shade.ts']!);
    expect(linesIn('/entry.shade.ts')).toEqual([]);
    expect(linesIn('/library.shade.ts')).toEqual(keptAt(3).editor);
    expect(reportsIn(files['/entry.shade.ts']!, '/entry.shade.ts', read)).toEqual(NOTHING);
  });

  it.each([
    ['f32 | vec2', ['2322', '2362']],
    ['number', ['2322']],
  ])('keeps the reports of each caller of an imported helper: %s', (bound, codes) => {
    const helper = `"use typeshade";
export function sc<T extends ${bound}>(x: T): T { const s: f32 = x; return x; }
export function u(): f32 { return sc(1.); }
`;
    const caller = (name: string): string =>
      `export function ${name}<T extends ${bound}>(x: T): T { return sc(x * 2.); }`;
    const source = shader(
      ["import { sc } from './h.shade';", caller('g0'), caller('g1')].join('\n'),
      UNCALLED,
    );
    const reports = reportsIn(source, '/a.shade.ts', (uri) =>
      uri === '/h.shade.ts' ? helper : undefined,
    );
    expect(reports).toEqual({
      compiler: [],
      editor: [2, 3].flatMap((line) => codes.map((code) => `${String(line)}: ${code}`)),
    });
  });

  const besideHelper = (helper: string, declarations: readonly string[], body = UNCALLED) =>
    reportsIn(
      shader(["import { k } from './h.shade';", ...declarations].join('\n'), body),
      '/a.shade.ts',
      (uri) => (uri === '/h.shade.ts' ? `"use typeshade";\n${helper}\n` : undefined),
    );
  const exported = (body: string, padding = 0): string =>
    `${' '.repeat(padding)}export function k<T extends f32 | vec2>(f: T): T { ${body} }`;

  it('does not read a place of another file as a place of its own', () => {
    const declarations = [right('a'), generic('b', 'return k(f * 2.);')];
    for (const padding of [0, 40, 80]) {
      const helper = exported('const s: f32 = f; return f;', padding);
      expect(besideHelper(helper, declarations).editor).toEqual(keptAt(3).editor);
    }
  });

  it('does not read a function of another file as one of its own', () => {
    const at = shader("import { k } from './h.shade';", '').indexOf('@fragment');
    const helper = exported('return f;').replace('export', ' '.repeat(at - 16) + 'export');
    expect(besideHelper(helper, [wrong('a')], 'return vec4(k(uv), 1., 1.);')).toEqual(keptAt(2));
  });

  it('judges a generic beside an error that another file had before', () => {
    const helper = `${exported('const s: f32 = f; return f;', 400)}\nexport function u(): vec2 { return k(vec2(1.)); }`;
    const { editor } = besideHelper(helper, [right('a')], 'return vec4(k(uv), 1., 1.);');
    expect(editor.filter((line) => line.startsWith('2:'))).toEqual([]);
  });

  it('judges each edit of an open file', () => {
    const service = createTypeshadeLanguageService();
    const countOf = (declaration: string): number => {
      service.openDocument('/a.shade.ts', shader(declaration, UNCALLED));
      return service.getDiagnostics('/a.shade.ts').length;
    };
    expect([right('a'), wrong('a'), right('a')].map(countOf)).toEqual([0, 2, 0]);
  });
});
