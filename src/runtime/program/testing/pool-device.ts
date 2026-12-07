export interface FakeBuffer {
  readonly size: number;
  readonly usage: number;
  destroyed: boolean;
  mapAsync(): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  destroy(): void;
}

export interface HeldMap {
  readonly mapping: Promise<FakeBuffer>;
  open(): void;
}

export function poolDevice() {
  const made: FakeBuffer[] = [];
  const staged: FakeBuffer[] = [];
  const written: FakeBuffer[] = [];
  let hold: ((buffer: FakeBuffer) => Promise<void>) | undefined;
  const scopes: (string | null)[] = [];
  let failure: string | undefined;
  const createBuffer = (d: { size: number; usage: number }): FakeBuffer => {
    const buffer: FakeBuffer = {
      size: d.size,
      usage: d.usage,
      destroyed: false,
      mapAsync() {
        const held = hold;
        hold = undefined;
        return held === undefined ? Promise.resolve() : held(buffer);
      },
      getMappedRange: () => new ArrayBuffer(d.size),
      unmap() {},
      destroy() {
        buffer.destroyed = true;
      },
    };
    made.push(buffer);
    return buffer;
  };
  const pass = {
    setPipeline() {},
    setBindGroup() {},
    setVertexBuffer() {},
    dispatchWorkgroups() {},
    draw() {},
    end() {},
  };
  const createCommandEncoder = () => ({
    beginComputePass: () => pass,
    beginRenderPass: () => pass,
    copyBufferToBuffer: (_from: object, _at: number, to: FakeBuffer) => {
      staged.push(to);
    },
    finish: () => ({}),
  });
  const device = {
    features: new Set<string>(),
    limits: {},
    queue: {
      submit() {},
      writeBuffer: (to: FakeBuffer) => {
        written.push(to);
        if (failure !== undefined && scopes.length > 0 && scopes[scopes.length - 1] === null)
          scopes[scopes.length - 1] = failure;
        failure = undefined;
      },
      writeTexture() {},
      onSubmittedWorkDone: async () => {},
    },
    createBuffer,
    createTexture: (d: { size: number[]; format: string }) => ({
      width: d.size[0],
      height: d.size[1],
      format: d.format,
      createView: () => ({}),
      destroy() {},
    }),
    createSampler: () => ({}),
    createShaderModule: () => ({}),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createBindGroup: () => ({}),
    createComputePipelineAsync: async () => ({}),
    createRenderPipelineAsync: async () => ({}),
    createCommandEncoder,
    pushErrorScope: () => {
      scopes.push(null);
    },
    popErrorScope: async () => {
      const message = scopes.pop() ?? null;
      return message === null ? null : { message };
    },
  };
  return {
    device,
    made,
    staged,
    openScopes: (): number => scopes.length,
    failNextWrite(message: string): void {
      failure = message;
    },
    writtenBy(record: () => void): FakeBuffer[] {
      const before = written.length;
      record();
      return written.slice(before);
    },
    holdNextMap(): HeldMap {
      let open!: () => void;
      const gate = new Promise<void>((resolve) => (open = resolve));
      const mapping = new Promise<FakeBuffer>((resolve) => {
        hold = (buffer) => {
          resolve(buffer);
          return gate;
        };
      });
      return { mapping, open };
    },
  };
}
