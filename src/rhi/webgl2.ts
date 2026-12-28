// Why: the position is flipped in y and its depth moved from 0..w to -w..w so that a texture's rows,
// a fragment's `position` and a stored depth are WebGPU's; only the compile gate holds this on a real context.
//
// Buffers. A storage buffer is a data texture the draw programs read (change 0046), as X-GIS's
// `storage-data-texture.ts` makes one, with the element type the buffer carries
// (`elem`). Each buffer keeps its bytes on the host.
//
// Immediate. WebGL2 has no command buffer, so the encoder runs each command when it is recorded
// (`caps.immediate`), as X-GIS's WebGL2 encoder does. A pass is begun, drawn and ended at its
// record, and `submit` has nothing left to run. A read of a texture waits on a fence.
//
// Flat values. WebGPU takes a `flat` interstage value from the first vertex of a primitive, and
// GLSL ES 3.00 from the last. A pipeline whose vertex program declares a `flat out` draws with the
// first vertex: with `WEBGL_provoking_vertex` where the context has it, set for the pass and given
// back at its end, and otherwise through an element buffer of its own that names each triangle's
// first vertex last (`firstVertexLast`), which draws the same triangles. A line has no such form,
// since a line turned round covers other pixels at its ends, so without the extension a line
// pipeline with a flat value is refused.
//
// Binding by name. A program reads a uniform block, a texture or a data texture by the name it
// declares, which a bind group layout entry carries (`name`), and GLSL ES 3.00 fuses a texture with
// one sampler (`samplerBinding`). The pipeline gives each binding its block binding point or texture unit
// once, when it is linked; a draw binds the bind groups set on the pass to those units.

import { compile } from '../core/gl-compute.js';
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
  RhiDevice,
  RhiNativeKinds,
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
import type { FlatDraw, GL } from './webgl2/types.js';
import { GlState } from './webgl2/state.js';
import { compressionNames } from './webgl2/compression-names.js';
import { drawStateOf } from './webgl2/draw-state.js';
import { STORAGE_BUFFER, boundDataTexture } from './webgl2/data-texture.js';
import { dataTextureSize } from '../core/gl-texture-size.js';
import { GlValidation } from './webgl2/validation.js';
import { destroyGlBuffer, readGlBuffer, writeGlBuffer } from './webgl2/buffer-ops.js';
import {
  createGlTexture,
  destroyGlTexture,
  glViewOf,
  readGlTexture,
  writeGlTexture,
  type GlViews,
} from './webgl2/texture-ops.js';
import { createGlSampler } from './webgl2/sampler-ops.js';
import { FirstVertexLastBuffers } from './webgl2/first-vertex-last-buffers.js';
import { GlPipeline } from './webgl2/pipeline.js';
import { pipelineSlots } from './webgl2/pipeline-slots.js';
import { firstInstanceOf } from './webgl2/first-instance.js';
import {
  GlBuffer,
  GlTexture,
  GlView,
  GlSampler,
  GlModule,
  GlLayout,
  GlGroup,
  GlCanvas,
} from './webgl2/handles.js';
import { NO_COMPUTE, GlEncoder } from './webgl2/encoder.js';

const NO_COLOUR = `#version 300 es
precision highp float;
void main() {}
`;

function toGlClip(vertex: string): string {
  const renamed = vertex.replace(/\bvoid main\(\)/, 'void _ts_main()');
  return `${renamed}
void main() {
  _ts_main();
  gl_Position.y = -gl_Position.y;
  gl_Position.z = 2.0 * gl_Position.z - gl_Position.w;
}
`;
}

const isA = (name: string, o: object): boolean => {
  const c = (globalThis as Record<string, unknown>)[name];
  return typeof c === 'function' && o instanceof (c as new () => object);
};

class GlDevice implements RhiDevice {
  readonly backend = 'webgl2';
  readonly caps: RhiCaps;
  #state: GlState | undefined;
  #limits: Readonly<Record<string, number>> | undefined;
  readonly #canvas = new GlCanvas();
  readonly validation = new GlValidation();
  readonly #firstVertexLast = new FirstVertexLastBuffers();
  readonly #views: GlViews = new WeakMap();
  readonly #handles = new WeakMap<object, RhiBuffer | RhiTexture | RhiSampler>();

  constructor(readonly native: GL) {
    const limits = (): Readonly<Record<string, number>> => this.#limitsOf();
    this.caps = {
      compute: 'fragment-emulated',
      shaderLanguage: 'glsl-es300',
      immediate: true,
      get limits() {
        return limits();
      },
      hasFeature: (name) => this.state().extensions.has(name),
      compressionNames,
    };
  }

  state(): GlState {
    return (this.#state ??= new GlState(this.native));
  }

  #limitsOf(): Readonly<Record<string, number>> {
    if (this.#limits === undefined) {
      const gl = this.native;
      const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
      this.#limits = Object.freeze({ maxViewportDimension: Math.min(dims[0]!, dims[1]!) });
    }
    return this.#limits;
  }

  upload(b: GlBuffer, target: number): void {
    if (b.bytes === undefined || !b.staleBuffer) return;
    const gl = this.native;
    gl.bindBuffer(target, b.native!);
    gl.bufferData(target, b.bytes, gl.STATIC_DRAW);
    gl.bindBuffer(target, null);
    b.staleBuffer = false;
  }

  firstVertexLast(draw: FlatDraw): { native: WebGLBuffer; count: number } {
    return this.#firstVertexLast.of(this.native, draw);
  }

  dataTextureOf(b: GlBuffer, size?: number): WebGLTexture {
    if (b.bytes === undefined)
      throw new TypeError(
        'A storage binding on WebGL2 takes a buffer the device made: it reads the buffer as a data texture of its bytes.',
      );
    return boundDataTexture(this.native, b, size);
  }

  createBuffer(desc: RhiBufferDesc): RhiBuffer {
    const usage = new Set(desc.usage);
    if (usage.has('storage'))
      dataTextureSize(this.native, Math.ceil(desc.size / 4), STORAGE_BUFFER);
    const object = usage.has('vertex') || usage.has('index') || usage.has('uniform');
    return new GlBuffer(
      desc.size,
      usage,
      desc.elem ?? 'f32',
      new Uint8Array(desc.size),
      object ? this.native.createBuffer()! : undefined,
      object,
    );
  }

  writeBuffer(buffer: RhiBuffer, byteOffset: number, data: ArrayBuffer | ArrayBufferView): void {
    writeGlBuffer(this.native, this.validation, buffer, byteOffset, data);
  }

  readBuffer(buffer: RhiBuffer): Promise<ArrayBuffer> {
    return readGlBuffer(buffer);
  }

  destroyBuffer(buffer: RhiBuffer): void {
    destroyGlBuffer(this.native, buffer);
  }

  createTexture(desc: RhiTextureDesc): RhiTexture {
    return createGlTexture(this.native, this.#handles, desc, this.state().extensions);
  }

  writeTexture(texture: RhiTexture, data: ArrayBufferView, region: RhiTextureWrite): void {
    writeGlTexture(this.native, texture, data, region);
  }

  readTexture(
    texture: RhiTexture,
    bytesPerTexel: number,
    target?: RhiTextureTarget,
  ): Promise<Uint8Array> {
    return readGlTexture(() => this.state(), texture, bytesPerTexel, target);
  }

  destroyTexture(texture: RhiTexture): void {
    destroyGlTexture(this.native, texture);
  }

  createView(texture: RhiTexture, desc?: RhiTextureViewDesc): RhiTextureView {
    return glViewOf(this.#views, texture, desc);
  }

  currentTexture(_canvas: RhiCanvas): RhiTexture {
    const gl = this.native;
    return new GlTexture(
      undefined,
      gl.drawingBufferWidth,
      gl.drawingBufferHeight,
      'rgba8unorm',
      undefined,
      true,
    );
  }

  createSampler(desc: RhiSamplerDesc): RhiSampler {
    return createGlSampler(this.native, this.#handles, desc);
  }

  createShaderModule(code: string | object): RhiShaderModule {
    if (typeof code !== 'string')
      throw new TypeError(
        "The WebGL2 backend runs a GLSL ES 3.00 program's text; it got a module's CPU program.",
      );
    return new GlModule(code);
  }

  createBindGroupLayout(entries: readonly RhiBindLayoutEntry[]): RhiBindGroupLayout {
    return new GlLayout(entries);
  }

  createBindGroup(_layout: RhiBindGroupLayout, entries: readonly RhiBindEntry[]): RhiBindGroup {
    return new GlGroup(new Map(entries.map((e) => [e.binding, e.resource])));
  }

  createComputePipeline(): Promise<RhiComputePipeline> {
    return Promise.reject(new TypeError(NO_COMPUTE));
  }

  createRenderPipeline(desc: RhiRenderPipelineDesc): Promise<RhiRenderPipeline> {
    try {
      return Promise.resolve(this.#pipeline(desc));
    } catch (err) {
      return Promise.reject(err as Error);
    }
  }

  createRenderPipelineSync(desc: RhiRenderPipelineDesc): RhiRenderPipeline {
    return this.#pipeline(desc);
  }

  #pipeline(desc: RhiRenderPipelineDesc): GlPipeline {
    const gl = this.native;
    this.state();
    const state = drawStateOf(gl, desc, this.state().polygonOffsetClamp !== null);
    const vertex = toGlClip((desc.module as GlModule).code);
    const fragment =
      desc.fragment === undefined
        ? NO_COLOUR
        : ((desc.fragment.module ?? desc.module) as GlModule).code;
    const flat = /\bflat\s+out\b/.test(vertex);
    const topology = desc.primitive.topology;
    if (flat && this.state().provokingVertex === null && /^line/.test(topology))
      throw new TypeError(
        `${desc.label ?? 'A render pipeline'}: a flat interstage value on a ${topology} is not supported yet on the WebGL2 tier without WEBGL_provoking_vertex (Rule 11.11), and this context lacks it. WebGPU takes a flat value from the first vertex of a line and GLSL ES 3.00 from the last, and a line turned round covers other pixels at its ends.`,
      );
    const program = compile(gl, vertex, fragment, desc.label ?? 'a render pipeline');
    const slots = pipelineSlots(gl, program, desc.layouts as readonly GlLayout[]);
    return new GlPipeline(
      program,
      slots,
      state,
      gl.createVertexArray()!,
      desc.vertex.buffers,
      flat,
      firstInstanceOf(gl, program, vertex, desc.label ?? 'a render pipeline'),
    );
  }

  createCommandEncoder(): RhiCommandEncoder {
    return new GlEncoder(this);
  }

  submit(_encoders: readonly RhiCommandEncoder[]): Promise<void> {
    return Promise.resolve();
  }

  pushValidationScope(): void {
    this.validation.push();
  }

  popValidationScope(): Promise<string | null> {
    return this.validation.pop(this.native);
  }

  fromNative<K extends keyof RhiNativeKinds>(
    kind: K,
    object: object,
  ): RhiNativeKinds[K] | undefined {
    const known = this.#handles.get(object);
    const found = (h: object | undefined): RhiNativeKinds[K] | undefined =>
      h as RhiNativeKinds[K] | undefined;
    switch (kind) {
      case 'buffer':
        if (known instanceof GlBuffer) return found(known);
        if (!isA('WebGLBuffer', object)) return undefined;
        return found(
          this.#remember(object, new GlBuffer(0, new Set(), 'f32', undefined, object, false)),
        );
      case 'texture':
        if (known instanceof GlTexture) return found(known);
        if (!isA('WebGLTexture', object)) return undefined;
        return found(this.#remember(object, new GlTexture(object, 0, 0, '', undefined)));
      case 'view': {
        if (object instanceof GlView) return found(object);
        const t = this.fromNative('texture', object);
        return t === undefined ? undefined : found(this.createView(t));
      }
      case 'sampler':
        if (known instanceof GlSampler) return found(known);
        if (!isA('WebGLSampler', object)) return undefined;
        return found(this.#remember(object, new GlSampler(object)));
      case 'canvas': {
        const gl = this.native;
        return object === gl || object === gl.canvas ? found(this.#canvas) : undefined;
      }
      default:
        return undefined;
    }
  }

  #remember<H extends RhiBuffer | RhiTexture | RhiSampler>(native: object, h: H): H {
    this.#handles.set(native, h);
    return h;
  }

  toNative(h: object): object {
    if (h instanceof GlBuffer || h instanceof GlTexture || h instanceof GlSampler)
      return h.native ?? h;
    if (h instanceof GlView) return h.texture.native ?? h;
    if (h instanceof GlCanvas) return this.native;
    return h;
  }

  destroy(): void {
    (
      this.native.getExtension('WEBGL_lose_context') as { loseContext(): void } | null
    )?.loseContext();
  }
}

export function webgl2Device(gl: WebGL2RenderingContext): RhiDevice {
  return new GlDevice(gl);
}
