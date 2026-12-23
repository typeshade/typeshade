import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hostFace } from '../compiler/ts/host-face.js';
import { packModule } from '../compiler/ts/pack.js';
import { compileModule } from '../core/oracle.js';
import { configure } from '../core/resident.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import type { RhiBuffer } from '../rhi/rhi.js';
import { bothTake } from '../testing/both-halves.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { cpuRuntime } from './cpu.js';
import type { RuntimeImpl } from './runtime.js';

type Constants = Readonly<Record<string, number | boolean>>;

const RUNTIME = resolve(import.meta.dirname, 'host/runtime.ts');
const SCRATCH = resolve(import.meta.dirname, '../../.bun-test');
mkdirSync(SCRATCH, { recursive: true });
const dir = mkdtempSync(join(SCRATCH, 'cpu-specialization-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => configure({}));

const program = (body: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
${body}
`;

async function throughProgram(
  source: string,
  length: number,
  constants: Constants | undefined,
  workgroups = 1,
): Promise<number[]> {
  const pack = packModule(bothTake(source).result.module);
  Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  const rt = cpuRuntime() as unknown as RuntimeImpl;
  try {
    const pipeline = await rt.load(pack).compute('main', constants && { constants });
    const size = 4 * length;
    const out = rt.rhi.createBuffer({ size, usage: ['storage', 'copy-src'] });
    const f = rt.frame();
    f.dispatch(pipeline, { out }, workgroups);
    await f.submit();
    const read = rt.rhi.createBuffer({ size, usage: ['map-read', 'copy-dst'] });
    const encoder = rt.rhi.createCommandEncoder();
    encoder.copyBufferToBuffer(out as RhiBuffer, 0, read, 0, size);
    await rt.rhi.submit([encoder]);
    return [...new Float32Array(await rt.rhi.readBuffer(read))];
  } finally {
    rt.destroy();
  }
}

type Main = (
  bindings: { out: Float32Array },
  workgroups: readonly number[],
  options?: { constants: Constants },
) => Promise<void>;

let modules = 0;
async function throughHostModule(
  source: string,
  length: number,
  constants: Constants | undefined,
  workgroups = 1,
): Promise<number[]> {
  configure({ prefer: ['cpu'] });
  const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  const file = join(dir, `m${modules++}.ts`);
  writeFileSync(file, face.code!);
  const { main } = (await import(file)) as { main: Main };
  const out = new Float32Array(length);
  await main({ out }, [workgroups], ...(constants === undefined ? [] : [{ constants }]));
  return [...out];
}

function throughOracle(
  source: string,
  length: number,
  constants: Constants | undefined,
  workgroups = 1,
): number[] {
  const engine = compileModule(bothTake(source).result.module, {
    precision: 'f32',
    ...(constants === undefined ? {} : { overrides: constants }),
  });
  const out = new Array<number>(length).fill(0);
  engine.setBinding('out', out);
  engine.dispatch('main', workgroups);
  return out;
}

const SHAPE = program(`const n: override<u32> = 2;
const m: override<u32> = 1;
@compute([n, 1, m]) export function main(i: builtin<"local_invocation_index">, id: builtin<"global_invocation_id">): void {
  out[id.x + n * id.z] = f32(n) * 10. + f32(i);
}`);
const LENGTH = program(`const n: override<u32> = 4;
let w: workgroup<array<f32, n>>;
@compute([1]) export function main(): void {
  for (let i: u32 = 0; i < 4097; i++) { if (i < n) { w[i] = f32(i) + 1.; } }
  let sum = 0.;
  for (let i: u32 = 0; i < 4097; i++) { if (i < n) { sum += w[i]; } }
  out[0] = f32(n); out[1] = sum;
}`);
const BOOL = program(`const b: override<boolean> = false;
@compute([1]) export function main(): void {
  out[0] = select(0., 10., b == true); out[1] = select(0., 5., b);
}`);
const STRUCTS = program(`interface S { a: f32; v: vec2 }
const n: override<u32> = 2;
const kept: override<u32> = 3;
let w: workgroup<array<S, n>>;
let k: workgroup<array<f32, kept>>;
@compute([1]) export function main(id: builtin<"workgroup_id">): void {
  w[n - 1].a += 1.; w[n - 1].v.y += 2.; k[kept - 1] += 1.;
  out[id.x] = w[n - 1].a + w[n - 1].v.y + f32(n * 10) + f32(kept * 100) + k[2] * 1000.;
}`);

const RUNS: readonly [string, string, number, number, Constants | undefined, readonly number[]][] =
  [
    ['the default shape', SHAPE, 4, 1, undefined, [20, 21, 0, 0]],
    ['a wider shape', SHAPE, 4, 1, { n: 4 }, [40, 41, 42, 43]],
    ['a narrower shape', SHAPE, 4, 1, { n: 1 }, [10, 0, 0, 0]],
    ['two axes', SHAPE, 6, 1, { n: 3, m: 2 }, [30, 31, 32, 33, 34, 35]],
    ['the default length', LENGTH, 2, 1, undefined, [4, 10]],
    ['a longer array', LENGTH, 2, 1, { n: 6 }, [6, 21]],
    ['a shorter array', LENGTH, 2, 1, { n: 1 }, [1, 1]],
    ['the default of a boolean', BOOL, 2, 1, undefined, [0, 0]],
    ['true', BOOL, 2, 1, { b: true }, [10, 5]],
    ['1 for a boolean', BOOL, 2, 1, { b: 1 }, [10, 5]],
    ['false', BOOL, 2, 1, { b: false }, [0, 0]],
    ['an array of structs in two workgroups', STRUCTS, 2, 2, { n: 5 }, [1353, 1353]],
  ];

describe('constants of program.compute() on the CPU tier (issue #2824)', () => {
  it.each(RUNS)('takes %s', async (_, source, length, workgroups, constants, want) => {
    expect(await throughProgram(source, length, constants, workgroups)).toEqual([...want]);
    expect(await throughHostModule(source, length, constants, workgroups)).toEqual([...want]);
    if (typeof constants?.['b'] !== 'number')
      expect(throughOracle(source, length, constants, workgroups)).toEqual([...want]);
  });

  it('gives each pipeline of a program its own values', async () => {
    const pack = packModule(bothTake(LENGTH).result.module);
    const cpu = cpuProgramOf(LENGTH);
    Object.defineProperty(pack, CPU_PROGRAM, { value: cpu });
    const zeros = JSON.stringify(cpu.workgroupZero);
    expect(await throughProgram(LENGTH, 2, { n: 6 })).toEqual([6, 21]);
    expect(await throughProgram(LENGTH, 2, undefined)).toEqual([4, 10]);
    expect(JSON.stringify(cpu.workgroupZero)).toBe(zeros);
  });

  it('refuses an array of no elements and one past the workgroup memory', async () => {
    const at = 'The compute pipeline of "main" (a.shade.ts:5) could not be created: ';
    await expect(throughProgram(LENGTH, 2, { n: 0 })).rejects.toThrow(
      `${at}main(): workgroup-array override "n" must be a positive integer; got 0.`,
    );
    await expect(throughProgram(LENGTH, 2, { n: 4097 })).rejects.toThrow(
      `${at}main(): workgroup storage needs 16400 bytes; this device allows 16384.`,
    );
    expect(await throughProgram(LENGTH, 2, { n: 4096 })).toEqual([4096, 8390656]);
  });

  it('gives a boolean to both stages of a draw', async () => {
    const source = `"use typeshade";
const wide: override<boolean> = false;
const red: override<boolean> = false;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  const size = select(0., 4., wide == true);
  return vec4(f32(i32(i) % 2) * size - 1., f32(i32(i) / 2) * size - 1., 0., 1.);
}
@fragment export function fs(): vec4 { return vec4(select(0., 1., red == true), 0., 1., 1.); }
`;
    const pack = packModule(bothTake(source).result.module);
    Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
    const drawn = async (constants: Constants): Promise<number[]> => {
      const rt = cpuRuntime();
      const pipeline = await rt
        .load(pack)
        .render({ targets: [{ format: 'rgba8unorm' }], constants });
      const target = rt.texture({ size: [1, 1], format: 'rgba8unorm' });
      const f = rt.frame();
      f.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) =>
        p.draw(pipeline, {}, { count: 3 }),
      );
      await f.submit();
      const pixel = [...(await target.read())];
      rt.destroy();
      return pixel;
    };
    expect(await drawn({ wide: false })).toEqual([0, 0, 0, 255]);
    expect(await drawn({ wide: true })).toEqual([0, 0, 255, 255]);
    expect(await drawn({ wide: true, red: true })).toEqual([255, 0, 255, 255]);
  });
});
