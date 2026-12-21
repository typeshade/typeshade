// Verifies: Rule 6.6 (docs/language-design.md; traced in reqs/).

import { expect, describe, it } from 'vitest';
import type { ts } from '../compiler/ts/api/index.js';
import { relatedSitesOf } from '../compiler/ts/diagnostic.js';
import { reflect } from '../core/reflect.js';
import {
  analyzeSourceFile,
  createTypeshadeLanguageServiceWith,
  type TypeshadeLanguageService,
} from './service.js';
import {
  Files,
  compiled,
  messagesOf,
  reflected,
  opened,
  hoverAt,
  hover,
  bare,
  withLine,
  lines,
  IO,
  MAIN,
  SHARED,
} from './entry-location-hover-imports-fixtures.js';

const refusalCodeOf = (files: Files, entry: string, file: string, needle: string): string => {
  const at = files[file]!.indexOf(needle);
  const covers = (site: { fileName: string; start: number; length: number }): boolean =>
    site.fileName === file && site.start <= at && at < site.start + site.length;
  const on = compiled(files, entry).diagnostics.filter((d) =>
    file === entry ? covers(d) : d.fileName === entry && relatedSitesOf(d).some(covers),
  );
  expect(
    on.map((d) => d.category),
    `diagnostics of ${entry} on "${needle}"`,
  ).toEqual(['error']);
  return String(on[0]!.code);
};

describe('the hover shows the location of a field another document declares (change 0135)', () => {
  it('one program numbers the field and another refuses it (TS8010): a line for each', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const entry = (more: string, value: string) => `"use typeshade";
import { FsIn } from "./io.shade.ts";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;${more}
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.)${value} };
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`;
    const files: Files = {
      [IO]: `"use typeshade";
export interface FsIn {
  n: vec3;
  uv: vec2;
}
`,
      [A]: entry('\n  n: vec3;', ', n: vec3(0., 0., 1.)'),
      [B]: entry('', ''),
    };
    expect(messagesOf(files, A)).toEqual([]);
    expect(reflected(files, A, 'fs', 'inputs', 'n')).toBe(1);
    expect(messagesOf(files, B)).toEqual([
      'TS8010 "FsIn.n" has no location and the vertex results give "n" none: write location<n, T> on it.',
    ]);
    expect(reflected(files, B, 'fs', 'inputs', 'n')).toBeUndefined();
    expect(hover(files, A, 'v.n', 2)).toBe(
      withLine('(property) FsIn.n: vec3<f32>', 'value between stages at @location(1)'),
    );
    expect(hover(files, B, 'v.n', 2)).toBe(bare('(property) FsIn.n: vec3<f32>'));
    const code = refusalCodeOf(files, B, IO, 'n:');
    expect(code).toBe('TS8010');
    expect(hover(files, IO, 'n:')).toBe(
      lines(
        '(property) FsIn.n: vec3<f32>',
        'value between stages at @location(1) in a.shade.ts',
        `no location in b.shade.ts (${code})`,
      ),
    );
    expect(reflected(files, A, 'fs', 'inputs', 'uv')).toBe(0);
    expect(reflected(files, B, 'fs', 'inputs', 'uv')).toBe(0);
    expect(hover(files, IO, 'uv:')).toBe(
      withLine('(property) FsIn.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
    const service = opened(files);
    service.closeDocument(A);
    expect(hoverAt(service, IO, files[IO]!, 'n:')).toBe(
      lines('(property) FsIn.n: vec3<f32>', 'no location in b.shade.ts (TS8010)'),
    );
    service.closeDocument(B);
    expect(hoverAt(service, IO, files[IO]!, 'n:')).toBe(bare('(property) FsIn.n: vec3'));
  });
  it('every program refuses the field: a line for each, and none for a program that does not use it', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const C = '/p/c.shade.ts';
    const entry = `"use typeshade";
import { FsIn } from "./io.shade.ts";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.) };
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`;
    const files: Files = {
      [IO]: `"use typeshade";
export interface FsIn {
  n: vec3;
  uv: vec2;
  flag: bool;
}
`,
      [A]: entry,
      [B]: entry,
      [C]: `"use typeshade";
import { FsIn } from "./io.shade.ts";
function sum(p: FsIn): f32 {
  return p.n.x + p.uv.x;
}
@fragment
export function fs(): vec4 {
  const p: FsIn = { n: vec3(0., 0., 1.), uv: vec2(0., 0.), flag: true };
  return vec4(sum(p), 0., 0., 1.);
}
`,
    };
    expect(messagesOf(files, C)).toEqual([]);
    for (const name of [A, B]) {
      expect(reflected(files, name, 'fs', 'inputs', 'n')).toBeUndefined();
      expect(refusalCodeOf(files, name, IO, 'n:')).toBe('TS8010');
    }
    expect(hover(files, IO, 'n:')).toBe(
      lines(
        '(property) FsIn.n: vec3<f32>',
        'no location in a.shade.ts (TS8010)',
        'no location in b.shade.ts (TS8010)',
      ),
    );
    const flag = refusalCodeOf(files, A, IO, 'flag:');
    expect(flag).toBe('TS8003');
    expect(hover(files, IO, 'flag:')).toBe(
      lines(
        '(property) FsIn.flag: bool',
        `no location in a.shade.ts (${flag})`,
        `no location in b.shade.ts (${flag})`,
      ),
    );
    expect(hover(files, IO, 'uv:')).toBe(
      withLine('(property) FsIn.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
  });
  it('two programs that agree on the number: the declaring file says what the field is in both', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const files: Files = {
      [IO]: `"use typeshade";
export interface V {
  p: vec4;
}
`,
      [A]: `"use typeshade";
import { V } from "./io.shade.ts";
@vertex
export function vs(a: V): vec4 {
  return a.p;
}
`,
      [B]: `"use typeshade";
import { V } from "./io.shade.ts";
interface Out {
  pos: builtin<"position">;
  p: vec4;
}
@vertex
export function vs(i: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(i), 0., 0., 1.), p: vec4(1., 0., 0., 1.) };
}
@fragment
export function fs(v: V): vec4 {
  return v.p;
}
`,
    };
    expect(messagesOf(files, A)).toEqual([]);
    expect(messagesOf(files, B)).toEqual([]);
    expect(reflected(files, A, 'vs', 'inputs', 'p')).toBe(0);
    expect(reflected(files, B, 'fs', 'inputs', 'p')).toBe(0);
    expect(hover(files, A, 'a.p', 2)).toBe(
      withLine('(property) V.p: vec4<f32>', 'vertex attribute at @location(0)'),
    );
    expect(hover(files, B, 'v.p', 2)).toBe(
      withLine('(property) V.p: vec4<f32>', 'value between stages at @location(0)'),
    );
    expect(hover(files, IO, 'p:')).toBe(
      withLine(
        '(property) V.p: vec4<f32>',
        'vertex attribute and value between stages at @location(0)',
      ),
    );
  });
  it('a fragment input no vertex result names (TS8010): no number, and the declaring file names the refusal', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface FsIn {
  n: vec3;
  uv: vec2;
}
`,
      [MAIN]: `"use typeshade";
import { FsIn } from "./io.shade.ts";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.) };
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`,
    };
    expect(messagesOf(files, MAIN)).toEqual([
      'TS8010 "FsIn.n" has no location and the vertex results give "n" none: write location<n, T> on it.',
    ]);
    expect(reflected(files, MAIN, 'fs', 'inputs', 'n')).toBeUndefined();
    expect(hover(files, MAIN, 'v.n', 2)).toBe(bare('(property) FsIn.n: vec3<f32>'));
    expect(refusalCodeOf(files, MAIN, IO, 'n:')).toBe('TS8010');
    expect(hover(files, IO, 'n:')).toBe(
      lines('(property) FsIn.n: vec3<f32>', 'no location in main.shade.ts (TS8010)'),
    );
    expect(reflected(files, MAIN, 'fs', 'inputs', 'uv')).toBe(0);
    const uv = withLine('(property) FsIn.uv: vec2<f32>', 'value between stages at @location(0)');
    expect(hover(files, MAIN, 'v.uv', 2)).toBe(uv);
    expect(hover(files, IO, 'uv:')).toBe(uv);
  });
  it('an imported struct no entry uses: only a written location is shown', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface Pair {
  a: vec2;
  b: location<3, vec2>;
}
`,
      [MAIN]: `"use typeshade";
import { Pair } from "./io.shade.ts";
function sum(p: Pair): f32 {
  return p.a.x + p.b.x;
}
@fragment
export function fs(): vec4 {
  const p: Pair = { a: vec2(1., 0.), b: vec2(0., 1.) };
  return vec4(sum(p), 0., 0., 1.);
}
`,
    };
    expect(messagesOf(files, MAIN)).toEqual([]);
    for (const e of reflect(compiled(files, MAIN).module).entries)
      expect([...e.io.inputs, ...e.io.outputs].map((f) => f.name)).toEqual(['_ret']);
    expect(hover(files, MAIN, 'p.a', 2)).toBe(bare('(property) Pair.a: vec2<f32>'));
    expect(hover(files, IO, 'a:')).toBe(bare('(property) Pair.a: vec2<f32>'));
    expect(compiled(files, MAIN).wgsl).toContain('  @location(3) b: vec2<f32>,');
    const b = withLine(
      '(property) Pair.b: vec2<f32>',
      'user-defined input or output at @location(3)',
    );
    expect(hover(files, MAIN, 'p.b', 2)).toBe(b);
    expect(hover(files, IO, 'b:')).toBe(b);
  });
  it('a hover runs no analysis that the service does not keep', () => {
    let runs: string[] = [];
    const analyze = (sf: ts.SourceFile, imports?: Parameters<typeof analyzeSourceFile>[1]) => {
      runs.push(sf.fileName);
      return analyzeSourceFile(sf, imports);
    };
    const fresh = () => {
      runs = [];
      return opened(SHARED, createTypeshadeLanguageServiceWith({}, analyze));
    };
    const inMain = (s: TypeshadeLanguageService) => hoverAt(s, MAIN, SHARED[MAIN]!, 'v.uv', 2);
    const inIo = (s: TypeshadeLanguageService) => hoverAt(s, IO, SHARED[IO]!, 'uv:');

    let service = fresh();
    inMain(service);
    expect(runs).toEqual([MAIN]);
    inMain(service);
    inMain(service);
    expect(runs).toEqual([MAIN]);

    service = fresh();
    inIo(service);
    expect(runs).toEqual([IO, MAIN]);
    inIo(service);
    inMain(service);
    service.getDiagnostics(MAIN);
    service.getDiagnostics(IO);
    expect(runs).toEqual([IO, MAIN]);

    service = fresh();
    service.getDiagnostics(MAIN);
    service.getDiagnostics(IO);
    expect(runs).toEqual([MAIN, IO]);
    inIo(service);
    inMain(service);
    expect(runs).toEqual([MAIN, IO]);

    service.updateDocument(MAIN, `${SHARED[MAIN]!}\n`);
    inIo(service);
    expect(runs).toEqual([MAIN, IO, MAIN]);
  });
});
