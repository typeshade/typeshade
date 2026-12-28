// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { CallExpression, Node } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { callsConstructor, constructorCallee, hidesConstructor } from './constructor-callee.js';

function callIn(text: string): CallExpression {
  let last: CallExpression | undefined;
  const visit = (n: Node): void => {
    if (isCallExpression(n)) last = n;
    n.forEachChild(visit);
  };
  visit(parseSourceFile('constructor-callee.ts', text));
  return last!;
}

const call = 'function g() { return f32(2.); }';

describe('the constructor that a call in the source names', () => {
  it.each([
    ['no declaration', call],
    ['a type of the name', `type f32 = number;\n${call}`],
    ['a local of another function', `function h() { const f32 = (x) => x; }\n${call}`],
    ['a namespace that declares it for itself', `namespace N { function f32(x) {} }\n${call}`],
    ['a constant that holds no function', `const f32 = 3.;\n${call}`],
    ['a class, which `new` builds', `class f32 {}\n${call}`],
  ])('%s: the constructor', (_name, text) => {
    expect(constructorCallee(callIn(text))).toBe('f32');
    expect(callsConstructor(callIn(text), /^f32$/)).toBe(true);
    expect(callsConstructor(callIn(text), /^i32$/)).toBe(false);
  });

  it.each([
    ['a function of the file', `function f32(x) {}\n${call}`],
    ['a function after the call', `${call}\nfunction f32(x) {}`],
    ['an arrow function in a const after the call', `${call}\nconst f32 = (x) => x;`],
    ['a const that holds a function by its name', `function q(x) {}\nconst f32 = q;\n${call}`],
    ['a function of the namespace around', `namespace N { function f32(x) {} ${call} }`],
    ['a local function', 'function g() { const f32 = (x) => x; return f32(2.); }'],
    ['a parameter', 'function g(f32: (x: number) => number) { return f32(2.); }'],
  ])('%s: the declaration', (_name, text) => {
    expect(constructorCallee(callIn(text))).toBeUndefined();
    expect(callsConstructor(callIn(text), /^f32$/)).toBe(false);
    expect(hidesConstructor('f32', callIn(text))).toBe(true);
  });

  it('is asked at the place an edit of another tree stands for', () => {
    const edit = callIn('(f32(x));');
    expect(constructorCallee(edit)).toBe('f32');
    expect(constructorCallee(edit, callIn(`function f32(x) {}\n${call}`))).toBeUndefined();
  });

  it('knows each constructor, and no other builtin', () => {
    const named = (name: string) => constructorCallee(callIn(`${name}(2.);`));
    for (const name of [
      'bool',
      'f64',
      'array',
      'vec2',
      'vec3f',
      'vec4b',
      'vec2f64',
      'mat2',
      'mat3x2f',
    ])
      expect(named(name)).toBe(name);
    for (const name of ['fract', 'vec5', 'mat5', 'f33', 'select'])
      expect(named(name)).toBeUndefined();
  });
});
