// Verifies: Rule 11.11, Rule 11.13 (docs/language-design.md; traced in reqs/).

import { afterEach, describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { compile } from '../compiler/ts/compile.js';
import { hostFace } from '../compiler/ts/host-face.js';
import { emitModule, wgslBackend } from './backends/wgsl.js';
import { textOf } from './emit.js';
import { lowerWith } from './emit/lower.js';
import { fusedFor, type FusedMember, type Fused } from './fuse-entry.js';
import { f64CodeFor, fp64Source, fusedWithF64, type F64Code } from './fuse-f64.js';
import type { RecordedCall } from './fuse-record.js';
import type { CallOwner } from './owner.js';
import type { Fp64Flavor } from './passes/fp64-lower.js';
import type { KernelFace } from './host-kernel.js';
import { f32T, f64T } from './ir/index.js';
import type { Expr, ModuleDecl } from './ir/index.js';
import { FP64_PASSES } from './passes/fp64-passes.js';
import { moduleUsesF64 } from './passes/fp64-lower/usage.js';

interface Output {
  readonly entryPoint?: string;
  readonly inputs: Record<string, { readonly bytesInOutput: number }>;
  readonly imports: readonly {
    readonly path: string;
    readonly kind: string;
    readonly external?: boolean;
  }[];
}

const { Bun } = globalThis as unknown as {
  readonly Bun: {
    build(options: object): Promise<{
      readonly success: boolean;
      readonly metafile?: { readonly outputs: Record<string, Output> };
    }>;
  };
};

const ROOT = resolve(__dirname, '../..');
const RUNTIME = resolve(ROOT, 'src/runtime/host/runtime.ts');
const realLoad = fp64Source.load;
afterEach(() => {
  fp64Source.load = realLoad;
});

const SOURCE = `"use typeshade";
export function addd(out: array<f64>, a: array<f64>, b: array<f64>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function muld(out: array<f64>, a: array<f64>, b: array<f64>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] * b[i];
  }
}
export function add(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function mul(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] * b[i];
  }
}
`;

function freshFaces(): ReadonlyMap<string, KernelFace> {
  const g = hostFace(SOURCE, { fileName: '/app/f64.shade.ts', runtime: RUNTIME, fuse: true });
  expect(g.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const faces = new Map<string, KernelFace>();
  for (const e of g.exports ?? []) if (e.kind === 'kernel') faces.set(e.name, e.face);
  return faces;
}

const chain = (first: string, second: string): FusedMember[] => {
  const faces = freshFaces();
  return [
    { k: faces.get(first)!, slots: [0, 1, 2] },
    { k: faces.get(second)!, slots: [3, 0, 4] },
  ];
};

describe('the split bundle of typeshade/fuse holds the f64 code in a chunk of its own', () => {
  it('keeps the f64 passes and library out of everything loaded without that chunk', async () => {
    const built = await Bun.build({
      entrypoints: [resolve(ROOT, 'src/fuse.ts')],
      root: ROOT,
      target: 'browser',
      format: 'esm',
      splitting: true,
      minify: true,
      metafile: true,
    });
    expect(built.success).toBe(true);
    const outputs = built.metafile!.outputs;
    const normal = (p: string): string => p.replaceAll('\\', '/').replace(/^(\.\.?\/)+/, '');
    const inputsOf = (name: string): string[] =>
      Object.entries(outputs[name]!.inputs)
        .filter(([, v]) => v.bytesInOutput > 0)
        .map(([k]) => normal(k));
    const names = Object.keys(outputs);
    const holding = (file: string): string[] => names.filter((n) => inputsOf(n).includes(file));
    const entry = names.filter((n) => outputs[n]!.entryPoint?.endsWith('src/fuse.ts') === true);
    const planner = holding('src/core/fuse-plan.ts');
    const fp64 = holding('src/core/passes/fp64-lower.ts');
    expect([entry.length, planner.length, fp64.length]).toEqual([1, 1, 1]);

    const loaded = new Set<string>([entry[0]!, planner[0]!]);
    for (const name of loaded)
      for (const i of outputs[name]!.imports) {
        if (i.kind !== 'import-statement' || i.external === true) continue;
        const target = names.find((n) => normal(n).endsWith(normal(i.path)));
        expect(target, i.path).toBeDefined();
        loaded.add(target!);
      }

    const F64 =
      /^src\/core\/(passes\/fp64-lower\.ts$|passes\/fp64-lower\/(?!usage\.ts$)|fp64\/df64-lib\.ts$|fp64\/df64-lib\/(?!split\.ts$)|fp64\/df64-int)/;
    expect([...loaded].flatMap((n) => inputsOf(n).filter((f) => F64.test(f)))).toEqual([]);

    expect(loaded.has(fp64[0]!)).toBe(false);
    const held = inputsOf(fp64[0]!);
    for (const part of [
      /passes\/fp64-lower\.ts$/,
      /passes\/fp64-lower\/(?!usage)/,
      /fp64\/df64-lib/,
      /fp64\/df64-int/,
    ])
      expect(held.filter((f) => part.test(f)).length, String(part)).toBeGreaterThan(0);
  });
});

const onWebGpu = {
  tiers: () => ['webgpu', 'cpu'],
  device: () => Promise.resolve({}),
} as unknown as CallOwner;

const callsOf = (members: readonly FusedMember[]): RecordedCall[] =>
  members.map((m) => ({ kind: 'kernel', k: m.k }) as unknown as RecordedCall);

async function fusedLoading(
  members: readonly FusedMember[],
  flavor: Fp64Flavor = 'float',
  owner: CallOwner = onWebGpu,
) {
  const code: F64Code | undefined = await f64CodeFor(callsOf(members), owner);
  return fusedWithF64(code, members, [], flavor);
}

function counted(load: typeof fp64Source.load): () => number {
  let count = 0;
  fp64Source.load = () => {
    count++;
    return load();
  };
  return () => count;
}

describe('a fused group loads the f64 code only when it holds an f64', () => {
  it('builds for an f64 group the entry the writer with the f64 pass builds', async () => {
    for (const flavor of ['float', 'integer'] as const) {
      const lazy = (await fusedLoading(chain('addd', 'muld'), flavor)) as Fused;
      const eager = fusedFor(chain('addd', 'muld'), [], flavor, FP64_PASSES) as Fused;
      expect(lazy.module).toEqual(eager.module);
      expect(lazy.entry).toEqual(eager.entry);
      expect(lazy.entry.wgsl).toBe(emitModule(lazy.module, { fp64Flavor: flavor }));
      expect(lazy.entry.wgsl).toContain('df64_');
    }
  });

  it('never calls the loader for a group with no f64', async () => {
    const count = counted(() => Promise.reject(new Error('asked with no f64')));
    const fused = (await fusedLoading(chain('add', 'mul'))) as Fused;
    expect(count()).toBe(0);
    expect(fused.entry.wgsl).toBe(emitModule(fused.module));
  });

  it('never calls the loader for one call, or with no WebGPU to fuse on', async () => {
    const count = counted(realLoad);
    const members = chain('addd', 'muld');
    expect(await f64CodeFor(callsOf(members.slice(0, 1)), onWebGpu)).toBeUndefined();
    const onCpu = { tiers: () => ['cpu'] } as unknown as CallOwner;
    expect(await f64CodeFor(callsOf(members), onCpu)).toBeUndefined();
    const noDevice = { ...onWebGpu, device: () => Promise.resolve(null) } as CallOwner;
    expect(await f64CodeFor(callsOf(members), noDevice)).toBeUndefined();
    expect(count()).toBe(0);
  });

  it('gives the loaded code at once after the first load', async () => {
    const count = counted(realLoad);
    const calls = callsOf(chain('addd', 'muld'));
    await f64CodeFor(calls, onWebGpu);
    expect(f64CodeFor(calls, onWebGpu)).not.toBeInstanceOf(Promise);
    expect(count()).toBe(1);
  });

  it('finishes two builds that overlap while the first load is pending', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    fp64Source.load = () => gate.then(realLoad);
    const pending = [chain('addd', 'muld'), chain('muld', 'addd')].map((m) => fusedLoading(m));
    release();
    const [one, two] = (await Promise.all(pending)) as [Fused, Fused];
    expect(one.entry.fn).toBe('fused_addd_muld');
    expect(two.entry.fn).toBe('fused_muld_addd');
  });

  it('says why when the load rejects, keeps nothing, and loads again the next time', async () => {
    const members = chain('addd', 'muld');
    fp64Source.load = () => Promise.reject(new Error('offline'));
    expect(await fusedLoading(members)).toEqual({
      none: 'the code for f64 did not load (offline)',
    });
    fp64Source.load = realLoad;
    const again = (await fusedLoading(members)) as Fused;
    expect(again.entry.fn).toBe('fused_addd_muld');
  });
});

const HEAD = `declare const o: storage<array<f32>, "read_write">;
declare const a: storage<array<f32>>;
`;
const main = (body: string): string =>
  `@compute([64]) export function m(gid: builtin<"global_invocation_id">) {
  const i = gid.x;
  ${body}
}
`;

function compiled(source: string): ModuleDecl {
  const r = compile(`"use typeshade";\n${HEAD}${source}`, { fileName: '/app/p.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
}

const withoutPasses = (m: ModuleDecl): string =>
  textOf(
    lowerWith({ lower: (x) => x, hoistGuard: (x) => x }, m, wgslBackend, 'module'),
    m,
    wgslBackend,
  );

describe('moduleUsesF64 sees an f64 wherever a module holds one', () => {
  const refused: readonly (readonly [string, string])[] = [
    [
      'a function parameter',
      `declare const d: storage<array<f64>>;
function h(x: f64): f32 { return f32(x); }
${main('o[i] = h(d[i]);')}`,
    ],
    [
      'a uniform struct field',
      `class U { k: f64; }\ndeclare const u: uniform<U>;\n${main('o[i] = a[i];')}`,
    ],
    [
      'a storage struct field',
      `class P { v: f64; }
declare const p: storage<array<P>>;
${main('o[i] = f32(p[i].v);')}`,
    ],
    ['an array element', `declare const d: storage<array<f64>>;\n${main('o[i] = f32(d[i]);')}`],
    ['a local', main('let x: f64 = 0.; o[i] = a[i] + f32(x);')],
    [
      'a helper of a member',
      `class P { v: f32; twice(): f32 { return f32(f64(this.v) * f64(2.)); } }
declare const p: storage<array<P>>;
${main('o[i] = p[i].twice();')}`,
    ],
    ['a vec2<f64>', main('const v = vec2<f64>(f64(a[i]), f64(a[i])); o[i] = f32(v.x);')],
    ['a mat2x2<f64>', `declare const d: uniform<mat2x2<f64>>;\n${main('o[i] = f32(d[0].x);')}`],
  ];

  it.each(refused)('%s, which the writer without the passes refuses', (_, source) => {
    const m = compiled(source);
    expect(moduleUsesF64(m)).toBe(true);
    expect(() => withoutPasses(m)).toThrow(/SD0040|SD0017/);
  });

  const written: readonly (readonly [string, string])[] = [
    [
      'a function result type',
      `function h(x: f32): f64 { return f64(x); }\n${main('o[i] = f32(h(a[i]));')}`,
    ],
    ['a cast between f32 values', main('o[i] = f32(f64(a[i]) * f64(a[i]));')],
  ];

  it.each(written)(
    '%s, which the writer without the passes writes as text: the predicate alone holds it',
    (_, source) => {
      const m = compiled(source);
      expect(moduleUsesF64(m)).toBe(true);
      expect(withoutPasses(m)).toContain('f64(');
    },
  );

  it('a literal alone, built by hand, which the writer without the passes refuses', () => {
    const double = (value: number): Expr => ({ op: 'lit', type: f64T, value });
    const value: Expr = {
      op: 'call',
      type: f32T,
      fn: 'f32',
      args: [{ op: 'binop', type: f64T, bop: '*', a: double(0.1), b: double(3) }],
    };
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      funcs: [{ name: 'k', params: [], ret: f32T, body: [{ s: 'return', expr: value }] }],
    };
    expect(moduleUsesF64(m)).toBe(true);
    expect(() => withoutPasses(m)).toThrow(/SD0017/);
  });
});
