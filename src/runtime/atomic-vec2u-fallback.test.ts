// Verifies: Rule 11.8, Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterEach, describe, expect, it, vi } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { bothTake } from '../testing/both-halves.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { createDevice } from './device.js';
import type { ComputePipelineImpl } from './program.js';
import { fakeDevice } from './testing/fake-device.js';

afterEach(() => vi.unstubAllGlobals());

const FEATURE = 'atomic-vec2u-min-max';
const BUFFER = 'declare const vis: storage<array<atomic<vec2u>>, "read_write">;\n';
const program = (body: string, declarations = BUFFER, stage = '@compute([64])'): string =>
  `"use typeshade";\n${declarations}${stage}\nexport function main(g: builtin<"global_invocation_id">): void {\n${body}\n}\n`;
const STORE = '  atomicStoreMax(vis[g.x % 64], vec2u(g.x, g.x * 7));';
const manifest = (source: string): Pack => packModule(compile(source).module);

function adapterWith(features: readonly string[], limits: Record<string, number> = {}) {
  const made: ReturnType<typeof fakeDevice>[] = [];
  vi.stubGlobal('navigator', {
    gpu: {
      requestAdapter: async () => ({
        features: new Set(features),
        limits,
        requestDevice: async (d: { requiredFeatures?: string[] } = {}) => {
          const fake = fakeDevice(d.requiredFeatures ?? [], limits);
          Object.assign(fake.device, { lost: new Promise(() => undefined) });
          made.push(fake);
          return fake.device;
        },
      }),
    },
  });
  return made;
}

async function run(features: readonly string[], source: string) {
  const made = adapterWith(features);
  const pack = manifest(source);
  const device = await createDevice({ prefer: ['webgpu'], programs: [pack] });
  const pipeline = await device.load(pack).compute();
  const frame = device.frame();
  frame.dispatch(pipeline, { vis: device.array(new Array<number>(128).fill(0)) }, 1);
  await frame.submit();
  const fake = made[0]!;
  await device.dispose();
  return fake;
}

describe('a device without atomic-vec2u-min-max runs the fallback form (change 0194)', () => {
  it('loads the module with no directive, and records the entry and then the resolve pass', async () => {
    const fake = await run([], program(STORE));
    expect(fake.modules).toHaveLength(1);
    expect(fake.modules[0]).not.toContain('enable');
    expect(fake.modules[0]).toContain('array<vec2<u32>>');
    expect(fake.modules[0]).toContain('fn main__resolve');
    expect(fake.commands.filter((c) => c.startsWith('dispatch'))).toEqual([
      'dispatch 1 1 1',
      'dispatch 256 1 1',
    ]);
  });

  it('keeps the native form where the device has the feature, with one dispatch', async () => {
    const fake = await run([FEATURE], program(STORE));
    expect(fake.modules[0]).toContain('enable atomic_vec2u_min_max;');
    expect(fake.modules[0]).not.toContain('main__resolve');
    expect(fake.commands.filter((c) => c.startsWith('dispatch'))).toEqual(['dispatch 1 1 1']);
  });

  it('runs a loop with a known bound', async () => {
    const fake = await run(
      [],
      program('  for (let k = 0; k < 4; k++) atomicStoreMin(vis[g.x % 64], vec2u(g.x, u32(k)));'),
    );
    expect(fake.commands.filter((c) => c.startsWith('dispatch'))).toHaveLength(2);
  });
});

describe('the cases of the fallback that are not supported yet name their issue', () => {
  it('refuses an unbounded loop with its issue, and names no feature', async () => {
    adapterWith([]);
    const source = program(
      '  let i = 0;\n  while (i < g.x) { atomicStoreMax(vis[0], vec2u(i, 1)); i += 1; }',
    );
    const pack = manifest(source);
    const device = await createDevice({ prefer: ['webgpu'], programs: [pack] });
    let said = '';
    try {
      device.load(pack);
    } catch (e) {
      said = (e as Error).message;
    }
    expect(said).toContain('unbounded loop');
    expect(said).toContain('#2339');
    expect(said).not.toContain(FEATURE);
    await device.dispose();
  });

  it('refuses a fragment entry with its issue, and names no feature', async () => {
    adapterWith([]);
    const source = `"use typeshade";\n${BUFFER}@fragment\nexport function shade(p: builtin<"position">): vec4f {\n  atomicStoreMax(vis[0], vec2u(1, 2));\n  return vec4f(1);\n}\n`;
    bothTake(source, { allowedWarnings: ['Backend emit failed'] });
    const result = compile(source, { atomicFallback: true });
    const refusal = result.diagnostics.find((d) => d.category === 'error')!;
    expect(refusal.code).toBe('TS8099');
    expect(refusal.message).toContain('fragment');
    expect(refusal.message).toContain('#2338');
    expect(refusal.message).not.toContain(FEATURE);
    const device = await createDevice({ prefer: ['webgpu'], programs: [manifest(source)] });
    expect(() => device.load(manifest(source))).toThrow('#2338');
    await device.dispose();
  });

  it('refuses a log past the buffer limit as not supported yet, with its issue', async () => {
    adapterWith([], { maxStorageBufferBindingSize: 1024 });
    const pack = manifest(program(STORE));
    const device = await createDevice({ prefer: ['webgpu'], programs: [pack] });
    const pipeline = await device.load(pack).compute();
    const frame = device.frame();
    expect(() =>
      frame.dispatch(pipeline, { vis: device.array(new Array<number>(128).fill(0)) }, 1),
    ).toThrow(/not supported yet \(issue #2346\)/);
    await device.dispose();
  });

  it('refuses an indirect dispatch of the call layer with its issue', async () => {
    adapterWith([]);
    const pack = manifest(program(STORE));
    const device = await createDevice({ prefer: ['webgpu'], programs: [pack] });
    const pipeline = (await device.load(pack).compute()) as unknown as ComputePipelineImpl;
    expect(() => pipeline.record({} as never, {}, { buffer: {} as never, offset: 0 })).toThrow(
      'indirect dispatch',
    );
    expect(() => pipeline.record({} as never, {}, { buffer: {} as never, offset: 0 })).toThrow(
      '#2345',
    );
    await device.dispose();
  });
});
