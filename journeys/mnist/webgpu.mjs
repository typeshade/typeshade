import { array, createDevice } from '../../src/runtime.ts';
// This module runs in a browser. The compiler stays in the Node host.
export async function webgpuBackend(host, pack, { batchSubmissions = false } = {}) {
  const dev = await createDevice({ prefer: ['webgpu'], programs: [pack] });
  if (dev.tier !== 'webgpu') throw new Error(`Unexpected tier ${dev.tier}`);
  const program = dev.load(pack);
  const pipelines = {};
  for (const entry of ['forward', 'objective', 'reduce', 'backward', 'update', 'predict'])
    pipelines[entry] = await program.compute(entry);
  const bindings = Object.fromEntries(
    Object.entries(host).map(([name, value]) => [name, array(value)]),
  );
  // Actual queue writes count uniforms as well as storage uploads. Actual mapAsync calls
  // count readbacks. Install after pipeline creation; restore when this backend is released.
  const transfers = {
    uploads: 0,
    submissions: 0,
    bufferAllocations: 0,
    liveRequestedBufferBytes: 0,
    peakRequestedBufferBytes: 0,
    uploadBytes: 0,
    uploadEnqueueMs: 0,
    readbackWallMs: 0,
    readbacks: 0,
    readbackBytes: 0,
    label: 'Observed queue.writeBuffer and buffer.mapAsync calls, includes uniforms and staging',
  };
  const queue = dev.native.queue;
  const submit = queue.submit;
  queue.submit = function (commands) {
    transfers.submissions++;
    return submit.call(this, commands);
  };
  const writeBuffer = queue.writeBuffer;
  queue.writeBuffer = function (buffer, offset, data, dataOffset, size) {
    transfers.uploads++;
    transfers.uploadBytes += size ?? data.byteLength;
    const begin = performance.now();
    try {
      return writeBuffer.call(this, buffer, offset, data, dataOffset, size);
    } finally {
      transfers.uploadEnqueueMs += performance.now() - begin;
    }
  };
  const createBuffer = dev.native.createBuffer;
  dev.native.createBuffer = function (descriptor) {
    const buffer = createBuffer.call(this, descriptor);
    transfers.bufferAllocations++;
    transfers.liveRequestedBufferBytes += descriptor.size;
    transfers.peakRequestedBufferBytes = Math.max(
      transfers.peakRequestedBufferBytes,
      transfers.liveRequestedBufferBytes,
    );
    const destroy = buffer.destroy;
    let alive = true;
    buffer.destroy = function () {
      if (alive) {
        transfers.liveRequestedBufferBytes -= descriptor.size;
        alive = false;
      }
      return destroy.call(this);
    };
    const mapAsync = buffer.mapAsync;
    buffer.mapAsync = async function (...args) {
      transfers.readbacks++;
      transfers.readbackBytes += args[2] ?? descriptor.size;
      const begin = performance.now();
      try {
        return await mapAsync.apply(this, args);
      } finally {
        transfers.readbackWallMs += performance.now() - begin;
      }
    };
    return buffer;
  };
  let pendingFrame;
  return {
    tier: dev.tier,
    deviceInfo: {
      maxStorageBufferBindingSize: dev.native.limits.maxStorageBufferBindingSize,
      features: [...dev.native.features],
      adapterInfo: dev.native.adapterInfo
        ? {
            vendor: dev.native.adapterInfo.vendor,
            architecture: dev.native.adapterInfo.architecture,
            isFallbackAdapter: dev.native.adapterInfo.isFallbackAdapter,
          }
        : null,
    },
    transfers,
    setBatch(pixels, labels) {
      // Fixed-size resident inputs reuse the same device buffers, even for a final short batch.
      host.pixels.fill(0);
      host.pixels.set(pixels);
      host.labels.fill(0);
      host.labels.set(labels);
      bindings.pixels.set(host.pixels);
      bindings.labels.set(host.labels);
    },
    async dispatch(entry, batch) {
      const n =
        entry === 'reduce' || entry === 'predict'
          ? 1
          : entry === 'backward' || entry === 'update'
            ? Math.ceil(7840 / 64)
            : Math.ceil(batch.count / 64);
      // Four training stages (or three evaluation stages) can share one ordered
      // command buffer. Avoid queue.onSubmittedWorkDone() at each intermediate stage.
      if (batchSubmissions && entry === 'forward' && pendingFrame)
        throw new Error('Previous MNIST batch was not submitted');
      const frame = batchSubmissions ? (pendingFrame ??= dev.frame()) : dev.frame();
      const supplied = { ...bindings, batch };
      const reached = Object.fromEntries(
        pack.entries
          .find((e) => e.name === entry)
          .bindings.map(({ name }) => [name, supplied[name]]),
      );
      frame.dispatch(pipelines[entry], reached, n);
      if (!batchSubmissions || entry === 'update' || entry === 'reduce') {
        pendingFrame = undefined;
        await frame.submit();
      }
    },
    async read(name) {
      return bindings[name].read();
    },
    async destroy() {
      if (pendingFrame) throw new Error('Cannot destroy a backend with unsubmitted MNIST work');
      for (const value of Object.values(bindings)) value.dispose();
      queue.writeBuffer = writeBuffer;
      queue.submit = submit;
      dev.native.createBuffer = createBuffer;
      await dev.dispose();
    },
  };
}
