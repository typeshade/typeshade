// Init script for the page: GPU timestamps per submission, the 10 ms stop rule, memory accounting.
module.exports = function instrument(limitMs) {
  window.__gpuLog = [];
  window.__tag = null;
  window.__frame = 0;
  const mem = { buffers: 0, textures: 0, live: 0, peak: 0, created: 0, createdBytes: 0 };
  window.__mem = mem;
  window.__adapterInfo = null;
  const state = { timestamps: false, stopped: false, submissions: 0, writeBuffer: { calls: 0, ms: 0, bytes: 0 }, instr: false };
  window.__gpuState = state;

  const bytesPerTexel = { rgba8unorm: 4, bgra8unorm: 4, depth24plus: 4, 'depth24plus-stencil8': 4, depth32float: 4, rgba16float: 8, r8unorm: 1 };
  const track = (obj, bytes) => {
    if (state.instr) return obj;
    mem.created++;
    mem.createdBytes += bytes;
    mem.live += bytes;
    mem.peak = Math.max(mem.peak, mem.live);
    const destroy = obj.destroy.bind(obj);
    let gone = false;
    obj.destroy = () => {
      if (!gone) mem.live -= bytes;
      gone = true;
      destroy();
    };
    return obj;
  };
  const createBuffer = GPUDevice.prototype.createBuffer;
  GPUDevice.prototype.createBuffer = function (d) {
    const b = createBuffer.call(this, d);
    if (!state.instr) mem.buffers += d.size;
    return track(b, d.size);
  };
  const createTexture = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (d) {
    const t = createTexture.call(this, d);
    const size = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height ?? 1, d.size.depthOrArrayLayers ?? 1];
    const bytes = size[0] * (size[1] ?? 1) * (size[2] ?? 1) * (bytesPerTexel[d.format] ?? 4) * (d.sampleCount ?? 1);
    if (!state.instr) mem.textures += bytes;
    return track(t, bytes);
  };

  const requestDevice = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = function (desc = {}) {
    const i = this.info;
    window.__adapterInfo = { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description };
    state.timestamps = this.features.has('timestamp-query');
    const features = [...(desc.requiredFeatures || [])];
    if (state.timestamps) features.push('timestamp-query');
    return requestDevice.call(this, { ...desc, requiredFeatures: features });
  };

  const writeBuffer = GPUQueue.prototype.writeBuffer;
  GPUQueue.prototype.writeBuffer = function (buffer, offset, data, ...rest) {
    const t = performance.now();
    writeBuffer.call(this, buffer, offset, data, ...rest);
    state.writeBuffer.calls++;
    state.writeBuffer.ms += performance.now() - t;
    state.writeBuffer.bytes += data.byteLength;
  };

  const pool = [];
  const tagged = new WeakMap();
  const createCommandEncoder = GPUDevice.prototype.createCommandEncoder;
  GPUDevice.prototype.createCommandEncoder = function (desc) {
    const encoder = createCommandEncoder.call(this, desc);
    if (!state.timestamps) return encoder;
    state.instr = true;
    const slot = pool.pop() || {
      set: this.createQuerySet({ type: 'timestamp', count: 8 }),
      resolve: this.createBuffer({ size: 64, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
      read: this.createBuffer({ size: 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    };
    state.instr = false;
    let n = 0;
    const begin = encoder.beginRenderPass.bind(encoder);
    encoder.beginRenderPass = (d = {}) => {
      const i = n;
      n += 2;
      return begin({ ...d, timestampWrites: { querySet: slot.set, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } });
    };
    const finish = encoder.finish.bind(encoder);
    encoder.finish = (d) => {
      if (n) {
        encoder.resolveQuerySet(slot.set, 0, n, slot.resolve, 0);
        encoder.copyBufferToBuffer(slot.resolve, 0, slot.read, 0, n * 8);
      }
      const buffer = finish(d);
      tagged.set(buffer, { slot, n });
      return buffer;
    };
    return encoder;
  };

  const submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function (buffers) {
    const at = performance.now();
    const frame = window.__frame;
    const tag = window.__tag;
    submit.call(this, buffers);
    for (const buffer of buffers) {
      const t = tagged.get(buffer);
      if (!t || !t.n) continue;
      state.submissions++;
      const entry = { frame, tris: tag ? tag.tris : 0, draws: tag ? tag.draws : 0, ms: 0, wall: 0 };
      this.onSubmittedWorkDone().then(() => (entry.wall = performance.now() - at));
      t.slot.read.mapAsync(GPUMapMode.READ).then(() => {
        const v = new BigUint64Array(t.slot.read.getMappedRange(0, t.n * 8));
        let first = v[0];
        let last = v[1];
        for (let i = 0; i < t.n; i += 2) {
          if (v[i] < first) first = v[i];
          if (v[i + 1] > last) last = v[i + 1];
        }
        entry.ms = Number(last - first) / 1e6;
        t.slot.read.unmap();
        pool.push(t.slot);
        window.__gpuLog.push(entry);
        if (entry.ms > limitMs && !state.stopped) {
          state.stopped = true;
          window.__gpuStop({ ms: entry.ms, frame: entry.frame, tris: entry.tris, draws: entry.draws, submission: window.__gpuLog.length });
        }
      });
    }
  };
};
