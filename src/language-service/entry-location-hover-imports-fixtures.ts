import { expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { reflect } from '../core/reflect.js';
import { type TypeshadeLanguageService, createTypeshadeLanguageService } from './service.js';

export type Files = Readonly<Record<string, string>>;

export const compiled = (files: Files, entry: string) =>
  compile(files[entry]!, { fileName: entry, readDocument: (name) => files[name] });

export const messagesOf = (files: Files, entry: string): string[] =>
  compiled(files, entry).diagnostics.map((d) => `${String(d.code)} ${d.message}`);

export const reflected = (
  files: Files,
  entry: string,
  fn: string,
  side: 'inputs' | 'outputs',
  name: string,
): number | undefined => {
  const info = reflect(compiled(files, entry).module).entries.find((e) => e.name === fn);
  expect(info, `entry "${fn}" of ${entry}`).toBeDefined();
  const field = info!.io[side].find((f) => f.name === name);
  expect(field, `${side} "${name}" of "${fn}"`).toBeDefined();
  return field!.location;
};

export const opened = (
  files: Files,
  service: TypeshadeLanguageService = createTypeshadeLanguageService(),
) => {
  for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
  return service;
};

export const hoverAt = (
  service: TypeshadeLanguageService,
  name: string,
  text: string,
  needle: string,
  skip = 0,
): string => {
  const at = text.indexOf(needle);
  expect(at, `"${needle}" is in ${name}`).toBeGreaterThanOrEqual(0);
  return service.getHover(name, service.positionAt(name, at + skip))?.contents ?? '';
};

export const hover = (files: Files, name: string, needle: string, skip = 0): string =>
  hoverAt(opened(files), name, files[name]!, needle, skip);

export const bare = (signature: string): string => `\`\`\`ts\n${signature}\n\`\`\``;

export const withLine = (signature: string, line: string): string =>
  `${bare(signature)}\n\n${line}`;

export const lines = (signature: string, ...each: string[]): string =>
  [bare(signature), ...each].join('\n\n');

export const IO = '/p/io.shade.ts';

export const MAIN = '/p/main.shade.ts';

export const SHARED: Files = {
  [IO]: `"use typeshade";
export interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
export interface Color {
  color: vec4;
}
`,
  [MAIN]: `"use typeshade";
import { VsOut, Color } from "./io.shade.ts";
function shade(w: VsOut): f32 {
  return w.uv.x;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i32(i) / 2) * 4. - 1.;
  const y = f32(i32(i) % 2) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) };
}
@fragment
export function fs(v: VsOut): Color {
  return { color: vec4(v.uv.x, shade(v), 0.2, 1.) };
}
`,
};
