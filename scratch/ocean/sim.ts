import { array, createDevice, type Device } from 'typeshade/runtime';
import sim from './src/sim.shade.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { CASCADE_COUNT, FOAM_N, N, paramsFor, type OceanSettings } from './settings.ts';

export * from './settings.ts';

export async function createSim(device: Device) {
  const program = device.load(sim);
  const [init, evolve, rows, cols, resolve, foam] = await Promise.all([
    program.compute('initSpectrum'),
    program.compute('evolve'),
    program.compute('fftRows'),
    program.compute('fftColumns'),
    program.compute('resolve'),
    program.compute('foam'),
  ]);
  const h0 = array(CASCADE_COUNT * N * N * 4, 'f32');
  const spec = array(CASCADE_COUNT * 4 * N * N * 2, 'f32');
  const layers = (format: string) =>
    device.texture({ size: [N, N, CASCADE_COUNT], format, storage: true });
  const disp = layers('rgba16float');
  // The displacement of the step before, for the motion of the water (REPORT.md section 31).
  const dispPrev = layers('rgba16float');
  let steps = 0;
  const keepPrevious = async () => {
    if (device.tier !== 'webgpu') return;
    const native = (device as any).native;
    const encoder = native.createCommandEncoder();
    encoder.copyTextureToTexture({ texture: (disp as any).texture }, { texture: (dispPrev as any).texture }, [N, N, CASCADE_COUNT]);
    native.queue.submit([encoder.finish()]);
  };
  const slope = layers('rgba16float');
  const foams = [0, 1].map(() => device.texture({ size: [FOAM_N, FOAM_N], format: 'rgba16float', storage: true }));
  const wrap = device.sampler({ filter: 'linear', address: 'repeat' });
  const foamGroups = [FOAM_N / 8, FOAM_N / 8, 1];
  let flip = 0;
  const stepPacer = new Pacer(1, 1, { ...pacerOptions((k, d) => Number(new URLSearchParams(location.search).get(k) ?? d)), maxSeconds: 1e9 });
  return {
    h0,
    spec,
    disp,
    dispPrev,
    slope,
    /** Steps taken so far: the texture dispPrev is the sea of the step before once this is 2 or more. */
    get steps() {
      return steps;
    },
    get foamTexture() {
      return foams[flip]!;
    },
    bake(s: OceanSettings) {
      const f = device.frame();
      f.dispatch(init, { P: paramsFor(s, 0, 0), h0 } as never, [N / 8, N / 8, CASCADE_COUNT]);
      return f.submit();
    },
    async passes(s: OceanSettings) {
      const P = paramsFor(s, 1, 0.25) as never;
      const g = [N / 8, N / 8, CASCADE_COUNT];
      const one = (f: (fr: ReturnType<Device['frame']>) => void) => () => {
        const fr = device.frame();
        f(fr);
        return fr.submit();
      };
      return {
        evolve: one((fr) => fr.dispatch(evolve, { P, h0, spec }, g)),
        fftRows: one((fr) => fr.dispatch(rows, { spec }, [N, 4, CASCADE_COUNT])),
        fftColumns: one((fr) => fr.dispatch(cols, { spec }, [N, 4, CASCADE_COUNT])),
        resolve: one((fr) => fr.dispatch(resolve, { P, spec, disp, slope }, g)),
        foam: one((fr) => fr.dispatch(foam, { P, dispIn: disp, slopeIn: slope, wrap, foamPrev: foams[flip]!, foamNext: foams[1 - flip]! } as never, foamGroups)),
      };
    },
    async step(s: OceanSettings, time: number, dt: number) {
      const P = paramsFor(s, time, dt) as never;
      await keepPrevious();
      steps++;
      const parts: ((f: ReturnType<Device['frame']>) => void)[] = [
        (f) => f.dispatch(evolve, { P, h0, spec }, [N / 8, N / 8, CASCADE_COUNT]),
        (f) => f.dispatch(rows, { spec }, [N, 4, CASCADE_COUNT]),
        (f) => f.dispatch(cols, { spec }, [N, 4, CASCADE_COUNT]),
        (f) => f.dispatch(resolve, { P, spec, disp, slope }, [N / 8, N / 8, CASCADE_COUNT]),
        (f) => f.dispatch(foam, { P, dispIn: disp, slopeIn: slope, wrap, foamPrev: foams[flip]!, foamNext: foams[1 - flip]! } as never, foamGroups),
      ];
      for (const part of parts) {
        const f = device.frame();
        part(f);
        await stepPacer.submitTimed(f);
      }
      flip = 1 - flip;
    },
    stepStats: () => stepPacer.stats(),
  };
}

export { createDevice };
