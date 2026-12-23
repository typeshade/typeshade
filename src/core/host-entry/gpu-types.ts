export interface GpuBuffer {
  mapAsync(mode: number): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  destroy(): void;
}
export interface GpuPipeline {
  getBindGroupLayout(index: number): unknown;
}
export interface GpuShaderModule {
  getCompilationInfo(): Promise<{
    messages: readonly { type: string; message: string; lineNum: number; linePos: number }[];
  }>;
}
export interface GpuQuerySet {
  destroy(): void;
}

export interface GpuDevice {
  readonly features?: { has(name: string): boolean };
  createQuerySet(d: { type: 'timestamp'; count: number }): GpuQuerySet;
  createShaderModule(d: { code: string }): GpuShaderModule;
  createComputePipeline(d: {
    layout: unknown;
    compute: { module: GpuShaderModule; entryPoint: string };
  }): GpuPipeline;
  createComputePipelineAsync?(d: {
    layout: unknown;
    compute: { module: GpuShaderModule; entryPoint: string };
  }): Promise<GpuPipeline>;
  createBindGroupLayout(d: { entries: readonly object[] }): unknown;
  createPipelineLayout(d: { bindGroupLayouts: readonly unknown[] }): unknown;
  createBuffer(d: { size: number; usage: number }): GpuBuffer;
  createBindGroup(d: {
    layout: unknown;
    entries: readonly { binding: number; resource: unknown }[];
  }): unknown;
  createCommandEncoder(): {
    clearBuffer?(b: GpuBuffer): void;
    beginComputePass(d?: {
      timestampWrites?: {
        querySet: GpuQuerySet;
        beginningOfPassWriteIndex: number;
        endOfPassWriteIndex: number;
      };
    }): {
      setPipeline(p: GpuPipeline): void;
      setBindGroup(i: number, g: unknown, dynamicOffsets?: readonly number[]): void;
      dispatchWorkgroups(x: number, y: number, z: number): void;
      dispatchWorkgroupsIndirect(buffer: GpuBuffer, offset: number): void;
      end(): void;
    };
    copyBufferToBuffer(s: GpuBuffer, so: number, d: GpuBuffer, dO: number, n: number): void;
    resolveQuerySet(q: GpuQuerySet, first: number, count: number, d: GpuBuffer, at: number): void;
    finish(): unknown;
  };
  pushErrorScope(filter: 'validation'): void;
  popErrorScope(): Promise<{ message: string } | null>;
  readonly queue: {
    writeBuffer(b: GpuBuffer, offset: number, data: ArrayBuffer): void;
    submit(cmds: readonly unknown[]): void;
  };
  readonly lost: Promise<unknown>;
  readonly limits?: {
    readonly maxStorageBuffersPerShaderStage?: number;
    readonly minUniformBufferOffsetAlignment?: number;
    readonly maxComputeWorkgroupsPerDimension?: number;
    readonly maxComputeWorkgroupSizeX?: number;
    readonly maxComputeWorkgroupSizeY?: number;
    readonly maxComputeWorkgroupSizeZ?: number;
    readonly maxComputeInvocationsPerWorkgroup?: number;
    readonly maxComputeWorkgroupStorageSize?: number;
  };
}
