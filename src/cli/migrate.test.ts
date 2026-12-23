// `typeshade migrate` (change 0130, with change 0140): the stage calls of change 0111 rewritten to the
// stage attributes, an `export default` entry to a named one, the decorated form on a parameter or
// a field to the attribute type, and no `!` on a field or a local, keeping every byte it does not
// need to change. The rewrite is held to the compiler: each registered example, migrated, gives
// the WGSL, the GLSL ES 3.00 and the diagnostic codes the example gives as written.
// A parameter qualifier, `@inout` or `@out`, is deleted from an object parameter, and left on a
// number or a vector with a line that says the function must return its value (change 0142).
// A built-in value's written type that WGSL fixes is deleted, `builtin<"vertex_index">` (Rule 6.6,
// change 0135).

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CORPUS_FILES } from '../../examples/_example-file.js';
import { migrateSource } from './migrate.js';
import { runCli, type CliHost } from './run.js';
import { compile } from '../compiler/ts/compile.js';
import { withEditor } from '../testing/both-halves.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('migrateSource', () => {
  it.each([
    'import * as M from "./lib.shade";',
    'import { M } from "./mid.shade";',
    'import { L as M } from "./mid.shade";',
    'import type { M } from "./mid.shade";',
    'import M from "./mid.shade";',
  ])('keeps the qualifier on a type of the namespace of %s, which may be a number', (line) => {
    const source =
      `"use typeshade";\n${line}\n` + 'function w(@inout s: M.S): void { s = s + 1.; }\n';
    const migrated = migrateSource(source, 'a.shade.ts');
    expect(migrated.text).toBe(source);
    expect(migrated.skipped).toHaveLength(1);
  });

  it('deletes the qualifier from an object of a class of a namespace of the file', () => {
    const source =
      '"use typeshade";\nnamespace M { export class P { x: f32 = 1.; } }\n' +
      'function w(@inout p: M.P): void { p.x = 5.; }\n';
    const migrated = migrateSource(source, 'a.shade.ts');
    expect(migrated.text).toBe(source.replace('@inout ', ''));
    expect(migrated.skipped).toEqual([]);
  });

  it('rewrites each stage call to its attribute, and keeps the rest of the text', () => {
    const before = `"use typeshade";
// A comment the rewrite keeps.
class VsOut {
  pos!: builtin<"position", { invariant: true }>;
  @location(0) uv: vec2;
  c!: location<1, vec4>;
}
declare const out: storage<array<f32>, "read_write">;
export const vs = vertex(function vs(i: builtin<"vertex_index">): VsOut {
  let b!: f32;
  b = 2.;
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(b, 0.), c: vec4(1.) };
});
export const fs = fragment((v: VsOut): location<0, vec4> => v.c * v.uv.x);
namespace N {
  export const main = compute([8, 8], function main(gid: builtin<"global_invocation_id">): void {
    out[gid.x] = 1.;
  });
}
export const scale = workgroup_size([128], function (xs: array<f32>) {
  for (let i = 0; i < xs.length; i++) { const v = xs[i] * 2.; }
});
`;
    const after = `"use typeshade";
// A comment the rewrite keeps.
class VsOut {
  pos: builtin<"position", { invariant: true }>;
  uv: location<0, vec2>;
  c: location<1, vec4>;
}
declare const out: storage<array<f32>, "read_write">;
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  let b: f32;
  b = 2.;
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(b, 0.), c: vec4(1.) };
}
@fragment
export function fs(v: VsOut): location<0, vec4> { return v.c * v.uv.x; }
namespace N {
  @compute([8, 8])
  export function main(gid: builtin<"global_invocation_id">): void {
    out[gid.x] = 1.;
  }
}
@workgroup_size([128])
export function scale(xs: array<f32>) {
  for (let i = 0; i < xs.length; i++) { const v = xs[i] * 2.; }
}
`;
    const result = migrateSource(before);
    expect(result.text).toBe(after);
    expect(result.skipped).toEqual([]);
    // The rewrite is idempotent: a migrated file has nothing left to rewrite.
    expect(migrateSource(after)).toEqual({ text: after, changes: 0, skipped: [] });
    // The file as written is refused, once on each stage call (Rule 6.7, change 0140), and
    // warned once on the decorated field; the file the rewrite writes compiles, with no
    // diagnostic. So an author with a refused call has the tool the refusal names.
    const refusal = (callee: string, written: string) =>
      `error TS8028 ${callee === 'workgroup_size' ? "a kernel's size" : 'a stage'} is an attribute on the function declaration: write "${written}", or run "typeshade migrate" (change 0130)`;
    expect(
      withEditor(compile)(before)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.category} ${d.code} ${d.message}`),
    ).toEqual([
      refusal('vertex', '@vertex export function vs(…)'),
      refusal('fragment', '@fragment export function fs(…)'),
      refusal('compute', '@compute([8, 8]) export function main(…)'),
      refusal('workgroup_size', '@workgroup_size([128]) export function scale(…)'),
    ]);
    expect(compile(before).wgsl).toBeUndefined();
    expect(compile(after).diagnostics).toEqual([]);
    expect(compile(after).wgsl).toContain('@compute @workgroup_size(8, 8)');
  });

  it('deletes a qualifier from an object parameter and the type form with it (change 0142)', () => {
    const before = `"use typeshade";
class P { x: f32 = 0; }
function fill(@inout xs: array<f32, 3>, @out p: P): void { xs[0] = 1.; p.x = 2.; }
function typed(xs: inout<array<f32, 3>>, p: out<P>): void { xs[0] = 1.; p.x = 2.; }
namespace N { export function grow(@inout xs: array<f32, 3>): void { xs[1] = 1.; } }
`;
    const result = migrateSource(before);
    expect(result.text).toBe(`"use typeshade";
class P { x: f32 = 0; }
function fill(xs: array<f32, 3>, p: P): void { xs[0] = 1.; p.x = 2.; }
function typed(xs: array<f32, 3>, p: P): void { xs[0] = 1.; p.x = 2.; }
namespace N { export function grow(xs: array<f32, 3>): void { xs[1] = 1.; } }
`);
    expect(result.changes).toBe(5);
    expect(result.skipped).toEqual([]);
    expect(compile(before).diagnostics.filter((d) => d.category === 'error')).not.toEqual([]);
    expect(compile(result.text).diagnostics).toEqual([]);
    expect(migrateSource(result.text).changes).toBe(0);
  });

  it('leaves a qualifier on a number or a vector, and says the function must return it (change 0142)', () => {
    const kept = `"use typeshade";
function swap(@inout a: f32, @inout b: f32): void { const t = a; a = b; b = t; }
function add(a: f32, b: f32, @out c: vec2): void { c = vec2(a + b); }
function typed(v: inout<f32>): void { v = 1.; }
`;
    const result = migrateSource(kept);
    expect(result.text).toBe(kept);
    expect(result.changes).toBe(0);
    const why =
      'the function must return its value, and the call writes [a, b] = f(a, b) for more than one (change 0142)';
    expect(result.skipped).toEqual([
      `line 2: parameter "a" is @inout: ${why}`,
      `line 2: parameter "b" is @inout: ${why}`,
      `line 3: parameter "c" is @out: ${why}`,
      `line 4: parameter "v" is inout<f32>: ${why}`,
    ]);
  });

  it("deletes a built-in value's written type that WGSL fixes (change 0135, decision D1.2)", () => {
    const before = `"use typeshade";
interface VsOut {
  pos: builtin<"position", vec4, { invariant: true }>;
  cd: builtin<"clip_distances", array<f32, 2>>;
  uv: location<0, vec2>;
}
class Legacy {
  @builtin("position") @invariant pos: vec4;
  @builtin("clip_distances") cd: array<f32, 2>;
}
@vertex
export function vs(i: builtin<'vertex_index', u32>, n: builtin<"instance_index", u32>): VsOut {
  return { pos: vec4(f32(i + n)), cd: [0., 0.], uv: vec2(0.) };
}
@fragment
export function fs(v: VsOut, @builtin("front_facing") ff: bool, bad: builtin<"sample_index", f32>): vec4 {
  return vec4(v.uv, ff ? 1. : 0., bad);
}
`;
    const after = `"use typeshade";
interface VsOut {
  pos: builtin<"position", { invariant: true }>;
  cd: builtin<"clip_distances", array<f32, 2>>;
  uv: location<0, vec2>;
}
class Legacy {
  pos: builtin<"position", { invariant: true }>;
  cd: builtin<"clip_distances", array<f32, 2>>;
}
@vertex
export function vs(i: builtin<'vertex_index'>, n: builtin<"instance_index">): VsOut {
  return { pos: vec4(f32(i + n)), cd: [0., 0.], uv: vec2(0.) };
}
@fragment
export function fs(v: VsOut, ff: builtin<"front_facing">, bad: builtin<"sample_index", f32>): vec4 {
  return vec4(v.uv, ff ? 1. : 0., bad);
}
`;
    // `clip_distances` keeps its type, a written location stays, and a type that is not WGSL's
    // (`TS8003`) is the author's to correct. The decorated form goes straight to the short form.
    const result = migrateSource(before);
    expect(result.text).toBe(after);
    expect(result.skipped).toEqual([]);
    expect(migrateSource(after).changes).toBe(0);
    // The compiler warns on exactly the types the rewrite deletes, and on none afterwards.
    const warned = (text: string): string[] =>
      compile(text)
        .diagnostics.filter((d) => /has the type WGSL gives it/.test(d.message))
        .map((d) => text.slice(d.start, d.start + d.length));
    expect(warned(before)).toEqual(['vec4', 'u32', 'u32']);
    expect(warned(after)).toEqual([]);
  });

  it('leaves a type form that is no parameter, and names it', () => {
    const result = migrateSource(`"use typeshade";
type R = inout<f32>;
export function f(): f32 { let x: out<f32> = 1.; return x; }
`);
    expect(result.changes).toBe(0);
    expect(result.skipped).toEqual([
      'line 2: "inout<f32>" is no parameter\'s type: write the type by hand',
      'line 3: "out<f32>" is no parameter\'s type: write the type by hand',
    ]);
  });

  it('names an entry, "export default" being no name (Rule 8.1)', () => {
    const before = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([8]) export default function k(gid: builtin<"global_invocation_id">) { out[gid.x] = 1.; }
`;
    const after = before.replace('export default function', 'export function');
    expect(migrateSource(before)).toEqual({ text: after, changes: 1, skipped: [] });
    expect(migrateSource(after)).toEqual({ text: after, changes: 0, skipped: [] });
    // The entry as written is refused on `default` (Rule 8.1, change 0140); the named entry the
    // rewrite writes compiles, with no diagnostic.
    expect(
      withEditor(compile)(before).diagnostics.map((d) => `${d.category} ${d.code} ${d.message}`),
    ).toEqual(['error TS8028 an entry takes its declaration\'s name; write "export function k"']);
    expect(compile(after).diagnostics).toEqual([]);
    expect(compile(after).wgsl).toContain('fn k(');
  });

  it("keeps a file in the language's form as it is", () => {
    const source = `"use typeshade";
@vertex
export function vs(i: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(i)); }
@fragment export function fs(): location<0, vec4> { return vec4(1.); }
`;
    expect(migrateSource(source)).toEqual({ text: source, changes: 0, skipped: [] });
  });

  it('names a form it leaves as written', () => {
    // A filter on a helper was named here until change 0132 made the migration delete it; a
    // decorator the rewrite does not know beside it still leaves the function as written.
    expect(
      migrateSource(`"use typeshade";
@diagnostic("off", "derivative_uniformity") @bogus
function helper(): f32 { return 1.; }
`).skipped,
    ).toEqual(['line 2: "helper" carries a decorator the rewrite does not know']);
    // A wrapped function with a name of its own: the entry would have two.
    expect(
      migrateSource(`"use typeshade";
export const fs = fragment(function other(): location<0, vec4> { return vec4(1.); });
`).skipped,
    ).toEqual([
      'line 2: the function "other" that "fs" wraps has a name of its own; an entry takes one name',
    ]);
  });

  it('deletes the diagnostic filter wherever it is written (change 0132, item 7)', () => {
    const before = `"use typeshade";
declare const t: texture_2d<f32>;
declare const s: sampler;
@diagnostic("off", "derivative_uniformity")
function helper(uv: vec2): vec4 { return textureSample(t, s, uv); }
export const fs = fragment(function fs(uv: location<0, vec2>): vec4 {
  if (uv.x > 0.5) { return helper(uv); }
  return vec4(0.);
}, { diagnostic: ["off", "derivative_uniformity"] });
export const main = compute(
  [64],
  function main(): void {},
  { diagnostic: ["off", "derivative_uniformity"] },
);
`;
    const after = `"use typeshade";
declare const t: texture_2d<f32>;
declare const s: sampler;
function helper(uv: vec2): vec4 { return textureSample(t, s, uv); }
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  if (uv.x > 0.5) { return helper(uv); }
  return vec4(0.);
}
@compute([64])
export function main(): void {}
`;
    const result = migrateSource(before);
    expect(result).toEqual({ text: after, changes: 3, skipped: [] });
    expect(migrateSource(after)).toEqual({ text: after, changes: 0, skipped: [] });
    // The source the migration leaves compiles: the sample under the branch is rewritten.
    expect(withEditor(compile)(before).diagnostics.map((d) => d.code)).toEqual([
      'TS8028',
      'TS8028',
      'TS8028',
    ]);
    expect(compile(after).diagnostics).toEqual([]);
    expect(compile(after).wgsl).toContain('textureSampleGrad(');
  });

  it('leaves a stage call whose options hold more than the filter, and names it', () => {
    const source = `"use typeshade";
export const fs = fragment(function fs(): vec4 { return vec4(0.); }, { diagnostic: ["off", "derivative_uniformity"], bogus: 1 });
`;
    expect(migrateSource(source)).toEqual({
      text: source,
      changes: 0,
      skipped: ['line 2: the options of "fragment" hold more than the diagnostic filter'],
    });
  });
});

describe('every registered example, migrated, compiles as it did', () => {
  const dir = join(ROOT, 'examples');
  const files = CORPUS_FILES;
  const readDocument = (uri: string): string | undefined => {
    try {
      return readFileSync(new URL(uri), 'utf8');
    } catch {
      return undefined;
    }
  };
  for (const file of files) {
    it(file, () => {
      const path = join(dir, file);
      const source = readFileSync(path, 'utf8');
      const migrated = migrateSource(source, file);
      expect(migrated.skipped).toEqual([]);
      const options = { fileName: pathToFileURL(path).href, readDocument };
      // The same WGSL, GLSL and diagnostics, but for an entry's span, which starts at its
      // attribute.
      const codes = (r: ReturnType<typeof compile>) =>
        JSON.stringify([r.wgsl, r.glsl, r.diagnostics.map((d) => [d.code, d.category, d.message])]);
      expect(codes(compile(migrated.text, options))).toBe(codes(compile(source, options)));
      // And the rewrite is idempotent.
      expect(migrateSource(migrated.text, file).changes).toBe(0);
    });
  }
});

describe('typeshade migrate', () => {
  const host = (files: Record<string, string>) => {
    const out: string[] = [];
    const err: string[] = [];
    const h: CliHost = {
      cwd: '/p',
      readFile: (path) => files[path],
      writeFile: (path, text) => void (files[path] = text),
      isSymbolicLink: () => false,
      realPath: (path) => path,
      kind: (path) =>
        files[path] !== undefined
          ? 'file'
          : Object.keys(files).some((f) => f.startsWith(`${path}/`))
            ? 'directory'
            : undefined,
      list: (path) => [
        ...new Set(
          Object.keys(files)
            .filter((f) => f.startsWith(`${path}/`))
            .map((f) => f.slice(path.length + 1).split('/')[0]!),
        ),
      ],
      stdout: (text) => void out.push(text),
      stderr: (text) => void err.push(text),
    };
    return { h, out, err };
  };
  const OLD = `"use typeshade";\nexport const fs = fragment(function fs(): vec4 { return vec4(1.); });\n`;

  it('--check fails on a file with a stage call and writes nothing; migrate rewrites it', () => {
    const files: Record<string, string> = { '/p/a.shade.ts': OLD };
    const checked = host(files);
    expect(runCli(['migrate', '--check'], checked.h, { version: '0' })).toBe(1);
    expect(checked.err.join('')).toContain('a.shade.ts writes a form typeshade migrate rewrites');
    expect(files['/p/a.shade.ts']).toBe(OLD);

    const done = host(files);
    expect(runCli(['migrate'], done.h, { version: '0' })).toBe(0);
    expect(files['/p/a.shade.ts']).toBe(
      `"use typeshade";\n@fragment\nexport function fs(): vec4 { return vec4(1.); }\n`,
    );
    expect(runCli(['migrate', '--check'], host(files).h, { version: '0' })).toBe(0);
  });
});
