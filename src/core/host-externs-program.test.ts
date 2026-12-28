// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { startDebugSession } from '../debug/session.js';
import type { ModuleDecl } from './ir/nodes.js';
import { mangleModule } from './passes/mangle.js';
import { bothTake } from '../testing/both-halves.js';
import { compileModuleJs } from './cpu-codegen.js';
import type { HostImplementations } from './host-externs.js';
import { compileModule } from './oracle.js';

const D = `"use typeshade";\n`;

const FILES: Readonly<Record<string, string>> = {
  'lib.shade.ts': `${D}export declare function hp(x: f32): f32;
export declare function un(x: f32): f32;
export declare const bias: extern<f32>;
export function one(): f32 { return 1.; }
`,
  're.shade.ts': `${D}export { hp } from './lib.shade.ts';
`,
};

const readDocument = (name: string): string | undefined => FILES[name.replace(/^.*\//, '')];

const TABLE: HostImplementations = { hp: (x) => x, un: (x) => x, bias: 1 };

describe('one externs table for the declarations of a library (D4)', () => {
  for (const [form, source] of [
    [
      'a named import',
      `import { hp } from './lib.shade.ts';\nexport function f(): f32 { return hp(2.); }`,
    ],
    [
      'a renamed import',
      `import { hp as h } from './lib.shade.ts';\nexport function f(): f32 { return h(2.); }`,
    ],
    [
      'a namespace import',
      `import * as L from './lib.shade.ts';\nexport function f(): f32 { return L.hp(2.); }`,
    ],
    [
      'a re-export',
      `import { hp } from './re.shade.ts';\nexport function f(): f32 { return hp(2.); }`,
    ],
    [
      'an import of no declaration',
      `import { one } from './lib.shade.ts';\nexport function f(): f32 { return one() * 2.; }`,
    ],
  ] as const) {
    it(`takes each name that a file declares, after ${form}`, () => {
      const options = { readDocument };
      const allowedWarnings = ['Backend emit failed'];
      const { module } = bothTake(`${D}${source}\n`, { compile: options, allowedWarnings }).result;
      expect(
        compile(`${D}${source}\n`, { ...options, fileName: 'a.shade.ts', externs: TABLE }).eval(
          'f',
        ),
      ).toBe(2);
      for (const compileFor of [compileModule, compileModuleJs]) {
        expect(compileFor(module, { externs: TABLE }).fns.f!()).toBe(2);
      }
      expect(() => startDebugSession(module, 'f', [], { externs: TABLE })).not.toThrow();
      expect(() => compileModule(module, { externs: { nope: 1 } })).toThrow(
        /^externs names "nope", and the module declares /,
      );
    });
  }
});

describe('a module made from that of compile()', () => {
  const source = `${D}import { hp } from './lib.shade.ts';
export function f(): f32 { return hp(2.); }
`;
  const options = { readDocument };
  const allowedWarnings = ['Backend emit failed'];

  it('keeps the names that the linker dropped', () => {
    const { module } = bothTake(source, { compile: options, allowedWarnings }).result;
    const read = compileTsSource(source, { ...options, fileName: 'a.shade.ts' });
    const built: ModuleDecl = {
      consts: [...read.consts],
      structs: [],
      bindings: [...read.bindings],
      funcs: [...read.funcs],
      externs: read.externs!,
    };
    for (const made of [{ ...module }, mangleModule(module).module, built]) {
      const name = made.funcs.at(-1)!.name;
      expect(compileModule(made, { externs: TABLE }).fns[name]!()).toBe(2);
      expect(() => compileModule(made, { externs: { nope: 1 } })).toThrow(TypeError);
    }
  });
});

describe('a watch of a paused run (§79)', () => {
  const SOURCE = `${D}declare function h(x: f32): f32;
declare const g: extern<f32>;
declare const mask: extern<vec3b>;
export function helper(x: f32): f32 { return h(x); }
export function f(x: f32): f32 {
  let y = x;
  return y;
}
export function used(): f32 { return g; }
`;
  const pausedWith = (externs: HostImplementations) =>
    startDebugSession(
      bothTake(SOURCE, { allowedWarnings: ['Backend emit failed'] }).result.module,
      'f',
      [2],
      {
        externs,
      },
    );

  it('gives the value of a host global', () => {
    const session = pausedWith({ g: 3, mask: [true, false, true] });
    expect(session.evaluate('g + x').value).toBe(5);
    expect(session.evaluate('mask.y').value).toBe(false);
  });

  it('asks for a value where the global has none', () => {
    expect(() => pausedWith({}).evaluate('g + x')).toThrow(
      'Cannot evaluate "g + x": it uses "g", which the host supplies. Pass a value: ' +
        'startDebugSession(module, entry, args, { externs: { g: … } }).',
    );
  });

  it('does not call a host function, itself or through a helper', () => {
    let calls = 0;
    const session = pausedWith({ h: () => ++calls, g: 1 });
    for (const expression of ['h(x)', 'helper(x) + 1.']) {
      expect(() => session.evaluate(expression)).toThrow(
        'a watch that calls "h", which the host supplies, is not supported yet: ' +
          'watch a local that holds its result',
      );
    }
    expect(calls).toBe(0);
  });
});

describe('what externs says of a value of the wrong kind', () => {
  const source = `${D}declare function h(): void;\nexport function f() { h(); }\n`;

  it('names null, an object and an array', () => {
    for (const [given, what] of [
      [null, 'null'],
      [{}, 'an object'],
      [[1], 'an array'],
    ] as const) {
      expect(() =>
        compile(source, { externs: { h: given } as unknown as HostImplementations }),
      ).toThrow(
        new TypeError(
          `"h" is a function the host supplies: externs takes a function for it, not ${what}.`,
        ),
      );
    }
  });
});

describe('a negative zero of an i32 or a u32', () => {
  it('is 0, from a result and from a global', () => {
    const source = `${D}declare function h(): i32;
declare function v(): vec2u;
declare const g: extern<i32>;
declare function z(): f32;
export function result(): i32 { return h(); }
export function parts(): vec2u { return v(); }
export function global(): i32 { return g; }
export function float(): f32 { return z(); }
`;
    const compiled = compile(source, {
      externs: { h: () => -0, v: () => [-0, -0], g: -0, z: () => -0 },
    });
    expect(Object.is(compiled.eval('result'), 0)).toBe(true);
    expect((compiled.eval('parts') as number[]).every((x) => Object.is(x, 0))).toBe(true);
    expect(Object.is(compiled.eval('global'), 0)).toBe(true);
    expect(Object.is(compiled.eval('float'), -0)).toBe(true);
  });
});
