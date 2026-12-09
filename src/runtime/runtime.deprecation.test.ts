import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { forgetWarned } from '../core/deprecation.js';
import { createRuntime, runtime } from './runtime.js';
import { fakeDevice } from './testing/fake-device.js';

const CREATE_RUNTIME =
  "typeshade: createRuntime() is deprecated (change 0174). Open a device with createDevice() and call load, texture, sampler, frame and submit on it. createDevice({ device }) takes a GPUDevice, and createDevice({ prefer: ['webgpu', 'webgl2'] }) matches the old default.";
const RUNTIME =
  'typeshade: runtime() is deprecated (change 0174). Open a device with await createDevice() and keep the object.';

describe('the deprecation of createRuntime() and runtime() (change 0174, milestone 3)', () => {
  let warn: MockInstance<typeof console.warn>;
  beforeEach(() => {
    forgetWarned('createRuntime()');
    forgetWarned('runtime()');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
  });

  it('createRuntime() warns once for the process with the replacing form, and still works', async () => {
    const first = await createRuntime({ device: fakeDevice().device });
    await createRuntime({ device: fakeDevice().device });
    expect(first.tier).toBe('webgpu');
    expect(warn.mock.calls).toEqual([[CREATE_RUNTIME]]);
  });

  it('runtime() warns once for the process with the replacing form', async () => {
    await runtime().catch(() => {});
    await runtime().catch(() => {});
    expect(warn.mock.calls).toEqual([[RUNTIME]]);
  });

  it('the two exports warn each for itself', async () => {
    await createRuntime({ device: fakeDevice().device });
    await runtime().catch(() => {});
    expect(warn.mock.calls.map(([m]) => m)).toEqual([CREATE_RUNTIME, RUNTIME]);
  });
});
