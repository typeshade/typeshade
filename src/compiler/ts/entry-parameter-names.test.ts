// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const take = (source: string) =>
  bothTake(`"use typeshade";\n${source}`, { allowedWarnings: ['TS8070'] }).result;

describe('a parameter that the host names keeps its name', () => {
  it('and a module variable that the kernel reads by the same name takes another', () => {
    const { module, wgsl } = take(`let G = 7.;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function k(a: array<f32>, out: array<f32>, G: f32): void { out[0] = a.reduce(m, G); }`);
    expect(module.funcs.find((f) => f.name === 'k')!.params.map((p) => p.name)).toEqual([
      'a',
      'out',
      'G',
    ]);
    expect(wgsl).toContain('var<private> G_module: f32 = 7.0;');
    for (const make of [compileModule, compileModuleJs]) {
      const out = [0];
      make(module).fns['k']!([3, 1, 2] as never, out as never, 1 as never);
      expect(out, make.name).toEqual([28]);
    }
  });

  it('also when the parameter is an array and the variable is written', () => {
    const { module } = take(`let G = 7.;
function w(v: f32): void { G += v; }
export function k(G: array<f32>, out: array<f32>): void { G.forEach(w); out[0] = read(); }
function read(): f32 { return G; }`);
    for (const make of [compileModule, compileModuleJs]) {
      const out = [0];
      make(module).fns['k']!([3, 1, 2] as never, out as never);
      expect(out, make.name).toEqual([13]);
    }
  });

  it('also when a callback calls a function whose default reads the variable', () => {
    const { module } = take(`let G = 7.;
function d(v: f32 = G): f32 { return v; }
export function k(out: array<f32>, G: f32): void { out.forEach((e, i) => { out[i] = d() + G; }); }`);
    for (const make of [compileModule, compileModuleJs]) {
      const out = [0, 0];
      make(module).fns['k']!(out as never, 40 as never);
      expect(out, make.name).toEqual([47, 47]);
    }
  });

  it('and the module variable keeps its name where the kernel does not read it', () => {
    const { wgsl } = take(`let G = 7.;
function m(p: f32): f32 { return p + G; }
export function k(a: array<f32>, out: array<f32>, G: f32): void {
  a.forEach((v, i) => { out[i] = v + G; });
}
export function h(x: f32): f32 { return m(x); }`);
    expect(wgsl).toContain('var<private> G: f32 = 7.0;');
  });

  const KERNEL = `let G = 7.;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function k(a: array<f32>, out: array<f32>, G: f32): void { out[0] = a.reduce(m, G); }`;

  it.each([
    ['a const', 'const G_module = 4.;'],
    ['an override', 'declare const G_module: override<f32>;'],
    ['a class', 'class G_module { a: f32 = 1.; }'],
    ['a binding', 'declare const G_module: uniform<f32>;'],
    ['a variable', 'let G_module = 1.;'],
    ['a function', 'function G_module(x: f32): f32 { return x; }'],
  ])('and the name of the variable is free beside %s', (_, declaration) => {
    const { module, wgsl } = take(`${declaration}\n${KERNEL}`);
    const declared = [...module.consts, ...(module.vars ?? []), ...module.funcs].map((d) => d.name);
    expect(new Set(declared).size).toBe(declared.length);
    expect(module.vars!.map((v) => v.name)).toContain('G_module_1');
    expect(wgsl!.match(/(?:const|override|struct|var<\w+>|fn) G_module\b/g)).toHaveLength(1);
  });

  it('and the editor shows the variable as written', () => {
    const halves = bothTake(`"use typeshade";\n${KERNEL}`, { allowedWarnings: ['TS8070'] });
    expect(halves.hover('G = 7')).toContain('let G: f32');
    expect(halves.hover('G; }')).toContain('let G: f32');
  });

  it('and a reason why a loop runs on the CPU names the variable as written', () => {
    const { diagnostics } = take(`let H = 1.;
function up(v: f32): void { H = v; }
export function k(a: array<f32>, out: array<f32>, H: f32): void { a.forEach(up); out[0] = H; }`);
    expect(diagnostics.map((d) => d.message)).toEqual([
      expect.stringContaining('because line 3 writes "H", which the next iteration reads'),
    ]);
  });

  it('and an array that is too long is refused at the variable', () => {
    const source = `"use typeshade";
let G: array<f32, 70000>;
function w(v: f32): void { G[0] += v; }
export function k(a: array<f32>, out: array<f32>, G: f32): void { a.forEach(w); out[0] = G; }`;
    const { result } = bothHalves(source);
    const [refusal] = result.diagnostics.filter((d) => d.category === 'error');
    expect(refusal!.code).toBe('TS8002');
    expect([refusal!.start, refusal!.length]).toEqual([source.indexOf('G: array'), 1]);
  });

  it('and a binding of the same name is refused at the parameter, because the host names it too', () => {
    const source = `"use typeshade";
declare const G: uniform<f32>;
function m(p: f32, v: f32): f32 { return p + v + G; }
export function k(a: array<f32>, out: array<f32>, G: f32): void { out[0] = a.reduce(m, G); }`;
    bothRefuse(
      source,
      'TS8099',
      'The parameter "G" of "k" has the name of a binding that code written into "k" reads, and ' +
        'the host reads both names, which is not supported yet: rename the parameter.',
    );
    const [refusal] = bothHalves(source).result.diagnostics;
    expect(source.slice(refusal!.start, refusal!.start! + refusal!.length!)).toBe('G: f32');
    expect(refusal!.start).toBe(source.lastIndexOf('G: f32'));
  });
});
