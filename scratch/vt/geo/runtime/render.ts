import shaders from '../out/shaders.json';
import { type Frame } from './camera';

export interface Draw {
  firstIndex: number;
  triangles: number;
  level: number;
}

export class Renderer {
  readonly pipeline: GPURenderPipeline;
  readonly uniforms: GPUBuffer;
  bindGroup!: GPUBindGroup;
  depth!: GPUTexture;
  offscreen!: GPUTexture;

  constructor(
    readonly device: GPUDevice,
    readonly format: GPUTextureFormat,
    readonly width: number,
    readonly height: number,
    private bounds: { min: number[]; step: number[] },
  ) {
    const module = device.createShaderModule({ code: (shaders as any).rock.wgsl });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      ...(new URLSearchParams(location.search).has('nodepth') ? {} : { depthStencil: { format: 'depth24plus' as GPUTextureFormat, depthWriteEnabled: true, depthCompare: 'less' as GPUCompareFunction } }),
    });
    this.uniforms = device.createBuffer({ size: 128 + 16 * 3, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.depth = device.createTexture({ size: [width, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.offscreen = device.createTexture({ size: [width, height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  }

  bind(vertexBuffer: GPUBuffer, indexBuffer: GPUBuffer) {
    this.bindGroup = this.device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniforms } },
        { binding: 1, resource: { buffer: vertexBuffer } },
        { binding: 2, resource: { buffer: indexBuffer } },
      ],
    });
  }

  draw(target: GPUTextureView, frame: Frame, draws: Draw[], clear: [number, number, number, number], tint: number) {
    const data = new Float32Array(32);
    data.set(frame.viewProj, 0);
    data.set([...this.bounds.min, 0], 16);
    data.set([...this.bounds.step, 0], 20);
    data.set([0.45, 0.8, 0.35, 0], 24);
    data.set([tint, 0, 0, 0], 28);
    this.device.queue.writeBuffer(this.uniforms, 0, data);
    this.device.pushErrorScope('validation');
    this.device.pushErrorScope('out-of-memory');
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target, clearValue: clear, loadOp: 'clear', storeOp: 'store' }],
      ...(new URLSearchParams(location.search).has('nodepth') ? {} : { depthStencilAttachment: { view: this.depth.createView(), depthClearValue: 1, depthLoadOp: 'clear' as GPULoadOp, depthStoreOp: 'store' as GPUStoreOp } }),
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    if (!new URLSearchParams(location.search).has('nodraw')) for (const d of draws) pass.draw(d.triangles * 3, 1, d.firstIndex, d.level);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
    this.device.popErrorScope().then((e) => e && console.error('oom', e.message));
    this.device.popErrorScope().then((e) => e && console.error('validation', e.message));
  }

  async readback(): Promise<Uint8Array> {
    const bytesPerRow = Math.ceil((this.width * 4) / 256) * 256;
    const buffer = this.device.createBuffer({ size: bytesPerRow * this.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = this.device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: this.offscreen }, { buffer, bytesPerRow }, [this.width, this.height]);
    this.device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const mapped = new Uint8Array(buffer.getMappedRange());
    const out = new Uint8Array(this.width * this.height * 4);
    for (let y = 0; y < this.height; y++) out.set(mapped.subarray(y * bytesPerRow, y * bytesPerRow + this.width * 4), y * this.width * 4);
    buffer.unmap();
    buffer.destroy();
    return out;
  }
}
