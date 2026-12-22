import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../core/passes/opt/optimize.js';
import { bothTake } from '../../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (classes: string, call: string): string => `"use typeshade"
${classes}
export function t(): f32 { return ${call}; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const typeScriptValue = (source: string): number => {
  const script = source
    .split('\n')
    .filter((line) => !line.startsWith('@fragment') && !line.startsWith('"use'))
    .join('\n')
    .replace('export ', '');
  const js = ts.transpileModule(script.replace(/array<[^>]*>/g, 'array'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, array = (...xs) => xs;\n';
  return new Function(`${helpers}${js}\nreturn t();`)() as number;
};

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as () => number
    )(),
  );
};

const THREE = `class B { v: f32 = 1.; q(): f32 { return 1.; } k(): f32 { return this.q(); } }
class C extends B { c: f32 = 5.; q(): f32 { return this.c + 2.; } }
class D extends C { w: f32 = 3.; q(): f32 { return this.c * 10. + this.w; } }
function f(b: B): f32 { return b.k(); }`;
const G = 'function g(c: C): f32 { return c.k(); }';

describe('a value keeps its class between two base types that both hold a tag (Rule 8.9)', () => {
  it.each([
    ['a method picked by the tag of the base', G, 'f(new C()) + g(new D()) * 1000.', 53007],
    [
      'a value typed as the middle class, passed as the base',
      'function h(c: C): f32 { return f(c); }',
      'h(new D()) + h(new C()) * 1000.',
      7053,
    ],
    [
      'a method called on such a value directly',
      'function p(b: B): f32 { return b.q(); }\nfunction h(c: C): f32 { return p(c); }',
      'h(new D()) + h(new C()) * 1000.',
      7053,
    ],
    [
      'an element of an array of the middle class',
      'function z(): f32 { const cs: array<C, 2> = [new C(), new D()]; let s = 0.; for (const c of cs) { s = s * 100. + f(c); } return s; }',
      'z()',
      753,
    ],
    [
      'a value that instanceof narrows to the middle class',
      `${G}\nfunction n(b: B): f32 { if (b instanceof C) { return g(b); } return 0.; }`,
      'n(new D()) + n(new C()) * 1000. + n(new B())',
      7053,
    ],
    [
      'a second instanceof on the narrowed value',
      `${G}\nfunction n(b: B): f32 { if (b instanceof C) { if (b instanceof D) { return b.w; } return 9.; } return 0.; }`,
      'n(new D()) + n(new C()) * 1000. + g(new D())',
      9056,
    ],
    [
      'a downcast to the middle class',
      'function n(b: B): f32 { return b instanceof C ? (b as C).k() : 0.; }',
      'n(new D()) + n(new C()) * 1000.',
      7053,
    ],
    [
      'an interface over the three classes',
      'interface I { q(): f32 }\nfunction i(x: I): f32 { return x.q(); }\nfunction h(c: C): f32 { return f(c) + i(c) * 100.; }',
      'h(new D()) + h(new C()) * 10000.',
      7075353,
    ],
  ])('%s', (_, functions, call, want) => {
    const source = program(
      `${functions.includes('interface I') ? THREE.replace('class B {', 'class B implements I {') : THREE}\n${functions}`,
      call,
    );
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('a method that writes a value typed as the base leaves its class', () => {
    const source = program(
      `class B { v: f32 = 1.; q(): f32 { return 1.; } set(x: f32): void { this.v = x; } }
class C extends B { q(): f32 { return 7.; } }
class D extends C { w: f32 = 3.; q(): f32 { return 70. + this.w; } set(x: f32): void { this.v = x * 3.; this.w = x; } }
function g(c: C): f32 { return c.q(); }
function z(): f32 { let b: B = new D(); b.set(2.); return b.q() + b.v * 1000.; }`,
      'z() + g(new D())',
    );
    expect(typeScriptValue(source)).toBe(6145);
    expect(valuesAt(source)).toEqual([6145, 6145, 6145]);
  });

  it('four levels, each of them typed somewhere', () => {
    const source = program(
      `class A { v: f32 = 1.; q(): f32 { return 1.; } k(): f32 { return this.q(); } }
class X extends A { q(): f32 { return 2.; } }
class B extends A { q(): f32 { return 3.; } }
class C extends B { q(): f32 { return 4.; } }
class D extends C { q(): f32 { return 5.; } }
function a(x: A): f32 { return x.k(); }
function b(x: B): f32 { return x.k() + a(x) * 10.; }
function c(x: C): f32 { return x.k() + b(x) * 10.; }`,
      'a(new X()) + a(new C()) * 10. + b(new C()) * 100. + c(new D()) * 10000.',
    );
    expect(typeScriptValue(source)).toBe(5554442);
    expect(valuesAt(source)).toEqual([5554442, 5554442, 5554442]);
  });
});
