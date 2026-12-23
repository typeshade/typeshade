import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import {
  emitGlslModule,
  emitModule,
  isSemanticallyEqual,
  packModule,
  reflect,
  semanticDiff,
  type EmitPlugin,
  type ModuleDecl,
} from '../../index.js';
import { inline, mangle, obfuscate } from '../../emit-prod.js';
import { repack } from '../../emit.js';
import { mangleModule } from './mangle.js';

const moduleOf = (source: string): ModuleDecl =>
  bothTake(`"use typeshade";\n${source}`).result.module;

const FRAGMENT = '@fragment export function fs(q: location<0, f32>): vec4 {';

const PROGRAMS: Readonly<Record<string, string>> = {
  'the varyings of two entries': `interface VsOut { position: builtin<"position">; t: f32; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  const x = f32(i32(vi) & 1);
  return { position: vec4(x, 0., 0., 1.), t: x };
}
@fragment export function fs(v: VsOut): vec4 { return vec4(v.t, 0., 0., 1.); }`,
  'the draw buffers of a fragment entry': `interface Targets { color: location<0, vec4>; id: location<1, vec4>; }
@fragment export function fs(q: location<0, f32>): Targets { return { color: vec4(q), id: vec4(1.) }; }`,
  'the element of a storage list and a helper struct': `interface P { pos: vec2f; vel: vec2f; }
interface L { k: f32; }
declare const ps: storage<P[], "read_write">;
function f(l: L): f32 { return l.k * 2.; }
@compute([1]) export function cs(id: builtin<"global_invocation_id">): void {
  const l: L = { k: 2. };
  ps[id.x].pos = ps[id.x].vel * f(l);
}`,
  'each struct below a uniform': `interface Leaf { k: vec4f; }
interface Mid { leaves: array<Leaf, 2>; }
interface Scene { mid: Mid; scale: vec4f; }
declare const scene: uniform<Scene>;
${FRAGMENT} return scene.mid.leaves[1].k * scene.scale * q; }`,
  'a base class with a tag': `class A { k: f32 = 1.; v(): f32 { return this.k; } }
class B extends A { b: f32 = 3.; override v(): f32 { return this.k * this.b; } }
function g(s: A): f32 { return s.v(); }
${FRAGMENT} return vec4(g(new A()) + g(new B()) * q); }`,
  'a struct that the compiler makes': `function m(q: f32): f32 | undefined { return q > 1. ? q : undefined; }
${FRAGMENT} const r = m(q); return vec4(r ?? 2.); }`,
  'an override and a constant': `const o: override<f32> = 2.;
const K: f32 = 3.;
${FRAGMENT} return vec4(q * o * K); }`,
  'a workgroup variable and a workgroup size': `const W: u32 = 4;
interface T { x: f32; }
declare const out: storage<f32[], "read_write">;
let tile: workgroup<array<T, 4>>;
@compute([W]) export function cs(id: builtin<"local_invocation_index">): void {
  tile[id].x = 1.;
  out[id] = tile[id].x;
}`,
  'a helper struct with an f64': `interface D { d: f64; }
function s(d: D, q: f32): f32 { return f32(d.d * f64(q)); }
${FRAGMENT} const d: D = { d: 2. }; return vec4(s(d, q)); }`,
};

const loopNamed = (name: string): string => `function ${name}(x: f32): f32 {
  let r = x;
  for (let i = 0; i < 3; i++) { r += sin(r); }
  return r;
}
function twice(x: f32): f32 { return ${name}(${name}(x)); }`;

const RESPELLED: Readonly<Record<string, string>> = {
  'an input named like a function': `${loopNamed('uv')}
@fragment export function fs(uv: location<0, f32>): vec4 { return vec4(twice(uv)); }`,
  'an input whose spelling ends in a number': `${loopNamed('c_')}
@fragment export function fs(c_: location<0, f32>): vec4 {
  let s = twice(c_);
  for (let i = 0; i < 3; i++) { s += sin(s); }
  return vec4(s + c_);
}`,
  'a function with the first spelling that the input would take': `${loopNamed('c_')}
function c(x: f32): f32 { return twice(x) + twice(x + 1.); }
@fragment export function fs(c: location<0, f32>): vec4 { return vec4(c + twice(c)); }`,
  'a constant whose own spelling the input would take': `const sample$: f32 = 3.;
${loopNamed('wave')}
@fragment export function fs(sample: location<0, f32>): vec4 { return vec4(sample$ * twice(sample)); }`,
  'a function whose own spelling the input would take': `${loopNamed('uv__')}
function uv(x: f32): f32 { return twice(x) + twice(x + 1.); }
@fragment export function fs(uv: location<0, f32>): vec4 { return vec4(uv + twice(uv)); }`,
  'a function named like the block of a uniform': `declare const u: uniform<vec4f>;
${loopNamed('u_block_')}
${FRAGMENT} return u * twice(q); }`,
};

const PIPELINES: readonly (readonly [string, () => EmitPlugin[]])[] = [
  ['mangle()', () => [mangle()]],
  ['obfuscate()', () => obfuscate()],
  ['inline() and obfuscate()', () => [inline({ opaque: 'all' }), ...obfuscate()]],
];

const shippedBy = (plugins: readonly EmitPlugin[], dev: ModuleDecl): ModuleDecl =>
  plugins.reduce((m, p) => p.transformIR?.(m) ?? m, dev);

describe('a production module reflects as its development module does (issue #3097)', () => {
  describe.each(Object.entries(PROGRAMS))('%s', (_, source) => {
    it.each(PIPELINES)('through %s', (_name, plugins) => {
      const dev = moduleOf(source);
      const shipped = shippedBy(plugins(), dev);
      expect(JSON.stringify(reflect(shipped))).toBe(JSON.stringify(reflect(dev)));
    });
  });

  it('keeps each struct name in the text and out of the rename map', () => {
    let renamed = 0;
    for (const source of Object.values(PROGRAMS)) {
      const dev = moduleOf(source);
      const { module: shipped, renames } = mangleModule(dev);
      expect(dev.structs.filter((s) => renames.has(s.name))).toEqual([]);
      expect(shipped.structs).toBe(dev.structs);
      if (renames.size > 0) renamed++;
      expect(isSemanticallyEqual(semanticDiff(dev, shipped))).toBe(true);
    }
    expect(renamed).toBeGreaterThanOrEqual(7);
    const varyings = moduleOf(PROGRAMS['the varyings of two entries']!);
    expect(emitModule(varyings, { plugins: obfuscate() })).toContain('struct VsOut{');
  });

  it.each(Object.entries(RESPELLED))(
    'keeps the names that the compiler chose beside %s',
    (_, source) => {
      const dev = moduleOf(source);
      const shipped = shippedBy(obfuscate(), dev);
      expect(shipped).not.toBe(dev);
      expect(JSON.stringify(reflect(shipped))).toBe(JSON.stringify(reflect(dev)));
      const name = reflect(shipped).entries[0]!.io.inputs[0]!.emitted;
      expect(emitModule(dev, { plugins: [mangle()] })).toContain(`fs(@location(0) ${name}: f32)`);
      expect(emitModule(shipped)).toContain(`fs(@location(0) ${name}: f32)`);
      expect(emitGlslModule(shipped, 'fragment')).toContain('void main()');
      const packed = packModule(shipped, { ir: true });
      const wire = JSON.stringify(packed);
      expect(JSON.stringify(repack(JSON.parse(wire) as typeof packed))).toBe(wire);
    },
  );

  it('gives the two GLSL stages one varying', () => {
    const module = moduleOf(PROGRAMS['the varyings of two entries']!);
    expect(emitGlslModule(module, 'vertex', { plugins: [mangle()] })).toMatch(/^out float t;$/m);
    expect(emitGlslModule(module, 'fragment', { plugins: [mangle()] })).toMatch(/^in float t;$/m);
  });

  it('gives no other declaration the short name of a struct', () => {
    const { renames } = mangleModule(
      moduleOf(`interface a { k: vec4f; }
declare const items: storage<a[], "read">;
const B: f32 = 3.;
${FRAGMENT} return items[u32(q)].k * B * q; }`),
    );
    expect(renames.get('B')).toBe('b');
    expect([...renames.values()]).not.toContain('a');
  });
});
