import shaders from '../out/shaders.json';
import { Archive, type TileRef } from './archive';
import { PhysicalCache } from './cache';
import { Scheduler, type RangeResult } from './scheduler';
import { RegionScheduler } from './region';
import { SchedulerV2, URGENT, VISIBLE, PREFETCH, type Want } from './scheduler2';
import { Predictor } from './predict';
import { POSES, pathPose, viewProjection } from './camera';

const q = new URLSearchParams(location.search);
const param = (name: string, fallback: string) => q.get(name) ?? fallback;
const cfg = {
  archive: param('archive', '/assets/sand-8k.tsvt'),
  mode: param('mode', 'path'),
  pose: param('pose', 'close'),
  debug: Number(param('debug', '0')),
  duration: Number(param('duration', '30')) * 1000,
  width: Number(param('width', '640')),
  height: Number(param('height', '360')),
  layers: Number(param('layers', '2')),
  atlasSize: Number(param('atlasSize', '2048')),
  concurrency: Number(param('concurrency', '6')),
  mergeGap: Number(param('mergeGap', '0')),
  uploadsPerFrame: Number(param('uploadsPerFrame', '16')),
  feedbackDivisor: Number(param('feedbackDivisor', '8')),
  planeSize: Number(param('planeSize', '8')),
  skip: param('skip', ''),
  tailMaxTiles: Number(param('tailMaxTiles', '16')),
  sched: param('sched', 'level'),
  regionMode: param('regionMode', 'need'),
  chunks: Number(param('chunks', '0')),
  capBytes: Number(param('cap', '131072')),
  reserve: Number(param('reserve', '1')),
  prefetch: Number(param('prefetch', '1')),
  variant: Number(param('variant', '0')),
  trace: Number(param('trace', '0')),
  shots: param('shots', '').split(',').filter(Boolean).map(Number),
};
const RING = 3;
const KEY_CAPACITY = 1024;
const w = window as any;
w.vtErrors = [];

async function main() {
  const t0 = performance.now();
  const archive = new Archive(cfg.archive);
  await archive.open();
  const tOpen = performance.now() - t0;

  const adapter = await navigator.gpu.requestAdapter();
  const bcSupported = adapter!.features.has('texture-compression-bc');
  const device = await adapter!.requestDevice({ requiredFeatures: bcSupported ? ['texture-compression-bc' as GPUFeatureName] : [] });
  w.keepAlive = { adapter, device };
  device.lost.then((i: any) => console.error('DEVICE LOST', i.reason, i.message));
  device.addEventListener('uncapturederror', (e: any) => {
    console.error('GPU error', e.error.message);
    w.vtErrors.push(e.error.message);
  });
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  canvas.width = cfg.width;
  canvas.height = cfg.height;
  const canvasFormat: GPUTextureFormat = 'rgba8unorm';
  const colorTarget = device.createTexture({ size: [cfg.width, cfg.height], format: canvasFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const paddedRow = Math.ceil((cfg.width * 4) / 256) * 256;
  const shotBuffer = device.createBuffer({ size: paddedRow * cfg.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  let wantShot = false;
  let shotIndex = 0;
  const present = async () => {
    await shotBuffer.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(shotBuffer.getMappedRange());
    const img = new ImageData(cfg.width, cfg.height);
    for (let y = 0; y < cfg.height; y++) img.data.set(src.subarray(y * paddedRow, y * paddedRow + cfg.width * 4), y * cfg.width * 4);
    shotBuffer.unmap();
    canvas.getContext('2d')!.putImageData(img, 0, 0);
    (w.vtShots ??= []).push(canvas.toDataURL('image/png'));
    w.vtShotReady = true;
    if (cfg.shots.length && w.vtShots.length === cfg.shots.length) finish(performance.now());
  };

  const cache = new PhysicalCache(device, archive, { atlasSize: cfg.atlasSize, layers: cfg.layers });
  const levelCount = archive.levels.length;
  const base = archive.levels[0];

  const uniform = device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: Number(param('aniso', '8')) });
  const fbW = Math.ceil(cfg.width / cfg.feedbackDivisor);
  const fbH = Math.ceil(cfg.height / cfg.feedbackDivisor);
  const feedback = device.createTexture({ size: [fbW, fbH], format: 'rgba16uint', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const counts = device.createBuffer({ size: archive.tileCount * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const foundSize = 4 + KEY_CAPACITY * 4;
  const found = device.createBuffer({ size: foundSize, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const topology = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(topology, 0, new Uint32Array([base.tilesX, 0, 0, 0]));
  const stagingSize = 2 * foundSize + archive.tileCount * 4;
  const staging = Array.from({ length: RING }, () => device.createBuffer({ size: stagingSize, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
  const stagingBusy = new Array(RING).fill(false);

  const terrainModule = device.createShaderModule({ code: shaders.terrain.wgsl });
  const dedupModule = device.createShaderModule({ code: shaders.dedup.wgsl });
  const terrainLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'uint' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
    ],
  });
  const dedupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'uint' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
    ],
  });
  const terrainPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [terrainLayout] });
  const colorPipeline = device.createRenderPipeline({
    layout: terrainPipelineLayout,
    vertex: { module: terrainModule, entryPoint: 'vs' },
    fragment: { module: terrainModule, entryPoint: 'fsColor', targets: [{ format: canvasFormat }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
  });
  const feedbackPipeline = device.createRenderPipeline({
    layout: terrainPipelineLayout,
    vertex: { module: terrainModule, entryPoint: 'vs' },
    fragment: { module: terrainModule, entryPoint: 'fsFeedback', targets: [{ format: 'rgba16uint' }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
  });
  const dedupPipeline = device.createComputePipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [dedupLayout] }),
    compute: { module: dedupModule, entryPoint: 'dedup' },
  });
  const terrainGroup = device.createBindGroup({
    layout: terrainLayout,
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: cache.pageTable.createView() },
      { binding: 2, resource: cache.atlas.createView({ dimension: '2d-array' }) },
      { binding: 3, resource: sampler },
    ],
  });
  const dedupGroup = device.createBindGroup({
    layout: dedupLayout,
    entries: [
      { binding: 0, resource: feedback.createView() },
      { binding: 1, resource: { buffer: counts } },
      { binding: 2, resource: { buffer: found } },
      { binding: 3, resource: { buffer: topology } },
    ],
  });

  const predictedUniform = device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const predictedGroup = device.createBindGroup({
    layout: terrainLayout,
    entries: [
      { binding: 0, resource: { buffer: predictedUniform } },
      { binding: 1, resource: cache.pageTable.createView() },
      { binding: 2, resource: cache.atlas.createView({ dimension: '2d-array' }) },
      { binding: 3, resource: sampler },
    ],
  });
  const predictor = new Predictor();
  const needs = new Map<number, { first: number; since: number; away: boolean; left: boolean; level: number; fullAtNeed: number; issued: number; fullAtIssue: number }>();
  const issued = new Map<number, { at: number; full: number }>();
  const currentLatencies: number[] = [];
  const everNeeded = new Set<number>();
  const everUploaded = new Set<number>();
  const tail: { ms: number; currentMs: number; level: number; queueMs: number; fullMs: number; fetchMs: number; left: boolean }[] = [];

  const m = {
    frames: 0,
    fallbackFrames: 0,
    unacceptableFrames: 0,
    readbacks: 0,
    skippedFeedback: 0,
    listed: 0,
    listedHits: 0,
    latencies: [] as number[],
    timeline: [] as any[],
    tilesUploaded: 0,
    uploadStalls: 0,
    fallbackStreakStart: null as number | null,
    longestFallbackMs: 0,
    firstFrame: null as null | { ms: number; bytes: number; requests: number },
  };
  const traceLog: { t: number; pos: number[]; keys: number[] }[] = [];
  const uploadQueue: { ref: TileRef; bitmap?: ImageBitmap; raw?: Uint8Array }[] = [];
  let decodeMs = 0;
  let uploadMs = 0;
  let latestWanted: TileRef[] = [];
  let frameNo = 0;

  const decode = async (result: RangeResult) => {
    for (const ref of result.refs) {
      const slice = result.data.slice(ref.offset - result.start, ref.offset - result.start + ref.length);
      if (archive.codec === 3) {
        uploadQueue.push({ ref, raw: new Uint8Array(slice) });
        continue;
      }
      const decodeStart = performance.now();
      const bitmap = await createImageBitmap(new Blob([slice], { type: archive.codec === 2 ? 'image/png' : 'image/webp' }), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      decodeMs += performance.now() - decodeStart;
      uploadQueue.push({ ref, bitmap });
    }
  };
  const v2 =
    cfg.sched === 'v2'
      ? new SchedulerV2(
          archive,
          { maxConcurrent: cfg.concurrency, reserve: cfg.reserve, capBytes: cfg.capBytes, layout: cfg.chunks ? 'chunk' : archive.version === 3 ? 'region' : 'range' },
          (key) => cache.isResident(key),
          (ref, raw) => uploadQueue.push({ ref, raw }),
        )
      : null;
  const stageOne: Pick<Scheduler, 'want' | 'done' | 'isLoading' | 'pending' | 'wastedBytes' | 'tilesRequested' | 'slots' | 'onIssue'> & { aborted?: number; regionRequests?: number } =
    cfg.sched === 'region'
      ? new RegionScheduler(archive, { maxConcurrent: cfg.concurrency, full: cfg.regionMode === 'full' }, (key) => cache.isResident(key), (ref, raw) => uploadQueue.push({ ref, raw }))
      : new Scheduler(
          archive,
          { maxConcurrent: cfg.concurrency, mergeGap: cfg.mergeGap, maxRangeBytes: 512 * 1024 },
          (key) => cache.isResident(key),
          (r) => void decode(r),
        );
  const scheduler = v2 ?? stageOne;
  scheduler.onIssue = (refs) => {
    const at = performance.now();
    const full = scheduler.slots.fullMs();
    for (const ref of refs) {
      issued.set(ref.key, { at, full });
      const need = needs.get(ref.key);
      if (need && need.issued < 0) {
        need.issued = at;
        need.fullAtIssue = full;
      }
    }
  };

  const tailRefs: TileRef[] = [];
  for (let l = 0; l < levelCount; l++) {
    const lv = archive.levels[l];
    if (archive.version >= 2 || lv.tilesX * lv.tilesY <= cfg.tailMaxTiles) {
      for (let ty = 0; ty < lv.tilesY; ty++) for (let tx = 0; tx < lv.tilesX; tx++) {
        const ref = archive.tile(archive.keyOf(l, tx, ty));
        if (archive.version < 2 || ref.offset + ref.length <= archive.firstBlock!.byteLength) tailRefs.push(ref);
      }
    }
  }
  let tailStart = 0;
  let tailData: ArrayBuffer;
  if (archive.version >= 2) {
    tailData = archive.firstBlock!;
  } else {
    tailStart = Math.min(...tailRefs.map((r) => r.offset));
    const tailEnd = Math.max(...tailRefs.map((r) => r.offset + r.length));
    tailData = await archive.fetchRange(tailStart, tailEnd - tailStart);
  }
  tailRefs.forEach((r) => cache.pin(r.key));
  await decode({ refs: tailRefs, data: tailData, start: tailStart });

  const upload = () => {
    let n = 0;
    while (uploadQueue.length && (n < cfg.uploadsPerFrame || !tailReady)) {
      const item = uploadQueue[0];
      if (cache.isResident(item.ref.key)) {
        uploadQueue.shift();
        item.bitmap?.close();
        scheduler.done(item.ref.key);
        continue;
      }
      const slot = cache.allocate(item.ref.key, frameNo);
      if (slot === null) {
        m.uploadStalls++;
        break;
      }
      uploadQueue.shift();
      const [x, y, layer] = cache.slotOrigin(slot);
      const uploadStart = performance.now();
      if (item.raw) {
        device.queue.writeTexture({ texture: cache.atlas, origin: [x, y, layer] }, item.raw, { bytesPerRow: (cache.stride / 4) * 16, rowsPerImage: cache.stride / 4 }, [cache.stride, cache.stride, 1]);
      } else {
        device.queue.copyExternalImageToTexture({ source: item.bitmap!, flipY: false }, { texture: cache.atlas, origin: [x, y, layer] }, [cache.stride, cache.stride]);
        item.bitmap!.close();
      }
      uploadMs += performance.now() - uploadStart;
      cache.publish(item.ref, slot);
      scheduler.done(item.ref.key);
      const need = needs.get(item.ref.key);
      if (need) {
        const done = performance.now();
        const ms = done - need.first;
        m.latencies.push(ms);
        if (!need.away) currentLatencies.push(done - need.since);
        if (ms > 500) {
          const requested = need.issued >= 0;
          tail.push({
            ms: Math.round(ms),
            currentMs: need.away ? -1 : Math.round(done - need.since),
            level: need.level,
            queueMs: Math.round((requested ? need.issued : done) - need.since),
            fullMs: Math.round((requested ? need.fullAtIssue : scheduler.slots.fullMs()) - need.fullAtNeed),
            fetchMs: Math.round(requested ? done - need.issued : 0),
            left: need.left,
          });
        }
        needs.delete(item.ref.key);
      }
      issued.delete(item.ref.key);
      everUploaded.add(item.ref.key);
      m.tilesUploaded++;
      n++;
    }
    cache.flushPageTable();
  };
  let tailReady = false;
  upload();
  tailReady = true;
  const tReady = performance.now() - t0;

  const withAncestors = (keys: Uint32Array) => {
    const all = new Map<number, TileRef>();
    for (const key of keys) for (let r: TileRef | null = archive.tile(key); r && !all.has(r.key); r = archive.parent(r)) all.set(r.key, r);
    return all;
  };

  const prioritize = (listed: TileRef[], all: Map<number, TileRef>, predicted: Uint32Array, tileCounts: Uint32Array): Want[] => {
    const wants = new Map<number, Want>();
    const add = (ref: TileRef, cls: number, excess: number, coverage: number) => {
      const w = wants.get(ref.key);
      if (!w) return void wants.set(ref.key, { ref, cls, excess, coverage });
      w.cls = Math.min(w.cls, cls);
      w.excess = Math.max(w.excess, excess);
      w.coverage += coverage;
    };
    const chainOf = (leaf: TileRef) => {
      const chain: TileRef[] = [];
      for (let r: TileRef | null = leaf; r && !cache.isResident(r.key); r = archive.parent(r)) chain.push(r);
      return chain;
    };
    for (const leaf of listed) {
      const chain = chainOf(leaf);
      chain.forEach((ref, i) => add(ref, i === chain.length - 1 && chain.length >= 2 ? URGENT : VISIBLE, chain.length, tileCounts[leaf.key]));
    }
    for (const ref of all.values()) if (!cache.isResident(ref.key) && !wants.has(ref.key)) add(ref, VISIBLE, 0, 0);
    for (const key of predicted) {
      const chain = chainOf(archive.tile(key));
      for (const ref of chain) if (!all.has(ref.key)) add(ref, PREFETCH, chain.length, 1);
    }
    return [...wants.values()];
  };

  const processFeedback = (keys: Uint32Array, predicted: Uint32Array, tileCounts: Uint32Array) => {
    m.readbacks++;
    if (cfg.trace) traceLog.push({ t: Math.round(performance.now() - tStart), pos: lastPos.map((v) => Math.round(v * 1000) / 1000), keys: Array.from(keys) });
    const requested: TileRef[] = [];
    const all = new Map<number, TileRef>();
    for (const key of keys) {
      const ref = archive.tile(key);
      requested.push(ref);
      for (let r: TileRef | null = ref; r; r = archive.parent(r)) {
        if (all.has(r.key)) break;
        all.set(r.key, r);
      }
    }
    const now = performance.now();
    const listed = new Set(requested.map((r) => r.key));
    for (const [key, need] of needs) {
      if (!listed.has(key)) need.away = need.left = true;
      else if (need.away) {
        need.away = false;
        need.since = now;
        need.fullAtNeed = need.fullAtIssue = scheduler.slots.fullMs();
        need.issued = scheduler.isLoading(key) ? now : -1;
      }
    }
    for (const ref of requested) {
      m.listed++;
      if (cache.isResident(ref.key)) m.listedHits++;
      else if (!needs.has(ref.key)) {
        const full = scheduler.slots.fullMs();
        const flying = scheduler.isLoading(ref.key) ? issued.get(ref.key) : undefined;
        needs.set(ref.key, { first: now, since: now, away: false, left: false, level: ref.level, fullAtNeed: full, issued: flying ? now : -1, fullAtIssue: full });
      }
    }
    for (const key of all.keys()) {
      cache.touch(key, frameNo);
      everNeeded.add(key);
    }
    latestWanted = requested;
    if (v2) {
      for (const key of predicted) cache.touch(key, frameNo);
      v2.want(prioritize(requested, all, predicted, tileCounts), new Set([...all.keys(), ...predicted]));
    } else {
      stageOne.want([...all.values()]);
    }
  };

  const writeUniform = (viewProj: Float32Array, buffer = uniform) => {
    const data = new Float32Array(28);
    data.set(viewProj, 0);
    data.set([base.width, base.height, levelCount, 0], 16);
    data.set([cfg.atlasSize, cache.stride, archive.border, archive.payload], 20);
    data.set([cfg.debug, cfg.planeSize, 1 / cfg.feedbackDivisor, 8], 24);
    device.queue.writeBuffer(buffer, 0, data);
  };

  let tStart = performance.now();
  let lastSample = tStart;
  let stableFrames = 0;
  let finished = false;
  const sampleTimeline = (now: number) => {
    if (now - lastSample < 500) return;
    lastSample = now;
    m.timeline.push({
      t: Math.round(now - tStart),
      requests: archive.counters.requests,
      bytes: archive.counters.bytes,
      resident: cache.resident.size,
      pending: scheduler.pending(),
      frames: m.frames,
    });
  };

  const summarize = (values: number[]) => {
    const s = [...values].sort((a, b) => a - b);
    const at = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0);
    return { count: s.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
  };
  let predictedPasses = 0;

  const finish = (now: number) => {
    finished = true;
    const seconds = (now - tStart) / 1000;
    const sorted = [...m.latencies].sort((a, b) => a - b);
    const pct = (p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
    w.vtResults = {
      config: cfg,
      seconds,
      openMs: tOpen,
      tailReadyMs: tReady,
      frames: m.frames,
      fps: m.frames / seconds,
      fallbackFrames: m.fallbackFrames,
      unacceptableFrames: m.unacceptableFrames,
      aborted: scheduler.aborted ?? 0,
      regionRequests: scheduler.regionRequests ?? 0,
      hitRate: m.listed ? m.listedHits / m.listed : 1,
      listedTiles: m.listed,
      readbacks: m.readbacks,
      requests: archive.counters.requests,
      bytes: archive.counters.bytes,
      requestsPerSecond: archive.counters.requests / seconds,
      bytesPerSecond: archive.counters.bytes / seconds,
      maxInFlight: archive.counters.maxInFlight,
      meanFetchMs: archive.counters.fetchMs / archive.counters.requests,
      tilesUploaded: m.tilesUploaded,
      evictions: cache.evictions,
      wastedBytes: scheduler.wastedBytes,
      uploadStalls: m.uploadStalls,
      slotCount: cache.slotCount,
      firstFrame: m.firstFrame,
      decodeMs,
      uploadMs,
      codec: archive.codec,
      archiveVersion: archive.version,
      longestFallbackMs: Math.max(m.longestFallbackMs, m.fallbackStreakStart === null ? 0 : now - m.fallbackStreakStart),
      requestLog: archive.requestLog,
      currentMs: summarize(currentLatencies),
      tail,
      wasteBytes: archive.counters.bytes - [...everUploaded].filter((k) => everNeeded.has(k)).length * archive.tileBytes,
      preempted: v2?.preempted ?? 0,
      memoryHits: v2?.memoryHits ?? 0,
      predictedPasses,
      p99RequestMs: v2?.p99() ?? 0,
      unusedBytes: archive.counters.bytes - m.tilesUploaded * (archive.version >= 2 ? archive.tileBytes : 0),
      latencyMs: { count: sorted.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: sorted.length ? sorted[sorted.length - 1] : 0 },
      timeline: m.timeline,
      trace: traceLog,
      errors: w.vtErrors,
    };
    w.vtDone = true;
  };

  const renderPass = (encoder: GPUCommandEncoder, view: GPUTextureView, pipeline: GPURenderPipeline, group = terrainGroup) => {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(6);
    pass.end();
  };

  let queued = 0;
  let lastPos: number[] = [0, 0, 0];
  w.vtState = () => ({ frameNo, queued, readbacks: m.readbacks, pending: scheduler.pending(), uploads: uploadQueue.length, wanted: latestWanted.length, missing: latestWanted.filter((r) => !cache.isResident(r.key)).length, busy: stagingBusy.join(), stalls: m.uploadStalls, resident: cache.resident.size });
  const frame = (now: number) => {
    if (finished && cfg.mode === 'path') return;
    if (queued >= 2) return void requestAnimationFrame(frame);
    frameNo++;
    m.frames++;
    let pose;
    if (cfg.mode === 'path') {
      const u = (now - tStart) / cfg.duration;
      if (u >= 1) return finish(now);
      pose = pathPose(u, cfg.variant);
      lastPos = pose.pos;
    } else {
      pose = POSES[cfg.pose];
    }
    predictor.push(now, pose);
    writeUniform(viewProjection(pose.pos, pose.target, cfg.width / cfg.height));
    upload();
    const missing = latestWanted.some((r) => !cache.isResident(r.key));
    if (missing) m.fallbackFrames++;
    if (latestWanted.some((r) => !cache.isResident(r.key) && !(archive.parent(r) === null || cache.isResident(archive.parent(r)!.key)))) m.unacceptableFrames++;
    if (missing && m.fallbackStreakStart === null) m.fallbackStreakStart = now;
    if (!missing && m.fallbackStreakStart !== null) {
      m.longestFallbackMs = Math.max(m.longestFallbackMs, now - m.fallbackStreakStart);
      m.fallbackStreakStart = null;
    }
    if (m.firstFrame === null) {
      m.firstFrame = { ms: -1, bytes: archive.counters.bytes, requests: archive.counters.requests };
      const first = m.firstFrame;
      void device.queue.onSubmittedWorkDone().then(() => (first.ms = performance.now()));
    }
    const encoder = device.createCommandEncoder();
    const slotIndex = cfg.skip.includes('feedback') ? -1 : stagingBusy.indexOf(false);
    if (slotIndex >= 0) {
      const collect = (group: GPUBindGroup, offset: number) => {
        encoder.clearBuffer(counts);
        encoder.clearBuffer(found, 0, 4);
        renderPass(encoder, feedback.createView(), feedbackPipeline, group);
        const pass = encoder.beginComputePass();
        pass.setPipeline(dedupPipeline);
        pass.setBindGroup(0, dedupGroup);
        pass.dispatchWorkgroups(Math.ceil(fbW / 8), Math.ceil(fbH / 8));
        pass.end();
        encoder.copyBufferToBuffer(found, 0, staging[slotIndex], offset, foundSize);
      };
      const next = v2 && cfg.prefetch ? predictor.ahead(Math.min(1000, v2.p99() + 50)) : null;
      encoder.clearBuffer(staging[slotIndex], foundSize, 4);
      if (next) {
        writeUniform(viewProjection(next.pos, next.target, cfg.width / cfg.height), predictedUniform);
        collect(predictedGroup, foundSize);
        predictedPasses++;
      }
      collect(terrainGroup, 0);
      encoder.copyBufferToBuffer(counts, 0, staging[slotIndex], 2 * foundSize, archive.tileCount * 4);
      stagingBusy[slotIndex] = true;
    } else {
      m.skippedFeedback++;
    }
    if (!cfg.skip.includes('color')) {
      renderPass(encoder, colorTarget.createView(), colorPipeline);
      if (wantShot) encoder.copyTextureToBuffer({ texture: colorTarget }, { buffer: shotBuffer, bytesPerRow: paddedRow }, [cfg.width, cfg.height]);
    }
    device.queue.submit([encoder.finish()]);
    queued++;
    void device.queue.onSubmittedWorkDone().then(() => queued--);
    if (slotIndex >= 0) {
      const buf = staging[slotIndex];
      buf.mapAsync(GPUMapMode.READ).then(() => {
        const data = new Uint32Array(buf.getMappedRange().slice(0));
        buf.unmap();
        stagingBusy[slotIndex] = false;
        const list = (at: number) => data.slice(at + 1, at + 1 + Math.min(data[at], KEY_CAPACITY));
        processFeedback(list(0), list(foundSize / 4), data.subarray(foundSize / 2));
      });
    }
    if (wantShot) {
      wantShot = false;
      void device.queue.onSubmittedWorkDone().then(present);
    }
    sampleTimeline(now);
    if (cfg.shots.length && shotIndex < cfg.shots.length && now - tStart >= cfg.shots[shotIndex]) {
      wantShot = true;
      shotIndex++;
    }
    if (cfg.mode === 'pose' && !cfg.shots.length) {
      const settled = !missing && scheduler.pending() === 0 && uploadQueue.length === 0 && m.readbacks > 2;
      stableFrames = settled ? stableFrames + 1 : 0;
      if (stableFrames > 10 && !w.vtStillReady) {
        w.vtStillReady = true;
        wantShot = true;
        finish(now);
        finished = false;
      }
    }
    requestAnimationFrame(frame);
  };
  tStart = performance.now();
  lastSample = tStart;
  requestAnimationFrame(frame);
}

main().catch((e) => {
  console.error(e);
  w.vtErrors.push(String(e?.stack ?? e));
  w.vtDone = true;
});
