// Verifies: Rule 8.9, Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

function typescriptValue(source: string, fn: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (...a: number[]) => number> = {};
  new Function('exports', 'f32', 'i32', 'u32', js)(
    exports,
    Math.fround,
    (v: number) => v | 0,
    (v: number) => Math.trunc(v) >>> 0,
  );
  return exports[fn]!(...args);
}

const program = (top: string, body: string): string =>
  `"use typeshade"\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

function agrees(source: string, args: readonly number[] = [2.5]): void {
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const want = typescriptValue(source, 'h', args);
  expect(halves.result.eval('h', [...args])).toBe(want);
}

const ID = 'function id<T>(v: T): T { return v; }';

describe('a generic local function is compiled once per set of type arguments (issue #2426, Rule 8.9)', () => {
  const forms: readonly (readonly [string, string, string])[] = [
    ['an inferred type argument', ID, 'return id(x);'],
    ['a written type argument', ID, 'return id<f32>(x);'],
    ['a typed const argument', ID, 'const y: f32 = x;\nreturn id(y);'],
    ['a float literal', ID, 'return id(2.) + x;'],
    ['a const arrow', 'const id = <T>(v: T): T => v;', 'return id(x);'],
    ['a const arrow with no written result', 'const id = <T>(v: T) => v;', 'return id(x);'],
    ['two instances', ID, 'return id(x) + f32(id(u32(x)));'],
    [
      'a constrained type parameter',
      'function id<T extends f32>(v: T): T { return v; }',
      'return id(x);',
    ],
  ];
  for (const [form, declaration, body] of forms) {
    it(`takes ${form}`, () => {
      agrees(program('', `${declaration}\n${body}`));
    });
  }

  it('takes a capture of the enclosing function in every instance', () => {
    agrees(
      program(
        '',
        'const k: f32 = x * 2.;\nfunction pick<T>(v: T): f32 { return k; }\nreturn pick(u32(1)) + pick(x);',
      ),
    );
  });

  it('takes a recursive generic local with a capture', () => {
    agrees(
      program(
        '',
        'const k: i32 = 2;\n' +
          'function count<T>(v: T, n: i32): i32 { if (n <= 0) { return k; } return 1 + count(v, n - 1); }\n' +
          'return f32(count(x, 3)) + f32(count(u32(1), 1));',
      ),
    );
  });

  it('takes a generic local inside a generic module function, with both type parameters', () => {
    agrees(
      program(
        'function g<U>(u: U): U {\n  function id<T>(v: T, w: U): T { return v; }\n  return id(u, u);\n}',
        'return g(x) + f32(g(u32(4)));',
      ),
    );
  });

  it('takes a generic local of a class value', () => {
    agrees(
      program(
        'class P { constructor(public a: f32, public b: f32) {} }',
        `${ID}\nreturn id(new P(1., x)).b;`,
      ),
    );
  });

  it('takes a generic local handed to a function', () => {
    agrees(
      program('', `${ID}\nfunction ap(g: (v: f32) => f32): f32 { return g(x); }\nreturn ap(id);`),
    );
  });

  it('takes a generic local inside a method', () => {
    agrees(program(`class C { k(x: f32): f32 { ${ID} return id(x); } }`, 'return new C().k(x);'));
  });

  it('keeps a module generic of the same name for the calls outside', () => {
    agrees(
      program(
        `${ID}\nfunction other(): u32 { return id(u32(7)); }`,
        `function id<T>(v: T): T { return v; }\nreturn id(x) + f32(other());`,
      ),
    );
  });

  it('makes one copy per set of type arguments, named for the types', () => {
    const source = program('', `${ID}\nreturn id(x) + id(x * 2.) + f32(id(u32(x)));`);
    agrees(source);
    const names = bothTake(source).result.module!.funcs.map((f) => f.name);
    expect(names.filter((n) => n.startsWith('h_id'))).toEqual(['h_id_f32', 'h_id_u32']);
  });

  it('takes an outer type parameter written as the type argument, and an inner T that shadows it', () => {
    agrees(
      program(
        'function g<T>(u: T): T {\n  function id<T>(v: T): T { return v; }\n  return id<T>(u);\n}',
        'return g(x) + f32(g(u32(3)));',
      ),
    );
  });

  it('keeps the captures of two owners apart', () => {
    agrees(
      program(
        'function a(x: f32): f32 { const k = x; function pick<T>(v: T): f32 { return k; } return pick(1.); }\n' +
          'function b(x: f32): f32 { const k = x * 3.; function pick<T>(v: T): f32 { return k; } return pick(1.); }',
        'return a(x) + b(x) * 10.;',
      ),
    );
  });

  it('takes a vector instance, in the oracle and in the WGSL', () => {
    const halves = bothTake(
      `"use typeshade"\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n` +
        `  ${ID}\n  return vec4(id(uv), id(uv.x), 1.);\n}\n`,
    );
    expect(halves.result.wgsl).toContain('vec4<f32>(uv, uv.x, 1.0)');
  });

  it('still refuses a local that is not generic and calls itself with the function it is handed', () => {
    bothRefuse(
      program(
        '',
        'function dbl(v: f32): f32 { return v * 2.; }\n' +
          'function rep(g: (v: f32) => f32, v: f32, n: i32): f32 { if (n <= 0) { return v; } return rep(g, g(v), n - 1); }\n' +
          'return rep(dbl, x, 2);',
      ),
      'TS8031',
      '"rep" calls itself, through the functions it is handed, with a function made anew for ' +
        'each call, so there is no last copy of it to compile. This is not supported yet (change 0163).',
    );
  });

  it('refuses a generic local handed to an array method by its name, as a module generic is refused', () => {
    const sentence =
      '"id" is generic, and which of its instances to hand to "xs.map" is written nowhere; write ' +
      'an arrow function that calls it here: "(…) => id(…)".';
    const body = 'const xs = array<f32, 2>(x, 1.);\nconst ys = xs.map(id);\nreturn ys[0];';
    bothRefuse(program('', `${ID}\n${body}`), 'TS8003', sentence);
    bothRefuse(program(ID, body), 'TS8003', sentence);
  });

  it('refuses a call that names too many type arguments, in both halves', () => {
    bothRefuse(
      program('', `${ID}\nreturn id<f32, u32>(x);`),
      'TS8019',
      '"id" takes 1 type argument(s), got 2.',
    );
  });

  it('refuses a call that does not say a type argument, as a module generic is refused', () => {
    bothRefuse(
      program('', 'function z<T>(): f32 { return 1.; }\nreturn z() + x;'),
      'TS8002',
      'This call does not say what "T" is in "z". A type argument is read off an argument ' +
        'whose parameter is written as it, or as array<it, N>; write it instead, as "z<f32>(…)".',
    );
  });
});
