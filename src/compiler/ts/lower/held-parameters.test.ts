// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimize } from '../../../core/passes/opt/optimize.js';
import { autoVars } from '../../../core/passes/opt/index.js';
import { startDebugSession } from '../../../debug/session.js';
import { bothTake } from '../../../testing/both-halves.js';

const ENGINES = [compileModule, compileModuleJs];

function modulesOf(source: string) {
  const { module } = bothTake(`"use typeshade";\n${source}`, {
    allowedWarnings: ['TS8070'],
  }).result;
  return [module, optimize(autoVars(module))];
}

const h = (source: string): unknown[] =>
  modulesOf(source).flatMap((m) => ENGINES.map((make) => make(m).fns['h']!(5)));

const k = (source: string): number[][] =>
  modulesOf(source).flatMap((m) =>
    ENGINES.map((make) => {
      const out = [0, 0, 0, 0];
      make(m).fns['k']!([3, 1, 2] as never, out as never);
      return out;
    }),
  );

const four = <T>(value: T): T[] => [value, value, value, value];

describe('a parameter does not hide a module variable from code that moves into its function', () => {
  it.each([
    [
      'a field initializer',
      'class C { s: f32 = G; r: f32; constructor(G: f32) { this.r = G; } }',
      57,
    ],
    [
      'a field initializer beside a parameter that the constructor writes',
      'class C { s: f32 = G; r: f32; constructor(G: f32) { G += 1.; this.r = G; } }',
      67,
    ],
    [
      'the initializer of a base class',
      'class B { s: f32 = G; } class C extends B { r: f32; constructor(G: f32) { super(); this.r = G; } }',
      57,
    ],
    [
      'an inherited constructor',
      'class B { s: f32 = G; r: f32; constructor(G: f32) { this.r = G; } } class C extends B {}',
      57,
    ],
    [
      'a parameter property',
      'class C { s: f32 = G; r: f32; constructor(public G: f32) { this.r = this.G; } }',
      57,
    ],
  ])('in %s (#2631)', (_, declared, want) => {
    const source = `let G = 7.;\n${declared}\nexport function h(x: f32): f32 { const c = new C(x); return c.s + c.r * 10.; }`;
    expect(h(source)).toEqual(four(want));
  });

  it('in a callback that a kernel loop takes in, read and written (#3331)', () => {
    const read = `let G = 7.;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function k(a: array<f32>, out: array<f32>): void {
  const f = (G: f32): f32 => a.reduce(m, G);
  out[0] = f(1.);
}`;
    const written = `let G = 7.;
function w(v: f32): void { G += v; }
export function k(a: array<f32>, out: array<f32>): void {
  const f = (G: f32): f32 => { a.forEach(w); return G; };
  out[0] = f(1.);
  out[1] = G;
}`;
    expect(k(read)).toEqual(four([28, 0, 0, 0]));
    expect(k(written)).toEqual(four([1, 13, 0, 0]));
    const reported = `let G = 7.;
function w(v: f32): void { G += v; }
export function k(a: array<f32>, out: array<f32>): void {
  a.forEach((G, i) => { a.forEach(w); out[i] = G; });
  out[3] = G;
}`;
    expect(k(reported)).toEqual(four([3, 1, 2, 25]));
  });

  it('in a call that hands the parameter to a function that writes it (#2689)', () => {
    const source = `class P { a: f32 = 1.; }
let G: P;
function bump(p: P): f32 { p.a = p.a + 1.; return p.a; }
function g(G: P): f32 { return bump(G); }
export function h(x: f32): f32 { G = new P(); const q = new P(); return g(q) * 10. + G.a; }`;
    expect(h(source)).toEqual(four(21));
  });

  it('and a binding is read by its name in WGSL', () => {
    const { result } = bothTake(`"use typeshade";
declare const G: uniform<f32>;
class C { s: f32 = G; r: f32; constructor(G: f32) { this.r = G; } }
export function h(x: f32): f32 { const c = new C(x); return c.s + c.r * 10.; }`);
    expect(result.wgsl).toContain('(*_dst) = C(G, G_1);');
  });

  it('and the parameter keeps its name where the function reads no such value', () => {
    const { result } = bothTake(`"use typeshade";
let G = 7.;
function g(G: f32): f32 { return G * 2.; }
export function h(x: f32): f32 { return g(x) + G; }`);
    expect(result.wgsl).toContain('fn g(G: f32) -> f32 {');
  });

  it('and hover and the debugger show the name as written', () => {
    const halves = bothTake(`"use typeshade";
let G = 7.;
class C { s: f32 = G; r: f32;
  constructor(G: f32) {
    G += 1.;
    this.r = G;
  }
}
export function h(x: f32): f32 { return new C(x).s; }`);
    expect(halves.hover('G: f32')).toContain('(parameter) G: f32');
    const session = startDebugSession(halves.result.module, 'h', [3]);
    while (session.pause !== undefined && session.pause.span.line !== 5) session.stepIn();
    const names = [...session.pause!.frames[0]!.locals.keys()];
    expect(names.filter((name) => name.includes('G'))).toEqual(['G']);
  });
});
