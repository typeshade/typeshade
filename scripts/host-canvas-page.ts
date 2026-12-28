import { configure } from '../src/runtime/host/runtime.js';
import { createDevice, type Pack } from '../src/runtime.js';
import { GlRuntimeImpl } from '../src/runtime/gl.js';
import {
  CONTEXTS,
  HEIGHT,
  HOST_COLOUR,
  LOW,
  PATHS,
  WIDTH,
  type HostCanvasReport,
  type HostCanvasRun,
  type HostCanvasPath,
} from './host-canvas-cases.js';

export interface HostCanvasModule {
  readonly default: Pack;
  readonly ramp: (canvas: HTMLCanvasElement, bindings: { low: number }) => Promise<void>;
}

const FLAGS = [
  'BLEND',
  'CULL_FACE',
  'DEPTH_TEST',
  'DITHER',
  'SAMPLE_ALPHA_TO_COVERAGE',
  'SAMPLE_COVERAGE',
  'STENCIL_TEST',
  'SCISSOR_TEST',
  'POLYGON_OFFSET_FILL',
  'RASTERIZER_DISCARD',
] as const;

const VALUES = [
  'VIEWPORT',
  'DEPTH_RANGE',
  'BLEND_COLOR',
  'COLOR_WRITEMASK',
  'DEPTH_WRITEMASK',
  'STENCIL_WRITEMASK',
  'ACTIVE_TEXTURE',
  'CURRENT_PROGRAM',
  'VERTEX_ARRAY_BINDING',
  'DRAW_FRAMEBUFFER_BINDING',
  'READ_FRAMEBUFFER_BINDING',
  'ARRAY_BUFFER_BINDING',
] as const;

function program(gl: WebGL2RenderingContext): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, text] of [
    [gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(0.0); }'],
    [gl.FRAGMENT_SHADER, 'precision highp float; out vec4 o; void main() { o = vec4(1.0); }'],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, `#version 300 es\n${text}`);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  return p;
}

interface Host {
  readonly names: Map<unknown, string>;
  readonly state: () => Record<string, string>;
}

interface PolygonMode {
  readonly POLYGON_MODE_WEBGL: number;
  readonly LINE_WEBGL: number;
  polygonModeWEBGL(face: number, mode: number): void;
}

function hostState(gl: WebGL2RenderingContext, outlines: boolean): Host {
  const polygons = gl.getExtension('WEBGL_polygon_mode') as PolygonMode | null;
  if (outlines) polygons?.polygonModeWEBGL(gl.FRONT_AND_BACK, polygons.LINE_WEBGL);
  const names = new Map<unknown, string>();
  const named = <T>(name: string, o: T): T => {
    names.set(o, name);
    return o;
  };
  gl.useProgram(named('host program', program(gl)));
  gl.bindVertexArray(named('host vertex array', gl.createVertexArray()));
  gl.enableVertexAttribArray(0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ZERO, gl.ONE);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.FRONT_AND_BACK);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.NEVER);
  gl.enable(gl.STENCIL_TEST);
  gl.stencilFunc(gl.NEVER, 0, 1);
  gl.enable(gl.SAMPLE_COVERAGE);
  gl.sampleCoverage(0, false);
  gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  gl.viewport(1, 2, 3, 4);
  gl.depthRange(0.25, 0.75);
  gl.blendColor(0.25, 0.5, 0.75, 1);
  for (const unit of [0, 1, 2]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, named(`host texture ${String(unit)}`, gl.createTexture()));
    gl.bindSampler(unit, named(`host sampler ${String(unit)}`, gl.createSampler()));
  }
  const show = (v: unknown): string =>
    ArrayBuffer.isView(v) || Array.isArray(v)
      ? Array.from(v as unknown as ArrayLike<unknown>).join(' ')
      : typeof v === 'object' && v !== null
        ? (names.get(v) ?? 'an object of the runtime')
        : String(v);
  const state = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const f of FLAGS) out[f] = String(gl.isEnabled(gl[f]));
    for (const v of VALUES) out[v] = show(gl.getParameter(gl[v]));
    if (polygons !== null) out['POLYGON_MODE'] = show(gl.getParameter(polygons.POLYGON_MODE_WEBGL));
    const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
    for (const unit of [0, 1, 2]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      out[`TEXTURE_BINDING_2D ${String(unit)}`] = show(gl.getParameter(gl.TEXTURE_BINDING_2D));
      out[`SAMPLER_BINDING ${String(unit)}`] = show(gl.getParameter(gl.SAMPLER_BINDING));
    }
    gl.activeTexture(active);
    return out;
  };
  return { names, state };
}

const COLOUR = 'rgba8unorm';
const HOST_CLEAR = HOST_COLOUR.map((v) => v / 255) as [number, number, number, number];

async function draw(
  path: HostCanvasPath,
  shade: HostCanvasModule,
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
): Promise<void> {
  if (path === 'call') {
    await shade.ramp(canvas, { low: LOW });
    return;
  }
  const device = path === 'runtime' ? new GlRuntimeImpl(gl) : await createDevice({ device: gl });
  const ramp = await device.load(shade.default).render({
    vertex: 'whole',
    fragment: 'ramp',
    targets: [COLOUR],
  });
  if (path === 'clear') {
    const frame = device.frame();
    frame.pass({ color: [{ target: gl, clear: HOST_CLEAR }] }, () => undefined);
    await frame.submit();
    return;
  }
  const frame = device.frame();
  const load = path === 'load';
  frame.pass(
    { color: [load ? { target: gl, load: 'load' } : { target: gl, clear: [0, 0, 0, 1] }] },
    (pass) => {
      if (load) pass.setScissorRect(0, 0, WIDTH, 2);
      pass.draw(ramp, { low: LOW }, { count: 3 });
    },
  );
  await frame.submit();
}

async function run(
  shade: HostCanvasModule,
  path: HostCanvasPath,
  context: (typeof CONTEXTS)[number],
): Promise<HostCanvasRun> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const gl = canvas.getContext('webgl2', context.attributes) as WebGL2RenderingContext;
  try {
    const samples = gl.getParameter(gl.SAMPLES) as number;
    if (path === 'load') {
      gl.clearColor(...HOST_CLEAR);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
    }
    const host = hostState(gl, path === 'clear');
    const before = host.state();
    let failure: string | undefined;
    try {
      await draw(path, shade, canvas, gl);
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
    const after = host.state();
    const error = gl.getError();
    const up = new Uint8Array(WIDTH * HEIGHT * 4);
    gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, up);
    const pixels: number[] = [];
    for (let y = HEIGHT - 1; y >= 0; y--)
      pixels.push(...up.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4));
    return {
      path,
      context: context.name,
      samples,
      pixels,
      before,
      after,
      error,
      ...(failure === undefined ? {} : { failure }),
    };
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

export async function runHostCanvas(shade: HostCanvasModule): Promise<HostCanvasReport> {
  const runs: HostCanvasRun[] = [];
  configure({ prefer: ['webgl2'] });
  try {
    for (const path of PATHS)
      for (const context of CONTEXTS) runs.push(await run(shade, path, context));
  } finally {
    configure({});
  }
  return { runs };
}
