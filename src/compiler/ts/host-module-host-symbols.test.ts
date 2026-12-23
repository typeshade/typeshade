// Verifies: Rule 8.20, Rule 8.24

import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fuse } from '../../fuse.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { createDevice } from '../../runtime/device.js';
import { fakeDevice } from '../../runtime/testing/fake-device.js';
import { array, configure, uniform } from '../../runtime.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { packModule } from './pack.js';
import { hostFace } from './host-face.js';

const RUNTIME = fileURLToPath(new URL('../../runtime-internal.ts', import.meta.url));

const LIB = `"use typeshade";
/** The gain. */
export declare const u_gain: extern<f32>;
`;

const SCENE = `"use typeshade";
import { u_gain } from "./lib.shade";
export declare function hostProject(p: f32): f32;
declare const xs: storage<array<f32>, "read_write">;
export class Tint { k: f32 = 1.; }
declare const tint: uniform<Tint>;

export function helper(x: f32): f32 { return hostProject(x); }
export function plain(x: f32): f32 { return x * 2.; }
export function kern(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = hostProject(a[i]); } }
export function clean(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = 0.; } }
export function free(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = a[i] * 2.; } }
export class C { v: f32 = 1.; go(): f32 { return hostProject(this.v); } ok(): f32 { return this.v; } }
@compute([1]) export function main() { xs[0] = helper(1.) * u_gain; }
@fragment export function fs(): location<0, vec4> { return vec4(u_gain * tint.k); }
`;

const readDocument = (path: string): string | undefined =>
  path.endsWith('lib.shade.ts') ? LIB : path.endsWith('scene.shade.ts') ? SCENE : undefined;

const face = hostFace(SCENE, {
  fileName: '/app/scene.shade.ts',
  runtime: RUNTIME,
  readDocument,
});

const LIBRARY = 'Backend emit failed: the module needs host symbols (h)';

const REFUSED =
  '"scene.shade.ts" needs hostProject and u_gain, which the host\'s shader text supplies. ' +
  'typeshade/runtime does not take host shader text yet: join the text of emitGlslFragment() ' +
  'or compile() with yours in the build.';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

interface Imported {
  readonly default: { readonly requires: readonly { readonly name: string }[] };
  plain(x: number): number;
  free(a: Float32Array): Promise<void>;
  main(bindings: object, workgroups: number): Promise<void>;
  fs(target: object, bindings: object): Promise<void>;
  clean(a: unknown): Promise<void>;
  Tint: new () => { k: number };
}

async function imported(): Promise<Imported> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-host-symbols-'));
  dirs.push(dir);
  const file = join(dir, 'scene.shade.mjs');
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Imported;
}

describe('a build of a module with a host symbol (D8)', () => {
  it('writes the module and names each symbol at its own file and line', () => {
    expect(face.code).toBeDefined();
    const notes = face.diagnostics.filter((d) => d.category === 'message');
    expect(notes.map((d) => [d.category, d.fileName, d.line, d.message])).toEqual([
      [
        'message',
        '/app/scene.shade.ts',
        3,
        'The host\'s shader text supplies the function "hostProject", so typeshade/runtime does not load this module.',
      ],
      [
        'message',
        '/app/lib.shade.ts',
        3,
        'The host\'s shader text supplies the global "u_gain", so typeshade/runtime does not load this module.',
      ],
    ]);
  });

  it('keeps the host view: never for what reaches a symbol, the type of an entry', () => {
    const view = face.view!;
    for (const name of ['helper', 'kern', 'hostProject'])
      expect(view).toContain(`export declare const ${name}: never;`);
    expect(view).toContain('go: never;');
    expect(view).toContain('ok(): f32;');
    expect(view).toContain('export declare function plain(x: f32): f32;');
    expect(view).toContain('export declare function main(');
    expect(view).toContain('export declare function fs(');
  });

  it('imports with no error, and refuses each entry when it is called', async () => {
    const m = await imported();
    expect(m.plain(2)).toBe(4);
    expect(m.default.requires.map((r) => r.name)).toEqual(['hostProject', 'u_gain']);
    await expect(m.main({ xs: new Float32Array(1) }, 1)).rejects.toThrow(new TypeError(REFUSED));
    await expect(m.fs({}, {})).rejects.toThrow(REFUSED);
  });

  it('runs a kernel that reaches no host symbol', async () => {
    const m = await imported();
    const a = new Float32Array([1, 2]);
    await m.free(a);
    expect([...a]).toEqual([2, 4]);
  });
});

describe('an imported entry on a spy device (D8)', () => {
  afterEach(() => configure({ runtime: null }));

  it('makes nothing on a WebGPU device', async () => {
    const m = await imported();
    const fake = fakeDevice();
    configure({ runtime: { device: fake.device } });
    await expect(m.main({ xs: new Float32Array(1) }, 1)).rejects.toThrow(REFUSED);
    await expect(m.fs({}, {})).rejects.toThrow(REFUSED);
    expect([fake.made, fake.modules]).toEqual([{}, []]);
  });

  it('asks for no context and makes nothing on a WebGL2 device', async () => {
    const m = await imported();
    const fake = fakeGl();
    let asked = 0;
    const canvas = { getContext: () => (asked++, fake.gl) };
    const held = globalThis as { OffscreenCanvas?: unknown };
    const before = held.OffscreenCanvas;
    held.OffscreenCanvas = function () {
      return canvas;
    };
    try {
      await expect(m.main({ xs: new Float32Array(1) }, 1)).rejects.toThrow(REFUSED);
      await expect(m.fs(canvas, {})).rejects.toThrow(REFUSED);
    } finally {
      held.OffscreenCanvas = before;
    }
    expect([asked, fake.calls]).toEqual([0, []]);
  });
});

describe('a refused entry inside fuse() and on a resource (D8)', () => {
  it('rejects the fuse() scope and runs none of its calls', async () => {
    const m = await imported();
    const a = array(new Float32Array([1, 2]));
    await expect(
      fuse(() => {
        void m.clean(a);
        void m.main({ xs: a }, 1);
      }),
    ).rejects.toThrow(new TypeError(REFUSED));
    expect([...(await a.read())]).toEqual([1, 2]);
  });

  it('rejects the device.fuse() scope and runs none of its calls', async () => {
    const m = await imported();
    const device = await createDevice({ prefer: ['cpu'] });
    const a = device.array(new Float32Array([1, 2]));
    await expect(
      device.fuse(() => {
        void m.clean(a);
        void m.main({ xs: a }, 1);
      }),
    ).rejects.toThrow(new TypeError(REFUSED));
    expect([...(await a.read())]).toEqual([1, 2]);
    device.dispose();
  });

  it('throws from a compute call that binds a Buffer, and rejects a plain call and a draw', async () => {
    const m = await imported();
    expect(() => m.main({ xs: array(new Float32Array(1)) }, 1)).toThrow(new TypeError(REFUSED));
    await expect(m.fs({}, { tint: uniform(m.Tint) })).rejects.toThrow(new TypeError(REFUSED));
    const plain = m.main({ xs: new Float32Array(1) }, 1);
    await expect(plain).rejects.toThrow(REFUSED);
  });
});

describe('the file that each door names', () => {
  const ENTRY = `"use typeshade";
declare function h(x: f32): f32;
export declare function unused(x: f32): f32;
@fragment export function fs(): location<0, vec4> { return vec4(h(1.)); }
`;
  const INDEX = `"use typeshade";
export { fs } from "./entry.shade";
`;

  it('is the module file, not the file of a re-exported entry', () => {
    const indexed = hostFace(INDEX, {
      fileName: '/app/index.shade.ts',
      readDocument: (path) => (path.endsWith('entry.shade.ts') ? ENTRY : INDEX),
    });
    expect(indexed.code).toContain('refuseHostCall("index.shade.ts"');
    expect(indexed.code).toContain('"file":"index.shade.ts"');
  });

  it('is recorded for a module with no entry, and only beside requires', () => {
    const helper = `"use typeshade";
declare function h(x: f32): f32;
export function f(x: f32): f32 { return h(x); }
`;
    const { module } = compile(helper, { fileName: '/app/lib.shade.ts' });
    expect(packModule(module).file).toBe('lib.shade.ts');
    expect('file' in packModule(compile('"use typeshade";\n').module)).toBe(false);
  });
});

describe('the mistakes of the proposal under a bare declare function', () => {
  const library = { allowedWarnings: ['Backend emit failed: the module needs host symbols'] };

  it('takes a misspelled host name and lists it in requires', () => {
    const { result } = bothTake(
      `"use typeshade";
declare function hostProjcet(x: f32): f32;
export function f(x: f32): f32 { return hostProjcet(x); }
`,
      library,
    );
    expect(packModule(result.module).requires?.map((r) => r.name)).toEqual(['hostProjcet']);
  });

  it('takes a declare function written for an import, and the hover says who supplies it', () => {
    const halves = bothTake(
      `"use typeshade";
declare function luma(c: vec3): f32;
export function f(c: vec3): f32 { return luma(c); }
`,
      library,
    );
    expect(halves.hover('luma(c:')).toContain('supplied by the host');
  });

  it.each([
    [
      'a forgotten body',
      'export function f(x: f32): f32;',
      'TS8020',
      'Function "f" needs a body. If the host\'s shader text supplies it, write "declare function f(…)".',
    ],
    [
      'a name that nothing declares',
      'export function f(x: f32): f32 { return g(x); }',
      'TS8004',
      'Unknown function "g". Declare it in this file, or import it from another shader module.',
    ],
    [
      'a forgotten uniform<…>',
      'declare const tint: vec4;\nexport function f(): f32 { return tint.x; }',
      'TS8099',
      'declare "tint" must be uniform<T>, storage<T>, a texture, a sampler, override<T> or extern<T>.',
    ],
  ])('refuses %s as before', (_name, source, code, sentence) => {
    bothRefuse(`"use typeshade";\n${source}\n`, code, sentence);
  });
});

describe('both halves of a module with a host symbol', () => {
  it('take the declaration and the hover says who supplies it', () => {
    const source = `"use typeshade";
declare function h(x: f32): f32;
export function f(x: f32): f32 { return h(x); }
`;
    const halves = bothTake(source, { allowedWarnings: [LIBRARY] });
    expect(halves.hover('h(x:')).toContain('supplied by the host');
  });
});
