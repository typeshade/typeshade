import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { withInMemoryProject } from '../program/in-memory-program.js';
import { aliasCirclesOf } from './circular-aliases.js';

const USE = '"use typeshade";\n';
const reads = (type: string): string =>
  `\nexport function h(x: ${type}): f32 { return 1.; }\n@fragment export function fs(): vec4 { return vec4(1.); }`;
const circle = (...chain: string[]): string =>
  `Type alias "${chain[0]!}" is defined in terms of itself (${chain.join(' -> ')}), so it names no type.`;

const CIRCULAR: readonly (readonly [aliases: string, use: string, chain: readonly string[]])[] = [
  ['type P = P | f32;', 'P', ['P', 'P']],
  ['type P = f32 | P;', 'P', ['P', 'P']],
  ['type P = (P) | null;', 'P', ['P', 'P']],
  ['type P = P | "a";', 'P', ['P', 'P']],
  ['type P = P | ((p: f32) => f32);', 'P', ['P', 'P']],
  ['class A { v: f32 = 0.; }\ntype P = P | A;', 'P', ['P', 'P']],
  ['type P = P & { a: f32 };', 'P', ['P', 'P']],
  ['type P = Q | f32; type Q = P;', 'P', ['P', 'Q', 'P']],
  ['type P = Q | f32; type Q = P;', 'Q', ['P', 'Q', 'P']],
  ['type P = Q | f32; type Q = R | i32; type R = P | u32;', 'R', ['P', 'Q', 'R', 'P']],
  ['type P = P | f32; type S = P | i32;', 'S', ['P', 'P']],
  ['type P<T> = P<T> | T;', 'P<f32>', ['P', 'P']],
  ['type P<T> = P<T[]> | T;', 'P<f32>', ['P', 'P']],
  ['type Id<T> = T; type P = Id<P> | f32;', 'P', ['P', 'P']],
  ['type P = P | f32;', 'P | null', ['P', 'P']],
  ['type P = P | f32;', 'f32', ['P', 'P']],
  ['type P = P;', 'f32', ['P', 'P']],
];

describe('a type alias that is defined in terms of itself is one refusal, at its declaration (issue #2780)', () => {
  it.each(CIRCULAR)('refuses %s where %s is written', (aliases, use, chain) => {
    bothRefuse(`${USE}${aliases}${reads(use)}`, 'TS8002', circle(...chain));
  });

  it('names the line of the alias that closes the circle', () => {
    const { result } = bothHalves(`${USE}type P = Q | f32;\ntype Q = P;${reads('P')}`);
    expect(result.diagnostics.map((d) => d.line)).toEqual([3]);
  });

  it.each([
    ['a field', 'class A { v: P; }\nexport function h(a: A): f32 { return 1.; }'],
    ['a local', 'export function h(x: f32): f32 { let y: P = x; return 1.; }'],
    ['a result', 'export function h(x: f32): P { return x; }'],
    ['a binding', 'declare const u: uniform<P>;'],
    ['a constant', 'const k: P = 1.;\nexport function h(x: f32): f32 { return k; }'],
    ['an entry input', '@fragment export function h(x: P): vec4 { return vec4(1.); }'],
    ['an arrow', 'export function h(x: f32): f32 { const f = (a: P): f32 => 1.; return f(x); }'],
  ])('says it once where the alias types %s', (_place, code) => {
    bothRefuse(`${USE}type P = P | f32;\n${code}`, 'TS8002', circle('P', 'P'));
  });

  it('leaves an argument of an alias that takes none to TypeScript', () => {
    const { compiler, editor } = bothHalves(
      `${USE}type A = f32;\ntype P = A<P> | f32;${reads('f32')}`,
    );
    expect(compiler).toEqual([]);
    expect(editor).toEqual([`typescript 2315: Type 'A' is not generic.`]);
  });

  it('says each circle once', () => {
    bothRefuse(`${USE}type P = P | f32;\ntype Q = Q | i32;${reads('P | Q')}`, 'TS8002', [
      circle('P', 'P'),
      circle('Q', 'Q'),
    ]);
  });

  it('reads an alias of an imported file', () => {
    const files: Readonly<Record<string, string>> = {
      '/b.shade.ts': `${USE}export type P = P | f32;`,
    };
    const { compiler, editor } = bothHalves(
      `${USE}import type { P } from './b.shade.ts';${reads('P')}`,
      {
        fileName: '/a.shade.ts',
        compile: { readDocument: (name: string) => files[name] },
      },
    );
    expect(compiler).toEqual([`typeshade TS8002: ${circle('P', 'P')}`]);
    expect(editor).toEqual([]);
    expect(bothHalves(files['/b.shade.ts']!).editor).toEqual(compiler);
  });
});

describe('a recursion that is not circular keeps its reading', () => {
  it.each([
    'type P = P[] | f32;',
    'type P = [P, f32] | f32;',
    'type P = [Q, f32]; type Q = P | f32;',
    'type P = { a: P } | f32;',
    'type P = (p: P) => f32;',
    'type P = { a: f32; f: (p: P) => f32 };',
  ])('takes %s', (aliases) => {
    bothTake(`${USE}${aliases}${reads('P')}`);
  });

  it('refuses an object that holds itself through a union, as Tint does, and names no circular alias', () => {
    bothRefuse(
      `${USE}type P = { a: P | f32 };${reads('P')}`,
      'TS8010',
      'Field "P.a" makes "P" contain itself, through "P" -> "P". A struct has a fixed size, so it ' +
        'cannot hold itself: hold an index into an array of "P" instead, or remove the field.',
    );
  });

  it.each(['type P = C<P> | f32;', 'type P = C<P>;', 'type P = C<P[]>;'])(
    'takes %s through the argument of a generic class, where nothing has the type',
    (alias) => {
      bothTake(`${USE}class C<T> { c: T; }\n${alias}${reads('f32')}`);
    },
  );

  it('refuses a value of an alias that is a class of itself', () => {
    bothRefuse(
      `${USE}class C<T> { c: T; }\ntype P = C<P>;${reads('P')}`,
      'TS8002',
      circle('P', 'P'),
    );
  });

  it('takes a union that names one alias twice', () => {
    bothTake(`${USE}type F = f32; type A = F | i32; type P = A | F | u32;${reads('P')}`);
  });

  it('reads a long chain of aliases', () => {
    const chain = Array.from({ length: 400 }, (_, i) => `type T${i} = T${i + 1};`).join('\n');
    const { compiler } = bothHalves(`${USE}${chain}\ntype T400 = T0 | f32;${reads('T7')}`);
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith(
      'typeshade TS8002: Type alias "T0" is defined in terms of itself (T0 -> T1 -> ',
    );
  });
});

const FORMS = [
  'f32',
  'P',
  'Q',
  'P | f32',
  'f32 | Q',
  '(Q)',
  'P & O',
  'O & Q',
  'P[]',
  'Q[] | f32',
  '[Q, f32]',
  'readonly [Q, f32]',
  '{ a: P }',
  '{ a: Q } | f32',
  '(p: Q) => P',
  'Id<Q>',
  'Id<P> | f32',
  'Box<Q>',
  'Id<Box<P>>',
  'Id<Q[]>',
  'C<P>',
  'C<Q> | P',
  'F<P> | f32',
  'F<Q>',
  'Q<f32> | f32',
];

describe("the circles are TypeScript's own", () => {
  it('agrees with TS2456 on each pair of forms', () => {
    const files = new Map<string, string>();
    const add = (name: string, text: string): void => void files.set(name, text);
    add(
      '/lib.d.ts',
      'type f32 = number;\ninterface Array<T> { [n: number]: T }\ninterface ReadonlyArray<T> { readonly [n: number]: T }\n' +
        [
          'Boolean',
          'CallableFunction',
          'Function',
          'IArguments',
          'NewableFunction',
          'Number',
          'Object',
          'RegExp',
          'String',
        ]
          .map((n) => `interface ${n} {}`)
          .join('\n'),
    );
    const common =
      'export {};\ninterface O { o: f32 }\ninterface C<T> { c: T }\ntype Id<T> = T;\ntype Box<T> = { b: T };\ntype F = f32;\n';
    for (const [i, p] of FORMS.entries())
      for (const [j, q] of FORMS.entries())
        add(`/${i}-${j}.ts`, `${common}type P = ${p};\ntype Q = ${q};`);
    const differ: string[] = [];
    let circular = 0;
    const program = [...files].map(([fileName, text]) => ({ fileName, text }));
    withInMemoryProject(program, { noLib: true, strict: true }, (project) => {
      for (const name of files.keys()) {
        if (name === '/lib.d.ts') continue;
        const file = project.program.getSourceFile(name)!;
        const told = project.program
          .getSemanticDiagnostics(name)
          .filter((d) => d.code === 2456)
          .map((d) => file.text.slice(d.pos, d.end));
        const found = aliasCirclesOf(file).flatMap(({ names }) => [...names]);
        if (found.length > 0) circular++;
        if ([...told].sort().join() !== [...found].sort().join())
          differ.push(`${file.text.slice(common.length)}: ${told.join()} against ${found.join()}`);
      }
    });
    expect(differ).toEqual([]);
    expect(circular).toBeGreaterThan(100);
  });
});
