import type {
  RhiBindEntry,
  RhiBindLayoutEntry,
  RhiBuffer,
  RhiBufferDesc,
  RhiCommandEncoder,
  RhiDevice,
  RhiRenderPass,
  RhiRenderPassDesc,
  RhiRenderPipelineDesc,
  RhiTexture,
  RhiSamplerDesc,
  RhiTextureDesc,
  RhiTextureTarget,
  RhiTextureViewDesc,
  RhiTextureWrite,
} from './rhi.js';

export interface RecordingOptions {
  readonly viewportLimit?: number;
  readonly features?: readonly string[];
  readonly inactive?: readonly number[];
  readonly rejectPipelines?: number;
}

export interface Recording {
  readonly rhi: RhiDevice;
  readonly log: string[];
  readonly layouts: RhiBindLayoutEntry[][];
  readonly bindGroups: RhiBindEntry[][];
  readonly buffers: RhiBuffer[];
  readonly textures: RhiTexture[];
  readonly textureDescs: RhiTextureDesc[];
  readonly bufferDescs: RhiBufferDesc[];
  readonly writes: { readonly buffer: RhiBuffer; readonly bytes: Uint8Array }[];
  readonly textureWrites: {
    readonly texture: RhiTexture;
    readonly bytes: Uint8Array;
    readonly mipLevel: number;
    readonly layer: number;
    readonly region: RhiTextureWrite;
  }[];
  readonly reads: {
    readonly texture: RhiTexture;
    readonly bytesPerTexel: number;
    readonly mipLevel: number;
    readonly layer: number;
  }[];
  readonly passes: RhiRenderPass[];
  readonly passDescs: RhiRenderPassDesc[];
  pipelines: number;
}

const bytesOf = (data: ArrayBuffer | ArrayBufferView): Uint8Array =>
  ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
    : new Uint8Array(data.slice(0));

export function recordingRhi(options: RecordingOptions = {}): Recording {
  const log: string[] = [];
  const ids = new WeakMap<object, number>();
  let next = 0;
  const id = (o: object): string => {
    if (!ids.has(o)) ids.set(o, next++);
    return `#${ids.get(o)}`;
  };
  const rec: Recording = {
    rhi: undefined as unknown as RhiDevice,
    log,
    layouts: [],
    bindGroups: [],
    buffers: [],
    textures: [],
    textureDescs: [],
    bufferDescs: [],
    writes: [],
    textureWrites: [],
    reads: [],
    passes: [],
    passDescs: [],
    pipelines: 0,
  };
  const handle = <K extends string>(kind: K, extra: object = {}) => ({ __rhi: kind, ...extra });
  const pass = (): RhiRenderPass => {
    const call =
      (name: string) =>
      (...args: unknown[]): void => {
        log.push(
          `${name}(${args
            .map((a) =>
              typeof a === 'object' && a !== null && '__rhi' in a
                ? `${(a as { __rhi: string }).__rhi}${id(a)}`
                : Array.isArray(a)
                  ? `[${a.join(',')}]`
                  : String(a),
            )
            .join(',')})`,
        );
      };
    const p = {
      setPipeline: call('setPipeline'),
      setBindGroup: call('setBindGroup'),
      setVertexBuffer: call('setVertexBuffer'),
      setIndexBuffer: call('setIndexBuffer'),
      draw: call('draw'),
      drawIndexed: call('drawIndexed'),
      drawIndirect: call('drawIndirect'),
      drawIndexedIndirect: call('drawIndexedIndirect'),
      setViewport: call('setViewport'),
      setScissorRect: call('setScissorRect'),
      setBlendConstant: call('setBlendConstant'),
      setStencilReference: call('setStencilReference'),
      end: call('end'),
    };
    rec.passes.push(p);
    return p;
  };
  const rhi = {
    backend: 'webgl2',
    native: null,
    caps: {
      compute: 'fragment-emulated',
      shaderLanguage: 'glsl-es300',
      immediate: true,
      limits: { maxViewportDimension: options.viewportLimit ?? 8192 },
      hasFeature: (name: string) => options.features?.includes(name) ?? false,
    },
    createBuffer(desc: RhiBufferDesc) {
      const b = handle('buffer', { size: desc.size }) as unknown as RhiBuffer;
      rec.buffers.push(b);
      rec.bufferDescs.push(desc);
      log.push(`createBuffer${id(b)}(${desc.size},${desc.usage.join('|')})`);
      return b;
    },
    writeBuffer(buffer: RhiBuffer, byteOffset: number, data: ArrayBuffer | ArrayBufferView) {
      rec.writes.push({ buffer, bytes: bytesOf(data) });
      log.push(`writeBuffer${id(buffer)}(${byteOffset})`);
    },
    readBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    destroyBuffer(b: RhiBuffer) {
      log.push(`destroyBuffer${id(b)}`);
    },
    createTexture(desc: RhiTextureDesc) {
      const [width, height, layers = 1] = desc.size;
      const t = handle('texture', {
        width,
        height,
        layers,
        format: desc.format,
        mipLevelCount: desc.mipLevelCount ?? 1,
      }) as unknown as RhiTexture;
      rec.textures.push(t);
      rec.textureDescs.push(desc);
      log.push(`createTexture${id(t)}(${width}x${height},${desc.format})`);
      return t;
    },
    writeTexture(t: RhiTexture, data: ArrayBufferView, region: RhiTextureWrite) {
      const { mipLevel = 0, layer = 0 } = region;
      rec.textureWrites.push({ texture: t, bytes: bytesOf(data), mipLevel, layer, region });
      log.push(`writeTexture${id(t)}`);
    },
    readTexture(t: RhiTexture, bytesPerTexel: number, target: RhiTextureTarget = {}) {
      const { mipLevel = 0, layer = 0 } = target;
      rec.reads.push({ texture: t, bytesPerTexel, mipLevel, layer });
      log.push(`readTexture${id(t)}`);
      return Promise.resolve(
        new Uint8Array(
          Math.max(1, t.width >> mipLevel) * Math.max(1, t.height >> mipLevel) * bytesPerTexel,
        ),
      );
    },
    destroyTexture(t: RhiTexture) {
      log.push(`destroyTexture${id(t)}`);
    },
    createView: (t: RhiTexture, desc?: RhiTextureViewDesc) => handle('view', { of: t, desc }),
    currentTexture: () =>
      handle('texture', { width: 1, height: 1, format: 'rgba8unorm', mipLevelCount: 1 }),
    createSampler: (desc: RhiSamplerDesc) => handle('sampler', { desc }),
    createShaderModule: () => handle('module'),
    createBindGroupLayout(entries: readonly RhiBindLayoutEntry[]) {
      rec.layouts.push([...entries]);
      return handle('bindlayout', { entries });
    },
    createBindGroup(_layout: object, entries: readonly RhiBindEntry[]) {
      rec.bindGroups.push([...entries]);
      return handle('bindgroup');
    },
    createComputePipeline: () => Promise.reject(new Error('no compute')),
    createRenderPipeline(desc: RhiRenderPipelineDesc) {
      rec.pipelines++;
      log.push('createRenderPipeline');
      if (rec.pipelines <= (options.rejectPipelines ?? 0))
        return Promise.reject(new Error('the device refused the pipeline'));
      const layout = desc.layouts[0] as unknown as { entries: readonly RhiBindLayoutEntry[] };
      const read = layout.entries
        .map((e) => e.binding)
        .filter((b) => !(options.inactive ?? []).includes(b));
      return Promise.resolve(handle('pipeline', { slots: [read.map((binding) => ({ binding }))] }));
    },
    createRenderPipelineSync(desc: RhiRenderPipelineDesc) {
      rec.pipelines++;
      log.push('createRenderPipelineSync');
      const layout = desc.layouts[0] as unknown as { entries: readonly RhiBindLayoutEntry[] };
      return handle('pipeline', { slots: [layout.entries.map((e) => ({ binding: e.binding }))] });
    },
    createCommandEncoder: (): RhiCommandEncoder => ({
      beginRenderPass: (desc: RhiRenderPassDesc) => {
        rec.passDescs.push(desc);
        log.push('beginRenderPass');
        return pass();
      },
      beginComputePass: () => {
        throw new Error('no compute');
      },
      copyBufferToBuffer: () => undefined,
    }),
    submit() {
      log.push('submit');
      return Promise.resolve();
    },
    pushValidationScope: () => undefined,
    popValidationScope: () => Promise.resolve(null),
    fromNative: (kind: string, native: object) =>
      (native as { __rhi?: string }).__rhi === kind ? native : undefined,
    toNative: (h: object) => h,
    destroy: () => undefined,
  };
  return Object.assign(rec, { rhi: rhi as unknown as RhiDevice });
}
