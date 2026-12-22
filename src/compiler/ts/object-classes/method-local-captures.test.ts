// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return exports['f']!();
}

const program = (body: string, before = ''): string =>
  '"use typeshade"\n' +
  before +
  `export function f(): f32 {\n${body}\n}\n` +
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
  '  return vec4(f(), 0., 0., 1.);\n}\n';

function agrees(body: string, before = ''): ReturnType<typeof bothTake> {
  const source = program(body, before);
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  expect(halves.result.eval('f', [])).toBe(typescriptValue(source));
  return halves;
}

describe('a local function of an object-literal method reaches the enclosing function (issue #2425, Rule 8.17)', () => {
  const cases: readonly (readonly [string, string, number, string?])[] = [
    [
      'calls a local function of the enclosing function',
      'const h = (): f32 => 5.;\n' +
        'const o = { m(): f32 { const k = (): f32 => h() + 1.; return k(); } };\nreturn o.m();',
      6,
    ],
    [
      'calls a local function of the enclosing function that reads a let',
      'let b = 2.;\nconst h = (): f32 => b * 3.;\n' +
        'const o = { m(): f32 { const k = (): f32 => h() + 1.; return k(); } };\nreturn o.m();',
      7,
    ],
    [
      'calls a local function of the enclosing function that writes a let',
      'let b = 2.;\nconst h = (): void => { b = b + 1.; };\n' +
        'const o = { m(): f32 { const k = (): f32 => { h(); return b; }; return k(); } };\n' +
        'return o.m() + b;',
      6,
    ],
    [
      'reads a let of the enclosing function',
      'let a = 1.;\nconst o = { m(): f32 { const k = (): f32 => a; return k(); } };\nreturn o.m();',
      1,
    ],
    [
      'reads a const of the enclosing function',
      'const c = 4.;\nconst o = { m(): f32 { const k = (): f32 => c; return k(); } };\nreturn o.m();',
      4,
    ],
    [
      'writes a let of the enclosing function',
      'let a = 1.;\n' +
        'const o = { m(): f32 { const k = (): f32 => { a = a + 2.; return a; }; return k(); } };\n' +
        'return o.m() + a;',
      6,
    ],
    [
      'writes a let of the enclosing function twice, as a function declaration',
      'let a = 1.;\n' +
        'const o = { m(): f32 { function k(): void { a = a * 2.; } k(); k(); return a; } };\n' +
        'return o.m() + a;',
      8,
    ],
    [
      'recurses and reads a let of the enclosing function',
      'let a = 1.;\nconst o = { m(): f32 {\n' +
        '  function k(n: i32): f32 { if (n <= 0) { return a; } return 1. + k(n - 1); }\n' +
        '  return k(2);\n} };\nreturn o.m();',
      3,
    ],
    [
      'is handed to a function that takes a function',
      'let a = 3.;\nconst o = { m(): f32 { const k = (): f32 => a; return ap(k); } };\nreturn o.m();',
      6,
      'function ap(g: () => f32): f32 { return g() * 2.; }\n',
    ],
    [
      'is a local of a method of a nested object literal',
      'let a = 1.;\nconst o = { m(): f32 {\n' +
        '  const p = { n(): f32 { const k = (): f32 => a + 1.; return k(); } };\n' +
        '  return p.n();\n} };\nreturn o.m();',
      2,
    ],
    [
      'has a local function of its own that writes a let of the enclosing function',
      'let a = 1.;\nconst o = { m(): f32 {\n' +
        '  const k = (): f32 => { const j = (): f32 => { a = a + 10.; return a; }; return j(); };\n' +
        '  return k();\n} };\nreturn o.m() + a;',
      22,
    ],
    [
      'calls a local function of a generic enclosing function that reads a let',
      'return g(2., 1.) + g(5, 3.);',
      8,
      'function g<T>(x: T, y: f32): f32 {\n  let a = y;\n  const h = (): f32 => a;\n' +
        '  const o = { m(): f32 { const k = (): f32 => h() * 2.; return k(); } };\n' +
        '  return o.m();\n}\n',
    ],
    [
      'calls a local function of a generic enclosing function that writes a let',
      'return g(2., 1.);',
      4,
      'function g<T>(x: T, y: f32): f32 {\n  let a = y;\n  const h = (): void => { a = a + 1.; };\n' +
        '  const o = { m(): f32 { const k = (): f32 => { h(); return a; }; return k(); } };\n' +
        '  return o.m() + a;\n}\n',
    ],
    [
      'has a local function of its own',
      'const o = { m(): f32 {\n  const k = (): f32 => { const j = (): f32 => 4.; return j(); };\n' +
        '  return k();\n} };\nreturn o.m();',
      4,
    ],
  ];
  for (const [form, body, value, before] of cases) {
    it(`the local function ${form}`, () => {
      expect(typescriptValue(program(body, before))).toBe(value);
      agrees(body, before);
    });
  }

  it('emits the write of the issue through the cell of the captured let', () => {
    const halves = agrees(
      'let a = 1.;\n' +
        'const o = { m(): f32 { const k = (): f32 => { a = a + 2.; return a; }; return k(); } };\n' +
        'return o.m() + a;',
    );
    const wgsl = halves.result.wgsl ?? '';
    expect(wgsl).toMatch(/fn ObjectLiteral_\d+_m_k\(a: ptr<private, f32>\) -> f32 \{/);
    expect(wgsl).toContain('(*a) = ((*a) + 2.0);');
    expect(wgsl).toMatch(/return ObjectLiteral_\d+_m_k\(&cells_f32\[a_cell\]\);/);
    const glsl = halves.result.glsl?.fragment ?? '';
    expect(glsl).toMatch(/cells_f32\[at0\] = \(cells_f32\[at0\] \+ 2\.0\);/);
  });

  it('emits the call of the issue to the local function of the method', () => {
    const halves = agrees(
      'const o = { m(): f32 { function k(): f32 { return 1.; } return k(); } };\nreturn o.m();',
    );
    expect(halves.result.wgsl).toContain('return vec4<f32>(1.0, 0.0, 0.0, 1.0);');
    expect(halves.result.glsl?.fragment).toContain('vec4(1.0, 0.0, 0.0, 1.0)');
  });
});
