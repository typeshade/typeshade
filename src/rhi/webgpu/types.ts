export interface Buffer {
  readonly size: number;
  mapAsync(mode: number): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  destroy(): void;
}

export interface Texture {
  readonly width: number;
  readonly height: number;
  readonly format: string;
  createView(d?: object): object;
  destroy(): void;
}

export interface ComputePassEncoder {
  setPipeline(p: object): void;
  setBindGroup(i: number, g: object): void;
  dispatchWorkgroups(x: number, y?: number, z?: number): void;
  dispatchWorkgroupsIndirect(b: object, offset: number): void;
  end(): void;
}

export interface CommandEncoder {
  beginComputePass(d?: object): ComputePassEncoder;
  beginRenderPass(d: object): object;
  copyBufferToBuffer(s: Buffer, so: number, d: Buffer, dO: number, n: number): void;
  copyTextureToBuffer(s: object, d: object, size: readonly number[]): void;
  finish(): object;
}

export interface Queue {
  submit(buffers: readonly object[]): void;
  writeBuffer(b: Buffer, offset: number, data: ArrayBuffer | ArrayBufferView): void;
  writeTexture(d: object, data: ArrayBufferView, l: object, s: readonly number[]): void;
  onSubmittedWorkDone(): Promise<void>;
}

export interface Device {
  readonly queue: Queue;
  readonly features: { has(name: string): boolean };
  /** The device's limits, by WebGPU's names; its attributes are accessors (change 0051). */
  readonly limits?: object;
  createBuffer(d: { size: number; usage: number; mappedAtCreation?: boolean }): Buffer;
  createTexture(d: object): Texture;
  createSampler(d?: object): object;
  createShaderModule(d: { code: string }): object;
  createBindGroupLayout(d: { entries: readonly object[] }): object;
  createPipelineLayout(d: { bindGroupLayouts: readonly object[] }): object;
  createBindGroup(d: { layout: object; entries: readonly object[] }): object;
  createComputePipelineAsync(d: object): Promise<object>;
  /** The synchronous form, for a device that offers no asynchronous one. */
  createComputePipeline?(d: object): object;
  createRenderPipelineAsync(d: object): Promise<object>;
  createCommandEncoder(): CommandEncoder;
  pushErrorScope(filter: 'validation' | 'out-of-memory' | 'internal'): void;
  popErrorScope(): Promise<{ message: string } | null>;
  destroy?(): void;
}

export interface Adapter {
  readonly features: { has(name: string): boolean };
  /** The adapter's limits, by WebGPU's names: accessors on the prototype (change 0051). */
  readonly limits?: object;
  requestDevice(d?: object): Promise<Device>;
}
