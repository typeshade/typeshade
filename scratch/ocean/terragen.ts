import { array, type Device } from 'typeshade/runtime';
import gen from './src/terragen.shade.ts';
import { TERRAIN, TERRAIN_N, type TerrainSettings } from './settings.ts';

export interface TerrainPace {
  submit?: (frame: { submit(): Promise<unknown> }) => Promise<unknown>;
  batch?: number;
}

export async function createTerrain(device: Device) {
  const program = device.load(gen);
  const names = ['baseTerrain', 'flux', 'flow', 'erode', 'advect', 'thermalFlux', 'thermalApply', 'shoreSeed', 'shoreJump', 'coast', 'bake'] as const;
  const k = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await program.compute(n)] as const))) as Record<(typeof names)[number], Awaited<ReturnType<typeof program.compute>>>;
  const cells = TERRAIN_N * TERRAIN_N;
  const bed = array(cells, 'f32');
  const water = array(cells, 'f32');
  const sedA = array(cells, 'f32');
  const sedB = array(cells, 'f32');
  const pipes = array(cells * 4, 'f32');
  const vel = array(cells * 4, 'f32');
  const slide = array(cells * 4, 'f32');
  const mat = array(cells * 4, 'f32');
  const jfaA = array(cells * 2, 'f32');
  const jfaB = array(cells * 2, 'f32');
  const texture = device.texture({ size: [TERRAIN_N, TERRAIN_N], format: 'rgba16float', storage: true });
  const groups = [TERRAIN_N / 8, TERRAIN_N / 8, 1];
  const timings: Record<string, number> = {};

  async function timed(name: string, f: () => Promise<unknown>) {
    const t0 = performance.now();
    await f();
    timings[name] = (timings[name] ?? 0) + performance.now() - t0;
  }

  async function shore(s: TerrainSettings, submit: NonNullable<TerrainPace['submit']>) {
    const fr = device.frame();
    fr.dispatch(k.shoreSeed, { bed, jfaIn: jfaA } as never, groups);
    let from = jfaA, to = jfaB;
    const steps: number[] = [];
    for (let j = TERRAIN_N / 2; j >= 1; j /= 2) steps.push(j);
    steps.push(1);
    for (const jump of steps) {
      fr.dispatch(k.shoreJump, { G: { ...s, jump, tick: 0 }, jfaIn: from, jfaOut: to } as never, groups);
      [from, to] = [to, from];
    }
    await submit(fr);
    return from;
  }

  return {
    texture,
    timings,
    bed,
    async generate(s: TerrainSettings = TERRAIN, log: (m: string) => void = () => {}, pace: TerrainPace = {}) {
      const submit = pace.submit ?? ((fr: { submit(): Promise<unknown> }) => fr.submit());
      const G = { ...s, jump: 1, tick: 0 };
      await timed('base', () => {
        const fr = device.frame();
        fr.dispatch(k.baseTerrain, { G, bed, water, sed: sedA, sedNext: sedB, pipes, vel, slide, mat } as never, groups);
        return submit(fr);
      });
      let sed = sedA, sedNext = sedB;
      const batch = pace.batch ?? 10;
      for (let done = 0; done < s.iterations; done += batch) {
        await timed('erosion', () => {
          const fr = device.frame();
          for (let i = 0; i < batch; i++) {
            const G = { ...s, jump: 1, tick: done + i };
            fr.dispatch(k.flux, { G, bed, water, pipes } as never, groups);
            fr.dispatch(k.flow, { G, bed, water, pipes, vel } as never, groups);
            fr.dispatch(k.erode, { G, bed, water, sed, vel, mat } as never, groups);
            fr.dispatch(k.advect, { G, sed, sedNext, vel } as never, groups);
            [sed, sedNext] = [sedNext, sed];
            fr.dispatch(k.thermalFlux, { G, bed, slide } as never, groups);
            fr.dispatch(k.thermalApply, { bed, slide, mat } as never, groups);
          }
          return submit(fr);
        });
        if (done % 100 === 0) log(`erosion ${done}/${s.iterations}`);
      }
      let seeds = jfaA;
      await timed('shore', async () => {
        seeds = await shore(s, submit);
      });
      await timed('coast', () => {
        const fr = device.frame();
        fr.dispatch(k.coast, { G, bed, mat, jfaIn: seeds } as never, groups);
        for (let i = 0; i < s.settleIterations; i++) {
          fr.dispatch(k.thermalFlux, { G: { ...G, talus: s.sandTalus }, bed, slide } as never, groups);
          fr.dispatch(k.thermalApply, { bed, slide, mat } as never, groups);
        }
        return submit(fr);
      });
      await timed('bake', async () => {
        seeds = await shore(s, submit);
        const fr = device.frame();
        fr.dispatch(k.bake, { G, bed, mat, jfaIn: seeds, terrainOut: texture } as never, groups);
        await submit(fr);
      });
    },
  };
}
