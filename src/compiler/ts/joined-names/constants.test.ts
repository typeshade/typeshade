// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { autoVars } from '../../../core/passes/opt/index.js';
import { optimize } from '../../../core/passes/opt/optimize.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { hostFace } from '../host-face.js';

const file = (body: string): string => `"use typeshade";\n${body}`;

const PROGRAMS: readonly (readonly [string, string, number])[] = [
  [
    'a chain of statics that hold a function, beside a constant',
    `function g(x: f32): f32 { return x; }
class A { static q = g; static r = A.q; }
const A_r = 50.;
export function h(x: f32): f32 { return A.r(x) + A_r; }`,
    55,
  ],
  [
    'two enums of one name with different members, beside a constant',
    `enum E { X = 2 }
enum E { Y = 3 }
const E_Y = 100;
export function h(x: i32): i32 { return E.X * x + E.Y + E_Y; }`,
    113,
  ],
  [
    'a static field and a constant of the file',
    `class A { static S: f32 = 2.; }
const A_S: f32 = 100.;
export function h(x: f32): f32 { return A.S * x + A_S; }`,
    110,
  ],
  [
    'an enum member and a constant of the file',
    `enum E { X = 2 }
const E_X = 100;
export function h(x: i32): i32 { return E.X * x + E_X; }`,
    110,
  ],
  [
    'enum members that read each other, beside constants with their names',
    `enum E { X = 2, Y = X * 3, Z = E.Y + 1 }
const E_X = 100; const E_Y = 1000; const E_Z = 10000;
export function h(x: i32): i32 { return E.Z * x + E_X + E_Y + E_Z; }`,
    11135,
  ],
  [
    'two static fields of two classes',
    `class A_b { static c: f32 = 2.; }
class A { static b_c: f32 = 100.; }
export function h(x: f32): f32 { return A_b.c * x + A.b_c; }`,
    110,
  ],
  [
    'two enum members of two enums',
    `enum A_b { c = 2 }
enum A { b_c = 100 }
export function h(x: i32): i32 { return A_b.c * x + A.b_c; }`,
    110,
  ],
  [
    'a static field and an enum member',
    `enum A_b { c = 2 }
class A { static b_c = 100; }
export function h(x: i32): i32 { return A_b.c * x + A.b_c; }`,
    110,
  ],
  [
    'an enum member and a constant of a namespace',
    `enum A_b { c = 2 }
namespace A { export const b_c = 100; }
export function h(x: i32): i32 { return A_b.c * x + A.b_c; }`,
    110,
  ],
  [
    'a static field and a module variable',
    `class A { static S: f32 = 2.; }
let A_S: f32 = 100.;
export function h(x: f32): f32 { A_S = A_S + 1.; return A.S * x + A_S; }`,
    111,
  ],
  [
    'a written static field and a constant',
    `class A { static S: f32 = 2.; }
const A_S: f32 = 100.;
export function h(x: f32): f32 { A.S = A.S + 1.; return A.S * x + A_S; }`,
    115,
  ],
  [
    'a written static field and a module variable',
    `class A { static S: f32 = 2.; }
let A_S: f32 = 100.;
export function h(x: f32): f32 { A.S += 1.; A_S += 2.; return A.S * x + A_S; }`,
    117,
  ],
  [
    'static fields read through this and through another static',
    `class A { static S: f32 = 2.; static T: f32 = A.S * 3.; static g(): f32 { return this.S + this.T; } }
const A_S: f32 = 100.; const A_T = 1000.;
export function h(x: f32): f32 { return A.g() * x + A_S + A_T; }`,
    1140,
  ],
  [
    'an inherited static field',
    `class B { static S: f32 = 2.; }
class A extends B {}
const B_S: f32 = 100.; const A_S = 1000.;
export function h(x: f32): f32 { return A.S * x + B_S + A_S; }`,
    1110,
  ],
  [
    'a static field of a generic class',
    `class P<T> { static S = 1.; a: T; constructor(a: T) { this.a = a; } }
const P_S = 100.;
export function h(x: f32): f32 { return P.S * 10. + P_S + new P<f32>(x).a; }`,
    115,
  ],
  [
    'a private static field and a constant',
    `class A { static #s = 2.; static g(): f32 { return A.#s; } }
const A_s = 100.;
export function h(x: f32): f32 { return A.g() * x + A_s; }`,
    110,
  ],
  [
    'a static field of a namespace class and one of a class of the file',
    `namespace N { export class A { static S = 1.; m(): f32 { return A.S; } } }
class A { static S = 100.; }
export function h(x: f32): f32 { return new N.A().m() * x + A.S; }`,
    105,
  ],
  [
    'a static field that holds a function by name, and a constant',
    `function g(a: f32): f32 { return a + 1.; }
type F = (a: f32) => f32;
class A { static q: F = g; }
const A_q: f32 = 5.;
export function h(x: f32): f32 { return A.q(x) * 10. + A_q; }`,
    65,
  ],
  [
    'case labels that join to one name',
    `class A { static S: i32 = 2; }
const A_S: i32 = 3;
export function h(x: i32): i32 {
  switch (x) { case A.S: return 1; case A_S: return 2; default: return 4; }
}`,
    4,
  ],
  [
    'a local with the joined name, and numbers that the author wrote',
    `class A { static S = 2.; static g(): f32 { const A_S = 5.; return A.S * A_S; } }
const A_S = 100.; const A_S_1 = 1000.;
export function h(x: f32): f32 { const A_S_2 = 10000.; return A.g() + A_S + A_S_1 + A_S_2; }`,
    11110,
  ],
  [
    'a namespace constant and a constant of the file',
    `namespace N { export const K: f32 = 2.; }
const N_K: f32 = 100.;
export function h(x: f32): f32 { return N.K * x + N_K; }`,
    110,
  ],
  [
    'an instance of a generic class and a class with its name',
    `class P<T> { a: T; constructor(a: T) { this.a = a; } }
class P_f32 { b: f32 = 7.; }
export function h(x: f32): f32 { return new P<f32>(x).a * 10. + new P_f32().b; }`,
    57,
  ],
  [
    'a class of a namespace and a class with its name',
    `namespace N { export class A { x = 1.; } }
class N_A { y = 2.; }
export function h(x: f32): f32 { return new N.A().x * 10. + new N_A().y; }`,
    12,
  ],
];

const namesOf = (body: string): string[] => compile(file(body)).module.consts.map((c) => c.name);

describe('two values that join to one module name', () => {
  for (const [name, body, value] of PROGRAMS) {
    it(name, () => {
      bothTake(file(body));
      const { module } = compile(file(body));
      expect(compileModule(module).fns['h']!(5)).toBe(value);
      expect(compileModuleJs(module).fns['h']!(5)).toBe(value);
      expect(compileModule(optimize(autoVars(module))).fns['h']!(5)).toBe(value);
    });
  }

  it('keeps the name of the file and numbers the member', () => {
    expect(
      namesOf(`class A { static S = 2.; }
const A_S = 100.;
export function h(x: f32): f32 { return A.S * x + A_S; }`),
    ).toEqual(['A_S_1', 'A_S']);
  });

  it('keeps the joined name for the exported member, then for the first one', () => {
    const read = 'export function h(x: f32): f32 { return A_b.c * x + A.b_c; }';
    expect(
      namesOf(`class A_b { static c = 2.; }
export class A { static b_c = 100.; }
${read}`),
    ).toEqual(['A_b_c_1', 'A_b_c']);
    expect(
      namesOf(`class A_b { static c = 2.; }
class A { static b_c = 100.; }
${read}`),
    ).toEqual(['A_b_c', 'A_b_c_1']);
  });

  it('keeps the joined name where nothing else has it', () => {
    expect(
      namesOf(`class A { static S = 2.; }
enum E { X }
export function h(x: f32): f32 { return A.S * x + f32(E.X); }`),
    ).toEqual(['A_S', 'E_X']);
  });

  it('names the author’s member in a diagnostic and in a hover', () => {
    const wrong = `class A { static S: f32 = vec2(1.); }
const A_S = 1.;
export function h(): f32 { return A_S; }`;
    const said = 'typeshade TS8003: Module const "A.S" is declared f32 but its value is vec2.';
    const { compiler, editor } = bothHalves(file(wrong));
    expect(compiler).toEqual([said]);
    expect(editor).toContain(said);

    const body = `class A { static S = 2.; }
const A_S = 100.;
export function h(x: f32): f32 { return A.S * x + A_S; }`;
    const service = createTypeshadeLanguageService({});
    service.openDocument('/a.shade.ts', file(body));
    const character = body.split('\n')[2]!.indexOf('S * x');
    const hover = service.getHover('/a.shade.ts', { line: 3, character })!.contents;
    expect(hover).toContain('A.S');
    expect(hover).not.toContain('A_S_1');
  });

  it('names a member whose name has a dollar sign', () => {
    const { compiler, editor } = bothHalves(
      file(`class A { static $s: f32 = vec2(1.); }
const A_$s = 1.;
export function h(): f32 { return A_$s; }`),
    );
    expect(compiler).toEqual([
      'typeshade TS8003: Module const "A.$s" is declared f32 but its value is vec2.',
    ]);
    expect(editor).toContain(compiler[0]!);
  });

  it('still refuses a member that a namespace of its class or enum name declares too', () => {
    for (const declared of ['class N { static q = 1.; }', 'enum N { q }']) {
      const { compiler, editor } = bothHalves(
        file(`${declared}
namespace N { export const q = 2.; }
export function h(): f32 { return f32(N.q); }`),
      );
      expect(compiler.join()).toContain('TS8023');
      expect(editor).toContain(compiler[0]!);
    }
  });

  it('still refuses a member that two declarations of one name declare', () => {
    const twice = [
      'enum A { S = 2 }\nenum A { S = 3 }',
      'class A { static S = 2.; }\nenum A { S = 3 }',
      'enum A { S = 3 }\nclass A { static S = 2.; }',
    ];
    for (const declared of twice) {
      const body = `${declared}\nexport function h(): f32 { return f32(A.S); }`;
      expect(bothHalves(file(body)).compiler.join()).toContain('TS8023');
    }
    expect(
      bothHalves(
        file(`namespace N { export enum A { S = 2 } }
namespace N { export enum A { S = 3 } }
export function h(): f32 { return f32(N.A.S); }`),
      ).compiler.join(),
    ).toContain('TS8023');
  });

  it('keeps the joined name for a class that an export list names', () => {
    expect(
      namesOf(`class A_b { static c = 2.; }
class A { static b_c = 100.; }
export { A };
export function h(x: f32): f32 { return A_b.c * x + A.b_c; }`),
    ).toEqual(['A_b_c_1', 'A_b_c']);
  });

  it('gives the host the values of an enum whose member has a numbered name', () => {
    const source = file(`export enum E { X = 2, Y }
export const E_X: f32 = 100.;`);
    const runtime = resolve(__dirname, '../../../runtime/host/runtime.ts');
    const { code } = hostFace(source, { fileName: '/app/m.shade.ts', runtime });
    expect(code).toContain('"X": 2, "Y": 3');
  });

  it('refuses a write of a numbered static that holds a function', () => {
    bothRefuse(
      file(`function g(x: f32): f32 { return x; }
class A { static q = g; }
const A_q = 5.;
export function h(x: f32): f32 { A.q = g; return A.q(x) + A_q; }`),
      'TS8035',
      'Static field "A.q" holds a function and the program writes it, so it is a variable of the module, and a module variable that holds a function is not supported yet.',
    );
  });

  it('reads two files that join to one name', () => {
    const entry = '/app/main.shade.ts';
    const lib = '/app/lib.shade.ts';
    const files: Record<string, string> = {
      [lib]: file('export class A { static S: f32 = 2.; }\nexport enum E { X = 3 }'),
      [entry]: file(`import { A, E } from "./lib.shade";
const A_S: f32 = 100.; const E_X: f32 = 1000.;
export function h(x: f32): f32 { return A.S * x + A_S + E_X + f32(E.X); }`),
    };
    const result = compile(files[entry]!, { fileName: entry, readDocument: (f) => files[f] });
    expect(result.diagnostics).toEqual([]);
    expect(compileModule(result.module).fns['h']!(5)).toBe(1113);
    const service = createTypeshadeLanguageService({ readDocument: (f) => files[f] });
    for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
    expect(service.getDiagnostics(entry)).toEqual([]);
  });

  it('still refuses a private and a public static field of one class', () => {
    bothRefuse(
      file(`class A { static #s = 2.; static s = 3.; static g(): f32 { return A.#s; } }
export function h(x: f32): f32 { return A.g() * x + A.s; }`),
      'TS8035',
      '"A.#s" and "A.s" would both be the module constant "A_s": a private name is emitted ' +
        'without its "#". Rename one of them.',
    );
  });
});
