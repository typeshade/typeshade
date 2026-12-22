// Verifies: Rule 8.17, Rule 8.18
import { describe, expect, it } from 'bun:test';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const Q = 'class Q {\n  x: f32 = 50.;\n  k(g: () => f32): f32 { return g() + this.x; }\n}\n';
const inMethod = (body: string, rest = ''): string =>
  `class C {\n  x: f32 = 7.;\n${rest}  r(): f32 {\n${body}\n  }\n}\n`;
const k = '  k(g: () => f32): f32 { return g() + this.x; }\n';
const run = 'const c = new C();\nreturn c.r();';

describe('a method takes a function that reads the this of its caller (Rules 8.17 and 8.18)', () => {
  const cases: readonly (readonly [form: string, value: number, before: string, body?: string])[] =
    [
      ['of the same object', 21, inMethod('    return this.k(() => this.x * 2.);', k)],
      [
        'of another object of the class',
        72,
        inMethod('    const b = new C();\n    b.x = 65.;\n    return b.k(() => this.x);', k),
      ],
      [
        'of another class',
        57,
        Q + inMethod('    const q = new Q();\n    return q.k(() => this.x);'),
      ],
      [
        'as a local function',
        57,
        Q +
          inMethod('    const q = new Q();\n    const h = (): f32 => this.x;\n    return q.k(h);'),
      ],
      [
        'which writes it',
        10,
        inMethod(
          '    this.each((v: f32) => { this.x += v; });\n    return this.x;',
          '  each(g: (v: f32) => void): void { g(1.); g(2.); }\n',
        ),
      ],
      [
        'in a constructor',
        7,
        'class Q {\n  x: f32;\n  constructor(g: () => f32) { this.x = g(); }\n}\n' +
          inMethod('    const q = new Q(() => this.x);\n    return q.x;'),
      ],
      [
        'which a local function of the method reads beside its own',
        507,
        'class Q {\n  x: f32 = 50.;\n  k(g: () => f32): f32 {\n' +
          '    const own = (): f32 => this.x * 10.;\n    return g() + own();\n  }\n}\n' +
          inMethod('    const q = new Q();\n    return q.k(() => this.x);'),
      ],
      [
        'and hands it on to a method that writes the object',
        107,
        inMethod(
          '    return this.k(() => this.x);',
          '  k2(g: () => f32): f32 { this.x += 100.; return g(); }\n' +
            '  k(g: () => f32): f32 { return this.k2(g); }\n',
        ),
      ],
      [
        'and calls itself on the same object',
        9,
        inMethod(
          '    return this.k(2, () => this.x);',
          '  k(n: i32, g: () => f32): f32 {\n    if (n <= 0) { return g(); }\n' +
            '    return this.k(n - 1, g) + 1.;\n  }\n',
        ),
      ],
      [
        'and a local function that writes the object calls it',
        214,
        inMethod(
          '    return this.k(() => this.x);',
          '  k(g: () => f32): f32 {\n' +
            '    const z = (): f32 => { this.x += 100.; return g(); };\n' +
            '    return z() + this.x;\n  }\n',
        ),
      ],
      [
        'and a local function of two inferred result types calls it',
        9,
        inMethod(
          '    return this.k(() => this.x);',
          '  k(g: () => f32): f32 {\n    const z = () => g() > 3. ? 1 : 2;\n' +
            '    const a: f32 = z();\n    const b: i32 = z();\n    return a + f32(b) + this.x;\n  }\n',
        ),
      ],
      [
        'and hands it to a function of the file beside a write',
        42,
        'function ap(h: () => void): void { h(); h(); }\n' +
          inMethod(
            '    return this.k(() => { this.x += 1.; });',
            '  k(g: () => void): f32 {\n    ap(g);\n    ap(() => { g(); this.x *= 2.; });\n' +
              '    return this.x;\n  }\n',
          ),
      ],
      [
        'and hands it on to another object, which calls itself',
        9,
        'class Q {\n  x: f32 = 50.;\n  k(n: i32, g: () => f32): f32 {\n' +
          '    if (n <= 0) { return g(); }\n    return this.k(n - 1, g) + 1.;\n  }\n}\n' +
          inMethod('    const q = new Q();\n    return q.k(2, () => this.x);'),
      ],
      [
        'as a method of an object literal',
        57,
        inMethod(
          '    const q = { x: 50., k(g: () => f32): f32 { return g() + this.x; } };\n' +
            '    return q.k(() => this.x);',
        ),
      ],
      [
        'from a method of an object literal',
        57,
        Q,
        'const q = new Q();\nconst o = { x: 7., r(): f32 { return q.k(() => this.x); } };\n' +
          'return o.r();',
      ],
    ];
  for (const [form, value, before, body = run] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }
});
