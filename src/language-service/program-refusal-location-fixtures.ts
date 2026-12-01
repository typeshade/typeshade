import { compile } from '../compiler/ts/compile.js';
import { relatedSitesOf } from '../compiler/ts/diagnostic.js';
import { type TypeshadeLanguageService, createTypeshadeLanguageService } from './service.js';

export type Files = Readonly<Record<string, string>>;

export interface Said {
  readonly code: string;
  readonly message: string;
  readonly file: string;
  readonly at: string;
  readonly related: readonly string[];
}

export const IO = '/p/io.shade.ts';

export const A = '/p/a.shade.ts';

export const B = '/p/b.shade.ts';

export const C = '/p/c.shade.ts';

export const short = (file: string): string => file.slice(file.lastIndexOf('/') + 1);

export const compilerSays = (files: Files, entry: string): Said[] =>
  compile(files[entry]!, { fileName: entry, readDocument: (name) => files[name] })
    .diagnostics.filter((d) => d.code !== 'TS8015')
    .map((d) => ({
      code: String(d.code),
      message: d.message,
      file: short(d.fileName),
      at: files[d.fileName]!.slice(d.start, d.start + d.length),
      related: relatedSitesOf(d).map(
        (s) => `${short(s.fileName)}: ${files[s.fileName]!.slice(s.start, s.start + s.length)}`,
      ),
    }));

export const offsetOf = (text: string, p: { line: number; character: number }): number =>
  text.split('\n').slice(0, p.line).join('\n').length + (p.line === 0 ? 0 : 1) + p.character;

export const textAt = (
  text: string,
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  },
): string => text.slice(offsetOf(text, range.start), offsetOf(text, range.end));

export const opened = (files: Files): TypeshadeLanguageService => {
  const service = createTypeshadeLanguageService();
  for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
  return service;
};

export const editorSays = (service: TypeshadeLanguageService, files: Files, uri: string): Said[] =>
  service.getDiagnostics(uri).map((d) => ({
    code: String(d.code),
    message: d.message,
    file: short(d.uri),
    at: textAt(files[d.uri]!, d.range),
    related: (d.relatedInformation ?? []).map(
      (r) => `${short(r.location.uri)}: ${textAt(files[r.location.uri]!, r.location.range)}`,
    ),
  }));

export const VS = `interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.) };
}
`;

export const FS_IN = `"use typeshade";
export interface FsIn {
  n: vec3;
  uv: vec2;
}
`;

export const REFUSES = (fs: string): string => `"use typeshade";
import { FsIn } from "./io.shade.ts";
${VS}@fragment
export function ${fs}(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`;

export const ACCEPTS = `"use typeshade";
import { FsIn } from "./io.shade.ts";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
  n: vec3;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.), n: vec3(0., 0., 1.) };
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, v.uv.x);
}
`;

export const NO_LOCATION: Said = {
  code: 'TS8010',
  message:
    '"FsIn.n" has no location and the vertex results give "n" none: write location<n, T> on it.',
  file: 'b.shade.ts',
  at: 'v: FsIn',
  related: ['io.shade.ts: n: vec3;'],
};

export const SAME = `"use typeshade";
export function same<T>(a: T, b: T): bool {
  return a === b;
}
export function both<T>(a: T, b: T): bool {
  return same(a, b);
}
export function twice<T>(a: T, b: T): bool {
  const first = a === b;
  return first && b === a;
}
`;

export const USES = (imports: string, body: string, helpers = ''): string => `"use typeshade";
import { ${imports} } from "./io.shade.ts";
interface P {
  a: f32;
}
${helpers}${VS}@fragment
export function fs(v: VsOut): vec4 {
  const p: P = { a: v.uv.x };
${body}
}
`;

export const NO_IDENTITY =
  'Cannot === P: whether two names are one object is not supported yet (change 0142, stage 2). To compare what they hold, compare the fields one by one.';

export const refused = (at: string, related: readonly string[]): Said => ({
  code: 'TS8003',
  message: NO_IDENTITY,
  file: 'b.shade.ts',
  at,
  related,
});
