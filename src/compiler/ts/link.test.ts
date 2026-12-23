// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 8.9 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 8.13 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSources } from './module.js';
import { linkProgram } from './link.js';
import { runCli, type CliHost } from '../../cli/run.js';
import { TS_CODES } from './codes.js';
import { validate } from '../../core/passes/validate.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import type { TypeshadeDiagnostic } from '../../language-service/types.js';
import { keepHelpers } from '../../core/testing/keep-helpers.js';

type Files = Readonly<Record<string, string>>;

const D = '"use typeshade";\n';

describe('Windows source identity at the linker boundary', () => {
  it.each(['default', 'custom'] as const)(
    'parses a cycle through a native root only once with the %s resolver',
    (kind) => {
      const main = 'C:/project/main.shade.ts';
      const lib = 'C:/project/lib.shade.ts';
      const files: Files = {
        [main]: `${D}import { twice } from "./lib.shade.ts";\nexport function seed(): f32 { return 3.; }\nexport function f(): f32 { return twice(); }\n`,
        [lib]: `${D}import { seed } from "./main.shade.ts";\nexport function twice(): f32 { return seed() * 2.; }\n`,
      };
      const reads: string[] = [];
      const hooks = {
        readDocument: (file: string): string | undefined => {
          reads.push(file);
          return files[file];
        },
        ...(kind === 'custom'
          ? {
              resolveImport: (_from: string, specifier: string): string =>
                (specifier.includes('lib') ? lib : main).replace(/\//g, '\\'),
            }
          : {}),
      };
      const native = main.replace(/\//g, '\\');
      const linked = linkProgram([{ fileName: native, text: files[main]! }], hooks);
      expect(linked.diagnostics).toEqual([]);
      expect(linked.files.map((f) => f.name)).toEqual([main, lib]);
      expect(reads).toEqual([lib]);
      const result = compile(files[main]!, { fileName: native, ...hooks });
      expect(result.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(result.eval('f')).toBe(6);
    },
  );
});

const entryOf = (files: Files): string => Object.keys(files)[0]!;

const compiled = (files: Files) => {
  const entry = entryOf(files);
  return compile(files[entry]!, { fileName: entry, readDocument: (f) => files[f] });
};

const edited = (files: Files, uri = entryOf(files)) => {
  const service = createTypeshadeLanguageService({ readDocument: (u) => files[u] });
  service.openDocument(uri, files[uri]!);
  return service.getDiagnostics(uri);
};

const editedEach = (files: Files): string[] =>
  Object.keys(files)
    .filter((uri) => uri.endsWith('.shade.ts'))
    .flatMap((uri) => edited(files, uri).map((d) => `${uri} ${d.source} ${d.code} ${d.message}`));

const checkStatus = (files: Files): number => {
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: () => undefined,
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
    stdout: () => undefined,
    stderr: () => undefined,
  };
  return runCli(['check'], host, { version: '0.0.0' });
};

const errorsOf = (files: Files): string[] =>
  compiled(files)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.fileName}:${d.line}:${d.character} ${d.code} ${d.message}`);

const NOISE = `${D}
function hash32(x: u32): u32 {
  const a = (x ^ (x >> 16)) * 0x85ebca77;
  const b = (a ^ (a >> 13)) * 0xc2b2ae3d;
  return b ^ (b >> 16);
}

function hash(p: vec2): f32 {
  const h = hash32(u32(i32(p.x)) ^ hash32(u32(i32(p.y))));
  return f32(h >> 8) * 5.9604644775390625e-8;
}

export function noise(p: vec2): f32 {
  const i = floor(p);
  const f = fract(p);
  const u: vec2 = f * f * (vec2(3.) - f * 2.);
  return mix(
    mix(hash(i), hash(i + vec2(1., 0.)), u.x),
    mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x),
    u.y,
  );
}

export function fbm(p: vec2): f32 {
  return noise(p) * 0.5 + noise(p * 2.02) * 0.25 + noise(p * 4.08) * 0.125;
}
`;

const manifest = (fields: object): string => JSON.stringify(fields);

const SHADE_NOISE = (root: string, version = '1.2.0'): Files => ({
  [`${root}package.json`]: manifest({
    name: 'shade-noise',
    version,
    exports: {
      '.': { typeshade: './src/index.shade.ts', default: './dist/index.js' },
      './*': { typeshade: './src/*.shade.ts' },
    },
  }),
  [`${root}src/index.shade.ts`]: `${D}export { fbm } from "./noise.shade.ts";\n`,
  [`${root}src/noise.shade.ts`]: NOISE,
  [`${root}src/scale.shade.ts`]: `${D}export function scale(x: f32): f32 {\n  return x * 3.;\n}\n`,
  [`${root}dist/index.js`]: 'export function fbm() {\n  return 0;\n}\n',
});

const ACCEPTED: readonly (readonly [string, Files, (readonly unknown[])?, unknown?])[] = [
  [
    'a function, called from an entry point',
    {
      '/p/clouds.shade.ts': `${D}import { fbm } from "./noise.shade.ts";

class Uniforms {
  time: f32;
}

declare const U: uniform<Uniforms>;

interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}

@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  const x = f32(vi & 1) * 4. - 1.;
  const y = f32(vi >> 1) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x * 0.5 + 0.5, y * 0.5 + 0.5) };
}

@fragment export function fs(vo: VsOut): vec4 {
  const f = fbm(vo.uv * 6. + vec2(U.time * 0.1, 0.));
  return vec4(vec3(f), 1.);
}
`,
      '/p/noise.shade.ts': NOISE,
    },
  ],
  [
    'a class, named as a parameter type and as a local type',
    {
      '/p/main.shade.ts': `${D}import { Light, make } from "./light.shade.ts";
export function f(x: f32, l: Light): f32 {
  const m: Light = make(x);
  return m.power + l.power;
}
`,
      '/p/light.shade.ts': `${D}export class Light {
  dir: vec3;
  power: f32;
}
export function make(x: f32): Light {
  return { dir: vec3(0., 0., 1.), power: x };
}
`,
    },
    [2, { dir: [0, 0, 1], power: 3 }],
    5,
  ],
  [
    "an enum, a constant, the library's own constant and a constant read at module scope",
    {
      '/p/main.shade.ts': `${D}import { Mode, PI, scale } from "./lib.shade.ts";
const TAU: f32 = 2. * PI;
export function f(x: f32, m: i32): f32 {
  if (m === Mode.B) {
    return scale(x) + TAU;
  }
  return x;
}
`,
      '/p/lib.shade.ts': `${D}const K: f32 = 2.;
export const PI: f32 = 3.;
export enum Mode {
  A = 0,
  B = 1,
}
export function scale(x: f32): f32 {
  return x * K;
}
`,
    },
    [5, 1],
    16,
  ],
  [
    'a generic function, under another name, through the `.js` specifier',
    {
      '/p/main.shade.ts': `${D}import { twice as tw } from "./lib.shade.js";
export function f(x: f32): f32 {
  return tw(x) + tw(vec2(x, 1.)).y;
}
`,
      '/p/lib.shade.ts': `${D}export function twice<T extends f32 | vec2>(x: T): T {
  return x + x;
}
`,
    },
    [3],
    8,
  ],
  [
    'a re-export by name and every export of a file',
    {
      '/p/main.shade.ts': `${D}import { g, h } from "./index.shade.ts";
export function f(x: f32): f32 {
  return g(x) + h(x);
}
`,
      '/p/index.shade.ts': `${D}export { g } from "./g.shade.ts";
export * from "./h.shade.ts";
`,
      '/p/g.shade.ts': `${D}export function g(x: f32): f32 {
  return x + 10.;
}
`,
      '/p/h.shade.ts': `${D}export function h(x: f32): f32 {
  return x * 100.;
}
`,
    },
    [1],
    111,
  ],
  [
    'a module namespace, read as a value and as a type',
    {
      '/p/main.shade.ts': `${D}import * as geo from "./geo.shade.ts";
export function f(p: vec2): f32 {
  const q: geo.Pt = { v: p };
  return geo.len(q);
}
`,
      '/p/geo.shade.ts': `${D}export class Pt {
  v: vec2;
}
export function len(p: Pt): f32 {
  return length(p.v);
}
`,
    },
    [[3, 4]],
    5,
  ],
  [
    'two files that import each other, with no call cycle',
    {
      '/p/a.shade.ts': `${D}import { b } from "./b.shade.ts";
export function f(x: f32): f32 {
  return b(x) + 1.;
}
export function a(x: f32): f32 {
  return x * 2.;
}
`,
      '/p/b.shade.ts': `${D}import { a } from "./a.shade.ts";
export function b(x: f32): f32 {
  return a(x) + 3.;
}
`,
    },
    [1],
    6,
  ],
  [
    "a binding and a module variable of the library's, read through its functions",
    {
      '/p/main.shade.ts': `${D}import { bump, Camera, camera } from "./lib.shade.ts";
@fragment export function fs(): vec4 {
  const c: Camera = camera;
  return vec4(bump() + c.exposure);
}
`,
      '/p/lib.shade.ts': `${D}export class Camera {
  exposure: f32;
}
export declare const camera: uniform<Camera>;
let count: f32 = 0.;
export function bump(): f32 {
  count += 1.;
  return count;
}
`,
    },
  ],
  [
    'a function from a package, by its name, through the "typeshade" condition, two directories up',
    {
      '/p/src/scenes/main.shade.ts': `${D}import { fbm } from "shade-noise";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(vec3(fbm(uv * 6.)), 1.);
}
`,
      ...SHADE_NOISE('/p/node_modules/shade-noise/'),
    },
  ],
  [
    'a subpath of a package, by a * pattern of its "exports"',
    {
      '/p/main.shade.ts': `${D}import { scale } from "shade-noise/scale";
export function f(x: f32): f32 {
  return scale(x);
}
`,
      ...SHADE_NOISE('/p/node_modules/shade-noise/'),
    },
    [2],
    6,
  ],
  [
    'a scoped package with no "exports", by the path of its file',
    {
      '/p/main.shade.ts': `${D}import { scale } from "@shade/lib/scale.shade.js";
export function f(x: f32): f32 {
  return scale(x) + 1.;
}
`,
      '/p/node_modules/@shade/lib/package.json': manifest({ name: '@shade/lib', version: '0.1.0' }),
      '/p/node_modules/@shade/lib/scale.shade.ts': `${D}export function scale(x: f32): f32 {\n  return x * 4.;\n}\n`,
    },
    [2],
    9,
  ],
  [
    'a package that imports a package installed inside it',
    {
      '/p/main.shade.ts': `${D}import { warp } from "shade-warp";
export function f(x: f32): f32 {
  return warp(x);
}
`,
      '/p/node_modules/shade-warp/package.json': manifest({
        name: 'shade-warp',
        version: '0.3.0',
        exports: { '.': { typeshade: './src/warp.shade.ts' } },
      }),
      '/p/node_modules/shade-warp/src/warp.shade.ts': `${D}import { scale } from "shade-noise/scale";
export function warp(x: f32): f32 {
  return scale(x) + 0.5;
}
`,
      ...SHADE_NOISE('/p/node_modules/shade-warp/node_modules/shade-noise/'),
    },
    [2],
    6.5,
  ],
];

describe('a program the two halves both accept (Rule 3.9)', () => {
  for (const [name, files, args, answer] of ACCEPTED) {
    it(name, () => {
      expect(errorsOf(files)).toEqual([]);
      expect(edited(files).map((d) => `${d.source} ${d.code} ${d.message}`)).toEqual([]);
      const r = compiled(files);
      expect(r.wgsl).toBeDefined();
      if (args !== undefined) expect(r.eval('f', args)).toEqual(answer);
    });
  }
});

const REFUSED: readonly (readonly [string, Files, string])[] = [
  [
    'a path that names no file',
    {
      '/p/main.shade.ts': `${D}import { g } from "./nosie.shade.ts";\nexport function f(x: f32): f32 { return g(x); }\n`,
    },
    '2:19 Cannot find the shader module "./nosie.shade.ts" (looked for "/p/nosie.shade.ts").',
  ],
  [
    'a file that does not begin with the directive',
    {
      '/p/main.shade.ts': `${D}import { g } from "./util.ts";\nexport function f(x: f32): f32 { return g(x); }\n`,
      '/p/util.ts': 'export function g(x: number): number { return x; }\n',
    },
    '2:10 "g" is a function of "./util.ts", a plain TypeScript file. A shader module imports only constants from one.',
  ],
  [
    'a package no node_modules holds',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
    },
    '2:21 Cannot find the package "shade-noise" (looked in node_modules from "/p" up).',
  ],
  [
    'a scoped package path no node_modules holds, found by its name',
    {
      '/p/src/main.shade.ts': `${D}import { fbm } from "@shade/noise/lib/noise.shade.js";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
    },
    '2:21 Cannot find the package "@shade/noise" (looked in node_modules from "/p/src" up).',
  ],
  [
    'a subpath the package\'s "exports" does not name',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise/warp/domain";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/node_modules/shade-noise/package.json': manifest({
        name: 'shade-noise',
        exports: { '.': { typeshade: './src/index.shade.ts' } },
      }),
    },
    '2:21 "shade-noise" does not export "./warp/domain": its package.json "exports" names no module for it.',
  ],
  [
    'a subpath the package\'s "exports" maps to null',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise/internal/seed";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/node_modules/shade-noise/package.json': manifest({
        name: 'shade-noise',
        exports: { './*': { typeshade: './src/*.shade.ts' }, './internal/*': null },
      }),
      '/p/node_modules/shade-noise/src/internal/seed.shade.ts': NOISE,
    },
    '2:21 "shade-noise" does not export "./internal/seed": its package.json "exports" names no module for it.',
  ],
  [
    'the name alone of a package with no "exports", suggested from its main field',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/node_modules/shade-noise/package.json': manifest({
        name: 'shade-noise',
        main: './noise.shade.js',
      }),
      '/p/node_modules/shade-noise/noise.shade.ts': NOISE,
    },
    '2:21 "shade-noise" has no module to import by its name alone: its package.json has no "exports". Import one of its files, such as "shade-noise/noise.shade.ts".',
  ],
  [
    'the name alone of a package with no "exports" and no shader module to suggest',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/node_modules/shade-noise/package.json': manifest({
        name: 'shade-noise',
        main: 'dist/index.js',
      }),
    },
    '2:21 "shade-noise" has no module to import by its name alone: its package.json has no "exports". Import one of its files by its path in the package, "shade-noise/<path>".',
  ],
  [
    'a package whose "exports" names JavaScript and no shader module',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/node_modules/shade-noise/package.json': manifest({
        name: 'shade-noise',
        exports: { '.': { import: './dist/index.js', require: './dist/index.cjs' } },
      }),
      '/p/node_modules/shade-noise/dist/index.js': 'export function fbm() {\n  return 0;\n}\n',
    },
    '2:10 "fbm" is a function of "shade-noise", a plain TypeScript file. A shader module imports only constants from one.',
  ],
  [
    'a package whose "exports" names a file it does not hold',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "shade-noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/node_modules/shade-noise/package.json': manifest({
        name: 'shade-noise',
        exports: { typeshade: './src/index.shade.ts' },
      }),
    },
    '2:21 Cannot find the shader module "shade-noise" (looked for "node_modules/shade-noise/src/index.shade.ts").',
  ],
  [
    'a specifier of a package import map',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "#noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
    },
    '2:21 "#noise" names a package\'s own import map, which a shader module does not read. Import the file by a relative path.',
  ],
  [
    'an absolute path, suggested as a relative one',
    {
      '/p/main.shade.ts': `${D}import { fbm } from "/p/lib/noise.shade.ts";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
      '/p/lib/noise.shade.ts': NOISE,
    },
    '2:21 "/p/lib/noise.shade.ts" is not a relative path or a package name. A shader module imports a file of its program by a relative path, such as "./noise.shade.ts", or a package by its name.',
  ],
  [
    'a name the file declares and does not export',
    {
      '/p/main.shade.ts': `${D}import { hash } from "./noise.shade.ts";\nexport function f(p: vec2): f32 { return hash(p); }\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '2:10 "./noise.shade.ts" declares "hash" and does not export it. Export it there, or declare what you need in this file.',
  ],
  [
    'a name the file does not declare',
    {
      '/p/main.shade.ts': `${D}import { fmb } from "./noise.shade.ts";\nexport function f(p: vec2): f32 { return fmb(p); }\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '2:10 "./noise.shade.ts" has no export "fmb". Did you mean "fbm"?',
  ],
  [
    'a default import',
    {
      '/p/main.shade.ts': `${D}import noise from "./noise.shade.ts";\nexport function f(p: vec2): f32 { return noise(p); }\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '2:8 A shader module has no default export. Import the names you use: import { name } from "./noise.shade.ts".',
  ],
  [
    'an import that names nothing',
    {
      '/p/main.shade.ts': `${D}import "./noise.shade.ts";\nexport function f(x: f32): f32 { return x; }\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '2:1 This import names nothing, and importing a shader module does nothing else. Import the names you use: import { name } from "./noise.shade.ts".',
  ],
  [
    'import(...) in a function body',
    {
      '/p/main.shade.ts': `${D}export function f(x: f32): f32 {\n  const m = import("./noise.shade.ts");\n  return x;\n}\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '3:20 A shader module is imported by an import declaration at the top of the file: import { name } from "./noise.shade.ts".',
  ],
  [
    'require(...) in a function body',
    {
      '/p/main.shade.ts': `${D}export function f(x: f32): f32 {\n  const m = require("./noise.shade.ts");\n  return x;\n}\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '3:13 A shader module is imported by an import declaration at the top of the file: import { name } from "./noise.shade.ts".',
  ],
  [
    'a module namespace read as a value',
    {
      '/p/main.shade.ts': `${D}import * as noise from "./noise.shade.ts";\nexport function f(p: vec2): f32 { const n = noise; return 1.; }\n`,
      '/p/noise.shade.ts': NOISE,
    },
    '3:45 "noise" is a module namespace, read one name at a time (noise.name). It is not a value.',
  ],
];

describe('an import the two halves both refuse, with one TS8072 (Rule 3.9, Rule 12.4)', () => {
  for (const [name, files, sentence] of REFUSED) {
    it(name, () => {
      const r = compiled(files);
      const refusals = r.diagnostics.map((d) => `${d.code} ${d.line}:${d.character} ${d.message}`);
      expect(refusals).toEqual([`${TS_CODES.IMPORT} ${sentence}`]);
      const editor = edited(files).map(
        (d) => `${d.code} ${d.range.start.line + 1}:${d.range.start.character + 1} ${d.message}`,
      );
      expect(editor).toEqual([`${TS_CODES.IMPORT} ${sentence}`]);
    });
  }

  it('an import in a compile that reads nothing, on the import alone', () => {
    const r = compile(
      `${D}import { g } from "./lib.shade.ts";\nexport function f(x: f32): f32 { return g(x); }\n`,
    );
    expect(r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      `${TS_CODES.IMPORT} "./lib.shade.ts" was not read: this compile has no readDocument. Pass compile() a readDocument that returns the file's text.`,
    ]);
  });

  it('a package in a compile that reads nothing, on the import alone', () => {
    const r = compile(
      `${D}import { fbm } from "shade-noise";\nexport function f(x: f32): f32 { return fbm(x); }\n`,
    );
    expect(r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      `${TS_CODES.IMPORT} "shade-noise" was not read: this compile has no readDocument. Pass compile() a readDocument that returns the file's text.`,
    ]);
  });
});

describe('a package, as the editor reads it (Rule 12.7)', () => {
  const files: Files = {
    '/p/main.shade.ts': `${D}import { scale } from "shade-noise/scale";
export function f(x: f32): f32 {
  return scale(x);
}
`,
    ...SHADE_NOISE('/p/node_modules/shade-noise/'),
  };

  it('shows a function from a package with the type its file declares', () => {
    const service = createTypeshadeLanguageService({ readDocument: (u) => files[u] });
    const text = files['/p/main.shade.ts']!;
    service.openDocument('/p/main.shade.ts', text);
    const at = text.indexOf('scale(x)');
    const position = service.positionAt('/p/main.shade.ts', at + 1);
    expect(service.getHover('/p/main.shade.ts', position)?.contents).toContain(
      'scale(x: f32): f32',
    );
    expect(compiled(files).eval('f', [2])).toBe(6);
  });

  it("asks readDocument for each package.json from the file's directory up, as compile() does", () => {
    const program: Record<string, string> = {
      ...files,
      '/p/src/main.shade.ts': files['/p/main.shade.ts']!,
    };
    delete program['/p/main.shade.ts'];
    const byCompile: string[] = [];
    compile(program['/p/src/main.shade.ts']!, {
      fileName: '/p/src/main.shade.ts',
      readDocument: (f) => (byCompile.push(f), program[f]),
    });
    const byEditor: string[] = [];
    const service = createTypeshadeLanguageService({
      readDocument: (u) => (byEditor.push(u), program[u]),
    });
    service.openDocument('/p/src/main.shade.ts', program['/p/src/main.shade.ts']!);
    expect(service.getDiagnostics('/p/src/main.shade.ts')).toEqual([]);
    const manifests = (names: string[]) => [
      ...new Set(names.filter((n) => n.endsWith('package.json'))),
    ];
    expect(manifests(byCompile)).toEqual([
      '/p/src/node_modules/shade-noise/package.json',
      '/p/node_modules/shade-noise/package.json',
    ]);
    expect(manifests(byEditor)).toEqual(manifests(byCompile));
  });

  it('sees a package installed while the document is open at its next edit', () => {
    let installed = false;
    const service = createTypeshadeLanguageService({
      readDocument: (u) => (installed || !u.includes('node_modules') ? files[u] : undefined),
    });
    const text = files['/p/main.shade.ts']!;
    service.openDocument('/p/main.shade.ts', text);
    expect(service.getDiagnostics('/p/main.shade.ts').map((d) => `${d.code} ${d.message}`)).toEqual(
      [
        `${TS_CODES.IMPORT} Cannot find the package "shade-noise" (looked in node_modules from "/p" up).`,
      ],
    );
    installed = true;
    service.updateDocument('/p/main.shade.ts', `${text}\n`);
    expect(service.getDiagnostics('/p/main.shade.ts')).toEqual([]);
  });
});

describe('one copy of one package version (surface §68)', () => {
  const noiseAt = (root: string, version: string, factor: string): Files => ({
    [`${root}package.json`]: manifest({
      name: 'shade-noise',
      version,
      exports: { typeshade: './src/noise.shade.ts' },
    }),
    [`${root}src/noise.shade.ts`]: `${D}export class NoiseParams {
  octaves: f32;
}
export declare const params: uniform<NoiseParams>;
function hash(x: f32): f32 {
  return x * ${factor};
}
export function fbm(x: f32): f32 {
  return hash(x);
}
export function octaves(): f32 {
  return params.octaves;
}
`,
  });
  const program = (entry: string, version: string, factor: string): Files => ({
    '/p/main.shade.ts': entry,
    '/p/node_modules/shade-warp/package.json': manifest({
      name: 'shade-warp',
      version: '0.3.0',
      exports: { typeshade: './warp.shade.ts' },
    }),
    '/p/node_modules/shade-warp/warp.shade.ts': `${D}import { fbm, octaves } from "shade-noise";
export function warp(x: f32): f32 {
  return fbm(x) * 10.;
}
export function warpOctaves(): f32 {
  return octaves();
}
`,
    ...noiseAt('/p/node_modules/shade-noise/', '1.2.0', '2.'),
    ...noiseAt('/p/node_modules/shade-warp/node_modules/shade-noise/', version, factor),
  });
  const imports = `${D}import { fbm, octaves } from "shade-noise";
import { warp, warpOctaves } from "shade-warp";
`;
  const calls = `export function f(x: f32): f32 {
  return fbm(x) + warp(x);
}
`;

  it(
    'reads one version reached by two paths once: one binding, one of each function',
    keepHelpers(() => {
      const files = program(
        `${imports}${calls}@fragment export function fs(): vec4 {
  return vec4(octaves() + warpOctaves());
}
`,
        '1.2.0',
        '2.',
      );
      expect(errorsOf(files)).toEqual([]);
      expect(edited(files).map((d) => `${d.source} ${d.code} ${d.message}`)).toEqual([]);
      const r = compiled(files);
      expect(r.wgsl!.match(/\bfn fbm\(/g)).toHaveLength(1);
      expect(r.wgsl!.match(/\bfn hash\(/g)).toHaveLength(1);
      expect(r.wgsl!.match(/var<uniform> params\b/g)).toHaveLength(1);
      expect(r.wgsl).not.toContain('shade_noise');
      expect(r.eval('f', [1])).toBe(2 + 20);
    }),
  );

  it('reads two versions as two copies, the second named for its package and file (Rule 3.2)', () => {
    const files = program(`${imports}${calls}`, '2.0.0', '3.');
    expect(errorsOf(files)).toEqual([]);
    expect(edited(files).map((d) => `${d.source} ${d.code} ${d.message}`)).toEqual([]);
    const r = compiled(files);
    expect(r.wgsl).toContain('fn fbm(x: f32) -> f32');
    expect(r.wgsl).toContain('fn shade_noise_noise_fbm(x: f32) -> f32');
    expect(r.wgsl).toContain('fn shade_noise_noise_hash(x: f32) -> f32');
    expect(r.eval('f', [1])).toBe(2 + 30);
  });

  it('numbers the second version of a declaration both versions rename (Rule 3.2)', () => {
    const files = program(
      `${imports}function hash(x: f32): f32 {
  return x;
}
export function f(x: f32): f32 {
  return fbm(x) + warp(x) + hash(x);
}
`,
      '2.0.0',
      '3.',
    );
    expect(errorsOf(files)).toEqual([]);
    expect(edited(files).map((d) => `${d.source} ${d.code} ${d.message}`)).toEqual([]);
    const r = compiled(files);
    expect(r.wgsl).toContain('fn hash(x: f32) -> f32');
    expect(r.wgsl).toContain('fn shade_noise_noise_hash(x: f32) -> f32');
    expect(r.wgsl).toContain('fn shade_noise_noise_hash_2(x: f32) -> f32');
    expect(r.eval('f', [1])).toBe(2 + 30 + 1);
  });
});

describe('the names one module emits (Rule 3.2)', () => {
  it("keeps imported locals and parameters separate from another file's module binding (#430)", () => {
    const files = {
      '/leaf.shade.ts': `${D}
import { noise, param, captured, shaped, localFunction } from "./lib/noise.shade.ts";
interface Frame { time: f32; }
declare const u: uniform<Frame>;
export function result(): f32 { return noise(vec2(0.)) + param(2.) + captured() + shaped() + localFunction(); }
`,
      '/lib/noise.shade.ts':
        NOISE +
        `
export function param(u: f32): f32 { return u; }
export function captured(): f32 {
  const noise_u = 10.;
  const u = 3.;
  function read(): f32 { return u + noise_u; }
  return read();
}
export function localFunction(): f32 {
  function u(): f32 { return 5.; }
  return u();
}
interface Value { u: f32; }
export function shaped(): f32 {
  const value: Value = { u: 4. };
  const { u } = value;
  const copy: Value = { u };
  return copy.u;
}
`,
    };
    const result = compiled(files);
    expect(result.diagnostics).toEqual([]);
    expect(result.wgsl).toBeDefined();
    expect(result.eval('result')).toBe(24);
    const service = createTypeshadeLanguageService({
      readDocument: (uri) => files[uri as keyof typeof files],
    });
    service.openDocument('/leaf.shade.ts', files['/leaf.shade.ts']);
    const output = service.getCompiledOutput('/leaf.shade.ts', 'wgsl')!;
    expect(output.diagnostics).toEqual([]);
    expect<unknown>(output.text).toBe(result.wgsl);
  });

  const TWO = {
    '/p/main.shade.ts': `${D}import { a } from "./a.shade.ts";
import { b } from "./b.shade.ts";
export function f(x: f32): f32 {
  return a(x) + b(x);
}
`,
    '/p/a.shade.ts': `${D}function hash(x: f32): f32 {\n  return x + 1.;\n}\nexport function a(x: f32): f32 {\n  return hash(x);\n}\n`,
    '/p/b.shade.ts': `${D}function hash(x: f32): f32 {\n  return x * 3.;\n}\nexport function b(x: f32): f32 {\n  return hash(x);\n}\n`,
  };

  it("gives each file's private helper of one name its own function", () => {
    const r = compiled(TWO);
    expect(errorsOf(TWO)).toEqual([]);
    expect(() => validate(r.module)).not.toThrow();
    expect(r.wgsl).toContain('fn hash(x: f32) -> f32');
    expect(r.wgsl).toContain('fn b_hash(x: f32) -> f32');
    expect(r.eval('f', [2])).toBe(3 + 6);
  });

  it('keeps the name of a builtin another file calls for the builtin', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  return mix(0., 10., x) + g(x);\n}\n`,
      '/p/lib.shade.ts': `${D}function mix(a: f32, b: f32, t: f32): f32 {\n  return 1000.;\n}\nexport function g(x: f32): f32 {\n  return mix(0., 1., x);\n}\n`,
    };
    expect(errorsOf(files)).toEqual([]);
    expect(compiled(files).eval('f', [0.5])).toBe(5 + 1000);
  });

  it('names a renamed declaration in a sentence as its own file writes it', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { f1 } from "./b.shade.ts";\nfunction g(): f32 {\n  return 1.;\n}\nexport function f(x: f32): f32 {\n  return g() + f1(x);\n}\n`,
      '/p/b.shade.ts': `${D}function g(): f32 {\n  return 2.;\n}\nconst Q: f32 = g();\nexport function f1(x: f32): f32 {\n  return x + Q;\n}\n`,
    };
    const sentence = `${TS_CODES.TYPE_MISMATCH} Module const "Q" must be constant, and "g()" calls a function this file declares. A module constant is folded before any function exists, so build the value inside the function that reads it.`;
    expect(errorsOf(files)).toEqual([`/p/b.shade.ts:5:7 ${sentence}`]);
    expect(edited(files, '/p/b.shade.ts').map((d) => `${d.code} ${d.message}`)).toEqual([sentence]);
  });

  it('refuses two bindings of one name in one module, naming both files', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nclass T {\n  v: f32;\n}\ndeclare const t: uniform<T>;\nexport function f(): f32 {\n  return t.v + g();\n}\n`,
      '/p/lib.shade.ts': `${D}class T {\n  v: f32;\n}\ndeclare const t: uniform<T>;\nexport function g(): f32 {\n  return t.v;\n}\n`,
    };
    expect(errorsOf(files)).toEqual([
      `/p/main.shade.ts:6:15 ${TS_CODES.DUPLICATE_SYMBOL} Binding "t" is declared in both "/p/main.shade.ts" and "/p/lib.shade.ts". A program is one module, and the host knows a binding by its name. To share it, declare it in one file and import it in the other; for two resources, rename one.`,
    ]);
  });
});

describe('the names the host knows are never renamed (Rule 3.2)', () => {
  it('refuses two overrides of one name in one module, naming both files', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nconst gain: override<f32> = 1.;\nexport function f(): f32 {\n  return gain + g();\n}\n`,
      '/p/lib.shade.ts': `${D}const gain: override<f32> = 2.;\nexport function g(): f32 {\n  return gain;\n}\n`,
    };
    expect(errorsOf(files)).toEqual([
      `/p/main.shade.ts:3:7 ${TS_CODES.DUPLICATE_SYMBOL} Override "gain" is declared in both "/p/main.shade.ts" and "/p/lib.shade.ts". A program is one module, and the host knows an override by its name; rename one.`,
    ]);
  });

  it('refuses two entry points of one name in one module, naming both files', () => {
    const r = compileTsSources([
      {
        fileName: 'a.ts',
        source: `${D}@fragment export function fs(): vec4 {\n  return vec4(1.);\n}\n`,
      },
      {
        fileName: 'b.ts',
        source: `${D}@fragment export function fs(): vec4 {\n  return vec4(0.);\n}\n`,
      },
    ]);
    expect(
      r.diagnostics.map((d) => `${d.fileName}:${d.line}:${d.character} ${d.code} ${d.message}`),
    ).toEqual([
      `a.ts:2:27 ${TS_CODES.DUPLICATE_SYMBOL} Entry point "fs" is declared in both "a.ts" and "b.ts". A program is one module, and the host knows an entry point by its name; rename one.`,
    ]);
  });
});

describe('per program, not per file (Rules 8.9, 8.13, 9.5)', () => {
  it('compiles a generic function once per set of type arguments the program uses (Rule 8.9)', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { g, twice } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  return twice(x) + g(x);\n}\n`,
      '/p/lib.shade.ts': `${D}export function twice<T extends f32 | vec2>(x: T): T {\n  return x + x;\n}\nexport function g(x: f32): f32 {\n  return twice(x) + twice(vec2(x, 0.)).x;\n}\n`,
    };
    expect(errorsOf(files)).toEqual([]);
    expect(edited(files)).toEqual([]);
    const r = compiled(files);
    expect(r.module.funcs.filter((fn) => fn.name.startsWith('twice'))).toHaveLength(2);
    expect(r.eval('f', [1])).toBe(2 + 2 + 2);
  });

  it('makes a static field another file writes a module variable (Rule 8.13)', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { Counter, read } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  Counter.n = x;\n  return read() + Counter.K;\n}\n`,
      '/p/lib.shade.ts': `${D}export class Counter {\n  static n: f32 = 1.;\n  static K: f32 = 10.;\n}\nexport function read(): f32 {\n  return Counter.n;\n}\n`,
    };
    expect(errorsOf(files)).toEqual([]);
    expect(edited(files)).toEqual([]);
    const r = compiled(files);
    expect(r.module.vars?.map((v) => v.name)).toEqual(['Counter_n']);
    expect(r.module.consts.map((c) => c.name)).toContain('Counter_K');
    expect(r.eval('f', [7])).toBe(7 + 10);
  });

  it('lets a function the file imports win over a builtin of its name (Rule 9.5)', () => {
    const files = {
      '/p/main.shade.ts': `${D}import { saturate } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  return saturate(x);\n}\n`,
      '/p/lib.shade.ts': `${D}export function saturate(x: f32): f32 {\n  return x * 10.;\n}\n`,
    };
    expect(errorsOf(files)).toEqual([]);
    expect(edited(files)).toEqual([]);
    expect(compiled(files).eval('f', [2])).toBe(20);
  });
});

describe('what the module holds (Rule 3.9)', () => {
  it("leaves out an imported file's own entry point, and the bindings only it reads", () => {
    const files = {
      '/p/main.shade.ts': `${D}import { fbm } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  return fbm(x);\n}\n`,
      '/p/lib.shade.ts': `${D}class U {\n  t: f32;\n}\ndeclare const u: uniform<U>;\nexport function fbm(x: f32): f32 {\n  return x * 2.;\n}\n@fragment export function demo(): vec4 {\n  return vec4(fbm(u.t));\n}\n`,
    };
    const r = compiled(files);
    expect(r.module.funcs.map((f) => f.name)).toEqual(['fbm', 'f']);
    expect(r.module.bindings).toEqual([]);
  });

  it("numbers the entry's own bindings first, so an import moves none of them", () => {
    const files = {
      '/p/main.shade.ts': `${D}import { tap } from "./lib.shade.ts";\ndeclare const lut: texture_2d<f32>;\ndeclare const smp2: sampler;\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n  return tap(uv) + textureSample(lut, smp2, uv);\n}\n`,
      '/p/lib.shade.ts': `${D}declare const atlas: texture_2d<f32>;\ndeclare const smp: sampler;\nexport function tap(uv: vec2): vec4 {\n  return textureSample(atlas, smp, uv);\n}\n`,
    };
    expect(compiled(files).module.bindings.map((b) => `${b.name}@${b.binding}`)).toEqual([
      'lut@0',
      'smp2@1',
      'atlas@2',
      'smp@3',
    ]);
  });
});

describe("an array's size is a use of the value it names (Rule 3.9, Rule 12.7, #1194)", () => {
  const SIZE = 'export const N: override<u32> = 2;\n';
  const TILE = 'export let tile: workgroup<array<f32, N>>;\n';
  const MAIN = '@compute([1]) export function main() { tile[0] = tile[1] + 1.; }\n';
  const IMPORT = 'import { tile } from "./lib.shade.ts";\n';
  const ONE: Files = { '/p/main.shade.ts': `${D}${SIZE}${TILE}${MAIN}` };
  const LIB = `${D}${SIZE}${TILE}`;
  const SENTENCE =
    'The outer size of a workgroup array must name an integer override with a positive ' +
    'default; "N" does not.';
  const NO_LENGTH = (reason: string): string => `"N" is not the length of an array: ${reason}`;
  const UNSEEN = NO_LENGTH('it names no value here. A length is a number or a const.');
  const TWICE = (first: string, second: string): string =>
    `Override "N" is declared in both "${first}" and "${second}". A program is one module, ` +
    `and the host knows an override by its name; rename one.`;
  const typeshadeOf = (list: readonly TypeshadeDiagnostic[]): string[] =>
    list.filter((d) => d.source === 'typeshade').map((d) => `${d.code} ${d.message}`);
  const linkedSource = (files: Files): string =>
    linkProgram([{ fileName: entryOf(files), text: files[entryOf(files)]! }], {
      readDocument: (f) => files[f],
    }).source;

  const SPLIT: readonly (readonly [string, Files])[] = [
    [
      'the override and the array it sizes, both imported by name',
      {
        '/p/main.shade.ts': `${D}import { N, tile } from "./lib.shade.ts";\n${MAIN}`,
        '/p/lib.shade.ts': LIB,
      },
    ],
    [
      'the array alone, whose size the entry never names',
      { '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`, '/p/lib.shade.ts': LIB },
    ],
    [
      'the array read through a module namespace',
      {
        '/p/main.shade.ts': `${D}import * as lib from "./lib.shade.ts";\n@compute([1]) export function main() { lib.tile[0] = lib.tile[1] + 1.; }\n`,
        '/p/lib.shade.ts': LIB,
      },
    ],
    [
      'the array through a re-export',
      {
        '/p/main.shade.ts': `${D}import { tile } from "./mid.shade.ts";\n${MAIN}`,
        '/p/mid.shade.ts': `${D}export { N, tile } from "./lib.shade.ts";\n`,
        '/p/lib.shade.ts': LIB,
      },
    ],
    [
      'the array through `export *`',
      {
        '/p/main.shade.ts': `${D}import { tile } from "./mid.shade.ts";\n${MAIN}`,
        '/p/mid.shade.ts': `${D}export * from "./lib.shade.ts";\n`,
        '/p/lib.shade.ts': LIB,
      },
    ],
    [
      "an imported override that sizes the entry's own array",
      {
        '/p/main.shade.ts': `${D}import { N } from "./lib.shade.ts";\n${TILE}${MAIN}`,
        '/p/lib.shade.ts': `${D}${SIZE}`,
      },
    ],
    [
      'an imported override under another name',
      {
        '/p/main.shade.ts': `${D}import { N as M } from "./lib.shade.ts";\nexport let tile: workgroup<array<f32, M>>;\n${MAIN}`,
        '/p/lib.shade.ts': `${D}${SIZE}`,
      },
    ],
    [
      'an override the imported file imports from a third file',
      {
        '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`,
        '/p/lib.shade.ts': `${D}import { N as Count } from "./mid.shade.ts";\nexport let tile: workgroup<array<f32, Count>>;\n`,
        '/p/mid.shade.ts': `${D}${SIZE}`,
      },
    ],
    [
      'an override the imported file does not export',
      {
        '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`,
        '/p/lib.shade.ts': `${D}const N: override<u32> = 2;\n${TILE}`,
      },
    ],
  ];
  for (const [name, files] of SPLIT) {
    it(`${name}: the three readers accept it, and the emit is the one-file program's`, () => {
      expect(errorsOf(files)).toEqual([]);
      expect(editedEach(files)).toEqual([]);
      expect(checkStatus(files)).toBe(0);
      const one = compiled(ONE);
      expect(errorsOf(ONE)).toEqual([]);
      expect(editedEach(ONE)).toEqual([]);
      expect(checkStatus(ONE)).toBe(0);
      expect(one.wgsl).toContain('override N');
      const r = compiled(files);
      expect(r.wgsl).toBe(one.wgsl);
      expect(r.glsl).toEqual(one.glsl);
      expect((r.module.overrides ?? []).map((o) => o.name)).toEqual(['N']);
    });
  }

  it('a type of the same name does not stand for the override (the size is the value)', () => {
    const lib = `type N = f32;\n${SIZE}${TILE}`;
    const files: Files = {
      '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`,
      '/p/lib.shade.ts': `${D}${lib}`,
    };
    const one: Files = { '/p/main.shade.ts': `${D}${lib}${MAIN}` };
    expect(errorsOf(one)).toEqual([]);
    expect(errorsOf(files)).toEqual([]);
    expect(editedEach(files)).toEqual([]);
    expect(checkStatus(files)).toBe(0);
    expect(compiled(files).wgsl).toBe(compiled(one).wgsl);
  });

  it('a parameter named like the override does not hide it from the size (module scope)', () => {
    const g = 'export function g(N: f32): f32 { return N * 2.; }\n';
    const main = '@compute([1]) export function main() { tile[0] = g(tile[1]); }\n';
    const files: Files = {
      '/p/main.shade.ts': `${D}import { g, tile } from "./lib.shade.ts";\n${main}`,
      '/p/lib.shade.ts': `${LIB}${g}`,
    };
    const one: Files = { '/p/main.shade.ts': `${LIB}${g}${main}` };
    const entrys: Files = {
      '/p/main.shade.ts': `${D}${IMPORT}function g(N: f32): f32 { return N * 2.; }\n${main}`,
      '/p/lib.shade.ts': LIB,
    };
    for (const program of [files, entrys]) {
      expect(errorsOf(program)).toEqual([]);
      expect(editedEach(program)).toEqual([]);
      expect(checkStatus(program)).toBe(0);
      expect((compiled(program).module.overrides ?? []).map((o) => o.name)).toEqual(['N']);
    }
    expect(compiled(files).wgsl).toBe(compiled(one).wgsl);
    expect(compiled(entrys).wgsl).toContain('array<f32, N>');
  });

  describe('a type that is not a size names no value (B1 to B3 of the review of #1200)', () => {
    it('a parameter named `sampler` of type `sampler` keeps its type beside a binding `sampler`', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { own } from "./lib.shade.ts";\ndeclare const t: texture_2d<f32>;\ndeclare const smp: sampler;\nfunction g(t: texture_2d<f32>, sampler: sampler, uv: vec2): vec4 { return textureSample(t, sampler, uv); }\n@fragment export function fs(): vec4 { return g(t, smp, vec2(0.5)) + own(); }\n`,
        '/p/lib.shade.ts': `${D}declare const sampler: sampler;\ndeclare const t2: texture_2d<f32>;\nexport function own(): vec4 { return textureSample(t2, sampler, vec2(0.5)); }\n`,
      };
      expect(errorsOf(files)).toEqual([]);
      expect(editedEach(files)).toEqual([]);
      expect(checkStatus(files)).toBe(0);
      expect(linkedSource(files)).toContain('main_sampler: sampler,');
      expect(compiled(files).wgsl).toBeDefined();
    });

    it('a binding, a function and a constant nothing reads stay out of the module', () => {
      const binding: Files = {
        '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\ndeclare const t: texture_2d<f32>;\ndeclare const smp: sampler;\n@fragment export function fs(): vec4 { return g(t, smp, vec2(0.5)); }\n`,
        '/p/lib.shade.ts': `${D}declare const sampler: sampler;\ndeclare const t2: texture_2d<f32>;\nexport function own(): vec4 { return textureSample(t2, sampler, vec2(0.5)); }\nexport function g(t: texture_2d<f32>, s: sampler, uv: vec2): vec4 { return textureSample(t, s, uv); }\n`,
      };
      const fn: Files = {
        '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nexport function f(): f32 { return g(1.); }\n`,
        '/p/lib.shade.ts': `${D}function atomic(x: f32): f32 { return x * 2.; }\nexport function unused(): f32 { return atomic(1.); }\nlet c: workgroup<atomic<u32>>;\nexport function g(x: f32): f32 { return x + f32(atomicLoad(c)); }\n`,
      };
      const constant: Files = {
        '/p/main.shade.ts': `${D}import { h, V } from "./lib.shade.ts";\n@fragment export function fs(v: V): vec4 { return vec4(h(v)); }\n`,
        '/p/lib.shade.ts': `${D}const location: f32 = 2.;\nexport function unused(): f32 { return location; }\nexport class V { uv: location<0, vec2>; }\nexport function h(v: V): f32 { return v.uv.x; }\n`,
      };
      for (const files of [binding, fn, constant]) {
        expect(errorsOf(files)).toEqual([]);
        expect(editedEach(files)).toEqual([]);
        expect(checkStatus(files)).toBe(0);
      }
      expect(compiled(binding).module.bindings.map((b) => b.name)).toEqual(['t', 'smp']);
      expect(compiled(binding).wgsl).not.toContain('sampler_');
      expect(compiled(fn).module.funcs.map((f) => f.name)).toEqual(['g', 'f']);
      expect(compiled(constant).module.consts.map((c) => c.name)).toEqual([]);
    });

    it('a constant named `location` in two files leaves `location<0, vec2>` a type', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { h, V } from "./lib.shade.ts";\nconst location: f32 = 1.;\n@fragment export function fs(v: V): vec4 { return vec4(h(v) + location); }\n`,
        '/p/lib.shade.ts': `${D}const location: f32 = 2.;\nexport class V { uv: location<0, vec2>; }\nexport function h(v: V): f32 { return v.uv.x + location; }\n`,
      };
      expect(errorsOf(files)).toEqual([]);
      expect(editedEach(files)).toEqual([]);
      expect(checkStatus(files)).toBe(0);
      const source = linkedSource(files);
      expect(source).toContain('uv: location<0, vec2>;');
      expect(source).toContain('const lib_location: f32 = 2.;');
    });

    it('the second argument of a generic that is not `array` names a type', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nexport function f(): f32 { return g(); }\n`,
        '/p/lib.shade.ts': `${D}class Pair<A, B> { a: A; b: B; }\ninterface P { x: f32; }\nconst P: f32 = 2.;\nexport function unused(): f32 { return P; }\nexport function g(): f32 { const q: Pair<f32, P> = { a: 1., b: { x: 2. } }; return q.a + q.b.x; }\n`,
      };
      expect(errorsOf(files)).toEqual([]);
      expect(editedEach(files)).toEqual([]);
      expect(checkStatus(files)).toBe(0);
      expect(compiled(files).eval('f', [])).toBe(3);
    });
  });

  const REFUSED_SIZES: readonly (readonly [string, string])[] = [
    ['an override that is not an integer', 'export const N: override<f32> = 2.;\n'],
    ['an override with no default', 'export const N: override<u32>;\n'],
    ['an override whose default is not positive', 'export const N: override<u32> = 0;\n'],
  ];
  for (const [name, size] of REFUSED_SIZES) {
    it(`${name} still sizes no imported array, for the three readers`, () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`,
        '/p/lib.shade.ts': `${D}${size}${TILE}`,
      };
      const one: Files = { '/p/main.shade.ts': `${D}${size}${TILE}${MAIN}` };
      expect(errorsOf(one)).toEqual([`/p/main.shade.ts:3:39 TS8002 ${SENTENCE}`]);
      expect(errorsOf(files)).toEqual([`/p/lib.shade.ts:3:39 TS8002 ${SENTENCE}`]);
      expect(compiled(files).wgsl).toBeUndefined();
      expect(typeshadeOf(edited(one))).toEqual([`TS8002 ${SENTENCE}`]);
      expect(typeshadeOf(edited(files, '/p/lib.shade.ts'))).toEqual([`TS8002 ${SENTENCE}`]);
      expect(checkStatus(one)).toBe(1);
      expect(checkStatus(files)).toBe(1);
    });
  }

  it('a constant sizes an imported array by its value (change 0215)', () => {
    const files: Files = {
      '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`,
      '/p/lib.shade.ts': `${D}export const N: u32 = 2;\n${TILE}`,
    };
    expect(errorsOf(files)).toEqual([]);
    expect(editedEach(files)).toEqual([]);
    expect(checkStatus(files)).toBe(0);
    expect(compiled(files).wgsl).toContain('var<workgroup> tile: array<f32, 2>;');
  });

  it('a constant the module renames is renamed in the size too (Rule 3.9)', () => {
    const lib = `const N: u32 = 2;\n${TILE}`;
    for (const mine of ['const N: f32 = 7.;\n', 'const N: override<u32> = 7;\n']) {
      const files: Files = {
        '/p/main.shade.ts': `${D}${IMPORT}${mine}@compute([1]) export function main() { tile[0] = f32(N); }\n`,
        '/p/lib.shade.ts': `${D}${lib}`,
      };
      expect(linkedSource(files)).toContain(
        'const lib_N: u32 = 2;\nlet tile: workgroup<array<f32, lib_N>>;',
      );
      expect(errorsOf(files)).toEqual([]);
      expect(editedEach(files)).toEqual([]);
      expect(checkStatus(files)).toBe(0);
      expect(compiled(files).wgsl).toContain('var<workgroup> tile: array<f32, 2>;');
    }
  });

  describe('a size that names no value of its own file reads no other file (B4)', () => {
    const at = (where: string): string[] => [`${where} TS8002 ${UNSEEN}`];
    it('the entry sizes an array by an override it did not import', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}${IMPORT}export let mine: workgroup<array<f32, N>>;\n@compute([1]) export function main() { tile[0] = mine[1] + 1.; }\n`,
        '/p/lib.shade.ts': LIB,
      };
      expect(errorsOf(files)).toEqual(at('/p/main.shade.ts:3:39'));
      expect(typeshadeOf(edited(files))).toEqual([`TS8002 ${UNSEEN}`]);
      expect(checkStatus(files)).toBe(1);
    });

    it('the same when a value use keeps the override, which compiled before', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { count } from "./lib.shade.ts";\nexport let mine: workgroup<array<f32, N>>;\n@compute([1]) export function main() { mine[0] = f32(count()); }\n`,
        '/p/lib.shade.ts': `${D}${SIZE}export function count(): u32 { return N; }\n`,
      };
      expect(errorsOf(files)).toEqual(at('/p/main.shade.ts:3:39'));
      expect(typeshadeOf(edited(files))).toEqual([`TS8002 ${UNSEEN}`]);
      expect(checkStatus(files)).toBe(1);
      expect(linkedSource(files)).toContain('let mine: workgroup<array<f32, main_N>>;');
    });

    it("an imported file sizes an array by the entry's override, which compiled before", () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}${IMPORT}${SIZE}${MAIN}`,
        '/p/lib.shade.ts': `${D}${TILE}`,
      };
      expect(errorsOf(files)).toEqual(at('/p/lib.shade.ts:2:39'));
      expect(typeshadeOf(edited(files, '/p/lib.shade.ts'))).toEqual([`TS8002 ${UNSEEN}`]);
      expect(checkStatus(files)).toBe(1);
    });

    it('a size whose import was refused says nothing more than the import (Rule 12.4)', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { N } from "./nope.shade.ts";\n${TILE}${MAIN}`,
      };
      expect(errorsOf(files).map((line) => line.split(' ')[1])).toEqual(['TS8072']);
      expect(typeshadeOf(edited(files)).map((line) => line.split(' ')[0])).toEqual(['TS8072']);
      expect(checkStatus(files)).toBe(1);
      const kept: Files = {
        '/p/main.shade.ts': `${D}import { N } from "./nope.shade.ts";\nimport { count } from "./lib.shade.ts";\n${TILE}@compute([1]) export function main() { tile[0] = f32(count()); }\n`,
        '/p/lib.shade.ts': `${D}${SIZE}export function count(): u32 { return N; }\n`,
      };
      expect(errorsOf(kept).map((line) => line.split(' ')[1])).toEqual(['TS8072']);
      expect(typeshadeOf(edited(kept)).map((line) => line.split(' ')[0])).toEqual(['TS8072']);
      expect(checkStatus(kept)).toBe(1);
    });
  });

  describe('a type-only import sizes no array (the owner, 2026-11-10)', () => {
    const one: Files = { '/p/main.shade.ts': `${D}type N = u32;\n${TILE}${MAIN}` };
    const PROGRAMS: readonly (readonly [string, Files, string])[] = [
      [
        '`import type { N }`',
        {
          '/p/main.shade.ts': `${D}import type { N } from "./lib.shade.ts";\n${TILE}${MAIN}`,
          '/p/lib.shade.ts': `${D}${SIZE}`,
        },
        '/p/main.shade.ts:3:39',
      ],
      [
        '`import { type N }`',
        {
          '/p/main.shade.ts': `${D}import { type N } from "./lib.shade.ts";\n${TILE}${MAIN}`,
          '/p/lib.shade.ts': `${D}${SIZE}`,
        },
        '/p/main.shade.ts:3:39',
      ],
      [
        '`export type { N } from` on the way',
        {
          '/p/main.shade.ts': `${D}import { N } from "./mid.shade.ts";\n${TILE}${MAIN}`,
          '/p/mid.shade.ts': `${D}export type { N } from "./lib.shade.ts";\n`,
          '/p/lib.shade.ts': `${D}${SIZE}`,
        },
        '/p/main.shade.ts:3:39',
      ],
      [
        'an imported file that sizes its array through `import type`',
        {
          '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`,
          '/p/lib.shade.ts': `${D}import type { N } from "./mid.shade.ts";\n${TILE}`,
          '/p/mid.shade.ts': `${D}${SIZE}`,
        },
        '/p/lib.shade.ts:3:39',
      ],
    ];
    for (const [name, files, where] of PROGRAMS) {
      it(`${name}: TS8002 for the three readers, as one file says of a type`, () => {
        expect(errorsOf(one)).toEqual([
          `/p/main.shade.ts:3:39 TS8002 ${NO_LENGTH('it is a type that is no single number.')}`,
        ]);
        expect(errorsOf(files)).toEqual([`${where} TS8002 ${UNSEEN}`]);
        expect(compiled(files).wgsl).toBeUndefined();
        const file = where.slice(0, where.indexOf(':'));
        expect(typeshadeOf(edited(files, file))).toEqual([`TS8002 ${UNSEEN}`]);
        expect(checkStatus(one)).toBe(1);
        expect(checkStatus(files)).toBe(1);
      });
    }

    it('the same when a value use keeps the override in the module, which compiled before', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { type N, count } from "./lib.shade.ts";\n${TILE}@compute([1]) export function main() { tile[0] = f32(count()); }\n`,
        '/p/lib.shade.ts': `${D}${SIZE}export function count(): u32 { return N; }\n`,
      };
      expect(errorsOf(files)).toEqual([`/p/main.shade.ts:3:39 TS8002 ${UNSEEN}`]);
      expect(typeshadeOf(edited(files))).toEqual([`TS8002 ${UNSEEN}`]);
      expect(checkStatus(files)).toBe(1);
    });

    const starFrom = (between: Files, size = 'main'): Files => ({
      '/p/main.shade.ts':
        size === 'main'
          ? `${D}import { N } from "./c.shade.ts";\n${TILE}${MAIN}`
          : `${D}${IMPORT}${MAIN}`,
      ...(size === 'main'
        ? {}
        : { '/p/lib.shade.ts': `${D}import { N } from "./c.shade.ts";\n${TILE}` }),
      ...between,
      '/p/a.shade.ts': `${D}${SIZE}`,
    });
    const STARS: readonly (readonly [string, Files, string | undefined])[] = [
      [
        '`export type *` in the file the entry imports from',
        starFrom({ '/p/c.shade.ts': `${D}export type * from "./a.shade.ts";\n` }),
        '/p/main.shade.ts:3:39',
      ],
      [
        '`export type *` on the way to an imported file',
        starFrom({ '/p/c.shade.ts': `${D}export type * from "./a.shade.ts";\n` }, 'lib'),
        '/p/lib.shade.ts:3:39',
      ],
      [
        '`export *` then `export type *` (depth 3)',
        starFrom({
          '/p/c.shade.ts': `${D}export * from "./b.shade.ts";\n`,
          '/p/b.shade.ts': `${D}export type * from "./a.shade.ts";\n`,
        }),
        '/p/main.shade.ts:3:39',
      ],
      [
        '`export type *` then `export *` (depth 3)',
        starFrom({
          '/p/c.shade.ts': `${D}export type * from "./b.shade.ts";\n`,
          '/p/b.shade.ts': `${D}export * from "./a.shade.ts";\n`,
        }),
        '/p/main.shade.ts:3:39',
      ],
      [
        '`export *` then `export type { N } from`',
        starFrom({
          '/p/c.shade.ts': `${D}export * from "./b.shade.ts";\n`,
          '/p/b.shade.ts': `${D}export type { N } from "./a.shade.ts";\n`,
        }),
        '/p/main.shade.ts:3:39',
      ],
      [
        'a local `export { N }` of a type-only import',
        starFrom({
          '/p/c.shade.ts': `${D}import type { N } from "./a.shade.ts";\nexport { N };\n`,
        }),
        '/p/main.shade.ts:3:39',
      ],
      [
        'a local `export { N }` of a value import',
        starFrom({ '/p/c.shade.ts': `${D}import { N } from "./a.shade.ts";\nexport { N };\n` }),
        undefined,
      ],
      [
        '`export * as ns` beside `export type *` of the same module (only the second exports `N`)',
        starFrom({
          '/p/c.shade.ts': `${D}export * as ns from "./a.shade.ts";\nexport type * from "./a.shade.ts";\n`,
        }),
        '/p/main.shade.ts:3:39',
      ],
      [
        'an `export *` cycle whose only way out is `export type *`',
        starFrom({
          '/p/c.shade.ts': `${D}export * from "./b.shade.ts";\n`,
          '/p/b.shade.ts': `${D}export * from "./c.shade.ts";\nexport type * from "./a.shade.ts";\n`,
        }),
        '/p/main.shade.ts:3:39',
      ],
      [
        'an `export *` cycle with a value way out',
        starFrom({
          '/p/c.shade.ts': `${D}export * from "./b.shade.ts";\n`,
          '/p/b.shade.ts': `${D}export * from "./c.shade.ts";\nexport * from "./a.shade.ts";\n`,
        }),
        undefined,
      ],
      [
        'a value `export *` beside a type `export type *` of the same module',
        starFrom({
          '/p/c.shade.ts': `${D}export type * from "./a.shade.ts";\nexport * from "./a.shade.ts";\n`,
        }),
        undefined,
      ],
      [
        'a value `export *` at depth 3',
        starFrom({
          '/p/c.shade.ts': `${D}export * from "./b.shade.ts";\n`,
          '/p/b.shade.ts': `${D}export * from "./a.shade.ts";\n`,
        }),
        undefined,
      ],
    ];
    for (const [name, files, where] of STARS) {
      it(`${name}: ${where === undefined ? 'a value, which sizes the array' : 'TS8002'}`, () => {
        if (where === undefined) {
          expect(errorsOf(files)).toEqual([]);
          expect(editedEach(files)).toEqual([]);
          expect(checkStatus(files)).toBe(0);
          expect(compiled(files).wgsl).toBe(compiled(ONE).wgsl);
          return;
        }
        expect(errorsOf(files)).toEqual([`${where} TS8002 ${UNSEEN}`]);
        const file = where.slice(0, where.indexOf(':'));
        expect(typeshadeOf(edited(files, file))).toEqual([`TS8002 ${UNSEEN}`]);
        expect(checkStatus(files)).toBe(1);
      });
    }
  });

  it('the program of #1194 reads in two files as it reads in one: TS8099 on its array pattern', () => {
    const body = '@compute([1]) export function main() { const [a] = tile; tile[0] = a; }\n';
    const one: Files = { '/p/main.shade.ts': `${D}${SIZE}${TILE}${body}` };
    const files: Files = {
      '/p/main.shade.ts': `${D}import { N, tile } from "./lib.shade.ts";\n${body}`,
      '/p/lib.shade.ts': LIB,
    };
    const sentence =
      'TS8099 An array pattern needs a fixed-length array. Read a vector by component, e.g. ' +
      'const x = v.x.';
    expect(errorsOf(one)).toEqual([`/p/main.shade.ts:4:46 ${sentence}`]);
    expect(errorsOf(files)).toEqual([`/p/main.shade.ts:3:46 ${sentence}`]);
    expect(editedEach(one)).toEqual([`/p/main.shade.ts typeshade ${sentence}`]);
    expect(editedEach(files)).toEqual([`/p/main.shade.ts typeshade ${sentence}`]);
    expect(checkStatus(one)).toBe(1);
    expect(checkStatus(files)).toBe(1);
  });

  it("a type alias of the entry's does not take an imported override's name (minor (b))", () => {
    const plain: Files = { '/p/main.shade.ts': `${D}${IMPORT}${MAIN}`, '/p/lib.shade.ts': LIB };
    const programs: readonly Files[] = [
      { '/p/main.shade.ts': `${D}${IMPORT}type N = f32;\n${MAIN}`, '/p/lib.shade.ts': LIB },
      {
        '/p/main.shade.ts': `${D}import { N as M } from "./lib.shade.ts";\ntype N = f32;\nexport let tile: workgroup<array<f32, M>>;\n${MAIN}`,
        '/p/lib.shade.ts': `${D}${SIZE}`,
      },
    ];
    for (const files of programs) {
      expect(errorsOf(files)).toEqual([]);
      expect(editedEach(files)).toEqual([]);
      expect(checkStatus(files)).toBe(0);
      expect(compiled(files).wgsl).toBe(compiled(plain).wgsl);
    }
    expect(linkedSource(programs[0]!)).toContain('type main_N = f32;');
  });

  it('a renamed re-export of a type-only export sizes no array (`export { N as M }`)', () => {
    const files: Files = {
      '/p/main.shade.ts': `${D}import { M } from "./b.shade.ts";\nexport let tile: workgroup<array<f32, M>>;\n${MAIN}`,
      '/p/b.shade.ts': `${D}export { N as M } from "./c.shade.ts";\n`,
      '/p/c.shade.ts': `${D}export type { N } from "./a.shade.ts";\n`,
      '/p/a.shade.ts': `${D}${SIZE}`,
    };
    const sentence = UNSEEN.replace('"N"', '"M"');
    expect(errorsOf(files)).toEqual([`/p/main.shade.ts:3:39 TS8002 ${sentence}`]);
    expect(typeshadeOf(edited(files))).toEqual([`TS8002 ${sentence}`]);
    expect(checkStatus(files)).toBe(1);
  });

  it('a cycle through a named re-export gives one verdict wherever the walk enters (N1)', () => {
    const between = (entry: string): Files => ({
      '/p/main.shade.ts': `${D}import { N } from "./${entry}.shade.ts";\n${TILE}${MAIN}`,
      '/p/c.shade.ts': `${D}export type * from "./a.shade.ts";\nexport * from "./b.shade.ts";\n`,
      '/p/b.shade.ts': `${D}export { N } from "./c.shade.ts";\n`,
      '/p/a.shade.ts': `${D}${SIZE}`,
    });
    for (const entry of ['c', 'b']) {
      const files = between(entry);
      expect(errorsOf(files)).toEqual([`/p/main.shade.ts:3:39 TS8002 ${UNSEEN}`]);
      expect(typeshadeOf(edited(files))).toEqual([`TS8002 ${UNSEEN}`]);
      expect(checkStatus(files)).toBe(1);
    }
  });

  it('a sentence names a type as its file writes it, not as the linker writes it (Rule 12.5)', () => {
    const g = 'export function g(): f32 {\n  return 1.;\n}\n';
    const field =
      'interface S { a: array<f32, N> }\nexport declare const s: storage<S, "read_write">;\n' +
      '@compute([1]) export function main() { s.a[0] = g(); }\n';
    const one: Files = { '/p/main.shade.ts': `${D}${g}${field}` };
    const files: Files = {
      '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\n${field}`,
      '/p/lib.shade.ts': `${D}${g}`,
    };
    const index = 'TS8003 Cannot index array<f32, N>.';
    expect(errorsOf(one).map((line) => line.slice(line.indexOf(' ') + 1))).toEqual([
      `TS8002 ${UNSEEN}`,
      index,
    ]);
    expect(errorsOf(files)).toEqual([
      `/p/main.shade.ts:3:29 TS8002 ${UNSEEN}`,
      `/p/main.shade.ts:5:40 ${index}`,
    ]);
    expect(typeshadeOf(edited(files))).toEqual([`TS8002 ${UNSEEN}`, index]);
    expect(checkStatus(files)).toBe(1);
    const generic: Files = {
      '/p/main.shade.ts': `${D}${IMPORT}type N<T> = vec2<T>;\nexport function h(x: N<f32>): f32 { return x.x; }\n${MAIN}`,
      '/p/lib.shade.ts': LIB,
    };
    const sentence = 'TS8002 Type arguments are not supported yet (got "N<...>").';
    expect(errorsOf(generic)).toEqual([`/p/main.shade.ts:4:22 ${sentence}`]);
    expect(typeshadeOf(edited(generic))).toEqual([sentence]);
    expect(checkStatus(generic)).toBe(1);
  });

  it("an entry's type alias leaves an imported struct its own name (N2, the owner, 2026-11-10)", () => {
    const files: Files = {
      '/p/main.shade.ts': `${D}import { s } from "./lib.shade.ts";\ntype Light = f32;\nexport function h(x: Light): Light { return x; }\n@compute([1]) export function main() { s.a = h(1.); }\n`,
      '/p/lib.shade.ts': `${D}export interface Light { a: f32 }\nexport declare const s: storage<Light, "read_write">;\n`,
    };
    expect(errorsOf(files)).toEqual([]);
    expect(editedEach(files)).toEqual([]);
    expect(checkStatus(files)).toBe(0);
    const r = compiled(files);
    expect(r.wgsl).toContain('struct Light {');
    expect(r.wgsl).not.toContain('lib_Light');
    expect(linkedSource(files)).toContain('type main_Light = f32;');
  });

  describe('an override two files declare is one diagnostic (Rule 12.4)', () => {
    it("an imported array is sized by its own file's override, never by the entry's", () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}${IMPORT}const N: override<u32> = 4;\n@compute([1]) export function main() { tile[0] = f32(N); }\n`,
        '/p/lib.shade.ts': LIB,
      };
      expect(errorsOf(files)).toEqual([
        `/p/main.shade.ts:3:7 ${TS_CODES.DUPLICATE_SYMBOL} ${TWICE('/p/main.shade.ts', '/p/lib.shade.ts')}`,
      ]);
      expect(compiled(files).wgsl).toBeUndefined();
    });

    const TAKEN: readonly (readonly [string, string, string, number])[] = [
      ['a constant', 'const N: f32 = 3.;\n', 'tile[0] = N;', 7],
      ['an interface', 'interface N { x: f32; }\n', 'const n: N = { x: 1. }; tile[0] = n.x;', 11],
      ['a class', 'class N { x: f32; }\n', 'const n: N = { x: 1. }; tile[0] = n.x;', 7],
      ['a function', 'function N(): f32 { return 1.; }\n', 'tile[0] = N();', 10],
    ];
    for (const [what, declaration, body, column] of TAKEN) {
      it(`${what} of the entry takes the override's name: TS8023 and no TS8002 on the size`, () => {
        const files: Files = {
          '/p/main.shade.ts': `${D}${IMPORT}${declaration}@compute([1]) export function main() { ${body} }\n`,
          '/p/lib.shade.ts': LIB,
        };
        expect(errorsOf(files)).toEqual([
          `/p/main.shade.ts:3:${column} ${TS_CODES.DUPLICATE_SYMBOL} ${TWICE('/p/main.shade.ts', '/p/lib.shade.ts')}`,
        ]);
      });
    }

    it('the same for a size written under an import alias', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { N as M } from "./lib.shade.ts";\nconst N: f32 = 3.;\nexport let tile: workgroup<array<f32, M>>;\n@compute([1]) export function main() { tile[0] = N; }\n`,
        '/p/lib.shade.ts': `${D}${SIZE}`,
      };
      expect(errorsOf(files)).toEqual([
        `/p/main.shade.ts:3:7 ${TS_CODES.DUPLICATE_SYMBOL} ${TWICE('/p/main.shade.ts', '/p/lib.shade.ts')}`,
      ]);
    });

    it('the same for a value use, which was TS8023 and TS8022 before', () => {
      const files: Files = {
        '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\ninterface gain { x: f32; }\nexport function f(v: gain): f32 {\n  return v.x + g();\n}\n`,
        '/p/lib.shade.ts': `${D}const gain: override<f32> = 2.;\nexport function g(): f32 {\n  return gain;\n}\n`,
      };
      expect(errorsOf(files)).toEqual([
        `/p/main.shade.ts:3:11 ${TS_CODES.DUPLICATE_SYMBOL} Override "gain" is declared in both "/p/main.shade.ts" and "/p/lib.shade.ts". A program is one module, and the host knows an override by its name; rename one.`,
      ]);
    });
  });
});

describe('a mistake belongs to the file it is in (Rule 3.9)', () => {
  const files = {
    '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  return g(x);\n}\n`,
    '/p/lib.shade.ts': `${D}\nexport function g(x: f32): f32 {\n  return zork(x);\n}\n`,
  };

  it('is reported by compile() with the file, line and column it is at', () => {
    expect(errorsOf(files)).toEqual([
      `/p/lib.shade.ts:4:10 ${TS_CODES.UNKNOWN_FN} Unknown function "zork". Declare it in this file, or import it from another shader module.`,
    ]);
  });

  it('is shown by the editor on that file, and not on the file that imports it', () => {
    expect(edited(files)).toEqual([]);
    expect(edited(files, '/p/lib.shade.ts').map((d) => `${d.code} ${d.message}`)).toEqual([
      `${TS_CODES.UNKNOWN_FN} Unknown function "zork". Declare it in this file, or import it from another shader module.`,
    ]);
  });

  it('carries its own file in the spans the IR holds', () => {
    const ok = {
      '/p/main.shade.ts': `${D}import { g } from "./lib.shade.ts";\nexport function f(x: f32): f32 {\n  return g(x);\n}\n`,
      '/p/lib.shade.ts': `${D}\nexport function g(x: f32): f32 {\n  return x;\n}\n`,
    };
    const spans = compiled(ok).module.funcs.map((f) => `${f.name} ${f.span?.file}:${f.span?.line}`);
    expect(spans).toEqual(['g /p/lib.shade.ts:2', 'f /p/main.shade.ts:2']);
  });
});

describe('a mistake in an imported file holds back the shader text in both halves (Rule 3.9, #202)', () => {
  const MAIN = `${D}import { pick } from "./lib.shade.ts";\n@fragment export function fs(p: builtin<"position">): vec4 {\n  return vec4(pick(i32(p.x)));\n}\n`;
  const MAIN_URI = '/p/main.shade.ts';
  const LIB_URI = '/p/lib.shade.ts';
  const lib = (body: string): string => `${D}export function pick(k: i32): f32 {\n${body}\n}\n`;
  const files = (body: string): Files => ({ [MAIN_URI]: MAIN, [LIB_URI]: lib(body) });
  const TARGETS = ['wgsl', 'glsl-vertex', 'glsl-fragment'] as const;
  const FIXED = '  return f32(k);';

  const serviceOf = (program: Files) => {
    const service = createTypeshadeLanguageService({ readDocument: (u) => program[u] });
    service.openDocument(MAIN_URI, program[MAIN_URI]!);
    return service;
  };

  const paneErrors = (diagnostics: readonly TypeshadeDiagnostic[]): string[] =>
    diagnostics
      .filter((d) => d.severity === 'error')
      .map(
        (d) =>
          `${d.uri}:${d.range.start.line + 1}:${d.range.start.character + 1} ${d.code} ${d.message}`,
      );

  const SHAPES: readonly (readonly [string, string, string, string | undefined])[] = [
    [
      'a case that falls through into the next (the issue)',
      '  let x: f32 = 0.;\n  switch (k) {\n    case 0: x = 1.\n    case 1: x += 2.; break\n  }\n  return x;',
      `${LIB_URI}:5:10 ${TS_CODES.SWITCH_CASE}`,
      'switch case 0 falls through into the next case: TypeScript runs both bodies, and WGSL runs ' +
        'only this one. End it with "break", or repeat the shared statements in each case.',
    ],
    [
      'a case label that repeats another',
      '  let x: f32 = 0.;\n  switch (k) {\n    case 0: x = 1.; break\n    case 0: x = 2.; break\n  }\n  return x;',
      `${LIB_URI}:6:10 ${TS_CODES.SWITCH_CASE}`,
      'Duplicate switch case 0; each label may appear once.',
    ],
    [
      'a return the signature does not take',
      '  return true;',
      `${LIB_URI}:3:3 ${TS_CODES.TYPE_MISMATCH}`,
      'Function "pick" return type mismatch: declared f32, got bool.',
    ],
    [
      'a name nothing declares',
      '  return zork(k);',
      `${LIB_URI}:3:10 ${TS_CODES.UNKNOWN_FN}`,
      'Unknown function "zork". Declare it in this file, or import it from another shader module.',
    ],
    ['a parse error', '  return f32(k', `${LIB_URI}:4:1 ${TS_CODES.SYNTAX}`, undefined],
  ];

  it('emits for the clean program, so an empty text below is the refusal and not a target that cannot emit', () => {
    const program = files(FIXED);
    const reference = compiled(program);
    expect(reference.diagnostics).toEqual([]);
    const service = serviceOf(program);
    expect<unknown>(service.getCompiledOutput(MAIN_URI, 'wgsl')).toEqual({
      target: 'wgsl',
      text: reference.wgsl,
      diagnostics: [],
    });
    for (const [target, text] of [
      ['glsl-vertex', reference.glsl!.vertex],
      ['glsl-fragment', reference.glsl!.fragment],
    ] as const) {
      expect(service.getCompiledOutput(MAIN_URI, target), target).toEqual({
        target,
        text,
        diagnostics: [],
      });
    }
    expect(reference.glsl!.fragment).toContain('void main');
  });

  for (const [name, body, where, sentence] of SHAPES) {
    it(name, () => {
      const program = files(body);
      const reference = compiled(program);
      expect(reference.wgsl).toBeUndefined();
      expect(reference.glsl).toBeUndefined();
      const errors = errorsOf(program);
      expect(errors).toHaveLength(1);
      if (sentence === undefined) expect(errors[0]!.startsWith(`${where} `), errors[0]).toBe(true);
      else expect(errors).toEqual([`${where} ${sentence}`]);
      const service = serviceOf(program);
      expect(service.getDiagnostics(MAIN_URI)).toEqual([]);
      for (const target of TARGETS) {
        const out = service.getCompiledOutput(MAIN_URI, target)!;
        expect(out.text, target).toBe('');
        expect(paneErrors(out.diagnostics), target).toEqual(errors);
      }
    });
  }

  it('follows an edit of the imported file, which the editor has open', () => {
    const service = serviceOf(files(FIXED));
    service.openDocument(LIB_URI, lib(FIXED));
    const text = () => service.getCompiledOutput(MAIN_URI, 'wgsl')!.text;
    expect(text()).toContain('@fragment');
    service.updateDocument(LIB_URI, lib('  return true;'));
    expect(text()).toBe('');
    expect(service.getCompiledOutput(MAIN_URI, 'wgsl')!.diagnostics.map((d) => d.uri)).toEqual([
      LIB_URI,
    ]);
    service.updateDocument(LIB_URI, lib(FIXED));
    expect(text()).toContain('@fragment');
    service.closeDocument(LIB_URI);
    expect(text()).toContain('@fragment');
  });

  it('holds the text back for a mistake two files away', () => {
    const program: Files = {
      [MAIN_URI]: `${D}import { pick } from "./mid.shade.ts";\n@fragment export function fs(p: builtin<"position">): vec4 {\n  return vec4(pick(i32(p.x)));\n}\n`,
      '/p/mid.shade.ts': `${D}import { pick as inner } from "./lib.shade.ts";\nexport function pick(k: i32): f32 {\n  return inner(k);\n}\n`,
      [LIB_URI]: lib('  return true;'),
    };
    expect(compiled(program).wgsl).toBeUndefined();
    const out = serviceOf(program).getCompiledOutput(MAIN_URI, 'wgsl')!;
    expect(out.text).toBe('');
    expect(paneErrors(out.diagnostics)).toEqual(errorsOf(program));
  });

  it('reports every mistake of every imported file, each in its own file, in the order compile() gives them', () => {
    const program: Files = {
      [MAIN_URI]: `${D}import { pick } from "./lib.shade.ts";\nimport { boost, damp } from "./more.shade.ts";\n@fragment export function fs(p: builtin<"position">): vec4 {\n  return vec4(damp(boost(pick(i32(p.x)))));\n}\n`,
      [LIB_URI]: lib('  return true;'),
      '/p/more.shade.ts': `${D}export function boost(x: f32): f32 {\n  return zork(x);\n}\nexport function damp(x: f32): f32 {\n  return false;\n}\n`,
    };
    const reference = errorsOf(program);
    expect(reference.map((e) => e.split(' ').slice(0, 2).join(' '))).toEqual([
      `${LIB_URI}:3:3 ${TS_CODES.TYPE_MISMATCH}`,
      `/p/more.shade.ts:3:10 ${TS_CODES.UNKNOWN_FN}`,
      `/p/more.shade.ts:6:3 ${TS_CODES.TYPE_MISMATCH}`,
    ]);
    const out = serviceOf(program).getCompiledOutput(MAIN_URI, 'wgsl')!;
    expect(out.text).toBe('');
    expect(paneErrors(out.diagnostics)).toEqual(reference);
  });

  it("lists the document's own mistake first and the imported file's after it, each once", () => {
    const program: Files = {
      [MAIN_URI]: `${D}import { pick } from "./lib.shade.ts";\nfunction own(k: i32): f32 {\n  return false;\n}\n@fragment export function fs(p: builtin<"position">): vec4 {\n  return vec4(pick(i32(p.x)) + own(1));\n}\n`,
      [LIB_URI]: lib('  return true;'),
    };
    const reference = errorsOf(program);
    expect(reference.map((e) => e.split(' ')[0])).toEqual([`${LIB_URI}:3:3`, `${MAIN_URI}:4:3`]);
    const service = serviceOf(program);
    const own = service.getDiagnostics(MAIN_URI);
    expect(paneErrors(own)).toEqual([reference[1]]);
    const out = service.getCompiledOutput(MAIN_URI, 'wgsl')!;
    expect(out.text).toBe('');
    expect(paneErrors(out.diagnostics)).toEqual([reference[1], reference[0]]);
  });

  it('places the mistake where the editor shows it on that file, past what the projection wrote in', () => {
    const body = '  const v = vec2(1., 2.) * 2.; const bad: i32 = 1.5;\n  return v.x;';
    const program = files(body);
    const service = serviceOf(program);
    service.openDocument(LIB_URI, program[LIB_URI]!);
    const own = service.getDiagnostics(LIB_URI).filter((d) => d.source === 'typeshade');
    expect(own.map((d) => d.code)).toEqual([TS_CODES.TYPE_MISMATCH]);
    const out = service.getCompiledOutput(MAIN_URI, 'wgsl')!;
    expect(out.text).toBe('');
    expect(out.diagnostics).toEqual(own);
    const at = own[0]!;
    expect(program[LIB_URI]!.slice(at.span.start, at.span.start + at.span.length)).toBe(
      'bad: i32 = 1.5',
    );
  });

  it('reports the mistake once when the document is the imported file itself', () => {
    const program = files('  return true;');
    const service = serviceOf(program);
    service.openDocument(LIB_URI, program[LIB_URI]!);
    const out = service.getCompiledOutput(LIB_URI, 'wgsl')!;
    expect(out.text).toBe('');
    expect(out.diagnostics).toEqual(service.getDiagnostics(LIB_URI));
    expect(paneErrors(out.diagnostics)).toEqual(errorsOf({ [LIB_URI]: program[LIB_URI]! }));
  });
});
