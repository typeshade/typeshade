// Verifies: Rule 8.17, Rule 12.5
import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { compile } from '../compile.js';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

describe('each copy of a function has its own class for an object literal (issue #2555, Rule 8.17)', () => {
  const cases: readonly (readonly [form: string, value: number, body: string, before: string])[] = [
    [
      'instances of a generic function that read a captured let of the type parameter',
      6.5,
      'return g(1.5) + g(i32(5));',
      'function g<T extends number>(x: T): f32 {\n  let a = x;\n' +
        '  const o = { m(): f32 { return f32(a); } };\n  a = x;\n  return o.m();\n}\n',
    ],
    [
      'instances that write a captured let of the type parameter',
      9.5,
      'return g(1.5, 2.5) + g(i32(5), i32(7));',
      'function g<T extends number>(x: T, y: T): f32 {\n  let a = x;\n' +
        '  const o = { m(): void { a = y; } };\n  o.m();\n  return f32(a);\n}\n',
    ],
    [
      'instances with a literal in a literal',
      6.5,
      'return g(1.5) + g(i32(5));',
      'function g<T extends number>(x: T): f32 {\n  const o = { m(): f32 {\n' +
        '    const p = { n(): f32 { return f32(x); } };\n    return p.n();\n  } };\n' +
        '  return o.m();\n}\n',
    ],
    [
      'a static method that a subclass inherits',
      709,
      'return C.r() * 100. + D.r();',
      'class C {\n  static k: f32 = 7.;\n  static r(): f32 {\n    const h = (): f32 => this.k;\n' +
        '    const o = { m(): f32 { return h(); } };\n    return o.m();\n  }\n}\n' +
        'class D extends C { static k: f32 = 9.; }\n',
    ],
    [
      'a method that a subclass inherits, whose object the literal holds',
      32,
      'const d = new D();\nconst b = new B();\nreturn d.r() * 10. + b.r();',
      'class B {\n  x: f32 = 7.;\n  v(): f32 { return 1.; }\n  r(): f32 {\n' +
        '    const h = (): f32 => this.v();\n    const o = { m(): f32 { return h() + 1.; } };\n' +
        '    return o.m();\n  }\n}\n' +
        'class D extends B {\n  y: f32 = 3.;\n  v(): f32 { return 2.; }\n}\n',
    ],
    [
      'a method whose name holds the name of the subclass',
      107107,
      'return new C().r() * 1000. + new D().r();',
      'class C {\n  k: f32 = 7.;\n  r(): f32 {\n    const q = this.k;\n' +
        '    const o = { m(): f32 { return q; }, D_r_m(): f32 { return 100.; } };\n' +
        '    return o.m() + o.D_r_m();\n  }\n}\nclass D extends C { z: f32 = 9.; }\n',
    ],
    [
      'instances that convert what a method returns',
      6.5,
      'return g(1.5) + g(i32(5));',
      'function g<T extends number>(x: T): f32 {\n' +
        '  const o = { m(): f32 { return f32(x); } };\n  return o.m();\n}\n',
    ],
    [
      'instances that write which division an integer takes',
      2108.75,
      'return g(1.5) + g(i32(5)) * 100.;',
      'function g<T extends number>(x: T): f32 {\n  const n = 7;\n' +
        '  const o = { m(): f32 { return f32(x) * f32(n) / 2.; } };\n' +
        '  return o.m() + f32(n) / 2.;\n}\n',
    ],
    [
      'a generic function that hands its literal to itself as its contract',
      2,
      'return h({ m(): f32 { return 3.; } }, 2);',
      'interface M { m(): f32 }\nfunction h<T extends M>(x: T, n: i32): f32 {\n' +
        '  const o: M = { m(): f32 { return 2.; } };\n  if (n <= 0) { return x.m(); }\n' +
        '  return h(o, n - 1);\n}\n',
    ],
  ];
  for (const [form, value, body, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }

  it.each([
    [
      'two instances of a generic function',
      'return g(1.5) + g(i32(5));',
      'function g<T>(x: T): f32 {\n  const y = 1.5;\n  const o = { m(): i32 { return y; } };\n' +
        '  return f32(o.m());\n}\n',
    ],
    [
      'a method that an unused subclass inherits',
      'const c = new C();\nreturn c.r();',
      'class C {\n  x: f32 = 1.;\n  r(): f32 {\n    const y = this.x;\n' +
        '    const o = { m(): i32 { return y; } };\n    return f32(o.m());\n  }\n}\n' +
        'class D extends C { z: f32 = 2.; }\n',
    ],
  ] as const)('reports an error of the literal once: %s', (_, body, before) => {
    const source = fragmentProgram(body, before);
    const at = String(source.indexOf(' { m()'));
    bothRefuse(
      source,
      'TS8003',
      `Function "ObjectLiteral_${at}.m" return type mismatch: declared i32, got f32.`,
    );
  });

  it.each([
    [
      'itself',
      'h',
      'return h(1., 2);',
      'function h<T>(x: T, n: i32): f32 {\n  const o = { m(): f32 { return 2.; } };\n' +
        '  if (n <= 0) { return o.m(); }\n  return h(o, n - 1);\n}\n',
    ],
    [
      'another that calls it',
      'b',
      'return a({ m(): f32 { return 3.; } }, 2);',
      'interface M { m(): f32 }\nfunction b<T extends M>(x: T, n: i32): f32 { return a(x, n); }\n' +
        'function a<T extends M>(x: T, n: i32): f32 {\n' +
        '  const o = { m(): f32 { return x.m() * 2.; } };\n  if (n <= 0) { return o.m(); }\n' +
        '  return b(o, n - 1);\n}\n',
    ],
  ] as const)(
    'refuses a generic function that hands its literal to %s',
    (_, name, body, before) => {
      bothRefuse(
        fragmentProgram(body, before),
        'TS8031',
        `"${name}" calls itself, with a type that holds an object literal made anew for each call, ` +
          'so there is no last copy of it to compile. This is not supported yet (change 0163). ' +
          'Give the literal an interface as its written type: const o: M = { … }.',
      );
    },
  );

  it('names the literal of a second copy as that of the first in a diagnostic', () => {
    const source = fragmentProgram(
      'return g(1.5, true) + g(i32(5), false);',
      'interface S { m(): f32 }\nfunction g<T extends number>(x: T, b: bool): f32 {\n' +
        '  let o: S | undefined = undefined;\n  if (b) { o = { m(): f32 { return f32(x); } }; }\n' +
        '  return b ? 1. : 2.;\n}\n',
    );
    const at = String(source.indexOf(' { m(): f32 { return f32(x)'));
    bothRefuse(
      source,
      'TS8003',
      `Type mismatch: cannot assign ObjectLiteral_${at} to S | undefined. Types must match.`,
    );
  });

  it('gives the literal of a function with one copy its plain name', () => {
    const { result } = agreesWithTypeScript(
      'const a = 2.;\nconst o = { m(): f32 { return a; } };\nreturn o.m();',
    );
    expect(result.wgsl).toMatch(/struct ObjectLiteral_\d+ \{/);
  });

  it('names the literals of two copies the same in each run on one text', () => {
    const source = fragmentProgram(
      'return g(1.5) + g(i32(5));',
      'function g<T extends f32 | i32>(x: T): f32 {\n  let a = x;\n' +
        '  const o = { m(): f32 { return f32(a); } };\n  a = x;\n  return o.m();\n}\n',
    );
    const emitted = (): string | undefined => compile(source, { fileName: 'copies.shade.ts' }).wgsl;
    const first = emitted();
    expect(first?.match(/struct ObjectLiteral\w* \{/g)).toHaveLength(2);
    const service = createTypeshadeLanguageService();
    service.openDocument('copies.shade.ts', source);
    try {
      expect(service.getDiagnostics('copies.shade.ts')).toEqual([]);
      expect(emitted()).toBe(first);
      expect(emitted()).toBe(first);
    } finally {
      service.closeDocument('copies.shade.ts');
    }
  });
});
