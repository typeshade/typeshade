import { STAGE } from '../rhi.js';
import type { ConformanceCase } from './types.js';

export const DEVICE_AND_COMPUTE_CASES: readonly ConformanceCase[] = [
  {
    name: "a texture's native object taken back with fromNative reads as the texture",
    covers: ['toNative', 'fromNative'],
    async run(device) {
      const tex = device.createTexture({
        size: [2, 1, 1],
        format: 'rgba8unorm',
        usage: ['sampled', 'copy-src', 'copy-dst'],
      });
      const bytes = [1, 2, 3, 4, 250, 251, 252, 253];
      device.writeTexture(tex, new Uint8Array(bytes), 8, 2, 1);
      const again = device.fromNative('texture', device.toNative(tex));
      if (again === undefined) return { got: [], want: bytes };
      return { got: [...(await device.readTexture(again, 4))], want: bytes };
    },
  },
  {
    name: 'a validation scope around the suite so far reports no error',
    covers: ['pushValidationScope', 'popValidationScope'],
    async run(device) {
      device.pushValidationScope();
      const b = device.createBuffer({ size: 16, usage: ['uniform', 'copy-dst'] });
      device.writeBuffer(b, 0, new Float32Array(4));
      device.destroyBuffer(b);
      const error = await device.popValidationScope();
      return { got: [error === null ? 0 : 1], want: [0] };
    },
  },
  {
    name: 'a compute dispatch that doubles a storage buffer',
    covers: ['createComputePipeline', 'beginComputePass', 'dispatchWorkgroups'],
    async run(device) {
      if (device.caps.compute !== 'native')
        return {
          skipped:
            'the backend runs a dispatch as a fragment pass of its own (change 0054), not as a compute pass',
        };
      const layout = device.createBindGroupLayout([
        { binding: 0, visibility: STAGE.compute, buffer: { type: 'storage' } },
      ]);
      const pipeline = await device.createComputePipeline({
        layouts: [layout],
        module: device.createShaderModule(
          device.caps.shaderLanguage === 'cpu'
            ? `"use typeshade";
declare const d: storage<array<u32>, "read_write">;
@compute([4, 1, 1]) export function main(g: builtin<"global_invocation_id">): void {
  d[g.x] = d[g.x] * u32(2) + u32(1);
}
`
            : `@group(0) @binding(0) var<storage, read_write> d: array<u32>;
@compute @workgroup_size(4) fn main(@builtin(global_invocation_id) g: vec3u) { d[g.x] = d[g.x] * 2u + 1u; }`,
        ),
        entryPoint: 'main',
      });
      const data = device.createBuffer({ size: 32, usage: ['storage', 'copy-src', 'copy-dst'] });
      const values = [1, 2, 3, 5, 8, 13, 21, 34];
      device.writeBuffer(data, 0, new Uint32Array(values));
      const read = device.createBuffer({ size: 32, usage: ['map-read', 'copy-dst'] });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: data } }]),
      );
      pass.dispatchWorkgroups(2);
      pass.end();
      encoder.copyBufferToBuffer(data, 0, read, 0, 32);
      await device.submit([encoder]);
      const got = [...new Uint32Array(await device.readBuffer(read))];
      return { got, want: values.map((v) => v * 2 + 1) };
    },
  },
  {
    name: 'an indirect compute dispatch, its counts read from a buffer at an offset',
    covers: ['beginComputePass', 'dispatchWorkgroupsIndirect'],
    async run(device) {
      if (device.caps.compute !== 'native')
        return {
          skipped:
            'the backend runs a dispatch as a fragment pass of its own (change 0054), not as a compute pass',
        };
      const layout = device.createBindGroupLayout([
        { binding: 0, visibility: STAGE.compute, buffer: { type: 'storage' } },
      ]);
      const pipeline = await device.createComputePipeline({
        layouts: [layout],
        module: device.createShaderModule(
          device.caps.shaderLanguage === 'cpu'
            ? `"use typeshade";
declare const d: storage<array<u32>, "read_write">;
@compute([2, 1, 1]) export function main(g: builtin<"global_invocation_id">): void {
  d[g.x] = d[g.x] + u32(100);
}
`
            : `@group(0) @binding(0) var<storage, read_write> d: array<u32>;
@compute @workgroup_size(2) fn main(@builtin(global_invocation_id) g: vec3u) { d[g.x] = d[g.x] + 100u; }`,
        ),
        entryPoint: 'main',
      });
      const data = device.createBuffer({ size: 32, usage: ['storage', 'copy-src', 'copy-dst'] });
      const values = [1, 2, 3, 5, 8, 13, 21, 34];
      device.writeBuffer(data, 0, new Uint32Array(values));
      const counts = device.createBuffer({ size: 16, usage: ['indirect', 'copy-dst'] });
      device.writeBuffer(counts, 0, new Uint32Array([7, 3, 1, 1]));
      const read = device.createBuffer({ size: 32, usage: ['map-read', 'copy-dst'] });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: data } }]),
      );
      pass.dispatchWorkgroupsIndirect(counts, 4);
      pass.end();
      encoder.copyBufferToBuffer(data, 0, read, 0, 32);
      await device.submit([encoder]);
      const got = [...new Uint32Array(await device.readBuffer(read))];
      return { got, want: values.map((v, i) => (i < 6 ? v + 100 : v)) };
    },
  },
];
