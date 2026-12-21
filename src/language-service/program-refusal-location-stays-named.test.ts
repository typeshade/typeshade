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
  SAME,
  USES,
} from './program-refusal-location-fixtures.js';
import { check, bothSay } from '../cli/program-refusal-location-fixtures.js';

describe('what does not move (#1186)', () => {
  const LIB = '/p/lib.shade.ts';
  const TWICE = (prefix: string): string =>
    `"use typeshade";\nexport function lum(c: vec3): f32 {\n  return c.x;\n}\n` +
    `${prefix}function lum(c: vec3): f32 {\n  return c.y;\n}\n`;
  const USER = (imports: string, own = '', call = 'l2'): string => `"use typeshade";
import { ${imports} } from "./lib.shade.ts";
${own}${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(${call}(vec3(v.uv, 0.)), 0., 0., 1.);
}
`;
  const ASYNC_LUM = `"use typeshade";\nexport async function lum(c: vec3): f32 {\n  return c.x;\n}\n`;
  const ASYNC_SAID =
    '"lum" is async, and a shader function runs to completion in one call: there is no event loop to wait on. Remove "async" and each "await".';
  const NAMED: readonly (readonly [string, Files, string, string])[] = [
    ['an alias', { [LIB]: ASYNC_LUM, [B]: USER('lum as l2') }, 'TS8013', ASYNC_SAID],
    [
      'an alias, a duplicate',
      { [LIB]: TWICE('export '), [B]: USER('lum as l2') },
      'TS8023',
      'Duplicate function "lum".',
    ],
    [
      'an alias, and a declaration of the same name in the importing file',
      {
        [LIB]: ASYNC_LUM,
        [B]: USER('lum as l2', 'function lum(c: vec3): f32 {\n  return l2(c) * 2.;\n}\n', 'lum'),
      },
      'TS8013',
      ASYNC_SAID,
    ],
    [
      'a declaration of the same name in the importing file, a duplicate',
      {
        [LIB]: `${TWICE('export ')}export function lum2(c: vec3): f32 {\n  return lum(c);\n}\n`,
        [B]: USER('lum2', 'function lum(c: vec3): f32 {\n  return lum2(c);\n}\n', 'lum'),
      },
      'TS8023',
      'Duplicate function "lum".',
    ],
  ];
  for (const [name, files, code, message] of NAMED) {
    it(`${name}: once, in the imported file, in the words it writes`, () => {
      const own = compilerSays(files, LIB).filter((d) => d.code === code);
      expect(own.map((d) => [d.file, d.message])).toEqual([['lib.shade.ts', message]]);
      const inProgram = compilerSays(files, B).filter((d) => d.code === code);
      expect(inProgram.map((d) => [d.file, d.message, d.related])).toEqual([
        ['lib.shade.ts', message, []],
      ]);
      const service = opened(files);
      expect(editorSays(service, files, B).filter((d) => d.code.startsWith('TS8'))).toEqual([]);
      const ran = check(files);
      expect(ran.status).toBe(1);
      expect(ran.text.match(new RegExp(` - error ${code}:`, 'g'))).toHaveLength(1);
      expect(ran.text).not.toContain('lib_');
    });
  }
  const NON_ASCII: readonly (readonly [string, Files, string, string, string])[] = [
    [
      'an own mistake of a function named lümen',
      {
        [LIB]: `"use typeshade";\nexport async function lümen(c: f32): f32 {\n  return c;\n}\n`,
        [B]: `"use typeshade";
import { lümen as l2 } from "./lib.shade.ts";
function lümen(c: f32): f32 {
  return c * 3.;
}
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(l2(v.uv.x) * lümen(1.), 0., v.uv);
}
`,
      },
      'TS8013',
      'lib.shade.ts',
      '"lümen" is async, and a shader function runs to completion in one call: there is no event loop to wait on. Remove "async" and each "await".',
    ],
    [
      'a struct named Größe that an entry gives no location',
      {
        [LIB]: `"use typeshade";\nexport interface Größe {\n  n: vec3;\n  uv: vec2;\n}\n`,
        [B]: `"use typeshade";
import { Größe as G2 } from "./lib.shade.ts";
interface Größe {
  k: f32;
}
declare const u: uniform<Größe>;
${VS}@fragment
export function fs(v: G2): vec4 {
  return vec4(v.n * u.k, v.uv.x);
}
`,
      },
      'TS8010',
      'b.shade.ts',
      '"Größe.n" has no location and the vertex results give "n" none: write location<n, T> on it.',
    ],
    [
      'a type mismatch that names Größe',
      {
        [LIB]: `"use typeshade";
export interface Größe {
  a: f32;
}
export function mk(x: f32): Größe {
  const p: Größe = { a: x };
  return p + 1.;
}
`,
        [B]: `"use typeshade";
import { mk } from "./lib.shade.ts";
interface Größe {
  z: f32;
}
declare const u: uniform<Größe>;
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(mk(v.uv.x).a * u.z, 0., v.uv);
}
`,
      },
      'TS8003',
      'lib.shade.ts',
      'Type mismatch: cannot + Größe and f32. Types must match.',
    ],
  ];
  for (const [name, files, code, file, message] of NON_ASCII) {
    it(`${name}: once, in ${file}, in the words its file writes`, () => {
      const inProgram = compilerSays(files, B).filter((d) => d.code === code);
      expect(inProgram.map((d) => [d.file, d.message])).toEqual([[file, message]]);
      const service = opened(files);
      const shown = [B, LIB].flatMap((uri) =>
        editorSays(service, files, uri).filter((d) => d.code === code),
      );
      expect(shown.map((d) => [d.file, d.message])).toEqual([[file, message]]);
      const ran = check(files);
      expect(ran.status).toBe(1);
      expect(ran.text.match(new RegExp(` - error ${code}:`, 'g'))).toHaveLength(1);
      expect(ran.text).not.toContain('lib_');
    });
  }
  it("a binding's type is a use: a field of an imported struct no binding of its file holds", () => {
    const files: Files = {
      [LIB]: `"use typeshade";\nexport interface Lum {\n  a: f32;\n  s: string;\n}\n`,
      [B]: `"use typeshade";
import { Lum } from "./lib.shade.ts";
declare const u: uniform<Lum>;
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(u.a, 0., v.uv);
}
`,
    };
    const said = compilerSays(files, B).filter((d) => d.code === 'TS8002');
    expect(said.map((d) => [d.file, d.at, d.related])).toEqual([
      ['b.shade.ts', 'Lum', ['lib.shade.ts: string']],
    ]);
    expect(compilerSays(files, LIB)).toEqual([]);
    const service = opened(files);
    expect(editorSays(service, files, B).filter((d) => d.code === 'TS8002')).toEqual(said);
    expect(editorSays(service, files, LIB).filter((d) => d.code.startsWith('TS8'))).toEqual([]);
    const ran = check(files);
    expect(ran.status).toBe(1);
    expect(ran.text).toContain('b.shade.ts:3:26 - error TS8002:');
  });
  it('the same mistake in both files: once in each, each in its own words', () => {
    const files: Files = {
      [LIB]: ASYNC_LUM,
      [B]: `"use typeshade";
import { lum as l2 } from "./lib.shade.ts";
export async function lum(c: vec3): f32 {
  return l2(c);
}
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(lum(vec3(v.uv, 0.)), 0., 0., 1.);
}
`,
    };
    const said = (list: readonly Said[]): string[][] =>
      list.filter((d) => d.code === 'TS8013').map((d) => [d.file, d.message]);
    expect(said(compilerSays(files, LIB))).toEqual([['lib.shade.ts', ASYNC_SAID]]);
    expect(said(compilerSays(files, B))).toEqual([
      ['lib.shade.ts', ASYNC_SAID],
      ['b.shade.ts', ASYNC_SAID],
    ]);
    const service = opened(files);
    expect(said(editorSays(service, files, B))).toEqual([['b.shade.ts', ASYNC_SAID]]);
    expect(said(editorSays(service, files, LIB))).toEqual([['lib.shade.ts', ASYNC_SAID]]);
    const ran = check(files);
    expect(ran.text.match(/ - error TS8013:/g)).toHaveLength(2);
    expect(ran.text).not.toContain('lib_');
  });
  it('a mistake in the body of an imported generic function stays in that file, once', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export function id<T>(x: T): T {
  let y: f32 = nope;
  return x;
}
`,
      [B]: `"use typeshade";
import { id } from "./io.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(id(1.), 0., v.uv);
}
`,
    };
    const unknown: Said = {
      code: 'TS8022',
      message: 'Unknown identifier "nope".',
      file: 'io.shade.ts',
      at: 'nope',
      related: [],
    };
    bothSay(files, { [IO]: [unknown], [B]: [unknown] });
  });
  it('the diagnostics of the entry file are in document order after a refusal moved', () => {
    const files: Files = {
      [IO]: SAME,
      [B]: USES(
        'same',
        '  const k: i32 = 1.5;\n  const y = same(p, p);\n  const m: i32 = 2.5;\n' +
          '  return vec4(y ? 1. : 0., f32(k + m), v.uv);',
      ),
    };
    const at = compilerSays(files, B).map((d) => d.at);
    expect(at).toEqual(['k: i32 = 1.5', 'same(p, p)', 'm: i32 = 2.5']);
    expect(editorSays(opened(files), files, B).map((d) => d.at)).toEqual(at);
  });
  it('an imported builtin<N> the compiler refused: the importer adds nothing about its value', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface VsOut {
  pos: builtin<"position">;
  cd: builtin<"clip_distances">;
}
`,
      [B]: `"use typeshade";
import { VsOut } from "./io.shade.ts";
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  let out: VsOut = { pos: vec4(f32(i), 0., 0., 1.), cd: [0.] };
  out.cd[0] = 1.;
  return out;
}
`,
    };
    const refused: Said = {
      code: 'TS8003',
      message:
        'Builtin "clip_distances" has no single type: write builtin<"clip_distances", array<f32, N>> with N from 1 to 8.',
      file: 'io.shade.ts',
      at: 'builtin<"clip_distances">',
      related: [],
    };
    bothSay(files, { [IO]: [refused], [B]: [refused] });
  });
});
