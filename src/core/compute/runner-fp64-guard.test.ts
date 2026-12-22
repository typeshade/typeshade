import { describe, expect, it } from 'bun:test';
import {
  bitcastU32,
  builtin,
  f32T,
  fn,
  If,
  module,
  resource,
  Return,
  storageBuffer,
  toF32,
  toF64,
  u32T,
  vec3uT,
  vec4uT,
  voidT,
  type ModuleDecl,
} from '../ir/index.js';
import { fp64Guard } from '../fp64/df64-lib.js';
import { createComputeRunner, type GpuDeviceLike } from '../../compute.js';
import { attempt, glStub, kernelOf, runnerOn } from './runner-webgl2-contract-fixtures.js';

const PINNED = fp64Guard({ group: 0, binding: 5 }).binding;
const pinning = (m: ModuleDecl): ModuleDecl => ({ ...m, bindings: [...m.bindings, PINNED] });

function kernelWithDoubles(): ModuleDecl {
  const input = storageBuffer('feat_data', f32T, { group: 0, binding: 0, access: 'read' });
  const out = storageBuffer('out_value', u32T, { group: 0, binding: 1, access: 'read_write' });
  const dispatch = resource('u_dispatch', vec4uT, { group: 0, binding: 2 });
  const kernel = fn(
    'widen',
    { gid: builtin('global_invocation_id', vec3uT) },
    voidT,
    ({ gid }) => {
      const i = gid.x;
      If(i.ge(dispatch.node.x), () => {
        Return();
      });
      const wide = toF64(input.at(i));
      out.at(i).assign(bitcastU32(toF32(wide.add(wide.mul(wide)))));
    },
    { stage: 'compute', portable: true },
  );
  return module({
    bindings: [input.binding, out.binding, dispatch.binding],
    funcs: [kernel],
  });
}

function deviceStub() {
  const textures: { spec: unknown; destroyed: number }[] = [];
  const written: unknown[] = [];
  const entries: { binding: number; resource: unknown }[] = [];
  const nothing = (): undefined => undefined;
  const device = {
    createShaderModule: nothing,
    createComputePipeline: () => ({ getBindGroupLayout: nothing }),
    createBuffer: (d: { size: number }) => ({
      mapAsync: () => Promise.resolve(),
      getMappedRange: () => new ArrayBuffer(d.size),
      unmap: nothing,
      destroy: nothing,
    }),
    createTexture: (spec: unknown) => {
      const texture = { spec, destroyed: 0 };
      textures.push(texture);
      return {
        createView: () => ({ of: texture }),
        destroy: () => {
          texture.destroyed += 1;
        },
      };
    },
    createBindGroup: (d: { entries: { binding: number; resource: unknown }[] }) => {
      entries.push(...d.entries);
    },
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline: nothing,
        setBindGroup: nothing,
        dispatchWorkgroups: nothing,
        end: nothing,
      }),
      copyBufferToBuffer: nothing,
      finish: nothing,
    }),
    queue: {
      writeBuffer: nothing,
      writeTexture: (...args: unknown[]) => written.push(args.slice(1)),
      submit: nothing,
    },
  };
  return { device: device as unknown as GpuDeviceLike, textures, written, entries };
}

describe('createComputeRunner binds the guard of a kernel that computes with doubles', () => {
  it('as a white 1x1 texture beside the three buffers on WebGPU, until dispose()', async () => {
    const s = deviceStub();
    const runner = await createComputeRunner(kernelWithDoubles(), {
      prefer: ['webgpu'],
      device: s.device,
    });
    await runner.run(new Float32Array(4));
    await runner.run(new Float32Array(4));
    expect(s.textures).toEqual([
      { spec: { size: [1, 1], format: 'rgba8unorm', usage: 0x2 | 0x4 }, destroyed: 0 },
    ]);
    expect(s.written).toEqual([[new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]]]);
    expect(s.entries.map((e) => e.binding)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(s.entries[3]!.resource).toEqual({ of: s.textures[0] });
    runner.dispose();
    runner.dispose();
    expect(s.textures[0]!.destroyed).toBe(1);
  });

  it('at the slot that the module pins', async () => {
    const s = deviceStub();
    const m = pinning(kernelWithDoubles());
    const runner = await createComputeRunner(m, { prefer: ['webgpu'], device: s.device });
    await runner.run(new Float32Array(4));
    expect(s.entries.map((e) => e.binding)).toEqual([0, 1, 2, 5]);
    expect(s.entries[3]!.resource).toEqual({ of: s.textures[0] });
  });

  const single = kernelOf();
  it.each([
    ['the module holds no double', single],
    ['the module pins a guard that nothing reads', pinning(single)],
    [
      'another entry computes with doubles',
      { ...single, funcs: [...single.funcs, ...kernelWithDoubles().funcs] },
    ],
  ])('as no texture on WebGPU where %s', async (_, m) => {
    const s = deviceStub();
    const runner = await createComputeRunner(m, { prefer: ['webgpu'], device: s.device });
    await runner.run(new Float32Array(4));
    runner.dispose();
    expect(s.textures).toEqual([]);
    expect(s.entries.map((e) => e.binding)).toEqual([0, 1, 2]);
  });

  it.each([
    ['', kernelWithDoubles()],
    [' where the module pins its slot too', pinning(kernelWithDoubles())],
  ])('on texture unit 1 on WebGL2, and gives the unit back to the host%s', async (_, m) => {
    const s = glStub({ tex0: { kind: 'host-0' } });
    const [first, second] = [s.constant('TEXTURE0'), s.constant('TEXTURE0') + 1];
    s.gl.activeTexture(second);
    s.gl.bindTexture(s.gl.TEXTURE_2D, { kind: 'host-1' } as WebGLTexture);
    s.gl.activeTexture(first);
    const drawn: unknown[] = [];
    const gl = new Proxy(s.gl, {
      get: (target, name) =>
        name === 'drawArrays'
          ? () => drawn.push(s.bindingOn(first), s.bindingOn(second))
          : Reflect.get(target, name),
    });
    const runner = await createComputeRunner(m, { prefer: ['webgl2'], gl });
    await runner.run(new Float32Array(4));
    expect(drawn).toEqual([
      { kind: 'texture', id: 1 },
      { kind: 'texture', id: 3 },
    ]);
    const units = s
      .named('uniform1i')
      .map(({ args: [at, unit] }) => [(at as { name: string }).name, unit]);
    expect(units).toEqual([
      ['feat_data', 0],
      ['_fp64', 1],
    ]);
    expect([s.bindingOn(first), s.bindingOn(second)]).toEqual([
      { kind: 'host-0' },
      { kind: 'host-1' },
    ]);
    expect(s.activeUnit()).toBe(first);
    expect(s.named('deleteTexture').map(({ args }) => args[0])).toEqual([
      { kind: 'texture', id: 2 },
      { kind: 'texture', id: 3 },
    ]);
  });

  it('gives the state back when the texture of the guard cannot be made', async () => {
    const hostTexture = { kind: 'host-0' };
    const s = glStub({ tex0: hostTexture, failTextureAt: 3 });
    const runner = await runnerOn(s, kernelWithDoubles());
    const error = await attempt(() => runner.run(new Float32Array(4)));
    expect(String(error)).toContain('gl.createTexture (_fp64) failed');
    expect(s.bindingOn(s.constant('TEXTURE0'))).toBe(hostTexture);
    expect(s.named('drawArrays')).toEqual([]);
  });
});
