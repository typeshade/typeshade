// Verifies: Rule 3.2, Rule 9.5 (docs/language-design.md; traced in reqs/).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { builtinCalleeNames } from './builtin-names.js';
import { isValueConstructor } from './lower/constructors.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { startDebugSession } from '../../debug/session.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const errorsOf = (r: ReturnType<typeof compile>): string[] =>
  r.diagnostics.filter((d) => d.category === 'error').map((d) => `${d.code} ${d.message}`);

function editorDiagnostics(source: string, uri = 'a.ts'): string[] {
  const service = createTypeshadeLanguageService();
  service.openDocument(uri, source);
  return service.getDiagnostics(uri).map((d) => `${d.source} ${String(d.code)}: ${d.message}`);
}

function editorHover(source: string, needle: string, uri = 'a.ts'): string {
  const service = createTypeshadeLanguageService();
  service.openDocument(uri, source);
  const at = service.positionAt(uri, source.indexOf(needle));
  return service.getHover(uri, at)?.contents ?? '';
}

const ISSUE_403 = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function fract(x: f32): f32 { return x - floor(x) + 0.5; }
@compute([1]) export function main() { out[0] = fract(out[1]); out[2] = fract(1.25); }
`;

const ISSUE_403_FRAGMENT = `"use typeshade";
function fract(x: f32): f32 { return x - floor(x) + 0.5; }
interface Color {
  color: location<0, vec4>;
}
@fragment export function fs(p: builtin<"position">): Color {
  const a = fract(p.x);
  const b = fract(1.25);
  return { color: vec4(a, b, 0., 1.) };
}
`;

describe('#403: a declared fract has one answer', () => {
  it('reaches the declaration in the constant folder, on every CPU walk and in the WGSL', () => {
    const c = compile(ISSUE_403);
    expect(errorsOf(c)).toEqual([]);
    expect(c.wgsl).toContain('fn fract_(x: f32) -> f32 {');
    expect(c.wgsl).toContain('out[0] = fract_(out[1]);');
    expect(c.wgsl).toContain('out[2] = fract_(1.25);');
    expect(c.wgsl).not.toMatch(/\bfract\(/);
    const cases: { name: string; out: number[] }[] = [];
    for (const [name, make] of [
      ['interpreter', compileModule],
      ['codegen', compileModuleJs],
    ] as const) {
      for (const how of ['called', 'dispatched'] as const) {
        const cm = make(c.module);
        const out = [0, 1.25, 0];
        cm.setBinding('out', out);
        if (how === 'called') cm.fns.main!();
        else cm.dispatch('main', 1);
        cases.push({ name: `${name}, ${how}`, out });
      }
    }
    const out = [0, 1.25, 0];
    const session = startDebugSession(c.module, 'main', [], { bindings: { out } });
    while (session.continue() !== undefined) {
      // Runs to the end of the entry.
    }
    cases.push({ name: 'debugger', out });
    for (const { name, out: got } of cases) expect(got, name).toEqual([0.75, 1.25, 0.75]);
  });

  it('is the declaration on WebGL2 too, which has a program for it now', () => {
    const c = compile(ISSUE_403_FRAGMENT);
    expect(errorsOf(c)).toEqual([]);
    const fragment = c.glsl?.fragment ?? '';
    expect(fragment).toContain('float fract_(float x) {');
    expect(fragment).not.toMatch(/float fract\(/);
    expect(fragment).toMatch(/fract_\(p\.x\)/);
    expect(fragment).toMatch(/fract_\(1\.25\)/);
    expect(c.wgsl).toContain('fn fract_(x: f32) -> f32 {');
    expect(c.eval('fs', [[1.25, 0, 0, 1]])).toEqual({ color: [0.75, 0.75, 0, 1] });
  });

  it('is read the same way by the editor: no diagnostic, and the call is the declaration', () => {
    for (const source of [ISSUE_403, ISSUE_403_FRAGMENT]) {
      expect(editorDiagnostics(source)).toEqual([]);
    }
    expect(editorHover(ISSUE_403, 'fract(out[1])')).toContain('function fract(x: f32): f32');
    expect(editorHover(ISSUE_403_FRAGMENT, 'fract(p.x)')).toContain('function fract(x: f32): f32');
  });
});

describe('the builtin a call of the compiler names keeps its name', () => {
  const RANDOM = (decl: string): string => `"use typeshade";
${decl}
export function g(x: f32): f32 {
  return fract(x) + random(x);
}
interface Color {
  color: location<0, vec4>;
}
@fragment export function fs(p: builtin<"position">): Color {
  const v = g(p.x);
  return { color: vec4(v, v, v, 1.) };
}
`;
  const DECLARED = 'function fract(x: f32): f32 { return 99.; }';

  it('calls the builtin in random(), on both targets and on the CPU', () => {
    const c = compile(RANDOM(DECLARED));
    expect(errorsOf(c)).toEqual([]);
    for (const text of [c.wgsl ?? '', c.glsl?.fragment ?? '']) {
      expect(text).toContain('fract_(x)');
      expect(text).toContain('fract((sin(x) * 43758.5453123))');
      expect(text).not.toMatch(/(?:fn|float) fract\(/);
    }
    const bare = compile(
      RANDOM('').replace('fract(x) + random(x)', 'random(x)').replace(DECLARED, ''),
    );
    expect(errorsOf(bare)).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      const declared = make(c.module).fns.g!(3) as number;
      const hash = make(bare.module).fns.g!(3) as number;
      expect(declared, make.name).toBe(99 + hash);
    }
    expect(editorDiagnostics(RANDOM(DECLARED))).toEqual([]);
  });

  it('is no recursion when a declared fract calls random()', () => {
    const source = `"use typeshade";
function fract(x: f32): f32 { return random(x); }
export function g(x: f32): f32 { return fract(x); }
`;
    const c = compile(source);
    expect(errorsOf(c)).toEqual([]);
    expect(editorDiagnostics(source)).toEqual([]);
    const bare = compile(
      `"use typeshade";\nexport function g(x: f32): f32 { return random(x); }\n`,
    );
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(c.module).fns.g!(3), make.name).toBe(make(bare.module).fns.g!(3));
    }
  });

  it.each([
    ['pow', 'function pow(a: f32): f32 { return 99.; }', 'pow(x) + Math.pow(x, 2.)', 99 + 9],
    [
      'min',
      'function min(a: f32, b: f32, c: f32): f32 { return 99.; }',
      'min(x, x, x) + Math.min(x, 2.)',
      99 + 2,
    ],
    [
      'sqrt',
      'function sqrt(a: vec2): f32 { return 99.; }',
      'sqrt(vec2(x, x)) + Math.sqrt(x)',
      99 + Math.sqrt(3),
    ],
    [
      'atan2',
      'function atan2(y: f32, x: f32): f32 { return 99.; }',
      'atan2(x, x) + Math.atan2(x, 2.)',
      99 + Math.atan2(3, 2),
    ],
  ])('leaves Math.%s the builtin beside a declared %s', (name, decl, expr, want) => {
    const source = `"use typeshade";
${decl}
export function g(x: f32): f32 { return ${expr}; }
interface Color {
  color: location<0, vec4>;
}
@fragment export function fs(p: builtin<"position">): Color {
  const v = g(p.x);
  return { color: vec4(v, v, v, 1.) };
}
`;
    const c = compile(source);
    expect(errorsOf(c)).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(c.module).fns.g!(3) as number, make.name).toBeCloseTo(want, 5);
    }
    expect(c.wgsl).toContain(`fn ${name}_(`);
    expect(c.glsl?.fragment).toContain(` ${name}_(`);
    expect(editorDiagnostics(source)).toEqual([]);
  });
});

describe('a value constructor keeps its precedence over a declaration of its name', () => {
  const SOURCE = `"use typeshade";
function f32(x: f32): f32 { return 99.; }
function vec3(x: f32): f32 { return 99.; }
function mat2x2f(x: f32): f32 { return 99.; }
function array(x: f32): f32 { return 99.; }
export function g(): f32 {
  const c = f32(i32(3));
  const v = vec3(1., 2., 3.);
  const m = mat2x2f(1., 2., 3., 4.);
  const a = array(5., 6.);
  return c + v.y + m[1].x + a[1];
}
`;

  it('builds the value, and the declaration is a function nothing calls by its name', () => {
    const c = compile(SOURCE);
    expect(errorsOf(c)).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(c.module).fns.g!(), make.name).toBe(14);
    }
    for (const name of ['f32', 'vec3', 'mat2x2f', 'array']) {
      expect(c.wgsl, name).toContain(`fn ${name}_(`);
      expect(c.wgsl, name).not.toContain(`fn ${name}(`);
    }
    const wgsl = c.wgsl ?? '';
    const g = wgsl.slice(wgsl.indexOf('fn g('));
    expect(g).not.toMatch(/\b(f32|vec3|mat2x2f|array)_\(/);
  });

  it('is what isValueConstructor says, for the names the surface builds by', () => {
    for (const name of [
      'f32',
      'i32',
      'u32',
      'vec2',
      'vec3f',
      'vec4u',
      'vec2b',
      'mat2',
      'mat3x2f',
      'array',
    ]) {
      expect(isValueConstructor(name), name).toBe(true);
    }
    for (const name of [
      'bool',
      'f64',
      'fract',
      'random',
      'sum',
      'fill',
      'select',
      'textureSample',
    ]) {
      expect(isValueConstructor(name), name).toBe(false);
    }
  });

  it.each([
    [
      'a fold',
      'zip',
      `"use typeshade";
function f32(a: f32, b: f32): f32 { return a + b; }
export function g(xs: array<f32, 2>, ys: array<f32, 2>): array<f32, 2> { return zip(xs, ys, f32); }
`,
      'f32',
    ],
    [
      'an array method',
      '"xs.map"',
      `"use typeshade";
function u32(x: f32): f32 { return x * 100.; }
export function g(xs: array<f32, 2>): array<f32, 2> { return xs.map(u32); }
`,
      'u32',
    ],
    [
      'a function that takes one',
      '"apply"',
      `"use typeshade";
function vec3(a: f32): f32 { return a; }
function apply(f: (a: f32) => f32, x: f32): f32 { return f(x); }
export function g(x: f32): f32 { return apply(vec3, x); }
`,
      'vec3',
    ],
  ])(
    'refuses %s handed one, since a call of it would be the constructor',
    (_what, taker, source, name) => {
      const errors = compile(source).diagnostics.filter((d) => d.category === 'error');
      expect(errors.map((d) => `${d.code} ${d.message}`)).toEqual([
        expect.stringContaining(
          `"${name}" is a value constructor, and a declared function of that name`,
        ),
      ]);
      expect(errors[0]!.message).toContain(
        `(Rule 9.5); ${taker} takes a function declared in this file`,
      );
      expect(editorDiagnostics(source)).toEqual([
        `typeshade ${errors[0]!.code}: ${errors[0]!.message}`,
      ]);
    },
  );

  it('hands over a local function or a parameter of the name, which the body declares', () => {
    const source = `"use typeshade";
function apply(u32: (a: f32) => f32, x: f32): f32 { return u32(x); }
export function g(x: f32): f32 {
  const vec3 = (a: f32): f32 => a * 2.;
  const xs = array<f32, 2>(x, 1.);
  return xs.map(vec3).reduce((p, q) => p + q) + apply(vec3, 5.) + apply((a: f32) => a + 1., 1.);
}
`;
    expect(errorsOf(compile(source))).toEqual([]);
    const c = compile(source);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(c.module).fns.g!(3), make.name).toBe(8 + 10 + 2);
    }
    expect(editorDiagnostics(source)).toEqual([]);
  });
});

describe('a fold follows the call', () => {
  it('hands the declaration to zip, where the name is a builtin function', () => {
    const source = `"use typeshade";
function atan2(a: f32, b: f32): f32 { return a * 10. + b; }
export function g(xs: array<f32, 2>, ys: array<f32, 2>): array<f32, 2> { return zip(xs, ys, atan2); }
`;
    const c = compile(source);
    expect(errorsOf(c)).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(c.module).fns.g!([1, 2], [3, 4]), make.name).toEqual([13, 24]);
    }
    expect(c.wgsl).toContain('atan2_(xs[0], ys[0])');
    expect(editorDiagnostics(source)).toEqual([]);
  });
});

describe('the declaration stands where TypeScript finds it', () => {
  const CASES: readonly (readonly [string, string, readonly unknown[], number])[] = [
    [
      'a member of a namespace, inside it and by its qualified name',
      `"use typeshade";
namespace A {
  export function abs(x: f32): f32 { return x + 1000.; }
  export function g(x: f32): f32 { return abs(x); }
}
export function f(x: f32): f32 { return A.g(x) + abs(x - 10.) + A.abs(1.); }
`,
      [3],
      1003 + 7 + 1001,
    ],
    [
      'a generic function, and the Math member of its name',
      `"use typeshade";
function max<T extends f32 | vec2>(a: T, b: T): T { return a; }
export function f(x: f32): f32 { return max(x, 9.) + max(vec2(x, 1.), vec2(0., 0.)).y + Math.max(x, 100.); }
`,
      [3],
      3 + 1 + 100,
    ],
    [
      'a function a fold is handed',
      `"use typeshade";
function max(a: f32, b: f32): f32 { return a * 10. + b; }
export function f(x: f32): f32 {
  const xs = array<f32, 2>(x, 2.);
  const ys = array<f32, 2>(1., 2.);
  return zip(xs, ys, max).reduce((p, q) => p + q);
}
`,
      [3],
      31 + 22,
    ],
    [
      'a function `map` is handed by its name',
      `"use typeshade";
function abs(a: f32): f32 { return a * 2.; }
export function f(x: f32): f32 { const xs = array<f32, 2>(x, 2.); return xs.map(abs).reduce((p, q) => p + q); }
`,
      [3],
      6 + 4,
    ],
    [
      'a local function of another block, which hides nothing outside it',
      `"use typeshade";
function sin(x: f32): f32 { return x + 7.; }
export function f(x: f32): f32 {
  let r = sin(x);
  if (x > 100.) { const cos = (a: f32): f32 => a; r = cos(x); }
  return r + cos(0.);
}
`,
      [3],
      10 + 1,
    ],
    [
      'a parameter that takes a function, beside a function of the module',
      `"use typeshade";
function sin(x: f32): f32 { return x + 7.; }
export function f(x: f32): f32 {
  const g = (sin: (a: f32) => f32) => sin(x);
  return g((a: f32) => a * 2.) + sin(x);
}
`,
      [3],
      6 + 10,
    ],
    [
      'a method of the name, which the call of a method never reaches',
      `"use typeshade";
class V { v: f32; min(o: f32): f32 { return this.v - o; } }
function min(a: f32, b: f32): f32 { return a + b; }
export function f(x: f32): f32 { const v: V = { v: x }; return v.min(1.) + min(x, 2.) + Math.min(x, 1.); }
`,
      [3],
      2 + 5 + 1,
    ],
  ];

  it.each(CASES)('%s', (_what, source, args, want) => {
    const c = compile(source);
    expect(errorsOf(c)).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      const f = make(c.module).fns.f as (...a: unknown[]) => unknown;
      expect(f(...args), make.name).toBe(want);
    }
    expect(editorDiagnostics(source)).toEqual([]);
  });
});

describe('every builtin function a file can call', () => {
  const NAMES = builtinCalleeNames().filter((n) => !isValueConstructor(n) && n !== 'mod');

  it('reads a scan that has something to scan', () => {
    expect(NAMES.length).toBeGreaterThan(100);
    for (const name of [
      'fract',
      'atan2',
      'min',
      'select',
      'random',
      'zip',
      'fill',
      'exp2',
      'dpdx',
    ]) {
      expect(NAMES, name).toContain(name);
    }
    for (const name of ['pow', 'sum', 'none', 'arrayLength', 'log10', 'cbrt', 'hypot']) {
      expect(NAMES, name).not.toContain(name);
    }
    expect(NAMES).not.toContain('f32');
    expect(NAMES).not.toContain('vec3');
    expect(
      compile(`"use typeshade";\nfunction mod(x: f32): f32 { return x; }\n`).diagnostics,
    ).toEqual([]);
  });

  const source = (name: string): string => `"use typeshade";
export function ${name}(x: f32): f32 { return x + 99.; }
export function g(): f32 { return ${name}(1.); }
interface Color {
  color: location<0, vec4>;
}
@fragment export function fs(p: builtin<"position">): Color {
  const v = ${name}(p.x);
  return { color: vec4(v, v, v, 1.) };
}
`;

  const wgslNames = JSON.parse(
    readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../../core/spec-conformance/fixtures/wgsl-names.json',
      ),
      'utf8',
    ),
  ) as { builtinFunctions: { names: string[] } };
  const WGSL_BUILTINS = new Set(wgslNames.builtinFunctions.names);

  it.each(NAMES)(
    '%s: the declaration wins in the front end, on the CPU and in both writers',
    (name) => {
      const c = compile(source(name));
      expect(errorsOf(c)).toEqual([]);
      for (const make of [compileModule, compileModuleJs]) {
        expect(make(c.module).fns.g!(), make.name).toBe(100);
      }
      const wgsl = c.wgsl ?? '';
      if (WGSL_BUILTINS.has(name)) {
        expect(wgsl).toContain(`fn ${name}_(x: f32) -> f32 {`);
        expect(wgsl).toContain(`return ${name}_(1.0);`);
      }
      for (const [, declared] of wgsl.matchAll(/^fn (\w+)\(/gm)) {
        expect(WGSL_BUILTINS.has(declared!), declared).toBe(false);
      }
      const fragment = c.glsl?.fragment ?? '';
      expect(fragment).toMatch(new RegExp(`float ${name}_?\\(float x\\) \\{`));
    },
  );

  it('is read the same way by the editor: one document that declares and calls every one', () => {
    const body = NAMES.map((n) => `export function ${n}(x: f32): f32 { return x + 99.; }`).join(
      '\n',
    );
    const calls = NAMES.map(
      (n, i) => `export function g${String(i)}(): f32 { return ${n}(1.); }`,
    ).join('\n');
    const one = `"use typeshade";\n${body}\n${calls}\n`;
    const lines = one.split('\n');
    const named = (text: string): string => {
      const line = /:(\d+)/.exec(text);
      return line === null ? text : `${text} — ${lines[Number(line[1]) - 1] ?? ''}`;
    };
    expect(errorsOf(compile(one))).toEqual([]);
    expect(editorDiagnostics(one).map(named)).toEqual([]);
  });
});

describe('an entry point named like something WGSL predeclares (Rule 3.2)', () => {
  const HIDING: readonly [name: string, source: string][] = [
    [
      'fract',
      `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function fract() { out[0] = random(out[1]); }
`,
    ],
    [
      'f32',
      `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function f32() { out[0] = out[1] + 1.; }
`,
    ],
    [
      'read',
      `"use typeshade";
declare const src: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function read() { out[0] = src[0]; }
`,
    ],
  ];
  it.each(HIDING)(
    'spells an entry named %s under a fresh name, which the module may use (Proposal 0070, D7)',
    (name, source) => {
      const c = compile(source);
      expect(errorsOf(c)).toEqual([]);
      expect(c.wgsl).toContain(`fn ${name}_() {`);
      expect(editorDiagnostics(source)).toEqual([]);
    },
  );

  it('spells an entry the module never uses under a fresh name (Proposal 0070, Q1)', () => {
    const source = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function step() { out[0] = out[1] + 1.; }
`;
    const c = compile(source);
    expect(errorsOf(c)).toEqual([]);
    expect(c.wgsl).toContain('fn step_() {');
    expect(editorDiagnostics(source)).toEqual([]);
  });

  it('leaves a helper of the name alone, which the writers rename', () => {
    const c = compile(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function fract(x: f32): f32 { return x; }
@compute([1]) export function main() { out[0] = fract(out[1]); }
`);
    expect(errorsOf(c)).toEqual([]);
    expect(c.wgsl).toContain('fn fract_(x: f32) -> f32 {');
  });
});

describe('a local or helper parameter named like a builtin its function calls (Proposal 0070, D-C10-1)', () => {
  const SOURCE = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function clampTo(max: f32, x: f32): f32 { return Math.max(max, x); }
function twice(sign: f32): f32 { return sign * 2.; }
@compute([1]) export function main() {
  const fract = random(out[1]);
  const sign = twice(out[2]);
  out[0] = clampTo(fract, out[2]) + sign;
}
`;

  it('respells the local and the parameter named like a builtin, whether its function calls it or not', () => {
    const c = compile(SOURCE);
    expect(errorsOf(c)).toEqual([]);
    expect(c.wgsl).toContain('fn clampTo(max_: f32, x: f32) -> f32 {');
    expect(c.wgsl).toContain('return max(max_, x);');
    expect(c.wgsl).toContain('let fract_ = fract(');
    expect(c.wgsl).toContain('fn twice(sign_: f32) -> f32 {');
    expect(c.wgsl).toContain('let sign_ = twice(');
  });

  it('runs the same on the CPU, which keeps the authored names', () => {
    const cm = compileModule(compile(SOURCE).module);
    const out = [0, 0.25, 3];
    cm.setBinding('out', out);
    cm.fns.main!();
    const fract = (Math.sin(0.25) * 43758.5453123) % 1;
    expect(out[0]).toBeCloseTo(Math.max(fract < 0 ? fract + 1 : fract, 3) + 6, 4);
  });

  it('is read the same way by the editor: no diagnostic', () => {
    expect(editorDiagnostics(SOURCE)).toEqual([]);
  });
});

describe('a declaration named like a stage-restricted builtin is no such builtin', () => {
  const COMPUTE = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function dpdx(x: f32): f32 { return x * 2.; }
@compute([1]) export function main() { out[0] = dpdx(out[1]); }
`;

  it('calls the declaration from a compute entry, in the compiler and in the editor', () => {
    const c = compile(COMPUTE);
    expect(errorsOf(c)).toEqual([]);
    expect(c.wgsl).toContain('out[0] = dpdx_(out[1]);');
    const cm = compileModule(c.module);
    const out = [0, 1.5];
    cm.setBinding('out', out);
    cm.fns.main!();
    expect(out[0]).toBe(3);
    expect(editorDiagnostics(COMPUTE)).toEqual([]);
  });
});
