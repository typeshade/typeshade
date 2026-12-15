interface PipelineDescriptor {
  readonly vertex?: { readonly constants?: Record<string, number> };
  readonly fragment?: { readonly constants?: Record<string, number> };
  readonly compute?: { readonly constants?: Record<string, number> };
}

export interface FakeEncoder {
  readonly effects: (() => void)[];
}

export function fakeDevice(
  features: string[] = [],
  limits: {
    maxComputeInvocationsPerWorkgroup?: number;
    maxComputeWorkgroupSizeX?: number;
    maxComputeWorkgroupSizeY?: number;
    maxComputeWorkgroupSizeZ?: number;
    maxTextureDimension2D?: number;
    maxStorageBufferBindingSize?: number;
  } = {},
) {
  const made: Record<string, number> = {};
  const count = (k: string): void => {
    made[k] = (made[k] ?? 0) + 1;
  };
  const layouts: object[] = [];
  const modules: string[] = [];
  const groups: { entries: { binding: number; resource: { size?: number } }[] }[] = [];
  const commands: string[] = [];
  const drawCalls: (string | number)[][] = [];
  const indirectBuffers: unknown[] = [];
  const pipelines: { kind: 'compute' | 'render'; descriptor: PipelineDescriptor }[] = [];
  const passes: Record<string, unknown>[] = [];
  const submitted: FakeEncoder[] = [];
  let texels: Uint8Array = new Uint8Array(0);
  const copies: { aspect?: string; bytesPerRow: number; size: readonly number[] }[] = [];
  const uploaded = { bytes: 0 };
  const textureWrites: {
    destination: object;
    bytes: number;
    layout: object;
    size: readonly number[];
  }[] = [];
  let consoleWords: readonly Uint32Array[] = [];
  let copied = 0;
  const buffer = (d: { size: number; usage: number }) => {
    count('buffer');
    const bytes = new ArrayBuffer(d.size);
    const b = {
      size: d.size,
      usage: d.usage,
      bytes,
      words: undefined as Uint32Array | undefined,
      async mapAsync() {
        if (b.words !== undefined && d.usage & 0x1)
          new Uint32Array(bytes).set(b.words.subarray(0, d.size / 4));
      },
      getMappedRange: () => bytes,
      unmap() {},
      destroy() {},
    };
    return b;
  };
  const show = (v: unknown): string =>
    Array.isArray(v) || ArrayBuffer.isView(v)
      ? Array.from(v as ArrayLike<number>).join(',')
      : String(v);
  const call =
    (name: string) =>
    (...args: unknown[]) =>
      commands.push([name, ...args.map(show)].join(' '));
  const pass = {
    setViewport: call('setViewport'),
    setScissorRect: call('setScissorRect'),
    setBlendConstant: call('setBlendConstant'),
    setStencilReference: call('setStencilReference'),
    setPipeline: () => commands.push('setPipeline'),
    setBindGroup: (i: number) => commands.push(`setBindGroup ${i}`),
    setVertexBuffer: () => commands.push('setVertexBuffer'),
    setIndexBuffer: () => commands.push('setIndexBuffer'),
    dispatchWorkgroups: (x: number, y: number, z: number) =>
      commands.push(`dispatch ${x} ${y} ${z}`),
    dispatchWorkgroupsIndirect: (_b: unknown, offset: number) =>
      commands.push(`dispatchIndirect at ${offset}`),
    draw: (n: number, ...rest: number[]) => {
      commands.push(`draw ${n}`);
      drawCalls.push(['draw', n, ...rest]);
    },
    drawIndexed: (n: number, ...rest: number[]) => {
      commands.push(`drawIndexed ${n}`);
      drawCalls.push(['drawIndexed', n, ...rest]);
    },
    drawIndirect: (b: unknown, offset: number) => {
      indirectBuffers.push(b);
      commands.push(`drawIndirect at ${offset}`);
      drawCalls.push(['drawIndirect', offset]);
    },
    drawIndexedIndirect: (b: unknown, offset: number) => {
      indirectBuffers.push(b);
      commands.push(`drawIndexedIndirect at ${offset}`);
      drawCalls.push(['drawIndexedIndirect', offset]);
    },
    end: () => commands.push('end'),
  };
  const device = {
    lost: new Promise<never>(() => undefined),
    features: new Set(features),
    limits,
    queue: {
      submit: (buffers: readonly { encoder?: FakeEncoder }[] = []) => {
        commands.push('submit');
        for (const { encoder } of buffers) {
          if (encoder === undefined) continue;
          submitted.push(encoder);
          for (const run of encoder.effects) run();
        }
      },
      writeBuffer: (
        to: { bytes?: ArrayBuffer },
        at: number,
        data: ArrayBuffer | ArrayBufferView,
      ) => {
        count('writeBuffer');
        const src = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : new Uint8Array(data);
        uploaded.bytes += src.byteLength;
        if (to.bytes !== undefined) new Uint8Array(to.bytes).set(src, at);
      },
      writeTexture: (
        destination: object,
        data: ArrayBufferView,
        layout: object,
        size: readonly number[],
      ) => {
        textureWrites.push({ destination, bytes: data.byteLength, layout, size });
      },
      onSubmittedWorkDone: async () => {},
    },
    createBuffer: buffer,
    createTexture: (d: { size: number[]; format: string; mipLevelCount?: number }) => {
      count('texture');
      return {
        width: d.size[0],
        height: d.size[1],
        format: d.format,
        mipLevelCount: d.mipLevelCount ?? 1,
        createView: () => ({}),
        destroy() {},
      };
    },
    createSampler: () => (count('sampler'), {}),
    createShaderModule: (d: { code: string }) => (count('shaderModule'), modules.push(d.code), {}),
    createBindGroupLayout: (d: { entries: object[] }) => {
      count('bindGroupLayout');
      layouts.push(d);
      return { entries: d.entries };
    },
    createPipelineLayout: () => (count('pipelineLayout'), {}),
    createBindGroup: (d: (typeof groups)[number]) => (count('bindGroup'), groups.push(d), {}),
    createComputePipelineAsync: async (d: PipelineDescriptor) => (
      count('pipeline'),
      pipelines.push({ kind: 'compute', descriptor: d }),
      {}
    ),
    createRenderPipelineAsync: async (d: PipelineDescriptor) => (
      count('pipeline'),
      pipelines.push({ kind: 'render', descriptor: d }),
      { d }
    ),
    createCommandEncoder: () => {
      const encoder = {
        effects: [] as (() => void)[],
        beginComputePass: () => pass,
        beginRenderPass: (d: Record<string, unknown>) => (passes.push(d), pass),
        copyBufferToBuffer: (
          from: { bytes?: ArrayBuffer },
          _at: number,
          to: { words?: Uint32Array | undefined; bytes?: ArrayBuffer },
          _toAt: number,
          size: number,
        ) => {
          commands.push('copy');
          to.words = consoleWords[Math.min(copied++, consoleWords.length - 1)];
          encoder.effects.push(() => {
            if (from.bytes !== undefined && to.bytes !== undefined)
              new Uint8Array(to.bytes).set(new Uint8Array(from.bytes, 0, size));
          });
        },
        copyTextureToBuffer: (
          source: { aspect?: string },
          to: { buffer: { bytes: ArrayBuffer }; bytesPerRow: number },
          size: readonly number[],
        ) => {
          copies.push({
            ...(source.aspect !== undefined ? { aspect: source.aspect } : {}),
            bytesPerRow: to.bytesPerRow,
            size,
          });
          encoder.effects.push(() => {
            const rows = size[1]!;
            const row = texels.length / rows;
            for (let y = 0; y < rows; y++)
              new Uint8Array(to.buffer.bytes).set(
                texels.subarray(y * row, (y + 1) * row),
                y * to.bytesPerRow,
              );
          });
        },
        finish: () => ({ encoder }),
      };
      return encoder;
    },
    pushErrorScope: () => {},
    popErrorScope: async () => null,
  };
  return {
    device,
    made,
    uploaded,
    layouts,
    modules,
    groups,
    commands,
    drawCalls,
    indirectBuffers,
    pipelines,
    passes,
    submitted,
    copies,
    textureWrites,
    setTexels: (bytes: ArrayLike<number>) => {
      texels = Uint8Array.from(bytes);
    },
    setConsole: (...w: Uint32Array[]) => {
      consoleWords = w;
      copied = 0;
    },
  };
}
