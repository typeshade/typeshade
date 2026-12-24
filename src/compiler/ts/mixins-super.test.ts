import { describe, it } from 'bun:test';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const mixin = (name: string, body: string): string =>
  `function ${name}<T extends Ctor<A>>(Base: T) { return class extends Base { ${body} }; }`;

const program = (classes: readonly string[], value: string): string =>
  `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
${classes.join('\n')}
export function t(x: f32): f32 { ${value.includes('return') ? value : `return ${value};`} }`;

const A = 'class A { v(): f32 { return 1.; } }';
const TEN = mixin('M', 'v(): f32 { return 10.; }');
const ADDS = mixin('M', 'v(): f32 { return super.v() * 2. + 10.; }');
const OUTER = mixin('N', 'v(): f32 { return super.v() * 3. + 5.; }');
const over = (name: string, base: string, adds: string): string =>
  `class ${name} extends ${base} { v(): f32 { return super.v() + ${adds}; } }`;

describe('super names the next class outwards that has the member (#3239)', () => {
  it.each([
    ['a class over a mixin', [A, TEN, over('D', 'M(A)', '100.')], 'new D().v()', 110],
    ['a mixin that calls super', [A, ADDS, over('D', 'M(A)', '100.')], 'new D().v()', 112],
    [
      'an outer mixin over an inner one',
      [A, ADDS, OUTER, 'class D extends N(M(A)) {}'],
      'new D().v()',
      41,
    ],
    ['a class over two mixins', [A, ADDS, OUTER, over('D', 'N(M(A))', '100.')], 'new D().v()', 141],
    [
      'one mixin under two classes',
      [A, ADDS, over('C', 'M(A)', '1.'), over('D', 'M(A)', '100.')],
      'new C().v() * 1000. + new D().v()',
      13112,
    ],
    [
      'one mixin at two places of a chain',
      [A, ADDS, over('C', 'M(A)', '1.'), over('D', 'M(C)', '100.')],
      'new C().v() * 1000. + new D().v()',
      13136,
    ],
    [
      'a member that the class does not declare again',
      [A, TEN, 'class D extends M(A) { u(): f32 { return super.v() + 100.; } }'],
      'new D().u()',
      110,
    ],
  ] as const)('%s', (_, classes, value, want) => {
    takesAsTypeScript(program(classes, value), 't', [2], want);
  });
});
