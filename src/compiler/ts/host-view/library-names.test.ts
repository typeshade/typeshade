// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import { bothTake } from '../../../testing/both-halves.js';
import { tscDiagnostics } from '../../../testing/tsc-diagnostics.js';
import { hostFace } from '../host-face.js';

const RUNTIME = resolve(__dirname, '../../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const U = '"use typeshade";\n';

const DECLARING = `${U}export interface array { q: f32 }
export interface Map { q: f32 }
export class Record { q: f32 = 0. }
export function f(v: array, m: Map, r: Record): f32 { return v.q + m.q + r.q; }
export declare const u: uniform<array>;
@compute([1]) export function step(id: builtin<"global_invocation_id">) { const x = u.q; }
`;

const RETURNING = `${U}import { two } from './lib.shade';
export interface array { q: f32 }
export function f(v: array) { return two(); }
`;
const LIB = `${U}export function two(): array<vec2f, 2> { return [vec2f(1.), vec2f(2.)]; }`;

const VECTOR = `${U}export interface vec3 { q: f32 }
export function f(v: vec3, w: vec3f): f32 { return v.q + w.x; }
`;

const errors = (source: string, app: string, lib?: string): string[] => {
  const readDocument = lib === undefined ? undefined : () => lib;
  bothTake(source, { compile: readDocument ? { readDocument } : {} });
  const view = hostFace(source, {
    fileName: '/app/s.shade.ts',
    runtime: RUNTIME,
    ...(readDocument ? { readDocument } : {}),
  }).view;
  if (view === undefined) throw new Error('the module has no host view');
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-library-names-'));
  dirs.push(dir);
  writeFileSync(join(dir, 's.shade.ts'), source);
  writeFileSync(join(dir, 's.shade.typeshade.ts'), view);
  const file = join(dir, 'app.ts');
  writeFileSync(file, app);
  return tscDiagnostics([file], {
    strict: true,
    noEmit: true,
    target: ScriptTarget.ES2022,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    moduleSuffixes: ['.typeshade', ''],
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: [],
  }).map((d) => `${d.fileName === file ? (d.line ?? 0) : d.fileName} TS${d.code}`);
};

describe('the host view of a module that exports library type names', () => {
  it('type-checks, takes the declared shape and refuses a wrong value', () => {
    const app = `import { f } from './s.shade.ts';
f({ q: 1 }, { q: 2 }, { q: 3 });
f({ q: 'x' }, { q: 2 }, { q: 3 });
`;
    expect(errors(DECLARING, app)).toEqual(['3 TS2322']);
  });

  it('names the type as the author wrote it in the reason of a binding', () => {
    const { view } = hostFace(DECLARING, { fileName: '/app/s.shade.ts', runtime: RUNTIME });
    expect(view).toContain('its type array is no class the module exports');
    expect(view).not.toContain('s_array');
  });

  it('type-checks a builtin array result beside an exported array', () => {
    const app = `import { f } from './s.shade.ts';
const out = f({ q: 1 });
export const n: number = out.length;
f({ r: 1 });
`;
    expect(errors(RETURNING, app, LIB)).toEqual(['4 TS2353']);
  });

  it('keeps the library vec3f apart from an exported vec3', () => {
    const app = `import { f } from './s.shade.ts';
f({ q: 1 }, [1, 2, 3]);
f({ q: 1 }, { q: 1 });
`;
    expect(errors(VECTOR, app)).toEqual(['3 TS2353']);
  });

  it('keeps the runtime types apart from exported types of their names', () => {
    const source = `${U}class S { a: f32 = 1.; }
export type Uniform = S;
export class Buffer { b: f32 = 0.; }
export interface Texture { c: f32 }
export declare const u: uniform<Buffer>;
export declare const s: storage<array<Buffer>>;
@compute([1]) export function step(id: builtin<"global_invocation_id">) { s[0].b = u.b; }
export function f(x: Uniform, y: Buffer, z: Texture): f32 { return x.a + y.b + z.c; }
`;
    const app = `import { Buffer, f, type Uniform } from './s.shade.ts';
const x: Uniform = { a: 1 };
f(x, new Buffer(), { c: 1 });
f({ q: 1 }, new Buffer(), { c: 1 });
`;
    expect(errors(source, app)).toEqual(['4 TS2353']);
  });

  it('reports an entry with the names that the author wrote', () => {
    const { exports } = hostFace(
      `${U}export class Buffer { a: f32 = 1.; }
export class vec4 { a: f32 = 1.; }
export declare const s: storage<array<Buffer>>;
export declare const u: uniform<vec4>;
@compute([1]) export function step(id: builtin<"global_invocation_id">) { s[id.x].a = u.a; }
`,
      { fileName: '/app/s.shade.ts', runtime: RUNTIME },
    );
    const step = JSON.stringify(exports?.find((e) => e.name === 'step'));
    expect(step).toContain('waitingType');
    expect(step).toContain('queuedType');
    expect(step).not.toContain('$declared');
  });
});
