import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const program = (body: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const Q = 'let q: f32 = 100.;\n';

type Form = readonly [name: string, want: number, body: string, top: string];

const KINDS = [
  ['generic', '<T>', 'T'],
  ['number', '', 'number'],
  ['plain', '', 'f32'],
] as const;

const FORMS: readonly Form[] = [
  ...KINDS.map(([kind, of, type]): Form => [
    `a module variable with the name that a captured parameter would get (${kind})`,
    107.5,
    'return g(x);',
    'let p_1: f32 = 100.;\nfunction g(p: f32): f32 {\n' +
      `const a = ${of}(v: ${type}): f32 => p;\n` +
      `const b = ${of}(v: ${type}, p: f32): f32 => a(v) + p + p_1;\nreturn b(1., 5.);\n}`,
  ]),
  ...KINDS.map(([kind, of, type]): Form => [
    `a parameter that is written, with the name of a captured one (${kind})`,
    31,
    'return g(x);',
    `function g(p: f32): f32 {\nconst a = ${of}(v: ${type}): f32 => p;\n` +
      `const b = ${of}(v: ${type}, p: f32): f32 => { p = p + 1.; return a(v) * 10. + p; };\nreturn b(1., 5.);\n}`,
  ]),
  [
    'a function handed to a local that reads a module variable of the name it captures',
    108,
    'const ap = (g: (v: f32) => f32): f32 => g(1.) + q;\n{ const q = 7.; return ap((v) => v + q); }',
    Q,
  ],
  [
    'the same through a function of the module',
    108,
    'const q = 7.;\nreturn ap((v) => v + q);',
    `${Q}function ap(g: (v: f32) => f32): f32 { return g(1.) + q; }`,
  ],
  [
    'the same through a method',
    109,
    'const q = 7.;\nreturn new C(1.).ap((v) => v + q);',
    `${Q}class C { constructor(public a: f32) {} ap(g: (v: f32) => f32): f32 { return g(1.) + q + this.a; } }`,
  ],
  [
    'the same through a local function inside the one that is handed it',
    107,
    'const ap = (g: (v: f32) => f32): f32 => { const in1 = <T>(v: T): f32 => g(q); return in1(1.); };\n' +
      '{ const q = 7.; return ap((v) => v + q); }',
    Q,
  ],
];

describe('a captured variable takes no name that the function reads for another one (Rule 8.17)', () => {
  for (const [name, want, body, top] of FORMS) {
    it(name, () => {
      takesAsTypeScript(program(body, top), 'h', [2.5], want);
    });
  }

  it('keeps a binding with the name that a captured variable would get', () => {
    const { result } = bothTake(
      '"use typeshade";\ndeclare const i_1: storage<f32[], "read_write">;\n' +
        '@compute([4]) export function main(gid: builtin<"global_invocation_id">): void {\nconst i = gid.x;\n' +
        'const at = <T>(v: T): u32 => i;\nconst st = <T>(v: T, i: u32): void => { i_1[i + at(v)] = 1.; };\nst(1., u32(5));\n}\n',
    );
    expect(result.wgsl).toMatch(/i_1\[[^\]]+\] = 1\.0;/);
    expect(result.wgsl).not.toMatch(/i_1: u32/);
  });
});
