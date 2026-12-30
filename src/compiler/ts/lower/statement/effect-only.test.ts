import { describe, expect, it } from 'bun:test';
import { agreesWithJavaScript, textureEntry } from '../../../../testing/texture-programs.js';
import { agreesWithTypeScript } from '../../../../testing/typescript-value.js';

const FUNCTIONS =
  'let g: f32 = 0.;\n' +
  'function add(x: f32): void { g += x; }\n' +
  'function take(x: f32): void { g -= x; }\n' +
  'function next(): f32 { g += 1.; return g; }\n';

describe('an arrow whose body is a conditional that gives nothing', () => {
  it.each([
    ['with a written result', ': void', 'c ? add(1.) : take(2.)'],
    ['with no written result', '', 'c ? add(1.) : take(2.)'],
    ['with undefined in an arm', ': void', 'c ? add(1.) : undefined'],
    ['with undefined in an arm and no written result', '', 'c ? add(1.) : undefined'],
    ['with undefined in the first arm', ': void', 'c ? undefined : take(2.)'],
    ['with a conditional in an arm', ': void', 'c ? add(1.) : g > 3. ? take(3.) : take(2.)'],
    ['with a condition that writes', ': void', 'next() > 5. && c ? add(g) : take(g)'],
  ])('runs one arm, %s', (_form, result, body) => {
    const { result: compiled } = agreesWithTypeScript(
      `const f = (c: bool)${result} => ${body}; g = 5.; f(true); const a = g; f(false); ` +
        `return a * 100. + g;`,
      FUNCTIONS,
    );
    expect(compiled.wgsl).not.toContain('void');
  });
});

describe('an arrow whose body gives nothing and logs', () => {
  it.each([
    ['a log', '(c: bool) => console.log(c ? 1. : 2.)'],
    ['a log with a written result', '(c: bool): void => console.log(c ? 1. : 2.)'],
    ['a log in each arm', '(c: bool) => c ? console.log(1.) : console.log(2.)'],
    ['a log in one arm and a write in the other', '(c: bool) => c ? add(1.) : console.log(g)'],
    ['a log in an arm and undefined in the other', '(c: bool) => c ? undefined : console.log(g)'],
    [
      'a log in the arms of a conditional in an arm',
      '(c: bool) => c ? (g > 5. ? console.log(1.) : console.log(2.)) : console.log(3.)',
    ],
  ])('keeps %s', (_form, arrow) => {
    agreesWithJavaScript(
      textureEntry(`const f = ${arrow}; g = 5.; f(true); g = 7.; f(false); f(true);`, FUNCTIONS),
    );
  });
});
