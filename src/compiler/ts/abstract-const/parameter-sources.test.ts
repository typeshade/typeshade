import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (top: string, body: string): string => `"use typeshade";
${top}

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	${body}
	return vec4(f32(acc), 0., 0., 1.);
}
`;

const WRAPS = (name: string, edit: string): string =>
  `"${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "${edit}" for the ${edit.includes('i32(') ? 'i32' : 'u32'} value.`;

describe('issue 2384: an untyped parameter carries the origin of its arguments (Rule 5.1)', () => {
  it.each([
    ['a function declaration', 'function id(x) { return x; }', 'id'],
    ['a const arrow function', 'const id = (x) => x;', 'id'],
    ['a parameter copied to a local', 'function id(x) { const y = x; return y; }', 'id'],
    ['a parameter typed by its own type parameter', 'function id<T>(x: T) { return x; }', 'id'],
  ])('refuses %s in both halves', (_name, top, callee) => {
    bothRefuse(
      program(top, `const acc = ${callee}(3000000000 | 0);`),
      'TS8003',
      WRAPS('acc', `const acc = u32(${callee}(3000000000 | 0))`),
    );
  });

  it('refuses a method parameter typed by its class type parameter in both halves', () => {
    bothRefuse(
      program(
        'class K<T> { id(x: T) { return x; } }',
        'const k = new K<u32>(); const acc = k.id(3000000000 | 0);',
      ),
      'TS8003',
      WRAPS('acc', 'const acc = u32(k.id(3000000000 | 0))'),
    );
  });

  it('refuses a use inside the callee in both halves', () => {
    bothRefuse(
      program('function k(x) { return f32(x); }', 'const acc = k(3000000000 | 0);'),
      'TS8003',
      WRAPS('x', 'i32(x)'),
    );
  });

  it('refuses a write of the constant into an untyped parameter in both halves', () => {
    bothRefuse(
      program('function w(x) { x = 3000000000 | 0; return x; }', 'const acc = w(u32(1));'),
      'TS8003',
      WRAPS('acc', 'const acc = i32(w(u32(1)))'),
    );
  });

  it('reads the local arrow that shadows a function of the same name in both halves', () => {
    bothRefuse(
      program('function f(x) { return 0.; }', 'const f = (x) => x; const acc = f(3000000000 | 0);'),
      'TS8003',
      WRAPS('acc', 'const acc = u32(f(3000000000 | 0))'),
    );
  });

  it('reads a local arrow that shadows a function from a nested block in both halves', () => {
    bothRefuse(
      program(
        'function f(x) { return 0.; }',
        'let acc = u32(0); if (p.x > 0.) { const f = (x) => x; acc = f(3000000000 | 0); }',
      ),
      'TS8003',
      '"f(3000000000 | 0)" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for "acc" does not say which value it means. Write "u32(f(3000000000 | 0))" for the u32 value.',
    );
  });

  it.each([
    ['a const arrow', 'const g = (x) => f32(x);'],
    ['a function expression', 'const g = function (x) { return f32(x); };'],
  ])('reads %s called from a function written above it in both halves', (_name, g) => {
    bothRefuse(
      program(`function h(): f32 { return g(3000000000 | 0); }\n${g}`, 'let acc = h();'),
      'TS8003',
      WRAPS('x', 'i32(x)'),
    );
  });

  it('refuses an untyped method parameter in both halves', () => {
    bothRefuse(
      program(
        'class C { m(x) { return x; } }',
        'const c = new C(); const acc = c.m(3000000000 | 0);',
      ),
      'TS8003',
      WRAPS('acc', 'const acc = u32(c.m(3000000000 | 0))'),
    );
  });

  it('refuses an untyped setter parameter in both halves', () => {
    bothRefuse(
      program(
        'class C { v: u32 = u32(0); get s() { return this.v; } set s(d) { this.v = u32(f32(d)); } }',
        'const c = new C(); c.s = 3000000000 | 0; const acc = c.v;',
      ),
      'TS8003',
      WRAPS('d', 'i32(d)'),
    );
  });

  it('takes an untyped method parameter that the constant does not reach in both halves', () => {
    bothTake(
      program(
        'class C { m(x): f32 { return f32(x); } }',
        'let q: u32 = u32(3000000000 | 0); const c = new C(); let acc = c.m(2) + f32(q);',
      ),
    );
  });

  it.each([
    ['a typed argument', 'function id(x) { return x; }', 'const acc = id(u32(5));'],
    [
      'a typed argument and a typed operand',
      'function h(x) { return x | u32(1); }',
      'const acc = h(u32(3));',
    ],
    [
      'two calls with typed arguments',
      'function id(x) { return x; }',
      'const a0 = id(u32(5)); const acc = id(u32(6)) + a0;',
    ],
    ['a typed parameter', 'function h(x: u32) { return x | u32(1); }', 'const acc = h(u32(3));'],
  ])('takes %s in both halves', (_name, top, body) => {
    expect(bothTake(program(top, body)).hover('acc')).toContain('u32');
  });

  it('takes a callback parameter that a written function type declares, in both halves', () => {
    bothTake(
      program(
        'class W { n(step: (i: i32) => void) { for (let i = 0; i < 4; i++) { step(i); } } }',
        'let q: u32 = u32(3000000000 | 0); const w = new W(); let acc = f32(q); w.n((i) => { acc = acc + f32(i % 2); });',
      ),
    );
  });

  it('refuses a callback whose method name a namespace function shares, in both halves', () => {
    const h = bothHalves(
      program(
        'class W { go(v: i32, step: (i: i32) => f32): f32 { return step(v); } }\nnamespace N { export function go<T>(v: T, step: (i: T) => f32): f32 { return step(v); } }',
        'let acc = N.go(3000000000 | 0, (i) => f32(i)) + new W().go(1, (j) => f32(j));',
      ),
    );
    expect(h.compiler[0]).toContain('TypeScript value of "i" agree');
    expect(h.editor).toEqual(h.compiler);
  });

  it('refuses a callback parameter of a generic function type in both halves', () => {
    bothRefuse(
      program(
        'function each<T>(v: T, step: (x: T) => void) { step(v); }',
        'let acc = 0.; each(3000000000 | 0, (x) => { acc = f32(x); });',
      ),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "x" agree, so the "f32()" does not say which value it means. Write "i32(x)" for the i32 value.',
    );
  });

  it('takes an exported function whose untyped parameter the host passes, in both halves', () => {
    bothTake('"use typeshade";\nexport function k(x) { return x * 2.; }\n');
  });
});
