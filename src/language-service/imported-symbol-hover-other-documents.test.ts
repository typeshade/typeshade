// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'vitest';
import type { ts } from '../compiler/ts/api/index.js';
import { analyzeSourceFile, createTypeshadeLanguageServiceWith } from './service.js';
import {
  Files,
  compiled,
  errorsOf,
  opened,
  hoverAt,
  bare,
  lines,
  LIB,
} from './imported-symbol-hover-fixtures.js';

describe('what a hover reads of other documents', () => {
  const lib = `"use typeshade";
export interface Light {
  power: f32;
}
export const K = 0.5;
export let frame: u32 = 0;
declare const scene: uniform<Light>;
export { scene };
export namespace Tone {
  export const GAMMA = 2.2;
}
export function g(x: f32): f32 {
  return x + f32(frame) + scene.power + Tone.GAMMA;
}
`;
  const UNUSED = '/p/unused.shade.ts';
  const OTHER = '/p/other.shade.ts';
  const files: Files = {
    [LIB]: lib,
    [UNUSED]: `"use typeshade";
import { K, frame, scene, Tone, g } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  return vec4(g(1.), 0., 0., 1.);
}
`,
    [OTHER]: `"use typeshade";
import { g } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  return vec4(g(2.), 0., 0., 1.);
}
`,
  };

  it('an import the program does not keep: each kind as the declaring document has it', () => {
    expect(errorsOf(files, UNUSED)).toEqual([]);
    expect(compiled(files, UNUSED).wgsl).not.toContain('const K');
    const service = opened(files);
    const imports = (needle: string) => hoverAt(service, files, UNUSED, needle, 0, 'import {');
    expect(imports('K,')).toBe(bare('(alias) const K = 0.5 (f32 or f64 where it is read)'));
    expect(imports('frame,')).toBe(bare('let frame: u32'));
    expect(hoverAt(service, files, LIB, 'frame: u32')).toBe(bare('let frame: u32'));
    expect(imports('scene,')).toBe(
      lines('const scene: Light', 'uniform resource at @group(0) @binding(0)'),
    );
    expect(imports('Tone,')).toBe(bare('(alias) namespace Tone\nimport Tone'));
  });

  it('a binding the program does not keep has no resource line', () => {
    const NOBIND = '/p/nobind.shade.ts';
    const more: Files = {
      ...files,
      [NOBIND]: `"use typeshade";
import { scene, frame, K } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  return vec4(K, 0., 0., 1.);
}
`,
    };
    expect(errorsOf(more, NOBIND)).toEqual([]);
    expect(compiled(more, NOBIND).wgsl).not.toContain('scene');
    const service = opened(more);
    expect(hoverAt(service, more, NOBIND, 'scene,', 0, 'import {')).toBe(
      bare('const scene: Light'),
    );
    expect(compiled(more, NOBIND).wgsl).not.toContain('frame');
    expect(hoverAt(service, more, NOBIND, 'frame,', 0, 'import {')).toBe(bare('let frame: u32'));
    expect(hoverAt(service, more, LIB, 'frame: u32')).toBe(bare('let frame: u32'));
    expect(hoverAt(service, more, LIB, 'scene: uniform')).toBe(
      lines('const scene: Light', 'uniform resource at @group(0) @binding(0)'),
    );
  });

  it('an import the program does not keep analyses the declaring document alone', () => {
    let runs: string[] = [];
    const analyze = (sf: ts.SourceFile, imports?: Parameters<typeof analyzeSourceFile>[1]) => {
      runs.push(sf.fileName);
      return analyzeSourceFile(sf, imports);
    };
    const service = opened(files, createTypeshadeLanguageServiceWith({}, analyze));
    runs = [];
    expect(hoverAt(service, files, UNUSED, 'K,', 0, 'import {')).toBe(
      bare('(alias) const K = 0.5 (f32 or f64 where it is read)'),
    );
    expect(runs).toEqual([UNUSED, LIB]);
  });

  it('a field read in the importing programs needs them to agree', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const slot: Files = {
      [LIB]: `"use typeshade";
export class Slot<T extends f32 | vec3> {
  v: T;
  n: vec2;
}
`,
      [A]: `"use typeshade";
import { Slot } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  const s = new Slot<f32>();
  return vec4(s.v, s.n.x, 0., 1.);
}
`,
      [B]: `"use typeshade";
import { Slot } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  const s = new Slot<vec3>();
  return vec4(s.v.x, s.n.x, 0., 1.);
}
`,
    };
    expect(errorsOf(slot, A)).toEqual([]);
    expect(errorsOf(slot, B)).toEqual([]);
    expect(compiled(slot, A).wgsl).toContain('struct Slot_f32 {');
    expect(compiled(slot, B).wgsl).toContain('struct Slot_vec3 {');
    const service = opened(slot);
    expect(hoverAt(service, slot, LIB, 'v: T')).toBe(
      bare('(property) Slot<T extends f32 | vec3>.v: T extends f32 | vec3'),
    );
    expect(hoverAt(service, slot, LIB, 'n: vec2')).toBe(
      bare('(property) Slot<T extends f32 | vec3>.n: vec2<f32>'),
    );
    service.closeDocument(B);
    expect(hoverAt(service, slot, LIB, 'v: T')).toBe(bare('(property) Slot_f32.v: f32'));
  });
});
