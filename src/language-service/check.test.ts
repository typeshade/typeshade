// Verifies: Rule 10.3 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import type { Diagnostic } from 'typescript/sync';
import { withInMemoryProject } from '../compiler/ts/program/in-memory-program.js';
import { CORPUS_FILES } from '../../examples/_example-file.js';
import { SHADE_DTS } from './ambient.js';
import { checkAndCompile, checkDocuments, checkOpenDocument, type CheckDocument } from './check.js';
import { compile } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from './service.js';

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const doc = (path: string, text: string): CheckDocument => ({ path, uri: `/p/${path}`, text });

const VALID = `"use typeshade";
export function shade(n: vec3, l: vec3, albedo: vec3): vec3 {
  const d = max(dot(n, l), 0.);
  const lit = albedo * d + albedo * 0.1;
  return normalize(n + l) * 0.5 + lit;
}
`;

function plainTsc(text: string): readonly Diagnostic[] {
  const files = [
    { fileName: '/shade.d.ts', text: SHADE_DTS },
    { fileName: '/a.shade.ts', text },
  ];
  const options = {
    noLib: true,
    strict: true,
    experimentalDecorators: true,
    target: ScriptTarget.ES2022,
  };
  return withInMemoryProject(files, options, (project) =>
    project.program.getSemanticDiagnostics('/a.shade.ts'),
  );
}

describe('typeshade check', () => {
  it('reports nothing on vector arithmetic the compiler accepts, where plain tsc reports it', () => {
    expect(
      plainTsc(VALID).map((d) => d.code),
      'plain tsc no longer reports the vector arithmetic; the reason this command exists moved',
    ).toEqual([2362, 2362, 2322, 2365]);
    const report = checkDocuments([doc('valid.shade.ts', VALID)]);
    expect(report.diagnostics).toEqual([]);
    expect(report.errors).toBe(0);
  });

  it('merges the TypeScript half, the TypeShade half and their positions', () => {
    const text = `"use typeshade";
export function fogFactor(dist: f32, density: f32): f32 {
  const f = exp(-density * dist);
  f = clmap(f, 0., 1.);
  return f;
}
`;
    const report = checkDocuments([doc('fog.shade.ts', text)]);
    const rows = report.diagnostics.map((d) => `${d.line}:${d.column} ${d.source} ${d.code}`);
    expect(rows).toEqual(['4:3 typeshade TS8005', '4:7 typeshade TS8004']);
    const typo = report.diagnostics.find((d) => d.code === 'TS8004')!;
    expect(typo.message).toBe('Unknown function "clmap". Did you mean "clamp"?');
    expect(typo).toMatchObject({ file: 'fog.shade.ts', endLine: 4, endColumn: 12, length: 5 });
    expect(report.errors).toBe(2);
  });

  it('prints the spelling fix for an unknown name once, in the sentence the build prints', () => {
    const text = `"use typeshade";
export function f(x: f32): f32 {
  return clmap(x, 0., 1.);
}
`;
    const report = checkDocuments([doc('typo.shade.ts', text)]);
    expect(report.diagnostics.map((d) => `${d.source} ${d.code} ${d.message}`)).toEqual([
      'typeshade TS8004 Unknown function "clmap". Did you mean "clamp"?',
    ]);
  });

  it("prints TypeShade's spelling of a GLSL or HLSL name the compiler did not read (#218)", () => {
    const text = `"use typeshade";
export function f(a: f32, b: f32): f32 {
  const w = [fmod(a, 2.), lerp(a, b, 0.5)];
  return a;
}
`;
    const report = checkDocuments([doc('list.shade.ts', text)]);
    expect(
      report.diagnostics.map((d) => `${d.line}:${d.column} ${d.source} ${d.code} ${d.message}`),
    ).toEqual([
      '3:14 typeshade TS8004 Unknown function "fmod". HLSL\'s fmod is the % operator, which truncates like fmod; mod() floors.',
      '3:27 typeshade TS8004 Unknown function "lerp". HLSL\'s lerp is mix here.',
    ]);
    expect(report.errors).toBe(2);
    const typed = text.replace('const w =', 'const w: array<f32, 2> =');
    expect(
      checkDocuments([doc('typed.shade.ts', typed)]).diagnostics.map(
        (d) => `${d.code} ${d.message}`,
      ),
    ).toEqual(report.diagnostics.map((d) => `${d.code} ${d.message}`));
  });

  it("carries the backends' verdict, which the language service never computes (Rule 12.3)", () => {
    const render = `"use typeshade";
declare const scale: uniform<array<array<vec4, 2>, 2>>;

@fragment export function fs(): vec4 {
  return scale[0][0];
}
`;
    const report = checkDocuments([doc('render.shade.ts', render)]);
    expect(report.diagnostics.map((d) => `${d.severity} ${d.code}`)).toEqual(['warning TS8015']);
    expect(report.diagnostics[0]!.message).toContain("uniform binding 'scale' must be a struct");
    expect(report.errors).toBe(0);
    expect(report.warnings).toBe(1);

    const compute = `"use typeshade";
declare const data: storage<array<f32>, "read_write">;

@compute([64]) export function main(gid: builtin<"global_invocation_id">) {
  data[gid.x] = 1.;
}
`;
    expect(checkDocuments([doc('compute.shade.ts', compute)]).diagnostics).toEqual([]);

    const both = `"use typeshade";
declare const img: storage<array<f32>, "read_write">;

@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(img[u32(p.x)], 0., 0., 1.);
}

@compute([4]) export function cs(g: builtin<"global_invocation_id">) {
  img[g.x] = 2.;
}
`;
    expect(checkDocuments([doc('both.shade.ts', both)]).diagnostics).toEqual([]);
    const textured = both
      .replace(
        'declare const img',
        'declare const t: texture_storage_2d<"rgba8snorm", "write">;\ndeclare const img',
      )
      .replace(
        'img[g.x] = 2.;',
        'img[g.x] = 2.;\n  textureStore(t, vec2<i32>(0, 0), vec4<f32>(1., 0., 0., 1.));',
      );
    const warned = checkDocuments([doc('textured.shade.ts', textured)]);
    expect(warned.diagnostics.map((d) => `${d.severity} ${d.code}`)).toEqual(['warning TS8015']);
    expect(warned.diagnostics[0]!.message).toContain(
      'compute entry \'cs\' has no WebGL2 pass program: it reaches the texture_storage_2d<rgba8snorm, write> "t", a format that is not supported yet on the WebGL2 tier (Rule 10.5)',
    );
  });

  it('checks each file on its own, so two TypeScript scripts do not collide', () => {
    const script = `"use typeshade";
interface FsOut {
  color: location<0, vec4>;
}

@fragment function fs(): FsOut {
  return { color: vec4(1.) };
}
`;
    const report = checkDocuments([doc('a.shade.ts', script), doc('b.shade.ts', script)]);
    expect(report.diagnostics).toEqual([]);
  });

  it('reports no deprecation warning, asked or not: no window is open (Rule 13.10)', () => {
    const text = `"use typeshade";
export function f(): f32 {
  let i = 0;
  i = i + 1.;
  return i;
}
`;
    expect(checkDocuments([doc('d.shade.ts', text)]).diagnostics).toEqual([]);
    const asked = checkDocuments([doc('d.shade.ts', text)], { deprecations: true });
    expect(asked.diagnostics).toEqual([]);
  });

  it('finds no error in any example shader, the corpus the compile gate proves valid', () => {
    const dir = join(PKG_DIR, 'examples');
    const docs = CORPUS_FILES.map((f) => ({
      path: `examples/${f}`,
      uri: join(dir, f),
      text: readFileSync(join(dir, f), 'utf8'),
    }));
    expect(docs.length, 'read no examples — the reader is broken').toBeGreaterThanOrEqual(60);
    const report = checkDocuments(docs, { readDocument: (uri) => readFileSync(uri, 'utf8') });
    expect(
      report.diagnostics
        .filter((d) => d.severity === 'error')
        .map((d) => `${d.file}:${d.line} ${d.code} ${d.message}`),
    ).toEqual([]);
    for (const d of report.diagnostics)
      expect(`${d.severity} ${d.code}${d.code === 'TS8070' ? ` ${d.file}` : ''}`).toMatch(
        /^warning (TS8015|TS8070 examples\/gallery\/loop-on-cpu\/loop-on-cpu\.shade\.ts)$/,
      );
    expect(report.diagnostics.filter((d) => d.code === 'TS8070')).toHaveLength(6);
  });
});

describe('checkOpenDocument: the same check over a service the caller keeps', () => {
  it('reports what checkDocuments reports, for the one document asked about', () => {
    const text = `"use typeshade";
declare const scale: uniform<f32>;

@fragment export function fs(): vec4 {
  const y = 1.;
  y = 2.;
  return vec4(scale, colr, 0., 1.);
}
`;
    const other = `"use typeshade";
export function g(x: f32): f32 {
  return nope;
}
`;
    const service = createTypeshadeLanguageService();
    service.openDocument('/p/a.shade.ts', text);
    service.openDocument('/p/b.shade.ts', other);
    const kept = checkOpenDocument(service, doc('a.shade.ts', text));
    expect<unknown>(kept).toEqual(checkDocuments([doc('a.shade.ts', text)]).diagnostics);
    expect(kept.map((d) => `${d.severity} ${d.code}`)).toEqual(['error TS8005', 'error TS8022']);
    expect(kept.every((d) => d.file === 'a.shade.ts')).toBe(true);
  });

  // Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/).
  it('checks a module a document imports once, under its own path, and its mistakes there', () => {
    const app = `"use typeshade";
import { g } from "./lib/util.shade.ts";
export function f(x: f32): f32 {
  return g(x);
}
`;
    const util = `"use typeshade";
export function g(x: f32): f32 {
  return zork(x);
}
`;
    const disk: Record<string, string> = { '/p/lib/util.shade.ts': util };
    const report = checkDocuments([doc('app.shade.ts', app)], { readDocument: (u) => disk[u] });
    expect(report.files).toEqual(['app.shade.ts', 'lib/util.shade.ts']);
    expect(report.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.code}`)).toEqual([
      'lib/util.shade.ts:3:10 TS8004',
    ]);
    const both = checkDocuments([doc('app.shade.ts', app), doc('lib/util.shade.ts', util)], {
      readDocument: (u) => disk[u],
    });
    expect(both.files).toEqual(['app.shade.ts', 'lib/util.shade.ts']);
    expect(both.errors).toBe(1);
  });
});

describe('checkAndCompile', () => {
  const LIB = '"use typeshade";\nexport function twice(x: f32): f32 { return x * 2.; }\n';
  const programOf = (body: string): CheckDocument => ({
    path: 'a.shade.ts',
    uri: '/p/a.shade.ts',
    text: `"use typeshade";\nimport { twice } from "./lib.shade.ts";\n@fragment export function fs(uv: location<0, vec2>): vec4 { return ${body}; }\n`,
  });
  const readDocument = (uri: string): string | undefined =>
    uri === '/p/lib.shade.ts' ? LIB : undefined;

  it.each(['vec4(twice(uv.x), 0., 0., 1.)', 'vec4(twice(uv), 0., 0., 1.)'])(
    'gives the report of the check and the compile of the document, not of an import: %s',
    (body) => {
      const doc = programOf(body);
      const service = createTypeshadeLanguageService({ readDocument });
      const { report, compiled } = checkAndCompile(service, doc, { readDocument });
      const alone = compile(doc.text, { fileName: doc.uri, readDocument });
      expect(report).toEqual(checkDocuments([doc], { readDocument }));
      expect(report.files).toEqual(['a.shade.ts', 'lib.shade.ts']);
      expect(compiled.module).toEqual(alone.module);
      expect(compiled.wgsl).toEqual(alone.wgsl);
      expect(compiled.diagnostics).toEqual(alone.diagnostics);
    },
  );
});
