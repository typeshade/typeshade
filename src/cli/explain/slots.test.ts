import { describe, expect, it } from 'bun:test';
import { readSlots, SLOTS_SCRIPT } from './slots.js';

describe('the count of instruction slots', () => {
  it('reads the version and the number', () => {
    expect(
      readSlots('version: 10.0.1.2\r\n// Approximately 14900 instruction slots used\r\n'),
    ).toEqual({ slots: 14900, version: '10.0.1.2' });
    expect(readSlots('version: 10.0.1.2\nrefused\n')).toEqual({
      refused: true,
    });
    expect(readSlots('')).toEqual({ unread: true });
  });

  it('takes its paths from the environment and compiles with the first flags of ANGLE', () => {
    expect(SLOTS_SCRIPT.match(/\$env:TYPESHADE_\w+/g)).toEqual([
      '$env:TYPESHADE_DLL',
      '$env:TYPESHADE_HLSL',
      '$env:TYPESHADE_PROFILE',
    ]);
    expect(SLOTS_SCRIPT).toContain('0xC000, 0,');
  });
});
