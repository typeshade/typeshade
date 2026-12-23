import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import {
  emitGlslModule,
  emitModule,
  isSemanticallyEqual,
  reflect,
  semanticDiff,
  type ModuleDecl,
} from '../../index.js';
import { mangle, obfuscate } from '../../emit-prod.js';
import { hostStructNames } from '../ir/host-structs.js';
import { mangleModule } from './mangle.js';

const moduleOf = (source: string): ModuleDecl => bothTake(source).result.module;

const VARYINGS = `"use typeshade";
interface VsOut { position: builtin<"position">; t: f32; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  const x = f32(i32(vi) & 1);
  return { position: vec4(x, 0., 0., 1.), t: x };
}
@fragment export function fs(v: VsOut): vec4 { return vec4(v.t, 0., 0., 1.); }`;

const TARGETS = `"use typeshade";
interface Targets { color: location<0, vec4>; id: location<1, vec4>; }
@fragment export function fs(q: location<0, f32>): Targets {
  return { color: vec4(q), id: vec4(1.) };
}`;

const STORAGE_LIST = `"use typeshade";
interface P { pos: vec2f; vel: vec2f; }
declare const ps: storage<P[], "read_write">;
@compute([1]) export function cs(id: builtin<"global_invocation_id">): void {
  ps[id.x].pos = ps[id.x].vel * 2.0;
}`;

const NESTED = `"use typeshade";
interface Leaf { k: vec4f; }
interface Mid { leaves: array<Leaf, 2>; }
interface Scene { mid: Mid; scale: vec4f; }
declare const scene: uniform<Scene>;
@fragment export function fs(q: location<0, f32>): vec4 {
  return scene.mid.leaves[1].k * scene.scale * q;
}`;

const SEEN: readonly (readonly [string, string, readonly string[]])[] = [
  ['the varyings of two entries', VARYINGS, ['VsOut']],
  ['the draw buffers of a fragment entry', TARGETS, ['Targets']],
  ['the element of a storage list', STORAGE_LIST, ['P']],
  ['each struct below a uniform', NESTED, ['Leaf', 'Mid', 'Scene']],
];

describe('mangle() keeps the name of each struct that a host sees (issue #3097)', () => {
  it.each(SEEN)('keeps the reflection of %s', (_, source, names) => {
    const dev = moduleOf(source);
    expect([...hostStructNames(dev)].sort()).toEqual([...names]);
    const { module: shipped, renames } = mangleModule(dev);
    expect(names.filter((name) => renames.has(name))).toEqual([]);
    expect(JSON.stringify(reflect(shipped))).toBe(JSON.stringify(reflect(dev)));
    expect(isSemanticallyEqual(semanticDiff(dev, shipped))).toBe(true);
    const wgsl = emitModule(dev, { plugins: obfuscate() });
    for (const name of names) expect(wgsl).toContain(`struct ${name}{`);
  });

  it('gives the two GLSL stages one varying', () => {
    const module = moduleOf(VARYINGS);
    expect(emitGlslModule(module, 'vertex', { plugins: [mangle()] })).toMatch(/^out float t;$/m);
    expect(emitGlslModule(module, 'fragment', { plugins: [mangle()] })).toMatch(/^in float t;$/m);
  });

  it('gives no other declaration the short name of a kept struct', () => {
    const module = moduleOf(`"use typeshade";
interface a { k: vec4f; }
declare const items: storage<a[], "read">;
const B: f32 = 3.;
@fragment export function fs(q: location<0, f32>): vec4 { return items[u32(q)].k * B * q; }`);
    const { renames } = mangleModule(module);
    expect(renames.get('B')).toBe('b');
    expect([...renames.values()]).not.toContain('a');
  });

  it('still renames a struct that only the functions of the shader use', () => {
    const module = moduleOf(`"use typeshade";
interface Light { k: f32; }
function lit(l: Light, q: f32): f32 { return l.k * q; }
@fragment export function fs(q: location<0, f32>): vec4 {
  const l: Light = { k: 2. };
  return vec4(lit(l, q), 0., 0., 1.);
}`);
    expect(hostStructNames(module).size).toBe(0);
    expect(mangleModule(module).renames.has('Light')).toBe(true);
  });
});
