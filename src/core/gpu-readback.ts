import type { GpuBuffer, GpuDevice } from './host-entry.js';

const MAP_READ = 0x1;
const COPY_DST = 0x8;

export interface MappableBuffer {
  mapAsync(mode: number): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
}

export async function readMapped<T>(
  buffer: MappableBuffer,
  read: (bytes: ArrayBuffer) => T,
): Promise<T> {
  await buffer.mapAsync(MAP_READ);
  try {
    return read(buffer.getMappedRange());
  } finally {
    buffer.unmap();
  }
}

export async function mapped<T>(staging: GpuBuffer, read: (dv: DataView) => T): Promise<T> {
  try {
    await staging.mapAsync(MAP_READ);
    return read(new DataView(staging.getMappedRange()));
  } finally {
    staging.unmap();
    staging.destroy();
  }
}

export async function download<T>(
  d: GpuDevice,
  buffer: GpuBuffer,
  size: number,
  read: (dv: DataView) => T,
): Promise<T> {
  const staging = d.createBuffer({ size, usage: MAP_READ | COPY_DST });
  const encoder = d.createCommandEncoder();
  encoder.copyBufferToBuffer(buffer, 0, staging, 0, size);
  d.queue.submit([encoder.finish()]);
  return mapped(staging, read);
}
