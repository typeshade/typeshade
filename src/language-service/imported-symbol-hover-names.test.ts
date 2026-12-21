// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import {
  Files,
  compiled,
  errorsOf,
  opened,
  hoverAt,
  signaturesAt,
  bare,
  lines,
  LIB,
  MAIN,
  FILES,
} from './imported-symbol-hover-fixtures.js';

describe('the name a hover shows is the one the hovered file writes, never the module’s', () => {
  it('a renamed import, beside declarations of the same names in the importing file', () => {
    const files: Files = {
      [LIB]: `"use typeshade";
export interface Light {
  dir: vec3;
}
export const HALF = 0.5;
export let frame: u32 = 0;
export const tint: override<f32> = 0.85;
declare const scene: uniform<Light>;
export { scene };
export function shade(n: vec3, k: f32): f32 {
  n = n * k;
  return n.x;
}
`,
      [MAIN]: `"use typeshade";
import { Light as L, HALF as H, frame as fr, tint as tn, scene as sc, shade as s } from "./lib.shade.ts";
interface Light {
  dir: vec4;
}
const HALF = vec2(0.5, 0.5);
const frame = 2.;
function shade(n: vec4): f32 {
  return n.w;
}
@fragment
export function fs(): vec4 {
  let far: L = { dir: vec3(0., 0., 1.) };
  const near: Light = { dir: vec4(0., 0., 1., 1.) };
  const a = s(far.dir, H) + f32(fr) * tn + sc.dir.x;
  return vec4(a, shade(near.dir), HALF.x, frame);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('struct lib_Light {');
    expect(wgsl).toContain('  dir: vec3<f32>,');
    expect(wgsl).toContain('const lib_HALF: f32 = 0.5;');
    expect(wgsl).toContain('var<private> lib_frame: u32 = 0u;');
    expect(wgsl).toContain('override tint: f32 = 0.85;');
    expect(wgsl).toContain('@group(0) @binding(0) var<uniform> scene: lib_Light;');
    expect(wgsl).toContain('fn lib_shade(n: vec3<f32>, k: f32) -> f32 {');
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    expect(at('far.dir', 4)).toBe(bare('(property) L.dir: vec3<f32>'));
    expect(at('far: L')).toBe(bare('let far: L'));
    expect(at(', H)', 2)).toBe(bare('const H: f32'));
    expect(at('fr)')).toBe(bare('let fr: u32'));
    expect(at('tn +')).toBe(bare('const tn: f32'));
    expect(at('sc.dir')).toBe(lines('const sc: L', 'uniform resource at @group(0) @binding(0)'));
    expect(at('s(far')).toBe(bare('function s(n: vec3<f32>, k: f32): f32'));
    expect(signaturesAt(service, files, MAIN, '= s(')).toEqual([
      's(n: vec3<f32>, k: f32): f32'.replace('vec3<f32>', 'vec3'),
    ]);
    expect(hoverAt(service, files, LIB, 'HALF = ')).toBe(
      bare('const HALF = 0.5 (f32 or f64 where it is read)'),
    );
    expect(hoverAt(service, files, LIB, 'shade(n')).toBe(
      bare('function shade(n: vec3<f32>, k: f32): f32'),
    );
    expect(hoverAt(service, files, LIB, 'dir: vec3;')).toBe(
      bare('(property) Light.dir: vec3<f32>'),
    );
    expect(at('near.dir', 5)).toBe(bare('(property) Light.dir: vec4<f32>'));
    expect(at('near: Light')).toBe(bare('const near: Light'));
    expect(at('HALF.x')).toBe(bare('const HALF: vec2<f32>'));
    expect(at('frame);')).toBe(bare('const frame: f32'));
    expect(at('shade(near')).toBe(bare('function shade(n: vec4<f32>): f32'));
  });

  it('a name the linker generated shows nowhere in a hover: a type, a parameter, a struct', () => {
    const files: Files = {
      [LIB]: `"use typeshade";
export interface Light {
  power: f32;
}
export interface Scene {
  key: Light;
  all: array<Light, 2>;
}
export const K = 0.25;
export const DEF: Light = { power: 1. };
declare const one: uniform<Light>;
export { one };
export function lum(l: Light, scale: f32): f32 {
  return l.power * scale * K;
}
export function mk(): Light {
  return { power: K };
}
export function third(K: f32): f32 {
  return K / 3.;
}
`,
      [MAIN]: `"use typeshade";
import { Scene, DEF, one, lum, mk, third } from "./lib.shade.ts";
interface Light {
  c: f32;
}
const K = 2.;
function inner(third: f32): f32 {
  return third * K;
}
@fragment
export function fs(): vec4 {
  const mine: Light = { c: 1. };
  const made = mk();
  const sc: Scene = { key: made, all: [mk(), mk()] };
  const a = lum(sc.key, K) + third(1.) + lum(sc.all[0], 1.) + inner(mine.c);
  return vec4(a, DEF.power, one.power, 1.);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('struct lib_Light {');
    expect(wgsl).toContain('const lib_K: f32 = 0.25;');
    expect(wgsl).toMatch(/fn lum\w*\(l: ptr<function, lib_Light>, scale: f32\) -> f32 \{/);
    expect(wgsl).toContain('  key: lib_Light,');
    expect(wgsl).toContain('fn inner(main_third: f32) -> f32 {');
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    const texts = [
      [at('lum(sc.key'), 'function lum(l: Light, scale: f32): f32'],
      [at('mk()'), 'function mk(): Light'],
      [at('third(1.)'), 'function third(K: f32): f32'],
      [at('DEF.power'), 'const DEF: Light'],
      [at('made = '), 'const made: Light'],
      [at('sc.key', 3), '(property) Scene.key: Light'],
      [at('sc.all', 3), '(property) Scene.all: array<Light, 2>'],
      [at('mine: Light'), 'const mine: Light'],
      [at('inner(mine'), 'function inner(third: f32): f32'],
    ] as const;
    for (const [hover, text] of texts) expect(hover).toBe(bare(text));
    expect(at('one.power')).toBe(
      lines('const one: Light', 'uniform resource at @group(0) @binding(0)'),
    );
    for (const [hover] of texts) expect(hover).not.toMatch(/lib_|main_/);
    expect(hoverAt(service, files, LIB, 'lum(l')).toBe(
      bare('function lum(l: Light, scale: f32): f32'),
    );
    expect(hoverAt(service, files, LIB, 'third(K')).toBe(bare('function third(K: f32): f32'));
  });

  it('a file named as the struct it declares: the linker’s prefix is the struct’s own name', () => {
    const NAMED = '/p/Light.shade.ts';
    const files: Files = {
      [NAMED]: `"use typeshade";
export interface Light {
  power: f32;
}
export function glow(l: Light): f32 {
  return l.power;
}
`,
      [MAIN]: `"use typeshade";
import { glow } from "./Light.shade.ts";
interface Light {
  c: f32;
}
@fragment
export function fs(): vec4 {
  const own: Light = { c: 1. };
  return vec4(glow({ power: own.c }), 0., 0., 1.);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    expect(compiled(files, MAIN).wgsl).toContain('struct Light_Light {');
    const service = opened(files);
    expect(hoverAt(service, files, MAIN, 'glow(', 0, 'fs()')).toBe(
      bare('function glow(l: Light): f32'),
    );
    expect(hoverAt(service, files, MAIN, 'power:', 0, 'fs()')).toBe(
      bare('(property) Light.power: f32'),
    );
  });

  it('an imported file that is not open is read through the host', () => {
    const files: Files = { [LIB]: FILES[LIB]!, [MAIN]: FILES[MAIN]! };
    const service = createTypeshadeLanguageService({ readDocument: (uri) => files[uri] });
    service.openDocument(MAIN, files[MAIN]!);
    expect(hoverAt(service, files, MAIN, 'HALF }', 0, 'fs()')).toBe(bare('const HALF: f32'));
    expect(hoverAt(service, files, MAIN, 'scene.power', 0, 'fs()')).toBe(
      lines('const scene: Light', 'uniform resource at @group(0) @binding(0)'),
    );
  });

  it('a field no program lowers keeps TypeScript’s quick info', () => {
    const alone = createTypeshadeLanguageService();
    alone.openDocument(LIB, FILES[LIB]!);
    expect(hoverAt(alone, FILES, LIB, 'a: vec2;')).toBe(bare('(property) a: vec2'));
    alone.openDocument(MAIN, FILES[MAIN]!);
    expect(hoverAt(alone, FILES, LIB, 'a: vec2;')).toBe(bare('(property) Pair.a: vec2<f32>'));
  });
});

describe('an import the hovered file’s program does not keep', () => {
  const files: Files = {
    [LIB]: `"use typeshade";
export const K = 0.5;
export const J: u32 = 3;
export function g(a: f32): f32 {
  a = a + 1.;
  return a;
}
`,
    [MAIN]: `"use typeshade";
import { K, J, g } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  return vec4(f32(J), 0., 0., 1.);
}
`,
  };

  it('reads the declaring document’s own program, when that document is open', () => {
    expect(errorsOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('const J: u32 = 3u;');
    expect(wgsl).not.toContain('const K');
    expect(wgsl).not.toContain('fn g(');
    expect(compiled(files, LIB).wgsl).toContain('const K: f32 = 0.5;');
    const service = opened(files);
    const inImport = (needle: string) => hoverAt(service, files, MAIN, needle, 0, 'import {');
    expect(inImport('K,')).toBe(bare('(alias) const K = 0.5 (f32 or f64 where it is read)'));
    expect(inImport('g }')).toBe(bare('function g(a: f32): f32'));
    expect(inImport('J,')).toBe(bare('const J: u32'));
    expect(hoverAt(service, files, LIB, 'K = ')).toBe(
      bare('const K = 0.5 (f32 or f64 where it is read)'),
    );
  });

  it('keeps TypeScript’s quick info when the declaring document is not open', () => {
    const service = createTypeshadeLanguageService({ readDocument: (uri) => files[uri] });
    service.openDocument(MAIN, files[MAIN]!);
    expect(hoverAt(service, files, MAIN, 'K,', 0, 'import {')).toBe(
      bare('(alias) const K: 0.5\nimport K'),
    );
    expect(hoverAt(service, files, MAIN, 'J,', 0, 'import {')).toBe(bare('const J: u32'));
  });
});
