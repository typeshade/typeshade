import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { emitGlslModule, emitModule, type ModuleDecl } from '../../index.js';
import { mangle, obfuscate } from '../../emit-prod.js';
import { renameWorkgroupSizeNames } from '../ir/workgroup.js';
import { mangleModule } from './mangle.js';
import { collectLocals } from './opt/expr-utils.js';

const HEADER = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
`;

const compute = (declarations: string, size: string, value = 'f32(id.x)'): string =>
  `${HEADER}${declarations}
@compute([${size}]) export function cs(id: builtin<"global_invocation_id">): void { out[id.x] = ${value}; }`;

const moduleOf = (source: string): ModuleDecl => bothTake(source).result.module;

const mangledWgsl = (source: string): string =>
  emitModule(moduleOf(source), { plugins: [mangle()] });

function repeatedOrHiddenNames(m: ModuleDecl): string[] {
  const all = [
    ...m.funcs,
    ...m.consts,
    ...m.structs,
    ...m.bindings,
    ...(m.vars ?? []),
    ...(m.overrides ?? []),
  ].map((d) => d.name);
  const repeated = all.filter((name, i) => all.indexOf(name) !== i);
  const scoped = m.funcs.flatMap((f) => {
    const names = new Set(f.params.map((p) => p.name));
    collectLocals(f.body, names);
    return [...names];
  });
  return [...repeated, ...scoped.filter((name) => all.includes(name))];
}

const STRUCT_BESIDE_A_VARIABLE = `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
class O { i: i32 = 1; }
let g: O;
function f(p: P, v: f32): f32 { g.i = 2; let k = p.a; k = k + v; return k; }
export function t(x: f32, y: f32): f32 {
  g = new O();
  let ps: array<P, 3> = [new P(), new P(), new P()];
  ps[0].a = 10; ps[1].a = 20; ps[2].a = 30;
  return f(ps[g.i], y);
}
@fragment export function fs(): vec4 { return vec4(t(3., -1.5), 0., 0., 1.); }`;

const PARAMETER_BESIDE_A_VARIABLE = `"use typeshade";
let b: f32;
function h(x: f32): f32 {
  let r = x;
  const s = sin(x);
  for (let i = 0; i < 3; i++) { r += sin(r) * s; b += r; }
  return r + b;
}
@fragment export function fs(q: location<0, f32>): vec4 { b = 1.; return vec4(h(q) + h(q + 1.), b, 0., 1.); }`;

const VARIABLE_BESIDE: Readonly<Record<string, string>> = {
  'a struct': STRUCT_BESIDE_A_VARIABLE,
  'a parameter and a local': PARAMETER_BESIDE_A_VARIABLE,
  'a function': `"use typeshade";
let a: f32;
function h(x: f32): f32 { a += x; let r = a; for (let i = 0; i < 3; i++) { r += sin(r); } return r; }
@fragment export function fs(q: location<0, f32>): vec4 { a = 1.; return vec4(h(q) + h(q + 1.), a, 0., 1.); }`,
  'a constant': `"use typeshade";
const K: f32 = 3.;
let a: f32 = 2.;
@fragment export function fs(q: location<0, f32>): vec4 { a += K * q; return vec4(a, 0., 0., 1.); }`,
};

describe('mangle() renames a constant in @workgroup_size (issue #2819)', () => {
  it('writes the name that the constant now has', () => {
    const source = compute('const W: u32 = 8;', 'W');
    expect(emitModule(moduleOf(source))).toContain('@workgroup_size(W)');
    const wgsl = mangledWgsl(source);
    expect(wgsl).toContain('const a: u32 = 8u;');
    expect(wgsl).toContain('@workgroup_size(a)');
    expect(emitModule(moduleOf(source), { plugins: obfuscate() })).toContain('@workgroup_size(a)');
  });

  it('renames each constant of the shape and keeps an override and a number', () => {
    const shape = 'const W: u32 = 8;\nconst H: u32 = 2;\nconst o: override<u32> = 4;';
    expect(mangledWgsl(compute(shape, 'W, o, H'))).toContain('@workgroup_size(a, o, b)');
    expect(mangledWgsl(compute(shape, 'W, 4', 'f32(o)'))).toContain('@workgroup_size(a, 4)');
  });

  it('follows two constants that exchange their names', () => {
    const wgsl = mangledWgsl(compute('const b: u32 = 8;\nconst a: u32 = 2;', 'b, a'));
    expect(wgsl).toContain('const a: u32 = 8u;');
    expect(wgsl).toContain('const b: u32 = 2u;');
    expect(wgsl).toContain('@workgroup_size(a, b)');
  });

  it('rewrites whole names of the extents only', () => {
    const renames = new Map([
      ['W', 'a'],
      ['u', 'b'],
      ['workgroup_size', 'c'],
      ['compute', 'd'],
      ['크기', 'e'],
    ]);
    const attr = '@compute @workgroup_size(W, 8u, 크기)';
    expect(renameWorkgroupSizeNames(attr, renames)).toBe('@compute @workgroup_size(a, 8u, e)');
    expect(renameWorkgroupSizeNames('@workgroup_size(WW)', renames)).toBe('@workgroup_size(WW)');
    expect(renameWorkgroupSizeNames('@compute', renames)).toBe('@compute');
  });
});

describe('mangle() gives no declaration the name of a module variable (issue #2546)', () => {
  for (const [kind, source] of Object.entries(VARIABLE_BESIDE))
    it(`keeps ${kind} apart from it`, () => {
      const { module, renames } = mangleModule(moduleOf(source));
      expect(renames.size).toBeGreaterThan(0);
      expect(repeatedOrHiddenNames(module)).toEqual([]);
    });

  it('declares the struct and the variable of the issue under two names in both languages', () => {
    const module = moduleOf(STRUCT_BESIDE_A_VARIABLE);
    const wgsl = emitModule(module, { plugins: obfuscate() });
    expect(wgsl).toContain('var<private>g:');
    expect(wgsl).not.toContain('struct g{');
    expect(emitGlslModule(module, 'fragment', { plugins: obfuscate() })).not.toContain('struct g{');
  });

  it('reads the variable, not a parameter, where GLSL would let the parameter hide it', () => {
    const glsl = emitGlslModule(moduleOf(PARAMETER_BESIDE_A_VARIABLE), 'fragment', {
      plugins: [mangle()],
    });
    expect(glsl).toContain('float b = 0.0;');
    expect(glsl).not.toMatch(/\(float b\)|\bfloat b = (?!0\.0;)/u);
  });
});
