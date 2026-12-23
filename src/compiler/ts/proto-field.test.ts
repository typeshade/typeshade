import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { coerceValue, shapeError, zeroValueOf } from '../../core/debug/value.js';
import { compileModule } from '../../core/oracle.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { configure } from '../../core/resident.js';
import { array, uniform, zeros } from '../../runtime.js';
import { CPU_PROGRAM } from '../../rhi/cpu-program.js';
import { cpuRuntime } from '../../runtime/cpu.js';
import { bothTake } from '../../testing/both-halves.js';
import { cpuProgramOf } from '../../testing/cpu-program.js';
import { steppedResult } from '../../testing/stepped-run.js';
import { hostFace } from './host-face.js';
import { packModule } from './pack.js';

const RUNTIME = resolve(import.meta.dirname, '../../runtime/host/runtime.ts');
const SCRATCH = resolve(import.meta.dirname, '../../../.bun-test');
mkdirSync(SCRATCH, { recursive: true });
const dir = mkdtempSync(join(SCRATCH, 'proto-field-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

afterEach(() => configure({}));

let modules = 0;
async function hostModule(source: string): Promise<Record<string, unknown>> {
  bothTake(source);
  const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  const file = join(dir, `m${modules++}.ts`);
  writeFileSync(file, face.code!);
  return (await import(file)) as Record<string, unknown>;
}

type HostFunction = (...args: unknown[]) => unknown;

const FIELD = '__proto__';
const holding = (fields: Record<string, unknown>, value: unknown = 3): Record<string, unknown> => ({
  [FIELD]: value,
  ...fields,
});
const text = (value: unknown): string => JSON.stringify(value);

const PROGRAMS: Readonly<Record<string, string>> = {
  'a struct literal': `
interface S { ${FIELD}: f32; b: f32 }
export function f(x: f32): f32 { const s: S = { ${FIELD}: x, b: 1. }; return s.${FIELD} * 2. + s.b; }`,
  'a class instance': `
class S { ${FIELD}: f32 = 0.; b: f32 = 1.; add(x: f32): void { this.${FIELD} += x; } }
export function f(x: f32): f32 { const s = new S(); s.add(x); s.add(x); return s.${FIELD} + s.b; }`,
  'a class instance that a constructor fills': `
class S { ${FIELD}: f32; b: f32; constructor(x: f32) { this.${FIELD} = x * 2.; this.b = 1.; } }
export function f(x: f32): f32 { const s = new S(x); return s.${FIELD} + s.b; }`,
  'a struct inside a struct': `
interface I { ${FIELD}: f32 }
interface S { ${FIELD}: I; b: f32 }
export function f(x: f32): f32 { const s: S = { ${FIELD}: { ${FIELD}: x * 2. }, b: 1. }; return s.${FIELD}.${FIELD} + s.b; }`,
  'an element of an array': `
interface S { ${FIELD}: f32; b: f32 }
function zero(): S { return { ${FIELD}: 0., b: 0. }; }
export function f(x: f32): f32 {
  let a: array<S, 3> = [zero(), zero(), zero()];
  for (let i = 0; i < 3; i++) { a[i].${FIELD} += x * f32(i); a[i].b = 1.; }
  return a[2].${FIELD} + a[1].b;
}`,
  'an object that a function writes': `
interface S { ${FIELD}: f32; b: f32 }
function twice(s: S): void { s.${FIELD} *= 2.; }
export function f(x: f32): f32 { let s: S = { ${FIELD}: x, b: 1. }; twice(s); return s.${FIELD} + s.b; }`,
  'a module variable': `
interface S { ${FIELD}: f32; b: f32 }
let s: S;
export function f(x: f32): f32 { s.${FIELD} = s.${FIELD} + x * 2.; return s.${FIELD} + 1.; }`,
  'a module constant': `
interface S { ${FIELD}: f32; b: f32 }
const K: S = { ${FIELD}: 2., b: 1. };
export function f(x: f32): f32 { const k = K; return k.${FIELD} * x + k.b; }`,
};

describe('a field named __proto__ holds its value', () => {
  describe.each(Object.entries(PROGRAMS))('%s', (_, body) => {
    const source = `"use typeshade";${body}\n`;
    it('in the oracle, the interpreter, the generated code and the host module', async () => {
      const { result } = bothTake(source);
      expect(result.eval('f', [3])).toBe(7);
      expect(compileModule(result.module, { precision: 'f32' }).fns['f']!(3)).toBe(7);
      expect(compileModuleJs(result.module).fns['f']!(3)).toBe(7);
      expect(steppedResult(source, 'f', [3])).toBe(7);
      expect(((await hostModule(source))['f'] as HostFunction)(3)).toBe(7);
    });
  });
});

describe('a host value with a field named __proto__', () => {
  const STRUCT = `"use typeshade";
export interface S { ${FIELD}: f32; b: f32 }
export interface N { ${FIELD}: S; list: array<S, 2> }
export const K: S = { ${FIELD}: 5., b: 6. };
export function f(s: S): S { return { ${FIELD}: s.${FIELD} + 1., b: s.b }; }
export function g(n: N): N {
  const first: S = { ${FIELD}: n.${FIELD}.${FIELD} + 1., b: n.${FIELD}.b };
  const second: S = { ${FIELD}: n.list[0].${FIELD}, b: n.list[0].b };
  const third: S = { ${FIELD}: n.list[1].${FIELD} + 2., b: n.list[1].b };
  return { ${FIELD}: first, list: [second, third] };
}
export type Key = "${FIELD}" | "a";
export function r(x: Record<Key, f32>): Record<Key, f32> { return { ${FIELD}: x.${FIELD} + 1., a: x.a }; }
export function k(xs: array<S>): void { for (let i = 0; i < xs.length; i++) { xs[i].${FIELD} *= 2.; } }
`;

  it('goes in and comes out as an own field', async () => {
    const m = await hostModule(STRUCT);
    const got = (m['f'] as HostFunction)(holding({ b: 4 })) as object;
    expect(text(got)).toBe('{"__proto__":4,"b":4}');
    expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
    expect(text(m['K'])).toBe('{"__proto__":5,"b":6}');
  });

  it('goes in and comes out at every level', async () => {
    const m = await hostModule(STRUCT);
    const s = (x: number) => holding({ b: 0 }, x);
    const got = (m['g'] as HostFunction)(holding({ list: [s(2), s(3)] }, s(1)));
    expect(text(got)).toBe(text(holding({ list: [s(2), s(5)] }, s(2))));
  });

  it('goes in and comes out as a key of a Record', async () => {
    const r = (await hostModule(STRUCT))['r'] as HostFunction;
    expect(text(r(holding({ a: 4 })))).toBe('{"__proto__":4,"a":4}');
    expect(() => r({ a: 4 })).toThrow('at .__proto__, the key is missing.');
  });

  it('is written back by a kernel function', async () => {
    const xs = [holding({ b: 1 }, 1), holding({ b: 2 }, 2)];
    await ((await hostModule(STRUCT))['k'] as HostFunction)(xs);
    expect(text(xs)).toBe('[{"__proto__":2,"b":1},{"__proto__":4,"b":2}]');
  });

  it('is refused when the field is missing', async () => {
    const f = (await hostModule(STRUCT))['f'] as HostFunction;
    expect(() => f({ b: 4 })).toThrow(
      'f(): parameter "s" (S): at .__proto__, the field is missing.',
    );
    expect(() => f(holding({}))).toThrow('f(): parameter "s" (S): at .b, the field is missing.');
  });

  it('is a field of an exported class', async () => {
    const m = await hostModule(`"use typeshade";
export class C {
  ${FIELD}: f32 = 1.;
  b: f32 = 2.;
  add(x: f32): void { this.${FIELD} += x; }
}
export function make(x: f32): C { const c = new C(); c.${FIELD} = x; return c; }
export function read(c: C): f32 { return c.${FIELD} + c.b; }
`);
    const C = m['C'] as new () => { add(x: number): void };
    const c = new C();
    c.add(4);
    expect(text(c)).toBe('{"__proto__":5,"b":2}');
    expect(c).toBeInstanceOf(C);
    const made = (m['make'] as HostFunction)(9);
    expect(text(made)).toBe('{"__proto__":9,"b":2}');
    expect(made).toBeInstanceOf(C);
    expect((m['read'] as HostFunction)(made)).toBe(11);
  });
});

describe('a Buffer and a Uniform of a class with a field named __proto__', () => {
  const SOURCE = `"use typeshade";
export class P { ${FIELD}: f32 = 1.; b: f32 = 2.; }
export class O { p: P = new P(); n: f32 = 0.; }
export function k(xs: array<P>, u: P): void {
  for (let i = 0; i < xs.length; i++) { xs[i].b = xs[i].${FIELD} * 2. + u.${FIELD}; xs[i].${FIELD} += 1.; }
}
export function age(xs: array<P>): void { for (let i = 0; i < xs.length; i++) { xs[i].${FIELD} += 1.; } }
export function inner(xs: array<O>): void { for (let i = 0; i < xs.length; i++) { xs[i].n = xs[i].p.${FIELD}; } }
export function mk(xs: array<f32>): array<P, 2> {
  const a = new P();
  const c = new P();
  a.${FIELD} = xs[0];
  c.${FIELD} = xs[1];
  return [a, c];
}
declare const items: storage<array<P>, "read_write">;
declare const scale: uniform<P>;
@compute([1]) export function main(id: builtin<"workgroup_id">): void { items[id.x].b = items[id.x].${FIELD} * scale.${FIELD}; }
`;
  type Class = new () => object;
  type Held = { read(): Promise<unknown> };
  const items = () => [holding({ b: 6 }, 5), holding({ b: 8 }, 7)];
  const load = async () => {
    configure({ prefer: ['cpu'] });
    const m = await hostModule(SOURCE);
    const call = (name: string) => m[name] as HostFunction;
    const [P, O] = [m['P'], m['O']] as [Class, Class];
    const buffer = (Of: Class, data: unknown): Held => array(Of as never, data as never) as never;
    return { call, P, O, buffer };
  };

  it('read back what they were given', async () => {
    const { P, buffer } = await load();
    expect(text(await buffer(P, items()).read())).toBe(text(items()));
  });

  it('go into a kernel function and an entry', async () => {
    const { call, P, buffer } = await load();
    const xs = buffer(P, items());
    const u = uniform(P as never, holding({ b: 0 }, 10) as never);
    await call('k')(xs, u);
    expect(text(await xs.read())).toBe(text([holding({ b: 20 }, 6), holding({ b: 24 }, 8)]));
    await call('main')({ items: xs, scale: u }, [2]);
    expect(text(await xs.read())).toBe(text([holding({ b: 60 }, 6), holding({ b: 80 }, 8)]));
  });

  it('start at zero, and hold the field of a nested object', async () => {
    const { call, P, O, buffer } = await load();
    const made = zeros(P as never, 2) as unknown as Held;
    await call('age')(made);
    expect(text(await made.read())).toBe(text([holding({ b: 0 }, 1), holding({ b: 0 }, 1)]));
    const nested = buffer(O, [{ p: holding({ b: 1 }, 9), n: 0 }]);
    await call('inner')(nested);
    expect(text(await nested.read())).toBe(text([{ p: holding({ b: 1 }, 9), n: 9 }]));
  });

  it('are the result of a kernel function', async () => {
    const { call } = await load();
    const made = call('mk')(array(new Float32Array([3, 4]))) as Held;
    expect(text(await made.read())).toBe(text([holding({ b: 2 }, 3), holding({ b: 2 }, 4)]));
  });
});

const ENTRY = `"use typeshade";
interface S { ${FIELD}: f32; b: f32 }
declare const scale: uniform<S>;
declare const items: storage<array<S>, "read_write">;
let w: workgroup<S>;
@compute([1]) export function main(id: builtin<"workgroup_id">): void {
  w.${FIELD} += items[id.x].${FIELD} * scale.${FIELD};
  items[id.x].${FIELD} = w.${FIELD};
  items[id.x].b += scale.b;
}
`;

describe('a binding and an entry with a field named __proto__', () => {
  const items = () => [holding({ b: 1 }, 1), holding({ b: 2 }, 2)];
  const scale = holding({ b: 10 }, 5);
  const want = '[{"__proto__":5,"b":11},{"__proto__":10,"b":12}]';

  it('runs in the engines that dispatch', () => {
    const { module } = bothTake(ENTRY).result;
    for (const engine of [compileModule(module), compileModuleJs(module)]) {
      const xs = items();
      engine.setBinding('scale', scale as CpuValue);
      engine.setBinding('items', xs as unknown as CpuValue);
      engine.dispatch('main', 2);
      expect(text(xs)).toBe(want);
    }
  });

  it('runs through the host module', async () => {
    const xs = items();
    await ((await hostModule(ENTRY))['main'] as HostFunction)({ scale, items: xs }, [2]);
    expect(text(xs)).toBe(want);
  });

  it('is a varying of a draw on the CPU tier', async () => {
    const source = `"use typeshade";
interface V { pos: builtin<"position">; ${FIELD}: location<0, vec4> }
@vertex export function vs(i: builtin<"vertex_index">): V {
  const pos = vec4(f32(i32(i) % 2) * 4. - 1., f32(i32(i) / 2) * 4. - 1., 0., 1.);
  return { pos, ${FIELD}: vec4(1., 0., 1., 1.) };
}
@fragment export function fs(v: V): vec4 { return v.${FIELD}; }
`;
    const pack = packModule(bothTake(source).result.module);
    Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
    const rt = cpuRuntime();
    const pipeline = await rt.load(pack).render({ targets: [{ format: 'rgba8unorm' }] });
    const target = rt.texture({ size: [1, 1], format: 'rgba8unorm' });
    const f = rt.frame();
    f.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) => p.draw(pipeline, {}, { count: 3 }));
    await f.submit();
    expect([...(await target.read())]).toEqual([255, 0, 255, 255]);
    rt.destroy();
  });

  it('is zero in the debugger where the host leaves it out, and keeps what the host gives', () => {
    const { module } = bothTake(ENTRY).result;
    const structs = new Map(module.structs.map((s) => [s.name, s]));
    const type = { kind: 'struct', name: 'S' } as const;
    expect(text(zeroValueOf(type, structs))).toBe('{"__proto__":0,"b":0}');
    expect(shapeError({ b: 1 }, type, structs)).toBeUndefined();
    expect(text(coerceValue({ b: 1 }, type, structs))).toBe('{"__proto__":0,"b":1}');
    expect(text(coerceValue(scale as CpuValue, type, structs))).toBe(text(scale));
  });
});
