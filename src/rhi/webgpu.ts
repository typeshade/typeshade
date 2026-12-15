// The WebGPU backend of the render hardware interface (change 0120, M1): `RhiDevice` over a
// `GPUDevice`. Each handle but the command encoder is the native object itself, so an escape
// hatch (Rule 11.17) gives the host the object the runtime binds, and a host's own object is a
// handle with no copy. The slice of WebGPU it calls is spelled here, so the package needs no
// `@webgpu/types` (tsconfig.json's `types: []`, which keeps the published declarations free of
// any ambient dependency).

import { copyLimits } from '../core/device-limits.js';
import type { Adapter, Buffer, CommandEncoder, Device, Queue } from './webgpu/types.js';
import { depthStencilOf, multisampleOf } from './webgpu/pipeline-state.js';
import * as textureOps from './webgpu/texture-ops.js';
import type {
  RhiBindEntry,
  RhiBindGroup,
  RhiBindGroupLayout,
  RhiBindLayoutEntry,
  RhiBuffer,
  RhiBufferDesc,
  RhiBufferUsage,
  RhiCanvas,
  RhiCaps,
  RhiCommandEncoder,
  RhiComputePass,
  RhiComputePipeline,
  RhiComputePipelineDesc,
  RhiDevice,
  RhiNativeKinds,
  RhiRenderPass,
  RhiRenderPassDesc,
  RhiRenderPipeline,
  RhiRenderPipelineDesc,
  RhiSampler,
  RhiSamplerDesc,
  RhiShaderModule,
  RhiTexture,
  RhiTextureTarget,
  RhiTextureWrite,
  RhiTextureDesc,
  RhiTextureView,
  RhiTextureViewDesc,
} from './rhi.js';

/** `GPUBufferUsage`. */
export const BUFFER = {
  MAP_READ: 0x0001,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  INDEX: 0x0010,
  VERTEX: 0x0020,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
  INDIRECT: 0x0100,
} as const;

/** `GPUTextureUsage`. */
export const TEXTURE = {
  COPY_SRC: 0x01,
  COPY_DST: 0x02,
  TEXTURE_BINDING: 0x04,
  STORAGE_BINDING: 0x08,
  RENDER_ATTACHMENT: 0x10,
} as const;

/** `GPUMapMode.READ`. */
export const MAP_READ = 0x0001;

/** The `GPUBufferUsage` flag of each of the RHI's buffer usage names. */
const BUFFER_USAGE: Readonly<Record<RhiBufferUsage, number>> = {
  'map-read': BUFFER.MAP_READ,
  'copy-src': BUFFER.COPY_SRC,
  'copy-dst': BUFFER.COPY_DST,
  index: BUFFER.INDEX,
  vertex: BUFFER.VERTEX,
  uniform: BUFFER.UNIFORM,
  storage: BUFFER.STORAGE,
  indirect: BUFFER.INDIRECT,
};

const flags = <K extends string>(table: Readonly<Record<K, number>>, names: readonly K[]): number =>
  names.reduce((bits, n) => bits | table[n], 0);

/** `navigator.gpu`, where there is one. */
export function gpuOf(): { requestAdapter(o?: object): Promise<Adapter | null> } | undefined {
  return (
    globalThis as { navigator?: { gpu?: { requestAdapter(o?: object): Promise<Adapter | null> } } }
  ).navigator?.gpu;
}

/** The handle of a native object: the WebGPU backend's handles are the native objects. */
const handle = <H>(native: object): H => native as unknown as H;
/** The native object of a handle. */
const native = <N>(h: object): N => h as unknown as N;

/** The one handle that wraps its native object: the encoder, whose commands the device finishes
 *  at the submit. */
class WebGpuEncoder implements RhiCommandEncoder {
  constructor(readonly native: CommandEncoder) {}

  beginRenderPass(desc: RhiRenderPassDesc): RhiRenderPass {
    const d = desc.depthStencilAttachment;
    return handle(
      this.native.beginRenderPass({
        colorAttachments: desc.colorAttachments.map((c) => ({
          view: native(c.view),
          loadOp: c.loadOp,
          storeOp: c.storeOp,
          clearValue: c.clearValue,
        })),
        ...(d !== undefined ? { depthStencilAttachment: { ...d, view: native(d.view) } } : {}),
      }),
    );
  }

  beginComputePass(): RhiComputePass {
    return handle(this.native.beginComputePass());
  }

  copyBufferToBuffer(
    src: RhiBuffer,
    srcOffset: number,
    dst: RhiBuffer,
    dstOffset: number,
    size: number,
  ): void {
    this.native.copyBufferToBuffer(native(src), srcOffset, native(dst), dstOffset, size);
  }
}

/** Whether `o` has a function named `name`. */
const has = (o: object, name: string): boolean =>
  typeof (o as Record<string, unknown>)[name] === 'function';

/** What makes a native object each kind `fromNative` takes. */
const IS: { readonly [K in keyof RhiNativeKinds]: (o: object) => boolean } = {
  buffer: (o) => 'mapAsync' in o && 'getMappedRange' in o,
  texture: (o) => 'createView' in o,
  view: () => true,
  sampler: () => true,
  canvas: (o) => 'getCurrentTexture' in o,
  encoder: (o) => o instanceof WebGpuEncoder || has(o, 'finish'),
  'compute-pass': (o) => 'dispatchWorkgroups' in o,
  'render-pass': (o) => has(o, 'setPipeline') && has(o, 'draw'),
};

class WebGpuDevice implements RhiDevice {
  readonly backend = 'webgpu';
  readonly caps: RhiCaps;

  constructor(readonly native: Device) {
    const gpu = native;
    this.caps = {
      compute: 'native',
      shaderLanguage: 'wgsl',
      immediate: false,
      get limits() {
        return copyLimits(gpu.limits);
      },
      hasFeature: (name) => gpu.features.has(name),
    };
  }

  createBuffer(desc: RhiBufferDesc): RhiBuffer {
    return handle(
      this.native.createBuffer({ size: desc.size, usage: flags(BUFFER_USAGE, desc.usage) }),
    );
  }

  writeBuffer(buffer: RhiBuffer, byteOffset: number, data: ArrayBuffer | ArrayBufferView): void {
    this.native.queue.writeBuffer(native(buffer), byteOffset, data);
  }

  async readBuffer(buffer: RhiBuffer): Promise<ArrayBuffer> {
    const b = native<Buffer>(buffer);
    await b.mapAsync(MAP_READ);
    const bytes = b.getMappedRange().slice(0);
    b.unmap();
    return bytes;
  }

  destroyBuffer(buffer: RhiBuffer): void {
    native<Buffer>(buffer).destroy();
  }

  createTexture(desc: RhiTextureDesc): RhiTexture {
    return textureOps.createTexture(this.native, desc);
  }

  writeTexture(texture: RhiTexture, data: ArrayBufferView, region: RhiTextureWrite): void {
    textureOps.writeTexture(this.native, texture, data, region);
  }

  readTexture(
    texture: RhiTexture,
    bytesPerTexel: number,
    target?: RhiTextureTarget,
  ): Promise<Uint8Array> {
    return textureOps.readTexture(this.native, texture, bytesPerTexel, target);
  }

  destroyTexture(texture: RhiTexture): void {
    textureOps.destroyTexture(texture);
  }

  createView(texture: RhiTexture, desc?: RhiTextureViewDesc): RhiTextureView {
    return textureOps.createView(texture, desc);
  }

  currentTexture(canvas: RhiCanvas): RhiTexture {
    return handle(native<{ getCurrentTexture(): object }>(canvas).getCurrentTexture());
  }

  createSampler(desc: RhiSamplerDesc): RhiSampler {
    return textureOps.createSampler(this.native, desc);
  }

  createShaderModule(code: string | object): RhiShaderModule {
    if (typeof code !== 'string')
      throw new TypeError("The WebGPU backend runs WGSL text; it got a module's CPU program.");
    return handle(this.native.createShaderModule({ code }));
  }

  createBindGroupLayout(entries: readonly RhiBindLayoutEntry[]): RhiBindGroupLayout {
    // The names a backend that binds by name reads are no WebGPU members.
    return handle(
      this.native.createBindGroupLayout({
        entries: entries.map(({ name: _n, label: _l, samplerBinding: _s, ...entry }) => entry),
      }),
    );
  }

  createBindGroup(layout: RhiBindGroupLayout, entries: readonly RhiBindEntry[]): RhiBindGroup {
    return handle(
      this.native.createBindGroup({
        layout: native(layout),
        entries: entries.map(({ binding, resource: r }) => ({
          binding,
          resource:
            'buffer' in r
              ? { buffer: native(r.buffer), ...(r.size !== undefined ? { size: r.size } : {}) }
              : 'view' in r
                ? native(r.view)
                : 'sampler' in r
                  ? native(r.sampler)
                  : r.native,
        })),
      }),
    );
  }

  #layout(layouts: readonly RhiBindGroupLayout[]): object {
    return this.native.createPipelineLayout({ bindGroupLayouts: layouts.map((l) => native(l)) });
  }

  async createComputePipeline(desc: RhiComputePipelineDesc): Promise<RhiComputePipeline> {
    const descriptor = {
      layout: this.#layout(desc.layouts),
      compute: {
        module: native(desc.module),
        entryPoint: desc.entryPoint,
        ...(desc.constants !== undefined ? { constants: desc.constants } : {}),
      },
    };
    // The asynchronous form where the device has it: Chrome compiles a synchronous pipeline on its
    // GPU process's main thread (`docs/hardware-notes.md`). The call layer always took a device
    // that offers only the synchronous one.
    const d = this.native as Partial<Pick<Device, 'createComputePipelineAsync'>> & Device;
    return handle(
      typeof d.createComputePipelineAsync === 'function'
        ? await d.createComputePipelineAsync(descriptor)
        : d.createComputePipeline!(descriptor),
    );
  }

  #renderPipelineDescriptor(desc: RhiRenderPipelineDesc): object {
    const module = native(desc.module);
    // Every stage is made with the same values: WebGPU takes a name any stage's module declares,
    // whether or not that stage's entry reads it.
    const stage = desc.constants === undefined ? {} : { constants: desc.constants };
    const { vertex, fragment, primitive, depthStencil } = desc;
    return {
      layout: this.#layout(desc.layouts),
      vertex: { module, entryPoint: vertex.entryPoint, buffers: vertex.buffers, ...stage },
      ...(fragment !== undefined
        ? {
            fragment: {
              module: fragment.module === undefined ? module : native(fragment.module),
              entryPoint: fragment.entryPoint,
              targets: fragment.targets,
              ...stage,
            },
          }
        : {}),
      primitive: {
        topology: primitive.topology,
        cullMode: primitive.cullMode,
        frontFace: primitive.frontFace,
      },
      ...(depthStencil !== undefined ? { depthStencil: depthStencilOf(depthStencil) } : {}),
      ...multisampleOf(desc.multisample),
    };
  }

  async createRenderPipeline(desc: RhiRenderPipelineDesc): Promise<RhiRenderPipeline> {
    return handle(
      await this.native.createRenderPipelineAsync(this.#renderPipelineDescriptor(desc)),
    );
  }

  createRenderPipelineSync(desc: RhiRenderPipelineDesc): RhiRenderPipeline {
    const make = this.native.createRenderPipeline;
    if (make === undefined)
      throw new TypeError('This WebGPU device has no synchronous createRenderPipeline.');
    return handle(make.call(this.native, this.#renderPipelineDescriptor(desc)));
  }

  createCommandEncoder(): RhiCommandEncoder {
    return new WebGpuEncoder(this.native.createCommandEncoder());
  }

  submit(encoders: readonly RhiCommandEncoder[]): Promise<void> {
    this.native.queue.submit(encoders.map((e) => (e as WebGpuEncoder).native.finish()));
    // A stand-in device may offer no `onSubmittedWorkDone`; a mapping of a buffer the work wrote
    // still waits for the work.
    const queue = this.native.queue as Partial<Queue>;
    return typeof queue.onSubmittedWorkDone === 'function'
      ? queue.onSubmittedWorkDone.call(this.native.queue)
      : Promise.resolve();
  }

  pushValidationScope(): void {
    this.native.pushErrorScope('validation');
  }

  async popValidationScope(): Promise<string | null> {
    const e = await this.native.popErrorScope();
    return e === null ? null : e.message;
  }

  fromNative<K extends keyof RhiNativeKinds>(
    kind: K,
    object: object,
  ): RhiNativeKinds[K] | undefined {
    if (!IS[kind](object)) return undefined;
    if (kind === 'encoder' && !(object instanceof WebGpuEncoder))
      return new WebGpuEncoder(object as CommandEncoder) as unknown as RhiNativeKinds[K];
    return handle(object);
  }

  toNative(h: object): object {
    return h instanceof WebGpuEncoder ? h.native : h;
  }

  destroy(): void {
    this.native.destroy?.();
  }
}

/** The RHI device over a `GPUDevice`. It holds nothing but the device, so two of one device are
 *  interchangeable: their handles are the same native objects. */
export function webgpuDevice(device: object): RhiDevice {
  return new WebGpuDevice(device as Device);
}
