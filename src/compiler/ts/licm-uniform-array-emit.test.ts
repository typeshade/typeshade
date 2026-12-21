import { describe, it, expect } from 'bun:test';
import { compile } from './compile.js';

const HEADER = '"use typeshade";\n';

function emit(source: string) {
  const result = compile(HEADER + source, { fileName: 'licm.shade.ts' });
  expect(result.diagnostics).toEqual([]);
  return { glsl: result.glsl?.fragment ?? '', wgsl: result.wgsl ?? '' };
}

describe('LICM does not copy a whole array that a loop only indexes (#2215)', () => {
  it('reads a uniform array directly in GLSL and WGSL, and hoists the scalar bound', () => {
    const { glsl, wgsl } = emit(`
interface U { count: i32; edges: array<vec4, 64>; }
declare const u: uniform<U>;
@fragment
export function fs(position: builtin<"position">): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < u.count; i++) { sum += u.edges[i] * position.x; }
  return sum;
}`);
    expect(glsl).toContain('u.edges[i]');
    expect(glsl).not.toMatch(/vec4\[64\] _licm/);
    expect(glsl).toMatch(/int _licm\d+ = u\.count;/);
    expect(wgsl).toContain('u.edges[i]');
    expect(wgsl).toMatch(/let _licm\d+ = u\.count;/);
  });

  it('reads a nested struct array directly', () => {
    const { glsl, wgsl } = emit(`
interface S { edges: array<vec4, 8>; }
interface U { count: i32; s: S; }
declare const u: uniform<U>;
@fragment
export function fs(position: builtin<"position">): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < u.count; i++) { sum += u.s.edges[i] * position.x; }
  return sum;
}`);
    expect(glsl).toContain('u.s.edges[i]');
    expect(glsl).not.toMatch(/vec4\[8\] _licm/);
    expect(wgsl).toContain('u.s.edges[i]');
  });

  it('still hoists a vector member of a uniform', () => {
    const { glsl, wgsl } = emit(`
interface U { count: i32; tint: vec4; }
declare const u: uniform<U>;
@fragment
export function fs(position: builtin<"position">): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < u.count; i++) { sum += u.tint * position.x; }
  return sum;
}`);
    expect(glsl).toMatch(/vec4 _licm\d+ = \(u\.tint \* position\.x\);/);
    expect(wgsl).toMatch(/let _licm\d+ = \(u\.tint \* position\.x\);/);
  });

  it('reads a storage array directly', () => {
    const { glsl, wgsl } = emit(`
interface U { count: i32; }
declare const u: uniform<U>;
declare const edges: storage<array<vec4>>;
@fragment
export function fs(position: builtin<"position">): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < u.count; i++) { sum += edges[i] * position.x; }
  return sum;
}`);
    expect(glsl).not.toMatch(/vec4\[\d*\] _licm/);
    expect(wgsl).not.toMatch(/_licm\d+ = edges;/);
    expect(wgsl).toContain('edges[i]');
  });
  it('reads a uniform array of structs directly', () => {
    const { glsl, wgsl } = emit(`
interface Edge { a: vec4; b: vec4; }
interface U { count: i32; edges: array<Edge, 8>; }
declare const u: uniform<U>;
@fragment
export function fs(position: builtin<"position">): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < u.count; i++) { sum += u.edges[i].a * position.x; }
  return sum;
}`);
    expect(glsl).not.toMatch(/Edge\[8\] _licm/);
    expect(glsl).not.toMatch(/Edge _licm/);
    expect(wgsl).not.toMatch(/_licm\d+ = u\.edges;/);
    expect(wgsl).toContain('u.edges[i]');
  });

  it('still hoists a struct copy of a function parameter', () => {
    const { glsl } = emit(`
interface Light { pos: vec4; color: vec4; }
interface Scene { light: Light; }
function shade(scene: Scene, n: i32, p: vec4): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < n; i++) { sum += length(scene.light.pos - p) * scene.light.color; }
  return sum;
}
declare const u: uniform<{ n: i32; scene: Scene }>;
@fragment
export function fs(position: builtin<"position">): vec4 {
  return shade(u.scene, u.n, position);
}`);
    expect(glsl).toMatch(/_licm\d+ = /);
  });

  it('reads the array of a parameter that shadows a binding name in place (#2358, item 2)', () => {
    const { glsl } = emit(`
interface Light { pos: vec4; color: vec4; }
interface Scene { light: Light; lights: array<Light, 4>; }
declare const su: uniform<{ n: i32; k: i32; scene: Scene }>;
function lit(l: Light, p: vec4): vec4 { return l.color * length(l.pos - p); }
function shade(su: Scene, n: i32, p: vec4): vec4 {
  let sum = vec4(0.);
  for (let i = 0; i < n; i++) { sum += lit(su.lights[i % 4], p) + lit(su.light, p * f32(i)); }
  return sum;
}
@fragment
export function fs(position: builtin<"position">): vec4 {
  const L0: Light = { pos: position, color: vec4(1.) };
  const sc: Scene = { light: L0, lights: array(L0, L0, L0, L0) };
  return shade(sc, 3, position);
}`);
    expect(glsl).not.toMatch(/Light\[4\] _licm/);
    expect(glsl).toContain('lit(su.lights[_irem(i, 4)], p)');
  });
});
