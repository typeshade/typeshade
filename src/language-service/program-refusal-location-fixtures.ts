import { expect } from 'vitest';
import { compile } from '../compiler/ts/compile.js';
import { relatedSitesOf } from '../compiler/ts/diagnostic.js';
import { type CliHost, runCli } from '../cli/run.js';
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

export const check = (files: Files): { status: number; text: string } => {
  const disk: Record<string, string> = { ...files };
  const out: string[] = [];
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => disk[path],
    writeFile: (path, text) => void (disk[path] = text),
    kind(path) {
      if (disk[path] !== undefined) return 'file';
      return Object.keys(disk).some((f) => f.startsWith(`${path}/`)) ? 'directory' : undefined;
    },
    list(path) {
      const names = new Set<string>();
      for (const f of Object.keys(disk))
        if (f.startsWith(`${path}/`)) names.add(f.slice(path.length + 1).split('/')[0]!);
      return [...names];
    },
    stdout: (text) => void out.push(text),
    stderr: (text) => void out.push(text),
  };
  const status = runCli(['check', '--format', 'short'], host, { version: '0.0.0' });
  return { status, text: out.join('') };
};

export const lineAndCharacter = (text: string, at: number): string => {
  const before = text.slice(0, at).split('\n');
  return `${String(before.length)}:${String(before[before.length - 1]!.length + 1)}`;
};

export const bothSay = (
  files: Files,
  expected: Readonly<Record<string, readonly Said[]>>,
): void => {
  const service = opened(files);
  const distinct = new Map<string, Said>();
  for (const name of Object.keys(files)) {
    const want = expected[name] ?? [];
    expect(compilerSays(files, name), `compile(${short(name)})`).toEqual(want);
    expect(editorSays(service, files, name), `getDiagnostics(${short(name)})`).toEqual(
      want.filter((d) => d.file === short(name)),
    );
    for (const d of want)
      distinct.set(`${d.file}\u0000${d.at}\u0000${d.code}\u0000${d.message}`, d);
  }
  const ran = check(files);
  expect(ran.status, ran.text).toBe(distinct.size > 0 ? 1 : 0);
  for (const d of distinct.values()) {
    const text = files[`/p/${d.file}`]!;
    const row = `${d.file}:${lineAndCharacter(text, text.indexOf(d.at))} - error ${d.code}: ${d.message}`;
    expect(ran.text.split(row), ran.text).toHaveLength(2);
  }
  expect(ran.text.match(/ - error /g) ?? []).toHaveLength(distinct.size);
};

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
