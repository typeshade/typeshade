import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { startDebugSession } from '../../../debug/session.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { LEVELS } from '../../../testing/direct-form.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
function mark(d: f32): f32 { n = (n * 7. + d) % 997.; return d; }
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
function fac(x: f32): f32 { return x <= 0. ? 1. : x * fac(x - 1.); }
function half(x: f32): f32 { let v = x; while (v != 0.) { v -= 1.; } return v; }
function maybe(x: f32): f32 | undefined { return x < 20. ? undefined : x; }
class K { k: f32 = 2.; go(y: f32): f32 { return this.k * y; } }
`;

const guarded = (value: string): string => `${HEAD}export function f(x: f32): f32 {
  n = 0.; const g = x > 1. ? plus : twice; const u = maybe(x); const v: f32 | boolean = x > 3. ? x : true;
  const o: K | undefined = x < 20. ? new K() : undefined;
  const r = ${value}; return r * 10. + n; }
`;

describe('an argument of a held call under a guard runs under the guard (Rule 7.9)', () => {
  it.each([
    ['recursion in an arm of a ?:', 'x < 20. ? g(fac(x)) : 1.', [2, 2000, -1]],
    ['recursion in the other arm', 'x >= 20. ? 1. : g(fac(x))', [2, 2000, -1]],
    ['recursion right of ??', 'maybe(x) ?? g(fac(x))', [2, 2000, -1]],
    ['recursion where a value is absent', 'u === undefined ? g(fac(x)) : u', [2, 2000, -1]],
    [
      'recursion under two guards',
      'x < 20. ? (typeof v === "number" ? g(fac(v)) : 0.) : 1.',
      [5, 2000, 1],
    ],
    ['recursion right of &&', '(x < 20. && g(fac(x)) > 3. ? 1. : 0.)', [2, 2000, -1]],
    ['recursion right of ||', '(x >= 20. || g(fac(x)) > 3. ? 1. : 0.)', [2, 2000, -1]],
    ['recursion in a nested call', 'x < 20. ? g(g(fac(x))) : 1.', [2, 2000, -1]],
    ['recursion beside a write', 'x < 20. ? g(fac(x) + mark(2.)) : 1.', [2, 2000, -1]],
    ['a loop that ends only under the guard', 'x >= 0. ? g(half(x)) : 1.', [2, -1, 5]],
  ] as const)('%s', (_name, value, inputs) => {
    const source = guarded(value);
    for (const x of inputs) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it('runs a host function only in the arm that is taken', () => {
    const { result, compiler } = bothHalves(
      `"use typeshade";
@pure declare function probe(x: f32): f32;
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
export function f(x: f32): f32 { const g = x > 1. ? plus : twice; return x < 20. ? g(probe(x)) : 1.; }
`,
    );
    expect(compiler).toEqual([]);
    for (const level of LEVELS)
      for (const run of [compileModule, compileModuleJs]) {
        const seen: number[] = [];
        const externs = { probe: (x: number): number => (seen.push(x), x) };
        const { fns } = run(optimizeAt(result.module!, level), { precision: 'f32', externs });
        expect([fns.f!(2), fns.f!(30), fns.f!(1)]).toEqual([3, 1, 2]);
        expect(seen).toEqual([2, 1]);
      }
  });

  const pixel = (value: string, choice = 'k > 0. ? plus : slope'): string => `"use typeshade";
declare const k: uniform<f32>;
@pure declare function probe(x: f32): f32;
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
function slope(x: f32): f32 { return dpdx(x * x); }
function noise(x: f32): f32 { let r = x; for (let i = 0; i < 4; i++) { r = fract(sin(r) * 43758.); } return r; }
@fragment export function fs(q: location<0, vec2>): vec4 {
  const f = ${choice}; return vec4(${value}); }`;

  it('refuses a host call whose arm must run for all pixels', () => {
    const { compiler, editor } = bothHalves(pixel('q.y > 0.3 ? f(probe(q.x)) + f(1.) : 1.'));
    expect(compiler).toHaveLength(1);
    expect(editor).toEqual(compiler);
    expect(compiler[0]).toContain('TS8052');
    expect(compiler[0]).toContain('in an arm of a ?: whose condition reads "q"');
  });

  it('keeps a costly argument inside the branch', () => {
    const { wgsl } = bothTake(
      pixel('q.y > 0.3 ? f(noise(q.x)) : 1.', 'k > 0. ? plus : twice'),
    ).result;
    const entry = wgsl!.slice(wgsl!.indexOf('@fragment'));
    expect(entry.indexOf('if ((q.y > 0.3))')).toBeGreaterThan(0);
    expect(entry.indexOf('noise(')).toBeGreaterThan(entry.indexOf('if ((q.y > 0.3))'));
  });

  it('steps over the arm that is not taken and shows no temporary', () => {
    const { module } = bothTake(`"use typeshade";
function id(x: f32): f32 { return x + 1.; }
function a1(a: f32, b: f32): f32 { return a + b; }
function a2(a: f32, b: f32): f32 { return a * b; }
@fragment export function fs(q: location<0, vec2>): vec4 {
  const f = q.x > 0. ? a1 : a2;
  const r = q.y > 5.
    ? f(id(1.), id(2.))
    : 3.;
  return vec4(r);
}`).result;
    const session = startDebugSession(module!, 'fs', [[1, 2]]);
    const lines: number[] = [];
    const locals = new Set<string>();
    for (; session.pause !== undefined; session.stepIn()) {
      lines.push(session.pause.span!.line);
      for (const { locals: shown } of session.pause.frames)
        for (const [name] of shown) locals.add(name);
    }
    expect(lines).toEqual([5, 6, 9]);
    expect([...locals].filter((name) => name.startsWith('_'))).toEqual([]);
  });
});
