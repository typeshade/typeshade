import { array, createDevice, type Device } from 'typeshade/runtime';
import sim from './src/sim.shade.ts';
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
  const slope = layers('rgba16float');
  const foams = [0, 1].map(() => device.texture({ size: [FOAM_N, FOAM_N], format: 'rgba16float', storage: true }));
  const wrap = device.sampler({ filter: 'linear', address: 'repeat' });
  const foamGroups = [FOAM_N / 8, FOAM_N / 8, 1];
  let flip = 0;
  return {
    h0,
    spec,
    disp,
    slope,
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
    step(s: OceanSettings, time: number, dt: number) {
      const P = paramsFor(s, time, dt) as never;
      const f = device.frame();
      f.dispatch(evolve, { P, h0, spec }, [N / 8, N / 8, CASCADE_COUNT]);
      f.dispatch(rows, { spec }, [N, 4, CASCADE_COUNT]);
      f.dispatch(cols, { spec }, [N, 4, CASCADE_COUNT]);
      f.dispatch(resolve, { P, spec, disp, slope }, [N / 8, N / 8, CASCADE_COUNT]);
      f.dispatch(
        foam,
        { P, dispIn: disp, slopeIn: slope, wrap, foamPrev: foams[flip]!, foamNext: foams[1 - flip]! } as never,
        foamGroups,
      );
      flip = 1 - flip;
      return f.submit();
    },
  };
}

export { createDevice };
