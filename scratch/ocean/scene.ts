import { array, type Device } from 'typeshade/runtime';
import skyModule from './src/sky.shade.ts';
import { atmosphereFor, cascadesFor, opticsFor, shoalTables } from './physics.ts';
import sceneModule from './src/scene.shade.ts';
import waterModule from './src/water.shade.ts';
import shoreModule from './src/shore.shade.ts';
import postModule from './src/post.shade.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { NOISE_SIZE, noiseTexels } from './noisetex.ts';
import { SCATTER_BASE64, SCATTER_SIZE } from './scatterlut.ts';
import { invert, lookAt, mul, perspective, type Vec3 } from './mat.ts';
import { MATERIALS, PATCH, TERRAIN, TERRAIN_N, shoreFor, type OceanSettings } from './settings.ts';

const q = new URLSearchParams(location.search);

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
  fadeOff?: number;
  /** Bit mask of water-shader terms that a profiling run leaves out (REPORT.md section 20.0). */
  skip?: number;
  chlorophyll?: number;
  /** Mineral particles in the whole sea, and more of them in the surf zone, g/m^3 (REPORT.md section 23). */
  sediment?: number;
  surfSediment?: number;
  /** Factor from the simulated residual foam to the share of the surface it covers. */
  foamScale?: number;
  /** Extra grey extinction of the air, 1/m. */
  haze?: number;
}

/**
 * Switches of REPORT.md section 31, each off by default so that the runs of the earlier sections hold:
 * mv=1 gives the water its own screen motion and the resolve a Catmull-Rom history and a rejection by
 * the clamp; foamaa=1 filters the foam edges by the pixel footprint; scale=0.67 renders at that
 * fraction of the output resolution and reconstructs the rest from the jittered history.
 */
export const SWITCHES = {
  motion: Number(q.get('mv') ?? 0) === 1,
  foamAa: Number(q.get('foamaa') ?? 0),
  scale: Math.min(1, Math.max(0.25, Number(q.get('scale') ?? 1))),
};

export const GRID: [number, number] = [Number(q.get('gx') ?? 320), Number(q.get('gy') ?? 180)];
const FAR = 12000;
const TERRAIN_GRID: [number, number] = [Number(q.get('tg') ?? 384), Number(q.get('tg') ?? 384)];

export interface FrameParts {
  sky?: boolean;
  terrain?: boolean;
  blit?: boolean;
  water?: boolean;
  scenePass?: boolean;
  screenPass?: boolean;
  terrainCount?: number;
  waterCount?: number;
  /** First vertex of the water grid, for a band of it. */
  waterFirst?: number;
  /** Keep the colour and depth of the screen pass: a later band of the same frame. */
  keep?: boolean;
  timings?: Record<string, number>;
  /** Draw into the HDR frame and resolve it in a post pass. Without it the frame goes to the screen as before. */
  post?: PostMode;
  postPass?: boolean;
  /** Sample number of the jitter sequence and of the accumulation. */
  index?: number;
  /** Weight of the new frame in the temporal resolve. */
  blend?: number;
  /** Weight of the new frame in the temporal resolve for water near the camera. */
  near?: number;
  /** Falloff of the reconstruction of the current frame at the pixel centre; 0 takes the one sample. */
  filter?: number;
  /** The water carries its own motion vectors (switch mv). */
  motion?: boolean;
  /** Strength of the filter of the foam edges by the pixel footprint (switch foamaa). */
  foamAa?: number;
  /** The frame without jitter (a check of the motion). */
  noJitter?: boolean;
  /** A frame straight to the screen with the jitter of this sample of the accumulation (a check of the foam edges). */
  sample?: number;
  /** Motion of the camera only: the sea is taken as still between the two frames. */
  cameraOnly?: boolean;
}

export type PostMode = 'none' | 'fxaa' | 'taa' | 'accum';
const POST_MODE: Record<PostMode, number> = { none: 0, fxaa: 1, taa: 2, accum: 3 };
export const TAA_PHASES = 8;
/** Shares of the on-screen rows of the water grid that the bands of a frame take. The first band goes with sky and terrain. */
// bands=2 or bands=4 changes the number of submissions of a frame (REPORT.md section 21), and
// shares=a,b,c sets the cuts themselves (section 27).
const BAND_SHARES = q.get('shares')?.split(',').map(Number) ?? ({ 2: [0.42, 0.58], 3: [0.26, 0.37, 0.37], 4: [0.17, 0.25, 0.29, 0.29] } as Record<number, number[]>)[Number(q.get('bands') ?? 2)]!;
/**
 * The water grid cut into one band per submission. The grid reaches from below the screen to the
 * horizon of the camera, so the cuts follow the horizon (REPORT.md section 20.2).
 */
export function waterBands(horizon: number) {
  const first = Math.max(0, Math.floor((GRID[1] * (2.2 - 1.05)) / (horizon + 2.2)));
  let share = 0;
  const cuts = [0, ...BAND_SHARES.map((s) => { share += s; return Math.min(GRID[1], Math.round(first + (GRID[1] - first) * share)); })];
  cuts[cuts.length - 1] = GRID[1];
  return cuts.slice(0, -1).map((from, i) => ({ waterFirst: 6 * GRID[0] * from, waterCount: 6 * GRID[0] * (cuts[i + 1]! - from), keep: i > 0, blit: i === 0 }));
}
/** The submissions of one frame: sky and terrain go with the first band of water, the resolve with the last. */
export const frameSubmissions = (horizon: number) => waterBands(horizon).map((band, i, all) => ({ ...band, scenePass: i === 0, postPass: i === all.length - 1 }));
export const TAA_BLEND = 0.1;
/** Weight of the new frame for near water when the water carries its motion (REPORT.md section 31). */
export const MOTION_NEAR = 0.5;

const halton = (i: number, base: number) => {
  let f = 1, r = 0;
  for (let k = i; k > 0; k = Math.floor(k / base)) { f /= base; r += f * (k % base); }
  return r;
};
/** Offset of the sample from the pixel centre, in pixels. */
export function jitterOf(mode: PostMode, index: number, phases: number = TAA_PHASES): [number, number] {
  if (mode !== 'taa' && mode !== 'accum') return [0, 0];
  const i = (mode === 'taa' ? index % phases : index) + 1;
  return [halton(i, 2) - 0.5, halton(i, 3) - 0.5];
}

/** A Gaussian of the distance from the pixel centre to each of the nine samples, as columns times rows. */
const rebuildWeights = (jitter: [number, number], filter: number) => {
  const [across, down] = jitter.map((j) => [-1, 0, 1].map((o) => Math.exp(-filter * (o + j) * (o + j))));
  return { across: across!, down: down!, filter };
};

export async function createScene(device: Device, context: unknown | null, width: number, height: number, format: string, terrainTex: unknown, modules?: { scene: typeof sceneModule; water: typeof waterModule }, options: { scale?: number } = {}) {
  const scene = device.load(modules?.scene ?? sceneModule);
  const waterProgram = device.load(modules?.water ?? waterModule);
  const shore = device.load(shoreModule);
  const skyProgram = device.load(skyModule);
  const [skyBake, sunProbe] = await Promise.all([skyProgram.compute('skyBake'), skyProgram.compute('sunProbe')]);
  const SKY: [number, number] = [256, 128];
  const skyTex = device.texture({ size: SKY, format: 'rgba16float', storage: true });
  const sunOut = array(4, 'f32');
  const skySmp = device.sampler({ filter: 'linear', address: 'repeat' });
  let light = { key: '', sun: [0, 0, 0], sky: [0, 0, 0], transmittance: [0, 0, 0] };
  const HDR = 'rgba16float';
  const sceneTargets = [HDR, 'r32float'];
  const [sky, terrain, blit, water, wetStep, wetInit, surfStep] = await Promise.all([
    scene.render({ vertex: 'skyVs', fragment: 'skyFs', targets: sceneTargets, depth: { format: 'depth24plus', compare: 'always', write: false } }),
    scene.render({ vertex: 'terrainVs', fragment: 'terrainFs', targets: sceneTargets, depth: { format: 'depth24plus', compare: 'less' } }),
    waterProgram.render({ vertex: 'screenVs', fragment: 'blitFs', targets: [format], depth: { format: 'depth24plus', compare: 'always', write: false } }),
    waterProgram.render({ vertex: 'vs', fragment: 'fs', targets: [format], depth: { format: 'depth24plus', compare: 'less' } }),
    shore.compute('wetStep'),
    shore.compute('wetInit'),
    waterProgram.compute('surfStep'),
  ]);
  const sceneColor = device.texture({ size: [width, height], format: HDR });
  const sceneDepth = device.texture({ size: [width, height], format: 'r32float' });
  const sceneDepthBuffer = device.texture({ size: [width, height], format: 'depth24plus' });
  const depth = device.texture({ size: [width, height], format: 'depth24plus' });
  const colorTex = device.texture({ size: [width, height], format });
  const postProgram = device.load(postModule);
  const [blitHdr, waterHdr, post] = await Promise.all([
    waterProgram.render({ vertex: 'screenVs', fragment: 'blitFs', targets: [HDR], depth: { format: 'depth24plus', compare: 'always', write: false } }),
    waterProgram.render({ vertex: 'vs', fragment: 'fs', targets: [HDR], depth: { format: 'depth24plus', compare: 'less' } }),
    postProgram.render({ vertex: 'postVs', fragment: 'postFs', targets: [format, HDR] }),
  ]);
  const scale = options.scale ?? SWITCHES.scale;
  const inner: [number, number] = scale < 1 ? [Math.max(8, Math.round(width * scale)), Math.max(8, Math.round(height * scale))] : [width, height];
  const upscaling = scale < 1;
  const phases = upscaling ? Math.ceil(TAA_PHASES / (scale * scale)) : TAA_PHASES;
  const sceneColorIn = upscaling ? device.texture({ size: inner, format: HDR }) : sceneColor;
  const sceneDepthIn = upscaling ? device.texture({ size: inner, format: 'r32float' }) : sceneDepth;
  const sceneDepthBufferIn = upscaling ? device.texture({ size: inner, format: 'depth24plus' }) : sceneDepthBuffer;
  const depthIn = upscaling ? device.texture({ size: inner, format: 'depth24plus' }) : depth;
  const hdr = device.texture({ size: inner, format: HDR });
  const motionTex = device.texture({ size: inner, format: HDR });
  const taaPipelines = (() => {
    let made: Promise<[any, any]> | undefined;
    return () => (made ??= Promise.all([
      waterProgram.render({ vertex: 'screenVs', fragment: 'blitFsTaa', targets: [HDR, HDR], depth: { format: 'depth24plus', compare: 'always', write: false } }),
      waterProgram.render({ vertex: 'vs', fragment: 'fsTaa', targets: [HDR, HDR], depth: { format: 'depth24plus', compare: 'less' } }),
    ]));
  })();
  const histories = [0, 1].map(() => device.texture({ size: [width, height], format: HDR }));
  let historyFlip = 0;
  let previous: number[] | undefined;
  let previousTime: number | undefined;
  let currentTime = 0;
  const smp = device.sampler({ filter: 'linear', address: 'repeat' });
  const noiseTex = device.texture({ size: [NOISE_SIZE, NOISE_SIZE], format: 'r16float' });
  (device as any).native.queue.writeTexture({ texture: (noiseTex as any).texture }, new (globalThis as any).Float16Array(noiseTexels()), { bytesPerRow: NOISE_SIZE * 2 }, [NOISE_SIZE, NOISE_SIZE]);
  const clampSmp = device.sampler({ filter: 'linear', address: 'clamp' });
  // Light through a slab of water, orders 2 and up (tools/bake-scatter.ts, REPORT.md section 23).
  const slabLut = device.texture({ size: SCATTER_SIZE, format: 'rgba16float' });
  (device as any).native.queue.writeTexture({ texture: (slabLut as any).texture }, Uint8Array.from(atob(SCATTER_BASE64), (c) => c.charCodeAt(0)), { bytesPerRow: SCATTER_SIZE[0] * 8 }, SCATTER_SIZE);
  const wets = [0, 1].map(() => device.texture({ size: [TERRAIN_N, TERRAIN_N], format: 'rgba16float', storage: true }));
  let wetFlip = 0;
  const surfs = [0, 1].map(() => device.texture({ size: [TERRAIN_N, TERRAIN_N], format: 'rgba16float', storage: true }));
  let surfFlip = 0;
  const wetGroups = [TERRAIN_N / 8, TERRAIN_N / 8, 1];
  const pacing = { ...pacerOptions((k, d) => Number(q.get(k) ?? d)), maxSeconds: 1e9 };
  const tilePacer = new Pacer(TERRAIN_N, TERRAIN_N, pacing);
  const skyPacer = new Pacer(SKY[0], SKY[1], pacing);
  const M = { ...MATERIALS, cell: TERRAIN.cell };

  let tableKey = '', tableValue: ReturnType<typeof shoalTables> | undefined;
  function tables(ocean: OceanSettings) {
    const key = JSON.stringify(ocean);
    if (key !== tableKey) { tableKey = key; tableValue = shoalTables(ocean); }
    const { shoal, breaking, shoalDepth, hs } = tableValue!;
    return { shoal, breaking, shoalDepth, hs };
  }
  const memo = <A, T>(make: (arg: A) => T) => {
    let key = '', value: T | undefined;
    return (arg: A): T => {
      const next = JSON.stringify(arg);
      if (next !== key) { key = next; value = make(arg); }
      return value!;
    };
  };
  const shoreOf = memo(shoreFor);
  const cascadesOf = memo(cascadesFor);
  const opticsOf = memo(([chlorophyll, ocean, sediment]: [number, OceanSettings, number]) => opticsFor(chlorophyll, ocean, sediment));
  const sunOf = (st: SceneState) => [Math.cos(st.sunElevation) * Math.sin(st.sunAzimuth), Math.sin(st.sunElevation), Math.cos(st.sunElevation) * Math.cos(st.sunAzimuth)];

  /** Bake the sky for this sun, read the sun's transmittance, and integrate the sky's irradiance on a horizontal plane. */
  async function lightFor(st: SceneState) {
    const key = `${st.sunElevation},${st.sunAzimuth}`;
    if (light.key === key) return light;
    const A = atmosphereFor(sunOf(st));
    await skyPacer.pass((tile) => {
      const f = device.frame();
      f.dispatch(skyBake, { A: { ...A, tile: [tile.x, tile.y] }, skyOut: skyTex } as never, [tile.groupsX, tile.groupsY, 1]);
      return f;
    });
    const probe = device.frame();
    probe.dispatch(sunProbe, { A, sunOut } as never, [1, 1, 1]);
    await skyPacer.submitTimed(probe);
    const t = await sunOut.read();
    const px = await skyTex.readFloats();
    const sky = [0, 0, 0];
    for (let y = 0; y < SKY[1]; y++) {
      const v = y / (SKY[1] - 1), el = 0.5 * Math.PI * v * v;
      const weight = Math.sin(el) * Math.cos(el) * (Math.PI * v / (SKY[1] - 1)) * ((2 * Math.PI) / SKY[0]) * (y === 0 || y === SKY[1] - 1 ? 0.5 : 1);
      for (let x = 0; x < SKY[0]; x++) for (let c = 0; c < 3; c++) sky[c]! += px[(y * SKY[0] + x) * 4 + c]! * weight;
    }
    light = { key, sun: A.solar.map((e, c) => e * t[c]!), sky, transmittance: [t[0]!, t[1]!, t[2]!] };
    return light;
  }

  function view(cam: CameraState, st: SceneState, ocean: OceanSettings, time: number, dt: number, jitter: [number, number] = [0, 0], size: [number, number] = [width, height], extra: { motion?: number; foamAa?: number } = {}) {
    const tx = cam.tx ?? 0, tz = cam.tz ?? 0;
    const eye: Vec3 = [
      tx + Math.sin(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
      cam.height + Math.sin(cam.elevation) * cam.radius,
      tz + Math.cos(cam.azimuth) * Math.cos(cam.elevation) * cam.radius,
    ];
    const target: Vec3 = [tx, cam.height * 0.4, tz];
    const fovY = cam.fov ?? 0.9;
    const proj = perspective(fovY, width / height, 0.5, FAR);
    // A shift of the projection by (-jx, -jy) pixels puts the sample of a pixel at its centre plus the jitter.
    proj[8] = (2 * jitter[0]) / size[0];
    proj[9] = (-2 * jitter[1]) / size[1];
    const vp = mul(proj, lookAt(eye, target));
    const vp0 = jitter[0] === 0 && jitter[1] === 0 ? vp : mul(perspective(fovY, width / height, 0.5, FAR), lookAt(eye, target));
    const fwd = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const pitch = Math.asin(fwd[1]! / Math.hypot(...fwd));
    const horizonY = Math.tan(-pitch) / Math.tan(fovY / 2);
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
      debug: st.debug ?? 0,
      grid: GRID,
      screen: size,
      terrainGrid: [TERRAIN_N, TERRAIN_N],
      terrainMesh: TERRAIN_GRID,
      terrainSize: TERRAIN_N * TERRAIN.cell,
      dt,
      ...shoreOf(ocean),
      waterOff: st.waterOff ?? 0,
      fadeOff: st.fadeOff ?? 0,
      windAngle: ocean.windAngle,
      foamScale: st.foamScale ?? 1,
      windSpeed: ocean.wind,
      cascades: cascadesOf(ocean),
      ...tables(ocean),
      tile: [0, 0],
      skip: st.skip ?? 0,
      surfSediment: st.surfSediment ?? 0,
      viewProj0: vp0,
      prevViewProj0: previous ?? vp0,
      motion: extra.motion ?? 0,
      footprintScale: size[0] / width,
      foamAa: extra.foamAa ?? 0,
    };
  }
  const still: CameraState = { azimuth: 0, elevation: 0.3, radius: 10, height: 1 };
  const noon: SceneState = { sunElevation: 1, sunAzimuth: 0, exposure: 1 };

  return {
    read: () => colorTex.read(),
    readColorFloats: () => colorTex.readFloats(),
    colorTexture: () => colorTex as any,
    readHdr: () => sceneColor.readFloats(),
    readFrame: () => hdr.readFloats(),
    readMotion: () => motionTex.readFloats(),
    inner,
    phases,
    view,
    horizonOf: (cam: CameraState, st: SceneState, ocean: OceanSettings) => view(cam, st, ocean, 0, 0).horizon,
    skyTex,
    skySmp,
    clampSmp,
    smp,
    M,
    sunOf,
    readSceneDepth: () => sceneDepth.readFloats(),
    async wetInit(ocean: OceanSettings) {
      const v = view(still, noon, ocean, 0, 0);
      await tilePacer.pass((tile) => {
        const f = device.frame();
        f.dispatch(wetInit, { V: { ...v, tile: [tile.x, tile.y] }, wetNext: wets[wetFlip]! } as never, [tile.groupsX, tile.groupsY, 1]);
        return f;
      });
    },
    async wetStep(ocean: OceanSettings, time: number, dt: number) {
      const v = view(still, noon, ocean, time, dt);
      await tilePacer.pass((tile) => {
        const f = device.frame();
        f.dispatch(wetStep, { V: { ...v, tile: [tile.x, tile.y] }, terrainTex, wetPrev: wets[wetFlip]!, wetNext: wets[1 - wetFlip]! } as never, [tile.groupsX, tile.groupsY, 1]);
        return f;
      });
      wetFlip = 1 - wetFlip;
    },
    async surfStep(ocean: OceanSettings, time: number, dt: number, textures: { disp: unknown; slope: unknown }) {
      const v = view(still, noon, ocean, time, dt);
      await tilePacer.pass((tile) => {
        const f = device.frame();
        f.dispatch(surfStep, { V: { ...v, tile: [tile.x, tile.y] }, terrainTex, smp, disp: textures.disp, slope: textures.slope, surfPrev: surfs[surfFlip]!, surfNext: surfs[1 - surfFlip]! } as never, [tile.groupsX, tile.groupsY, 1]);
        return f;
      });
      surfFlip = 1 - surfFlip;
    },
    tileStats: () => ({ terrainTiles: tilePacer.stats(), sky: skyPacer.stats() }),
    surfTexture: () => surfs[surfFlip]!,
    wetTexture: () => wets[wetFlip]!,
    restoreLight(st: SceneState, l: { sun: number[]; sky: number[]; transmittance: number[] }) {
      light = { key: `${st.sunElevation},${st.sunAzimuth}`, sun: l.sun, sky: l.sky, transmittance: l.transmittance };
    },
    lightFor,
    readSky: () => skyTex.readFloats(),
    draw(cam: CameraState, st: SceneState, ocean: OceanSettings, time: number, textures: { disp: unknown; slope: unknown; foam: unknown }) {
      return this.frameParts(cam, st, ocean, time, textures, {}).then((f) => f.submit());
    },
    /** Call after the post pass of a frame: the frame becomes the history of the next one. */
    endFrame(cam: CameraState, st: SceneState, ocean: OceanSettings) {
      previous = view(cam, st, ocean, 0, 0).viewProj;
      previousTime = currentTime;
      historyFlip = 1 - historyFlip;
    },
    resetHistory() {
      previous = undefined;
      previousTime = undefined;
    },
    async frameParts(cam: CameraState, st: SceneState, ocean: OceanSettings, time: number, textures: { disp: unknown; slope: unknown; foam: unknown }, parts: FrameParts, optics?: ReturnType<typeof opticsFor>) {
      const T = parts.timings;
      let mark = performance.now();
      const lap = (name: string) => { const now = performance.now(); if (T) T[name] = (T[name] ?? 0) + now - mark; mark = now; };
      await lightFor(st);
      lap('lightFor');
      const mode = parts.post;
      const index = parts.index ?? 0;
      const wantMotion = mode === 'taa' && (parts.motion ?? SWITCHES.motion);
      const seaMoved = previousTime !== undefined && Math.abs(time - previousTime) > 1e-9 && (textures as { dispPrev?: unknown }).dispPrev !== undefined;
      currentTime = time;
      const jitter = parts.noJitter ? [0, 0] as [number, number] : mode ? jitterOf(mode, index, phases) : parts.sample !== undefined ? jitterOf('accum', parts.sample) : [0, 0] as [number, number];
      const V = view(cam, mode ? { ...st, debug: 29 } as SceneState : st, ocean, time, 0, jitter, mode ? inner : [width, height], { motion: wantMotion ? (seaMoved && !parts.cameraOnly ? 1 : 2) : 0, foamAa: parts.foamAa ?? SWITCHES.foamAa });
      const S = mode ? { color: sceneColorIn, range: sceneDepthIn, depthBuffer: sceneDepthBufferIn, screenDepth: depthIn } : { color: sceneColor, range: sceneDepth, depthBuffer: sceneDepthBuffer, screenDepth: depth };
      const [blitMotion, waterMotion] = wantMotion ? await taaPipelines() : [];
      lap('view');
      const A = { ...atmosphereFor(sunOf(st)), haze: st.haze ?? 0 };
      lap('atmosphereFor');
      const O = optics ?? opticsOf([st.chlorophyll ?? 0.2, ocean, st.sediment ?? 0]);
      lap('opticsFor');
      const shared = { V, A, O, skyTex, skySmp, terrainTex, clampSmp, smp };
      const bound = { dispPrev: (textures as { dispPrev?: unknown }).dispPrev ?? textures.disp };
      const f = device.frame();
      lap('device.frame');
      if (parts.scenePass ?? true) f.pass(
        { color: [{ target: S.color, clear: [0, 0, 0, 1] }, { target: S.range, clear: [1, 0, 0, 0] }], depth: { target: S.depthBuffer, clear: 1 } },
        (p) => {
          if (parts.sky ?? true) { p.draw(sky, { V, A, skyTex, skySmp } as never, { count: 3 }); lap('draw.sky'); }
          if (parts.terrain ?? true) p.draw(terrain, { ...shared, M, wetTex: wets[wetFlip]!, slope: textures.slope } as never, { count: parts.terrainCount ?? TERRAIN_GRID[0] * TERRAIN_GRID[1] * 6 });
          lap('draw.terrain');
        },
      );
      const screen = (context ?? colorTex) as never;
      const load = parts.keep ? 'load' as const : 'clear' as const;
      const targets = [{ target: mode ? hdr : screen, clear: mode ? [0, 0, 0, 60000] : [0, 0, 0, 1], load }, ...(wantMotion ? [{ target: motionTex, clear: [0, 0, 0, 0], load }] : [])];
      if (parts.screenPass ?? true) f.pass({ color: targets as never, depth: { target: S.screenDepth, clear: 1, load } }, (p) => {
        if (parts.blit ?? true) { p.draw(wantMotion ? blitMotion : mode ? blitHdr : blit, { V, O, sceneColor: S.color, sceneDepth: S.range } as never, { count: 3 }); lap('draw.blit'); }
        if (parts.water ?? true) p.draw(wantMotion ? waterMotion : mode ? waterHdr : water, { ...shared, V: { ...V, tile: [parts.waterFirst ?? 0, 0] }, ...textures, ...bound, M, wetTex: wets[wetFlip]!, sceneColor: S.color, sceneDepth: S.range, noiseTex, noiseSmp: smp, slabLut } as never, { count: parts.waterCount ?? GRID[0] * GRID[1] * 6 });
        lap('draw.water');
      });
      if (mode && (parts.postPass ?? true)) {
        const still = view(cam, st, ocean, time, 0);
        // The first frame of a history has nothing to blend with.
        const first = previous === undefined;
        const blend = mode === 'accum' ? 1 / (index + 1) : first ? 1 : parts.blend ?? TAA_BLEND;
        const near = parts.near ?? (wantMotion ? MOTION_NEAR : 0.5);
        const P = { invViewProj: V.invViewProj, viewProj0: still.viewProj, prevViewProj0: previous ?? still.viewProj, camera: V.camera, mode: POST_MODE[mode], screen: [width, height], inner, blend, exposure: st.exposure, near, jitter, upscale: upscaling ? 1 : 0, motion: wantMotion ? 1 : 0, ...rebuildWeights(jitter, parts.filter ?? 2.29) };
        f.pass({ color: [{ target: screen, clear: [0, 0, 0, 1] }, { target: histories[1 - historyFlip]!, clear: [0, 0, 0, 1] }] }, (p) => {
          p.draw(post, { P, O, current: hdr, motionTex, history: histories[historyFlip]!, linearSmp: clampSmp } as never, { count: 3 });
        });
        lap('draw.post');
      }
      lap('pass.end');
      return f;
    },
  };
}
