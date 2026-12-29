// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { autoVars } from '../../core/passes/opt/index.js';
import { optimize } from '../../core/passes/opt/optimize.js';
import { startDebugSession } from '../../debug/session.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { hostFace } from './host-face.js';
import { sourceFileOf } from './joined-names.js';

const file = (body: string): string => `"use typeshade";\n${body}`;

const SUPER = `class B { v: f32 = 1.; m(): f32 { return 2.; } }
class A extends B {
  m(): f32 { return super.m() * 10.; }
  super_B_m(): f32 { return 5.; }
}
export function h(x: f32): f32 { const a = new A(); return a.m() + a.super_B_m() * 100.; }`;

const METHODS = `class A { v: f32 = 1.; k(): f32 { return this.v + 1.; } static s(): f32 { return 3.; } }
function A_k(x: f32): f32 { return x * 100.; }
function A_s(): f32 { return 1000.; }
export function h(x: f32): f32 { return new A().k() + A_k(x) + A.s() * 10000. + A_s(); }`;

const PROGRAMS: readonly (readonly [string, string, number])[] = [
  ['a super copy and a method with its name (#2828)', SUPER, 520],
  [
    'a super copy and a function of the file with its name',
    `class B { v: f32 = 1.; m(): f32 { return 2.; } }
class A extends B { m(): f32 { return super.m() * 10.; } }
function A_super_B_m(): f32 { return 5.; }
export function h(x: f32): f32 { return new A().m() + A_super_B_m() * 100.; }`,
    520,
  ],
  ['a method and a static function beside functions of the file', METHODS, 31502],
  [
    'two methods of two classes',
    `class A_b { c(): f32 { return 1.; } }
class A { b_c(): f32 { return 2.; } }
export function h(x: f32): f32 { return new A_b().c() * 10. + new A().b_c(); }`,
    12,
  ],
  [
    'an accessor and a method with its name',
    `class A {
  v: f32 = 3.;
  get x(): f32 { return this.v; }
  set x(n: f32) { this.v = n; }
  get_x(): f32 { return 4.; }
  set_x(n: f32): f32 { return n * 2.; }
}
export function h(q: f32): f32 {
  const a = new A();
  a.x = q;
  return a.x * 100. + a.get_x() * 10. + a.set_x(1.);
}`,
    542,
  ],
  [
    'a constructor and a function of the file',
    `class A { v: f32; constructor(v: f32) { this.v = v; } }
class B extends A { constructor() { super(4.); } }
function A_new(): f32 { return 9.; }
export function h(x: f32): f32 { return new A(1.).v * 100. + new B().v * 10. + A_new(); }`,
    149,
  ],
  [
    'an inherited method and a function of the file',
    `class B { m(): f32 { return 2.; } }
class A extends B { }
function A_m(): f32 { return 5.; }
export function h(x: f32): f32 { return new A().m() * 10. + A_m(); }`,
    25,
  ],
  [
    'the members of an instance of a generic class',
    `class P<T> { a: T; constructor(a: T) { this.a = a; } get(): T { return this.a; } }
function P_f32_get(): f32 { return 1.; }
function P_f32_new(): f32 { return 2.; }
export function h(x: f32): f32 { return new P<f32>(x).get() * 10. + P_f32_get() + P_f32_new(); }`,
    53,
  ],
  [
    'a static function that a field holds',
    `class A { static k = (x: f32): f32 => x + 1.; }
function A_k(x: f32): f32 { return x * 100.; }
export function h(x: f32): f32 { return A.k(x) + A_k(x); }`,
    506,
  ],
  [
    'a method handed over as a value',
    `class A { v: f32 = 1.; static s(x: f32): f32 { return x; } }
function A_s(x: f32): f32 { return x * 100.; }
function run(f: (x: f32) => f32, x: f32): f32 { return f(x); }
export function h(x: f32): f32 { return run(A.s, x) * 1000. + run(A_s, x); }`,
    5500,
  ],
  [
    'a numbered name that the file has already',
    `class A { k(): f32 { return 1.; } }
function A_k(): f32 { return 2.; }
function A_k_1(): f32 { return 3.; }
export function h(x: f32): f32 { return new A().k() * 100. + A_k() * 10. + A_k_1(); }`,
    123,
  ],
  [
    'an abstract method that a class fills in',
    `abstract class S { abstract a(): f32; t(): f32 { return this.a() * 2.; } }
class C extends S { a(): f32 { return 1.; } }
function C_t(): f32 { return 9.; }
function C_a(): f32 { return 8.; }
export function h(x: f32): f32 { return new C().t() * 100. + C_t() * 10. + C_a(); }`,
    298,
  ],
  [
    'a local function that takes the name of a method',
    `class A { m(): f32 { return 1.; } }
function A_m(x: f32): f32 { function k(y: f32): f32 { return y; } return k(x); }
export function h(x: f32): f32 { return A_m(x) * 10. + new A().m() * 100.; }`,
    150,
  ],
  [
    'a namespace function beside a static method and a constructor that joins to its name',
    `class A_b { static k(): f32 { return 1.; } }
namespace A { export function b_new(): f32 { return 8.; } }
export function h(x: f32): f32 { return A_b.k() + A.b_new() * 10.; }`,
    81,
  ],
  [
    'a namespace function beside an abstract method that joins to its name',
    `abstract class A_b { abstract k(): f32; }
namespace A { export function b_k(): f32 { return 8.; } }
export function h(x: f32): f32 { return A.b_k() * 10.; }`,
    80,
  ],
  [
    'a namespace function that takes a number, and one that a const holds',
    `class A_b { static k(): f32 { return 1.; } }
class C_d { static k(): f32 { return 2.; } }
namespace A { export function b_new(x: number) { return x * 2; } }
namespace C { export const d_new = (x: f32): f32 => x * 3.; }
export function h(x: f32): f32 { return A.b_new(x) * 100. + C.d_new(x) * 10. + A_b.k() + C_d.k(); }`,
    1153,
  ],
  [
    'a namespace function that takes a function, and a generic one inside its namespace',
    `class A_b { static k(): f32 { return 1.; } }
class C_d { static k(): f32 { return 2.; } }
namespace A { export function b_new(f: (y: f32) => f32, x: f32): f32 { return f(x); } }
namespace C {
  export function d_new<T>(x: T): T { return x; }
  export function g(x: f32): f32 { return d_new(x); }
}
export function h(x: f32): f32 { return A.b_new((y) => y + 1., x) * 10. + C.g(x); }`,
    65,
  ],
];

const fnsOf = (body: string): string[] => compile(file(body)).module.funcs.map((f) => f.name);

describe('a class member and another declaration that join to one function name', () => {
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
    expect(fnsOf(METHODS)).toEqual(['A_k_1', 'A_s_1', 'A_new', 'A_k', 'A_s', 'h']);
  });

  it('keeps the joined name for the first of two members in the source', () => {
    const early = `class A { b_c(): f32 { return 2.; } }
class A_b { c(): f32 { return 1.; } }
export function h(x: f32): f32 { return new A_b().c() * 10. + new A().b_c(); }`;
    const { wgsl } = compile(file(early));
    expect(wgsl).toContain('fn A_b_c(self_: A)');
    expect(wgsl).toContain('fn A_b_c_1(self_: A_b)');
  });

  it('keeps the joined name where nothing else has it', () => {
    expect(
      fnsOf(`class A { k(): f32 { return 1.; } get x(): f32 { return 2.; } }
export function h(q: f32): f32 { return new A().k() + new A().x; }`),
    ).toEqual(['A_k', 'A_get_x', 'A_new', 'h']);
  });

  it('writes the numbered name in WGSL and in GLSL', () => {
    const loop = (from: string): string =>
      `let s = 0.; for (let i = 0; i < 9; i++) { s += ${from}; if (s > 3.) { return s; } } return s;`;
    const body = `class A { v: f32 = 1.; k(): f32 { ${loop('this.v')} } }
function A_k(x: f32): f32 { ${loop('x')} }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = new A();
  a.v = uv.x;
  return vec4(a.k() + A_k(uv.y));
}`;
    bothTake(file(body));
    const { wgsl, glsl } = compile(file(body));
    for (const text of [wgsl!, glsl!.fragment]) {
      expect(text).toMatch(/\bA_k_1/);
      expect(text).toMatch(/\bA_k\(/);
    }
  });

  it('shows the written name of a numbered function in a stepped frame', () => {
    const run = startDebugSession(compile(file(METHODS)).module, 'h', [5]);
    const frames = new Set<string>();
    for (let guard = 0; run.pause !== undefined && guard < 100; guard++) {
      frames.add(run.pause.frames[0]!.fnName);
      run.stepIn();
    }
    expect(run.result).toBe(31502);
    expect([...frames].sort()).toEqual(['A.k', 'A.s', 'A_k', 'A_s', 'h']);
  });

  it('shows the written name in a diagnostic and in a hover', () => {
    const body = `class A { k(x: f32): f32 { return x; } }
function A_k(x: f32): f32 { return x; }
export function h(x: f32): f32 { return new A().k(1., 2.); }`;
    bothRefuse(file(body), 'TS8019', '"A.k" expects 1 argument(s), got 2.');

    const service = createTypeshadeLanguageService({});
    service.openDocument('/a.shade.ts', file(METHODS));
    const line = 4;
    const character = METHODS.split('\n')[line - 1]!.indexOf('k()');
    const hover = service.getHover('/a.shade.ts', { line, character })!.contents;
    expect(hover).toContain('A.k');
    expect(hover).not.toContain('A_k_1');
  });

  it('shows the written name in a stage sentence', () => {
    const body = `class A { static j(x: f32): f32 { return fwidth(x); } }
function A_j(): f32 { return 1.; }
@compute([1]) export function c(): void { let q = A.j(1.) + A_j(); }`;
    bothRefuse(
      file(body),
      'TS8099',
      '"fwidth" is only valid in a fragment shader; "A.j" is reachable from the compute entry "c".',
    );
  });

  it('gives no number to the frames of functions made inside a renamed method', () => {
    const body = `class A { k(x: f32): f32 {
  const f = (y: f32): f32 => y + 1.;
  function ap(g: (v: f32) => f32, y: f32): f32 { return g(y); }
  return f(x) + ap((v) => v * 3., x);
} }
function A_k(x: f32): f32 { return x; }
export function h(x: f32): f32 { return new A().k(x) + A_k(x); }`;
    const run = startDebugSession(compile(file(body)).module, 'h', [5]);
    const frames = new Set<string>();
    for (let guard = 0; run.pause !== undefined && guard < 100; guard++) {
      frames.add(run.pause.frames[0]!.fnName);
      run.stepIn();
    }
    expect(run.result).toBe(26);
    expect([...frames].filter((name) => /_\d/.test(name))).toEqual([]);
    expect([...frames]).toContain('A.k');
    expect([...frames]).toContain('A_k_f');
  });

  it('gives no number to a frame of a class whose name has a dollar sign', () => {
    const body = `class A$ { k(x: f32): f32 { const f = (y: f32): f32 => y + 1.; return f(x); } }
function A$_k(x: f32): f32 { return x; }
export function h(x: f32): f32 { return new A$().k(x) + A$_k(x); }`;
    const run = startDebugSession(compile(file(body)).module, 'h', [5]);
    const frames = new Set<string>();
    for (let guard = 0; run.pause !== undefined && guard < 100; guard++) {
      frames.add(run.pause.frames[0]!.fnName);
      run.stepIn();
    }
    expect(run.result).toBe(11);
    expect([...frames].sort()).toEqual(['A$.k', 'A$_k', 'A$_k_f', 'h']);
  });

  it('keeps a number that the author wrote in a name of their own', () => {
    const body = `class A { k(x: f32): f32 { return x; } }
function A_k(x: f32): f32 { return x; }
function X_A_k_1<T>(x: T): T { return x; }
class Y { A_k_1(x: f32): f32 { return x; } }
class X_A { k_1(x: f32): f32 { return x; } }
export function h(x: f32): f32 {
  return new A().k(x) + A_k(x) + X_A_k_1(x) + new Y().A_k_1(x) + new X_A().k_1(x);
}`;
    const run = startDebugSession(compile(file(body)).module, 'h', [5]);
    const frames = new Set<string>();
    for (let guard = 0; run.pause !== undefined && guard < 100; guard++) {
      frames.add(run.pause.frames[0]!.fnName);
      run.stepIn();
    }
    expect(run.result).toBe(25);
    expect([...frames].sort()).toEqual(['A.k', 'A_k', 'X_A.k_1', 'X_A_k_1_f32', 'Y_A_k_1', 'h']);
  });

  it('throws where a table of functions has no source file', () => {
    expect(sourceFileOf(new Map())).toBeUndefined();
    expect(() => sourceFileOf(new Map([['f', 1]]))).toThrow('noteSourceFile was not called');
  });

  it('reads two files that join to one name', () => {
    const entry = '/app/main.shade.ts';
    const lib = '/app/lib.shade.ts';
    const files: Record<string, string> = {
      [lib]: file('export class A { k(): f32 { return 1.; } }'),
      [entry]: file(`import { A } from "./lib.shade";
function A_k(): f32 { return 7.; }
export function h(x: f32): f32 { return new A().k() * 10. + A_k(); }`),
    };
    const result = compile(files[entry]!, { fileName: entry, readDocument: (f) => files[f] });
    expect(result.diagnostics).toEqual([]);
    expect(compileModule(result.module).fns['h']!(0)).toBe(17);
    const service = createTypeshadeLanguageService({ readDocument: (f) => files[f] });
    for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
    expect(service.getDiagnostics(entry)).toEqual([]);
  });

  it('still refuses one name declared twice', () => {
    const twice = [
      [
        'TS8023',
        `function g(): f32 { return 1.; }
function g(): f32 { return 2.; }
export function h(x: f32): f32 { return g(); }`,
      ],
      [
        'TS8035',
        `class A { k(): f32 { return 1.; } static k(): f32 { return 2.; } }
export function h(x: f32): f32 { return new A().k() + A.k(); }`,
      ],
    ] as const;
    for (const [code, body] of twice) {
      const { compiler, editor } = bothHalves(file(body));
      expect(compiler.map((line) => line.split(':')[0])).toEqual([`typeshade ${code}`]);
      expect(editor).toContain(compiler[0]!);
    }
  });
});

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe('the host view of a class with a numbered method', () => {
  it('calls the method, the accessor and the function that the author named', async () => {
    const source = file(`export class A {
  v: f32 = 3.;
  k(): f32 { return 1.; }
  get x(): f32 { return this.v; }
  get_x(): f32 { return 4.; }
  static s(): f32 { return 5.; }
}
export function A_k(): f32 { return 100.; }
export function A_s(): f32 { return 200.; }
export function A_new(): f32 { return 300.; }`);
    const runtime = resolve(__dirname, '../../runtime/host/runtime.ts');
    const host = hostFace(source, { fileName: '/app/m.shade.ts', runtime });
    expect(host.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-joined-'));
    dirs.push(dir);
    const out = join(dir, 'm.shade.mjs');
    writeFileSync(out, host.code!);
    const m = await import(/* @vite-ignore */ pathToFileURL(out).href);
    const a = new m.A();
    expect([a.k(), a.x, a.get_x(), m.A.s(), m.A_k(), m.A_s(), m.A_new()]).toEqual([
      1, 3, 4, 5, 100, 200, 300,
    ]);
  });
});
