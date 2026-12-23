import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { checkDocuments } from '../../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';

const USE = '"use typeshade";\n';
const A = 'class A { constructor(public v: f32) {} }\n';
const CALL = 'export function h(x: f32): f32 { return g(new A(x)); }\n';
const generic = (parameters: string, body: string): string =>
  `${USE}${A}function g<${parameters}>(q: Q): f32 { ${body} }\n${CALL}`;

const NONE = '"Q" has no constraint, so a value of it has no "v".';
const NAMED = `${NONE} Write <Q extends A>.`;
const OPEN = `${NONE} Write a constraint that has it, for example <Q extends { v: f32 }>.`;
const circular = (constraint: string, edit: string): string =>
  `Type parameter "Q" extends itself: its constraint, ${constraint}, leads back to "Q". Write ${edit}.`;

const EDIT = /(?:Write|for example) (<.*>)\.$/;

function refusesWithAnEditThatCompiles(source: string, code: string, sentence: string): void {
  const { result } = bothRefuse(source, code, sentence);
  expect(result.wgsl).toBeUndefined();
  const edit = EDIT.exec(sentence)![1]!;
  bothTake(source.replace(/function g<.*?>\(q/, `function g${edit}(q`));
}

describe('a member read of a type parameter with no constraint (#1328, Rule 12.7)', () => {
  it('names the struct of the file that has the member, and the edit compiles', () => {
    refusesWithAnEditThatCompiles(generic('Q', 'return q.v;'), 'TS8022', NAMED);
  });

  it('names no struct whose field may be missing', () => {
    const inInterface = 'class A { constructor(public v: f32) {} }\ninterface Loose { v?: f32; }\n';
    const inClass = 'class A { constructor(public v: f32) {} }\nclass Late { v?: f32; }\n';
    for (const structs of [inInterface, inClass])
      refusesWithAnEditThatCompiles(
        generic('Q', 'return q.v;').replace(A, () => structs),
        'TS8022',
        NAMED,
      );
  });

  it('is one mistake for each type parameter, at its first read', () => {
    const source = generic('Q', 'const r = q; const { v } = q; return q.v + r.v + v;');
    const { result } = bothRefuse(source, 'TS8022', NAMED);
    const { start, length } = result.diagnostics[0]!;
    expect([start, source.slice(start, start + length)]).toEqual([source.indexOf('v } = q'), 'v']);
  });

  it('gives the form of a constraint where no struct, or more than one, has the member', () => {
    const vector = `${USE}function g<Q>(q: Q): f32 { return q.x; }
export function h(x: f32): f32 { return g(vec2(x, x)); }
`;
    refusesWithAnEditThatCompiles(
      vector,
      'TS8022',
      OPEN.replace('"v"', '"x"').replace('v: f32', 'x: f32'),
    );
    const two = generic('Q', 'return q.v;').replace(USE, `${USE}interface I { v: f32; }\n`);
    refusesWithAnEditThatCompiles(two, 'TS8022', OPEN);
  });

  it('keeps the default of the type parameter in the edit', () => {
    refusesWithAnEditThatCompiles(
      generic('Q = A', 'return q.v;'),
      'TS8022',
      `${NONE} Write <Q extends A = A>.`,
    );
  });

  it('through another type parameter, an element, a local and a field', () => {
    bothRefuse(
      `${USE}${A}function g<R, Q extends R>(r: R, q: Q): f32 { return q.v; }
export function h(x: f32): f32 { return g(new A(x), new A(x)); }
`,
      'TS8022',
      'The constraint of "Q", R, gives no members, so a value of it has no "v". Write <Q extends A>.',
    );
    bothRefuse(
      `${USE}${A}function g<Q>(q: array<Q, 2>): f32 { return q[0].v; }
export function h(x: f32): f32 { const a: array<A, 2> = [new A(x), new A(x)]; return g(a); }
`,
      'TS8022',
      NAMED,
    );
    bothRefuse(
      `${USE}${A}class Box<Q> { constructor(public t: Q) {} get(): f32 { return this.t.v; } }
export function h(x: f32): f32 { return new Box<A>(new A(x)).get(); }
`,
      'TS8022',
      NAMED,
    );
  });

  it('replaces what the compiler says of the same read for one instance', () => {
    bothRefuse(
      generic('Q', 'return q.w;'),
      'TS8022',
      OPEN.replace('"v"', '"w"').replace('v: f32', 'w: f32'),
    );
  });

  it('is the one diagnostic of its read, whatever the calls hand over', () => {
    const called = (read: string, argument: string): string =>
      `${USE}${A}function g<Q>(q: Q): f32 { return ${read}; }
export function h(x: f32): f32 { return g(${argument}); }
`;
    bothRefuse(called('q.v', 'x'), 'TS8022', NAMED);
    bothRefuse(called('q.v()', 'new A(x)'), 'TS8022', OPEN.replace('v: f32', 'v(): f32'));
    bothRefuse(called('q.v.z', 'new A(x)'), 'TS8022', NAMED);
  });

  it('keeps an error of what the read is taken from, and of a write', () => {
    const { compiler, editor } =
      bothHalves(`${USE}${A}function g<Q>(xs: array<Q, 2>, x: f32): f32 { return xs[5].v; }
export function h(x: f32): f32 { const a: array<A, 2> = [new A(x), new A(x)]; return g(a, x); }
`);
    expect(compiler).toContain(`typeshade TS8022: ${NAMED}`);
    expect(compiler.some((line) => line.startsWith('typeshade TS8016'))).toBe(true);
    expect(editor).toEqual(compiler);
  });

  it('judges no read after a guard that another file of the program may declare', () => {
    const { compiler } = bothHalves(`${USE}${A}export {};
declare global { function isB(x: unknown): x is A; }
export function f<Q>(q: Q): f32 { if (isB(q)) { return q.v; } return 0.; }
export function g<Q>(q: Q): f32 { if (isElsewhere(q)) { return q.v; } return 0.; }
`);
    expect(compiler.filter((line) => line.includes('has no constraint'))).toEqual([]);
  });

  it('writes no field whose type it cannot tell, and no default that does not fit', () => {
    const read = (parameter: string, body: string): string =>
      `${USE}${A}export function g<${parameter}>(q: Q): f32 { return ${body}; }\n`;
    bothRefuse(
      read('Q', 'q.p.x'),
      'TS8022',
      '"Q" has no constraint, so a value of it has no "p". ' +
        'Declare a class or an interface that has it, and write that as the constraint.',
    );
    refusesWithAnEditThatCompiles(read('Q = f32', 'q.v'), 'TS8022', NAMED);
    refusesWithAnEditThatCompiles(
      read('Q', 'q.v + q.w + q.xy.x').replace(' + q.xy.x', ''),
      'TS8022',
      OPEN.replace('{ v: f32 }', '{ v: f32; w: f32 }'),
    );
  });

  it('judges no read after a test that may narrow it, a guard TypeScript infers among them', () => {
    const { compiler } = bothHalves(`${USE}${A}function isA<T>(x: T) { return x instanceof A; }
export function g<Q>(q: Q): f32 { if (isA(q)) { return q.v; } return 0.; }
`);
    expect(compiler.filter((line) => line.includes('has no constraint'))).toEqual([]);
  });

  it('a generic function that nothing calls is refused too', () => {
    bothRefuse(`${USE}export function g<Q>(q: Q): f32 { return q.v; }\n`, 'TS8022', OPEN);
  });

  it('takes a read through a constraint, arithmetic on a number and an indexed read', () => {
    bothTake(generic('Q extends A', 'return q.v;'));
    bothTake(`${USE}${A}function g<R extends A, Q extends R>(q: Q, r: R): f32 { return q.v + r.v; }
export function h(x: f32): f32 { return g(new A(x), new A(x)); }
`);
    bothTake(`${USE}function g<Q extends number>(q: Q): f32 { return q * 2.; }
export function h(x: f32): f32 { return g(x); }
`);
    bothTake(`${USE}function g<Q>(q: array<Q, 2>, i: i32): Q { return q[i]; }
export function h(x: f32, i: i32): f32 { return g(array<f32, 2>(x, x), i); }
`);
  });

  it('takes a read of a name that hides the parameter', () => {
    bothTake(generic('Q', 'let s = 0.; { const q = new A(2.); s = q.v; } return s;'));
    bothTake(generic('Q', 'const f = <Q extends A>(q: Q): f32 => q.v; return f(new A(1.));'));
  });
});

describe('a type parameter that extends itself (#1328, Rule 12.7)', () => {
  for (const [parameters, constraint, edit] of [
    ['Q extends A | Q', 'A | Q', '<Q extends A>'],
    ['Q extends Q', 'Q', '<Q>'],
    ['Q extends (Q | A)', '(Q | A)', '<Q extends A>'],
  ] as const) {
    it(`<${parameters}>, and the edit compiles`, () => {
      refusesWithAnEditThatCompiles(
        generic(parameters, 'return 1.;'),
        'TS8002',
        circular(constraint, edit),
      );
    });
  }

  it('is one mistake with the reads of its members', () => {
    const source = generic('Q extends A | Q', 'return q.v;');
    refusesWithAnEditThatCompiles(source, 'TS8002', circular('A | Q', '<Q extends A>'));
  });

  it('through a second type parameter is one mistake', () => {
    const two = (
      first: string,
    ): string => `${USE}${A}function g<${first}, R extends Q>(q: Q, r: R): f32 { return 1.; }
export function h(x: f32): f32 { return g(new A(x), new A(x)); }
`;
    bothRefuse(two('Q extends R'), 'TS8002', circular('R', '<Q>'));
    bothTake(two('Q'));
  });

  it('takes a constraint that holds the parameter inside another type', () => {
    bothTake(`${USE}class Box<T> { constructor(public t: T) {} }
function g<Q extends array<Q, 2> | f32>(q: Q): f32 { return 1.; }
export function h(x: f32): f32 { return g(x); }
`);
  });
});

describe('a mistake of a type parameter in an imported file', () => {
  const LIB = '/p/lib.shade.ts';
  const MAIN = '/p/main.shade.ts';
  const says = (files: Readonly<Record<string, string>>): void => {
    const readDocument = (name: string): string | undefined => files[name];
    const service = createTypeshadeLanguageService({ readDocument });
    for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
    const at = (d: { line: number; character: number; code?: unknown; message: string }): string =>
      `${d.line}:${d.character} ${String(d.code)} ${d.message}`;
    const compiled = compile(files[MAIN]!, { fileName: MAIN, readDocument }).diagnostics;
    const own = compile(files[LIB]!, { fileName: LIB, readDocument }).diagnostics;
    expect(compiled.map((d) => d.fileName)).toEqual([LIB]);
    expect(compiled.map(at)).toEqual(own.map(at));
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    expect(service.getDiagnostics(LIB).map((d) => d.message)).toEqual(own.map((d) => d.message));
    const checked = checkDocuments([{ path: MAIN, uri: MAIN, text: files[MAIN]! }], {
      readDocument,
    });
    expect(checked.diagnostics.map((d) => [d.file, d.message])).toEqual([[LIB, own[0]!.message]]);
  };

  it('stands in that file, with the sentence that the file alone gives', () => {
    const lib = `${USE}export function g<Q>(q: Q): f32 { return q.v; }\n`;
    says({ [LIB]: lib, [MAIN]: `${USE}import { g } from "./lib.shade.ts";\n${A}${CALL}` });
    const circle = `${USE}export ${A}export function g<Q extends A | Q>(q: Q): f32 { return q.v; }\n`;
    says({ [LIB]: circle, [MAIN]: `${USE}import { g, A } from "./lib.shade.ts";\n${CALL}` });
  });

  it('a constraint that names an imported struct: one diagnostic in both halves', () => {
    for (const [clause, name] of [
      ['import type { A }', 'A'],
      ['import * as L', 'L.A'],
    ] as const) {
      const main = `${USE}${clause} from "./lib.shade.ts";
export function g<Q extends ${name} | Q>(q: Q): f32 { return 1.; }
`;
      bothRefuse(main, 'TS8002', circular(`${name} | Q`, `<Q extends ${name}>`), {
        fileName: MAIN,
        compile: { readDocument: (file) => (file === LIB ? `${USE}export ${A}` : undefined) },
      });
    }
  });

  it('names no struct that another file declares under the same name', () => {
    const files: Record<string, string> = {
      [LIB]: `${USE}export ${A}`,
      [MAIN]: `${USE}import { A as L } from "./lib.shade.ts";
class A { constructor(public w: f32) {} }
function g<Q>(q: Q): f32 { return q.v; }
export function h(x: f32): f32 { return g(new L(x)) + new A(x).w; }
`,
    };
    const { compiler, editor } = bothHalves(files[MAIN]!, {
      fileName: MAIN,
      compile: { readDocument: (name) => files[name] },
    });
    expect(compiler).toEqual([`typeshade TS8022: ${OPEN}`]);
    expect(editor).toEqual(compiler);
  });
});
