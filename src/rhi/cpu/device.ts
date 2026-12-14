import { isCpuProgram, type CpuProgram } from '../cpu-program.js';
import type {
  RhiBindEntry,
  RhiBindGroup,
  RhiBindGroupLayout,
  RhiBindLayoutEntry,
  RhiBuffer,
  RhiBufferDesc,
  RhiCanvas,
  RhiCaps,
  RhiCommandEncoder,
  RhiComputePipeline,
  RhiComputePipelineDesc,
  RhiDevice,
  RhiNativeKinds,
  RhiRenderPipeline,
  RhiRenderPipelineDesc,
  RhiSampler,
  RhiSamplerDesc,
  RhiShaderModule,
  RhiTexture,
  RhiTextureDesc,
  RhiTextureView,
  RhiTextureTarget,
  RhiTextureViewDesc,
  RhiTextureWrite,
} from '../rhi.js';
import { FORMATS } from './format.js';
import { CpuBuffer } from './buffer.js';
import { CpuTexture, isContext2d, CpuCanvas, present } from './canvas.js';
import { maxMipLevelCount } from './mip.js';
import { CpuView, CpuSampler, CpuModule, CpuBindLayout, CpuBindGroup } from './handles.js';
import { stageOf } from './stage.js';
import { CpuComputePipeline, CpuRenderPipeline } from './pipelines.js';
import { CpuComputePassImpl } from './compute-pass.js';
import { CpuRenderPass } from './render-pass.js';
import { CpuEncoder } from './encoder.js';

export const LIMITS: Readonly<Record<string, number>> = Object.freeze({
  maxTextureDimension1D: 8192,
  maxTextureDimension2D: 8192,
  maxTextureDimension3D: 2048,
  maxTextureArrayLayers: 256,
  maxBindGroups: 4,
  maxBindingsPerBindGroup: 1000,
  maxUniformBufferBindingSize: 65536,
  maxStorageBufferBindingSize: 134217728,
  maxBufferSize: 268435456,
  maxVertexBuffers: 8,
  maxVertexAttributes: 16,
  maxVertexBufferArrayStride: 2048,
  maxColorAttachments: 8,
  maxComputeWorkgroupStorageSize: 16384,
  maxComputeInvocationsPerWorkgroup: 256,
  maxComputeWorkgroupSizeX: 256,
  maxComputeWorkgroupSizeY: 256,
  maxComputeWorkgroupSizeZ: 64,
  maxComputeWorkgroupsPerDimension: 65535,
});

function refusalOf(desc: RhiRenderPipelineDesc): string | undefined {
  if (desc.primitive.topology !== 'triangle-list') return `a "${desc.primitive.topology}" topology`;
  if (desc.depthStencil !== undefined) return 'a depth or stencil test';
  if (desc.multisample.count !== 1) return 'multisampling';
  for (const t of desc.fragment?.targets ?? []) {
    if (t.blend !== undefined) return 'blending';
    const f = FORMATS[t.format];
    if (f === undefined || f.channels.length === 0) return `a "${t.format}" colour target`;
  }
  return undefined;
}

class CpuDevice implements RhiDevice {
  readonly backend = 'cpu';
  readonly native = null;
  readonly caps: RhiCaps = {
    compute: 'native',
    shaderLanguage: 'cpu',
    immediate: false,
    limits: LIMITS,
    hasFeature: () => false,
  };
  readonly #scopes: (string | null)[] = [];
  readonly #canvases = new WeakMap<object, CpuCanvas>();

  #fail(message: string): never {
    if (this.#scopes.length > 0 && this.#scopes[this.#scopes.length - 1] === null)
      this.#scopes[this.#scopes.length - 1] = message;
    throw new TypeError(message);
  }

  createBuffer(desc: RhiBufferDesc): RhiBuffer {
    if (!Number.isInteger(desc.size) || desc.size < 0)
      this.#fail(`createBuffer: the size ${desc.size} is not a whole number of bytes.`);
    return new CpuBuffer(desc.size, desc.usage);
  }
  writeBuffer(buffer: RhiBuffer, byteOffset: number, data: ArrayBuffer | ArrayBufferView): void {
    const b = buffer as CpuBuffer;
    const bytes = ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : new Uint8Array(data);
    if (byteOffset + bytes.length > b.size)
      this.#fail(
        `writeBuffer: ${bytes.length} bytes at ${byteOffset} do not fit a buffer of ${b.size}.`,
      );
    b.bytes.set(bytes, byteOffset);
  }
  readBuffer(buffer: RhiBuffer): Promise<ArrayBuffer> {
    const b = buffer as CpuBuffer;
    if (b.destroyed) return Promise.reject(new TypeError('readBuffer: the buffer was destroyed.'));
    return Promise.resolve(b.bytes.slice().buffer);
  }
  destroyBuffer(buffer: RhiBuffer): void {
    (buffer as CpuBuffer).destroyed = true;
  }

  createTexture(desc: RhiTextureDesc): RhiTexture {
    if ((desc.sampleCount ?? 1) !== 1)
      this.#fail('A multisampled texture is not supported yet on the CPU tier (Rule 11.7).');
    const [width, height, layers] = desc.size;
    const count = desc.mipLevelCount ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > maxMipLevelCount(width, height))
      this.#fail(
        `createTexture: mipLevelCount ${count} is outside 1..${maxMipLevelCount(width, height)} for a ${width}x${height} texture.`,
      );
    if (count > 1 && (layers !== 1 || desc.dimension === '3d'))
      this.#fail(
        'A layered or 3D texture with more than one mip level is not supported yet on the CPU tier.',
      );
    return new CpuTexture(width, height, layers, desc.format, undefined, count);
  }
  #level(t: CpuTexture, level: number, what: string): void {
    if (!Number.isInteger(level) || level < 0 || level >= t.mipLevelCount)
      this.#fail(`${what}: mip level ${level} is outside a texture of ${t.mipLevelCount} levels.`);
  }
  #layer(t: CpuTexture, layer: number, what: string): void {
    if (!Number.isInteger(layer) || layer < 0 || layer >= t.layers)
      this.#fail(`${what}: layer ${layer} is outside a texture of ${t.layers} layers.`);
  }
  writeTexture(texture: RhiTexture, data: ArrayBufferView, region: RhiTextureWrite): void {
    const t = texture as CpuTexture;
    const { bytesPerRow, width, height, mipLevel = 0, layer = 0, origin = [0, 0] } = region;
    const [x, y] = origin;
    this.#level(t, mipLevel, 'writeTexture');
    this.#layer(t, layer, 'writeTexture');
    const levelWidth = t.levelWidth(mipLevel);
    const levelHeight = t.levelHeight(mipLevel);
    if (!Number.isInteger(x!) || !Number.isInteger(y!) || x! < 0 || y! < 0)
      throw new TypeError(
        `writeTexture: the origin ${x}, ${y} is not a pair of whole numbers from 0.`,
      );
    if (width < 1 || height < 1)
      throw new TypeError(`writeTexture: the region size ${width}x${height} is smaller than 1x1.`);
    if (x! + width > levelWidth || y! + height > levelHeight)
      throw new TypeError(
        `writeTexture: the region ${x}, ${y}, ${width}x${height} is outside level ${mipLevel}, which is ${levelWidth}x${levelHeight}.`,
      );
    const src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const texelBytes = t.kind.bytes;
    const row = width * texelBytes;
    const base = t.levelOffsets[mipLevel]! + layer * levelWidth * levelHeight * texelBytes;
    const stride = levelWidth * texelBytes;
    for (let r = 0; r < height; r++)
      t.bytes.set(
        src.subarray(r * bytesPerRow, r * bytesPerRow + row),
        base + (y! + r) * stride + x! * texelBytes,
      );
  }
  readTexture(
    texture: RhiTexture,
    bytesPerTexel: number,
    target: RhiTextureTarget = {},
  ): Promise<Uint8Array> {
    const t = texture as CpuTexture;
    const { mipLevel = 0, layer = 0 } = target;
    if (!Number.isInteger(mipLevel) || mipLevel < 0 || mipLevel >= t.mipLevelCount)
      return Promise.reject(
        new TypeError(
          `readTexture: mip level ${mipLevel} is outside a texture of ${t.mipLevelCount} levels.`,
        ),
      );
    if (!Number.isInteger(layer) || layer < 0 || layer >= t.layers)
      return Promise.reject(
        new TypeError(`readTexture: layer ${layer} is outside a texture of ${t.layers} layers.`),
      );
    if (bytesPerTexel !== t.kind.bytes)
      return Promise.reject(
        new TypeError(
          `readTexture: a "${t.format}" texel is ${t.kind.bytes} bytes, not ${bytesPerTexel}.`,
        ),
      );
    const size = t.levelWidth(mipLevel) * t.levelHeight(mipLevel) * t.kind.bytes;
    const start = t.levelOffsets[mipLevel]! + layer * size;
    return Promise.resolve(t.bytes.slice(start, start + size));
  }
  destroyTexture(texture: RhiTexture): void {
    (texture as CpuTexture).destroyed = true;
  }
  createView(texture: RhiTexture, desc: RhiTextureViewDesc = {}): RhiTextureView {
    const t = texture as CpuTexture;
    const base = desc.baseMipLevel ?? 0;
    const count = desc.mipLevelCount ?? t.mipLevelCount - base;
    if (!Number.isInteger(base) || !Number.isInteger(count) || base < 0 || count < 1)
      this.#fail(`createView: the mip range ${base}+${count} is not valid.`);
    if (base + count > t.mipLevelCount)
      this.#fail(
        `createView: the mip range ${base}+${count} is outside a texture of ${t.mipLevelCount} levels.`,
      );
    return new CpuView(t, desc);
  }
  currentTexture(canvas: RhiCanvas): RhiTexture {
    const c = canvas as CpuCanvas;
    const { width, height } = c.context.canvas;
    if (c.texture === undefined || c.texture.width !== width || c.texture.height !== height)
      c.texture = new CpuTexture(width, height, 1, 'rgba8unorm', c);
    return c.texture;
  }

  createSampler(desc: RhiSamplerDesc): RhiSampler {
    const min = desc.lodMinClamp ?? 0;
    const max = desc.lodMaxClamp ?? 32;
    if (!(min >= 0) || !(max >= 0) || min > max)
      this.#fail(`createSampler: the lod clamps ${min}..${max} are not a range from 0.`);
    return new CpuSampler(desc);
  }
  createShaderModule(code: string | CpuProgram): RhiShaderModule {
    if (!isCpuProgram(code))
      this.#fail(
        "The CPU backend runs a module's CPU program (change 0120, O2), not shader text; it got a string.",
      );
    return new CpuModule(code);
  }
  createBindGroupLayout(entries: readonly RhiBindLayoutEntry[]): RhiBindGroupLayout {
    for (const e of entries)
      if (!('buffer' in e))
        this.#fail(
          `The CPU backend binds buffers only; binding ${e.binding}${e.label !== undefined ? ` ("${e.label}")` : ''} is a texture or a sampler, which the CPU tier does not support yet (Rule 8.24, Rule 11.7).`,
        );
    return new CpuBindLayout(entries);
  }
  createBindGroup(layout: RhiBindGroupLayout, entries: readonly RhiBindEntry[]): RhiBindGroup {
    for (const e of entries)
      if (!('buffer' in e.resource))
        this.#fail(`The CPU backend binds buffers only; binding ${e.binding} is not a buffer.`);
    return new CpuBindGroup(layout as CpuBindLayout, entries);
  }
  createComputePipeline(desc: RhiComputePipelineDesc): Promise<RhiComputePipeline> {
    try {
      return Promise.resolve(
        new CpuComputePipeline(
          stageOf(desc.module, desc.entryPoint, 'compute', desc.constants),
          desc.layouts,
        ),
      );
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }
  createRenderPipeline(desc: RhiRenderPipelineDesc): Promise<RhiRenderPipeline> {
    try {
      const why = refusalOf(desc);
      if (why !== undefined)
        throw new TypeError(
          `The CPU tier does not support ${why} yet in ${desc.label ?? 'the render pipeline'} (Rule 11.7).`,
        );
      const vertex = stageOf(desc.module, desc.vertex.entryPoint, 'vertex', desc.constants);
      const fragment =
        desc.fragment === undefined
          ? undefined
          : stageOf(
              desc.fragment.module ?? desc.module,
              desc.fragment.entryPoint,
              'fragment',
              desc.constants,
            );
      return Promise.resolve(new CpuRenderPipeline(vertex, fragment, desc));
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }

  readonly #drawn = new Set<CpuCanvas>();
  createCommandEncoder(): RhiCommandEncoder {
    return new CpuEncoder(this.#drawn);
  }
  submit(encoders: readonly RhiCommandEncoder[]): Promise<void> {
    try {
      for (const e of encoders) for (const c of (e as CpuEncoder).commands) c();
    } catch (err) {
      this.#drawn.clear();
      if (this.#scopes.length > 0 && this.#scopes[this.#scopes.length - 1] === null)
        this.#scopes[this.#scopes.length - 1] = err instanceof Error ? err.message : String(err);
      return Promise.reject(err as Error);
    }
    for (const canvas of this.#drawn) present(canvas);
    this.#drawn.clear();
    return Promise.resolve();
  }
  pushValidationScope(): void {
    this.#scopes.push(null);
  }
  popValidationScope(): Promise<string | null> {
    return Promise.resolve(this.#scopes.pop() ?? null);
  }

  fromNative<K extends keyof RhiNativeKinds>(
    kind: K,
    native: object,
  ): RhiNativeKinds[K] | undefined {
    const is: Record<keyof RhiNativeKinds, (v: object) => boolean> = {
      buffer: (v) => v instanceof CpuBuffer,
      texture: (v) => v instanceof CpuTexture,
      view: (v) => v instanceof CpuView,
      sampler: (v) => v instanceof CpuSampler,
      canvas: (v) => v instanceof CpuCanvas,
      encoder: (v) => v instanceof CpuEncoder,
      'compute-pass': (v) => v instanceof CpuComputePassImpl,
      'render-pass': (v) => v instanceof CpuRenderPass,
    };
    if (is[kind](native)) return native as RhiNativeKinds[K];
    if (kind === 'canvas' && isContext2d(native)) {
      let c = this.#canvases.get(native);
      if (c === undefined) this.#canvases.set(native, (c = new CpuCanvas(native)));
      return c as unknown as RhiNativeKinds[K];
    }
    return undefined;
  }
  toNative(handle: object): object {
    return handle instanceof CpuCanvas ? handle.context : handle;
  }
  destroy(): void {}
}

export function cpuDevice(): RhiDevice {
  return new CpuDevice();
}
