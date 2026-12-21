// Verifies: Rule 6.6 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { reflect } from '../core/reflect.js';
import { createTypeshadeLanguageService } from './service.js';
import {
  Files,
  compiled,
  messagesOf,
  reflected,
  hoverAt,
  hover,
  bare,
  withLine,
  IO,
  MAIN,
  SHARED,
} from './entry-location-hover-imports-fixtures.js';

describe('the hover shows the location of a field another document declares (change 0135)', () => {
  it('an imported struct: every use in the importing file shows the program’s number', () => {
    expect(messagesOf(SHARED, MAIN)).toEqual([]);
    expect(compiled(SHARED, MAIN).wgsl).toContain('  @location(0) uv: vec2<f32>,');
    expect(reflected(SHARED, MAIN, 'vs', 'outputs', 'uv')).toBe(0);
    expect(reflected(SHARED, MAIN, 'fs', 'inputs', 'uv')).toBe(0);
    const uv = withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(0)');
    expect(hover(SHARED, MAIN, 'v.uv', 2)).toBe(uv);
    expect(hover(SHARED, MAIN, 'w.uv', 2)).toBe(uv);
    expect(hover(SHARED, MAIN, 'uv: vec2(x')).toBe(uv);
    expect(reflected(SHARED, MAIN, 'fs', 'outputs', 'color')).toBe(0);
    expect(hover(SHARED, MAIN, 'color: vec4(')).toBe(
      withLine('(property) Color.color: vec4<f32>', 'render target at @location(0)'),
    );
    expect(reflected(SHARED, MAIN, 'vs', 'outputs', 'pos')).toBeUndefined();
    expect(hover(SHARED, MAIN, 'pos: vec4(')).toBe(bare('(property) VsOut.pos: vec4<f32>'));
  });
  it('the declaring file shows the number of the program that imports it', () => {
    expect(messagesOf(SHARED, IO)).toEqual([]);
    expect(reflect(compiled(SHARED, IO).module).entries).toEqual([]);
    expect(reflected(SHARED, MAIN, 'vs', 'outputs', 'uv')).toBe(0);
    expect(hover(SHARED, IO, 'uv:')).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
    expect(reflected(SHARED, MAIN, 'fs', 'outputs', 'color')).toBe(0);
    expect(hover(SHARED, IO, 'color:')).toBe(
      withLine('(property) Color.color: vec4<f32>', 'render target at @location(0)'),
    );
    expect(hover(SHARED, IO, 'pos:')).toBe(bare('(property) VsOut.pos: vec4<f32>'));
    const alone = createTypeshadeLanguageService();
    alone.openDocument(IO, SHARED[IO]!);
    expect(hoverAt(alone, IO, SHARED[IO]!, 'uv:')).toBe(bare('(property) VsOut.uv: vec2'));
  });
  it('an imported file that is not open is read through the host', () => {
    const service = createTypeshadeLanguageService({ readDocument: (uri) => SHARED[uri] });
    service.openDocument(MAIN, SHARED[MAIN]!);
    expect(hoverAt(service, MAIN, SHARED[MAIN]!, 'v.uv', 2)).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
  });
  it('a renamed import, beside a struct of the same name: the declaration decides, not the name', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface VsOut {
  pos: builtin<"position">;
  tint: vec3;
  uv: vec2;
}
`,
      [MAIN]: `"use typeshade";
import { VsOut as V } from "./io.shade.ts";
interface VsOut {
  uv: vec4;
}
@vertex
export function vs(i: builtin<"vertex_index">): V {
  return { pos: vec4(f32(i), 0., 0., 1.), tint: vec3(1., 0., 0.), uv: vec2(0., 0.) };
}
@fragment
export function fs(v: V): VsOut {
  return { uv: vec4(v.uv, v.tint.x, 1.) };
}
`,
    };
    expect(messagesOf(files, MAIN)).toEqual([]);
    const wgsl = compiled(files, MAIN).wgsl!;
    expect(wgsl).toContain('struct io_VsOut {');
    expect(wgsl).toContain('  @location(1) uv: vec2<f32>,');
    expect(wgsl).toContain('  @location(0) uv: vec4<f32>,');
    expect(reflected(files, MAIN, 'vs', 'outputs', 'uv')).toBe(1);
    expect(reflected(files, MAIN, 'fs', 'inputs', 'uv')).toBe(1);
    const line = 'value between stages at @location(1)';
    const imported = withLine('(property) V.uv: vec2<f32>', line);
    expect(hover(files, MAIN, 'v.uv', 2)).toBe(imported);
    expect(hover(files, MAIN, 'uv: vec2(0')).toBe(imported);
    expect(hover(files, IO, 'uv:')).toBe(withLine('(property) VsOut.uv: vec2<f32>', line));
    expect(reflected(files, MAIN, 'fs', 'outputs', 'uv')).toBe(0);
    const own = withLine('(property) VsOut.uv: vec4<f32>', 'render target at @location(0)');
    expect(hover(files, MAIN, 'uv: vec4;')).toBe(own);
    expect(hover(files, MAIN, 'uv: vec4(v')).toBe(own);
  });
  it('a re-export, under another name: the hover follows it to the declaration', () => {
    const files: Files = {
      [IO]: SHARED[IO]!,
      '/p/mid.shade.ts': `"use typeshade";
export { VsOut as Varyings, Color } from "./io.shade.ts";
`,
      [MAIN]: `"use typeshade";
import { Varyings, Color } from "./mid.shade.ts";
@vertex
export function vs(i: builtin<"vertex_index">): Varyings {
  return { pos: vec4(f32(i), 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment
export function fs(v: Varyings): Color {
  return { color: vec4(v.uv, 0., 1.) };
}
`,
    };
    expect(messagesOf(files, MAIN)).toEqual([]);
    expect(reflected(files, MAIN, 'fs', 'inputs', 'uv')).toBe(0);
    const line = 'value between stages at @location(0)';
    expect(hover(files, MAIN, 'v.uv', 2)).toBe(withLine('(property) Varyings.uv: vec2<f32>', line));
    expect(hover(files, IO, 'uv:')).toBe(withLine('(property) VsOut.uv: vec2<f32>', line));
  });
  it('a struct in a namespace of the imported file', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export namespace Stage {
  export class VsOut {
    pos: builtin<"position">;
    uv: location<2, vec2>;
    tint: vec3;
  }
}
`,
      [MAIN]: `"use typeshade";
import { Stage } from "./io.shade.ts";
@vertex
export function vs(i: builtin<"vertex_index">): Stage.VsOut {
  return { pos: vec4(f32(i), 0., 0., 1.), uv: vec2(0., 0.), tint: vec3(1., 0., 0.) };
}
@fragment
export function fs(v: Stage.VsOut): vec4 {
  return vec4(v.uv, v.tint.x, 1.);
}
`,
    };
    expect(messagesOf(files, MAIN)).toEqual([]);
    expect(reflected(files, MAIN, 'fs', 'inputs', 'uv')).toBe(2);
    expect(reflected(files, MAIN, 'fs', 'inputs', 'tint')).toBe(0);
    const uv = withLine(
      '(property) Stage_VsOut.uv: vec2<f32>',
      'value between stages at @location(2)',
    );
    const tint = withLine(
      '(property) Stage_VsOut.tint: vec3<f32>',
      'value between stages at @location(0)',
    );
    expect(hover(files, MAIN, 'v.uv', 2)).toBe(uv);
    expect(hover(files, MAIN, 'v.tint', 2)).toBe(tint);
    expect(hover(files, IO, 'uv:')).toBe(
      withLine('(property) Stage_VsOut.uv: vec2<f32>', 'value between stages at @location(2)'),
    );
    expect(hover(files, IO, 'tint:')).toBe(
      withLine('(property) Stage_VsOut.tint: vec3<f32>', 'value between stages at @location(0)'),
    );
  });
  it('a struct read through a namespace import, `io.VsOut`', () => {
    const files: Files = {
      [IO]: SHARED[IO]!,
      [MAIN]: `"use typeshade";
import * as io from "./io.shade.ts";
@vertex
export function vs(i: builtin<"vertex_index">): io.VsOut {
  return { pos: vec4(f32(i), 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment
export function fs(v: io.VsOut): vec4 {
  return vec4(v.uv, 0., 1.);
}
`,
    };
    expect(messagesOf(files, MAIN)).toEqual([]);
    expect(reflected(files, MAIN, 'fs', 'inputs', 'uv')).toBe(0);
    const uv = withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(0)');
    expect(hover(files, MAIN, 'v.uv', 2)).toBe(uv);
    expect(hover(files, IO, 'uv:')).toBe(uv);
  });
});
