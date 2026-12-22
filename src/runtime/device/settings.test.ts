// Verifies: Rule 12.5.

import { describe, expect, it } from 'bun:test';
import { createDevice } from '../device.js';
import { readSettings } from './settings.js';
import type { DeviceOptions } from './types.js';

const read = (options: object) => () => readSettings(options as DeviceOptions);

describe('readSettings refuses the first bad setting in a fixed order', () => {
  it('refuses subgroups with the choices', () => {
    expect(read({ subgroups: 'x' })).toThrow(
      new TypeError(
        `createDevice({ subgroups }): "x" is not a setting; the choices are 'auto' and 'off'.`,
      ),
    );
  });

  it('refuses timeBudgetMs before subgroups', () => {
    expect(read({ subgroups: 'x', timeBudgetMs: 0 })).toThrow(
      new RangeError(
        'createDevice(): timeBudgetMs takes a finite number of milliseconds from 1 to 60000.',
      ),
    );
  });

  it('refuses poolBytes before subgroups', () => {
    expect(read({ subgroups: 'x', poolBytes: -1 })).toThrow(
      new TypeError('createDevice(): poolBytes takes a whole number of bytes, 0 or more.'),
    );
  });
});

const sentence = (key: string): string =>
  `createDevice() sets ${key}, which DeviceOptions does not take; DeviceOptions takes the keys limits, features, poolBytes, fp64Flavor, subgroups, timeBudgetMs, programs, console, consoleBytes, emit, prefer and device.`;

describe('createDevice() refuses a key that DeviceOptions does not take (OD-13)', () => {
  it.each(['runtime', 'preffer', 'timeBudget'])('refuses %s', async (key) => {
    await expect(createDevice({ [key]: {} } as DeviceOptions)).rejects.toThrow(
      new TypeError(sentence(key)),
    );
  });

  it('refuses an unknown key that holds undefined', () => {
    expect(read({ runtime: undefined })).toThrow(new TypeError(sentence('runtime')));
  });

  it('refuses an unknown key before an exclusive pair and before a bad value', () => {
    expect(read({ prefer: ['cpu'], device: {}, runtime: {} })).toThrow(
      new TypeError(sentence('runtime')),
    );
    expect(read({ poolBytes: -1, subgroups: 'x', preffer: [] })).toThrow(
      new TypeError(sentence('preffer')),
    );
  });

  it('refuses a value that is no object before it reads a key', () => {
    expect(() => readSettings('cpu' as unknown as DeviceOptions)).toThrow(
      new TypeError('createDevice(): takes an options object.'),
    );
  });

  it('takes every key of DeviceOptions', () => {
    const common = {
      limits: {},
      features: [],
      poolBytes: 0,
      fp64Flavor: 'auto',
      subgroups: 'off',
      timeBudgetMs: 1,
      programs: [],
      console: 'print',
      consoleBytes: 1,
      emit: (m: unknown) => m,
    };
    expect(read({ ...common, prefer: ['cpu'] })).not.toThrow();
    expect(read({ ...common, device: {} })).not.toThrow();
  });
});
