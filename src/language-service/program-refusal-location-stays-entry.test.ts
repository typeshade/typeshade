// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/). It also holds Rules 12.4 and

import { describe, it, expect } from 'bun:test';
import {
  Files,
  Said,
  IO,
  B,
  compilerSays,
  opened,
  editorSays,
  VS,
  NO_LOCATION,
  refused,
} from './program-refusal-location-fixtures.js';
import { check, bothSay } from '../cli/program-refusal-location-fixtures.js';

describe('what does not move (#1186)', () => {
  it('a program of one file keeps the diagnostic on the field, with no related site', () => {
    const files: Files = {
      [B]: `"use typeshade";
interface FsIn {
  n: vec3;
  uv: vec2;
}
${VS}@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`,
    };
    bothSay(files, { [B]: [{ ...NO_LOCATION, at: 'n: vec3;', related: [] }] });
  });
  it('a generic function of the entry file keeps the diagnostic in its body', () => {
    const files: Files = {
      [B]: `"use typeshade";
interface P {
  a: f32;
}
function same<T>(a: T, b: T): bool {
  return a === b;
}
${VS}@fragment
export function fs(v: VsOut): vec4 {
  const p: P = { a: v.uv.x };
  return vec4(same(p, p) ? 1. : 0., 0., v.uv);
}
`,
    };
    bothSay(files, { [B]: [refused('a === b', [])] });
  });
  it('a mistake of the imported file itself stays in that file, in both halves', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface S {
  a: f32;
  b: Foo;
}
`,
      [B]: `"use typeshade";
import { S } from "./io.shade.ts";
${VS}declare const u: uniform<S>;
@fragment
export function fs(v: VsOut): vec4 {
  return vec4(u.a, v.uv, 1.);
}
`,
    };
    const unknown: Said = {
      code: 'TS8002',
      message:
        'Unknown type "Foo". Declare it in this file, or import it from another shader module.',
      file: 'io.shade.ts',
      at: 'Foo',
      related: [],
    };
    bothSay(files, { [IO]: [unknown], [B]: [unknown] });
  });
  it("an imported declaration whose export the linked program drops is the file's own mistake", () => {
    const LIB = '/p/lib.shade.ts';
    const twice = 'export function lum(c: vec3): f32 {\n  return c.x;\n}\n';
    const files: Files = {
      [LIB]: `"use typeshade";\n${twice}${twice.replace('c.x', 'c.y')}`,
      [B]: `"use typeshade";
import { lum } from "./lib.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(lum(vec3(v.uv, 0.)), 0., 0., 1.);
}
`,
    };
    const own = compilerSays(files, LIB);
    expect(own.map((d) => [d.code, d.message, d.file])).toEqual([
      ['TS8023', 'Duplicate function "lum".', 'lib.shade.ts'],
    ]);
    const inProgram = compilerSays(files, B);
    expect(inProgram.map((d) => [d.code, d.file, d.related])).toEqual([
      ['TS8023', 'lib.shade.ts', []],
    ]);
    expect(own[0]!.at.endsWith(inProgram[0]!.at)).toBe(true);
    const service = opened(files);
    expect(editorSays(service, files, B)).toEqual([]);
    expect(
      editorSays(service, files, LIB)
        .filter((d) => d.code.startsWith('TS8'))
        .map((d) => d.code),
    ).toEqual(['TS8023']);
    const ran = check(files);
    expect(ran.status).toBe(1);
    expect(ran.text.match(/ - error TS8/g)).toHaveLength(1);
  });
  const LIB = '/p/lib.shade.ts';
  const ASYNC = (prefix: string): string =>
    `"use typeshade";\n${prefix}async function lum(c: vec3): f32 {\n  return c.x;\n}\n`;
  const TWICE = (prefix: string): string =>
    `"use typeshade";\nexport function lum(c: vec3): f32 {\n  return c.x;\n}\n` +
    `${prefix}function lum(c: vec3): f32 {\n  return c.y;\n}\n`;
  const WRITTEN: readonly (readonly [string, string, string])[] = [
    ['a block comment after export', ASYNC('export /* keep */ '), 'TS8013'],
    ['a line comment after export', ASYNC('export // keep\n'), 'TS8013'],
    ['a JSDoc after export', ASYNC('export /** doc */ '), 'TS8013'],
    ['a block comment after export, a duplicate', TWICE('export /* c */ '), 'TS8023'],
    ['a JSDoc on its own line after export, a duplicate', TWICE('export\n/** doc */\n'), 'TS8023'],
    ['export default, a duplicate', TWICE('export default '), 'TS8023'],
  ];
  for (const [name, lib, code] of WRITTEN) {
    it(`${name}: the imported file's own mistake, reported once, in that file`, () => {
      const files: Files = {
        [LIB]: lib,
        [B]: `"use typeshade";
import { lum } from "./lib.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(lum(vec3(v.uv, 0.)), 0., 0., 1.);
}
`,
      };
      const own = compilerSays(files, LIB).filter((d) => d.code === code);
      expect(own.map((d) => d.file)).toEqual(['lib.shade.ts']);
      const inProgram = compilerSays(files, B).filter((d) => d.code === code);
      expect(inProgram.map((d) => [d.file, d.related])).toEqual([['lib.shade.ts', []]]);
      expect(own[0]!.at.endsWith(inProgram[0]!.at)).toBe(true);
      const service = opened(files);
      expect(editorSays(service, files, B).filter((d) => d.code.startsWith('TS8'))).toEqual([]);
      const ran = check(files);
      expect(ran.status).toBe(1);
      expect(ran.text.match(new RegExp(` - error ${code}:`, 'g'))).toHaveLength(1);
      expect(ran.text.split('\n').filter((line) => line.startsWith('b.shade.ts:'))).toEqual([]);
    });
  }
});
