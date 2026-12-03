// Verifies: Rule 8.19 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import { migrateSource } from '../../cli/migrate.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { exampleSource } from '../../../examples/_example-file.js';

const errorsOf = (src: string): string[] =>
  compile(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const editorErrorsOf = (src: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', src);
  return service
    .getDiagnostics('a.shade.ts')
    .filter((d) => d.severity === 'error')
    .map((d) => `${String(d.code)} ${d.message}`);
};

const hoverAt = (src: string, needle: string, offset = 0): string | undefined => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', src);
  const before = src.slice(0, src.indexOf(needle) + offset).split('\n');
  return service.getHover('a.shade.ts', {
    line: before.length - 1,
    character: before[before.length - 1]!.length,
  })?.contents;
};

const VS_OUT = `interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}`;

describe('an entry with no return type returns what its body says (Rule 8.19)', () => {
  it('emits a bare vec4 vertex result as the position, and a bare fragment result at location 0', () => {
    const src = `"use typeshade";
@vertex export function vs(vi: builtin<"vertex_index">) {
  return vec4(f32(vi), 0., 0., 1.);
}
@fragment export function fs() {
  return vec3(1., 0., 0.);
}
`;
    expect(errorsOf(src)).toEqual([]);
    expect(editorErrorsOf(src)).toEqual([]);
    const written = compile(
      src.replace('fs() {', 'fs(): vec3 {').replace('u32>) {', 'u32>): vec4 {'),
    );
    const inferred = compile(src);
    expect(inferred.wgsl).toContain('-> @builtin(position) vec4<f32>');
    expect(inferred.wgsl).toContain('-> @location(0) vec3<f32>');
    expect(inferred.wgsl).toBe(written.wgsl);
    expect(inferred.glsl).toEqual(written.glsl);
    expect(hoverAt(src, 'function fs', 9)).toContain('fs(): vec3');
  });

  it('takes a struct value as its result, and a literal the struct its names match', () => {
    const src = `"use typeshade";
${VS_OUT}
@vertex export function vs(vi: builtin<"vertex_index">) {
  const x = f32(vi);
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
@vertex export function vs2(vi: builtin<"vertex_index">) {
  const o: VsOut = { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(vi), 0.) };
  return o;
}
@fragment export function fs(v: VsOut): vec4 {
  return vec4(v.uv, 0., 1.);
}
`;
    expect(errorsOf(src)).toEqual([]);
    expect(editorErrorsOf(src)).toEqual([]);
    expect(compile(src).wgsl).toContain('fn vs(@builtin(vertex_index) vi: u32) -> VsOut {');
    expect(compile(src).wgsl).toContain('fn vs2(@builtin(vertex_index) vi: u32) -> VsOut {');
    expect(hoverAt(src, 'function vs(', 9)).toContain('): VsOut');
    expect(hoverAt(src, 'function vs2', 9)).toContain('): VsOut');
    expect(hoverAt(src, 'uv: vec2(x', 0)).toContain('uv: vec2');
    expect(hoverAt(src, 'fs(v', 3)).toContain('v: VsOut');
  });

  it('finds a struct the program names nowhere else, and never a resource struct', () => {
    const example = exampleSource('loops-over-data')
      .replace('interface Frame {', 'interface Color {\n  color: vec4;\n}\n\ninterface Frame {')
      .replace('function fs(v: VsOut): vec4 {', 'function fs(v: VsOut): Color {')
      .replace(
        'return vec4(ring, fract(n / 7), s, 1);',
        'return { color: vec4(ring, fract(n / 7), s, 1) };',
      );
    expect(example).toContain('): Color {');
    const after = example
      .replace(
        'function vs(vi: builtin<"vertex_index">): VsOut {',
        'function vs(vi: builtin<"vertex_index">) {',
      )
      .replace('function fs(v: VsOut): Color {', 'function fs(v: VsOut) {')
      .replace('while (true) {', 'for (;;) {');
    expect(after).not.toBe(example);
    expect(errorsOf(after)).toEqual([]);
    expect(editorErrorsOf(after)).toEqual([]);
    expect(compile(after).wgsl).toBe(compile(example).wgsl);
    expect(compile(after).glsl).toEqual(compile(example).glsl);
    expect(hoverAt(after, 'function fs', 9)).toContain('fs(v: VsOut): Color');
    const frame = `"use typeshade";
interface Frame { steps: i32; depth: i32 }
declare const frame: uniform<Frame>;
@fragment export function fs() {
  return { steps: frame.steps, depth: 1 };
}
`;
    const refusal =
      'TS8022 Object literal { steps, depth } matches no struct an entry can return, so the ' +
      "entry's result is not known: write the return type.";
    expect(errorsOf(frame)).toEqual([refusal]);
    expect(editorErrorsOf(frame)).toContain(refusal);
  });

  it('says nothing of the literal a refused arrow entry returns as its expression body (change 0140)', () => {
    const src = `"use typeshade";
${VS_OUT}
interface Color { color: location<0, vec4> }
export const vs = vertex((i: builtin<"vertex_index">) => ({ pos: vec4(f32(i), 0., 0., 1.), uv: vec2(0., 0.) }));
export const fs = fragment((v: VsOut) => ({ color: vec4(v.uv, 0., 1.) }));
`;
    const refusals = [
      'TS8028 a stage is an attribute on the function declaration: write "@vertex export function vs(…)", or run "tshc migrate" (change 0130)',
      'TS8028 a stage is an attribute on the function declaration: write "@fragment export function fs(…)", or run "tshc migrate" (change 0130)',
    ];
    expect(errorsOf(src)).toEqual(refusals);
    expect(editorErrorsOf(src)).toEqual(refusals);
    const migrated = migrateSource(src).text;
    expect(errorsOf(migrated)).toEqual([]);
    expect(editorErrorsOf(migrated)).toEqual([]);
    expect(compile(migrated).wgsl).toContain('-> Color {');
    expect(hoverAt(migrated, 'function fs', 9)).toContain('): Color');
  });

  it("refuses a literal two structs match, and keeps a helper's literal on the used struct", () => {
    const helper = `"use typeshade";
interface P { a: f32; b: f32 }
interface Q { a: f32; b: f32 }
function sum(p: P): f32 { return p.a + p.b; }
export function f(x: f32): f32 {
  const o = { a: x, b: 2. };
  return sum(o);
}
`;
    expect(errorsOf(helper)).toEqual([]);
    expect(editorErrorsOf(helper)).toEqual([]);
    expect(compile(helper).eval('f', [1])).toBe(3);
    const entry = `"use typeshade";
interface P { a: location<0, vec4>; b: location<1, vec4> }
interface Q { a: location<0, vec4>; b: location<1, vec4> }
function first(p: P): vec4 { return p.a; }
@fragment export function fs() {
  return { a: first({ a: vec4(1.), b: vec4(0.) }), b: vec4(0.) };
}
`;
    const refusal =
      'TS8022 Object literal { a, b } matches "P" and "Q" alike, so the entry\'s result is not ' +
      'known: write the return type.';
    expect(errorsOf(entry)).toEqual([refusal]);
    expect(editorErrorsOf(entry)).toContain(refusal);
  });

  it('refuses what a written return type cannot say either', () => {
    const nothing = `"use typeshade";
@vertex export function vs(vi: builtin<"vertex_index">) {
  const x = f32(vi);
}
`;
    expect(errorsOf(nothing)).toEqual([
      'TS8020 "vs" is a vertex entry, so it returns the position: a vec4, which is the position on its own, or a struct with a field typed builtin<"position">. It returns nothing.',
    ]);
    const compute = `"use typeshade";
@compute([64]) export function k(gid: builtin<"global_invocation_id">) {
  return f32(gid.x);
}
`;
    const said =
      'TS8021 Entry function "k" is a compute entry, and a compute entry returns nothing (WGSL): it returns f32. Write the value to a storage binding.';
    expect(errorsOf(compute)).toEqual([said]);
    expect(editorErrorsOf(compute)).toContain(said);
  });
});
