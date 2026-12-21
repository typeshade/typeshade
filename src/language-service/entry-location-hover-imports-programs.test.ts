// Verifies: Rule 6.6 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import {
  Files,
  messagesOf,
  reflected,
  opened,
  hoverAt,
  hover,
  withLine,
  lines,
  IO,
} from './entry-location-hover-imports-fixtures.js';

describe('the hover shows the location of a field another document declares (change 0135)', () => {
  it('two programs that number one struct differently: the declaring file names each number with its file', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const files: Files = {
      [IO]: `"use typeshade";
export interface VsIn {
  position: vec3;
  uv: vec2;
}
`,
      [A]: `"use typeshade";
import { VsIn } from "./io.shade.ts";
@vertex
export function vs(v: VsIn): vec4 {
  return vec4(v.position, v.uv.x);
}
`,
      [B]: `"use typeshade";
import { VsIn } from "./io.shade.ts";
@vertex
export function vs(weight: f32, v: VsIn): vec4 {
  return vec4(v.position, v.uv.x * weight);
}
`,
    };
    expect(messagesOf(files, A)).toEqual([]);
    expect(messagesOf(files, B)).toEqual([]);
    expect(reflected(files, A, 'vs', 'inputs', 'uv')).toBe(1);
    expect(reflected(files, B, 'vs', 'inputs', 'uv')).toBe(2);
    expect(hover(files, A, 'v.uv', 2)).toBe(
      withLine('(property) VsIn.uv: vec2<f32>', 'vertex attribute at @location(1)'),
    );
    expect(hover(files, B, 'v.uv', 2)).toBe(
      withLine('(property) VsIn.uv: vec2<f32>', 'vertex attribute at @location(2)'),
    );
    expect(hover(files, IO, 'uv:')).toBe(
      lines(
        '(property) VsIn.uv: vec2<f32>',
        'vertex attribute at @location(1) in a.shade.ts',
        'vertex attribute at @location(2) in b.shade.ts',
      ),
    );
    expect(reflected(files, A, 'vs', 'inputs', 'position')).toBe(0);
    expect(reflected(files, B, 'vs', 'inputs', 'position')).toBe(1);
    expect(hover(files, IO, 'position:')).toBe(
      lines(
        '(property) VsIn.position: vec3<f32>',
        'vertex attribute at @location(0) in a.shade.ts',
        'vertex attribute at @location(1) in b.shade.ts',
      ),
    );
    const reversed = createTypeshadeLanguageService();
    for (const name of [B, A, IO]) reversed.openDocument(name, files[name]!);
    expect(hoverAt(reversed, IO, files[IO]!, 'uv:')).toBe(hover(files, IO, 'uv:'));
    const service = opened(files);
    service.closeDocument(B);
    expect(hoverAt(service, IO, files[IO]!, 'uv:')).toBe(
      withLine('(property) VsIn.uv: vec2<f32>', 'vertex attribute at @location(1)'),
    );
    service.openDocument(B, files[B]!);
    expect(hoverAt(service, IO, files[IO]!, 'uv:')).toBe(hover(files, IO, 'uv:'));
  });
  it('three programs, two numbers: one line for each program, with its file', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const C = '/p/c.shade.ts';
    const entry = (params: string) => `"use typeshade";
import { VsIn } from "./io.shade.ts";
@vertex
export function vs(${params}): vec4 {
  return vec4(v.position, v.uv.x);
}
`;
    const files: Files = {
      [IO]: `"use typeshade";
export interface VsIn {
  position: vec3;
  uv: vec2;
}
`,
      [A]: entry('v: VsIn'),
      [B]: entry('weight: f32, v: VsIn'),
      [C]: entry('v: VsIn, weight: f32'),
    };
    for (const name of [A, B, C]) expect(messagesOf(files, name)).toEqual([]);
    expect(reflected(files, A, 'vs', 'inputs', 'uv')).toBe(1);
    expect(reflected(files, B, 'vs', 'inputs', 'uv')).toBe(2);
    expect(reflected(files, C, 'vs', 'inputs', 'uv')).toBe(1);
    for (const [name, n] of [
      [A, 1],
      [B, 2],
      [C, 1],
    ] as const)
      expect(hover(files, name, 'v.uv', 2)).toBe(
        withLine('(property) VsIn.uv: vec2<f32>', `vertex attribute at @location(${String(n)})`),
      );
    expect(hover(files, IO, 'uv:')).toBe(
      lines(
        '(property) VsIn.uv: vec2<f32>',
        'vertex attribute at @location(1) in a.shade.ts',
        'vertex attribute at @location(2) in b.shade.ts',
        'vertex attribute at @location(1) in c.shade.ts',
      ),
    );
    const service = opened(files);
    service.closeDocument(B);
    expect(hoverAt(service, IO, files[IO]!, 'uv:')).toBe(
      withLine('(property) VsIn.uv: vec2<f32>', 'vertex attribute at @location(1)'),
    );
  });
  it('two programs with one base name: each line names enough of the path to tell them apart', () => {
    const LIT = '/p/lit/main.shade.ts';
    const UNLIT = '/p/unlit/main.shade.ts';
    const files: Files = {
      [IO]: `"use typeshade";
export interface VsIn {
  position: vec3;
  uv: vec2;
}
`,
      [LIT]: `"use typeshade";
import { VsIn } from "../io.shade.ts";
@vertex
export function vs(normal: vec3, v: VsIn): vec4 {
  return vec4(v.position + normal, v.uv.x);
}
`,
      [UNLIT]: `"use typeshade";
import { VsIn } from "../io.shade.ts";
@vertex
export function vs(v: VsIn): vec4 {
  return vec4(v.position, v.uv.x);
}
`,
    };
    expect(messagesOf(files, LIT)).toEqual([]);
    expect(messagesOf(files, UNLIT)).toEqual([]);
    expect(reflected(files, LIT, 'vs', 'inputs', 'uv')).toBe(2);
    expect(reflected(files, UNLIT, 'vs', 'inputs', 'uv')).toBe(1);
    expect(hover(files, IO, 'uv:')).toBe(
      lines(
        '(property) VsIn.uv: vec2<f32>',
        'vertex attribute at @location(2) in lit/main.shade.ts',
        'vertex attribute at @location(1) in unlit/main.shade.ts',
      ),
    );
  });
  it('two programs with two numbers and two kinds: each line says what the field is there', () => {
    const A = '/p/a.shade.ts';
    const B = '/p/b.shade.ts';
    const files: Files = {
      [IO]: `"use typeshade";
export interface V {
  q: vec4;
  p: vec4;
}
`,
      [A]: `"use typeshade";
import { V } from "./io.shade.ts";
@vertex
export function vs(a: V): vec4 {
  return a.p + a.q;
}
`,
      [B]: `"use typeshade";
import { V } from "./io.shade.ts";
interface Out {
  pos: builtin<"position">;
  p: vec4;
  q: vec4;
}
@vertex
export function vs(i: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(i), 0., 0., 1.), p: vec4(1., 0., 0., 1.), q: vec4(0., 1., 0., 1.) };
}
@fragment
export function fs(v: V): vec4 {
  return v.p + v.q;
}
`,
    };
    expect(messagesOf(files, A)).toEqual([]);
    expect(messagesOf(files, B)).toEqual([]);
    expect(reflected(files, A, 'vs', 'inputs', 'p')).toBe(1);
    expect(reflected(files, B, 'fs', 'inputs', 'p')).toBe(0);
    expect(hover(files, IO, 'p:')).toBe(
      lines(
        '(property) V.p: vec4<f32>',
        'vertex attribute at @location(1) in a.shade.ts',
        'value between stages at @location(0) in b.shade.ts',
      ),
    );
  });
});
