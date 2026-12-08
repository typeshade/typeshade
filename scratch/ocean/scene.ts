import type { Runtime } from 'typeshade/runtime';
import surface from './src/surface.shade.ts';
import { invert, lookAt, mul, perspective, type Vec3 } from './mat.ts';

export interface CameraState {
  azimuth: number;
  elevation: number;
  radius: number;
  height: number;
  tx?: number;
  tz?: number;
}
export interface SceneState {
  sunElevation: number;
  sunAzimuth: number;
  turbidity: number;
  exposure: number;
}

export const GRID: [number, number] = [
  Number(new URLSearchParams(location.search).get('gx') ?? 320),
  Number(new URLSearchParams(location.search).get('gy') ?? 180),
];
const FAR = 6000;
const TERRAIN_GRID: [number, number] = [192, 240];

export async function createScene(rt: Runtime, context: unknown | null, width: number, height: number, format: string) {
  const program = rt.load(surface);
  const HDR = 'rgba16float';
  const sceneTargets = [HDR, 'r32float'];
  const sceneZ = { format: 'depth24plus', compare: 'less' } as const;
  const [sky, terrain, blit, water] = await Promise.all([
    program.render({ vertex: 'skyVs', fragment: 'skyFs', targets: sceneTargets, depth: { format: 'depth24plus', compare: 'always', write: false } }),
    program.render({ vertex: 'terrainVs', fragment: 'terrainFs', targets: sceneTargets, depth: sceneZ }),
    program.render({ vertex: 'skyVs', fragment: 'blitFs', targets: [format], depth: { format: 'depth24plus', compare: 'always', write: false } }),
    program.render({ vertex: 'vs', fragment: 'fs', targets: [format], depth: { format: 'depth24plus', compare: 'less' } }),
  ]);
  const sceneColor = rt.texture({ size: [width, height], format: HDR });
  const sceneDepth = rt.texture({ size: [width, height], format: 'r32float' });
  const sceneDepthBuffer = rt.texture({ size: [width, height], format: 'depth24plus' });
  const depth = rt.texture({ size: [width, height], format: 'depth24plus' });
  const colorTex = rt.texture({ size: [width, height], format });
  const smp = rt.sampler({ filter: 'linear', address: 'repeat' });

  function view(cam: CameraState, st: SceneState, time: number) {
    const tx = cam.tx ?? 0, tz = cam.tz ?? 0;
    const eye: Vec3 = [
      tx + Math.sin(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
      cam.height + Math.sin(cam.elevation) * cam.radius,
      tz + Math.cos(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
    ];
    const target: Vec3 = [tx, cam.height * 0.4, tz];
    const fovY = 0.9;
    const proj = perspective(fovY, width / height, 0.5, FAR);
    const vp = mul(proj, lookAt(eye, target));
    const fwd = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const fl = Math.hypot(...fwd);
    const pitch = Math.asin(fwd[1]! / fl);
    const horizonY = Math.tan(-pitch) / Math.tan(fovY / 2);
    const sx = Math.cos(st.sunElevation) * Math.sin(st.sunAzimuth);
    const sz = Math.cos(st.sunElevation) * Math.cos(st.sunAzimuth);
    return {
      viewProj: vp,
      invViewProj: invert(vp),
      camera: eye,
      time,
      sunDir: [sx, Math.sin(st.sunElevation), sz],
      horizon: Math.min(1, horizonY + 0.02),
      grid: GRID,
      turbidity: st.turbidity,
      exposure: st.exposure,
      screen: [width, height],
      terrainRect: [-100, -150, 140, 150],
      terrainGrid: TERRAIN_GRID,
      cascades: [
        { length: 400, fade: 6000, slopeFade: 3500, foamWeight: 0.5 },
        { length: 100, fade: 1600, slopeFade: 1000, foamWeight: 0.8 },
        { length: 15, fade: 300, slopeFade: 160, foamWeight: 1.0 },
      ],
    };
  }

  return {
    read: () => colorTex.read(),
    draw(cam: CameraState, st: SceneState, time: number, textures: { disp: unknown; slope: unknown; foam: unknown }) {
      const V = view(cam, st, time);
      const f = rt.frame();
      f.pass(
        { color: [{ target: sceneColor, clear: [0, 0, 0, 1] }, { target: sceneDepth, clear: [1, 0, 0, 0] }], depth: { target: sceneDepthBuffer, clear: 1 } },
        (p) => {
          p.draw(sky, { V }, { count: 3 });
          p.draw(terrain, { V, slope: textures.slope, smp } as never, { count: TERRAIN_GRID[0] * TERRAIN_GRID[1] * 6 });
        },
      );
      f.pass({ color: [{ target: (context ?? colorTex) as never, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 1 } }, (p) => {
        p.draw(blit, { V, sceneColor }, { count: 3 });
        p.draw(water, { V, ...textures, smp, sceneColor, sceneDepth } as never, { count: GRID[0] * GRID[1] * 6 });
      });
      return f.submit();
    },
  };
}
