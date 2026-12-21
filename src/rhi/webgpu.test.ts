import { describe, expect, it } from 'bun:test';
import type { RhiBindGroupLayout, RhiCommandEncoder, RhiDevice, RhiShaderModule } from './rhi.js';
import { webgpuDevice } from './webgpu.js';

function recording(options: { error?: string } = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const record =
    (name: string, result: (...args: unknown[]) => unknown = () => ({ made: name })) =>
    (...args: unknown[]) => {
      calls.push({ name, args });
      return result(...args);
    };
  const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const buffer = (d: unknown) => {
    const size = (d as { size: number }).size;
    const mapped = new Uint8Array(size);
    mapped.set(bytes.subarray(0, Math.min(size, bytes.length)));
    return {
      size,
      mapAsync: record('mapAsync', async () => {}),
      getMappedRange: record('getMappedRange', () => mapped.buffer),
      unmap: record('unmap'),
      destroy: record('buffer.destroy'),
    };
  };
  const pass = {
    setPipeline() {},
    draw: record('draw'),
    drawIndexed: record('drawIndexed'),
    drawIndirect: record('drawIndirect'),
    drawIndexedIndirect: record('drawIndexedIndirect'),
    dispatchWorkgroups() {},
    end() {},
  };
  const encoder = {
    beginRenderPass: record('beginRenderPass', () => pass),
    beginComputePass: record('beginComputePass', () => pass),
    copyBufferToBuffer: record('copyBufferToBuffer'),
    copyTextureToBuffer: record('copyTextureToBuffer'),
    finish: record('finish', () => ({ finished: true })),
  };
  const native = {
    features: new Set(['shader-f16']),
    limits: { maxTextureDimension2D: 8192, maxBindGroups: 4 },
    queue: {
      submit: record('submit'),
      writeBuffer: record('writeBuffer'),
      writeTexture: record('writeTexture'),
      onSubmittedWorkDone: record('onSubmittedWorkDone', async () => {}),
    },
    createBuffer: record('createBuffer', buffer),
    createTexture: record('createTexture', (d) => ({
      width: (d as { size: number[] }).size[0],
      height: (d as { size: number[] }).size[1],
      format: (d as { format: string }).format,
      mipLevelCount: (d as { mipLevelCount?: number }).mipLevelCount ?? 1,
      depthOrArrayLayers: (d as { size: number[] }).size[2],
      createView: record('createView', () => ({ view: true })),
      destroy: record('texture.destroy'),
    })),
    createSampler: record('createSampler'),
    createShaderModule: record('createShaderModule'),
    createBindGroupLayout: record('createBindGroupLayout'),
    createPipelineLayout: record('createPipelineLayout', () => ({ pipelineLayout: true })),
    createBindGroup: record('createBindGroup'),
    createComputePipelineAsync: record('createComputePipelineAsync', async () => ({})),
    createRenderPipelineAsync: record('createRenderPipelineAsync', async () => ({})),
    createCommandEncoder: record('createCommandEncoder', () => encoder),
    pushErrorScope: record('pushErrorScope'),
    popErrorScope: record('popErrorScope', async () =>
      options.error === undefined ? null : { message: options.error },
    ),
    destroy: record('destroy'),
  };
  const args = (name: string) => calls.filter((c) => c.name === name).map((c) => c.args);
  return { native, calls, args, encoder, pass };
}

describe('the WebGPU backend of the RHI', () => {
  it('reports its capabilities from the device', () => {
    const { native } = recording();
    const rhi: RhiDevice = webgpuDevice(native);
    expect(rhi.backend).toBe('webgpu');
    expect(rhi.native).toBe(native);
    expect(rhi.caps.compute).toBe('native');
    expect(rhi.caps.shaderLanguage).toBe('wgsl');
    expect(rhi.caps.limits).toEqual({ maxTextureDimension2D: 8192, maxBindGroups: 4 });
    expect(Object.isFrozen(rhi.caps.limits)).toBe(true);
    expect(rhi.caps.hasFeature('shader-f16')).toBe(true);
    expect(rhi.caps.hasFeature('timestamp-query')).toBe(false);
  });

  it('makes a buffer with the usage flags of its usage names, and gives the native buffer', () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const b = rhi.createBuffer({ size: 64, usage: ['storage', 'copy-src', 'copy-dst'] });
    expect(args('createBuffer')).toEqual([[{ size: 64, usage: 0x80 | 0x4 | 0x8 }]]);
    expect(b.size).toBe(64);
    expect(rhi.toNative(b)).toBe(b);
    rhi.createBuffer({ size: 16, usage: ['map-read', 'copy-dst'] });
    rhi.createBuffer({ size: 16, usage: ['uniform', 'vertex', 'index'] });
    expect(args('createBuffer').map(([d]) => (d as { usage: number }).usage)).toEqual([
      0x8c,
      0x1 | 0x8,
      0x40 | 0x20 | 0x10,
    ]);
    const data = new Uint32Array(2);
    rhi.writeBuffer(b, 4, data);
    expect(args('writeBuffer')).toEqual([[b, 4, data]]);
    rhi.destroyBuffer(b);
    expect(args('buffer.destroy')).toHaveLength(1);
  });

  it('reads a mapped buffer back as a copy, and unmaps it', async () => {
    const { native, calls } = recording();
    const rhi = webgpuDevice(native);
    const b = rhi.createBuffer({ size: 8, usage: ['map-read', 'copy-dst'] });
    const bytes = await rhi.readBuffer(b);
    expect([...new Uint8Array(bytes)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(calls.map((c) => c.name).slice(1)).toEqual(['mapAsync', 'getMappedRange', 'unmap']);
    expect(calls[1]!.args).toEqual([1]);
  });

  it('makes a texture with the flags of its usage names, and names only the fields it is given', () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({
      size: [4, 2, 1],
      format: 'rgba16float',
      dimension: '2d',
      sampleCount: 1,
      usage: ['render', 'sampled', 'copy-src', 'copy-dst', 'storage'],
    });
    rhi.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: ['sampled', 'copy-dst'] });
    expect(args('createTexture')).toEqual([
      [
        {
          size: [4, 2, 1],
          format: 'rgba16float',
          dimension: '2d',
          sampleCount: 1,
          usage: 0x10 | 0x04 | 0x01 | 0x02 | 0x08,
        },
      ],
      [{ size: [1, 1, 1], format: 'rgba8unorm', usage: 0x04 | 0x02 }],
    ]);
    expect([t.width, t.height, t.format]).toEqual([4, 2, 'rgba16float']);
    const pixel = new Uint8Array(8).fill(255);
    rhi.writeTexture(t, pixel, { bytesPerRow: 8, width: 1, height: 1 });
    expect(args('writeTexture')).toEqual([[{ texture: t }, pixel, { bytesPerRow: 8 }, [1, 1, 1]]]);
    expect<unknown>(rhi.createView(t)).toEqual({ view: true });
    rhi.destroyTexture(t);
    expect(args('texture.destroy')).toHaveLength(1);
  });

  it('reads a texture back through rows of 256 bytes, submitted before it awaits', async () => {
    const { native, args, calls } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({ size: [3, 2, 1], format: 'depth32float', usage: ['copy-src'] });
    const read = rhi.readTexture(t, 4);
    expect(calls.map((c) => c.name)).toContain('submit');
    const out = await read;
    expect(args('createBuffer')).toEqual([[{ size: 512, usage: 0x1 | 0x8 }]]);
    expect(args('copyTextureToBuffer')).toEqual([
      [
        { texture: t, aspect: 'depth-only' },
        { buffer: expect.anything(), bytesPerRow: 256 },
        [3, 2, 1],
      ],
    ]);
    expect(out).toHaveLength(3 * 4 * 2);
    expect([...out.subarray(0, 8)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(args('buffer.destroy')).toHaveLength(1);
  });

  it('makes a texture of mip levels, and views, writes and reads one level of it', async () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({
      size: [8, 4, 1],
      format: 'rgba8unorm',
      mipLevelCount: 4,
      usage: ['sampled', 'copy-dst', 'copy-src'],
    });
    expect(args('createTexture')).toEqual([
      [{ size: [8, 4, 1], format: 'rgba8unorm', mipLevelCount: 4, usage: 0x04 | 0x02 | 0x01 }],
    ]);
    expect(t.mipLevelCount).toBe(4);
    rhi.createView(t);
    rhi.createView(t, { baseMipLevel: 1 });
    rhi.createView(t, { baseMipLevel: 2, mipLevelCount: 2 });
    expect(args('createView')).toEqual([
      [],
      [{ baseMipLevel: 1, mipLevelCount: 3 }],
      [{ baseMipLevel: 2, mipLevelCount: 2 }],
    ]);
    const texel = new Uint8Array(32 * 4);
    rhi.writeTexture(t, texel, { bytesPerRow: 8, width: 2, height: 1, mipLevel: 2 });
    rhi.writeTexture(t, texel, { bytesPerRow: 32, width: 8, height: 4 });
    expect(args('writeTexture')).toEqual([
      [{ texture: t, mipLevel: 2 }, texel, { bytesPerRow: 8 }, [2, 1, 1]],
      [{ texture: t }, texel, { bytesPerRow: 32 }, [8, 4, 1]],
    ]);
    await rhi.readTexture(t, 4, { mipLevel: 1 });
    expect(args('copyTextureToBuffer')).toEqual([
      [{ texture: t, mipLevel: 1 }, { buffer: expect.anything(), bytesPerRow: 256 }, [4, 2, 1]],
    ]);
    await rhi.readTexture(t, 4, { mipLevel: 3 });
    expect(args('copyTextureToBuffer')[1]![2]).toEqual([1, 1, 1]);
  });

  it('refuses a mip level, a view range and a mip count that the texture cannot have', async () => {
    const { native } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({
      size: [8, 4, 1],
      format: 'rgba8unorm',
      mipLevelCount: 4,
      usage: ['sampled'],
    });
    const px = new Uint8Array(4);
    expect(() =>
      rhi.writeTexture(t, px, { bytesPerRow: 4, width: 1, height: 1, mipLevel: 4 }),
    ).toThrow('writeTexture: mip level 4 is not one of the 4 levels of this texture.');
    await expect(rhi.readTexture(t, 4, { mipLevel: -1 })).rejects.toThrow(
      'readTexture: mip level -1 is not one of the 4 levels of this texture.',
    );
    expect(() => rhi.createView(t, { baseMipLevel: 3, mipLevelCount: 2 })).toThrow(
      'The view of mip levels 3 to 4 is not in this texture, which has 4 mip levels.',
    );
    expect(() => rhi.createView(t, { mipLevelCount: 0 })).toThrow(TypeError);
    const make =
      (mipLevelCount: number, extra: object = {}) =>
      () =>
        rhi.createTexture({
          size: [8, 4, 1],
          format: 'rgba8unorm',
          mipLevelCount,
          usage: ['sampled'],
          ...extra,
        });
    expect(make(0)).toThrow('A texture of 8x4 has 1 to 4 mip levels, got 0.');
    expect(make(5)).toThrow('A texture of 8x4 has 1 to 4 mip levels, got 5.');
    expect(make(2, { sampleCount: 4 })).toThrow('A multisampled texture has one mip level, got 2.');
    expect(make(2, { size: [8, 4, 2] })).toThrow(
      'A 3D or layered texture with more than one mip level is not supported yet.',
    );
    expect(make(2, { dimension: '3d' })).toThrow(
      'A 3D or layered texture with more than one mip level is not supported yet.',
    );
  });

  it('passes the LOD clamps and the mip filter to the sampler, and refuses an inverted clamp', () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const base = {
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    } as const;
    rhi.createSampler({ ...base, lodMinClamp: 1, lodMaxClamp: 3 });
    expect(args('createSampler')).toEqual([[{ ...base, lodMinClamp: 1, lodMaxClamp: 3 }]]);
    expect(() => rhi.createSampler({ ...base, lodMinClamp: 4, lodMaxClamp: 3 })).toThrow(
      'createSampler: the lod clamps 4..3 are not a range from 0.',
    );
    expect(() => rhi.createSampler({ ...base, lodMinClamp: 33 })).toThrow(
      'createSampler: the lod clamps 33..32 are not a range from 0.',
    );
    expect(() => rhi.createSampler({ ...base, lodMinClamp: -1 })).toThrow(
      'createSampler: the lod clamps -1..32 are not a range from 0.',
    );
    expect(() => rhi.createSampler({ ...base, lodMaxClamp: Number.NaN })).toThrow(
      'createSampler: the lod clamps 0..NaN are not a range from 0.',
    );
    expect(() => rhi.createSampler({ ...base, lodMinClamp: Number.NaN })).toThrow(TypeError);
  });

  it('writes and reads one layer, origin and level with the exact native calls', async () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({ size: [8, 4, 3], format: 'rgba8unorm', usage: ['copy-dst'] });
    const px = new Uint8Array(64);
    rhi.writeTexture(t, px, { bytesPerRow: 16, width: 4, height: 2, layer: 2 });
    rhi.writeTexture(t, px, { bytesPerRow: 16, width: 4, height: 2, origin: [4, 2] });
    rhi.writeTexture(t, px, { bytesPerRow: 16, width: 2, height: 2, layer: 1, origin: [1, 0] });
    expect(args('writeTexture')).toEqual([
      [{ texture: t, origin: [0, 0, 2] }, px, { bytesPerRow: 16 }, [4, 2, 1]],
      [{ texture: t, origin: [4, 2, 0] }, px, { bytesPerRow: 16 }, [4, 2, 1]],
      [{ texture: t, origin: [1, 0, 1] }, px, { bytesPerRow: 16 }, [2, 2, 1]],
    ]);
    await rhi.readTexture(t, 4, { layer: 2 });
    expect(args('copyTextureToBuffer')).toEqual([
      [
        { texture: t, origin: [0, 0, 2] },
        { buffer: expect.anything(), bytesPerRow: 256 },
        [8, 4, 1],
      ],
    ]);
  });

  it('refuses a layer, an origin and a size that the texture cannot take', async () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({ size: [4, 4, 2], format: 'rgba8unorm', usage: ['copy-dst'] });
    const px = new Uint8Array(64);
    const write = (region: object) => () =>
      rhi.writeTexture(t, px, { bytesPerRow: 16, width: 2, height: 2, ...region });
    expect(write({ layer: 2 })).toThrow(
      new TypeError('writeTexture: layer 2 is not one of the 2 layers of this texture.'),
    );
    expect(write({ layer: -1 })).toThrow(
      'writeTexture: layer -1 is not one of the 2 layers of this texture.',
    );
    expect(write({ layer: 0.5 })).toThrow(
      'writeTexture: layer 0.5 is not one of the 2 layers of this texture.',
    );
    expect(write({ origin: [3, 3] })).toThrow(
      new TypeError('writeTexture: the region 3, 3, 2x2 is outside level 0, which is 4x4.'),
    );
    expect(write({ origin: [-1, 0] })).toThrow(
      new TypeError('writeTexture: the origin -1, 0 is not a pair of whole numbers of 0 or more.'),
    );
    expect(write({ origin: [0, 1.5] })).toThrow(
      'writeTexture: the origin 0, 1.5 is not a pair of whole numbers of 0 or more.',
    );
    expect(write({ width: 0 })).toThrow(
      new TypeError(
        'writeTexture: a 0x2 region has no texels: each side is a whole number of 1 or more.',
      ),
    );
    expect(write({ height: 0 })).toThrow('writeTexture: a 2x0 region has no texels');
    await expect(rhi.readTexture(t, 4, { layer: 5 })).rejects.toThrow(
      'readTexture: layer 5 is not one of the 2 layers of this texture.',
    );
    expect(args('writeTexture')).toEqual([]);
    expect(args('copyTextureToBuffer')).toEqual([]);
  });

  it('refuses a write region larger than its level, and a zero-size texture, with plain words', () => {
    const { native } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({
      size: [4, 4, 1],
      format: 'rgba8unorm',
      mipLevelCount: 3,
      usage: ['sampled', 'copy-dst'],
    });
    const px = new Uint8Array(64);
    expect(() =>
      rhi.writeTexture(t, px, { bytesPerRow: 16, width: 4, height: 4, mipLevel: 1 }),
    ).toThrow('writeTexture: the region 0, 0, 4x4 is outside level 1, which is 2x2.');
    expect(() => rhi.writeTexture(t, px, { bytesPerRow: 16, width: 2, height: 5 })).toThrow(
      TypeError,
    );
    expect(() =>
      rhi.writeTexture(t, px, { bytesPerRow: 8, width: 2, height: 2, mipLevel: 1 }),
    ).not.toThrow();
    expect(() =>
      rhi.createTexture({
        size: [0, 0, 1],
        format: 'rgba8unorm',
        mipLevelCount: 2,
        usage: ['sampled'],
      }),
    ).toThrow('A texture of 0x0 has 1 to 1 mip levels, got 2.');
  });

  it('reads the mip count of a host texture, and one of a texture of the canvas', () => {
    const { native } = recording();
    const rhi = webgpuDevice(native);
    const host = { createView() {}, mipLevelCount: 5 };
    expect(rhi.fromNative('texture', host)?.mipLevelCount).toBe(5);
    const canvas = { getCurrentTexture: () => ({ mipLevelCount: 1 }) };
    expect(rhi.currentTexture(canvas as never).mipLevelCount).toBe(1);
  });

  it('turns a render pipeline into the descriptor WebGPU takes', async () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const module = rhi.createShaderModule('@vertex fn vs() {}');
    expect(args('createShaderModule')).toEqual([[{ code: '@vertex fn vs() {}' }]]);
    const layout = rhi.createBindGroupLayout([
      { binding: 0, visibility: 0x1 | 0x2, buffer: { type: 'uniform' } },
    ]);
    expect(args('createBindGroupLayout')).toEqual([
      [{ entries: [{ binding: 0, visibility: 3, buffer: { type: 'uniform' } }] }],
    ]);
    await rhi.createRenderPipeline({
      layouts: [layout],
      module,
      vertex: { entryPoint: 'vs', buffers: [] },
      fragment: { entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      constants: { '0': 2 },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      depthStencil: {
        format: 'depth24plus-stencil8',
        compare: 'less',
        write: true,
        bias: { constant: 2, slopeScale: 0, clamp: 0 },
        stencil: {
          front: { compare: 'always', failOp: 'keep', depthFailOp: 'keep', passOp: 'replace' },
          back: { compare: 'always', failOp: 'keep', depthFailOp: 'keep', passOp: 'keep' },
          readMask: 0xff,
          writeMask: 0x0f,
        },
      },
      multisample: { count: 4, mask: 0xffffffff },
    });
    expect(args('createPipelineLayout')).toEqual([[{ bindGroupLayouts: [layout] }]]);
    expect(args('createRenderPipelineAsync')).toEqual([
      [
        {
          layout: { pipelineLayout: true },
          vertex: { module, entryPoint: 'vs', buffers: [], constants: { '0': 2 } },
          fragment: {
            module,
            entryPoint: 'fs',
            targets: [{ format: 'rgba8unorm' }],
            constants: { '0': 2 },
          },
          primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
          depthStencil: {
            format: 'depth24plus-stencil8',
            depthCompare: 'less',
            depthWriteEnabled: true,
            depthBias: 2,
            stencilFront: {
              compare: 'always',
              failOp: 'keep',
              depthFailOp: 'keep',
              passOp: 'replace',
            },
            stencilBack: { compare: 'always', failOp: 'keep', depthFailOp: 'keep', passOp: 'keep' },
            stencilReadMask: 0xff,
            stencilWriteMask: 0x0f,
          },
          multisample: { count: 4 },
        },
      ],
    ]);
  });

  it('leaves out of a pipeline what the description does not have', async () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const module = {} as RhiShaderModule;
    await rhi.createRenderPipeline({
      layouts: [],
      module,
      vertex: { entryPoint: 'vs', buffers: [] },
      primitive: { topology: 'point-list', cullMode: 'back', frontFace: 'cw' },
      multisample: { count: 1, mask: 0xffffffff },
    });
    await rhi.createComputePipeline({ layouts: [], module, entryPoint: 'main' });
    expect(args('createRenderPipelineAsync')).toStrictEqual([
      [
        {
          layout: { pipelineLayout: true },
          vertex: { module, entryPoint: 'vs', buffers: [] },
          primitive: { topology: 'point-list', cullMode: 'back', frontFace: 'cw' },
        },
      ],
    ]);
    expect(args('createComputePipelineAsync')).toStrictEqual([
      [{ layout: { pipelineLayout: true }, compute: { module, entryPoint: 'main' } }],
    ]);
  });

  it('rejects with the native error when a pipeline cannot be made', async () => {
    const { native } = recording();
    native.createComputePipelineAsync = async () => {
      throw new Error('bad entry point');
    };
    const rhi = webgpuDevice(native);
    await expect(
      rhi.createComputePipeline({ layouts: [], module: {} as RhiShaderModule, entryPoint: 'x' }),
    ).rejects.toThrow('bad entry point');
  });

  it('binds each kind of resource as WebGPU takes it', () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const buffer = rhi.createBuffer({ size: 32, usage: ['storage'] });
    const view = rhi.createView(
      rhi.createTexture({ size: [1, 1, 1], format: 'r8unorm', usage: [] }),
    );
    const sampler = rhi.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'nearest',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'clamp-to-edge',
      compare: 'less',
    });
    expect(args('createSampler')).toEqual([
      [
        {
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'nearest',
          addressModeU: 'repeat',
          addressModeV: 'repeat',
          addressModeW: 'clamp-to-edge',
          compare: 'less',
        },
      ],
    ]);
    const external = { external: true };
    const layout = {} as RhiBindGroupLayout;
    rhi.createBindGroup(layout, [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: { buffer, size: 20 } },
      { binding: 2, resource: { view } },
      { binding: 3, resource: { sampler } },
      { binding: 4, resource: { native: external } },
    ]);
    expect(args('createBindGroup')).toStrictEqual([
      [
        {
          layout,
          entries: [
            { binding: 0, resource: { buffer } },
            { binding: 1, resource: { buffer, size: 20 } },
            { binding: 2, resource: view },
            { binding: 3, resource: sampler },
            { binding: 4, resource: external },
          ],
        },
      ],
    ]);
  });

  it('records a render pass with its attachments, and finishes the encoder at the submit', async () => {
    const { native, args, calls, pass } = recording();
    const rhi = webgpuDevice(native);
    const encoder = rhi.createCommandEncoder();
    const color = { color: true } as never;
    const depth = { depth: true } as never;
    const p = encoder.beginRenderPass({
      colorAttachments: [
        { view: color, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
      ],
      depthStencilAttachment: { view: depth, depthReadOnly: true },
    });
    expect<unknown>(p).toBe(pass);
    expect(rhi.toNative(p)).toBe(pass);
    expect(args('beginRenderPass')).toStrictEqual([
      [
        {
          colorAttachments: [
            { view: color, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
          ],
          depthStencilAttachment: { view: depth, depthReadOnly: true },
        },
      ],
    ]);
    const a = rhi.createBuffer({ size: 4, usage: ['copy-src'] });
    const b = rhi.createBuffer({ size: 4, usage: ['copy-dst'] });
    encoder.copyBufferToBuffer(a, 0, b, 0, 4);
    expect(args('copyBufferToBuffer')).toEqual([[a, 0, b, 0, 4]]);
    expect(args('finish')).toEqual([]);
    const done = rhi.submit([encoder]);
    expect(args('finish')).toHaveLength(1);
    expect(args('submit')).toEqual([[[{ finished: true }]]]);
    await done;
    expect(calls.map((c) => c.name)).toContain('onSubmittedWorkDone');
  });

  it('hands the offsets of a draw to the native pass as they are', () => {
    const { native, args } = recording();
    const p = webgpuDevice(native).createCommandEncoder().beginRenderPass({ colorAttachments: [] });
    p.draw(3, 2, 4, 5);
    p.drawIndexed(6, 2, 3, 4, 5);
    expect(args('draw')).toEqual([[3, 2, 4, 5]]);
    expect(args('drawIndexed')).toEqual([[6, 2, 3, 4, 5]]);
  });

  it('hands the buffer and the byte offset of an indirect draw to the native pass as they are', () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const record = rhi.createBuffer({ size: 64, usage: ['indirect', 'copy-dst'] });
    const p = rhi.createCommandEncoder().beginRenderPass({ colorAttachments: [] });
    p.drawIndirect(record, 16);
    p.drawIndexedIndirect(record, 36);
    expect(args('drawIndirect')).toEqual([[record, 16]]);
    expect(args('drawIndexedIndirect')).toEqual([[record, 36]]);
  });

  it('gives the native encoder for the escape hatch, and takes a host encoder back', () => {
    const { native, encoder } = recording();
    const rhi = webgpuDevice(native);
    const made = rhi.createCommandEncoder();
    expect(rhi.toNative(made)).toBe(encoder);
    expect(rhi.fromNative('encoder', made)).toBe(made);
    const host = rhi.fromNative('encoder', encoder) as RhiCommandEncoder;
    expect(host).not.toBe(encoder);
    expect(rhi.toNative(host)).toBe(encoder);
    host.beginComputePass();
  });

  it('takes a host object only as the kind it is', () => {
    const { native, pass } = recording();
    const rhi = webgpuDevice(native);
    const gpuBuffer = { size: 4, mapAsync() {}, getMappedRange() {} };
    const gpuTexture = { width: 1, height: 1, format: 'r8unorm', createView() {} };
    const context = { getCurrentTexture: () => gpuTexture };
    expect<unknown>(rhi.fromNative('buffer', gpuBuffer)).toBe(gpuBuffer);
    expect(rhi.fromNative('buffer', { size: 4 })).toBeUndefined();
    expect<unknown>(rhi.fromNative('texture', gpuTexture)).toBe(gpuTexture);
    expect(rhi.fromNative('texture', context)).toBeUndefined();
    const canvas = rhi.fromNative('canvas', context)!;
    expect<unknown>(canvas).toBe(context);
    expect<unknown>(rhi.currentTexture(canvas)).toBe(gpuTexture);
    expect(rhi.fromNative('canvas', gpuTexture)).toBeUndefined();
    expect<unknown>(rhi.fromNative('compute-pass', pass)).toBe(pass);
    expect(rhi.fromNative('compute-pass', {})).toBeUndefined();
    expect<unknown>(rhi.fromNative('render-pass', pass)).toBe(pass);
    expect(rhi.fromNative('render-pass', { setPipeline: 1, draw: 2 })).toBeUndefined();
    expect(rhi.fromNative('encoder', {})).toBeUndefined();
    const anything = {};
    expect<unknown>(rhi.fromNative('view', anything)).toBe(anything);
    expect<unknown>(rhi.fromNative('sampler', anything)).toBe(anything);
  });

  it('reports a validation error by its message', async () => {
    const clean = recording();
    const rhi = webgpuDevice(clean.native);
    rhi.pushValidationScope();
    expect(clean.args('pushErrorScope')).toEqual([['validation']]);
    expect(await rhi.popValidationScope()).toBeNull();
    const failing = webgpuDevice(recording({ error: 'binding 0 is too small' }).native);
    failing.pushValidationScope();
    expect(await failing.popValidationScope()).toBe('binding 0 is too small');
  });

  it('destroys the native device, and a device with no destroy is left as it is', () => {
    const { native, args } = recording();
    webgpuDevice(native).destroy();
    expect(args('destroy')).toHaveLength(1);
    const bare = recording().native as { destroy?: unknown };
    delete bare.destroy;
    expect(() => webgpuDevice(bare).destroy()).not.toThrow();
  });
});

describe('the WebGPU backend with a host texture', () => {
  const host = (layers: number, freeze = false) => {
    const t = {
      width: 4,
      height: 4,
      format: 'rgba8unorm',
      mipLevelCount: 1,
      depthOrArrayLayers: layers,
      createView: () => ({}),
      destroy: () => {},
    };
    return freeze ? Object.freeze(t) : t;
  };

  it('reads the layer count of the host texture and refuses layer 5 of 2', async () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.fromNative('texture', host(2, true))!;
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(16), { bytesPerRow: 8, width: 2, height: 1, layer: 5 }),
    ).toThrow('writeTexture: layer 5 is not one of the 2 layers of this texture.');
    await expect(rhi.readTexture(t, 4, { layer: 5 })).rejects.toThrow(
      'readTexture: layer 5 is not one of the 2 layers of this texture.',
    );
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(16), { bytesPerRow: 8, width: 2, height: 1, layer: 1 }),
    ).not.toThrow();
    expect(args('writeTexture')).toHaveLength(1);
  });

  it('takes a host texture without layers as one layer', () => {
    const { native } = recording();
    const rhi = webgpuDevice(native);
    const { depthOrArrayLayers: _, ...flat } = host(1);
    const t = rhi.fromNative('texture', flat)!;
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(16), { bytesPerRow: 8, width: 2, height: 1, layer: 1 }),
    ).toThrow('writeTexture: layer 1 is not one of the 1 layers of this texture.');
  });

  it('refuses a short row and short data, and calls nothing', () => {
    const { native, args } = recording();
    const rhi = webgpuDevice(native);
    const t = rhi.createTexture({ size: [4, 4, 1], format: 'rgba8unorm', usage: ['copy-dst'] });
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(64), { bytesPerRow: 7, width: 2, height: 2 }),
    ).toThrow('writeTexture: a row of 2 texels takes at least 8 bytes; bytesPerRow is 7.');
    expect(() =>
      rhi.writeTexture(t, new Uint8Array(15), { bytesPerRow: 8, width: 2, height: 2 }),
    ).toThrow(
      'writeTexture: a 2x2 region of 4-byte texels takes at least 16 bytes in rows of 8 bytes; got 15 bytes.',
    );
    expect(args('writeTexture')).toEqual([]);
  });
});
