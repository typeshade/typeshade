// Verifies: Rule 8.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { startDebugSession } from '../../debug/session.js';
import { reflect } from '../../core/reflect.js';
import { fnWrites } from '../../core/passes/effects.js';
import { optimizeAt } from '../../core/passes/opt/optimize.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import type { CpuValue } from '../../core/cpu-runtime.js';

const HISTOGRAM = `"use typeshade";
declare const src: storage<array<f32>>;
declare const bins: storage<array<atomic<u32>>, "read_write">;
declare const total: storage<atomic<u32>, "read_write">;
class Stats { hits: atomic<u32>; peak: atomic<i32>; }
declare const stats: storage<Stats, "read_write">;
@compute([64, 1, 1]) export function histogram(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= src.length) {
    return;
  }
  const bin = u32(src[gid.x] * 4.);
  atomicAdd(bins[bin], 1);
  const before = atomicAdd(total, 1);
  atomicMax(stats.peak, i32(before));
  if (before === 0) {
    atomicStore(stats.hits, 7);
  }
  atomicXor(stats.hits, 1);
}
`;

const SRC = [0.1, 0.3, 0.3, 0.9, 0.5];

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

function runAll(
  make: typeof compileModule,
  src: string,
  entry: string,
  invocations: number,
  bindings: Record<string, CpuValue>,
): void {
  const r = compile(src);
  expect(r.diagnostics).toEqual([]);
  const cm = make(r.module);
  for (const [k, v] of Object.entries(bindings)) cm.setBinding(k, v);
  for (let g = 0; g < invocations; g++) cm.fns[entry]!([g, 0, 0]);
}

describe('atomics: the WGSL', () => {
  it('declares atomic<u32> / atomic<i32> in storage and spells each builtin through a pointer', () => {
    const r = compile(HISTOGRAM);
    expect(r.diagnostics).toEqual([]);
    const w = r.wgsl!;
    expect(w).toContain('var<storage, read_write> bins: array<atomic<u32>>;');
    expect(w).toContain('var<storage, read_write> total: atomic<u32>;');
    expect(w).toContain('  hits: atomic<u32>,');
    expect(w).toContain('  peak: atomic<i32>,');
    expect(w).toContain('  _ = atomicAdd(&bins[bin], 1u);');
    expect(w).toContain('  let before = atomicAdd(&total, 1u);');
    expect(w).toContain('  _ = atomicMax(&stats.peak, i32(before));');
    expect(w).toContain('    atomicStore(&stats.hits, 7u);');
    expect(w).toContain('  _ = atomicXor(&stats.hits, 1u);');
    expect(r.glsl).toBeUndefined();
  });

  it('a bare integer literal takes the atomic element type, u32 or i32', () => {
    const r = compile(`"use typeshade";
declare const counts: storage<array<atomic<i32>>, "read_write">;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  atomicSub(counts[gid.x], 3);
  atomicStore(counts[0], -1);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('_ = atomicSub(&counts[gid.x], 3);');
    expect(r.wgsl).toContain('atomicStore(&counts[0], -1);');
  });
});

describe('atomics: the CPU backends', () => {
  it('the oracle and the codegen count every invocation, in order', () => {
    for (const make of [compileModule, compileModuleJs]) {
      const bins = [0, 0, 0, 0, 0];
      const stats = { hits: 0, peak: -1 };
      runAll(make, HISTOGRAM, 'histogram', 8, { src: SRC, bins, total: 0, stats });
      expect(bins, make.name).toEqual([1, 2, 1, 1, 0]);
      expect(stats, make.name).toEqual({ hits: 6, peak: 4 });
    }
  });

  it('the debugger steps the kernel to the same values', () => {
    const r = compile(HISTOGRAM);
    const bins = [0, 0, 0, 0, 0];
    const stats = { hits: 0, peak: -1 };
    const bindings: Record<string, CpuValue> = { src: SRC, bins, total: 0, stats };
    for (let g = 0; g < 5; g++) {
      const s = startDebugSession(r.module, 'histogram', [[g, 0, 0]], { bindings });
      s.continue();
      expect(s.done).toBe(true);
    }
    expect(bins).toEqual([1, 2, 1, 1, 0]);
    expect(stats).toEqual({ hits: 6, peak: 0 });
  });

  it('every read-modify-write returns the old value and wraps or masks like the GPU', () => {
    const src = `"use typeshade";
declare const xs: storage<array<atomic<u32>>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
@compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  out[0] = atomicLoad(xs[0]);
  out[1] = atomicExchange(xs[1], 42);
  out[2] = atomicAnd(xs[2], 65280);
  out[3] = atomicOr(xs[3], 8);
  out[4] = atomicAdd(xs[4], 2);
  out[5] = atomicSub(xs[5], 9);
  out[6] = atomicMin(xs[0], 4);
  out[7] = atomicMax(xs[1], 40);
}
`;
    for (const make of [compileModule, compileModuleJs]) {
      const xs = [10, 3, 61680, 5, 4294967295, 7];
      const out = [0, 0, 0, 0, 0, 0, 0, 0];
      runAll(make, src, 'k', 1, { xs, out });
      expect(out, make.name).toEqual([10, 3, 61680, 5, 4294967295, 7, 10, 42]);
      expect(xs, make.name).toEqual([4, 42, 61440, 13, 1, 4294967294]);
    }
  });

  it('an atomic<i32> wraps as a signed integer', () => {
    const src = `"use typeshade";
declare const xs: storage<array<atomic<i32>>, "read_write">;
@compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  atomicAdd(xs[0], 1);
  atomicSub(xs[1], 1);
}
`;
    for (const make of [compileModule, compileModuleJs]) {
      const xs = [2147483647, -2147483648];
      runAll(make, src, 'k', 1, { xs });
      expect(xs, make.name).toEqual([-2147483648, 2147483647]);
    }
  });
});

describe('atomics: the optimizer and the effect table', () => {
  it('keeps two atomicAdds on one location and never merges them', () => {
    const r = compile(`"use typeshade";
declare const bins: storage<array<atomic<u32>>, "read_write">;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  atomicAdd(bins[gid.x], 1);
  atomicAdd(bins[gid.x], 1);
}
`);
    expect(r.diagnostics).toEqual([]);
    const w = emitModule(optimizeAt(r.module, 'O2'));
    expect(w.match(/atomicAdd\(&bins\[gid\.x\], 1u\);/g)).toHaveLength(2);
    const bins = [0, 0, 0];
    runAll(
      compileModule,
      r.wgsl === undefined
        ? ''
        : `"use typeshade";
declare const bins: storage<array<atomic<u32>>, "read_write">;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  atomicAdd(bins[gid.x], 1);
  atomicAdd(bins[gid.x], 1);
}
`,
      'k',
      3,
      { bins },
    );
    expect(bins).toEqual([2, 2, 2]);
  });

  it('never shares an atomicLoad across a store to the same location', () => {
    const src = `"use typeshade";
declare const bins: storage<array<atomic<u32>>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  const a = atomicLoad(bins[gid.x]);
  atomicStore(bins[gid.x], 5);
  const b = atomicLoad(bins[gid.x]);
  out[gid.x] = a + b;
}
`;
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    const w = emitModule(optimizeAt(r.module, 'O2'));
    expect(w.match(/atomicLoad\(&bins\[gid\.x\]\)/g)).toHaveLength(2);
    const bins = [1];
    const out = [0];
    runAll(compileModule, src, 'k', 1, { bins, out });
    expect(out).toEqual([6]);
  });

  it('names the binding an atomic writes, itself and through a helper; a load writes nothing', () => {
    const r = compile(`"use typeshade";
declare const bins: storage<array<atomic<u32>>, "read_write">;
function bump(i: u32): void {
  atomicAdd(bins[i], 1);
}
function peek(i: u32): u32 {
  return atomicLoad(bins[i]);
}
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  bump(gid.x);
  atomicStore(bins[0], peek(gid.x));
}
`);
    expect(r.diagnostics).toEqual([]);
    const w = fnWrites(r.module);
    expect([...w.get('bump')!.outside]).toEqual(['bins']);
    expect(w.get('peek')).toEqual({ outside: new Set(), params: new Set() });
    expect([...w.get('k')!.outside]).toEqual(['bins']);
    expect(emitModule(optimizeAt(r.module, 'O2'))).toContain('bump(gid.x);');
  });
});

describe('atomics: reflection', () => {
  it('lays an atomic out as its 4-byte integer', () => {
    const r = compile(HISTOGRAM);
    const stats = reflect(r.module).storage.find((s) => s.name === 'Stats');
    expect(stats?.size).toBe(8);
    expect(stats?.fields.map((f) => [f.name, f.offset])).toEqual([
      ['hits', 0],
      ['peak', 4],
    ]);
  });
});

describe('atomics: what is refused, and what the fix is', () => {
  const HEAD = `"use typeshade"
declare const bins: storage<array<atomic<u32>>, "read_write">
declare const ro: storage<array<atomic<u32>>, "read">
@compute([64, 1, 1])
export function k(@builtin("global_invocation_id") gid: vec3u): void {
`;
  const BARE =
    `${TS_CODES.TYPE_MISMATCH} "bins[gid.x]" is an atomic<u32>: read it with atomicLoad(bins[gid.x]) ` +
    `and write it with atomicStore(bins[gid.x], v) or atomicAdd(bins[gid.x], v). An atomic is never read or assigned directly.`;

  it('a plain read or assignment of an atomic location', () => {
    expect(errorsOf(`${HEAD}  const x = bins[gid.x] + 1\n}\n`)).toEqual([BARE]);
    expect(errorsOf(`${HEAD}  bins[gid.x] = 1\n}\n`)).toEqual([BARE]);
  });

  it('a read-only binding, which no atomic builtin may take', () => {
    const remedy =
      'Write "declare const ro: storage<array<atomic<u32>>, \"read_write\">" to write to it.';
    expect(errorsOf(`${HEAD}  atomicAdd(ro[gid.x], 1)\n}\n`)).toEqual([
      `${TS_CODES.CONST_ASSIGN} atomicAdd needs read_write access to "ro", which is declared read. ${remedy}`,
    ]);
    expect(errorsOf(`${HEAD}  const v = atomicLoad(ro[gid.x])\n}\n`)).toEqual([
      `${TS_CODES.CONST_ASSIGN} atomicLoad needs read_write access to "ro", which is declared read. ${remedy}`,
    ]);
  });

  it('a value of the wrong type, a location that is not atomic, the wrong number of arguments', () => {
    expect(errorsOf(`${HEAD}  atomicAdd(bins[gid.x], 1.5)\n}\n`)).toEqual([
      `${TS_CODES.TYPE_MISMATCH} atomicAdd value must be u32 to match the atomic<u32>, got f32.`,
    ]);
    expect(errorsOf(`${HEAD}  atomicAdd(gid.x, 1)\n}\n`)).toEqual([
      `${TS_CODES.TYPE_MISMATCH} atomicAdd takes an atomic<u32> or atomic<i32> location (an element of a storage<array<atomic<u32>>>, a field of a storage struct, or a storage<atomic<u32>> binding), got u32.`,
    ]);
    expect(errorsOf(`${HEAD}  atomicLoad(bins[gid.x], 1)\n}\n`)).toEqual([
      `${TS_CODES.ARITY_MISMATCH} atomicLoad expects 1 argument, got 2.`,
    ]);
  });

  it('an atomic declared anywhere but inside a storage binding', () => {
    const where = (w: string) =>
      `${TS_CODES.UNSUPPORTED} atomic<u32> lives in storage or workgroup memory only: declare it inside a storage binding (declare const counters: storage<array<atomic<u32>>, "read_write">) or a workgroup variable (let tile: workgroup<array<atomic<u32>, 64>>), not as ${w}.`;
    expect(errorsOf(`${HEAD}  let a: atomic<u32> = 0\n}\n`)).toEqual([where('a local')]);
    expect(
      errorsOf(`"use typeshade";
function f(a: atomic<u32>): u32 { return 1; }
@fragment export function fs(): vec4 { return vec4(1.); }
`),
    ).toEqual([where('a parameter')]);
    expect(
      errorsOf(`"use typeshade";
declare const u: uniform<array<atomic<u32>>>;
@fragment export function fs(): vec4 { return vec4(1.); }
`),
    ).toEqual([
      `${TS_CODES.UNSUPPORTED} "u" holds an atomic<u32>, which lives in storage memory only: write "declare const u: storage<array<atomic<u32>>, "read_write">".`,
    ]);
  });

  it('an element type that is not u32 or i32', () => {
    const errors = errorsOf(`"use typeshade";
declare const b: storage<array<atomic<f32>>, "read_write">;
@fragment export function fs(): vec4 { return vec4(1.); }
`);
    expect(errors[0]).toContain('atomic<T> T must be u32, i32 or vec2u.');
  });

  it('refuses atomicAdd in a vertex entry', () => {
    const vs = (body: string): string => `"use typeshade"
interface Clip { pos: builtin<"position"> }
declare const total: storage<atomic<u32>, "read_write">
${body}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  const n = ${body === '' ? 'atomicAdd(total, 1)' : 'bump()'}
  return { pos: vec4(f32(n), 0., 0., 1.) }
}
`;
    expect(errorsOf(vs(''))).toEqual([
      `${TS_CODES.UNSUPPORTED} "atomicAdd" is only valid in a fragment or compute shader; "vs" is a vertex entry. WGSL allows an atomic built-in in a fragment or compute stage only.`,
    ]);
    expect(errorsOf(vs('function bump(): u32 { return atomicAdd(total, 1) }'))).toEqual([
      `${TS_CODES.UNSUPPORTED} "atomicAdd" is only valid in a fragment or compute shader; "bump" is reachable from the vertex entry "vs". WGSL allows an atomic built-in in a fragment or compute stage only.`,
    ]);
    expect(
      errorsOf(`"use typeshade";
interface Clip { pos: builtin<"position">; }
declare const total: storage<atomic<u32>, "read_write">;
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  const n = atomicLoad(total);
  return { pos: vec4(f32(n), 0., 0., 1.) };
}
`),
    ).toEqual([
      `${TS_CODES.UNSUPPORTED} "atomicLoad" is only valid in a fragment or compute shader; "vs" is a vertex entry. WGSL allows an atomic built-in in a fragment or compute stage only.`,
    ]);
    expect(
      errorsOf(`"use typeshade";
interface Color { color: location<0, vec4>; }
declare const total: storage<atomic<u32>, "read_write">;
@fragment export function fs(): Color {
  atomicAdd(total, 1);
  return { color: vec4(1., 0., 0., 1.) };
}
`),
    ).toEqual([]);
  });

  it('a function the file declares under an atomic name keeps winning the call', () => {
    const r = compileTsSource(`"use typeshade";
function atomicAdd(a: u32, b: u32): u32 { return a + b; }
@fragment export function fs(): vec4 { return vec4(f32(atomicAdd(1, 2)), 0., 0., 1.); }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('vec4<f32>(3.0,');
    expect(r.wgsl).not.toContain('&');
  });
});

describe('atomicCompareExchangeWeak answers a struct WGSL will not let you name', () => {
  const CAS = `"use typeshade";
declare const lock: storage<atomic<u32>, "read_write">;
declare const o: storage<array<u32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const r = atomicCompareExchangeWeak(lock, 0, 7);
  o[0] = r.old_value;
  o[1] = r.exchanged ? 1 : 0;
}
`;

  it('emits the pointer form and binds the result by inference', () => {
    const r = compile(CAS);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('let r = atomicCompareExchangeWeak(&lock, 0u, 7u);');
    expect(r.wgsl).not.toContain('struct __atomic_compare_exchange_result');
    expect(r.wgsl).toContain('o[0] = r.old_value;');
    expect(r.wgsl).not.toContain('oldValue');
    // This exact text was compiled on Tint, which accepted it.
  });

  it('answers the same values on both CPU backends, exchanging only on a match', () => {
    const r = compile(CAS);
    for (const make of [compileModule, compileModuleJs]) {
      for (const [start, expected] of [
        [0, [0, 1]],
        [5, [5, 0]],
      ] as const) {
        const out = [0, 0];
        const cm = make(r.module);
        cm.setBinding('lock', start as unknown as CpuValue);
        cm.setBinding('o', out as unknown as CpuValue);
        cm.fns['cs']!([0, 0, 0]);
        expect(out, `${make.name} from ${String(start)}`).toEqual([...expected]);
      }
    }
  });

  it("takes three arguments, both of the atomic's own kind", () => {
    const bad = (call: string): string[] =>
      compileTsSource(`"use typeshade"
declare const lock: storage<atomic<u32>, "read_write">
declare const o: storage<array<u32>, "read_write">
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const r = ${call}
  o[0] = r.old_value
}
`)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => d.message);
    expect(bad('atomicCompareExchangeWeak(lock, 0)')[0]).toBe(
      'atomicCompareExchangeWeak expects 3 arguments, got 2.',
    );
    expect(bad('atomicCompareExchangeWeak(lock, i32(0), 7)')[0]).toBe(
      'atomicCompareExchangeWeak compare must be u32 to match the atomic<u32>, got i32.',
    );
    expect(bad('atomicCompareExchangeWeak(lock, 0, i32(7))')[0]).toBe(
      'atomicCompareExchangeWeak value must be u32 to match the atomic<u32>, got i32.',
    );
  });

  it('works on an i32 atomic too, and keeps the atomic rules it shares', () => {
    const r = compile(`"use typeshade";
declare const lock: storage<atomic<i32>, "read_write">;
declare const o: storage<array<i32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const r = atomicCompareExchangeWeak(lock, -1, 7);
  o[0] = r.old_value;
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('atomicCompareExchangeWeak(&lock, -1, 7)');
    expect(
      compileTsSource(`"use typeshade";
declare const lock: storage<atomic<u32>, "read">;
declare const o: storage<array<u32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  const r = atomicCompareExchangeWeak(lock, 0, 7);
  o[0] = r.old_value;
}
`)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => d.message)[0],
    ).toContain('needs read_write access to "lock"');
  });
});

describe('a lockstep dispatch performs atomic operations in the phased order (change 0054)', () => {
  const APPEND = `"use typeshade";
declare const count: storage<atomic<u32>, "read_write">;
declare const slots: storage<array<u32>, "read_write">;
@compute([4, 1, 1]) export function append(li: builtin<"local_invocation_index">): void {
  const first = atomicAdd(count, 1);
  slots[first] = li * 10;
  const second = atomicAdd(count, 1);
  slots[second] = li * 10 + 1;
}
`;

  it('gives every invocation its first slot before any its second, on both CPU modules', () => {
    const r = compile(APPEND);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      const slots = new Array<number>(8).fill(0);
      cm.setBinding('count', 0);
      cm.setBinding('slots', slots);
      cm.dispatch('append', 1);
      expect(slots, make.name).toEqual([0, 10, 20, 30, 1, 11, 21, 31]);
    }
  });
});

describe('a value that holds an atomic is not copied whole', () => {
  const HEAD = `"use typeshade";
interface S { n: atomic<u32>; m: f32; }
interface T { s: S; k: f32; }
interface Q { xs: array<atomic<u32>, 2>; k: f32; }
declare const a: storage<array<S, 4>, "read_write">;
declare const t: storage<array<T, 4>, "read_write">;
declare const q: storage<array<Q, 4>, "read_write">;
declare const open: storage<array<S>, "read_write">;
declare const bins: storage<array<atomic<u32>>, "read_write">;
let w: workgroup<S>;
let v: workgroup<array<atomic<u32>, 3>>;
let v2: workgroup<array<atomic<u32>, 3>>;
`;
  const entry = (body: string, helper = ''): string =>
    `${HEAD}${helper}\n@compute([4]) export function cs(g: builtin<"global_invocation_id">) { ${body} }\n`;
  const sentence = (type: string): string =>
    `A value of type ${type} holds an atomic, so it cannot be copied whole: an atomic is read and ` +
    `written only by the atomic builtins. Copy its other parts one by one, and use atomicLoad ` +
    `and atomicStore for the atomic.`;

  const refused: readonly (readonly [string, string, string?])[] = [
    ['a[1] = a[2];', 'S'],
    ['a[g.x] = w;', 'S'],
    ['w = a[1];', 'S'],
    ['t[0] = t[1];', 'T'],
    ['t[0].s = a[1];', 'S'],
    ['q[0].xs = q[1].xs;', 'array<atomic<u32>, 2>'],
    ['v = v2;', 'array<atomic<u32>, 3>'],
    ['let r = a[1]; r = a[2];', 'S'],
    ['const r = workgroupUniformLoad(w); a[0].m = r.m;', 'S'],
    ['const r = structuredClone(a[1]); a[1].m = 7.; a[0].m = r.m;', 'S'],
    ['[a[0], a[1]] = [a[1], a[0]];', 'array<S, 2>'],
    ['t[1] = { s: a[1], k: 1. };', 'T'],
    ['a.fill(a[0]);', 'S'],
    ['a[0].m = (g.x > 1 ? a[1] : a[2]).m;', 'S'],
    ['a[0].m = select(a[1], a[2], g.x > 1).m;', 'S'],
    ['a[0].m = get(1).m;', 'S', 'function get(i: u32): S { return a[i]; }'],
    ['a[0].m = k(a[1], 2);', 'S', 'function k(s: S, i: i32): f32 { a[i].m = 2.; return s.m; }'],
  ];
  for (const [body, type, helper] of refused) {
    it(`refuses ${body}`, () => {
      const { compiler, editor } = bothHalves(entry(body, helper));
      const line = `typeshade TS8099: ${sentence(type)}`;
      expect(compiler).toEqual([line]);
      expect(editor).toEqual([line]);
    });
  }

  const taken: readonly (readonly [string, string?])[] = [
    ['a[1].m = a[2].m; atomicStore(a[1].n, atomicLoad(a[2].n));'],
    ['const r = a[1]; r.m = 3.; atomicAdd(r.n, 1);'],
    ['const { m } = a[1]; a[0].m = m;'],
    ['const { m } = a[g.x]; a[g.x].m = 9.; a[0].m = m;'],
    ['for (const s of a) { atomicAdd(s.n, 1); }'],
    ['a[0].m = rd(a[1]);', 'function rd(s: S): f32 { return s.m; }'],
    ['if (g.x < bins.length) { atomicAdd(bins[g.x], 1); }'],
    ['for (let i: u32 = 0; i < open.length; i++) { open[i].m = 1.; }'],
    ['for (const s of open) { s.m = 1.; atomicAdd(s.n, 1); }'],
    ['wr(a[1]);', 'function wr(s: S): void { s.m = 2.; }'],
    ['a[0].m = a.reduce((k, s) => k + s.m, 0.);'],
  ];
  for (const [body, helper] of taken) {
    it(`takes ${body}`, () => {
      bothTake(entry(body, helper));
    });
  }

  it('reads a field of a pattern where the pattern stands, with no copy of the element', () => {
    const r = compile(entry('const { m } = a[g.x]; a[g.x].m = 9.; a[0].m = m;'));
    expect(r.wgsl).toContain('let m = a[_swi].m;');
    expect(r.wgsl).not.toContain(': S = ');
  });
});
