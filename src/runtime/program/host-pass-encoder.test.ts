import { describe, expect, it } from 'bun:test';
import { cpuRuntime } from '../cpu.js';
import type { RuntimeImpl } from '../runtime.js';
import { activeFramePasses, recordsVia } from './host-pass-encoder.js';

const rhiOf = () => (cpuRuntime() as unknown as RuntimeImpl).rhi;
const MISSING =
  'dispatch() into a GPUComputePassEncoder needs the encoder that began the pass: write dispatch(pass, bindings, workgroups, { encoder }).';

describe('recordsVia', () => {
  it('records an encoder, and a frame, through their own encoder', () => {
    const rhi = rhiOf();
    const encoder = rhi.createCommandEncoder();
    const via = (target: object, verb: 'dispatch' | 'draw') =>
      recordsVia(rhi, target, { verb, host: undefined }, () => 0).via;
    expect(via(encoder, 'dispatch')).toBe(rhi.toNative(encoder));
    expect(via({ encoder }, 'draw')).toBe(rhi.toNative(encoder));
  });

  it('refuses { encoder } for a target that is not a host pass', () => {
    const rhi = rhiOf();
    const encoder = rhi.createCommandEncoder();
    const hosted = (verb: 'dispatch' | 'draw') => () =>
      recordsVia(rhi, encoder, { verb, host: { encoder } }, () => 0);
    expect(hosted('dispatch')).toThrow(
      'dispatch() takes { encoder } only when it records into a GPUComputePassEncoder.',
    );
    expect(hosted('draw')).toThrow(
      'draw() takes { encoder } only when it records into a GPURenderPassEncoder.',
    );
  });

  it('refuses a host pass whose { encoder } is not an encoder, with the missing-encoder sentence', () => {
    const rhi = rhiOf();
    const pass = rhi.createCommandEncoder().beginComputePass();
    for (const host of [undefined, {}, { encoder: {} }, { encoder: 4 }, 7])
      expect(() => recordsVia(rhi, pass, { verb: 'dispatch', host }, () => 0)).toThrow(MISSING);
  });

  it('lets only the raw pass of an active frame pass record with no { encoder }', () => {
    const rhi = rhiOf();
    const pass = rhi.createCommandEncoder().beginComputePass();
    const call = { verb: 'dispatch', host: undefined } as const;
    activeFramePasses.add(rhi.toNative(pass));
    expect(recordsVia(rhi, pass, call, () => 0).via).toBe(rhi.toNative(pass));
    activeFramePasses.delete(rhi.toNative(pass));
    expect(() => recordsVia(rhi, pass, call, () => 0)).toThrow(MISSING);
  });

  it('binds a pass to its encoder only after the record succeeds', () => {
    const rhi = rhiOf();
    const [one, other] = [rhi.createCommandEncoder(), rhi.createCommandEncoder()];
    const pass = one.beginComputePass();
    const call = (encoder: object) => ({ verb: 'dispatch', host: { encoder } }) as const;
    const failed = recordsVia(rhi, pass, call(one), () => {
      throw new Error('refused');
    });
    expect(failed.record).toThrow('refused');
    expect(recordsVia(rhi, pass, call(other), () => 0).record()).toBe(0);
    expect(() => recordsVia(rhi, pass, call(one), () => 0)).toThrow(
      'dispatch() was given a different encoder for this GPUComputePassEncoder than before: a pass belongs to one GPUCommandEncoder.',
    );
  });
});
