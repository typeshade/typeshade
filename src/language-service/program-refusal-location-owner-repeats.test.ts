// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/). It also holds Rules 12.4 and

import { describe, it, expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSources } from '../compiler/ts/module.js';
import { relatedSitesOf } from '../compiler/ts/diagnostic.js';
import {
  Files,
  Said,
  IO,
  A,
  B,
  C,
  short,
  compilerSays,
  opened,
  editorSays,
  VS,
  FS_IN,
  NO_LOCATION,
  SAME,
  refused,
} from './program-refusal-location-fixtures.js';
import { check, bothSay } from '../cli/program-refusal-location-fixtures.js';

describe('the file that owns an error reports it, and no file above it (#1186)', () => {
  const D = '/p/d.shade.ts';
  it('an imported generic interface named twice: at the first type that names it', () => {
    const files: Files = {
      [IO]: `"use typeshade";\nexport interface Pair<T> {\n  a: T;\n  uv: vec2;\n}\n`,
      [B]: `"use typeshade";
import { Pair } from "./io.shade.ts";
${VS}function first(v: Pair<vec2>): f32 {
  return v.a.x;
}
@fragment
export function fs(v: Pair<vec3>): vec4 {
  return vec4(v.a, v.uv.x);
}
`,
    };
    expect(compilerSays(files, B).map((d) => [d.code, d.at, d.related])).toEqual([
      ['TS8010', 'Pair<vec2>', ['io.shade.ts: Pair']],
    ]);
    expect(editorSays(opened(files), files, B).map((d) => [d.code, d.at])).toEqual([
      ['TS8010', 'Pair<vec2>'],
    ]);
  });
  const DBL = `"use typeshade";
export function dbl<T>(a: T): T {
  return a + a;
}
export function tri<T>(a: T): T {
  return a + a + a;
}
`;
  const NO_BOOL =
    'Cannot + bool: WGSL has no arithmetic on a bool. Convert it to a number first, e.g. u32(a).';
  const noBool = (file: string, at: string, related: readonly string[]): Said => ({
    code: 'TS8003',
    message: NO_BOOL,
    file,
    at,
    related,
  });
  it('a file owns an error only at its own place: the program that starts above it keeps its own call', () => {
    const M = '/p/m.shade.ts';
    const files: Files = {
      [IO]: SAME,
      [M]: `"use typeshade";
import { same } from "./io.shade.ts";
export interface P {
  a: f32;
}
export function w<T>(a: T): bool {
  return same(a, a);
}
export function f1(x: f32): f32 {
  const p: P = { a: x };
  return w(p) ? x : 0.;
}
`,
      [A]: `"use typeshade";
import { w, P } from "./m.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  const p: P = { a: v.uv.x };
  return vec4(w(p) ? 1. : 0., 0., v.uv);
}
`,
    };
    bothSay(files, {
      [M]: [{ ...refused('w(p)', ['io.shade.ts: a === b']), file: 'm.shade.ts' }],
      [A]: [{ ...refused('w(p)', ['io.shade.ts: a === b']), file: 'a.shade.ts' }],
    });
  });
  it('one instance two files make: once, at the imported file that makes it first', () => {
    const files: Files = {
      [IO]: SAME,
      [B]: `"use typeshade";
import { same } from "./io.shade.ts";
export function fb<T>(x: T): bool {
  return same(x, x);
}
`,
      [C]: `"use typeshade";
import { same } from "./io.shade.ts";
export interface P {
  a: f32;
}
export function fc(x: f32): f32 {
  const p: P = { a: x };
  return same(p, p) ? x : 1.;
}
`,
      [A]: `"use typeshade";
import { fb } from "./b.shade.ts";
import { fc, P } from "./c.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  const p: P = { a: v.uv.x };
  return vec4(fb(p) ? 1. : 0., fc(1.), v.uv);
}
`,
    };
    const inC: Said = { ...refused('same(p, p)', ['io.shade.ts: a === b']), file: 'c.shade.ts' };
    bothSay(files, { [C]: [inC], [A]: [inC] });
  });
  it('two refusals with one sentence on one import stay two diagnostics', () => {
    const M = '/p/m.shade.ts';
    const files: Files = {
      [D]: DBL,
      [M]: `"use typeshade";
import { dbl, tri } from "./d.shade.ts";
export function f1(x: f32): f32 {
  return dbl(true) || tri(true) ? x : 0.;
}
export function f2(x: f32): f32 {
  return dbl(true) || tri(true) ? x : 1.;
}
`,
      [A]: `"use typeshade";
import { f2 } from "./m.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(f2(1.), 0., v.uv);
}
`,
    };
    const onImport = [
      noBool('a.shade.ts', '"./m.shade.ts"', ['d.shade.ts: a + a']),
      noBool('a.shade.ts', '"./m.shade.ts"', ['d.shade.ts: a + a']),
    ];
    const inM = [
      noBool('m.shade.ts', 'dbl(true)', ['d.shade.ts: a + a']),
      noBool('m.shade.ts', 'tri(true)', ['d.shade.ts: a + a']),
    ];
    expect(compilerSays(files, M)).toEqual(inM);
    expect(compilerSays(files, A)).toEqual(onImport);
    const sites = compile(files[A]!, {
      fileName: A,
      readDocument: (name) => files[name],
    }).diagnostics.map((d) => relatedSitesOf(d).map((x) => x.line));
    expect(sites).toEqual([[3], [6]]);
    const service = opened(files);
    expect(editorSays(service, files, A)).toEqual(onImport);
    expect(editorSays(service, files, M)).toEqual(inM);
    const ran = check(files);
    expect(ran.status).toBe(1);
    expect(ran.text.split(`a.shade.ts:2:20 - error TS8003: ${NO_BOOL}`)).toHaveLength(3);
  });
  it('a re-export through an export * of another file: on the name of the entry', () => {
    const FRAG = '/p/frag.shade.ts';
    const MID = '/p/mid.shade.ts';
    bothSay(
      {
        [IO]: FS_IN,
        [FRAG]: `"use typeshade";
import { FsIn } from "./io.shade.ts";
interface Wide {
  pos: builtin<"position">;
  n: vec3;
  uv: vec2;
}
@vertex
export function wide(i: builtin<"vertex_index">): Wide {
  return { pos: vec4(0., 0., 0., 1.), n: vec3(0.), uv: vec2(f32(i), 0.) };
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`,
        [MID]: `"use typeshade";\nexport * from "./frag.shade.ts";\n`,
        [B]: `"use typeshade";\nexport { fs } from "./mid.shade.ts";\n${VS}`,
      },
      { [B]: [{ ...NO_LOCATION, at: 'fs' }] },
    );
  });
  it('several files the compile starts from: a use in one that no import reaches', () => {
    const F = '/p/f.shade.ts';
    const sources = [
      {
        fileName: A,
        source: `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  n: vec3;
  uv: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), n: vec3(0.), uv: vec2(f32(i), 0.) };
}
`,
      },
      {
        fileName: F,
        source: `"use typeshade";
import { FsIn } from "./io.shade.ts";
interface Wide {
  pos: builtin<"position">;
  uv: vec2;
  n: vec3;
}
@vertex
export function wide(i: builtin<"vertex_index">): Wide {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.), n: vec3(0.) };
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`,
      },
      { fileName: IO, source: FS_IN },
    ];
    const said = compileTsSources(sources).diagnostics.map((d) => [
      d.code,
      short(d.fileName),
      sources
        .find((x) => x.fileName.endsWith(short(d.fileName)))!
        .source.slice(d.start, d.start + d.length),
      relatedSitesOf(d).map((x) => short(x.fileName)),
    ]);
    expect(said).toEqual([
      ['TS8010', 'f.shade.ts', 'v: FsIn', ['io.shade.ts']],
      ['TS8010', 'f.shade.ts', 'v: FsIn', ['io.shade.ts']],
    ]);
    expect(compileTsSources(sources).diagnostics.map((d) => d.message.slice(0, 9))).toEqual([
      '"FsIn.n" ',
      '"FsIn.uv"',
    ]);
  });
  it('a nested expression is another place: the outer refusal of the file does not take the inner one', () => {
    const files: Files = {
      [D]: `"use typeshade";
export function h<T, V>(a: T, b: V): f32 {
  const q = b + ((a + a) == a);
  return 1.;
}
export function own(x: f32): f32 {
  return h(x, true);
}
`,
      [A]: `"use typeshade";
import { h } from "./d.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(h(true, 1.), 0., v.uv);
}
`,
    };
    const inD = noBool('d.shade.ts', 'b + ((a + a) == a)', []);
    const atCall = noBool('a.shade.ts', 'h(true, 1.)', ['d.shade.ts: a + a']);
    expect(compilerSays(files, D)).toEqual([inD]);
    expect(compilerSays(files, A)).toEqual([atCall]);
    const service = opened(files);
    const typeshade = (uri: string): Said[] =>
      editorSays(service, files, uri).filter((d) => d.code.startsWith('TS8'));
    expect(typeshade(D)).toEqual([inD]);
    expect(typeshade(A)).toEqual([atCall]);
    const ran = check(files);
    expect(ran.status).toBe(1);
    expect(ran.text).toContain(`a.shade.ts:13:15 - error TS8003: ${NO_BOOL}`);
    expect(ran.text).toContain(`d.shade.ts:3:13 - error TS8003: ${NO_BOOL}`);
  });
  it('an edit two files down is read again: the next compile does not reuse what it decided', () => {
    const M = '/p/m.shade.ts';
    const X = '/p/x.shade.ts';
    const before: Files = {
      [D]: `"use typeshade";\nexport function dbl<T>(a: T): T {\n  return a + a;\n}\n`,
      [X]: `"use typeshade";\nexport function unused(): f32 {\n  return 1.;\n}\n`,
      [M]: `"use typeshade";
import { dbl } from "./d.shade.ts";
import { unused } from "./x.shade.ts";
export function fm(x: f32): f32 {
  return dbl(true) ? x : 0.;
}
export function other(): f32 {
  return unused();
}
`,
      [A]: `"use typeshade";
import { fm } from "./m.shade.ts";
${VS}@fragment
export function fs(v: VsOut): vec4 {
  return vec4(fm(1.), 0., v.uv);
}
`,
    };
    const after: Files = {
      ...before,
      [D]: before[D]!.replace('export function', '// moved\nexport function'),
    };
    const inM = noBool('m.shade.ts', 'dbl(true)', ['d.shade.ts: a + a']);
    expect(compilerSays(before, A)).toEqual([inM]);
    expect(compilerSays(after, A)).toEqual([inM]);
    const lines = (files: Files): number[] =>
      compile(files[A]!, { fileName: A, readDocument: (name) => files[name] }).diagnostics.map(
        (d) => relatedSitesOf(d)[0]!.line,
      );
    expect(lines(before)).toEqual([3]);
    expect(lines(after)).toEqual([4]);
    const service = opened(before);
    expect(editorSays(service, before, A)).toEqual([]);
    expect(editorSays(service, before, M)).toEqual([inM]);
    service.updateDocument(D, after[D]!);
    expect(editorSays(service, after, A)).toEqual([]);
    expect(editorSays(service, after, M)).toEqual([inM]);
  });
});
