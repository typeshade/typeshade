import type { Runtime } from 'typeshade/runtime';
import sceneModule from './src/scene.shade.ts';
import waterModule from './src/water.shade.ts';
import shoreModule from './src/shore.shade.ts';
import { invert, lookAt, mul, perspective, type Vec3 } from './mat.ts';
import { MATERIALS, TERRAIN, TERRAIN_N, shoreFor, type OceanSettings } from './settings.ts';

export interface CameraState {
  azimuth: number;
  elevation: number;
  radius: number;
  height: number;
  tx?: number;
  tz?: number;
  fov?: number;
}
export interface SceneState {
  sunElevation: number;
  sunAzimuth: number;
  exposure: number;
  debug?: number;
  waterOff?: number;
}

const q = new URLSearchParams(location.search);
export const GRID: [number, number] = [Number(q.get('gx') ?? 320), Number(q.get('gy') ?? 180)];
const FAR = 12000;
const TERRAIN_GRID: [number, number] = [Number(q.get('tg') ?? 384), Number(q.get('tg') ?? 384)];

export async function createScene(rt: Runtime, context: unknown | null, width: number, height: number, format: string, terrainTex: unknown) {
  const scene = rt.load(sceneModule);
  const waterProgram = rt.load(waterModule);
  const shore = rt.load(shoreModule);
  const HDR = 'rgba16float';
  const sceneTargets = [HDR, 'r32float'];
  const [sky, terrain, blit, water, wetStep, wetInit] = await Promise.all([
    scene.render({ vertex: 'skyVs', fragment: 'skyFs', targets: sceneTargets, depth: { format: 'depth24plus', compare: 'always', write: false } }),
    scene.render({ vertex: 'terrainVs', fragment: 'terrainFs', targets: sceneTargets, depth: { format: 'depth24plus', compare: 'less' } }),
    waterProgram.render({ vertex: 'skyVsW', fragment: 'blitFs', targets: [format], depth: { format: 'depth24plus', compare: 'always', write: false } }),
    waterProgram.render({ vertex: 'vs', fragment: 'fs', targets: [format], depth: { format: 'depth24plus', compare: 'less' } }),
    shore.compute('wetStep'),
    shore.compute('wetInit'),
  ]);
  const sceneColor = rt.texture({ size: [width, height], format: HDR });
  const sceneDepth = rt.texture({ size: [width, height], format: 'r32float' });
  const sceneDepthBuffer = rt.texture({ size: [width, height], format: 'depth24plus' });
  const depth = rt.texture({ size: [width, height], format: 'depth24plus' });
  const colorTex = rt.texture({ size: [width, height], format });
  const smp = rt.sampler({ filter: 'linear', address: 'repeat' });
  const clampSmp = rt.sampler({ filter: 'linear', address: 'clamp' });
  const wets = [0, 1].map(() => rt.texture({ size: [TERRAIN_N, TERRAIN_N], format: 'rgba16float', storage: true }));
  let wetFlip = 0;
  const wetGroups = [TERRAIN_N / 8, TERRAIN_N / 8, 1];
  const M = { ...MATERIALS, cell: TERRAIN.cell };

  function view(cam: CameraState, st: SceneState, ocean: OceanSettings, time: number, dt: number) {
    const tx = cam.tx ?? 0, tz = cam.tz ?? 0;
    const eye: Vec3 = [
      tx + Math.sin(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
      cam.height + Math.sin(cam.elevation) * cam.radius,
      tz + Math.cos(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
    ];
    const target: Vec3 = [tx, cam.height * 0.4, tz];
    const fovY = cam.fov ?? 0.9;
    const proj = perspective(fovY, width / height, 0.5, FAR);
    const vp = mul(proj, lookAt(eye, target));
    const fwd = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const pitch = Math.asin(fwd[1]! / Math.hypot(...fwd));
    const horizonY = Math.tan(-pitch) / Math.tan(fovY / 2);
    const sx = Math.cos(st.sunElevation) * Math.sin(st.sunAzimuth);
    const sz = Math.cos(st.sunElevation) * Math.cos(st.sunAzimuth);
    const day = Math.max(0, Math.min(1, Math.sin(st.sunElevation) * 3));
    return {
      viewProj: vp,
      invViewProj: invert(vp),
      camera: eye,
      time,
      sunDir: [sx, Math.sin(st.sunElevation), sz],
      horizon: Math.min(1, horizonY + 0.02),
      sunIrradiance: [3.1 * day, 2.9 * day, 2.5 * day],
      exposure: st.exposure,
      skyIrradiance: [0.45, 0.6, 0.85],
      debug: st.debug ?? 0,
      grid: GRID,
      screen: [width, height],
      terrainGrid: [TERRAIN_N, TERRAIN_N],
      terrainMesh: TERRAIN_GRID,
      terrainSize: TERRAIN_N * TERRAIN.cell,
      dt,
      ...shoreFor(ocean),
      waterOff: st.waterOff ?? 0,
      cascades: [
        { length: 400, fade: 6000, slopeFade: 3500, foamWeight: 0.5 },
        { length: 100, fade: 1600, slopeFade: 1000, foamWeight: 0.8 },
        { length: 15, fade: 300, slopeFade: 160, foamWeight: 1.0 },
      ],
    };
  }
  const still: CameraState = { azimuth: 0, elevation: 0.3, radius: 10, height: 1 };
  const noon: SceneState = { sunElevation: 1, sunAzimuth: 0, exposure: 1 };

  return {
    read: () => colorTex.read(),
    readHdr: () => sceneColor.readFloats(),
    wetInit(ocean: OceanSettings) {
      const f = rt.frame();
      f.dispatch(wetInit, { V: view(still, noon, ocean, 0, 0), wetNext: wets[wetFlip]! } as never, wetGroups);
      return f.submit();
    },
    wetStep(ocean: OceanSettings, time: number, dt: number) {
      const f = rt.frame();
      f.dispatch(wetStep, { V: view(still, noon, ocean, time, dt), terrainTex, wetPrev: wets[wetFlip]!, wetNext: wets[1 - wetFlip]! } as never, wetGroups);
      wetFlip = 1 - wetFlip;
      return f.submit();
    },
    draw(cam: CameraState, st: SceneState, ocean: OceanSettings, time: number, textures: { disp: unknown; slope: unknown; foam: unknown }) {
      const V = view(cam, st, ocean, time, 0);
      const f = rt.frame();
      f.pass(
        { color: [{ target: sceneColor, clear: [0, 0, 0, 1] }, { target: sceneDepth, clear: [1, 0, 0, 0] }], depth: { target: sceneDepthBuffer, clear: 1 } },
        (p) => {
          p.draw(sky, { V } as never, { count: 3 });
          p.draw(terrain, { V, M, terrainTex, clampSmp, wetTex: wets[wetFlip]! } as never, { count: TERRAIN_GRID[0] * TERRAIN_GRID[1] * 6 });
        },
      );
      f.pass({ color: [{ target: (context ?? colorTex) as never, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 1 } }, (p) => {
        p.draw(blit, { V, sceneColor } as never, { count: 3 });
        p.draw(water, { V, ...textures, smp, clampSmp, terrainTex, sceneColor, sceneDepth } as never, { count: GRID[0] * GRID[1] * 6 });
      });
      return f.submit();
    },
  };
}
