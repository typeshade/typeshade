// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

type Case = readonly [form: string, body: string, value: number, before?: string];

const check = (cases: readonly Case[]): void => {
  for (const [form, body, value, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }
};

const reads = 'let a = 1.;\nconst h = (): f32 => a * 10.;\n';
const writes = 'let a = 1.;\nconst h = (): void => { a = a + 1.; };\n';

describe('an object literal captures a declaration, whatever has its name (issue #2439, Rule 8.17)', () => {
  check([
    [
      'a parameter of the method shadows what the called local function reads',
      `${reads}const o = { m(a: f32): f32 { return a + h(); } };\nreturn o.m(2.);`,
      12,
    ],
    [
      'a parameter shadows what the called local function writes',
      `${writes}const o = { m(a: f32): f32 { h(); return a; } };\nreturn o.m(5.) * 10. + a;`,
      52,
    ],
    [
      'the parameter of a setter shadows it',
      `${reads}let r = 0.;\nconst o = { set m(a: f32) { r = a + h(); } };\no.m = 2.;\nreturn r;`,
      12,
    ],
    [
      'a let of the method shadows it',
      `${reads}const o = { m(): f32 { let a = 2.; return a + h(); } };\nreturn o.m();`,
      12,
    ],
    [
      'a let of a sibling method has the name a method captures',
      'let a = 1.;\nconst o = { m(): f32 { return a; }, k(): f32 { let a = 5.; return a; } };\n' +
        'return o.m() + o.k();',
      6,
    ],
    [
      'a local function of the method calls it',
      `${reads}const o = { m(a: f32): f32 { const k = (): f32 => h() + a; return k(); } };\n` +
        'return o.m(2.);',
      12,
    ],
    [
      'the literal reads one declaration and its called local function another',
      `${reads}let r = 0.;\n{\n  let a = 2.;\n  const o = { m(): f32 { return a + h(); } };\n` +
        '  r = o.m();\n}\nreturn r;',
      12,
    ],
    [
      'both declarations are written',
      'let a = 1.;\nconst h = (): f32 => { a = a + 1.; return a; };\nlet r = 0.;\n{\n' +
        '  let a = 20.;\n  const o = { m(): f32 { a = a + 1.; return a + h(); } };\n' +
        '  r = o.m() + a;\n}\nreturn r + a;',
      46,
    ],
    [
      'the name at the literal is another declaration than the one captured',
      'const a = 1.;\nconst h = (): f32 => a * 10.;\nlet r = 0.;\n{\n  const a = 2.;\n' +
        '  const o = { m(): f32 { return h(); } };\n  r = o.m() + a;\n}\nreturn r;',
      12,
    ],
    [
      'the methods of a nested literal have the same parameter',
      `${reads}const o = { m(a: f32): f32 {\n` +
        '  const p = { q(a: f32): f32 { return a + h(); } };\n  return p.q(3.) + a;\n} };\n' +
        'return o.m(2.);',
      15,
    ],
    [
      'a nested literal reads the parameter and writes the shadowed let',
      `${writes}const o = { m(a: f32): f32 {\n` +
        '  const p = { q(): f32 { h(); return a; } };\n  return p.q() + a;\n} };\n' +
        'return o.m(20.) + a;',
      42,
    ],
    [
      'an own field of the literal has the name of the field of a capture',
      'const a = 1.;\nconst o = { captured_a: 5., m(): f32 { return a + this.captured_a; } };\n' +
        'return o.m();',
      6,
    ],
  ]);
});

describe('a local function captures a declaration, whatever has its name (issue #2439, Rule 8.17)', () => {
  check([
    [
      'its own let shadows what the function it calls reads',
      `${reads}const k = (): f32 => { let a = 2.; return a + h(); };\nreturn k();`,
      12,
    ],
    [
      'its own let shadows what the function it calls writes',
      `${writes}const k = (): f32 => { let a = 5.; h(); a = a + 1.; return a; };\n` +
        'return k() * 10. + a;',
      62,
    ],
    [
      'an arrow function handed to a call',
      `${reads}return ap((): f32 => { let a = 2.; return a + h(); });`,
      12,
      'function ap(g: () => f32): f32 { return g(); }\n',
    ],
    [
      'a generic local function',
      `${reads}const k = <T>(x: T): f32 => { let a = 2.; return a + h(); };\nreturn k(1.);`,
      12,
    ],
  ]);
});

describe('a variable declared after the literal that captures it is refused (issue #2439, Rule 12.5)', () => {
  const later =
    '"a" is read by a method of an object literal, and it is declared after the literal. A ' +
    'method keeps the value "a" had when the literal was built, and a variable that is declared ' +
    'later is not supported yet (change 0166, deviation D-1). Declare "a" above the literal.';
  it.each([
    ['alone', 'const o = { m(): f32 { return a; } };\nconst a = 1.;\nreturn o.m();'],
    [
      'under an outer variable of its name',
      'const a = 5.;\nlet r = 0.;\n{\n  const o = { m(): f32 { return a; } };\n' +
        '  const a = 1.;\n  r = o.m();\n}\nreturn r + a;',
    ],
    [
      'through a local function',
      'const h = (): f32 => a;\nconst o = { m(): f32 { return h(); } };\nlet a = 1.;\na = 2.;\n' +
        'return o.m();',
    ],
  ] as const)('%s', (_, body) => {
    bothRefuse(fragmentProgram(body), 'TS8099', later);
  });
});
