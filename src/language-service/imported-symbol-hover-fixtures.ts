import { expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { keepHelpers } from '../core/testing/keep-helpers.js';
import { type TypeshadeLanguageService, createTypeshadeLanguageService } from './service.js';

export type Files = Readonly<Record<string, string>>;

export const compiled = (files: Files, entry: string) =>
  keepHelpers(compile)(files[entry]!, { fileName: entry, readDocument: (name) => files[name] });

export const errorsOf = (files: Files, entry: string): string[] =>
  compiled(files, entry)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${String(d.code)} ${d.message}`);

export const opened = (
  files: Files,
  service: TypeshadeLanguageService = createTypeshadeLanguageService(),
) => {
  for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
  return service;
};

export const hoverAt = (
  service: TypeshadeLanguageService,
  files: Files,
  name: string,
  needle: string,
  skip = 0,
  from = '',
): string => {
  const text = files[name]!;
  const at = text.indexOf(needle, text.indexOf(from));
  expect(at, `"${needle}" is in ${name}`).toBeGreaterThanOrEqual(0);
  return service.getHover(name, service.positionAt(name, at + skip))?.contents ?? '';
};

export const signaturesAt = (
  service: TypeshadeLanguageService,
  files: Files,
  name: string,
  needle: string,
): string[] => {
  const at = files[name]!.indexOf(needle);
  expect(at, `"${needle}" is in ${name}`).toBeGreaterThanOrEqual(0);
  const help = service.getSignatureHelp(name, service.positionAt(name, at + needle.length));
  return (help?.signatures ?? []).map((s) => s.label);
};

export const bare = (signature: string): string => `\`\`\`ts\n${signature}\n\`\`\``;

export const lines = (signature: string, ...each: string[]): string =>
  [bare(signature), ...each].join('\n\n');

export const LIB = '/p/lib.shade.ts';

export const MAIN = '/p/main.shade.ts';

export const DECLARATIONS = `
export interface Light {
  dir: vec3;
  power: f32;
}
export type Pair = { a: vec2; b: f32 };
export class Ray {
  origin: vec3;
  t: f32;
  reach(k: f32): f32 {
    return this.t * k;
  }
  get far(): f32 {
    return this.t * 2.;
  }
  static unit(): f32 {
    return 1.;
  }
}
export function shade(n: vec3, steps: i32): f32 {
  let acc = 0.;
  for (let i = 0; i < steps; i++) acc += n.x;
  return acc;
}
export class Cell {
  x: f32;
}
export function bump(v: Cell, w: Cell, k: f32): void {
  v.x = v.x + k;
  w.x = k;
}
export function twice<T extends f32 | vec3>(x: T): T {
  return x;
}
export const HALF = 0.5;
export const AXIS = vec3(0., 1., 0.);
export let frame: u32 = 0;
export const tint: override<f32> = 0.85;
declare const scene: uniform<Light>;
declare const data: storage<array<f32>>;
export { scene, data };
export namespace Tone {
  export const GAMMA = 2.2;
  export function map(x: f32): f32 {
    return x / (1. + x);
  }
}
export enum Mode {
  Flat,
  Lit,
}
`;

export const uses = (q: string): string => `
@fragment
export function fs(): vec4 {
  const l: ${q}Light = { dir: ${q}AXIS, power: ${q}HALF };
  const w: ${q}Pair = { a: vec2(1., 0.), b: 1. };
  const r = new ${q}Ray();
  let a = ${q}shade(l.dir, 2) * ${q}tint;
  const ca = new ${q}Cell();
  const cb = new ${q}Cell();
  ${q}bump(ca, cb, 2.);
  const c = ${q}twice(a) + cb.x + r.t + r.origin.x;
  const d = r.reach(1.) + r.far + ${q}Ray.unit() + ${q}Tone.GAMMA + ${q}Tone.map(1.);
  const m: ${q}Mode = ${q}Mode.Lit;
  const e = ${q}scene.power + f32(${q}frame) + ${q}data[0] + f32(m);
  return vec4(a + c, w.a.x + w.b, d + e, l.power);
}
`;

export const NAMES =
  'Light, Pair, Ray, Cell, shade, bump, twice, HALF, AXIS, frame, tint, scene, data, Tone, Mode';

export const ONE = '/p/one.shade.ts';

export const MID = '/p/mid.shade.ts';

export const VIA = '/p/via.shade.ts';

export const NS = '/p/ns.shade.ts';

export const FILES: Files = {
  [ONE]: `"use typeshade";${DECLARATIONS}${uses('')}`,
  [LIB]: `"use typeshade";${DECLARATIONS}`,
  [MAIN]: `"use typeshade";\nimport { ${NAMES} } from "./lib.shade.ts";${uses('')}`,
  [MID]: `"use typeshade";\nexport { ${NAMES} } from "./lib.shade.ts";\n`,
  [VIA]: `"use typeshade";\nimport { ${NAMES} } from "./mid.shade.ts";${uses('')}`,
  [NS]: `"use typeshade";\nimport * as lib from "./lib.shade.ts";${uses('lib.')}`,
};
