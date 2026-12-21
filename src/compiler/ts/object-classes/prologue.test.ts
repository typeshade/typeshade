// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'vitest';
import { NO_LIBRARY_WARNING, bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return exports['f']!();
}

const program = (body: string): string =>
  '"use typeshade"\n' +
  'function g(): f32 { return 1.; }\n' +
  'function k(): f32 { return 9.; }\n' +
  `export function f(): f32 {\n${body}\n}\n`;

function agrees(body: string): number {
  const source = program(body);
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const want = typescriptValue(source);
  expect(halves.result.eval('f', [])).toBe(want);
  return want;
}

describe('a method of an object literal calls its own local function (issue #2416, Rule 8.17)', () => {
  const cases: readonly (readonly [string, string, number])[] = [
    [
      'a const arrow of the method',
      'const o = { m(): f32 { const g = (): f32 => 2.; return g(); } };\nreturn o.m();',
      2,
    ],
    [
      'a function declaration of the method',
      'const o = { m(): f32 { function g(): f32 { return 2.; } return g(); } };\nreturn o.m();',
      2,
    ],
    [
      'a local function of a getter',
      'const o = { get m(): f32 { const g = (): f32 => 2.; return g(); } };\nreturn o.m;',
      2,
    ],
    [
      'a local function that reads a parameter of the method',
      'const o = { m(x: f32): f32 { const g = (): f32 => x; return g(); } };\nreturn o.m(6.);',
      6,
    ],
    [
      'a local function that calls a module function',
      'const o = { m(): f32 { const g = (): f32 => k(); return g(); } };\nreturn o.m();',
      9,
    ],
    [
      'the method local over a local of the enclosing function',
      'const g = (): f32 => 3.;\n' +
        'const o = { m(): f32 { const g = (): f32 => 2.; return g(); } };\nreturn o.m() + g();',
      5,
    ],
    [
      'the module function from a sibling method',
      'const o = {\n  m(): f32 { const g = (): f32 => 2.; return g(); },\n' +
        '  n(): f32 { return g(); },\n};\nreturn o.m() * 10. + o.n();',
      21,
    ],
    [
      'a same-name local in each sibling method',
      'const o = {\n  m(): f32 { const g = (): f32 => 2.; return g(); },\n' +
        '  n(): f32 { const g = (): f32 => 5.; return g(); },\n};\nreturn o.m() * 10. + o.n();',
      25,
    ],
    [
      'a local of the enclosing function from a method without its own',
      'const g = (): f32 => 3.;\nconst o = { m(): f32 { return g(); } };\nreturn o.m();',
      3,
    ],
    [
      'a local of a block of the method, and the enclosing local after the block',
      'const g = (): f32 => 3.;\nconst o = { m(): f32 {\n  let a = 0.;\n' +
        '  { const g = (): f32 => 2.; a = g(); }\n  return a * 10. + g();\n} };\nreturn o.m();',
      23,
    ],
    [
      'the enclosing local before a block of the method that shadows it',
      'const g = (): f32 => 3.;\nconst o = { m(): f32 {\n  const b = g();\n' +
        '  { const g = (): f32 => 2.; return b * 10. + g(); }\n} };\nreturn o.m();',
      32,
    ],
    [
      'a function declaration of a block of the method, and the module function after it',
      'const o = { m(): f32 {\n  let a = 0.;\n' +
        '  { function g(): f32 { return 2.; } a = g(); }\n  return a * 10. + g();\n} };\n' +
        'return o.m();',
      21,
    ],
    [
      'the local of the method from a nested object literal',
      'const o = { m(): f32 {\n  const g = (): f32 => 2.;\n' +
        '  const p = { n(): f32 { return g(); } };\n  return p.n();\n} };\nreturn o.m();',
      2,
    ],
    [
      'the local of a nested method over the local of the outer method',
      'const o = { m(): f32 {\n  const g = (): f32 => 2.;\n' +
        '  const p = { n(): f32 { const g = (): f32 => 4.; return g(); } };\n' +
        '  return p.n() + g();\n} };\nreturn o.m();',
      6,
    ],
  ];
  for (const [form, body, value] of cases) {
    it(`calls ${form}`, () => {
      expect(agrees(body)).toBe(value);
    });
  }

  it('emits the call of the issue to the local function of the method', () => {
    const halves = bothTake(
      '"use typeshade"\nfunction g(): f32 { return 1.; }\nfunction f(): f32 {\n' +
        '  const o = { m(): f32 { const g = (): f32 => 2.; return g(); } };\n  return o.m();\n}\n' +
        '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
        '  return vec4(f(), 0., 0., 1.);\n}\n',
    );
    expect(halves.result.eval('f', [])).toBe(2);
    expect(halves.result.wgsl).toContain('return vec4<f32>(2.0, 0.0, 0.0, 1.0);');
    expect(halves.result.glsl?.fragment).toContain('vec4(2.0, 0.0, 0.0, 1.0)');
  });
});
