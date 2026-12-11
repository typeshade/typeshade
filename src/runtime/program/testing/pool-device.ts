export interface FakeBuffer {
  readonly size: number;
  readonly usage: number;
  destroyed: boolean;
  mapAsync(): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  destroy(): void;
}

export interface FakeTexture {
  readonly width: number;
  readonly height: number;
  readonly format: string;
  destroyed: number;
  createView(): object;
  destroy(): void;
}

export interface HeldMap {
  readonly mapping: Promise<FakeBuffer>;
  open(): void;
}

export function poolDevice(limits: Record<string, number> = {}) {
  const made: FakeBuffer[] = [];
  const textures: FakeTexture[] = [];
  const staged: FakeBuffer[] = [];
  const written: FakeBuffer[] = [];
  let hold: ((buffer: FakeBuffer) => Promise<void>) | undefined;
  let destroyedDevice = 0;
  const scopes: (string | null)[] = [];
  let failure: string | undefined;
  let submitFailure: string | undefined;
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
  const begun = { render: 0 };
  const newPass = () => ({
    setPipeline() {},
    setBindGroup() {},
    setVertexBuffer() {},
    dispatchWorkgroups() {},
    draw() {},
    end() {},
  });
  const createCommandEncoder = () => ({
    beginComputePass: newPass,
    beginRenderPass: () => {
      begun.render++;
      return newPass();
    },
    copyBufferToBuffer: (_from: object, _at: number, to: FakeBuffer) => {
      staged.push(to);
    },
    finish: () => ({}),
  });
  const device = {
    lost: new Promise<never>(() => undefined),
    features: new Set<string>(),
    limits,
    queue: {
      submit() {
        if (submitFailure !== undefined && scopes.length > 0)
          scopes[scopes.length - 1] = submitFailure;
        submitFailure = undefined;
      },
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
    createTexture: (d: { size: number[]; format: string }): FakeTexture => {
      const texture: FakeTexture = {
        width: d.size[0]!,
        height: d.size[1]!,
        format: d.format,
        destroyed: 0,
        createView: () => ({}),
        destroy() {
          texture.destroyed++;
        },
      };
      textures.push(texture);
      return texture;
    },
    createSampler: () => ({}),
    createShaderModule: () => ({}),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createBindGroup: () => ({}),
    createComputePipelineAsync: async () => ({}),
    createRenderPipelineAsync: async () => ({}),
    createCommandEncoder,
    destroy: () => {
      destroyedDevice++;
    },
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
    textures,
    staged,
    destroyed: (): number => destroyedDevice,
    passes: begun,
    openScopes: (): number => scopes.length,
    failNextWrite(message: string): void {
      failure = message;
    },
    failNextSubmit(message: string): void {
      submitFailure = message;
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
