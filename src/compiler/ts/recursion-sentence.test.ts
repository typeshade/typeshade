import { describe, expect, it } from 'bun:test';
import { RecursionRefusal } from '../../core/passes/recursion.js';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { recursionSentence } from './recursion-sentence.js';

const program = (body: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const says = (who: string, writes: string): string =>
  `${who} is in a call cycle that writes ${writes}. This is not supported yet (change 0163).`;

const CLASS_P = 'class P { constructor(public a: f32) {} }\n';

describe('the refusal of a call cycle that writes names what the author wrote (issue 2435, Rule 12.5)', () => {
  const FORMS: readonly (readonly [name: string, sentence: string, source: string])[] = [
    [
      'a local function and a variable it captures',
      says('"c"', '"acc", a variable of a function around it'),
      program(
        'let acc = 0.;\nfunction c(v: f32, n: i32): f32 { acc = acc + 1.; if (n <= 0) { return acc; } return c(v, n - 1); }\n' +
          'return c(x, 2);',
      ),
    ],
    [
      'a generic local function',
      says('"c"', '"acc", a variable of a function around it'),
      program(
        'let acc = 0.;\nfunction c<T>(v: T, n: i32): f32 { acc = acc + 1.; if (n <= 0) { return acc; } return c(v, n - 1); }\n' +
          'return c(x, 2);',
      ),
    ],
    [
      'a captured variable with the name of a parameter',
      says('"c"', '"acc", a variable of a function around it'),
      program(
        'let acc = 0.;\nfunction bump(): void { acc = acc + 1.; }\n' +
          'function c(acc: f32, n: i32): f32 { bump(); if (n <= 0) { return acc; } return c(acc, n - 1); }\n' +
          'return c(x, 2) + acc;',
      ),
    ],
    [
      'an arrow function written as an argument',
      says('The function written here', '"acc", a variable of a function around it'),
      program(
        'function c(n: i32): f32 {\nlet acc = 0.;\nif (n <= 0) { return 1.; }\nconst xs: array<f32, 2> = [1., 2.];\n' +
          'xs.forEach((v) => { acc = acc + v * c(n - 1); });\nreturn acc;\n}\nreturn c(2) * x;',
      ),
    ],
    [
      'a parameter that holds an object',
      says('"f"', '"p", its parameter'),
      program(
        'const p = new P(x);\nreturn f(p, 2);',
        `${CLASS_P}function f(p: P, n: i32): f32 { p.a = p.a + 1.; if (n <= 0) { return p.a; } return f(p, n - 1); }`,
      ),
    ],
    [
      'a parameter that the author names self_',
      says('"f"', '"self_", its parameter'),
      program(
        'const p = new P(x);\nreturn f(p, 2);',
        `${CLASS_P}function f(self_: P, n: i32): f32 { self_.a = self_.a + 1.; if (n <= 0) { return self_.a; } return f(self_, n - 1); }`,
      ),
    ],
    [
      'a function of the module that is handed a function that writes',
      says('"ap"', '"acc", a variable that a function handed to it uses'),
      program(
        'let acc = 0.;\nap((v) => { acc = acc + v; }, 2);\nreturn acc * x;',
        'function ap(f: (v: f32) => void, n: i32): void { f(1.); if (n > 0) { ap(f, n - 1); } }',
      ),
    ],
    [
      'a method of an object literal',
      says('"m"', '"this"'),
      program(
        'const o = { a: x, m(n: i32): f32 { this.a = this.a + 1.; if (n <= 0) { return this.a; } return this.m(n - 1); } };\nreturn o.m(2);',
      ),
    ],
    [
      'a function of a namespace',
      says('"N.f"', '"p", its parameter'),
      program(
        'const p = new P(x);\nreturn N.f(p, 2);',
        `${CLASS_P}namespace N { export function f(p: P, n: i32): f32 { p.a = p.a + 1.; if (n <= 0) { return p.a; } return f(p, n - 1); } }`,
      ),
    ],
    [
      'a method that writes its object',
      says('"P.f"', '"this"'),
      program(
        'const p = new P(x);\nreturn p.f(2);',
        'class P { constructor(public a: f32) {}\n' +
          'f(n: i32): f32 { this.a = this.a + 1.; if (n <= 0) { return this.a; } return this.f(n - 1); } }',
      ),
    ],
    [
      'an arrow function that writes the object of its method',
      says('"c"', '"this"'),
      program(
        'return new P(x).f(2);',
        'class P { constructor(public a: f32) {}\nf(m: i32): f32 {\n' +
          'const c = (n: i32): f32 => { this.a = this.a + 1.; if (n <= 0) { return this.a; } return c(n - 1); };\nreturn c(m);\n} }',
      ),
    ],
  ];
  for (const [name, sentence, source] of FORMS) {
    it(name, () => {
      bothRefuse(source, 'TS8031', sentence);
    });
  }

  it('takes the same cycle when it only reads the captured variable', () => {
    const { result } = bothTake(
      program(
        'let acc = 0.;\nacc = acc + x;\nfunction c(v: f32, n: i32): f32 { if (n <= 0) { return acc; } return c(v, n - 1); }\nreturn c(x, 2);',
      ),
      { allowedWarnings: [NO_LIBRARY_WARNING] },
    );
    expect(result.eval('h', [2.5])).toBe(2.5);
  });

  it('gives each other gap a sentence of its own', () => {
    const written = new Map([['h_c', { name: 'c', params: [] }]]);
    const sentence = (gap: RecursionRefusal['gap']): string =>
      recursionSentence(new RecursionRefusal('h_c', gap, 'why'), written).sentence;
    expect(sentence({ kind: 'entry' })).toBe(
      '"c" is in a call cycle, and it is an entry. This is not supported yet (change 0163).',
    );
    expect(sentence({ kind: 'type', type: 'array' })).toBe(
      '"c" is in a call cycle that keeps a value of type array on the stack. This is not supported yet (change 0163).',
    );
    expect(sentence({ kind: 'raw' })).toBe(
      '"c" is in a call cycle with a statement that carries target text. This is not supported yet (change 0163).',
    );
  });
});
