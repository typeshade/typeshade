import { array, type Device } from 'typeshade/runtime';
import skyModule from '../src/sky.shade.ts';
import sceneModule from '../src/scene.shade.ts';
import waterModule from '../src/water.shade.ts';
import shoreModule from '../src/shore.shade.ts';
import simModule from '../src/sim.shade.ts';
import { atmosphereFor, cascadesFor, opticsFor, shoalTables } from '../physics.ts';
import { invert, lookAt, mul, perspective, type Vec3 } from '../mat.ts';
import {
  CASCADE_COUNT,
  FOAM_N,
  MATERIALS,
  N,
  TERRAIN,
  TERRAIN_N,
  paramsFor,
  shoreFor,
  type OceanSettings,
} from '../settings.ts';

export interface CameraState {
  azimuth: number;
  elevation: number;
  radius: number;
  height: number;
  tx: number;
  tz: number;
  fov: number;
}
export interface SunState {
  sunElevation: number;
  sunAzimuth: number;
  exposure: number;
  chlorophyll: number;
}

const GRID: [number, number] = [320, 180];
const TERRAIN_GRID: [number, number] = [384, 384];
const FAR = 12000;
const SKY: [number, number] = [256, 128];
const SKY_TILE = 64;
const HDR = 'rgba16float';

export interface Ocean {
  resize(width: number, height: number): void;
  bake(s: OceanSettings): Promise<void>;
  setLight(sun: SunState): Promise<void>;
  warm(
    s: OceanSettings,
    sun: SunState,
    seconds: number,
    dt: number,
    progress: (done: number, total: number) => void,
  ): Promise<number>;
  frame(
    cam: CameraState,
    sun: SunState,
    s: OceanSettings,
    time: number,
    dt: number,
    shore: boolean,
  ): { submit(): Promise<unknown> };
}

export async function createOcean(
  device: Device,
  context: unknown,
  format: string,
  width: number,
  height: number,
  terrainHalf: Uint16Array,
): Promise<Ocean> {
  let W = width;
  let H = height;
  const sceneP = device.load(sceneModule);
  const waterP = device.load(waterModule);
  const shoreP = device.load(shoreModule);
  const skyP = device.load(skyModule);
  const simP = device.load(simModule);

  const sceneTargets = [HDR, 'r32float'];
  const [
    skyBake,
    sunProbe,
    init,
    evolve,
    rows,
    cols,
    resolve,
    foam,
    wetStep,
    wetInit,
    surfStep,
    skyDraw,
    terrainDraw,
    blit,
    water,
  ] = await Promise.all([
    skyP.compute('skyBake'),
    skyP.compute('sunProbe'),
    simP.compute('initSpectrum'),
    simP.compute('evolve'),
    simP.compute('fftRows'),
    simP.compute('fftColumns'),
    simP.compute('resolve'),
    simP.compute('foam'),
    shoreP.compute('wetStep'),
    shoreP.compute('wetInit'),
    waterP.compute('surfStep'),
    sceneP.render({
      vertex: 'skyVs',
      fragment: 'skyFs',
      targets: sceneTargets,
      depth: { format: 'depth24plus', compare: 'always', write: false },
    }),
    sceneP.render({
      vertex: 'terrainVs',
      fragment: 'terrainFs',
      targets: sceneTargets,
      depth: { format: 'depth24plus', compare: 'less' },
    }),
    waterP.render({
      vertex: 'screenVs',
      fragment: 'blitFs',
      targets: [format],
      depth: { format: 'depth24plus', compare: 'always', write: false },
    }),
    waterP.render({
      vertex: 'vs',
      fragment: 'fs',
      targets: [format],
      depth: { format: 'depth24plus', compare: 'less' },
    }),
  ]);

  const terrainTex = device.texture({
    size: [TERRAIN_N, TERRAIN_N],
    format: 'rgba16float',
    storage: true,
  });
  (device.native as GPUDevice).queue.writeTexture(
    { texture: (terrainTex as unknown as { texture: GPUTexture }).texture },
    terrainHalf as BufferSource,
    { bytesPerRow: TERRAIN_N * 8 },
    [TERRAIN_N, TERRAIN_N],
  );

  const h0 = array(CASCADE_COUNT * N * N * 4, 'f32');
  const spec = array(CASCADE_COUNT * 4 * N * N * 2, 'f32');
  const layers = () =>
    device.texture({ size: [N, N, CASCADE_COUNT], format: 'rgba16float', storage: true });
  const disp = layers();
  const slope = layers();
  const foams = [0, 1].map(() =>
    device.texture({ size: [FOAM_N, FOAM_N], format: 'rgba16float', storage: true }),
  );
  const wrap = device.sampler({ filter: 'linear', address: 'repeat' });
  let flip = 0;

  const skyTex = device.texture({ size: SKY, format: 'rgba16float', storage: true });
  const skySmp = device.sampler({ filter: 'linear', address: 'repeat' });
  const smp = device.sampler({ filter: 'linear', address: 'repeat' });
  const clampSmp = device.sampler({ filter: 'linear', address: 'clamp' });
  const sunOut = array(4, 'f32');
  const wets = [0, 1].map(() =>
    device.texture({ size: [TERRAIN_N, TERRAIN_N], format: 'rgba16float', storage: true }),
  );
  const surfs = [0, 1].map(() =>
    device.texture({ size: [TERRAIN_N, TERRAIN_N], format: 'rgba16float', storage: true }),
  );
  let wetFlip = 0;
  let surfFlip = 0;
  const sceneColor = device.texture({ size: [W, H], format: HDR });
  const sceneDepth = device.texture({ size: [W, H], format: 'r32float' });
  const sceneDepthBuffer = device.texture({ size: [W, H], format: 'depth24plus' });
  const depth = device.texture({ size: [W, H], format: 'depth24plus' });
  const M = { ...MATERIALS, cell: TERRAIN.cell };
  const tileGroups = [TERRAIN_N / 8, TERRAIN_N / 8, 1];

  const memo = <A, T>(make: (arg: A) => T) => {
    let key = '';
    let value: T | undefined;
    return (arg: A): T => {
      const next = JSON.stringify(arg);
      if (next !== key) {
        key = next;
        value = make(arg);
      }
      return value!;
    };
  };
  const shoreOf = memo(shoreFor);
  const cascadesOf = memo(cascadesFor);
  const opticsOf = memo(([chlorophyll, ocean]: [number, OceanSettings]) =>
    opticsFor(chlorophyll, ocean),
  );
  const tablesOf = memo((ocean: OceanSettings) => {
    const { shoal, breaking, shoalDepth, hs } = shoalTables(ocean);
    return { shoal, breaking, shoalDepth, hs };
  });
  const sunOf = (st: SunState): Vec3 => [
    Math.cos(st.sunElevation) * Math.sin(st.sunAzimuth),
    Math.sin(st.sunElevation),
    Math.cos(st.sunElevation) * Math.cos(st.sunAzimuth),
  ];

  let light = { key: '', sun: [0, 0, 0], sky: [0, 0, 0] };

  async function setLight(st: SunState) {
    const key = `${st.sunElevation},${st.sunAzimuth}`;
    if (light.key === key) return;
    const A = atmosphereFor(sunOf(st));
    for (let y = 0; y < SKY[1]; y += SKY_TILE) {
      for (let x = 0; x < SKY[0]; x += SKY_TILE) {
        const f = device.frame();
        f.dispatch(skyBake, { A: { ...A, tile: [x, y] }, skyOut: skyTex } as never, [
          SKY_TILE / 8,
          SKY_TILE / 8,
          1,
        ]);
        await f.submit();
      }
    }
    const probe = device.frame();
    probe.dispatch(sunProbe, { A, sunOut } as never, [1, 1, 1]);
    await probe.submit();
    const t = await sunOut.read();
    const px = await skyTex.readFloats();
    const sky = [0, 0, 0];
    for (let y = 0; y < SKY[1]; y++) {
      const v = y / (SKY[1] - 1);
      const el = 0.5 * Math.PI * v * v;
      const weight =
        Math.sin(el) *
        Math.cos(el) *
        ((Math.PI * v) / (SKY[1] - 1)) *
        ((2 * Math.PI) / SKY[0]) *
        (y === 0 || y === SKY[1] - 1 ? 0.5 : 1);
      for (let x = 0; x < SKY[0]; x++)
        for (let c = 0; c < 3; c++) sky[c]! += px[(y * SKY[0] + x) * 4 + c]! * weight;
    }
    light = { key, sun: A.solar.map((e, c) => e * t[c]!), sky };
  }

  function view(cam: CameraState, st: SunState, ocean: OceanSettings, time: number, dt: number) {
    const eye: Vec3 = [
      cam.tx + Math.sin(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
      cam.height + Math.sin(cam.elevation) * cam.radius,
      cam.tz + Math.cos(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
    ];
    const target: Vec3 = [cam.tx, cam.height * 0.4, cam.tz];
    const proj = perspective(cam.fov, W / H, 0.5, FAR);
    const vp = mul(proj, lookAt(eye, target));
    const fwd = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const pitch = Math.asin(fwd[1]! / Math.hypot(...fwd));
    const horizonY = Math.tan(-pitch) / Math.tan(cam.fov / 2);
    return {
      viewProj: vp,
      invViewProj: invert(vp),
      camera: eye,
      time,
      sunDir: sunOf(st),
      horizon: Math.min(1, horizonY + 0.02),
      sunIrradiance: light.sun,
      exposure: st.exposure,
      skyIrradiance: light.sky,
      debug: Number(new URLSearchParams(location.search).get('debug') ?? 0),
      grid: GRID,
      screen: [W, H],
      terrainGrid: [TERRAIN_N, TERRAIN_N],
      terrainMesh: TERRAIN_GRID,
      terrainSize: TERRAIN_N * TERRAIN.cell,
      dt,
      ...shoreOf(ocean),
      waterOff: 0,
      fadeOff: 0,
      windAngle: ocean.windAngle,
      cascades: cascadesOf(ocean),
      ...tablesOf(ocean),
      tile: [0, 0],
    };
  }

  const still: CameraState = {
    azimuth: 0,
    elevation: 0.3,
    radius: 10,
    height: 1,
    tx: 0,
    tz: 0,
    fov: 0.9,
  };

  function simInto(f: ReturnType<Device['frame']>, s: OceanSettings, time: number, dt: number) {
    const P = paramsFor(s, time, dt) as never;
    f.dispatch(evolve, { P, h0, spec }, [N / 8, N / 8, CASCADE_COUNT]);
    f.dispatch(rows, { spec }, [N, 4, CASCADE_COUNT]);
    f.dispatch(cols, { spec }, [N, 4, CASCADE_COUNT]);
    f.dispatch(resolve, { P, spec, disp, slope }, [N / 8, N / 8, CASCADE_COUNT]);
    f.dispatch(
      foam,
      {
        P,
        dispIn: disp,
        slopeIn: slope,
        wrap,
        foamPrev: foams[flip]!,
        foamNext: foams[1 - flip]!,
      } as never,
      [FOAM_N / 8, FOAM_N / 8, 1],
    );
    flip = 1 - flip;
  }

  function shoreInto(f: ReturnType<Device['frame']>, V: unknown) {
    f.dispatch(
      surfStep,
      {
        V,
        terrainTex,
        smp,
        disp,
        slope,
        surfPrev: surfs[surfFlip]!,
        surfNext: surfs[1 - surfFlip]!,
      } as never,
      tileGroups,
    );
    surfFlip = 1 - surfFlip;
    f.dispatch(
      wetStep,
      { V, terrainTex, wetPrev: wets[wetFlip]!, wetNext: wets[1 - wetFlip]! } as never,
      tileGroups,
    );
    wetFlip = 1 - wetFlip;
  }

  return {
    resize(width: number, height: number) {
      W = width;
      H = height;
      for (const t of [sceneColor, sceneDepth, sceneDepthBuffer, depth]) t.resize(W, H);
    },
    async bake(s: OceanSettings) {
      const f = device.frame();
      f.dispatch(init, { P: paramsFor(s, 0, 0), h0 } as never, [N / 8, N / 8, CASCADE_COUNT]);
      await f.submit();
    },
    setLight,
    async warm(s, st, seconds, dt, progress) {
      await setLight(st);
      const V0 = view(still, st, s, 0, dt);
      const init0 = device.frame();
      init0.dispatch(wetInit, { V: V0, wetNext: wets[wetFlip]! } as never, tileGroups);
      await init0.submit();
      const steps = Math.max(1, Math.round(seconds / dt));
      let time = 0;
      for (let i = 0; i < steps; i++) {
        time += dt;
        const f = device.frame();
        simInto(f, s, time, dt);
        shoreInto(f, view(still, st, s, time, dt));
        await f.submit();
        progress(i + 1, steps);
      }
      return time;
    },
    frame(cam, st, s, time, dt, shore) {
      const V = view(cam, st, s, time, dt);
      const A = atmosphereFor(sunOf(st));
      const O = opticsOf([st.chlorophyll, s]);
      const shared = { V, A, O, skyTex, skySmp, terrainTex, clampSmp, smp };
      const f = device.frame();
      simInto(f, s, time, dt);
      if (shore) shoreInto(f, V);
      f.pass(
        {
          color: [
            { target: sceneColor, clear: [0, 0, 0, 1] },
            { target: sceneDepth, clear: [1, 0, 0, 0] },
          ],
          depth: { target: sceneDepthBuffer, clear: 1 },
        },
        (p) => {
          p.draw(skyDraw, { V, A, skyTex, skySmp } as never, { count: 3 });
          p.draw(terrainDraw, { ...shared, M, wetTex: wets[wetFlip]!, slope } as never, {
            count: TERRAIN_GRID[0] * TERRAIN_GRID[1] * 6,
          });
        },
      );
      f.pass(
        {
          color: [{ target: context as never, clear: [0, 0, 0, 1] }],
          depth: { target: depth, clear: 1 },
        },
        (p) => {
          p.draw(blit, { V, O, sceneColor } as never, { count: 3 });
          p.draw(
            water,
            {
              ...shared,
              disp,
              slope,
              foam: foams[flip]!,
              M,
              wetTex: wets[wetFlip]!,
              surfHist: surfs[surfFlip]!,
              sceneColor,
              sceneDepth,
            } as never,
            { count: GRID[0] * GRID[1] * 6 },
          );
        },
      );
      return f;
    },
  };
}
