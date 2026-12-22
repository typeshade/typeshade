// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

describe('a literal inside an object-literal method shares the cell of an enclosing let (issue #2438, Rule 8.17)', () => {
  const cases: readonly (readonly [string, string, number, string?])[] = [
    [
      'the inner method writes the let',
      'let a = 1.;\nconst o = { m(): f32 {\n' +
        '  const p = { n(): f32 { a = a + 1.; return a; } };\n  return p.n() + a;\n} };\n' +
        'return o.m() + a;',
      6,
    ],
    [
      'the let is a u32, as the index of its cell is',
      'let a: u32 = 5;\nconst o = { m(): u32 {\n' +
        '  const p = { n(): u32 { a = a + 1; return a; } };\n  return p.n() + a;\n} };\n' +
        'return f32(o.m() + a);',
      18,
    ],
    [
      'three literals deep',
      'let a = 1.;\nconst o = { m(): f32 {\n  const p = { n(): f32 {\n' +
        '    const q = { s(): void { a = a * 3.; } };\n    q.s();\n    a = a + 1.;\n    return a;\n' +
        '  } };\n  return p.n() + a;\n} };\nreturn o.m() + a;',
      12,
    ],
    [
      'the outer method writes after the inner literal exists',
      'let a = 1.;\nconst o = { m(): f32 {\n  const p = { n(): f32 { return a; } };\n' +
        '  a = 5.;\n  return p.n();\n} };\nreturn o.m() + a;',
      10,
    ],
    [
      'the enclosing function writes, and only the inner method reads',
      'let a = 1.;\nconst o = { m(): f32 { const p = { n(): f32 { return a; } }; return p.n(); } };\n' +
        'a = 7.;\nreturn o.m();',
      7,
    ],
    [
      'two inner literals write one let, and the outer method runs twice',
      'let a = 1.;\nconst o = { m(): f32 {\n  const p = { n(): void { a += 1.; } };\n' +
        '  const q = { n(): void { a *= 2.; } };\n  p.n();\n  q.n();\n  p.n();\n  return a;\n} };\n' +
        'return o.m() * 100. + o.m() * 10. + a;',
      643,
    ],
    [
      'the accessors of the inner literal read and write the let',
      'let a = 1.;\nconst o = { get m(): f32 {\n' +
        '  const p = { set n(v: f32) { a = v; }, get n(): f32 { return a; } };\n' +
        '  p.n = 4.;\n  return p.n + a;\n} };\nreturn o.m + a;',
      12,
    ],
    [
      'the inner method writes the let and a let of the outer method',
      'let a = 1.;\nconst o = { m(): f32 {\n  let b = 2.;\n' +
        '  const p = { n(): void { a += 1.; b += a; } };\n  p.n();\n  return b;\n} };\n' +
        'return o.m() * 10. + a;',
      42,
    ],
    [
      'the inner literal is made in a loop of the outer method',
      'let a = 0.;\nconst o = { m(): void {\n  for (let i = 0; i < 3; i++) {\n' +
        '    const p = { n(): void { a += 1.; } };\n    p.n();\n  }\n} };\no.m();\nreturn a;',
      3,
    ],
    [
      'the inner method writes a parameter',
      'return g(3.);',
      8,
      'function g(a: f32): f32 {\n  const o = { m(): f32 {\n' +
        '    const p = { n(): void { a += 1.; } };\n    p.n();\n    return a;\n  } };\n' +
        '  return o.m() + a;\n}\n',
    ],
    [
      'the inner method writes a field of a struct',
      'const a: P = { x: 1. };\nconst o = { m(): f32 {\n' +
        '  const p = { n(): void { a.x += 1.; } };\n  p.n();\n  return a.x;\n} };\n' +
        'return o.m() * 10. + a.x;',
      22,
      'interface P { x: f32 }\n',
    ],
    [
      'a function value held in the method writes a u32 let',
      'let a: u32 = 1;\nconst o = { m(c: bool): u32 {\n' +
        '  const g1 = (): u32 => { a = a + 1; return a; };\n  const g2 = (): u32 => a * 2;\n' +
        '  const g = c ? g1 : g2;\n  a = a + 10;\n  return g();\n} };\nreturn f32(o.m(true) + a);',
      24,
    ],
  ];
  for (const [form, body, value, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }

  it('hands the index of the cell to the inner literal and makes no second cell', () => {
    const { result } = agreesWithTypeScript(cases[0]![1]);
    for (const text of [result.wgsl ?? '', result.glsl?.fragment ?? '']) {
      expect(text.match(/= cell_new_f32\(/g)).toHaveLength(1);
      expect(text).toMatch(
        /p: ?ObjectLiteral_\d+ = ObjectLiteral_\d+\(a_cell\)|ObjectLiteral_\d+ p = ObjectLiteral_\d+\(a_cell\)/,
      );
    }
  });
});
