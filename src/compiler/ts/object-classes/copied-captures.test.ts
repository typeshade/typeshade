// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const P = 'class P {\n  x: f32 = 1.;\n  inc(): void { this.x += 1.; }\n}\n';
const up = 'function up(p: P): void { p.x = 9.; }\n';
const o = 'const o = { m(): f32 { return p.x; } };\n';

describe('an object changed after an object literal captured it (issue #2554, Rule 8.17)', () => {
  const cases: readonly (readonly [form: string, value: number, body: string, before: string])[] = [
    ['by its own method', 2, `const p = new P();\n${o}p.inc();\nreturn o.m();`, P],
    ['by a function of the file', 9, `const p = new P();\n${o}up(p);\nreturn o.m();`, P + up],
    [
      'through another name',
      9,
      `const p = new P();\nconst q = p;\n${o}q.x = 9.;\nreturn o.m();`,
      P,
    ],
    [
      'by a method of an object it holds',
      2,
      'const q = new Q();\nconst o = { m(): f32 { return q.p.x; } };\nq.p.inc();\nreturn o.m();',
      `${P}class Q {\n  p: P = new P();\n}\n`,
    ],
    [
      'by a function handed to a call',
      2,
      `const p = new P();\n${o}ap(() => { p.inc(); });\nreturn o.m();`,
      `${P}function ap(g: () => void): void { g(); }\n`,
    ],
    ['as a let', 4, `let p = new P();\n${o}p.inc();\nreturn o.m() + p.x;`, P],
    [
      'in a loop that makes the literal',
      9,
      `const p = new P();\nlet s = 0.;\nfor (let i = 0; i < 3; i++) {\n  ${o}  p.inc();\n` +
        '  s += o.m();\n}\nreturn s;',
      P,
    ],
    [
      'behind a nested literal',
      2,
      'const p = new P();\nconst o = { m(): f32 {\n' +
        '  const q = { n(): f32 { return p.x; } };\n  return q.n();\n} };\np.inc();\nreturn o.m();',
      P,
    ],
    [
      'where the literal has a contract',
      2,
      'const p = new P();\nconst s: S = { m(): f32 { return p.x; } };\np.inc();\nreturn s.m();',
      `${P}interface S { m(): f32 }\n`,
    ],
    ['before the literal exists', 2, `const p = new P();\np.inc();\n${o}return o.m();`, P],
    [
      'before the literal exists, as a parameter',
      22,
      'const p = new P();\nreturn g(p) * 10. + p.x;',
      `${P}function g(p: P): f32 {\n  p.inc();\n  ${o}  return o.m();\n}\n`,
    ],
    [
      'and one that a function returns a literal over, where nothing writes its type',
      3,
      'const a: A = { v: 3. };\nreturn mk(a).m();',
      'interface A { v: f32 }\ninterface S { m(): f32 }\n' +
        'function mk(a: A): S { return { m(): f32 { return a.v; } }; }\n',
    ],
  ];
  for (const [form, value, body, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }
});

describe('a capture that a copy or a cell cannot follow is refused (issue #2554, Rules 8.17 and 12.5)', () => {
  const after = (name: string): string =>
    `"${name}" is read by a method of an object literal, and it is written after the literal ` +
    `exists. A method keeps the value "${name}" had when the literal was built, and a variable ` +
    'that changes later is not supported yet (change 0166, deviation D-1).';
  const outlives =
    '"p" is read by a method of an object literal, and it is the caller\'s object. The literal ' +
    'can be used after this call, where the caller can change "p", and the method keeps the ' +
    'value it had. That is not supported yet (change 0166, deviation D-1).';
  const run = 'const p = new P();\nreturn g(p) * 10. + p.x;';
  it.each([
    [
      "the caller's object is written by its method",
      after('p'),
      run,
      `${P}function g(p: P): f32 {\n  ${o}  p.inc();\n  return o.m();\n}\n`,
    ],
    [
      "a field of the caller's object is written",
      after('p'),
      run,
      `${P}function g(p: P): f32 {\n  ${o}  p.x = 5.;\n  return o.m();\n}\n`,
    ],
    [
      "the caller's object is written through a cell",
      after('p'),
      'const p = new P();\nconst d = { go(): void { p.x = 9.; } };\nreturn g(p, d);',
      `${P}function g(p: P, d: { go(): void }): f32 {\n  ${o}  d.go();\n  return o.m();\n}\n`,
    ],
    [
      'an array is filled',
      after('a'),
      'const a: array<f32, 2> = [1., 2.];\nconst o = { m(): f32 { return a[0]; } };\n' +
        'a.fill(9.);\nreturn o.m();',
      '',
    ],
    [
      'the literal is returned, and the caller writes the object',
      outlives,
      'const p = new P();\nconst o = mk(p);\np.x = 9.;\nreturn o.m();',
      `${P}function mk(p: P) { return { m(): f32 { return p.x; } }; }\n`,
    ],
  ] as const)('%s', (_, sentence, body, before) => {
    bothRefuse(fragmentProgram(body, before), 'TS8099', sentence);
  });
});
