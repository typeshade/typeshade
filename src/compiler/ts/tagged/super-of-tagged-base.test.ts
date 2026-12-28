import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import type { ModuleDecl } from '../../../core/ir/index.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../core/passes/opt/optimize.js';
import { bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (classes: string, functions: string, value: string): string => `"use typeshade";
${classes}
${functions}
export function t(q: f32): f32 { return ${value}; }
@fragment export function fs(q: location<0, f32>): vec4 { return vec4(t(q), 0., 0., 1.); }
`;

const CASES: readonly (readonly [string, string])[] = [
  [
    'the circle and the shape of the issue',
    program(
      `class Shape {
  constructor(public c: f32) {}
  d(p: f32): f32 { return abs(p - this.c); }
}
class Circle extends Shape {
  constructor(c: f32, public r: f32) { super(c); }
  override d(p: f32): f32 { return abs(p - this.c) - this.r; }
}`,
      'function cover(s: Shape, p: f32): f32 { return 1. - s.d(p); }',
      'cover(new Circle(q, 3.), 9.) + cover(new Shape(q), 4.) * 100.',
    ),
  ],
  [
    'an abstract base with two classes below it',
    program(
      `abstract class A { constructor(public a: f32) {} abstract v(): f32; }
class B extends A { constructor(a: f32, public b: f32) { super(a); } v(): f32 { return this.a + this.b; } }
class C extends A { constructor(a: f32, public c: f32) { super(a * 2.); } v(): f32 { return this.a * this.c; } }`,
      'function g(s: A): f32 { return s.v(); }',
      'g(new B(q, 3.)) + g(new C(q, 5.)) * 100.',
    ),
  ],
  [
    'two bases with a tag, one below the other',
    program(
      `class A { constructor(public a: f32) {} v(): f32 { return this.a; } }
class B extends A { k: f32 = 7.; constructor(a: f32, public b: f32) { super(a); } override v(): f32 { return this.a + this.b * this.k; } }
class C extends B { constructor(a: f32, public c: f32) { super(a, 2.); } override v(): f32 { return this.a + this.b * this.c; } }`,
      `function g(s: A): f32 { return s.v(); }
function h(s: B): f32 { return s.v() + 1.; }`,
      'g(new A(q)) + g(new B(q, 3.)) * 10. + h(new C(q, 4.)) * 1000. + h(new B(q, 5.)) * 10000.',
    ),
  ],
];

const script = (source: string): string =>
  source
    .split('\n')
    .filter((line) => !line.startsWith('@fragment') && !line.startsWith('"use'))
    .join('\n')
    .replace('export ', '');

const typeScriptValue = (source: string, q: number): number => {
  const js = withSharedApi((api) =>
    api.transpileModule(script(source), { compilerOptions: { target: ScriptTarget.ES2022 } }),
  ).outputText;
  return new Function('q', `const abs = Math.abs;\n${js}\nreturn t(q);`)(q) as number;
};

function writesOfNoField(wgsl: string): string[] {
  const fields = new Map(
    [...wgsl.matchAll(/^struct (\w+) \{([^}]*)\}/gm)].map((m) => [
      m[1]!,
      new Set([...m[2]!.matchAll(/(\w+)\s*:/g)].map((f) => f[1]!)),
    ]),
  );
  return wgsl.split(/^(?=fn )/m).flatMap((fn) => {
    const typeOf = new Map([...fn.matchAll(/\bvar (\w+): (\w+)/g)].map((m) => [m[1]!, m[2]!]));
    return [...fn.matchAll(/^\s*(\w+)\.(\w+) = /gm)]
      .filter((m) => fields.get(typeOf.get(m[1]!) ?? '')?.has(m[2]!) === false)
      .map((m) => `${typeOf.get(m[1]!)!}.${m[2]!}`);
  });
}

const valueAt = (module: ModuleDecl, level: OptLevel, q: number): number =>
  (
    compileModule(optimizeAt(module, level), { precision: 'f32' }).fns['t'] as (q: number) => number
  )(q);

describe('super(...) writes only the fields of the derived class (Rule 8.9, issue #3099)', () => {
  it.each(CASES)('%s', (_, source) => {
    const { module } = bothTake(source).result;
    for (const level of LEVELS) {
      expect(writesOfNoField(emitModuleAt(module, level))).toEqual([]);
      expect(valueAt(module, level, 2)).toBe(typeScriptValue(source, 2));
    }
  });
});
