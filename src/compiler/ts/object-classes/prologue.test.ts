// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../testing/both-halves.js';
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

describe('a method of an object literal writes a const of the enclosing function (issue #2436, Rule 8.17)', () => {
  const refused: readonly (readonly [string, string])[] = [
    ['an assignment', 'const o = { m(): f32 { a = a + 2.; return a; } };\nreturn o.m();'],
    ['a compound assignment', 'const o = { m(): f32 { a += 2.; return a; } };\nreturn o.m();'],
    ['a postfix ++', 'const o = { m(): f32 { a++; return a; } };\nreturn o.m();'],
    ['a prefix --', 'const o = { m(): f32 { --a; return a; } };\nreturn o.m();'],
    [
      'an assignment in a local function of the method',
      'const o = { m(): f32 { const k = (): f32 => { a = a + 2.; return a; }; return k(); } };\n' +
        'return o.m();',
    ],
    [
      'an assignment in a method of a nested literal',
      'const o = { m(): f32 { const p = { n(): f32 { a = a + 2.; return a; } }; return p.n(); } };\n' +
        'return o.m();',
    ],
    [
      'a destructuring assignment',
      'let b = 2.;\nconst o = { m(): f32 { [a, b] = [b, a]; return a; } };\nreturn o.m();',
    ],
    [
      'a compound assignment in the update of a for loop',
      'const o = { m(): f32 { for (let i = 0; i < 2; a += 1.) { i++; } return a; } };\n' +
        'return o.m();',
    ],
    [
      'an assignment in a method that calls a sibling method',
      'const o = { r(): f32 { return a; }, m(): f32 { a = 4.; return this.r(); } };\n' +
        'return o.m();',
    ],
  ];
  for (const [form, body] of refused) {
    it(`refuses ${form} in both halves`, () => {
      bothRefuse(
        program(`const a = 1.;\n${body}`),
        'TS8005',
        'Cannot assign to "a" — it is declared with const.',
      );
    });
  }

  const taken: readonly (readonly [string, string, number])[] = [
    [
      'a write to a component of the const',
      'const a = vec2(1., 2.);\nconst o = { m(): f32 { a.x = 5.; return a.x; } };\nreturn o.m() + a.x;',
      10,
    ],
    [
      'a compound write and ++ to components of the const',
      'const a = vec2(1., 2.);\nconst o = { m(): f32 { a.x += 5.; a.y++; return a.x + a.y; } };\n' +
        'return o.m() + a.x;',
      15,
    ],
    [
      'a write to a component in a local function of the method',
      'const a = vec2(1., 2.);\n' +
        'const o = { m(): f32 { const k = (): f32 => { a.x = 5.; return a.x; }; return k(); } };\n' +
        'return o.m() + a.x;',
      10,
    ],
    [
      'a write to a let',
      'let a = 1.;\nconst o = { m(): f32 { a = a + 2.; return a; } };\nreturn o.m() + a;',
      6,
    ],
  ];
  for (const [form, body, value] of taken) {
    it(`takes ${form}, as TypeScript does`, () => {
      const halves = bothTake(program(body), {
        allowedWarnings: [NO_LIBRARY_WARNING],
      });
      expect(halves.result.eval('f', [])).toBe(value);
    });
  }

  const withClass = (body: string): string =>
    program(body).replace(
      '"use typeshade"\n',
      '"use typeshade"\nclass P { x: f32 = 0.; bump(): void { this.x += 1.; } }\n' +
        'function setX(p: P): void { p.x = 7.; }\n',
    );

  const wholeAfterComponent: readonly (readonly [string, string])[] = [
    [
      'a vector',
      'const a = vec2(1., 2.);\na.x = 3.;\n' +
        'const o = { m(): f32 { a = vec2(7., 7.); return a.x; } };\nreturn o.m() + a.x;',
    ],
    [
      'an object',
      'const a = new P();\na.x = 1.;\n' +
        'const o = { m(): f32 { a = new P(); return a.x; } };\nreturn o.m() + a.x;',
    ],
  ];
  for (const [form, body] of wholeAfterComponent) {
    it(`refuses a whole write to a const ${form} that the enclosing body wrote a component of`, () => {
      bothRefuse(withClass(body), 'TS8005', 'Cannot assign to "a" — it is declared with const.');
    });
  }

  it('refuses a component write to a const whose initializer did not build its value (Rule 6.10)', () => {
    bothRefuse(
      program(
        'let b = vec2(1., 2.);\nconst a = b;\n' +
          'const o = { m(): f32 { a.x = 5.; return a.x; } };\nreturn o.m() + a.x + b.x;',
      ),
      'TS8005',
      '"a" is a const, and a write to a component of it changes it. Declare it with let to write it.',
    );
  });

  const objectCalls: readonly (readonly [string, string, number])[] = [
    [
      'a method that changes the const object',
      'const a = new P();\nconst o = { m(): f32 { a.bump(); a.x += 1.; return a.x; } };\n' +
        'return o.m() + a.x;',
      4,
    ],
    [
      'a function that writes its object parameter',
      'const a = new P();\nconst o = { m(): f32 { setX(a); a.x += 1.; return a.x; } };\n' +
        'return o.m() + a.x;',
      16,
    ],
  ];
  for (const [form, body, value] of objectCalls) {
    it(`takes a call of ${form}, as TypeScript does`, () => {
      const halves = bothTake(withClass(body), { allowedWarnings: [NO_LIBRARY_WARNING] });
      expect(halves.result.eval('f', [])).toBe(value);
    });
  }
});
