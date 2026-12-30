// GPU time per render pass from timestamp queries, for the profile of REPORT.md section 21. It
// wraps the native device, so the renderer does not know that it is measured.

const SLOTS = 32;

export function askForTimestamps() {
  const adapter = (globalThis as any).GPUAdapter?.prototype;
  const real = adapter.requestDevice;
  adapter.requestDevice = function (this: any, descriptor: any = {}) {
    const wanted = new Set<string>([...(descriptor.requiredFeatures ?? [])]);
    if (this.features.has('timestamp-query')) wanted.add('timestamp-query');
    return real.call(this, { ...descriptor, requiredFeatures: [...wanted] });
  };
}

export function installTimestamps(gpu: any) {
  if (!gpu.features.has('timestamp-query')) throw new Error('the device has no timestamp-query');
  const querySet = gpu.createQuerySet({ type: 'timestamp', count: SLOTS });
  const resolved = gpu.createBuffer({ size: SLOTS * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const readable = gpu.createBuffer({ size: SLOTS * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const create = gpu.createCommandEncoder.bind(gpu);
  let used = 0, on = false;
  gpu.createCommandEncoder = (descriptor?: any) => {
    const encoder = create(descriptor);
    if (!on) return encoder;
    const begin = encoder.beginRenderPass.bind(encoder);
    const finish = encoder.finish.bind(encoder);
    let passes = 0;
    encoder.beginRenderPass = (pass: any) => {
      if (used + 2 > SLOTS) return begin(pass);
      const first = used;
      used += 2;
      passes++;
      return begin({ ...pass, timestampWrites: { querySet, beginningOfPassWriteIndex: first, endOfPassWriteIndex: first + 1 } });
    };
    encoder.finish = (d?: any) => {
      if (passes > 0) {
        encoder.resolveQuerySet(querySet, 0, used, resolved, 0);
        encoder.copyBufferToBuffer(resolved, 0, readable, 0, used * 8);
      }
      return finish(d);
    };
    return encoder;
  };
  return {
    begin() {
      used = 0;
      on = true;
    },
    /** Milliseconds of each render pass since `begin`, in the order of the passes. */
    async read(): Promise<number[]> {
      on = false;
      if (used === 0) return [];
      await readable.mapAsync(GPUMapMode.READ, 0, used * 8);
      const t = new BigInt64Array(readable.getMappedRange(0, used * 8).slice(0));
      readable.unmap();
      const out: number[] = [];
      for (let i = 0; i < used; i += 2) out.push(Number(t[i + 1]! - t[i]!) / 1e6);
      return out;
    },
  };
}
