// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import {
  Files,
  compiled,
  errorsOf,
  opened,
  hoverAt,
  signaturesAt,
  bare,
  LIB,
  MAIN,
} from './imported-symbol-hover-fixtures.js';

describe('a struct reads by the name of its declaration, never by a part of a text', () => {
  it('two files declare one name, and the importing file gives one of them a name of its own', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const files: Files = {
      [A]: `"use typeshade";
export interface Params {
  gain: f32;
}
export function amp(p: Params): f32 {
  return p.gain;
}
`,
      [B]: `"use typeshade";
export interface Params {
  hue: f32;
}
export const DEF: Params = { hue: 0.5 };
export function tint(p: Params): f32 {
  return p.hue;
}
`,
      [MAIN]: `"use typeshade";
import { Params as P, amp } from "./a.shade.ts";
import { tint, DEF } from "./b.shade.ts";
@fragment
export function fs(): vec4 {
  const mine: P = { gain: 2. };
  return vec4(amp(mine), tint(DEF), DEF.hue, mine.gain);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('struct b_Params {');
    expect(wgsl).toMatch(/fn tint\(p: (ptr<function, )?b_Params>?\) -> f32/);
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    expect(at('amp(mine')).toBe(bare('function amp(p: P): f32'));
    expect(at('mine.gain', 5)).toBe(bare('(property) P.gain: f32'));
    expect(at('tint(DEF')).toBe(bare('function tint(p: Params): f32'));
    expect(at('DEF)')).toBe(bare('const DEF: Params'));
    expect(at('DEF.hue', 4)).toBe(bare('(property) Params.hue: f32'));
  });

  it('two files of one stem: the second generated name has a number, and none shows', () => {
    const A = '/p/a/lib.shade.ts';
    const B = '/p/b/lib.shade.ts';
    const files: Files = {
      [A]: `"use typeshade";
export interface Light {
  p: f32;
}
export function fa(l: Light): f32 {
  return l.p;
}
`,
      [B]: `"use typeshade";
export interface Light {
  q: f32;
}
export function fb(l: Light): f32 {
  return l.q;
}
`,
      [MAIN]: `"use typeshade";
import { fa } from "./a/lib.shade.ts";
import { fb } from "./b/lib.shade.ts";
interface Light {
  c: f32;
}
@fragment
export function fs(): vec4 {
  const m: Light = { c: 1. };
  return vec4(fa({ p: 1. }), fb({ q: 2. }), m.c, 1.);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('struct lib_Light {');
    expect(wgsl).toContain('struct lib_Light_2 {');
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    expect(at('fa(')).toBe(bare('function fa(l: Light): f32'));
    expect(at('fb(')).toBe(bare('function fb(l: Light): f32'));
    expect(at('q: 2.')).toBe(bare('(property) Light.q: f32'));
    expect(at('m.c', 2)).toBe(bare('(property) Light.c: f32'));
  });

  it('an author’s own names that hold a generated name or an alias as a part are not changed', () => {
    const files: Files = {
      [LIB]: `"use typeshade";
export interface Light {
  power: f32;
}
export interface Light_Info {
  Light: Light;
  Light_count: i32;
}
export const K = 0.25;
export const HALF = 0.5;
export function mk_Light(Light: f32): Light {
  return { power: Light * K };
}
`,
      [MAIN]: `"use typeshade";
import { Light as L, Light_Info, mk_Light, HALF as Light } from "./lib.shade.ts";
interface Cfg {
  lib_Light_gain: f32;
  my_lib_K: f32;
}
const K = 2.;
function use_lib_Light_now(lib_K_x: f32, L_y: L): f32 {
  return lib_K_x * K + L_y.power;
}
@fragment
export function fs(): vec4 {
  const cfg: Cfg = { lib_Light_gain: 1., my_lib_K: 2. };
  const info: Light_Info = { Light: mk_Light(1.), Light_count: 1 };
  const lib_K_local = cfg.lib_Light_gain + cfg.my_lib_K;
  const L_local = use_lib_Light_now(lib_K_local, info.Light) * Light;
  return vec4(L_local, f32(info.Light_count), 0., 1.);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('const lib_K: f32 = 0.25;');
    expect(wgsl).toContain('  lib_Light_gain: f32,');
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    expect(at('cfg.lib_Light_gain', 4)).toBe(bare('(property) Cfg.lib_Light_gain: f32'));
    expect(at('cfg.my_lib_K', 4)).toBe(bare('(property) Cfg.my_lib_K: f32'));
    expect(at('lib_K_local =')).toBe(bare('const lib_K_local: f32'));
    expect(at('L_local =')).toBe(bare('const L_local: f32'));
    expect(at('use_lib_Light_now(')).toBe(
      bare('function use_lib_Light_now(lib_K_x: f32, L_y: L): f32'),
    );
    expect(at('mk_Light(')).toBe(bare('function mk_Light(Light: f32): L'));
    expect(at('info: Light_Info')).toBe(bare('const info: Light_Info'));
    expect(at('info.Light)', 5)).toBe(bare('(property) Light_Info.Light: L'));
    expect(at('info.Light_count', 5)).toBe(bare('(property) Light_Info.Light_count: i32'));
    expect(at('* Light;', 2)).toBe(bare('const Light: f32'));
  });

  it('a re-export under another name: the importing file’s name for the struct', () => {
    const MIDDLE = '/p/mid.shade.ts';
    const files: Files = {
      [LIB]: `"use typeshade";
export interface Light {
  dir: vec3;
}
export function lum(l: Light): f32 {
  return l.dir.x;
}
`,
      [MIDDLE]: `"use typeshade";
export { Light as Lamp, lum } from "./lib.shade.ts";
`,
      [MAIN]: `"use typeshade";
import { Lamp, lum } from "./mid.shade.ts";
@fragment
export function fs(): vec4 {
  const a: Lamp = { dir: vec3(1., 0., 0.) };
  return vec4(lum(a), a.dir.y, 0., 1.);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    expect(compiled(files, MAIN).wgsl).toContain('struct Light {');
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    expect(at('lum(a')).toBe(bare('function lum(l: Lamp): f32'));
    expect(signaturesAt(service, files, MAIN, 'lum(')).toEqual(['lum(l: Lamp): f32']);
    expect(at('a: Lamp')).toBe(bare('const a: Lamp'));
    expect(at('a.dir', 2)).toBe(bare('(property) Lamp.dir: vec3<f32>'));
    expect(hoverAt(service, files, LIB, 'lum(l')).toBe(bare('function lum(l: Light): f32'));
  });

  it('one name for a struct applies wherever the struct stands; two names give the declared one', () => {
    const lib = `"use typeshade";
export interface Light {
  power: f32;
}
export interface L {
  other: f32;
}
export const DEF: Light = { power: 1. };
export function lum(l: Light): f32 {
  return l.power;
}
export function both(a: Light, b: L): f32 {
  return a.power + b.other;
}
`;
    const body = `
@fragment
export function fs(): vec4 {
  return vec4(lum(DEF), both(DEF, { other: 1. }), 0., 1.);
}
`;
    const ONCE = '/p/once.shade.ts';
    const TWICE = '/p/twice.shade.ts';
    const UNUSED = '/p/unused.shade.ts';
    const files: Files = {
      [LIB]: lib,
      [ONCE]: `"use typeshade";\nimport { Light as L, lum, both, DEF } from "./lib.shade.ts";${body}`,
      [TWICE]: `"use typeshade";\nimport { Light, Light as L, Light as M, lum, both, DEF } from "./lib.shade.ts";${body}`,
      [UNUSED]: `"use typeshade";\nimport { Light as L, lum, DEF } from "./lib.shade.ts";
@fragment
export function fs(): vec4 {
  const mine: L = { power: 1. };
  return vec4(mine.power, 0., 0., 1.);
}
`,
    };
    for (const name of [ONCE, TWICE, UNUSED]) expect(errorsOf(files, name), name).toEqual([]);
    expect(compiled(files, ONCE).wgsl).toMatch(/fn both\(a: (ptr<function, )?Light>?, b: /);
    const service = opened(files);
    const at = (name: string, needle: string) => hoverAt(service, files, name, needle, 0, 'fs()');
    expect(at(ONCE, 'lum(DEF')).toBe(bare('function lum(l: L): f32'));
    expect(at(ONCE, 'DEF)')).toBe(bare('const DEF: L'));
    expect(at(ONCE, 'both(')).toBe(bare('function both(a: L, b: L): f32'));
    expect(at(TWICE, 'lum(DEF')).toBe(bare('function lum(l: Light): f32'));
    expect(at(TWICE, 'DEF)')).toBe(bare('const DEF: Light'));
    expect(at(TWICE, 'both(')).toBe(bare('function both(a: Light, b: L): f32'));
    const imports = (needle: string) => hoverAt(service, files, UNUSED, needle, 0, 'import {');
    expect(imports('DEF }')).toBe(bare('const DEF: L'));
    expect(imports('lum,')).toBe(bare('function lum(l: L): f32'));
    expect(hoverAt(service, files, LIB, 'lum(l')).toBe(bare('function lum(l: Light): f32'));
    expect(hoverAt(service, files, LIB, 'DEF: Light')).toBe(bare('const DEF: Light'));
  });
});
