import type { Runtime } from 'typeshade/runtime';
import surface from './src/surface.shade.ts';
import { invert, lookAt, mul, perspective, type Vec3 } from './mat.ts';

export interface CameraState {
  azimuth: number;
  elevation: number;
  radius: number;
  height: number;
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

export async function createScene(rt: Runtime, context: unknown | null, width: number, height: number, format: string) {
  const program = rt.load(surface);
  const water = await program.render({
    vertex: 'vs',
    fragment: 'fs',
    targets: [format],
    depth: { format: 'depth24plus', compare: 'less' },
  });
  const sky = await program.render({ vertex: 'skyVs', fragment: 'skyFs', targets: [format],
    depth: { format: 'depth24plus', compare: 'always', write: false },
  });
  const depth = rt.texture({ size: [width, height], format: 'depth24plus' });
  const colorTex = rt.texture({ size: [width, height], format });
  const smp = rt.sampler({ filter: 'linear', address: 'repeat' });

  function view(cam: CameraState, st: SceneState, time: number) {
    const eye: Vec3 = [
      Math.sin(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
      cam.height + Math.sin(cam.elevation) * cam.radius,
      Math.cos(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
    ];
    const target: Vec3 = [0, cam.height * 0.4, 0];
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
      f.pass({ color: [{ target: (context ?? colorTex) as never, clear: [0, 0, 0, 1] }], depth: { target: depth, clear: 1 } }, (p) => {
        p.draw(sky, { V }, { count: 3 });
        p.draw(water, { V, ...textures, smp } as never, { count: GRID[0] * GRID[1] * 6 });
      });
      return f.submit();
    },
  };
}
