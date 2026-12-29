// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../testing/both-halves.js';
import { LEVELS } from '../testing/direct-form.js';
import { compileModuleJs } from './cpu-codegen.js';
import { emitGlslModule } from './backends/glsl.js';
import { compileModule } from './oracle.js';
import { optimizeAt } from './passes/opt/index.js';

const loop = (step: string): string =>
  `let s = 0.; for (let i = 0; i < 3; i++) { s += ${step} * f32(i); } return s;`;

interface Declaration {
  readonly text: string;
  readonly use: string;
  readonly value: number;
  readonly before?: string;
}

const DECLARED: Readonly<Record<string, Declaration>> = {
  'a constant of a namespace': {
    text: 'namespace A { export const K: f32 = 2.; }',
    use: 'A.K',
    value: 2,
  },
  'a function of a namespace': {
    text: `namespace A { export function K(y: f32): f32 { ${loop('y')} } }`,
    use: 'A.K(x)',
    value: 15,
  },
  'a class of a namespace': {
    text: `namespace A { export class K { v: f32 = 4.; m(): f32 { ${loop('this.v')} } } }`,
    use: 'new A.K().m()',
    value: 12,
  },
  'a static field': { text: 'class A { static K: f32 = 6.; }', use: 'A.K', value: 6 },
  'a static field that is written': {
    text: 'class A { static K: f32 = 6.; }',
    before: 'A.K = A.K + 1.;',
    use: 'A.K',
    value: 7,
  },
  'a static function': {
    text: `class A { static K(y: f32): f32 { ${loop('y')} } }`,
    use: 'A.K(x)',
    value: 15,
  },
  'a method': {
    text: `class A { v: f32 = 8.; K(): f32 { ${loop('this.v')} } }`,
    use: 'new A().K()',
    value: 24,
  },
  'a member of an enum': { text: 'enum A { K = 9 }', use: 'f32(A.K)', value: 9 },
  'a local function': {
    text: `function A(x: f32): f32 { function K(y: f32): f32 { ${loop('y')} } return K(x); }`,
    use: 'A(x)',
    value: 15,
  },
  'the constant A_K': { text: 'const A_K: f32 = 30.;', use: 'A_K', value: 30 },
  'the variable A_K': {
    text: 'let A_K: f32 = 30.;',
    before: 'A_K = A_K + 1.;',
    use: 'A_K',
    value: 31,
  },
  'the function A_K': {
    text: `function A_K(y: f32): f32 { ${loop('y + 1.')} }`,
    use: 'A_K(x)',
    value: 21 - 3,
  },
  'the class A_K': {
    text: `class A_K { v: f32 = 10.; m(): f32 { ${loop('this.v')} } }`,
    use: 'new A_K().m()',
    value: 30,
  },
};

const PAIRS: readonly (readonly [string, string])[] = [
  ['a constant of a namespace', 'the function A_K'],
  ['a constant of a namespace', 'the class A_K'],
  ['a function of a namespace', 'the constant A_K'],
  ['a function of a namespace', 'the variable A_K'],
  ['a function of a namespace', 'the class A_K'],
  ['a class of a namespace', 'the constant A_K'],
  ['a class of a namespace', 'the variable A_K'],
  ['a class of a namespace', 'the function A_K'],
  ['a static field', 'the function A_K'],
  ['a static field', 'the class A_K'],
  ['a static field that is written', 'the function A_K'],
  ['a static field that is written', 'the class A_K'],
  ['a static function', 'the constant A_K'],
  ['a static function', 'the variable A_K'],
  ['a static function', 'the class A_K'],
  ['a method', 'the constant A_K'],
  ['a method', 'the class A_K'],
  ['a member of an enum', 'the function A_K'],
  ['a member of an enum', 'the class A_K'],
  ['a local function', 'the constant A_K'],
  ['a local function', 'the class A_K'],
];

const WGSL_DECLARATION =
  /^(?:@\w+(?:\([^)]*\))?\s*)*(?:const|override|fn|struct|var(?:<[^>]*>)?)\s+([A-Za-z_]\w*)/gm;
const GLSL_DECLARATION =
  /^(?:const )?(?:struct |(?:void|float|int|uint|vec[234]|[A-Z]\w*) )([A-Za-z_]\w*)(?=\(| =|;| \{)/gm;

const declaredIn = (text: string, pattern: RegExp): string[] =>
  [...text.matchAll(pattern)].map((m) => m[1]!);

const fragment = (body: string): string =>
  `@fragment export function fs(uv: location<0, vec2>): vec4 { const x = uv.x; ${body} }`;

describe('two declarations of different kinds have two emitted names (issue #2577, Rule 3.2)', () => {
  for (const [one, other] of PAIRS) {
    for (const [first, second] of [
      [one, other],
      [other, one],
    ] as const) {
      it(`${first}, then ${second}`, () => {
        const [a, b] = [DECLARED[first]!, DECLARED[second]!];
        const { result } = bothTake(
          `"use typeshade"\n${a.text}\n${b.text}\n` +
            `${fragment(`${a.before ?? ''} ${b.before ?? ''} return vec4(${a.use} + ${b.use} * 100.);`)}\n`,
          { allowedWarnings: [NO_LIBRARY_WARNING] },
        );
        for (const [text, pattern] of [
          [result.wgsl!, WGSL_DECLARATION],
          [emitGlslModule(result.module, 'fragment'), GLSL_DECLARATION],
        ] as const) {
          const names = declaredIn(text, pattern);
          expect(names).toContain('A_K');
          expect(names).toEqual([...new Set(names)]);
        }
        for (const level of LEVELS) {
          const m = optimizeAt(result.module, level);
          for (const run of [compileModule, compileModuleJs]) {
            const out = run(m, { gpuStubs: true }).fns['fs']!([5, 0]) as number[];
            expect(out[0]).toBe(a.value + b.value * 100);
          }
        }
      });
    }
  }
});

describe('a name that the host reads keeps its spelling (issue #2577, Rule 3.2)', () => {
  it('for an entry point beside a constant of a namespace', () => {
    const { result } = bothTake(
      `"use typeshade"\nnamespace A { export const K: f32 = 2.; }\n` +
        `@fragment export function A_K(uv: location<0, vec2>): vec4 { return vec4(A.K * uv.x); }\n`,
    );
    const names = declaredIn(result.wgsl!, WGSL_DECLARATION);
    expect(names).toEqual([...new Set(names)]);
    expect(result.wgsl).toMatch(/@fragment\s+fn A_K\(/);
  });

  it('for an entry point beside a constant, where another name takes a fresh spelling', () => {
    for (const other of [
      `namespace B { export const K: f32 = 4.; }\nfunction B_K(y: f32): f32 { ${loop('y')} }`,
      `namespace B { export const K: f32 = 4.; }\nfunction fract(y: f32): f32 { ${loop('y')} }`,
    ]) {
      const called = other.includes('fract') ? 'fract' : 'B_K';
      const { result } = bothTake(
        `"use typeshade"\nnamespace A { export const K: f32 = 2.; }\n${other}\n` +
          `@fragment export function A_K(uv: location<0, vec2>): vec4 { return vec4(A.K * B.K * ${called}(uv.y)); }\n`,
      );
      for (const [text, pattern] of [
        [result.wgsl!, WGSL_DECLARATION],
        [emitGlslModule(result.module, 'fragment'), GLSL_DECLARATION],
      ] as const) {
        const names = declaredIn(text, pattern);
        expect(names).toEqual([...new Set(names)]);
      }
      expect(result.wgsl).toMatch(/@fragment\s+fn A_K\(/);
    }
  });

  it('for an entry point beside a class of a namespace and beside a static field', () => {
    for (const [declared, use, fresh] of [
      [
        'namespace A { export class K { v: f32 = 4.; } }',
        'const k = new A.K(); k.v += uv.x;',
        'A_a_K',
      ],
      ['class A { static K: f32 = 6.; }', 'A.K = A.K + uv.x;', 'A_K_'],
    ] as const) {
      const { result } = bothTake(
        `"use typeshade"\n${declared}\n` +
          `@fragment export function A_K(uv: location<0, vec2>): vec4 { ${use} return vec4(${use.includes('new') ? 'k.v' : 'A.K'}); }\n`,
      );
      const names = declaredIn(result.wgsl!, WGSL_DECLARATION);
      expect(names).toEqual([...new Set(names)]);
      expect(names).toContain(fresh);
      expect(result.wgsl).toMatch(/@fragment\s+fn A_K\(/);
    }
  });

  it('for an override beside a function of a namespace and beside a class', () => {
    for (const [declared, use] of [
      [`namespace A { export function K(y: f32): f32 { ${loop('y')} } }`, 'A.K(x)'],
      ['namespace A { export class K { v: f32 = 4.; } }', 'k.v'],
    ] as const) {
      const { result } = bothTake(
        `"use typeshade"\ndeclare const A_K: override<f32>;\n${declared}\n` +
          `${fragment(`${use === 'k.v' ? 'const k = new A.K(); k.v += x;' : ''} return vec4(A_K + ${use});`)}\n`,
        { allowedWarnings: [NO_LIBRARY_WARNING] },
      );
      const names = declaredIn(result.wgsl!, WGSL_DECLARATION);
      expect(names).toEqual([...new Set(names)]);
      expect(names).toContain('A_a_K');
      expect(result.wgsl).toMatch(/override A_K:/);
    }
  });

  it('for a binding whose struct has the name of a constant or of a function', () => {
    for (const member of [
      'export const K: f32 = 2.;',
      `export function K(y: f32): f32 { ${loop('y')} }`,
    ]) {
      const { result } = bothTake(
        `"use typeshade"\ninterface A_K { a: vec4; }\nnamespace A { ${member} }\n` +
          `declare const u: uniform<A_K>;\n` +
          `${fragment(`return u.a * ${member.includes('const') ? 'A.K' : 'A.K(x)'};`)}\n`,
      );
      const names = declaredIn(result.wgsl!, WGSL_DECLARATION);
      expect(names).toEqual([...new Set(names)]);
      expect(result.wgsl).toContain('var<uniform> u: ');
    }
  });
});

describe('a program with no shared name keeps its names (issue #2577)', () => {
  it('emits the flattened name of each member', () => {
    const { result } = bothTake(
      `"use typeshade"\nnamespace A { export const K: f32 = 2.; export function f(y: f32): f32 { ${loop('y')} } }\n` +
        `${fragment('return vec4(A.K + A.f(x));')}\n`,
    );
    expect(declaredIn(result.wgsl!, WGSL_DECLARATION)).toEqual(
      expect.arrayContaining(['A_K', 'A_f', 'fs']),
    );
  });
});
