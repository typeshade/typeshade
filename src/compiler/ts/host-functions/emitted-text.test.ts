// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { emitGlslFragment } from '../../../core/backends/glsl.js';
import { emitModule } from '../../../core/backends/wgsl.js';
import { mangleModule } from '../../../core/passes/mangle.js';
import { reflect } from '../../../core/reflect.js';
import { obfuscate } from '../../../emit-prod.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { hostFace } from '../host-face.js';
import { packModule } from '../pack.js';

const SOURCE = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * 2., 0.) };
}
`;

const glslOf = (m: Parameters<typeof emitGlslFragment>[0]): string =>
  emitGlslFragment(m, 'vertex', { entryPoints: true }).source;

describe('the text of a module with a host function (D1, D2)', () => {
  const compiled = bothTake(SOURCE).result;

  it('holds the call and no definition, on each target', () => {
    for (const text of [compiled.wgsl!, compiled.glsl!.vertex]) {
      expect(text).toContain('hostProject((p * 2.0), 0.0)');
      expect(text.match(/hostProject/g)).toHaveLength(1);
    }
  });

  it('keeps the name under mangle and obfuscate', () => {
    const mangled = mangleModule(compiled.module).module;
    for (const text of [
      emitModule(mangled),
      glslOf(mangled),
      emitModule(compiled.module, { plugins: obfuscate() }),
      emitGlslFragment(compiled.module, 'vertex', {
        entryPoints: true,
        plugins: obfuscate(),
      }).source,
    ]) {
      expect(text).toContain('hostProject(');
    }
  });

  it('lists the function in reflect() and in requires', () => {
    expect(reflect(compiled.module).requires).toEqual([
      {
        kind: 'function',
        name: 'hostProject',
        wgsl: 'hostProject',
        glsl: 'hostProject',
        params: [
          { name: 'p', type: 'vec2<f32>' },
          { name: 'height', type: 'f32' },
        ],
        result: 'vec4<f32>',
      },
    ]);
    expect(emitGlslFragment(compiled.module).requires).toContain('hostProject');
  });

  it('spells a name a target predeclares with "_", and reaches the host', () => {
    const { result } = bothTake(`"use typeshade";
declare function sin(x: f32): f32;
declare function saturate(x: f32): f32;
@fragment
export function fs(x: location<0, f32>): location<0, vec4> { return vec4(sin(x) + saturate(x)); }
`);
    expect(result.wgsl).toContain('sin_(x)');
    expect(result.wgsl).toContain('saturate_(x)');
    expect(result.glsl!.fragment).toContain('sin_(x)');
    expect(result.glsl!.fragment).toContain('saturate(x)');
  });

  it('gives no GLSL, with a warning, for a name only GLSL cannot spell', () => {
    const { result, editor } = bothHalves(`"use typeshade";
declare function a__b(x: f32): f32;
@fragment
export function fs(x: location<0, f32>): location<0, vec4> { return vec4(a__b(x)); }
`);
    expect(editor).toEqual([]);
    expect(result.wgsl).toContain('a__b(x)');
    expect(result.glsl).toBeUndefined();
    expect(result.diagnostics.map((d) => [d.category, d.message])).toEqual([
      [
        'warning',
        'Backend emit failed: glsl: the host symbol "a__b" has a name this target cannot spell, also with "_" after it',
      ],
    ]);
  });
});

describe('each written call runs where it is written (Rule 7.9)', () => {
  it('keeps two equal calls, and an unused one', () => {
    const { result } = bothTake(`"use typeshade";
declare function h(x: f32): f32;
@fragment
export function fs(x: location<0, f32>): location<0, vec4> {
  const unused = h(x);
  return vec4(h(x) + h(x));
}
`);
    expect(result.wgsl!.match(/h\(x\)/g)).toHaveLength(3);
  });
});

describe('a module with no entry (D9)', () => {
  it('has no glsl.library, with one warning that names the symbol', () => {
    const { result, editor } = bothHalves(`"use typeshade";
export declare function f(x: f32): void;
export function g(a: f32) { f(a); }
`);
    expect(editor).toEqual([]);
    expect(result.glsl!.library).toBeUndefined();
    expect(result.diagnostics.map((d) => d.message)).toEqual([
      'Backend emit failed: the module needs host symbols (f) that glsl.library does not list, so it is not given; read requires of emitGlslFragment instead',
    ]);
  });

  it('keeps glsl.library where no function uses the declaration', () => {
    const { result } = bothTake(`"use typeshade";
export declare function f(x: f32): void;
export function g(a: f32): f32 { return a; }
`);
    expect(result.glsl!.library).toContain('float g(float a)');
  });
});

describe('what is not supported yet', () => {
  it('eval asks for an implementation before the first statement runs', () => {
    const { result } = bothTake(SOURCE);
    expect(() => result.eval('vs', [[0, 0]])).toThrow(
      'Cannot evaluate "vs": it uses "hostProject", which the host supplies. Pass an implementation: compile(source, { externs: { hostProject: (p, height) => … } }).',
    );
    const helpers = compile(`"use typeshade";
declare function h(x: f32): f32;
export function one(): f32 { return 1.; }
export function two(x: f32): f32 { let y = x; y += 1.; return h(y); }
export function three(x: f32): f32 { return two(x); }
`);
    expect(helpers.eval('one')).toBe(1);
    expect(() => helpers.eval('three', [1])).toThrow('it uses "h", which the host supplies');
  });

  it('a build for typeshade/runtime carries it and names it with its line', () => {
    const face = hostFace(SOURCE, { fileName: '/app/a.shade.ts' });
    expect(face.code).toBeDefined();
    expect(face.diagnostics.map((d) => [d.category, d.line, d.message])).toEqual([
      [
        'message',
        2,
        `The host's shader text supplies the function "hostProject", so typeshade/runtime does not load this module.`,
      ],
    ]);
    const { module } = compile(SOURCE);
    expect(packModule(module).requires).toEqual(reflect(module).requires);
  });

  it('a host view declares never what reaches it, and keeps the type of an entry', () => {
    const face = hostFace(
      `"use typeshade";
declare function h(x: f32): f32;
declare const o: storage<array<f32>>;
export function helper(x: f32): f32 { return h(x); }
export function deep(x: f32): f32 { return helper(x); }
export function plain(x: f32): f32 { return x; }
export function kern(xs: array<f32>) { for (let i = 0; i < xs.length; i++) { xs[i] = h(xs[i]); } }
export class C { v: f32 = 1.; go(): f32 { return h(this.v); } ok(): f32 { return this.v; } }
@compute([1]) export function c() { o[0] = h(1.); }
`,
      { fileName: '/app/a.shade.ts' },
    );
    expect(face.code).toContain('notCallable("helper"');
    expect(face.code).toContain('refuseHostCall("a.shade.ts", ["h"], bindings)');
    const why =
      "it reaches h, which the host's shader text supplies, and a host call of it is not supported yet";
    for (const name of ['helper', 'deep', 'kern']) {
      expect(face.view).toContain(
        `/** Not callable from host code: ${why}. */\nexport declare const ${name}: never;`,
      );
    }
    expect(face.view).toContain(`/** Not callable from host code: ${why}. */\n  go: never;`);
    expect(face.view).toContain('ok(): f32;');
    expect(face.view).toContain('export declare function plain(x: f32): f32;');
    expect(face.view).toContain('export declare function c(bindings: { readonly o: Float32Array }');
  });

  it('a host view says why an exported declaration is never', () => {
    const face = hostFace(
      `"use typeshade";
export declare function f(x: f32): f32;
export function g(a: f32): f32 { return a; }
`,
      { fileName: '/app/lib.shade.ts' },
    );
    expect(face.diagnostics).toEqual([]);
    expect(face.view).toContain(
      "/** Not callable from host code: the host's shader text supplies it, so there is no body for a host call to run. */\nexport declare const f: never;",
    );
  });
});

describe('the module that compile() returns carries each declaration', () => {
  const D = '"use typeshade";\ndeclare function h(x: f32): f32;\n';
  const LIB = `"use typeshade";
export declare function h(x: f32): f32;
export function via(x: f32): f32 { return h(x); }
`;
  const entry = (body: string, bindings = ''): string =>
    `${D}${bindings}@compute([1]) export function c(id: builtin<"global_invocation_id">) { ${body} }\n`;
  const OUT = 'declare const o: storage<array<f32>>;\n';
  const rows: readonly (readonly [string, string, Parameters<typeof compile>[1]])[] = [
    ['as it is', entry('o[0] = h(1.);', OUT), {}],
    ['with a recorded console', entry('console.log(h(1.));'), { console: 'gpu' }],
    [
      'in the atomic fallback',
      entry(
        'atomicStoreMax(a, vec2u(1, 2)); o[0] = h(1.);',
        `${OUT}declare const a: storage<atomic<vec2u>>;\n`,
      ),
      { atomicFallback: true },
    ],
    [
      'with resources declared',
      `${D}declare const t: texture_2d<f32>;
declare const s: sampler;
@fragment export function fs(p: location<0, vec2>): location<0, vec4> { return textureSample(t, s, p) * h(1.); }
`,
      { resources: { s: { magFilter: 'linear' } } },
    ],
    [
      'linked from two files',
      `"use typeshade";
import { via } from './lib.shade.ts';
export function g(): f32 { return via(1.); }
`,
      { readDocument: (f) => (f.endsWith('lib.shade.ts') ? LIB : undefined) },
    ],
  ];
  for (const [name, source, options] of rows) {
    it(name, () => {
      const { module, diagnostics } = compile(source, options);
      expect(diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(module.externs?.map((x) => x.name)).toEqual(['h']);
      expect(reflect(module).requires.map((r) => r.wgsl)).toEqual(['h']);
    });
  }
});
