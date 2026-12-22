// Verifies: Rule 12.5.

import { describe, expect, it } from 'bun:test';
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
