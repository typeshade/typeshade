// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';

const F = 'declare function f(x: f32): f32;\n';

const ofHost = (param: string, fn: string): string =>
  param === ''
    ? `The result of host function "${fn}" is`
    : `Parameter "${param}" of host function "${fn}" is`;

const F64 =
  "which the compiler stores as a pair that the host's text cannot name: declare it in f32 and convert with f32(x).";

describe('the types of a host function (D3)', () => {
  it('takes f32, i32, u32, bool, their vectors and matrices, and a result of no value', () => {
    bothTake(
      `${D}declare function a(x: f32, y: i32, z: u32, w: bool): void;
declare function b(x: vec3, y: vec2i, z: vec4u, w: vec3b, m: mat3x3f): mat2x4f;
export function g(): f32 {
  a(1., 1, 2, true);
  return b(vec3(1.), vec2i(1), vec4u(1), vec3b(true), mat3x3f())[0].x;
}
`,
      {
        allowedWarnings: ['Backend emit failed: the module needs host symbols'],
      },
    );
  });

  const rows: readonly (readonly [string, string, string, string])[] = [
    [
      'a struct parameter',
      'class S { a: f32 = 0. }\ndeclare function f(x: S): f32;',
      'TS8099',
      `${ofHost('x', 'f')} a struct, which is not supported yet: pass its fields.`,
    ],
    [
      'a struct result',
      'class S { a: f32 = 0. }\ndeclare function f(): S;',
      'TS8099',
      `${ofHost('', 'f')} a struct, which is not supported yet.`,
    ],
    [
      'an interface parameter',
      'interface S { a: f32 }\ndeclare function f(x: S): f32;',
      'TS8099',
      `${ofHost('x', 'f')} a struct, which is not supported yet: pass its fields.`,
    ],
    [
      'an array parameter',
      'declare function f(x: array<f32, 2>): f32;',
      'TS8099',
      `${ofHost('x', 'f')} an array, which is not supported yet: pass its elements.`,
    ],
    [
      'a runtime-sized array',
      'declare function f(x: array<f32>): f32;',
      'TS8099',
      `${ofHost('x', 'f')} an array, which is not supported yet: pass its elements.`,
    ],
    [
      'an array result',
      'declare function f(): array<f32, 2>;',
      'TS8099',
      `${ofHost('', 'f')} an array, which is not supported yet.`,
    ],
    [
      'a texture parameter',
      'declare function f(x: texture_2d<f32>): f32;',
      'TS8099',
      `${ofHost('x', 'f')} a texture, which is not supported yet.`,
    ],
    [
      'a sampler parameter',
      'declare function f(x: sampler): f32;',
      'TS8099',
      `${ofHost('x', 'f')} a sampler, which is not supported yet.`,
    ],
    [
      'a texture result',
      'declare function f(): texture_2d<f32>;',
      'TS8002',
      `${ofHost('', 'f')} a texture, which no WGSL function returns.`,
    ],
    [
      'an atomic parameter',
      'declare function f(x: atomic<u32>): f32;',
      'TS8099',
      `${ofHost('x', 'f')} atomic<u32>, which is not supported yet.`,
    ],
    [
      'an optional type',
      'declare function f(x: f32 | undefined): f32;',
      'TS8099',
      `${ofHost('x', 'f')} optional (f32 | undefined), which is not supported yet: pass a flag and a value.`,
    ],
    [
      'an f64 parameter',
      'declare function f(x: f64): f32;',
      'TS8002',
      `${ofHost('x', 'f')} f64, ${F64}`,
    ],
    [
      'an f64 vector result',
      'declare function f(): vec2<f64>;',
      'TS8002',
      `${ofHost('', 'f')} vec2f64, ${F64}`,
    ],
    [
      'a function parameter',
      'declare function f(x: () => f32): f32;',
      'TS8002',
      `${ofHost('x', 'f')} a function, which the host's text cannot take: use values.`,
    ],
    [
      'a function result',
      'declare function f(): () => f32;',
      'TS8002',
      `${ofHost('', 'f')} a function, which the host's text cannot take: use values.`,
    ],
  ];
  for (const [name, source, code, text] of rows) {
    it(`refuses ${name}`, () => {
      bothRefuse(`${D}${source}\n`, code, text);
    });
  }
});

describe('the signature of a host function (D3)', () => {
  const notYet = (what: string): string =>
    `Host function "f" has ${what}, which is not supported yet: declare "x: T" and pass it at each call.`;

  it('refuses an optional parameter, a default and a rest parameter', () => {
    bothRefuse(
      `${D}declare function f(x?: f32): f32;\n`,
      'TS8020',
      notYet('an optional parameter "x"'),
    );
    bothRefuse(
      `${D}declare function f(x: f32 = 1.): f32;\n`,
      'TS8020',
      notYet('a default for "x"'),
    );
    bothRefuse(
      `${D}declare function f(...x: f32[]): f32;\n`,
      'TS8020',
      'Host function "f" has a rest parameter "x", which is not supported yet: declare one parameter for each value.',
    );
  });

  it('refuses a type parameter, a second signature and a missing result type', () => {
    bothRefuse(
      `${D}declare function f<T>(x: T): T;\n`,
      'TS8020',
      'Host function "f" has a type parameter, which is not supported yet: declare its types.',
    );
    bothRefuse(
      `${D}${F}declare function f(x: i32): f32;\n`,
      'TS8020',
      'Host function "f" has a second signature, which is not supported yet: declare one, or give each function its own name.',
    );
    bothRefuse(
      `${D}declare function f(x: f32);\n`,
      'TS8020',
      'Host function "f" needs a result type, since it has no body to give one: write "declare function f(…): T".',
    );
  });

  it('refuses a parameter with no type, and an entry attribute on one', () => {
    bothRefuse(
      `${D}declare function f(x): f32;\n`,
      'TS8002',
      'Parameter "x" requires a TypeShade type annotation.',
    );
    bothRefuse(
      `${D}declare function f(@location(0) x: f32): f32;\n`,
      'TS8028',
      '"@location" does not apply to a parameter of a function that is not an entry: it marks an entry\'s input or output. Remove it.',
    );
  });
});

describe('where a host function stands (D4)', () => {
  it('takes an exported one', () => {
    bothTake(`${D}export declare function f(x: f32): f32;\n`);
  });

  it('refuses a stage attribute and a namespace', () => {
    bothRefuse(
      `${D}@vertex declare function v(): void;\n`,
      'TS8020',
      'An entry needs a body, and "v" is supplied by the host, so it takes no stage attribute.',
    );
    bothRefuse(
      `${D}namespace N { declare function f(): void; }\n`,
      'TS8099',
      '"f" is declared with "declare" inside a namespace, which is not supported yet: a member is emitted as "N_f", and the host defines "f". Declare it at the top of the file.',
    );
  });

  it('refuses a name the same file declares again', () => {
    bothRefuse(`${D}${F}${F}`, 'TS8023', 'Duplicate function "f".');
    bothRefuse(
      `${D}${F}function f(x: f32): f32 { return x; }\n`,
      'TS8023',
      'Duplicate function "f".',
    );
    bothRefuse(
      `${D}function f(x: f32): f32 { return x; }\n${F}`,
      'TS8023',
      'Duplicate function "f".',
    );
    const twice =
      '"f" is supplied by the host, and this file also declares "f": rename the other declaration.';
    for (const other of [
      'const f = 1.;',
      'let f: f32 = 0.;',
      'declare const f: uniform<f32>;',
      'class f { a: f32 = 0. }',
      'interface f { a: f32 }',
    ]) {
      bothRefuse(`${D}${F}${other}\n`, 'TS8023', twice);
    }
  });

  it('says the second signature once, whatever calls it', () => {
    bothRefuse(
      `${D}${F}declare function f(x: vec2): f32;\nexport function g(): f32 { return f(vec2(1.)); }\n`,
      'TS8020',
      'Host function "f" has a second signature, which is not supported yet: declare one, or give each function its own name.',
    );
  });

  it('takes a local or a parameter of the name', () => {
    bothTake(`${D}${F}export function g(f: f32): f32 { return f + 1.; }\n`);
  });

  const supplied =
    '"f" is supplied by the host, and using it as a value is not supported yet: call it in a function of this module and use that function.';
  const values: readonly (readonly [string, string])[] = [
    [
      'a callback of a function',
      'function app(g: (x: f32) => f32): f32 { return g(1.); }\nexport function a(): f32 { return app(f); }',
    ],
    ['a const alias', 'export function b(): f32 { const g = f; return g(1.); }'],
    ['a returned value', 'export function c(): f32 { return f; }'],
    [
      'a callback of an array method',
      'export function d(xs: array<f32, 2>): array<f32, 2> { return xs.map(f); }',
    ],
  ];
  for (const [name, source] of values) {
    it(`refuses a host function as ${name}`, () => {
      bothRefuse(`${D}${F}${source}\n`, 'TS8099', supplied);
    });
  }
});

describe('a host function outside a function (D4)', () => {
  it('refuses a module constant, a module variable and an override default', () => {
    bothRefuse(
      `${D}${F}const a = f(1.);\n`,
      'TS8003',
      'Module const "a" must be constant, and "f(1.)" calls a function the host supplies. No host function runs at compile time, so call it inside a function.',
    );
    bothRefuse(
      `${D}${F}let a: f32 = f(1.);\nexport function g(): f32 { return a; }\n`,
      'TS8033',
      '"a" needs a constant initializer (a literal, a module const, arithmetic or a math builtin over those); "f(1.)" is not one. It calls a function the host supplies: call it inside a function.',
    );
    bothRefuse(
      `${D}${F}const a: override<f32> = f(1.);\nexport function g(): f32 { return a; }\n`,
      'TS8014',
      'override "a" default must be a literal; it calls a function the host supplies, so call it inside a function.',
    );
  });
});

describe('the name of a host function (D2)', () => {
  const unspellable = (n: string): string =>
    `"${n}" is supplied by the host, and WGSL cannot spell this name, also with "_" after it: give the function another name in the host's text and here.`;

  it('refuses a name WGSL cannot spell, at the declaration', () => {
    bothRefuse(`${D}declare function f$(): f32;\n`, 'TS8099', unspellable('f$'));
    bothRefuse(`${D}declare function __a(): f32;\n`, 'TS8099', unspellable('__a'));
  });

  it('refuses two that meet in one spelling', () => {
    bothRefuse(
      `${D}declare function ref(): f32;\ndeclare function ref_(): f32;\n`,
      'TS8023',
      'Host functions "ref" and "ref_" are both spelled "ref_" in WGSL: rename one of them.',
    );
  });

  it('refuses a declaration that cannot give way', () => {
    bothRefuse(
      `${D}declare function sin(x: f32): f32;\ndeclare const sin_: uniform<f32>;\n`,
      'TS8023',
      '"sin" is supplied by the host and is spelled "sin_" in WGSL, a name this file declares and cannot change: rename that declaration.',
    );
  });
});

describe('the mistakes of D11', () => {
  const needsBody =
    'Function "f" needs a body. If the host\'s shader text supplies it, write "declare function f(…)".';

  it('says how to declare a host function when the body is missing', () => {
    bothRefuse(`${D}function f(x: f32): f32;\n`, 'TS8020', needsBody);
    bothRefuse(`${D}export default function f(x: f32): f32;\n`, 'TS8020', needsBody);
    bothRefuse(
      `${D}function f(x: f32): f32;\nexport function g(): f32 { return 1.; }\n`,
      'TS8020',
      needsBody,
    );
  });

  it('refuses a call of a name nothing declares, as before', () => {
    expect(() => bothTake(`${D}export function g(): f32 { return nothing(); }\n`)).toThrow(
      'TS8004',
    );
  });
});
