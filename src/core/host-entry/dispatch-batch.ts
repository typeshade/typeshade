// Implements: Rule 8.24, Rule 11.8
import type { Checked, ComputeEntry, DrawBinding, EntryBinding } from '../host-entry.js';
import type { GpuBuffer, GpuDevice, GpuPipeline, GpuQuerySet } from './gpu-types.js';
import { mapped } from '../gpu-readback.js';
import { bindGroupFor, groupEntries, offsetsOf, uniformsOf } from './bind-groups.js';
import { isBuffer } from './binding-kinds.js';
import { packed } from './check-bindings.js';
import { consoleFor, type ConsoleBinding } from './console-buffer.js';
import { gpuHandle, type HandleDevice } from './gpu-handle.js';
import { readInto } from './layout.js';
import { readNumber } from './layout-reads.js';
import { takePendingClears, restorePendingClears, type TakenClears } from './pending-clears.js';
import { pipelineFor } from './pipelines.js';
import { TIMESTAMP_QUERY } from './request-device.js';
import { USAGE } from './usage.js';
import { recordDispatches, type GpuCounts, type Workgroups } from './workgroups.js';

const MAX_QUERIES = 4096;

interface Taken {
  readonly e: ComputeEntry;
  readonly pipeline: GpuPipeline;
  readonly checked: Checked;
  readonly wg: Workgroups;
  readonly group: number | undefined;
}

type GpuEncoder = ReturnType<GpuDevice['createCommandEncoder']>;

interface Wanted {
  readonly buffer: GpuBuffer;
  readonly offset: number;
  readonly size: number;
  readonly resolve: (bytes: DataView) => void;
  readonly reject: (error: unknown) => void;
}

export class DispatchBatch {
  readonly #taken: Taken[] = [];
  readonly #wanted: Wanted[] = [];
  readonly #counts: GpuCounts | undefined;
  readonly #gpuTimes: Map<number, number | null> | undefined;

  group: number | undefined;

  constructor(
    readonly device: GpuDevice,
    counts?: GpuCounts,
    gpuTimes?: Map<number, number | null>,
  ) {
    this.#counts = counts;
    this.#gpuTimes = gpuTimes;
  }

  get size(): number {
    return this.#taken.length;
  }

  async add(e: ComputeEntry, checked: Checked, wg: Workgroups): Promise<void> {
    // Why: read before the await, because the plan moves on to the next group after it.
    const group = this.group;
    const pipeline = await pipelineFor(this.device, e);
    this.#taken.push({ e, pipeline, checked, wg, group });
  }

  read(buffer: GpuBuffer, offset: number, size: number): Promise<DataView> {
    const read = new Promise<DataView>((resolve, reject) => {
      this.#wanted.push({ buffer, offset, size, resolve, reject });
    });
    read.catch(() => undefined);
    return read;
  }

  discard(): void {
    this.#taken.length = 0;
    for (const w of this.#wanted.splice(0)) w.reject(new Error('The batch was discarded.'));
  }

  async flush(): Promise<void> {
    const taken = this.#taken.splice(0);
    const wanted = this.#wanted.splice(0);
    if (taken.length === 0 && wanted.length === 0) return;
    const d = this.device;
    const counts = this.#counts;
    const gpuTimes = this.#gpuTimes;
    d.pushErrorScope('validation');
    const owned: { destroy(): void }[] = [];
    const clears: TakenClears = [];
    const reads: { b: EntryBinding; staging: GpuBuffer; values: Record<string, unknown> }[] = [];
    const copies: GpuBuffer[] = [];
    const logs: ConsoleBinding[] = [];
    const staged = new Set<GpuBuffer>();
    let closed: Promise<{ message: string } | null> | undefined;
    const timed = taken.filter(({ group }) => group !== undefined);
    const measurable =
      gpuTimes !== undefined && timed.length > 0 && d.features?.has(TIMESTAMP_QUERY) === true;
    const timing = measurable && 2 * taken.length <= MAX_QUERIES;
    if (measurable && !timing) for (const { group } of timed) gpuTimes.set(group!, null);
    let querySet: GpuQuerySet | undefined;
    let stamps: GpuBuffer | undefined;
    try {
      try {
        let encoder: GpuEncoder | undefined;
        if (timing) {
          try {
            querySet = d.createQuerySet({ type: 'timestamp', count: 2 * taken.length });
          } catch {
            for (const { group } of timed) gpuTimes.set(group!, null);
          }
        }
        const uniforms = uniformsOf(d, taken);
        for (const [i, { e, pipeline, checked, wg, group }] of taken.entries()) {
          const { values } = checked;
          const buffers = new Map<EntryBinding, { buffer: GpuBuffer; size: number }>();
          const resources = new Map<DrawBinding, unknown>();
          const at = new Map<DrawBinding, number>();
          for (const b of e.bindings) {
            if (!isBuffer(b)) {
              resources.set(b, gpuHandle(d as unknown as HandleDevice, b, checked, owned));
              continue;
            }
            const resident = checked.onDevice?.get(b.name);
            if (resident !== undefined) {
              resources.set(b, { buffer: resident });
              if (b.space === 'uniform') at.set(b, 0);
              continue;
            }
            if (b.space === 'uniform') {
              const u = uniforms[i]!.get(b)!;
              resources.set(b, { buffer: u.buffer, offset: 0, size: u.size });
              at.set(b, u.at);
              continue;
            }
            const bytes = packed(b, values[b.name]);
            const buffer = d.createBuffer({
              size: bytes.byteLength,
              usage: USAGE.STORAGE | USAGE.COPY_DST | USAGE.COPY_SRC,
            });
            d.queue.writeBuffer(buffer, 0, bytes);
            buffers.set(b, { buffer, size: bytes.byteLength });
            resources.set(b, { buffer });
            owned.push(buffer);
          }
          const log = consoleFor(d, e.name, e.log);
          if (log !== undefined) logs.push(log);
          encoder ??= d.createCommandEncoder();
          takePendingClears(
            [...(checked.onDevice?.values() ?? []), ...('buffer' in wg ? [wg.buffer] : [])],
            clears,
            (buffer, size) =>
              encoder!.clearBuffer !== undefined
                ? encoder!.clearBuffer(buffer)
                : d.queue.writeBuffer(buffer, 0, new ArrayBuffer(size)),
          );
          const pass = encoder.beginComputePass(
            querySet === undefined
              ? undefined
              : {
                  timestampWrites: {
                    querySet,
                    beginningOfPassWriteIndex: 2 * i,
                    endOfPassWriteIndex: 2 * i + 1,
                  },
                },
          );
          pass.setPipeline(pipeline);
          for (const [g, entries] of groupEntries(e.bindings, (b) => resources.get(b), log))
            pass.setBindGroup(
              g,
              bindGroupFor(d, pipeline, g, entries),
              offsetsOf(e.bindings, g, at),
            );
          if ('buffer' in wg) pass.dispatchWorkgroupsIndirect(wg.buffer, wg.offset);
          else pass.dispatchWorkgroups(wg[0], wg[1], wg[2]);
          if (counts !== undefined) recordDispatches(counts, group);
          pass.end();
          log?.copy(encoder);
          for (const [b, { buffer, size }] of buffers) {
            if (!b.writes) continue;
            const staging = d.createBuffer({ size, usage: USAGE.MAP_READ | USAGE.COPY_DST });
            staged.add(staging);
            encoder.copyBufferToBuffer(buffer, 0, staging, 0, size);
            reads.push({ b, staging, values });
          }
        }
        if (querySet !== undefined) {
          try {
            const size = 16 * taken.length;
            const resolved = d.createBuffer({ size, usage: USAGE.QUERY_RESOLVE | USAGE.COPY_SRC });
            owned.push(resolved);
            stamps = d.createBuffer({ size, usage: USAGE.MAP_READ | USAGE.COPY_DST });
            staged.add(stamps);
            encoder!.resolveQuerySet(querySet, 0, 2 * taken.length, resolved, 0);
            encoder!.copyBufferToBuffer(resolved, 0, stamps, 0, size);
          } catch {
            stamps = undefined;
            for (const { group } of timed) gpuTimes!.set(group!, null);
          }
        }
        for (const w of wanted) {
          encoder ??= d.createCommandEncoder();
          const staging = d.createBuffer({ size: w.size, usage: USAGE.MAP_READ | USAGE.COPY_DST });
          staged.add(staging);
          encoder.copyBufferToBuffer(w.buffer, w.offset, staging, 0, w.size);
          copies.push(staging);
        }
        d.queue.submit([encoder!.finish()]);
        clears.length = 0;
        if (counts !== undefined) counts.submissions++;
        closed = d.popErrorScope();
      } catch (err) {
        if (closed === undefined) void d.popErrorScope().catch(() => undefined);
        restorePendingClears(clears);
        for (const w of wanted) w.reject(err);
        throw err;
      }
      const error = await closed;
      if (error !== null) {
        const names = [...new Set(taken.map(({ e }) => `${e.name}()`))].join(', ');
        const refused = new Error(
          `${names}: WebGPU refused the ${taken.length === 1 ? 'call' : 'calls'}: ${error.message}`,
        );
        for (const w of wanted) w.reject(refused);
        throw refused;
      }
      for (const { b, staging, values } of reads) {
        await mapped(staging, (dv) => {
          if (b.layout.k === 's')
            (values[b.name] as { [i: number]: number })[0] = readNumber(dv, 0, b.layout.t);
          else readInto(dv, 0, b.layout, values[b.name]);
        });
      }
      for (const [i, staging] of copies.entries()) {
        wanted[i]!.resolve(await mapped(staging, (dv) => new DataView(dv.buffer.slice(0))));
      }
      if (stamps !== undefined) {
        const staging = stamps;
        try {
          await mapped(staging, (dv) => {
            for (const [i, { group }] of taken.entries()) {
              if (group === undefined || gpuTimes!.get(group) === null) continue;
              const ns = Number(dv.getBigUint64(16 * i + 8, true) - dv.getBigUint64(16 * i, true));
              gpuTimes!.set(group, (gpuTimes!.get(group) ?? 0) + ns);
            }
          });
        } catch {
          for (const { group } of timed) gpuTimes!.set(group!, null);
        }
      }
      for (const o of owned) o.destroy();
      owned.length = 0;
      for (const log of logs) await log.print();
    } finally {
      for (const o of owned) o.destroy();
      for (const s of staged) s.destroy();
      for (const log of logs) log.release();
      querySet?.destroy();
    }
  }
}

export async function onGpu(
  d: GpuDevice,
  e: ComputeEntry,
  checked: Checked,
  wg: Workgroups,
  counts?: GpuCounts,
): Promise<void> {
  const batch = new DispatchBatch(d, counts);
  await batch.add(e, checked, wg);
  await batch.flush();
}
