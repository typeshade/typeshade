// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/index.js';
import { bothRefuse, bothTake, type BothHalves } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

type Files = Readonly<Record<string, string>>;

const MAIN = '/app/main.shade.ts';
const LIB = '/app/lib.shade.ts';
const MID = '/app/mid.shade.ts';
const D = '"use typeshade";\n';

const take = (files: Files): BothHalves =>
  bothTake(files[MAIN]!, {
    fileName: MAIN,
    compile: { readDocument: (file) => files[file] },
  });

const BUILTINS = {
  f32: Math.fround,
  i32: Math.trunc,
  u32: (x: number): number => Math.trunc(x) >>> 0,
};

function typescriptValue(files: Files, args: readonly unknown[]): unknown {
  const run = (file: string): Record<string, unknown> => {
    const js = withSharedApi((api) =>
      api.transpileModule(files[file]!, {
        compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
      }),
    ).outputText;
    const exports: Record<string, unknown> = {};
    const load = (name: string): unknown => run(`/app/${name.slice(2)}.ts`);
    new Function(...Object.keys(BUILTINS), `return (exports, require) => {${js}\n};`)(
      ...Object.values(BUILTINS),
    )(exports, load);
    return exports;
  };
  return (run(MAIN)['g'] as (...xs: readonly unknown[]) => unknown)(...args);
}

function values(halves: BothHalves, args: readonly unknown[]): unknown[] {
  const { module } = halves.result;
  return (['O0', 'O1', 'O2'] as const).flatMap((level) =>
    [compileModule, compileModuleJs].map((make) =>
      make(optimizeAt(module, level)).fns['g']!(...(args as never[])),
    ),
  );
}

const lib = (name: string): string =>
  `${D}export function ${name}(x: f32): f32 { return x + 1.; }\n`;

const beforeTheCallReachesTheFunction = it.failing;
const WAITING: ReadonlySet<string> = new Set([
  'beside an alias of the same function',
  'the function read as a value in its own file',
  'the function read as a value by its importer',
  'a type of the name, aliased with the function',
  'an interface of the name, read in its own file',
]);
const caseOf = (name: string) => (WAITING.has(name) ? beforeTheCallReachesTheFunction : it);

describe('a function named like a value constructor is called under another name (#2318)', () => {
  beforeTheCallReachesTheFunction.each([
    'f32',
    'i32',
    'u32',
    'vec3',
    'vec2i',
    'mat2',
    'mat3x2f',
    'array',
  ])('through an import alias of %s', (name) => {
    const files = {
      [MAIN]: `${D}import { ${name} as w } from "./lib.shade";\nexport function g(x: f32): f32 { return w(x) * w(2.); }\n`,
      [LIB]: lib(name),
    };
    const halves = take(files);
    expect(typescriptValue(files, [4])).toBe(15);
    expect(values(halves, [4])).toEqual(Array(6).fill(15));
    expect(halves.result.wgsl).toContain(`fn lib_${name}(`);
    expect(halves.hover('w(x)')).toContain('function w(x: f32): f32');
  });

  const CASES: readonly (readonly [string, Files, number])[] = [
    [
      'a module namespace',
      {
        [MAIN]: `${D}import * as ns from "./lib.shade";\nexport function g(x: f32): f32 { return ns.f32(x); }\n`,
        [LIB]: lib('f32'),
      },
      5,
    ],
    [
      'an export under another name',
      {
        [MAIN]: `${D}import { w } from "./lib.shade";\nexport function g(x: f32): f32 { return w(x); }\n`,
        [LIB]: `${D}function f32(x: f32): f32 { return x + 1.; }\nexport { f32 as w };\n`,
      },
      5,
    ],
    [
      'a re-export under another name',
      {
        [MAIN]: `${D}import { w } from "./mid.shade";\nexport function g(x: f32): f32 { return w(x); }\n`,
        [MID]: `${D}export { f32 as w } from "./lib.shade";\n`,
        [LIB]: lib('f32'),
      },
      5,
    ],
    [
      'a generic function',
      {
        [MAIN]: `${D}import { f32 as w } from "./lib.shade";\nexport function g(x: f32): f32 { return w(x); }\n`,
        [LIB]: `${D}export function f32<T extends f32 | i32>(x: T): T { return x + x; }\n`,
      },
      8,
    ],
    [
      'an arrow function in a const',
      {
        [MAIN]: `${D}import { f32 as w } from "./lib.shade";\nexport function g(x: f32): f32 { return w(x); }\n`,
        [LIB]: `${D}export const f32 = (x: f32): f32 => x + 1.;\n`,
      },
      5,
    ],
  ];

  beforeTheCallReachesTheFunction.each(CASES)('through %s', (_name, files, want) => {
    const halves = take(files);
    expect(typescriptValue(files, [4])).toBe(want);
    expect(values(halves, [4])).toEqual(Array(6).fill(want));
  });

  it('through an alias beside the cast of that name', () => {
    const files = {
      [MAIN]: `${D}import { f32 as w } from "./lib.shade";\nexport function g(x: f32): f32 { return w(f32(i32(x))); }\n`,
      [LIB]: lib('f32'),
    };
    const halves = take(files);
    expect(typescriptValue(files, [4])).toBe(5);
    expect(values(halves, [4])).toEqual(Array(6).fill(5));
  });

  beforeTheCallReachesTheFunction('as the callback of an array method', () => {
    const files = {
      [MAIN]: `${D}import { f32 as w } from "./lib.shade";\nexport function g(xs: array<f32, 2>): array<f32, 2> { return xs.map(w); }\n`,
      [LIB]: lib('f32'),
    };
    expect(typescriptValue(files, [[1, 2]])).toEqual([2, 3]);
    expect(values(take(files), [[1, 2]])).toEqual(Array(6).fill([2, 3]));
  });

  beforeTheCallReachesTheFunction(
    'from the file that declares it to a file that the entry imports',
    () => {
      const files = {
        [MAIN]: `${D}import { h } from "./lib.shade";\nexport function f32(x: f32): f32 { return x + 1.; }\nexport function g(x: f32): f32 { return h(x); }\n`,
        [LIB]: `${D}import { f32 as w } from "./main.shade";\nexport function h(x: f32): f32 { return w(x) * 2.; }\n`,
      };
      const halves = take(files);
      expect(values(halves, [4])).toEqual(Array(6).fill(10));
      expect(halves.result.eval('f32', [4])).toBe(5);
    },
  );
});

describe('a call that writes the constructor name keeps the constructor (Rule 9.5)', () => {
  const CALLS = [
    ['alone', '{ f32 }', 'f32(x)', 4],
    ['beside an alias of the same function', '{ f32, f32 as w }', 'f32(x) * 10. + w(x)', 45],
  ] as const;
  for (const [name, names, expr, want] of CALLS) {
    caseOf(name)(name, () => {
      const halves = take({
        [MAIN]: `${D}import ${names} from "./lib.shade";\nexport function g(x: f32): f32 { return ${expr}; }\n`,
        [LIB]: lib('f32'),
      });
      expect(values(halves, [4])).toEqual(Array(6).fill(want));
    });
  }

  beforeTheCallReachesTheFunction(
    'in the file that declares the function another file aliases',
    () => {
      const halves = take({
        [MAIN]: `${D}import { f32 as w, h } from "./lib.shade";\nexport function g(x: f32): f32 { return w(x) * 10. + h(3); }\n`,
        [LIB]: `${lib('f32')}export function h(i: i32): f32 { return f32(i); }\n`,
      });
      expect(values(halves, [4])).toEqual(Array(6).fill(53));
    },
  );
});

describe('every use that is no aliased read keeps its meaning beside one (#2318)', () => {
  const F32 = 'export function f32(x: f32): f32 { return x + 1.; }';
  const CASES: readonly (readonly [string, Files, number])[] = [
    [
      'the function read as a value in its own file',
      {
        [MAIN]: `${D}import { f32 as w, h } from "./lib.shade";\nexport function g(x: f32): f32 { return w(x) * 10. + h(x); }\n`,
        [LIB]: `${D}${F32}\nexport function h(x: f32): f32 { const k = f32; return k(x); }\n`,
      },
      55,
    ],
    [
      'the function read as a value by its importer',
      {
        [MAIN]: `${D}import { f32, f32 as w } from "./lib.shade";\nexport function g(x: f32): f32 { const k = f32; return k(x) + w(x); }\n`,
        [LIB]: `${D}${F32}\n`,
      },
      10,
    ],
    [
      'two files that declare the name, with an alias that nothing reaches',
      {
        [MAIN]: `${D}import { a } from "./mid.shade";\nimport { h } from "./lib.shade";\nexport function g(x: f32): f32 { return a(x) * 100. + h(x); }\n`,
        [MID]: `${D}function f32(x: f32): f32 { return x; }\nexport function a(x: f32): f32 { const k = f32; return k(x) * 2.; }\nexport { f32 as z };\n`,
        [LIB]: `${D}import { z } from "./mid.shade";\n${F32}\nexport function h(x: f32): f32 { return f32(x); }\nexport function u(x: f32): f32 { return z(x); }\n`,
      },
      805,
    ],
    [
      'two files that declare the name, with an alias of the first',
      {
        [MAIN]: `${D}import { f32 as a } from "./mid.shade";\nimport { h } from "./lib.shade";\nexport function g(x: f32): f32 { return a(x) * 100. + h(x); }\n`,
        [MID]: `${D}export function f32(x: f32): f32 { return x; }\n`,
        [LIB]: `${D}${F32}\nexport function h(x: f32): f32 { return f32(x); }\n`,
      },
      405,
    ],
    [
      'a type of the name, aliased with the function',
      {
        [MAIN]: `${D}import { vec3 as V } from "./lib.shade";\nexport function g(x: f32): f32 { const v: V = V(x); return v.x; }\n`,
        [LIB]: `${D}export type vec3 = vec3f;\nexport function vec3(x: f32): vec3f { return vec3f(x + 1., x, x); }\n`,
      },
      5,
    ],
    [
      'an interface of the name, read in its own file',
      {
        [MAIN]: `${D}import { h, vec3 as V } from "./lib.shade";\nexport function g(x: f32): f32 { return h(V(x)); }\n`,
        [LIB]: `${D}export interface vec3 { x: f32; y: f32; z: f32 }\nexport function vec3(x: f32): vec3f { return vec3f(x + 1., x, x); }\nexport function h(v: vec3): f32 { return v.x; }\n`,
      },
      5,
    ],
  ];

  for (const [name, files, want] of CASES) {
    caseOf(name)(name, () => {
      expect(values(take(files), [4])).toEqual(Array(6).fill(want));
    });
  }

  it.each([
    ['an array method', 'a.map(f32)[0]', '"a.map"'],
    ['an array method, in parentheses', 'a.map((f32))[0]', '"a.map"'],
    ['a function that takes one', 'ap(f32, x)', '"ap"'],
  ])('the function handed by its name to %s stays refused (Rule 9.5)', (_name, call, taker) => {
    bothRefuse(
      `${D}import { f32, f32 as w } from "./lib.shade";\nfunction ap(f: (a: f32) => f32, x: f32): f32 { return f(x); }\nexport function h(x: f32): f32 { const a: array<f32, 2> = [x, x]; return w(a[0]) + ${call}; }\n`,
      'TS8003',
      `"f32" is a value constructor, and a declared function of that name does not take its call ` +
        `(Rule 9.5); ${taker} takes a function declared in this file under another name.`,
      {
        fileName: MAIN,
        compile: { readDocument: (file) => (file === LIB ? `${D}${F32}\n` : undefined) },
      },
    );
  });

  it('a type alias alone moves nothing', () => {
    const halves = take({
      [MAIN]: `${D}import { vec3 as V } from "./lib.shade";\nexport function g(x: f32): f32 { const v: V = vec3f(x, x, x); return v.x; }\n`,
      [LIB]: `${D}export type vec3 = vec3f;\nexport function vec3(x: f32): vec3f { return vec3f(x, x, x); }\n`,
    });
    expect(values(halves, [4])).toEqual(Array(6).fill(4));
    expect(halves.result.wgsl).not.toContain('lib_vec3');
  });

  it('eval reads an export by its written name where the linker renamed it', () => {
    const { result } = take({
      [MAIN]: `${D}import { k } from "./lib.shade";\nexport function fract(x: f32): f32 { return x + 1.; }\nexport function g(x: f32): f32 { return k(x); }\n`,
      [LIB]: `${D}export function k(x: f32): f32 { return fract(x); }\n`,
    });
    expect(result.eval('fract', [4])).toBe(5);
    expect(result.eval('g', [4.5])).toBe(0.5);
  });
});

describe('the neighbours keep their emitted names', () => {
  it.each([
    ['an ordinary function', 'g1', 'export function g1(x: f32): f32 { return x + 1.; }', 'fn g1('],
    [
      'a user-first name',
      'bool',
      'export function bool(x: f32): f32 { return x + 1.; }',
      'fn bool_(',
    ],
    ['a class', 'vec3', 'export class vec3 { a: f32 = 5.; }', 'struct vec3_ '],
  ])('%s under an alias', (_name, name, declaration, emitted) => {
    const call = name === 'vec3' ? 'new w().a' : 'w(x)';
    const halves = take({
      [MAIN]: `${D}import { ${name} as w } from "./lib.shade";\nexport function g(x: f32): f32 { return ${call}; }\n`,
      [LIB]: `${D}${declaration}\n`,
    });
    expect(halves.result.wgsl).toContain(emitted);
    expect(values(halves, [4])).toEqual(Array(6).fill(5));
  });
});
