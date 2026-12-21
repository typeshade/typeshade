// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/). It also holds Rules 12.4 and

import { describe, it, expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from './service.js';
import {
  Files,
  IO,
  A,
  B,
  C,
  compilerSays,
  opened,
  editorSays,
  VS,
  FS_IN,
  REFUSES,
  ACCEPTS,
  NO_LOCATION,
  SAME,
  USES,
  NO_IDENTITY,
  refused,
} from './program-refusal-location-fixtures.js';
import { bothSay } from '../cli/program-refusal-location-fixtures.js';

describe('a program reports a refusal of an imported declaration at its own use (#1186)', () => {
  it('a field with no location: once, in the program that refuses it, at the parameter', () => {
    const files: Files = { [IO]: FS_IN, [A]: ACCEPTS, [B]: REFUSES('fs') };
    bothSay(files, { [B]: [NO_LOCATION] });
  });

  it('two programs that refuse the field: each reports it once, in its own document', () => {
    const files: Files = { [IO]: FS_IN, [B]: REFUSES('fs'), [C]: REFUSES('fs2') };
    bothSay(files, { [B]: [NO_LOCATION], [C]: [{ ...NO_LOCATION, file: 'c.shade.ts' }] });
  });

  it('closing the importer removes it, and the declaring file shows nothing either way', () => {
    const files: Files = { [IO]: FS_IN, [B]: REFUSES('fs') };
    const service = opened(files);
    expect(editorSays(service, files, B)).toEqual([NO_LOCATION]);
    expect(editorSays(service, files, IO)).toEqual([]);
    service.closeDocument(B);
    expect(editorSays(service, files, IO)).toEqual([]);
    expect(service.getDiagnostics(B)).toEqual([]);
  });

  it('with the declaring file not open, the importer still reports it', () => {
    const files: Files = { [IO]: FS_IN, [B]: REFUSES('fs') };
    const service = createTypeshadeLanguageService({ readDocument: (name) => files[name] });
    service.openDocument(B, files[B]!);
    expect(editorSays(service, files, B)).toEqual([NO_LOCATION]);
  });

  it('a field two entries number differently: at the first use, with the field related', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface S {
  a: vec2;
}
`,
      [B]: `"use typeshade";
import { S } from "./io.shade.ts";
@vertex
export function v1(x: f32, first: S): builtin<"position"> {
  return vec4(first.a, x, 1.);
}
@vertex
export function v2(second: S): builtin<"position"> {
  return vec4(second.a, 0., 1.);
}
`,
    };
    bothSay(files, {
      [B]: [
        {
          code: 'TS8010',
          message:
            '"S.a" has no location and its uses give it 1 as an input of "v1" and 0 as an input of "v2": write location<n, T> on it.',
          file: 'b.shade.ts',
          at: 'first: S',
          related: ['io.shade.ts: a: vec2;'],
        },
      ],
    });
  });

  it('a field a vertex input numbers and a fragment input then numbers differently: at the first use', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface S {
  a: vec2;
}
`,
      [B]: `"use typeshade";
import { S } from "./io.shade.ts";
interface VsOut {
  pos: builtin<"position">;
  k: f32;
  a: vec2;
}
@vertex
export function vs(first: S): VsOut {
  return { pos: vec4(first.a, 0., 1.), k: 1., a: first.a };
}
@fragment
export function fs(second: S): vec4 {
  return vec4(second.a, 0., 1.);
}
`,
    };
    bothSay(files, {
      [B]: [
        {
          code: 'TS8010',
          message:
            '"S.a" has no location and its uses give it 0 as an input of "vs" and 1 as an input of "fs": write location<n, T> on it.',
          file: 'b.shade.ts',
          at: 'first: S',
          related: ['io.shade.ts: a: vec2;'],
        },
      ],
    });
  });

  it('a bool field at a location (TS8003): at the parameter, with the field related', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface P {
  uv: vec2;
  on: bool;
}
`,
      [B]: `"use typeshade";
import { P } from "./io.shade.ts";
${VS}@fragment
export function fs(v: P): vec4 {
  return vec4(v.uv, v.on ? 1. : 0., 1.);
}
`,
    };
    const said = compilerSays(files, B);
    expect(said.map((d) => [d.code, d.file, d.at, d.related])).toEqual([
      ['TS8003', 'b.shade.ts', 'v: P', ['io.shade.ts: on: bool;']],
    ]);
    expect(said[0]!.message).toMatch(/^"P\.on" is at a location and is "bool"; /);
    bothSay(files, { [B]: said });
  });

  it('an f64 field at a location (TS8038): at the parameter, with the field related', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface P {
  uv: vec2;
  d: f64;
}
`,
      [B]: `"use typeshade";
import { P } from "./io.shade.ts";
${VS}@fragment
export function fs(v: P): vec4 {
  return vec4(v.uv, f32(v.d), 1.);
}
`,
    };
    const said = compilerSays(files, B);
    expect(said.map((d) => [d.code, d.file, d.at, d.related])).toEqual([
      ['TS8038', 'b.shade.ts', 'v: P', ['io.shade.ts: d: f64;']],
    ]);
    expect(said[0]!.message).toMatch(/^Struct "P" field "d", a fragment input, carries f64: /);
    bothSay(files, { [B]: said });
  });

  it('an entry the entry file re-exports: on the name the re-export brings', () => {
    const files: Files = {
      [IO]: FS_IN,
      '/p/frag.shade.ts': `"use typeshade";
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
      [B]: `"use typeshade";
export { fs } from "./frag.shade.ts";
${VS}`,
    };
    bothSay(files, { [B]: [{ ...NO_LOCATION, at: 'fs' }] });
  });
});

describe('a refusal in the body of an imported generic declaration stands at the use (#1186)', () => {
  it('a call that instantiates an imported generic function: at the call, once', () => {
    const files: Files = {
      [IO]: SAME,
      [B]: USES(
        'same',
        '  const x = same(v.uv.x, v.uv.y);\n  const y = same(p, p);\n  const z = same(p, p);\n' +
          '  return vec4(x ? 1. : 0., y ? 1. : 0., z ? 1. : 0., 1.);',
      ),
    };
    bothSay(files, { [B]: [refused('same(p, p)', ['io.shade.ts: a === b'])] });
  });

  it('reached through another imported generic function: at the call the entry file writes', () => {
    const files: Files = {
      [IO]: SAME,
      [B]: USES('both', '  return vec4(both(p, p) ? 1. : 0., 0., v.uv);'),
    };
    bothSay(files, { [B]: [refused('both(p, p)', ['io.shade.ts: a === b'])] });
  });

  it('reached through a generic function of the entry file: at the outermost call', () => {
    const files: Files = {
      [IO]: SAME,
      [B]: USES(
        'same',
        '  return vec4(mine(p) ? 1. : 0., 0., v.uv);',
        'function mine<T>(a: T): bool {\n  return same(a, a);\n}\n',
      ),
    };
    bothSay(files, { [B]: [refused('mine(p)', ['io.shade.ts: a === b'])] });
  });

  it('two refusals of one instance with one sentence: one diagnostic, with both sites', () => {
    const files: Files = {
      [IO]: SAME,
      [B]: USES('twice', '  return vec4(twice(p, p) ? 1. : 0., 0., v.uv);'),
    };
    bothSay(files, {
      [B]: [refused('twice(p, p)', ['io.shade.ts: a === b', 'io.shade.ts: b === a'])],
    });
  });

  it('an imported function that takes a function: at the call that hands it one', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface Q {
  a: f32;
}
export function fixed(f: (q: Q) => Q, q: Q): bool {
  return f(q) === q;
}
`,
      [B]: `"use typeshade";
import { fixed, Q } from "./io.shade.ts";
function keep(q: Q): Q {
  return q;
}
${VS}@fragment
export function fs(v: VsOut): vec4 {
  const q: Q = { a: v.uv.x };
  return vec4(fixed(keep, q) ? 1. : 0., 0., v.uv);
}
`,
    };
    bothSay(files, {
      [B]: [
        {
          code: 'TS8003',
          message: NO_IDENTITY.replace('=== P', '=== Q'),
          file: 'b.shade.ts',
          at: 'fixed(keep, q)',
          related: ['io.shade.ts: f(q) === q'],
        },
      ],
    });
  });

  it('a method of an imported generic class: where the entry file first writes the instance', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export class Box<T> {
  x: T;
  same(o: T): bool {
    return this.x === o;
  }
}
`,
      [B]: USES(
        'Box',
        '  const first: Box<P> = { x: { a: 1. } };\n  const second: Box<P> = { x: { a: 2. } };\n' +
          '  return vec4(first.same(p) ? 1. : 0., second.same(p) ? 1. : 0., v.uv);',
      ),
    };
    const said = refused('Box<P>', ['io.shade.ts: this.x === o']);
    bothSay(files, { [B]: [said] });
    const at = compile(files[B]!, { fileName: B, readDocument: (name) => files[name] })
      .diagnostics[0]!;
    expect(files[B]!.slice(at.start - 'const first: '.length, at.start)).toBe('const first: ');
  });

  it('an imported generic interface (TS8010): at the type that reaches it', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface Pair<T> {
  a: T;
  uv: vec2;
}
`,
      [B]: `"use typeshade";
import { Pair } from "./io.shade.ts";
${VS}@fragment
export function fs(v: Pair<vec3>): vec4 {
  return vec4(v.a, v.uv.x);
}
`,
    };
    bothSay(files, {
      [B]: [
        {
          code: 'TS8010',
          message:
            '"Pair" is a generic interface; a generic struct is written as a class, class Pair<T> { a: T; uv: vec2 } (surface §32).',
          file: 'b.shade.ts',
          at: 'Pair<vec3>',
          related: ['io.shade.ts: Pair'],
        },
      ],
    });
  });
});
