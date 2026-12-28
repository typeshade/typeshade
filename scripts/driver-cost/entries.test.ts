import { describe, expect, test } from 'bun:test';
import { computeEntries, programSlots } from './entries.js';

describe('computeEntries', () => {
  test('reads each compute entry and no other function', () => {
    const wgsl = `fn helper() {}
@compute @workgroup_size(WIDTH, 1, 1)
fn first() {}
@fragment fn fs() {}
@compute @workgroup_size(1) fn second() {}`;
    expect(computeEntries(wgsl)).toEqual(['first', 'second']);
  });
});

describe('programSlots', () => {
  test('keeps an entry of the default emit when a variant cannot be emitted', () => {
    const program = {
      id: 'p',
      source: 's',
      emits: {
        default: { wgsl: '@compute @workgroup_size(1) fn main() {}' },
        'no-x': { error: 'x is needed' },
      },
    };
    expect(programSlots(program, 'no-x')).toEqual([
      { id: 'p:main', source: 's', stage: 'compute', error: 'x is needed' },
    ]);
  });
});
