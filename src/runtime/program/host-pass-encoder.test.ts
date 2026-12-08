import { describe, expect, it } from 'vitest';
import { cpuRuntime } from '../cpu.js';
import type { RuntimeImpl } from '../runtime.js';
import { recordsVia } from './host-pass-encoder.js';

const rhiOf = () => (cpuRuntime() as unknown as RuntimeImpl).rhi;

describe('recordsVia', () => {
  it('records an encoder, and a frame, through their own encoder', () => {
    const rhi = rhiOf();
    const encoder = rhi.createCommandEncoder();
    expect(recordsVia(rhi, encoder, { verb: 'dispatch', host: undefined }, false)).toBe(encoder);
    const frame = { encoder };
    expect(recordsVia(rhi, frame, { verb: 'draw', host: undefined }, false)).toBe(encoder);
  });

  it('refuses { encoder } for a target that is not a host pass', () => {
    const rhi = rhiOf();
    const encoder = rhi.createCommandEncoder();
    expect(() => recordsVia(rhi, encoder, { verb: 'dispatch', host: { encoder } }, false)).toThrow(
      'dispatch() takes { encoder } only when it records into a GPUComputePassEncoder.',
    );
    expect(() => recordsVia(rhi, encoder, { verb: 'draw', host: { encoder } }, false)).toThrow(
      'draw() takes { encoder } only when it records into a GPURenderPassEncoder.',
    );
  });

  it('refuses a host pass whose { encoder } is not an encoder, with the missing-encoder sentence', () => {
    const rhi = rhiOf();
    const pass = rhi.createCommandEncoder().beginComputePass();
    for (const host of [undefined, {}, { encoder: {} }, { encoder: 4 }, 7])
      expect(() => recordsVia(rhi, pass, { verb: 'dispatch', host }, false)).toThrow(
        'dispatch() into a GPUComputePassEncoder needs the encoder that began the pass: write dispatch(pass, bindings, workgroups, { encoder }).',
      );
  });

  it('lets a host pass with no { encoder } record inside a recording scope', () => {
    const rhi = rhiOf();
    const pass = rhi.createCommandEncoder().beginComputePass();
    expect(recordsVia(rhi, pass, { verb: 'dispatch', host: undefined }, true)).toBe(pass);
  });
});
