// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;
const g = (body: string): string => `export function g(x: f32): f32 { ${body} }`;

describe('type arguments on a call of a function that declares none (change 0206)', () => {
  it.each([
    ['a function', 'q', `function q(x: f32): f32 { return x; }\n${g('return q<f32>(x);')}`],
    [
      'a function expression inside itself',
      'q',
      `const q = function q(y: f32): f32 { return y > 9. ? y : q<f32>(y + 1.); };\n${g('return q(x);')}`,
    ],
    [
      'a function named like a cast',
      'f32',
      `function f32(x: f32): f32 { return x; }\n${g('return f32<f32>(x);')}`,
    ],
    [
      'a function named like a vector',
      'vec3',
      `function vec3(x: f32): f32 { return x; }\n${g('return vec3<f32>(x);')}`,
    ],
    ['a const arrow', 'q', `const q = (x: f32): f32 => x;\n${g('return q<f32>(x);')}`],
    ['a local function', 'q', g('const q = (a: f32): f32 => a; return q<f32>(x);')],
    [
      'a parameter',
      'q',
      `function ap(q: (a: f32) => f32, x: f32): f32 { return q<f32>(x); }\n${g('return ap((a) => a, x);')}`,
    ],
    [
      'a namespace member',
      'N.q',
      `namespace N { export function q(x: f32): f32 { return x; } }\n${g('return N.q<f32>(x);')}`,
    ],
    [
      'an overload',
      'q',
      `function q(x: f32): f32;\nfunction q(x: f32, y: f32): f32;\nfunction q(x: f32, y: f32 = 0.): f32 { return x + y; }\n${g('return q<f32>(x);')}`,
    ],
    [
      'a call written for its effect',
      'q',
      `function q(x: f32): void { const y = x; }\n${g('q<f32>(x); return x;')}`,
    ],
    [
      'a call with too many arguments as well',
      'q',
      `function q(x: f32): f32 { return x; }\n${g('return q<f32>(x, x);')}`,
    ],
  ])('refuses %s', (_name, shown, body) => {
    bothRefuse(program(body), 'TS8019', `"${shown}" takes 0 type argument(s), got 1.`);
  });

  it('names an imported function as the file writes it', () => {
    bothRefuse(
      program(
        `import { f32 } from "./lib.shade";\nimport { h } from "./third.shade";\n${g('return f32<f32>(x) + h(1);')}`,
      ),
      'TS8019',
      '"f32" takes 0 type argument(s), got 1.',
      {
        fileName: '/app/main.shade.ts',
        compile: {
          readDocument: (file) =>
            ({
              '/app/lib.shade.ts': program('export function f32(x: f32): f32 { return x; }'),
              '/app/third.shade.ts': program('export function h(i: i32): f32 { return f32(i); }'),
            })[file],
        },
      },
    );
  });

  it.each([
    ['a generic function', `function q<T>(x: T): T { return x; }\n${g('return q<f32>(x);')}`],
    [
      'a generic function named like a vector',
      `function vec3<T>(x: T): T { return x; }\n${g('return vec3<f32>(x);')}`,
    ],
    [
      'a method of a generic class',
      `class Box<T> { constructor(public v: T) {} get(): T { return this.v; } }\n${g('return new Box<f32>(x).get();')}`,
    ],
    [
      'a const that holds a generic arrow',
      `const q = <T,>(y: T): T => y;\n${g('return q<f32>(x);')}`,
    ],
    ['a local generic arrow', g('const q = <T,>(y: T): T => y; return q<f32>(x);')],
    [
      'a function with one generic overload',
      `function q<T>(x: T): T;\nfunction q(x: f32): f32 { return x; }\n${g('return q<f32>(x);')}`,
    ],
    ['a constructor', g('return vec3<f32>(x).x + array<f32, 1>(x)[0];')],
  ])('takes %s', (_name, body) => {
    expect(bothTake(program(body)).result.eval('g', [3])).toBe(body.includes('array<') ? 6 : 3);
  });
});
