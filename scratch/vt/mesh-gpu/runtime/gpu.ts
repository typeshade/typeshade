import shaders from '../out/shaders.json';

declare global {
  interface Window {
    __frame: number;
    __tag: { tris: number; draws: number } | null;
    __gpuLog: { frame: number; tris: number; draws: number; ms: number; wall: number }[];
    __phase: string;
    vtResults: unknown;
    vtDone: boolean;
  }
}

export interface DrawItem {
  bind: GPUBindGroup;
  firstIndex: number;
  tris: number;
  instance: number;
}

export interface Setup {
  adapter: GPUAdapter;
  device: GPUDevice;
  context: GPUCanvasContext;
  format: GPUTextureFormat;
  width: number;
  height: number;
  pipeline: GPURenderPipeline;
  uniforms: GPUBuffer;
  copies: GPUBuffer;
  depth: GPUTexture;
  adapterInfo: Record<string, unknown>;
  limits: Record<string, number>;
}

export async function setup(canvas: HTMLCanvasElement, width: number, height: number, copyData: Float32Array): Promise<Setup> {
  const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))!;
  const info = adapter.info;
  const want = ['maxStorageBufferBindingSize', 'maxBufferSize'] as const;
  const requiredLimits: Record<string, number> = {};
  for (const name of want) requiredLimits[name] = (adapter.limits as any)[name];
  const device = await adapter.requestDevice({ requiredLimits });
  device.lost.then((i) => console.error('device lost', i.reason, i.message));
  device.addEventListener('uncapturederror', (e: any) => console.error('gpu error', e.error?.message));
  const format = navigator.gpu.getPreferredCanvasFormat();
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('webgpu')!;
  context.configure({ device, format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const module = device.createShaderModule({ code: (shaders as any).coast.wgsl });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  });
  const uniforms = device.createBuffer({ size: 128 + 16 * 3, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const copies = device.createBuffer({ size: Math.max(64, copyData.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(copies, 0, copyData);
  const depth = device.createTexture({ size: [width, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  return {
    adapter,
    device,
    context,
    format,
    width,
    height,
    pipeline,
    uniforms,
    copies,
    depth,
    adapterInfo: { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description },
    limits: { ...requiredLimits },
  };
}

export const bindGroupFor = (s: Setup, vertex: GPUBuffer, index: GPUBuffer) =>
  s.device.createBindGroup({
    layout: s.pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: s.uniforms } },
      { binding: 1, resource: { buffer: vertex } },
      { binding: 2, resource: { buffer: index } },
      { binding: 3, resource: { buffer: s.copies } },
    ],
  });

export class Planner {
  constructor(
    readonly targetMs: number,
    readonly initialTris: number,
  ) {}

  budget(): number {
    const log = window.__gpuLog.slice(-64).filter((e) => e.tris >= 100_000);
    if (!log.length) return this.initialTris;
    let rate = 0;
    let maxTris = 0;
    for (const e of log) {
      rate = Math.max(rate, e.ms / e.tris);
      if (e.ms <= this.targetMs) maxTris = Math.max(maxTris, e.tris);
    }
    const byRate = this.targetMs / (rate * 1.3);
    const byGrowth = maxTris > 0 ? 2 * maxTris : this.initialTris;
    return Math.max(20_000, Math.min(byRate, byGrowth));
  }
}

export interface FrameResult {
  submissions: number;
  tris: number;
  draws: number;
  maxBatchTris: number;
}

export function renderFrame(s: Setup, planner: Planner, items: DrawItem[], viewProj: Float32Array, tint: number): FrameResult {
  const data = new Float32Array(32);
  data.set(viewProj, 0);
  data.set([0.45, 0.8, 0.35, 0], 24);
  data.set([tint, 0, 0, 0], 28);
  data.set(bounds.min, 16);
  data.set(bounds.step, 20);
  s.device.queue.writeBuffer(s.uniforms, 0, data);
  const target = s.context.getCurrentTexture().createView();
  const depthView = s.depth.createView();
  const budget = planner.budget();
  const batches: DrawItem[][] = [];
  let current: DrawItem[] = [];
  let used = 0;
  for (const item of items) {
    let first = item.firstIndex;
    let left = item.tris;
    while (left > 0) {
      const room = Math.max(0, budget - used);
      const take = Math.min(left, room > 0 ? Math.floor(room) : 0);
      if (take <= 0) {
        if (current.length) batches.push(current);
        current = [];
        used = 0;
        continue;
      }
      current.push({ ...item, firstIndex: first, tris: take });
      used += take;
      first += take * 3;
      left -= take;
    }
  }
  if (current.length) batches.push(current);
  if (!batches.length) batches.push([]);
  let tris = 0;
  let draws = 0;
  let maxBatchTris = 0;
  batches.forEach((batch, n) => {
    const encoder = s.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target, clearValue: [0.62, 0.72, 0.85, 1], loadOp: n === 0 ? 'clear' : 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: depthView, depthClearValue: 1, depthLoadOp: n === 0 ? 'clear' : 'load', depthStoreOp: 'store' },
    });
    pass.setPipeline(s.pipeline);
    let bound: GPUBindGroup | null = null;
    let batchTris = 0;
    for (const item of batch) {
      if (item.bind !== bound) {
        pass.setBindGroup(0, item.bind);
        bound = item.bind;
      }
      pass.draw(item.tris * 3, 1, item.firstIndex, item.instance);
      batchTris += item.tris;
    }
    pass.end();
    window.__tag = { tris: batchTris, draws: batch.length };
    s.device.queue.submit([encoder.finish()]);
    window.__tag = null;
    tris += batchTris;
    draws += batch.length;
    maxBatchTris = Math.max(maxBatchTris, batchTris);
  });
  return { submissions: batches.length, tris, draws, maxBatchTris };
}

export const bounds = { min: [0, 0, 0, 0], step: [0, 0, 0, 0] };

export const percentile = (values: number[], p: number) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};

export const summary = (values: number[]) => ({
  n: values.length,
  mean: values.length ? values.reduce((a, c) => a + c, 0) / values.length : null,
  median: percentile(values, 0.5),
  p95: percentile(values, 0.95),
  p99: percentile(values, 0.99),
  max: values.length ? Math.max(...values) : null,
});

export const nextFrame = () => new Promise<number>((r) => requestAnimationFrame((t) => r(t)));
