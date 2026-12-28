// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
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

describe('an accessor of an object literal reaches the enclosing function (issue #2440, Rule 8.17)', () => {
  const cases: readonly (readonly [string, string, number, string?])[] = [
    [
      'a setter whose local function writes a let',
      'let a = 0.;\n' +
        'const o = { set m(v: f32) { const k = (): void => { a = v * 2.; }; k(); } };\n' +
        'o.m = 4.;\nreturn a;',
      8,
    ],
    [
      'a setter that writes a let',
      'let a = 0.;\nconst o = { set m(v: f32) { a = v * 2.; } };\no.m = 4.;\nreturn a;',
      8,
    ],
    [
      'a getter that reads a let',
      'let a = 5.;\nconst o = { get m(): f32 { return a; } };\nreturn o.m;',
      5,
    ],
    [
      'a getter whose local function reads a let',
      'let a = 5.;\nconst o = { get m(): f32 { const k = (): f32 => a; return k(); } };\nreturn o.m;',
      5,
    ],
    [
      'a getter that reads a const',
      'const c = 3.;\nconst o = { get m(): f32 { return c * 2.; } };\nreturn o.m;',
      6,
    ],
    [
      'a getter that reads a parameter',
      'return g(7.);',
      7,
      'function g(p: f32): f32 {\n  const o = { get m(): f32 { return p; } };\n  return o.m;\n}\n',
    ],
    [
      'a getter that reads a let written after the literal exists',
      'let a = 1.;\nconst o = { get m(): f32 { return a; } };\na = 9.;\nreturn o.m;',
      9,
    ],
    [
      'a getter that calls a local function of the enclosing function',
      'let b = 2.;\nconst h = (): f32 => b * 3.;\nconst o = { get m(): f32 { return h() + 1.; } };\n' +
        'return o.m;',
      7,
    ],
    [
      'a setter that calls a local function of the enclosing function that writes a let',
      'let a = 1.;\nconst h = (v: f32): void => { a = a + v; };\n' +
        'const o = { set m(v: f32) { h(v); } };\no.m = 4.;\nreturn a;',
      5,
    ],
    [
      'a getter and a setter of a compound assignment over a let',
      'let a = 2.;\nconst o = { get m(): f32 { return a; }, set m(v: f32) { a = v; } };\n' +
        'o.m += 3.;\nreturn a + o.m;',
      10,
    ],
  ];
  for (const [form, body, value, before] of cases) {
    it(form, () => {
      expect(typescriptValue(program(body, before))).toBe(value);
      agrees(body, before);
    });
  }

  it('emits the write of the setter of the issue through the cell of the captured let', () => {
    const halves = agrees(
      'let a = 0.;\n' +
        'const o = { set m(v: f32) { const k = (): void => { a = v * 2.; }; k(); } };\n' +
        'o.m = 4.;\nreturn a;',
    );
    const wgsl = halves.result.wgsl ?? '';
    expect(wgsl).toContain('captured_a: u32,');
    expect(wgsl).toMatch(/ObjectLiteral_\d+_set_m_k\(&cells_f32\[a_cell\], v\);/);
    expect(wgsl).toMatch(
      /fn ObjectLiteral_\d+_set_m_k\(a: ptr<private, f32>, v: f32\) \{\n {2}\(\*a\) = \(v \* 2\.0\);/,
    );
    expect(wgsl).toMatch(/var a_cell: u32 = cell_new_f32\(0\.0\);/);
    expect(wgsl).toMatch(/ObjectLiteral_\d+_set_m\(&o, 4\.0\);/);
    expect(wgsl).toContain('return cells_f32[a_cell];');
    const glsl = halves.result.glsl?.fragment ?? '';
    expect(glsl).toContain('uint a_cell = cell_new_f32(0.0);');
    expect(glsl).toContain('return cells_f32[a_cell];');
  });
});

describe('a literal with many captures (issue #2554)', () => {
  it('puts each captured let that is written later in its cell in one pass', () => {
    const names = Array.from({ length: 20 }, (_, i) => `a${String(i)}`);
    const { result } = agrees(
      `${names.map((n) => `let ${n} = 0.;`).join('\n')}\n` +
        `const o = { m(): f32 { return ${names.join(' + ')}; } };\n` +
        `${names.map((n) => `${n} = 1.;`).join('\n')}\nreturn o.m();`,
    );
    expect(result.eval('f', [])).toBe(20);
  });
});
