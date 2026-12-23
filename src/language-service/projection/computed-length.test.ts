// Verifies: Rule 12.7
import { afterEach, describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const toClose: (() => void)[] = [];

afterEach(() => {
  for (const close of toClose.splice(0)) close();
});

const closingService = (
  ...host: Parameters<typeof createTypeshadeLanguageService>
): ReturnType<typeof createTypeshadeLanguageService> => {
  const service = createTypeshadeLanguageService(...host);
  return {
    ...service,
    openDocument: (uri, text, version) => {
      toClose.push(() => service.closeDocument(uri));
      service.openDocument(uri, text, version);
    },
  };
};

const CONSTANTS = `const A = 4;
const B = 3;
const N = A * B;
const U: u32 = 12;
const I: i32 = 12;
const length = A * B;
namespace LIMITS {
  export const a: u32 = 9;
  export const b: u32 = 3;
}
`;

const inFunction = (body: string, top = ''): string => `"use typeshade";
${CONSTANTS}${top}
export function f(i: i32): f32 {
  ${body}
}
`;

const hoverOf = (halves: ReturnType<typeof bothTake>, needle: string): string | undefined =>
  halves.hover(needle)?.replace(/```ts\n|\n```/g, '');

const LENGTHS = ['A * B', '(A * B)', 'A + B + 5', 'N', 'U', 'I', 'U * 1', 'LIMITS.a + LIMITS.b'];

describe('the editor takes a constant length whose type is no literal', () => {
  for (const length of LENGTHS) {
    const constant = [`new Array(${length}).fill(0.5)`, `new Float32Array(${length})`];
    for (const made of [...constant, `Array.from({ length: ${length} }, (_, j) => f32(j))`]) {
      it(`${made} in a function`, () => {
        const halves = bothTake(inFunction(`const xs = ${made};\n  return xs[i];`));
        expect(hoverOf(halves, 'xs =')).toBe('const xs: array<f32, 12>');
        expect(halves.result.wgsl).toContain('var xs: array<f32, 12>');
      });
    }
    for (const made of constant) {
      it(`${made} at module scope`, () => {
        const fixed = bothTake(inFunction('return xs[i];', `const xs = ${made};`));
        expect(hoverOf(fixed, 'xs =')).toBe('const xs: array<f32, 12>');
        const variable = bothTake(inFunction('xs[0] = 1.; return xs[i];', `let xs = ${made};`));
        expect(hoverOf(variable, 'xs =')).toBe('let xs: array<f32, 12>');
      });
    }
  }

  it('a generic body that is lowered for two element types', () => {
    const call = 'return g<f32>(1.)[i] + f32(g<u32>(1)[i]);';
    for (const body of [
      'return new Array(A * B).fill(a);',
      'return Array.from({ length: A * B }, () => a);',
      'const ys: array<T, 12> = new Array(A * B).fill(a); return ys;',
    ]) {
      bothTake(inFunction(call, `function g<T>(a: T): array<T, 12> { ${body} }`));
    }
  });

  it('a file that imports, in each place and in a generic body of two element types', () => {
    const service = closingService();
    service.openDocument('file:///size.shade.ts', '"use typeshade";\nexport const K = 4;\n');
    const open = 'file:///importing.shade.ts';
    service.openDocument(
      open,
      `"use typeshade";
import { K } from "./size.shade.ts";
const A = 4;
const M: array<f32, 8> = new Array(A * 2).fill(0.5);
class S { xs: array<f32, 8> = new Array(K * 2).fill(0.5); }
function takes(a: array<f32, 8>): f32 { return a[0]; }
function g<T>(a: T): array<T, 8> { return new Array(K * 2).fill(a); }
function made(): array<f32, 8> { return new Float32Array(A * 2); }
export function f(i: i32): f32 {
  let xs: array<f32, 8> = Array.from({ length: K * 2 }, (_, j) => f32(j));
  xs = new Float32Array(K + 4);
  const s = new S();
  return xs[i] + M[i] + s.xs[i] + takes(new Array(K * 2).fill(1.)) + made()[i]
    + g<f32>(1.)[i] + f32(g<u32>(1)[i]);
}
`,
    );
    expect(service.getDiagnostics(open)).toEqual([]);
    expect(service.getCompiledOutput(open, 'wgsl')?.diagnostics).toEqual([]);
  });

  it('the shorthand { length }', () => {
    bothTake(inFunction('const xs = Array.from({ length }, (_, j) => f32(j));\n  return xs[i];'));
  });

  it('a class field with an annotated constant', () => {
    const halves = bothTake(
      inFunction(
        'const s = new S();\n  return s.xs[i];',
        'class S { xs = new Array(U).fill(0.5); }',
      ),
    );
    expect(hoverOf(halves, 'xs =')).toBe('(property) S.xs: array<f32, 12>');
  });

  it('a place that states the type: a declaration, a field, an argument, a return, an assignment', () => {
    const made = 'new Array(A * B).fill(0.5)';
    bothTake(inFunction(`const xs: array<f32, 12> = ${made};\n  return xs[i];`));
    bothTake(
      inFunction(
        'const s = new S();\n  return s.xs[i];',
        `class S { xs: array<f32, 12> = ${made}; }`,
      ),
    );
    bothTake(
      inFunction(`return h(${made});`, 'function h(a: array<f32, 12>): f32 { return a[0]; }'),
    );
    bothTake(inFunction('return h()[i];', `function h(): array<f32, 12> { return ${made}; }`));
    bothTake(inFunction(`let xs = new Array(12).fill(0.5);\n  xs = ${made};\n  return xs[i];`));
  });
});

describe('the length keeps its own readings in the editor', () => {
  it('shows the hover of a constant inside the length', () => {
    const halves = bothTake(inFunction('const xs = new Array(A * B).fill(0.5);\n  return xs[i];'));
    expect(hoverOf(halves, 'A * B).fill')).toBe('const A: f32');
    expect(hoverOf(halves, 'B).fill')).toBe('const B: f32');
  });

  it('refuses a written size that the length does not have', () => {
    bothRefuse(
      inFunction('const xs: array<f32, 13> = new Array(A * B).fill(0.5);\n  return xs[i];'),
      'TS8003',
      'Type mismatch: cannot let/const xs array<f32, 13> and array<f32, 12>. Types must match.',
    );
  });

  it('refuses an unknown name in the length', () => {
    bothRefuse(
      inFunction('const xs = new Array(A * Q).fill(0.5);\n  return 1.;'),
      'TS8022',
      'Unknown identifier "Q".',
    );
  });

  it('quotes the constructor as the author wrote it', () => {
    bothRefuse(
      inFunction('const ys = [...new Array(A * B).fill(0.5)];\n  return ys[i];'),
      'TS8013',
      '"...new Array(A * B).fill(0.5)" spreads a list into a list, which a shader array does not do: write its elements, new Array(A * B).fill(0.5)[0], new Array(A * B).fill(0.5)[1], …, new Array(A * B).fill(0.5)[11], or new Array(A * B).fill(0.5).slice() for a copy of the whole array.',
    );
  });

  it('quotes each of two lengths with one text, and a quote that is cut', () => {
    const refilled = (length: string, name = 'b'): string =>
      `const ${name} = new Float32Array(${length}).fill(1.).fill(1.);`;
    for (const source of [
      `"use typeshade";
function f(): void { const n = 1; ${refilled('n')} }
function g(): void { const n = 12; ${refilled('n')} }
`,
      inFunction(
        `${refilled('LONG_CONSTANT_NAME')}\n  ${refilled('new Float32Array(N).length', 'c')}\n  return 1.;`,
        'const LONG_CONSTANT_NAME = 12;',
      ),
    ]) {
      const { compiler, editor } = bothHalves(source);
      expect(compiler).toHaveLength(2);
      expect(editor).toEqual(compiler);
    }
  });

  it('keeps the sentence of an imported file out of the open one', () => {
    const service = closingService();
    service.openDocument(
      'file:///lib.shade.ts',
      `"use typeshade";
export function h(): void {
  const L = 4;
  const x = new Float32Array(L).fill(1.).fill(1.);
}
`,
    );
    const open = 'file:///open.shade.ts';
    service.openDocument(
      open,
      `"use typeshade";
import { h } from "./lib.shade.ts";
function f(): void { h(); const K = 6;
  const a = new Float32Array(K).fill(1.).fill(1.);
}
`,
    );
    const messages = service.getDiagnostics(open).map((d) => d.message);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('"new Float32Array(K).fill(1.).fill(1.)"');
  });

  it('quotes the written text in the diagnostics of a compiled output, the imported ones too', () => {
    const service = closingService();
    const lib = 'file:///quoted-lib.shade.ts';
    const open = 'file:///quoted.shade.ts';
    service.openDocument(
      lib,
      `"use typeshade";
export function h(): void { const L = 4; const x = new Float32Array(L).fill(1.).fill(1.); }
`,
    );
    service.openDocument(
      open,
      `"use typeshade";
import { h } from "./quoted-lib.shade.ts";
function f(): void { h(); const K = 6; const a = new Float32Array(K).fill(1.).fill(1.); }
`,
    );
    const diagnostics = service.getCompiledOutput(open, 'wgsl')?.diagnostics ?? [];
    const messages = diagnostics.map((d) => d.message);
    expect(messages.some((m) => m.includes('"new Float32Array(K).fill(1.).fill(1.)"'))).toBe(true);
    expect(messages.some((m) => m.includes('"new Float32Array(L).fill(1.).fill(1.)"'))).toBe(true);
    expect(messages.filter((m) => m.includes(' as '))).toEqual([]);
  });

  it('quotes the written text of an open library in a refusal of the file that calls it', () => {
    const lib = `"use typeshade";
const A = 4;
export function g<T>(a: T): f32 { const x = new Array(A * 2).fill(a) as array<f32, 8>; return x[0]; }
export function own(): f32 { return g<f32>(1.); }
`;
    const source = `"use typeshade";
import { g } from "./generic-lib.shade.ts";
export function f(): f32 { return g<u32>(1); }
`;
    const service = closingService();
    service.openDocument('file:///generic-lib.shade.ts', lib);
    service.openDocument('file:///caller.shade.ts', source);
    const messages = service.getDiagnostics('file:///caller.shade.ts').map((d) => d.message);
    expect(messages.some((m) => m.includes('"new Array(A * 2).fill(a) as array<f32, 8>"'))).toBe(
      true,
    );
    expect(messages.filter((m) => m.includes('(A * 2)) as') || m.includes('as 8'))).toEqual([]);
  });

  it('reads an imported file again when its open document closes', () => {
    const lib = 'file:///closed-lib.shade.ts';
    const open = 'file:///reader.shade.ts';
    const service = closingService({
      readDocument: (name) => (name === lib ? '"use typeshade";\nexport let K = 4;\n' : undefined),
    });
    service.openDocument(
      open,
      `"use typeshade";
import { K } from "./closed-lib.shade.ts";
export function f(): f32 { const x = new Float32Array(K); return x[0]; }
`,
    );
    service.openDocument(lib, '"use typeshade";\nexport const K = 4;\n');
    expect(service.getDiagnostics(open)).toEqual([]);
    service.closeDocument(lib);
    const messages = service.getDiagnostics(open).map((d) => d.message);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('"new Float32Array(K)" takes its length from "K"');
  });

  it('gives the shorthand its own range among the references to the property', () => {
    const source = inFunction(
      `const a = Array.from({ length }, (_, j) => f32(j));
  const b = Array.from({ length: N }, (_, j) => f32(j));
  return a[i] + b[i];`,
    );
    const uri = 'a.shade.ts';
    const service = closingService();
    service.openDocument(uri, source);
    const from = service.positionAt(uri, source.indexOf('length: N'));
    const found = service.getReferences(uri, from).filter((r) => r.uri === uri);
    const texts = found.map(({ range }) =>
      source.slice(service.offsetAt(uri, range.start), service.offsetAt(uri, range.end)),
    );
    expect(texts).toEqual(['length', 'length']);
  });

  it('keeps the TypeScript error of a length that is no number', () => {
    const { editor } = bothHalves(
      inFunction('const xs = new Float32Array(yes);\n  return xs[i];', 'const yes = true;'),
    );
    expect(editor).toContain(
      "typescript 2345: Argument of type 'boolean' is not assignable to parameter of type 'number'.",
    );
  });

  it('follows the shorthand { length } to its constant', () => {
    const uri = 'a.shade.ts';
    const source = inFunction(
      'const xs = Array.from({ length }, (_, j) => f32(j));\n  return xs[i];',
    );
    const service = closingService();
    service.openDocument(uri, source);
    const range = (at: number) => ({
      start: service.positionAt(uri, at),
      end: service.positionAt(uri, at + 'length'.length),
    });
    const declared = range(source.indexOf('length ='));
    const used = range(source.indexOf('{ length }') + 2);
    expect(service.getHover(uri, used.start)?.contents).toContain('const length: f32');
    expect(service.getDefinition(uri, used.start)).toEqual([{ uri, range: declared }]);
    expect(service.rename(uri, declared.start, 'size')[uri]?.map((e) => e.range)).toEqual([
      declared,
      used,
    ]);
  });

  it('offers no size as a completion inside the length', () => {
    const uri = 'a.shade.ts';
    const source = inFunction(
      'const xs = Array.from({ length: N }, (_, j) => f32(j));\n  return xs[i];',
    );
    const service = closingService();
    service.openDocument(uri, source);
    const name = source.indexOf('length: N');
    for (const at of [name + 1, name + 'length'.length, name + 'length: N'.length]) {
      const offered = service.getCompletions(uri, service.positionAt(uri, at));
      expect(offered.map((c) => c.label)).not.toContain('12');
    }
  });

  it('names no element type, so Array.from takes any element', () => {
    const from = (make: string): string => `Array.from({ length: U }, () => ${make})`;
    const counted = (make: string, top: string): string =>
      inFunction(`return f32(${from(make)}.length);`, top);
    bothTake(counted('new M.S()', 'namespace M { export class S { a: f32 = 1.0 } }'));
    bothTake(
      counted('new Box<f32>(1.)', 'class Box<T> { v: T; constructor(v: T) { this.v = v; } }'),
    );
    bothTake(
      inFunction(
        'return g<f32>(1.)[i];',
        `function g<T>(v: T): array<T, 12> { return ${from('v')}; }`,
      ),
    );
    bothTake(inFunction('return f32(Array.from?.({ length: U }, () => 1.).length);'));
  });

  it('renames a class that an element makes, and nothing else', () => {
    const uri = 'a.shade.ts';
    const source = inFunction(
      'return f32(Array.from({ length: U }, () => new S()).length);',
      'class S { a: f32 = 1.0 }',
    );
    const service = closingService();
    service.openDocument(uri, source);
    const edits = service.rename(
      uri,
      service.positionAt(uri, source.indexOf('class S') + 6),
      'Zed',
    )[uri];
    expect(edits?.map((e) => service.offsetAt(uri, e.range.start))).toEqual([
      source.indexOf('class S') + 6,
      source.indexOf('S()'),
    ]);
  });
});

describe('the size of a length belongs to one run of a text', () => {
  const uri = '/p/entry.shade.ts';
  const text = `"use typeshade";
import { N } from "./size.shade.ts";
export function f(i: i32): f32 {
  const xs = new Array(N * 2).fill(0.5);
  return xs[i];
}
`;
  const library = (size: number): string => `"use typeshade";\nexport const N = ${size};\n`;
  const readFor = (size: number) => (name: string) =>
    name === '/p/size.shade.ts' ? library(size) : undefined;

  it('gives the compiler and two editors that hold the same text their own size', () => {
    const shown = [3, 5].map((size) => {
      const service = closingService({ readDocument: readFor(size) });
      service.openDocument(uri, text);
      return () => [
        service.getDiagnostics(uri),
        service.getHover(uri, service.positionAt(uri, text.indexOf('xs =')))?.contents,
      ];
    });
    const emitted = (size: number): string | undefined =>
      compile(text, { fileName: uri, readDocument: readFor(size) }).wgsl;
    for (let round = 0; round < 2; round++) {
      expect(shown.map((show) => show())).toEqual([
        [[], expect.stringContaining('array<f32, 6>')],
        [[], expect.stringContaining('array<f32, 10>')],
      ]);
      expect(emitted(3)).toContain('array<f32, 6>');
      expect(emitted(5)).toContain('array<f32, 10>');
    }
  });
});

it('a refusal quotes the type arguments of a vector as they are written', () => {
  const { compiler, editor } = bothHalves(
    inFunction('const y = new Array<vec2<f32>>(3);\n  return 1.;'),
  );
  expect(compiler).toEqual([expect.stringContaining('"new Array<vec2<f32>>(3)" makes')]);
  expect(editor.filter((line) => line.startsWith('typeshade'))).toEqual([...compiler]);
});
